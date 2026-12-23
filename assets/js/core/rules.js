/* Shriram Credit CMS: business rules
   Roles and permissions (CMS-002/003), workflow stages (CMS-013..016), checks (CMS-029..035, 044, 045, 054),
   publishing (CMS-017/019/042/043), redirects (CMS-036/037), sitemap (CMS-034), variables (CMS-051). */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, Z = C.sanitize;
  const R = (C.rules = {});

  /* ------------------------------------------------------------------ */
  /* Roles & permissions                                                  */
  /* ------------------------------------------------------------------ */
  R.ROLES = {
    writer: { label: 'Writer', desc: 'Creates and edits articles, pages and author profiles; submits them for review.' },
    seo: { label: 'SEO Manager', desc: 'Manages SEO fields, canonical URLs, index settings, redirects and variables.' },
    reviewer: { label: 'Reviewer', desc: 'Comments, requests changes or rejects content in review.' },
    approver: { label: 'Approver', desc: 'Approves content, author profiles and variable changes before they go live.' },
    publisher: { label: 'Publisher', desc: 'Publishes, schedules and unpublishes approved content.' },
    admin: { label: 'Administrator', desc: 'Everything, plus who can join, their roles and access, and settings.' },
    viewer: { label: 'View only', desc: 'Can see content and the activity log but cannot change anything.' },
  };
  const P = {
    'content.create': ['writer'],
    'content.edit': ['writer'],
    'content.seo': ['writer', 'seo'],
    'content.canonical': ['seo'],
    'content.robots': ['seo'],
    'content.submit': ['writer', 'seo'],
    'content.review': ['reviewer', 'approver'],
    'content.approve': ['approver'],
    'content.publish': ['publisher'],
    'content.unpublish': ['publisher'],
    'content.delete': ['writer'],
    'media.upload': ['writer', 'seo', 'publisher'],
    'media.edit': ['writer', 'seo'],
    'media.delete': ['writer'],
    'authors.edit': ['writer'],
    'authors.approve': ['approver'],
    'categories.manage': ['seo'],
    'redirects.manage': ['seo'],
    'variables.manage': ['seo'],
    'variables.approve': ['approver'],
    'bulk.upload': ['writer', 'seo'],
    'bulk.approve': ['approver'],
    'bulk.publish': ['publisher'],
    'users.manage': [],
    'settings.manage': [],
    'disclaimer.remove': [],
    'activity.export': ['viewer', 'approver'],
  };
  /* Sensitive actions in Production are limited to specific people (CMS-003). */
  const PROD_ONLY_ADMIN = new Set(['settings.manage', 'bulk.publish', 'users.manage']);
  R.PERMS = P;
  R.PERM_LABELS = {
    'content.create': 'Create articles & pages', 'content.edit': 'Edit content', 'content.seo': 'Edit SEO title & description',
    'content.canonical': 'Change canonical URL', 'content.robots': 'Change index / follow', 'content.submit': 'Submit for review',
    'content.review': 'Comment, request changes, reject', 'content.approve': 'Approve content', 'content.publish': 'Publish & schedule',
    'content.unpublish': 'Unpublish & retire', 'media.upload': 'Upload media', 'media.delete': 'Delete unused media',
    'authors.edit': 'Edit author profiles', 'authors.approve': 'Approve author profiles', 'redirects.manage': 'Manage redirects',
    'variables.manage': 'Edit variables', 'variables.approve': 'Approve variable changes', 'bulk.upload': 'Bulk upload',
    'bulk.approve': 'Approve batches', 'bulk.publish': 'Publish batches', 'users.manage': 'Approve joiners, give roles & access', 'settings.manage': 'Change settings',
    'disclaimer.remove': 'Remove mandatory disclaimers',
  };

  R.can = (perm, user) => {
    user = user || S.me();
    if (!user || !user.active || user.pending) return false;
    if (user.roles.includes('admin')) return true;
    // view-only people change nothing; they keep the few rights given to viewers by name (exporting the activity log)
    if (user.roles.includes('viewer') && user.roles.length === 1) return (P[perm] || []).includes('viewer');
    if (S.state.env === 'prod' && PROD_ONLY_ADMIN.has(perm)) return false;
    const allowed = P[perm] || [];
    return user.roles.some((r) => allowed.includes(r));
  };
  R.roleLabel = (r) => (R.ROLES[r] || { label: r }).label;

  /* ------------------------------------------------------------------ */
  /* Workflow (CMS-013)                                                   */
  /* ------------------------------------------------------------------ */
  R.STATUS = {
    draft: { label: 'Draft', tone: 'gray' },
    review: { label: 'In Review', tone: 'blue' },
    changes: { label: 'Changes Requested', tone: 'orange' },
    approved: { label: 'Approved', tone: 'green' },
    scheduled: { label: 'Scheduled', tone: 'purple' },
    published: { label: 'Published', tone: 'live' },
    rejected: { label: 'Rejected', tone: 'red' },
    unpublished: { label: 'Unpublished', tone: 'gray' },
    failed: { label: 'Publication Failed', tone: 'fail' },
  };
  R.TRANSITIONS = {
    draft: ['review'],
    review: ['approved', 'changes', 'rejected', 'draft'],
    changes: ['review', 'draft'],
    approved: ['published', 'scheduled', 'draft'],
    scheduled: ['published', 'approved', 'failed'],
    published: ['unpublished', 'draft', 'approved'],
    failed: ['published', 'approved', 'scheduled', 'draft'],
    rejected: ['draft'],
    unpublished: ['draft', 'review'],
  };
  R.statusLabel = (s) => (R.STATUS[s] || { label: s }).label;

  const kindOf = (it) => (it.fullName !== undefined ? 'author' : it.type);
  const permFor = (it, action) => {
    const author = kindOf(it) === 'author';
    return {
      submit: author ? 'authors.edit' : 'content.submit',
      approve: author ? 'authors.approve' : 'content.approve',
      review: 'content.review',
      publish: author ? 'authors.approve' : 'content.publish',
      unpublish: author ? 'authors.approve' : 'content.unpublish',
      edit: author ? 'authors.edit' : 'content.edit',
    }[action];
  };
  R.titleOf = (it) => (kindOf(it) === 'author' ? it.fullName : it.title) || '(no title)';
  R.target = (it) => ({ kind: kindOf(it), id: it.id, title: R.titleOf(it) });
  R.editHref = (it) => (kindOf(it) === 'author' ? `#/authors/${it.id}` : `#/edit/${it.type}/${it.id}`);

  R.isSelf = (it, user) => {
    user = user || S.me();
    return !!user && (it.submittedBy === user.id || (it.versions && it.versions.length && it.versions[it.versions.length - 1].by === user.id));
  };

  /* What the current user can do with an item, shown in the Publish box. */
  R.actions = (it) => {
    const me = S.me();
    const out = [];
    if (!me) return out;
    const st = it.status;
    const add = (id, label, kind, to, opts = {}) => out.push({ id, label, kind, to, ...opts });
    if (['draft', 'changes', 'unpublished', 'rejected'].includes(st) && R.can(permFor(it, 'submit'))) add('submit', st === 'changes' ? 'Resubmit for Review' : 'Submit for Review', 'primary', 'review');
    if (st === 'review') {
      if (R.can(permFor(it, 'approve'))) {
        const self = R.isSelf(it) && !S.state.settings.allowSelfApproval;
        add('approve', 'Approve', 'success', 'approved', { disabled: self, why: self ? 'Company policy: you cannot approve your own work.' : '' });
      }
      if (R.can('content.review')) { add('changes', 'Request Changes', '', 'changes'); add('reject', 'Reject', 'danger', 'rejected'); }
      if (R.can(permFor(it, 'submit')) && (it.submittedBy === me.id)) add('withdraw', 'Withdraw', '', 'draft');
    }
    if (['approved', 'failed'].includes(st) && R.can(permFor(it, 'publish'))) {
      add('publish', st === 'failed' ? 'Retry Publish' : it.live ? 'Publish Update' : 'Publish', 'primary', 'published');
      if (kindOf(it) !== 'author') add('schedule', 'Schedule…', '', 'scheduled');
    }
    if (st === 'scheduled' && R.can(permFor(it, 'publish'))) { add('publish', 'Publish Now', 'primary', 'published'); add('unschedule', 'Cancel Schedule', '', 'approved'); }
    if (it.live && R.can(permFor(it, 'unpublish'))) {
      const kept = C.products && C.products.isProtected(it);
      add('unpublish', kindOf(it) === 'author' ? 'Hide Profile' : 'Unpublish…', 'danger', 'unpublished', kept ? { disabled: true, why: 'The website’s menus link to this page, so it stays live. Edit and publish an update instead.' } : {});
    }
    return out;
  };

  /* Move an item between stages, with permission, policy and check gates. */
  R.transition = (it, to, { comment = '', silent = false } = {}) => {
    const me = S.me();
    const from = it.status;
    if (!(R.TRANSITIONS[from] || []).includes(to)) return { ok: false, error: `An item cannot move from ${R.statusLabel(from)} to ${R.statusLabel(to)}.` };
    const need = { review: 'submit', approved: from === 'review' ? 'approve' : 'publish', changes: 'review', rejected: 'review', scheduled: 'publish', unpublished: 'unpublish', draft: from === 'review' ? 'submit' : 'edit' }[to];
    if (need && !R.can(permFor(it, need))) return { ok: false, error: 'Your role does not allow this action.' };
    if (to === 'approved' && from === 'review' && R.isSelf(it) && !S.state.settings.allowSelfApproval) return { ok: false, error: 'Company policy: you cannot approve your own work.' };
    if (['review', 'approved', 'scheduled'].includes(to)) {
      const errs = R.checks(it).filter((c) => c.level === 'error');
      if (errs.length) return { ok: false, error: `Fix ${U.plural(errs.length, 'issue')} first: ${errs.map((e) => e.label).join('; ')}.`, checks: errs };
    }
    it.status = to;
    const kind = kindOf(it);
    const link = R.editHref(it);
    const title = R.titleOf(it);
    if (to === 'review') { it.submittedBy = me.id; S.notify({ text: `Waiting for review: “${U.truncate(title, 60)}”`, link, roles: ['reviewer', 'approver'] }); }
    if (to === 'approved' && from === 'review') { it.approval = { by: me.id, at: U.now(), v: it.v }; S.notify({ text: `Approved and ready to publish: “${U.truncate(title, 60)}”`, link, kind: 'ok', roles: ['publisher'], users: [it.owner] }); }
    if (to === 'changes') S.notify({ text: `Changes requested on “${U.truncate(title, 60)}”`, link, kind: 'warn', users: [it.owner, it.submittedBy].filter(Boolean) });
    if (to === 'rejected') { it.approval = null; S.notify({ text: `Rejected: “${U.truncate(title, 60)}”`, link, kind: 'err', users: [it.owner, it.submittedBy].filter(Boolean) }); }
    if (to === 'draft' && from !== 'review') it.approval = null;
    if (to === 'approved' && from === 'scheduled') it.schedule = null;
    if (comment || ['changes', 'rejected', 'approved'].includes(to)) {
      it.comments = it.comments || [];
      it.comments.push({ id: 'CMT-' + U.rand(6), by: me.id, at: U.now(), kind: to === 'changes' ? 'change' : to === 'rejected' ? 'rejection' : to === 'approved' && from === 'review' ? 'approval' : 'comment', text: comment || (to === 'approved' ? 'Approved.' : '') });
    }
    it.updatedAt = U.now();
    const verb = { review: 'Submitted for review', approved: from === 'review' ? 'Approved' : 'Cancelled schedule', changes: 'Requested changes', rejected: 'Rejected', draft: from === 'review' ? 'Withdrew from review' : 'Moved to draft', scheduled: 'Scheduled', unpublished: 'Unpublished' }[to] || `Moved to ${R.statusLabel(to)}`;
    S.log(verb, R.target(it), `v${it.v}${comment ? ' · “' + U.truncate(comment, 80) + '”' : ''}`);
    if (!silent) S.save();
    return { ok: true, kind };
  };

  /* ------------------------------------------------------------------ */
  /* Addresses (CMS-035)                                                  */
  /* ------------------------------------------------------------------ */
  R.RESERVED = ['admin', 'api', 'preview', 'cms', 'login', 'logout', 'search', 'sitemap.xml', 'robots.txt', 'assets', '_astro', 'images', 'scripts', 'icons', 'static', 'wp-admin', 'blogs', 'documents', 'onboarding', 'reference'];
  R.pathOf = (it, slug) => {
    slug = slug === undefined ? it.slug : slug;
    if (it.type === 'article') return '/blogs/' + (slug || '');
    return slug ? '/' + slug : '/';
  };
  /* The home page is the one page whose address is the site root. None is made in the studio yet. */
  R.isHome = (it) => !!it && it.type === 'page' && it.home === true;
  R.base = () => (S.state.env === 'prod' ? S.state.settings.prodBase : S.state.settings.uatBase);
  R.siteUrl = (it) => R.base() + R.pathOf(it);
  R.canonicalDefault = (it) => S.state.settings.prodBase + R.pathOf(it);
  R.slugIssues = (it) => {
    const out = [];
    const slug = it.slug || '';
    if (R.isHome(it)) return out;
    if (!slug) { out.push({ level: 'error', label: 'Web address is empty', detail: 'Add a slug, or it will be created from the title.' }); return out; }
    const segs = slug.split('/');
    if (it.type === 'article' && segs.length > 1) out.push({ level: 'error', label: 'Article addresses cannot contain “/”', detail: 'Articles always live under /blogs/.' });
    if (it.type === 'product' && segs.length > 1) out.push({ level: 'error', label: 'Product page addresses cannot contain “/”', detail: 'Product pages live at the top of the website, like /loan-against-mutual-fund.' });
    if (segs.some((s) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s))) out.push({ level: 'error', label: 'Web address format is invalid', detail: 'Use lowercase letters, numbers and single hyphens only.' });
    if (slug.length > 80) out.push({ level: 'warn', label: 'Web address is long', detail: `${slug.length} characters; keep it under 80.` });
    if ((it.type === 'page' || it.type === 'product') && R.RESERVED.includes(segs[0])) out.push({ level: 'error', label: `“${segs[0]}” is a reserved address`, detail: 'It is used by the website or the CMS.' });
    if (it.type === 'product' && C.products) {
      const PR = C.products;
      if (PR.RESERVED.includes('/' + slug)) out.push({ level: 'error', label: 'Another page of the website has this address', detail: `/${slug} is one of the website’s own pages.` });
      const liveSlug = it.live ? (R.versionSnap(it, it.live.v) || {}).slug : null;
      if (PR.isProtected(it) && liveSlug && liveSlug !== slug) out.push({ level: 'error', label: 'This page’s address is fixed', detail: `The website’s menus link to /${liveSlug}, so it cannot move.` });
    }
    const path = R.pathOf(it);
    const clash = S.state.content.find((c) => c.id !== it.id && R.pathOf(c) === path && c.status !== 'rejected');
    if (clash) out.push({ level: 'error', label: 'Web address already in use', detail: `${path} belongs to “${U.truncate(clash.title, 50)}” (${clash.id}).` });
    /* An item whose address changed keeps serving its old address until the change is published. */
    const liveClash = !clash && S.state.content.find((c) => c.id !== it.id && c.live && R.pathOf(c, (R.versionSnap(c, c.live.v) || c).slug) === path);
    if (liveClash) out.push({ level: 'error', label: 'Web address is still live on another page', detail: `${path} is live for “${U.truncate(liveClash.title, 50)}” (${liveClash.id}) until its new address is published.` });
    const red = S.state.redirects.find((r) => r.from === path);
    if (red) out.push({ level: 'warn', label: 'A redirect uses this address', detail: `${path} currently redirects to ${red.to}. Publishing here will make the redirect unreachable.` });
    return out;
  };

  /* ------------------------------------------------------------------ */
  /* Variables (CMS-051)                                                  */
  /* ------------------------------------------------------------------ */
  R.varTokens = (str) => Array.from(String(str || '').matchAll(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi), (m) => m[1].toLowerCase());
  R.renderVars = (str) => String(str || '').replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (m, k) => {
    const v = S.variable(k.toLowerCase());
    if (!v) return m;
    if (v.type === 'date') { try { return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(v.value)); } catch (e) { return v.value; } }
    return v.value;
  });
  R.itemText = (it) => {
    const parts = [it.title, it.summary, it.body, (it.seo || {}).title, (it.seo || {}).description];
    (it.blocks || []).forEach((b) => parts.push(JSON.stringify(b.data || {})));
    if (it.page) parts.push(JSON.stringify(it.page)); // a product page's own text
    return parts.join(' \n ');
  };
  R.variableUsage = (key) => S.state.content.filter((c) => R.varTokens(R.itemText(c)).includes(key));

  /* ------------------------------------------------------------------ */
  /* Links in content (CMS-045)                                           */
  /* ------------------------------------------------------------------ */
  R.linksOf = (it) => {
    if (it.type === 'product' && C.products) return C.products.links(it);
    const out = [];
    const doc = new DOMParser().parseFromString('<body>' + (it.body || '') + '</body>', 'text/html');
    doc.querySelectorAll('a').forEach((a) => out.push({ url: a.getAttribute('href') || '', text: a.textContent, where: 'Body text' }));
    (it.related || []).forEach((l) => out.push({ url: l.url, text: l.label, where: 'Related links' }));
    (it.blocks || []).forEach((b) => {
      const d = b.data || {};
      ['ctaUrl', 'buttonUrl'].forEach((k) => d[k] && out.push({ url: d[k], text: d.ctaLabel || d.buttonLabel || '', where: R.BLOCKS[b.type] ? R.BLOCKS[b.type].label : b.type }));
      (d.items || []).forEach((x) => x.url && out.push({ url: x.url, text: x.label || x.title || '', where: R.BLOCKS[b.type] ? R.BLOCKS[b.type].label : b.type }));
      if (d.body) new DOMParser().parseFromString('<body>' + d.body + '</body>', 'text/html').querySelectorAll('a').forEach((a) => out.push({ url: a.getAttribute('href') || '', text: a.textContent, where: 'Text section' }));
    });
    return out;
  };
  R.knownPaths = () => {
    const set = new Set(S.state.settings.knownPaths);
    S.state.content.forEach((c) => { if (c.status !== 'rejected') set.add(R.pathOf(c)); });
    S.state.redirects.forEach((r) => set.add(r.from));
    return set;
  };
  R.checkLink = (url) => {
    const u = String(url || '').trim();
    if (!u) return { level: 'error', msg: 'Empty link' };
    if (/^(javascript|vbscript|data):/i.test(u)) return { level: 'error', msg: 'Unsafe link type' };
    if (Z.isTestUrl(u)) return { level: 'error', msg: 'Test-site address' };
    if (/^(mailto:|tel:|#)/i.test(u)) return { level: 'ok' };
    const prod = S.state.settings.prodBase;
    let path = null;
    if (u.startsWith('//')) return { level: 'warn', msg: 'Address without https:// (starts with //)' };
    if (u.startsWith('/')) path = u;
    else if (u === prod || /^[/?#]/.test(u.slice(prod.length)) && u.startsWith(prod)) path = u.slice(prod.length) || '/'; // the website itself, not a look-alike such as …shriramcredit.in.example.com
    else if (Z.isHttpUrl(u)) return { level: 'ok', external: true };
    else return { level: 'warn', msg: 'Malformed address (missing https:// or leading /)' };
    const clean = path.split(/[?#]/)[0].replace(/\/$/, '') || '/';
    if (!R.knownPaths().has(clean)) return { level: 'warn', msg: `Unknown internal page ${clean}` };
    return { level: 'ok' };
  };

  /* ------------------------------------------------------------------ */
  /* Pre-publish checks                                                   */
  /* ------------------------------------------------------------------ */
  R.checks = (it) => (kindOf(it) === 'author' ? R.checksAuthor(it) : it.type === 'product' && C.products ? C.products.checks(it) : R.checksContent(it));

  R.checksAuthor = (a) => {
    const out = [];
    const add = (key, level, label, detail = '') => out.push({ key, level, label, detail });
    add('name', a.fullName && a.fullName.trim() ? 'ok' : 'error', a.fullName && a.fullName.trim() ? 'Full name set' : 'Full name is required');
    add('bio', a.bio && a.bio.trim() ? 'ok' : 'error', a.bio && a.bio.trim() ? 'Bio summary set' : 'Bio summary is required');
    const bad = (a.links || []).filter((l) => l.url && !Z.isHttpUrl(l.url));
    if (bad.length) add('links', 'error', `${U.plural(bad.length, 'link')} not allowed`, 'Only http:// or https:// addresses are accepted.');
    else add('links', 'ok', 'Links are safe');
    const unsafe = [a.fullName, a.title, a.bio, a.credentials].some(Z.hasUnsafe);
    if (unsafe) add('unsafe', 'error', 'Unsafe code found', 'Remove scripts or HTML from the profile.');
    return out;
  };

  R.checksContent = (it) => {
    const st = S.state.settings;
    const out = [];
    const add = (key, level, label, detail = '') => out.push({ key, level, label, detail });
    const isArticle = it.type === 'article';

    if (!String(it.title || '').trim()) add('title', 'error', 'Title is missing', 'The title is used as the page H1.');
    else add('title', 'ok', 'Title set');

    const slugIss = R.slugIssues(it);
    if (slugIss.length) slugIss.forEach((s) => add('slug', s.level, s.label, s.detail));
    else add('slug', 'ok', 'Web address is valid', R.pathOf(it));

    if (!it.category) add('category', isArticle ? 'error' : 'warn', isArticle ? 'Category is required' : 'No section chosen');
    if (!String(it.summary || '').trim()) add('summary', isArticle ? 'error' : 'warn', 'Summary is missing', isArticle ? 'Articles need a short summary.' : '');

    if (isArticle) {
      if (U.words(it.body) < 20) add('body', 'error', 'Body text is too short', 'Write at least 20 words.');
      else add('body', 'ok', `Body text · ${U.words(it.body)} words`);
    } else if (!(it.blocks || []).length) add('blocks', 'error', 'Page has no blocks');

    if (isArticle) {
      const a = S.author(it.authorId);
      if (!it.authorId) add('author', 'error', 'Author profile is required');
      else if (!a) add('author', 'error', 'Unknown author profile', `${it.authorId} does not exist.`);
      else if (!a.live) add('author', 'error', 'Author profile is not approved', `${a.fullName}'s profile must be approved and published first.`);
      else add('author', 'ok', `Author: ${a.fullName}`);
    }

    if (isArticle && C.website) C.website.articleIssues(it).forEach((x) => add(x.key, x.level, x.label, x.detail));
    if (it.imageId) {
      const m = S.media(it.imageId);
      const alt = it.imageAlt != null && it.imageAlt !== '' ? it.imageAlt : m && m.alt;
      if (!m) add('image', 'error', 'Main image not found in the media library');
      else if (!alt && !it.imageDecorative && !(m && m.decorative)) add('alt', 'error', 'Main image needs alt text', 'Describe the image, or mark it as decorative.');
      else add('alt', 'ok', 'Main image has alt text');
    }
    const bodyDoc = new DOMParser().parseFromString('<body>' + (it.body || '') + '</body>', 'text/html');
    const noAlt = Array.from(bodyDoc.querySelectorAll('img')).filter((img) => {
      if (img.hasAttribute('alt')) return false;
      const m = S.media(img.getAttribute('data-media'));
      return !(m && (m.alt || m.decorative));
    });
    if (noAlt.length) add('inline-alt', 'warn', `${U.plural(noAlt.length, 'image')} in the text without alt text`);

    const levels = Array.from(bodyDoc.querySelectorAll('h2,h3,h4')).map((h) => +h.tagName[1]);
    let skip = false, prev = 1;
    levels.forEach((l) => { if (l > prev + 1) skip = true; prev = l; });
    if (skip) add('headings', 'warn', 'Heading levels skip', 'For example an H4 directly after the H1 or an H2. Use H2, then H3, then H4.');

    const seoT = R.renderVars((it.seo || {}).title || '');
    if (!seoT) add('seo-title', 'warn', 'SEO title missing', 'The page title will be used instead.');
    else if (seoT.length < st.seoTitleMin || seoT.length > st.seoTitleMax) add('seo-title', 'warn', `SEO title is ${seoT.length} characters`, `Aim for ${st.seoTitleMin}–${st.seoTitleMax}.`);
    else add('seo-title', 'ok', `SEO title · ${seoT.length} characters`);
    const desc = R.renderVars((it.seo || {}).description || '');
    if (!desc) add('meta', 'warn', 'Meta description missing', 'Search engines will pick text from the page.');
    else if (desc.length < st.metaMin || desc.length > st.metaMax) add('meta', 'warn', `Meta description is ${desc.length} characters`, `Aim for ${st.metaMin}–${st.metaMax}.`);
    else add('meta', 'ok', `Meta description · ${desc.length} characters`);

    const can = (it.seo || {}).canonical;
    if (can) {
      if (!Z.isHttpUrl(can)) add('canonical', 'error', 'Canonical URL is not a full web address');
      else if (Z.isTestUrl(can)) add('canonical', 'error', 'Canonical URL points to a test site', 'Test-site addresses must never reach the live site.');
      else if (can !== R.canonicalDefault(it)) add('canonical', 'warn', 'Custom canonical URL', `Points to ${can} instead of itself.`);
      else add('canonical', 'ok', 'Canonical points to itself');
    } else add('canonical', 'ok', 'Canonical points to itself');

    if ((it.seo || {}).index === false) add('robots', 'warn', 'Hidden from search (noindex)', 'This page will be left out of the sitemap.');

    const links = R.linksOf(it);
    const linkIssues = links.map((l) => ({ ...l, ...R.checkLink(l.url) })).filter((l) => l.level !== 'ok');
    const linkErr = linkIssues.filter((l) => l.level === 'error');
    const linkWarn = linkIssues.filter((l) => l.level === 'warn');
    if (linkErr.length) add('links', 'error', `${U.plural(linkErr.length, 'link')} must be fixed`, linkErr.map((l) => `${l.msg}: ${l.url}`).join(' · '));
    if (linkWarn.length) add('links-w', 'warn', `${U.plural(linkWarn.length, 'link')} to check`, linkWarn.map((l) => `${l.msg}: ${l.url}`).join(' · '));
    if (!linkIssues.length) add('links', 'ok', links.length ? `${U.plural(links.length, 'link')} look fine` : 'No links to check');

    const unknownVars = [...new Set(R.varTokens(R.itemText(it)).filter((k) => !S.variable(k)))];
    if (unknownVars.length) add('vars', 'error', 'Unknown variables', unknownVars.map((k) => `{{${k}}}`).join(', '));

    const needs = R.requiredDisclaimers(it);
    const has = R.presentDisclaimers(it);
    const missing = needs.filter((d) => !has.includes(d));
    if (missing.length) add('disclaimer', 'error', 'Mandatory disclaimer missing', missing.map((d) => (st.disclaimers.find((x) => x.id === d) || {}).name || d).join(', '));
    else if (needs.length) add('disclaimer', 'ok', 'Mandatory disclaimers included');

    if (Z.hasUnsafe(R.itemText(it).replace(/<img data-media="[A-Z0-9-]+"\s*\/?>/g, ''))) add('unsafe', 'error', 'Unsafe code found', 'Scripts or event handlers are not allowed.');

    const order = { error: 0, warn: 1, ok: 2 };
    return out.sort((a, b) => order[a.level] - order[b.level]);
  };
  R.checkSummary = (list) => ({ errors: list.filter((c) => c.level === 'error').length, warns: list.filter((c) => c.level === 'warn').length });

  /* ------------------------------------------------------------------ */
  /* Disclaimers (CMS-044)                                                */
  /* ------------------------------------------------------------------ */
  R.requiredDisclaimers = (it) => {
    const key = it.type === 'article' ? 'article' : it.template;
    return S.state.settings.disclaimers.filter((d) => (d.mandatoryFor || []).includes(key)).map((d) => d.id);
  };
  R.presentDisclaimers = (it) => (it.type === 'article' ? it.disclaimers || [] : (it.blocks || []).filter((b) => b.type === 'disclaimer').map((b) => (b.data || {}).variant || 'standard'));

  /* ------------------------------------------------------------------ */
  /* Versions & material change (CMS-016, CMS-040)                        */
  /* ------------------------------------------------------------------ */
  R.snapshot = (it) => (kindOf(it) === 'author' ? S.authorSnap(it) : S.contentSnap(it));
  R.versionSnap = (it, v) => { const x = (it.versions || []).find((y) => y.v === v); return x ? x.snapshot : null; };
  R.materialDiff = (snapA, snapB) => {
    if (!snapA || !snapB) return [];
    const fields = snapA.fullName !== undefined ? ['fullName', 'title', 'bio', 'credentials', 'links'] : S.state.settings.materialFields;
    return fields.filter((f) => JSON.stringify(U.get(snapA, f) ?? null) !== JSON.stringify(U.get(snapB, f) ?? null));
  };
  /* Keeps the history to 60 versions, dropping the oldest first. Never dropped: the first version, the newest,
     and the versions the website shows, the approval is for and the last live one, because publishing,
     the major-change check and restoring all read those. */
  R.MAX_VERSIONS = 60;
  R.trimVersions = (it) => {
    const list = it.versions || [];
    const keep = new Set([it.live && it.live.v, it.approval && it.approval.v, it.lastLive && it.lastLive.v].filter((v) => v != null));
    while (list.length > R.MAX_VERSIONS) {
      const i = list.findIndex((x, n) => n > 0 && n < list.length - 1 && !keep.has(x.v));
      if (i < 0) break;
      list.splice(i, 1);
    }
  };
  R.FIELD_LABELS = { 'approved version': 'the approved version is no longer in the history', 'live version': 'the live version is no longer in the history', title: 'title', slug: 'web address', summary: 'summary', body: 'body text', blocks: 'page blocks', page: 'page content', authorId: 'author', imageId: 'main image', category: 'category', 'seo.canonical': 'canonical URL', 'seo.index': 'index setting', 'seo.title': 'SEO title', 'seo.description': 'meta description', fullName: 'name', bio: 'bio', credentials: 'credentials', links: 'links' };

  /* Save the working copy. Handles versions and approval rules. */
  R.saveItem = (it, { auto = false, note = '' } = {}) => {
    const me = S.me();
    const snap = R.snapshot(it);
    const last = (it.versions || [])[it.versions.length - 1];
    if (last && JSON.stringify(last.snapshot) === JSON.stringify(snap) && !note) return { changed: false, item: it };
    it.versions = it.versions || [];
    if (auto && last && last.auto && last.by === me.id && !(it.live && it.live.v === last.v) && !(it.approval && it.approval.v === last.v)) {
      last.snapshot = snap; last.at = U.now();
    } else {
      it.v = (it.v || 0) + 1;
      it.versions.push({ v: it.v, at: U.now(), by: me.id, note: note || (auto ? 'Autosaved' : 'Saved'), auto, snapshot: snap });
      R.trimVersions(it);
    }
    it.updatedAt = U.now();
    it.lastSavedAt = it.updatedAt;
    let info = '';
    const approvalSnap = it.approval ? R.versionSnap(it, it.approval.v) : null;
    // an approved version that is no longer in the history cannot be compared: count it as a major change, never as minor
    const diff = it.approval && !approvalSnap ? ['approved version'] : R.materialDiff(approvalSnap, snap);
    if (['approved', 'scheduled', 'failed'].includes(it.status) && diff.length) {
      it.status = 'draft'; it.approval = null; it.schedule = null;
      info = `Approval withdrawn because of a major change (${diff.map((f) => R.FIELD_LABELS[f] || f).join(', ')}). Submit it for review again.`;
      S.log('Approval invalidated', R.target(it), info);
    } else if (it.status === 'published') {
      const liveSnap = it.live ? R.versionSnap(it, it.live.v) : null;
      const d2 = it.live && !liveSnap ? ['live version'] : R.materialDiff(liveSnap, snap);
      if (d2.length) { it.status = 'draft'; it.approval = null; info = `Major change (${d2.map((f) => R.FIELD_LABELS[f] || f).join(', ')}): the live version stays on the website until this update is approved and published.`; }
      else { it.status = 'approved'; info = 'Minor change: approval still valid. A publisher can publish the update.'; }
    } else if (['rejected', 'unpublished'].includes(it.status)) {
      it.status = 'draft';
    }
    if (!auto) S.log(note && note.startsWith('Restored') ? 'Restored version' : it.v === 1 ? 'Created' : 'Saved', R.target(it), `v${it.v}${info ? ' · ' + info : ''}`);
    S.save();
    return { changed: true, item: it, info };
  };

  /* ------------------------------------------------------------------ */
  /* Publishing (CMS-017/019/042/043)                                     */
  /* ------------------------------------------------------------------ */
  R.pendingAddressChange = (it) => {
    if (!it.live || kindOf(it) === 'author') return null;
    const liveSnap = R.versionSnap(it, it.live.v);
    if (!liveSnap) return null;
    const oldPath = R.pathOf(it, liveSnap.slug);
    const newPath = R.pathOf(it);
    if (oldPath === newPath) return null;
    if (S.state.redirects.some((r) => r.from === oldPath) || S.state.exceptions.some((e) => e.from === oldPath && e.itemId === it.id)) return null;
    return { from: oldPath, to: newPath };
  };

  R.publish = async (it, { onStep, by } = {}) => {
    const me = S.me();
    const actor = by || (me && me.id);
    const system = by === 'scheduler' || by === 'system';
    if (!system && !R.can(permFor(it, 'publish'))) return { ok: false, error: 'Your role does not allow publishing.' };
    if (!['approved', 'scheduled', 'failed'].includes(it.status)) return { ok: false, error: 'Only approved content can be published.' };
    const errs = R.checks(it).filter((c) => c.level === 'error');
    if (errs.length) return { ok: false, error: `Fix ${U.plural(errs.length, 'issue')} first: ${errs.map((e) => e.label).join('; ')}.` };
    if (R.pendingAddressChange(it)) return { ok: false, error: 'The web address of a live page changed. Create a redirect or record an approved exception first.' };
    const jobRef = S.next('job', `PUB-${new Date().getFullYear()}-`);
    const step = async (name, ms) => { onStep && onStep(name); await U.sleep(ms); };
    await step('build', 450);
    await step('send', 550);
    await step('confirm', 750);
    const now = U.now();
    it.publishLog = it.publishLog || [];
    let handoff = { ok: true, skipped: true };
    if (!S.state.settings.simulateFailure && ['article', 'product'].includes(kindOf(it)) && C.website) {
      // the export is built as if this version were live; the item itself only changes once the website has it,
      // so a half-finished publish is never saved or shared with other browsers
      handoff = await C.website.push(`publish “${U.truncate(R.titleOf(it), 60)}” (${it.id} v${it.v})`, { pending: { id: it.id, live: { v: it.v, at: now, by: actor, url: R.siteUrl(it) } } });
    }
    if (S.state.settings.simulateFailure || !handoff.ok) {
      const simulated = S.state.settings.simulateFailure;
      S.state.settings.simulateFailure = false;
      const err = simulated
        ? 'The website did not confirm the update within 30 seconds (HTTP 504 from the publish endpoint). The previous live version is still showing. Nothing was half-published.'
        : `The website could not be sent the update (${handoff.error}). The previous live version is still showing. Nothing was half-published.`;
      it.status = 'failed'; it.lastError = err;
      it.publishLog.unshift({ at: now, by: actor, v: it.v, result: 'failed', jobRef, message: err });
      S.state.jobs.unshift({ id: jobRef, kind: 'publish', targetId: it.id, status: 'failed', at: now, by: actor, error: err });
      S.log('Publication failed', R.target(it), `${jobRef} · ${simulated ? 'HTTP 504' : 'website hand-off failed'}`, actor);
      S.notify({ text: `Publishing failed: “${U.truncate(R.titleOf(it), 60)}”`, link: R.editHref(it), kind: 'err', roles: ['publisher', 'admin'], users: [it.owner] });
      onStep && onStep('fail');
      S.save();
      return { ok: false, error: err, jobRef, failed: true };
    }
    const url = kindOf(it) === 'author' ? null : R.siteUrl(it);
    it.live = { v: it.v, at: now, by: actor, url };
    it.status = 'published'; it.schedule = null; it.lastError = null;
    if (!it.approval) it.approval = { by: actor, at: now, v: it.v };
    const w = handoff.website;
    const sent = !handoff.exportId ? 'Live and confirmed by the website'
      : !w || !w.configured ? `Saved for the website · export ${handoff.exportId} · no website repository connected`
        : w.unchanged ? `The website repository already has this content · export ${handoff.exportId}`
          : `Committed to the website repository (${String(w.commit || '').slice(0, 7)}) · UAT build started · export ${handoff.exportId}`;
    it.publishLog.unshift({ at: now, by: actor, v: it.v, result: 'success', jobRef, message: sent, exportId: handoff.exportId || null });
    S.state.jobs.unshift({ id: jobRef, kind: 'publish', targetId: it.id, status: 'success', at: now, by: actor });
    S.log(kindOf(it) === 'author' ? 'Published author profile' : 'Published', R.target(it), `${jobRef} · v${it.v}${url ? ' · ' + url : ''}`, actor);
    if (kindOf(it) === 'author') {
      const n = S.state.content.filter((c) => c.authorId === it.id && c.live).length;
      if (n) S.log('Author bio updated on live articles', R.target(it), `${U.plural(n, 'article')} now show the latest approved bio`, actor);
    }
    onStep && onStep('done');
    S.save();
    return { ok: true, url, at: now, jobRef, exportId: handoff.exportId || null, website: w || null };
  };

  R.unpublish = (it, { rule = 'gone', target = '', by } = {}) => {
    const actor = by || (S.me() && S.me().id);
    if (!it.live) return { ok: false, error: 'This item is not live.' };
    if (C.products && C.products.isProtected(it)) return { ok: false, error: 'The website’s menus link to this page, so it cannot be taken off the website from Content Studio.' };
    const path = kindOf(it) === 'author' ? null : R.pathOf(it, (R.versionSnap(it, it.live.v) || it).slug);
    if (rule === 'redirect' && path) {
      const to = String(target || '').trim();
      if (!to) return { ok: false, error: 'Choose where visitors should be redirected.' };
      const loop = R.redirectProblem(path, to);
      if (loop && loop.level === 'error') return { ok: false, error: loop.msg };
      S.state.redirects.unshift({ id: S.next('redirect', 'RED-', 3), from: path, to, type: 301, by: actor, at: U.now(), note: `Created when “${U.truncate(R.titleOf(it), 40)}” was unpublished` });
    }
    it.lastLive = it.live;
    it.live = null;
    it.status = 'unpublished';
    it.schedule = null;
    it.retireRule = rule === 'redirect' ? `301 redirect to ${target}` : 'Shows “This page is no longer available” (HTTP 410)';
    S.log('Unpublished', R.target(it), `${it.retireRule}; removed from menus and sitemap`, actor);
    S.save();
    if (['article', 'product'].includes(it.type) && C.website) C.website.push(`unpublish “${U.truncate(R.titleOf(it), 60)}” (${it.id})`).then((r) => {
      if (r.ok) { S.save(); return; }
      S.log('Website hand-off failed', R.target(it), `Unpublish not yet sent to the website: ${r.error}`, actor);
      S.notify({ text: `The website did not get the unpublish of “${U.truncate(R.titleOf(it), 50)}”. Send it again from Settings → Website hand-off.`, link: '#/settings', kind: 'err', roles: ['publisher', 'admin'] });
      S.save();
    });
    return { ok: true };
  };

  R.schedule = (it, iso, action = 'publish') => {
    if (!iso || isNaN(new Date(iso))) return { ok: false, error: 'Choose a valid date and time.' };
    if (new Date(iso) <= new Date()) return { ok: false, error: 'Choose a time in the future.' };
    if (action === 'publish') {
      // caught now rather than when the job runs: a live address that changed needs its redirect first
      if (R.pendingAddressChange(it)) return { ok: false, error: 'The web address of this live page changed. Publish it now to create the redirect, or add one under SEO › Redirects, then schedule it.' };
      const r = R.transition(it, 'scheduled', { silent: true });
      if (!r.ok) return r;
    } else if (!it.live) return { ok: false, error: 'Only live items can be scheduled to unpublish.' };
    else if (C.products && C.products.isProtected(it)) return { ok: false, error: 'The website’s menus link to this page, so it cannot be taken off the website from Content Studio.' };
    it.schedule = { action, at: iso, by: S.me().id };
    S.log(action === 'publish' ? 'Scheduled publish' : 'Scheduled unpublish', R.target(it), `${U.fmtDateTime(iso)} ${U.tzLabel()}`);
    S.save();
    return { ok: true };
  };

  /* Runs due scheduled jobs. Called on start-up and every 30 seconds.
     One run at a time; view-only people's browsers leave it to the others (their changes are not saved).
     A job that cannot run is marked and reported once, never retried every 30 seconds. */
  let schedulerBusy = false;
  R.runScheduler = async () => {
    const me = S.me();
    if (schedulerBusy || !me || (me.roles.includes('viewer') && me.roles.length === 1)) return [];
    schedulerBusy = true;
    const results = [];
    try {
      const due = S.state.content.filter((c) => c.schedule && new Date(c.schedule.at) <= new Date());
      for (const it of due) {
        if (!it.schedule) continue; // another job in this run already settled it
        const action = it.schedule.action;
        if (action === 'publish' && it.status === 'scheduled') {
          const r = await R.publish(it, { by: 'scheduler' });
          if (!r.ok && !r.failed && it.status === 'scheduled') {
            // stopped before sending (a check failed, or the address changed without a redirect)
            const now = U.now();
            it.status = 'failed'; it.lastError = r.error; it.schedule = null;
            it.publishLog = it.publishLog || [];
            it.publishLog.unshift({ at: now, by: 'scheduler', v: it.v, result: 'failed', jobRef: '', message: r.error });
            S.log('Scheduled publish failed', R.target(it), U.truncate(r.error, 200), 'scheduler');
            S.notify({ text: `Scheduled publish failed: “${U.truncate(R.titleOf(it), 60)}”`, link: R.editHref(it), kind: 'err', roles: ['publisher', 'admin'], users: [it.owner] });
            S.save();
          }
          results.push({ it, r, action });
        } else if (action === 'unpublish' && it.live) {
          const r = R.unpublish(it, { by: 'scheduler' });
          if (!r.ok) {
            it.schedule = null;
            S.log('Scheduled unpublish failed', R.target(it), U.truncate(r.error, 200), 'scheduler');
            S.notify({ text: `Scheduled take-down did not run: “${U.truncate(R.titleOf(it), 60)}”`, link: R.editHref(it), kind: 'err', roles: ['publisher', 'admin'], users: [it.owner] });
            S.save();
          }
          results.push({ it, r, action });
        } else { it.schedule = null; S.save(); }
      }
    } finally { schedulerBusy = false; }
    return results;
  };

  /* ------------------------------------------------------------------ */
  /* Redirects (CMS-036)                                                  */
  /* ------------------------------------------------------------------ */
  R.redirectProblem = (from, to, ignoreId) => {
    const list = S.state.redirects.filter((r) => r.id !== ignoreId);
    if (!from.startsWith('/')) return { level: 'error', msg: '“From” must start with /' };
    if (!(to.startsWith('/') || Z.isHttpUrl(to))) return { level: 'error', msg: '“To” must be a path starting with / or a full https:// address' };
    if (Z.isTestUrl(to)) return { level: 'error', msg: 'Redirects cannot point to a test site' };
    if (from === to) return { level: 'error', msg: 'A page cannot redirect to itself' };
    if (list.some((r) => r.from === from)) return { level: 'error', msg: `${from} already has a redirect` };
    const map = new Map(list.map((r) => [r.from, r.to]));
    map.set(from, to);
    let cur = to, hops = 0;
    const seen = new Set([from]);
    while (map.has(cur) && hops < 20) {
      if (seen.has(cur)) return { level: 'error', msg: `This would create an endless loop: ${[...seen, cur].join(' → ')}` };
      seen.add(cur); cur = map.get(cur); hops++;
      if (cur === from) return { level: 'error', msg: `This would create an endless loop: ${[...seen, cur].join(' → ')}` };
    }
    if (hops > 0) return { level: 'warn', msg: `Redirect chain of ${hops + 1} hops. Point straight to ${cur} instead.` };
    const live = S.state.content.find((c) => c.live && R.pathOf(c) === from);
    if (live) return { level: 'warn', msg: `${from} is a live page (“${U.truncate(live.title, 40)}”). Visitors will no longer see it.` };
    return null;
  };

  /* ------------------------------------------------------------------ */
  /* Sitemap (CMS-034)                                                    */
  /* ------------------------------------------------------------------ */
  R.sitemap = () => {
    const included = [], excluded = [];
    S.state.content.forEach((c) => {
      const snap = c.live ? R.versionSnap(c, c.live.v) || c : null;
      if (!c.live) { excluded.push({ c, why: c.status === 'unpublished' ? 'Unpublished' : 'Not live yet' }); return; }
      if (snap.seo && snap.seo.index === false) { excluded.push({ c, why: 'Set to noindex' }); return; }
      const loc = S.state.settings.prodBase + R.pathOf(c, snap.slug);
      included.push({ c, loc, lastmod: c.live.at.slice(0, 10) });
    });
    included.sort((a, b) => a.loc.localeCompare(b.loc));
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      included.map((x) => `  <url>\n    <loc>${U.esc(x.loc)}</loc>\n    <lastmod>${x.lastmod}</lastmod>\n  </url>`).join('\n') + '\n</urlset>';
    return { included, excluded, xml };
  };

  /* ------------------------------------------------------------------ */
  /* Usage tracking (CMS-039)                                             */
  /* ------------------------------------------------------------------ */
  R.mediaUsage = (id) => {
    const out = [];
    S.state.content.forEach((c) => {
      const where = [];
      if (c.imageId === id) where.push('main image');
      if ((c.body || '').includes(`data-media="${id}"`)) where.push('body text');
      (c.blocks || []).forEach((b) => { if ((b.data || {}).imageId === id) where.push((R.BLOCKS[b.type] || {}).label || b.type); });
      if (where.length) out.push({ c, where, live: !!c.live });
    });
    return out;
  };

  /* ------------------------------------------------------------------ */
  /* Page templates & approved blocks (CMS-008, CMS-009, CMS-010)         */
  /* ------------------------------------------------------------------ */
  const F = (key, label, type = 'text', extra = {}) => ({ key, label, type, ...extra });
  R.BLOCKS = {
    breadcrumbs: { label: 'Breadcrumbs', icon: 'crumbs', desc: 'Generated from the page address.', fields: [F('note', 'Breadcrumbs are generated automatically from the page address.', 'note')], summary: () => 'Automatic' },
    hero: { label: 'Hero banner', icon: 'hero', desc: 'Main heading, intro, image and button.', fields: [F('heading', 'Heading', 'text', { req: true }), F('subheading', 'Intro text', 'textarea'), F('ctaLabel', 'Button label'), F('ctaUrl', 'Button link', 'url'), F('imageId', 'Background image', 'media'), F('showForm', 'Show the approved eligibility form', 'toggle')], summary: (d) => d.heading },
    stats: { label: 'Highlights strip', icon: 'stats', desc: '2–4 short facts such as rate and limit.', fields: [F('items', 'Highlights', 'list', { item: [F('value', 'Value'), F('label', 'Label')], min: 2, max: 4 })], summary: (d) => (d.items || []).map((x) => x.value).join(' · ') },
    text: { label: 'Text section', icon: 'text', desc: 'Heading and formatted text.', fields: [F('heading', 'Heading'), F('body', 'Text', 'rich')], summary: (d) => d.heading || U.truncate(U.plain(d.body), 70) },
    cards: { label: 'Card grid', icon: 'cards', desc: 'Product or feature cards with links.', fields: [F('heading', 'Heading'), F('intro', 'Intro', 'textarea'), F('items', 'Cards', 'list', { item: [F('title', 'Title'), F('text', 'Text', 'textarea'), F('linkLabel', 'Link label'), F('url', 'Link', 'url')], max: 6 })], summary: (d) => `${d.heading || 'Cards'} · ${(d.items || []).length}` },
    steps: { label: 'Steps', icon: 'steps', desc: 'Numbered how-it-works steps.', fields: [F('heading', 'Heading'), F('items', 'Steps', 'list', { item: [F('title', 'Title'), F('text', 'Text', 'textarea')], max: 6 })], summary: (d) => `${d.heading || 'Steps'} · ${(d.items || []).length}` },
    compare: { label: 'Comparison', icon: 'compare', desc: 'Two columns, for example Pledge vs Sell.', fields: [F('heading', 'Heading'), F('leftTitle', 'Left column title'), F('leftPoints', 'Left points (one per line)', 'textarea'), F('rightTitle', 'Right column title'), F('rightPoints', 'Right points (one per line)', 'textarea')], summary: (d) => d.heading },
    faq: { label: 'FAQ', icon: 'faq', desc: 'Questions and answers (adds FAQ schema).', fields: [F('heading', 'Heading'), F('items', 'Questions', 'list', { item: [F('q', 'Question'), F('a', 'Answer', 'textarea')], max: 15 })], summary: (d) => `${d.heading || 'FAQ'} · ${(d.items || []).length} questions` },
    table: { label: 'Table', icon: 'table', desc: 'Simple table, cells separated by |.', fields: [F('heading', 'Heading'), F('csv', 'Rows: one per line, cells separated by | (first row is the header)', 'textarea', { mono: true })], summary: (d) => `${d.heading || 'Table'} · ${String(d.csv || '').split('\n').filter(Boolean).length} rows` },
    cta: { label: 'Call to action', icon: 'cta', desc: 'Banner with one button.', fields: [F('heading', 'Heading'), F('text', 'Text', 'textarea'), F('buttonLabel', 'Button label'), F('buttonUrl', 'Button link', 'url')], summary: (d) => d.heading },
    links: { label: 'Related links', icon: 'link', desc: 'A list of links or documents.', fields: [F('heading', 'Heading'), F('items', 'Links', 'list', { item: [F('label', 'Label'), F('url', 'Link', 'url')], max: 12 })], summary: (d) => `${d.heading || 'Links'} · ${(d.items || []).length}` },
    embed: { label: 'Approved component', icon: 'component', desc: 'Calculator, form or list built by developers.', fields: [F('component', 'Component', 'select', { options: ['LAMF calculator', 'LAS calculator', 'Eligibility form', 'Blog list (latest 3)', 'Investor documents list'] })], summary: (d) => d.component },
    disclaimer: { label: 'Disclaimer', icon: 'shield', desc: 'Compliance-approved text. Cannot be edited here.', locked: true, fields: [F('variant', 'Disclaimer', 'disclaimer')], summary: (d) => ((S.state.settings.disclaimers.find((x) => x.id === (d.variant || 'standard')) || {}).name || 'Standard') },
  };
  R.TEMPLATES = {
    product: { name: 'Product page', desc: 'For loan products such as LAMF and LAS.', blocks: ['breadcrumbs', 'hero', 'stats', 'cards', 'steps', 'faq', 'disclaimer'], schema: 'FinancialProduct' },
    calculator: { name: 'Calculator page', desc: 'Hero, approved calculator and estimate disclaimer.', blocks: ['breadcrumbs', 'hero', 'embed', 'text', 'faq', 'disclaimer'], schema: 'WebPage' },
    landing: { name: 'Landing / campaign page', desc: 'Hero with form, highlights, cards and FAQs.', blocks: ['hero', 'stats', 'cards', 'cta', 'faq', 'disclaimer'], schema: 'WebPage' },
    company: { name: 'Company page', desc: 'About, contact, investors and similar pages.', blocks: ['breadcrumbs', 'hero', 'text', 'disclaimer'], schema: 'WebPage' },
    legal: { name: 'Policy / legal page', desc: 'Long-form policy text with documents.', blocks: ['breadcrumbs', 'hero', 'text', 'links', 'disclaimer'], schema: 'WebPage' },
  };
  R.blockDefaults = (type, template) => {
    const d = {
      hero: { heading: '', subheading: '', ctaLabel: '', ctaUrl: '', imageId: null, showForm: false },
      stats: { items: [{ value: '{{rate_from}}%*', label: 'Interest from' }, { value: '{{max_limit}}', label: 'Borrow limit' }] },
      text: { heading: '', body: '' },
      cards: { heading: '', intro: '', items: [{ title: '', text: '', linkLabel: '', url: '' }] },
      steps: { heading: 'How it works', items: [{ title: '', text: '' }] },
      compare: { heading: '', leftTitle: 'If You Pledge', leftPoints: '', rightTitle: 'If You Sell', rightPoints: '' },
      faq: { heading: 'Frequently asked questions', items: [{ q: '', a: '' }] },
      table: { heading: '', csv: 'Column 1 | Column 2\nValue | Value' },
      cta: { heading: '', text: '', buttonLabel: 'Check Eligibility', buttonUrl: '/loan-against-mutual-fund' },
      links: { heading: 'Related links', items: [{ label: '', url: '' }] },
      embed: { component: template === 'calculator' ? 'LAMF calculator' : 'Eligibility form' },
      disclaimer: { variant: template === 'calculator' ? 'calculator' : 'standard' },
      breadcrumbs: {},
    }[type];
    return U.clone(d || {});
  };
  R.newBlock = (type, template) => ({ id: 'BLK-' + U.rand(6), type, data: R.blockDefaults(type, template) });

  R.SCHEMAS = {
    BlogPosting: { name: 'Article (BlogPosting)', fields: ['headline ← title', 'description ← meta description', 'image ← main image', 'author ← author profile', 'datePublished ← first publish', 'dateModified ← last publish'] },
    FinancialProduct: { name: 'Financial product', fields: ['name ← title', 'description ← meta description', 'provider ← Shriram Credit (fixed)', 'interestRate ← {{rate_from}}', 'feesAndCommissionsSpecification ← link to charges page'] },
    FAQPage: { name: 'FAQ page', fields: ['mainEntity ← every FAQ block question and answer'] },
    WebPage: { name: 'Web page', fields: ['name ← title', 'description ← meta description', 'breadcrumb ← page address'] },
    FinancialService: { name: 'Organisation (home page)', fields: ['name, logo, address, telephone ← company settings (fixed)'] },
  };

  /* New, empty content item */
  R.newContent = (type, template = 'product') => {
    const me = S.me();
    const it = {
      id: null, type, template: type === 'article' ? 'article' : template, title: '', slug: '', category: '', summary: '', body: '', blocks: [],
      authorId: '', imageId: null, imageAlt: null, imageDecorative: false, related: [],
      seo: { title: '', description: '', h1: '', canonical: '', index: true, follow: true, schema: type === 'article' ? 'BlogPosting' : (R.TEMPLATES[template] || {}).schema || 'WebPage' },
      status: 'draft', owner: me.id, createdAt: U.now(), updatedAt: U.now(), disclaimers: type === 'article' ? ['standard'] : [],
      comments: [], publishLog: [], versions: [], v: 0, approval: null, live: null, schedule: null, lastError: null, submittedBy: null, batchRef: null, externalKey: null,
    };
    if (type === 'page') it.blocks = (R.TEMPLATES[template] || R.TEMPLATES.product).blocks.map((b) => R.newBlock(b, template));
    if (type === 'product' && C.products) {
      // a new product page: the website's product template, starting from a short page
      it.template = C.products.TEMPLATE;
      it.category = 'CAT-06';
      it.disclaimers = [];
      it.seo.schema = 'FinancialProduct';
      it.page = C.products.starter(C.products.uniqueKey('product'));
    }
    return it;
  };
  R.insertNew = (it) => {
    it.id = it.type === 'article' ? S.next('article', 'ART-') : it.type === 'product' ? S.next('product', 'PRD-') : S.next('page', 'PG-');
    S.state.content.unshift(it);
    return it;
  };
})(window.CMS);
