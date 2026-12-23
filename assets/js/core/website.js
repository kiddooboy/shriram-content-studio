/* Shriram Credit CMS: the hand-off to the website (Shriram-Credit-Website repo)
   ---------------------------------------------------------------------------
   The website is a static Astro site. It builds its blog and product pages from one file, the
   site export, that Content Studio produces: format "content-studio/site-export",
   version 2, checked on the website by src/lib/content-studio.ts. It holds the
   blog and the product pages (core/products.js). This module:
   - converts an article's rich text to the website's blocks (p, h2, h3, ul, key points),
   - checks an article against what the website can show (CMS-010, CMS-017),
   - builds the export from what is live (never from drafts),
   - imports the website's current blog word for word (data/website-blog.js),
   - hands the export to this prototype's server, which serves it to the website build.
   Opened as a file (no server), the export can still be downloaded from Settings. */
(function (C) {
  'use strict';
  const W = (C.website = {});
  const S = () => C.store;
  const R = () => C.rules;
  const U = () => C.util;

  W.FORMAT = 'content-studio/site-export';
  W.FEATURED = 3;
  /* The website's blog art: its base path, the copy bundled in assets/media/ and that file's size in bytes (all 800 × 500) */
  W.BLOG_IMAGES = {
    '/images/blog/las': ['las-800.webp', 8322],
    '/images/blog/credit-score': ['credit-score-800.webp', 8318],
    '/images/blog/debt-management': ['debt-management-800.webp', 7810],
    '/images/blog/market-timing': ['market-timing-800.webp', 7598],
    '/images/blog/key-fact-statement': ['key-fact-statement-800.webp', 5766],
    '/images/blog/mutual-funds': ['mutual-funds-800.webp', 5932],
    '/images/blog/mistakes': ['mistakes-800.webp', 6872],
    '/images/blog/documents': ['documents-800.webp', 15044],
  };
  /* Each website article's place in the studio: the ID it has always had here, and its category */
  const PLACES = {
    'how-a-loan-against-securities-can-help': ['ART-0001', 'CAT-01'],
    'mastering-your-credit-score-a-guide-to-smarter-financial-decisions': ['ART-0002', 'CAT-05'],
    'debt-management-strategies-how-to-stay-on-top-of-your-loans': ['ART-0003', 'CAT-04'],
    'common-mistakes-to-avoid-when-borrowing-against-mutual-funds': ['ART-0004', 'CAT-02'],
    'documents-you-need-to-unlock-funds-with-a-loan-against-securities': ['ART-0005', 'CAT-01'],
    'how-loan-against-securities-helps-you-avoid-market-timing-risks': ['ART-0006', 'CAT-01'],
    'why-a-loan-against-mutual-funds-is-a-smart-alternative': ['ART-0007', 'CAT-02'],
    'why-the-key-fact-statement-is-your-best-friend-when-taking-a-loan': ['ART-0008', 'CAT-05'],
  };
  /* The website names the company, not a person, as the author of its articles
     (the article page's structured data), so the studio does the same. */
  const COMPANY = {
    fullName: 'Shriram Credit Company Limited', title: 'The company',
    bio: 'Shriram Credit Company Limited is a Non-Banking Financial Company (Non-Deposit Taking), registered with the Reserve Bank of India.',
    credentials: '', links: [{ label: 'Website', url: 'https://www.shriramcredit.in' }],
  };

  /* Server hand-off is available when the prototype is served by server.js */
  W.served = () => /^https?:$/.test(location.protocol);

  /* ---------------- rich text <-> website blocks ---------------- */
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  W.blocksToHtml = (blocks) => (blocks || []).map((b) => {
    if (b.type === 'p') return `<p>${esc(b.text)}</p>`;
    if (b.type === 'h') return `<h${b.level}>${esc(b.text)}</h${b.level}>`;
    if (b.type === 'ul') return `<ul>${b.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
    if (b.type === 'dl') return `<dl>${b.items.map((t) => `<dt>${esc(t.title)}</dt><dd>${esc(t.text)}</dd>`).join('')}</dl>`;
    return '';
  }).join('');

  /* Text as the website shows it: variables filled in, runs of spaces and line
     breaks made one space (a non-breaking space is kept), ends trimmed. */
  const flat = (node) => {
    const parts = [];
    const walk = (n) => {
      if (n.nodeType === 3) parts.push(n.nodeValue);
      else if (n.nodeType === 1) {
        const tag = n.tagName.toLowerCase();
        if (tag === 'br') parts.push(' ');
        else if (tag === 'span' && n.hasAttribute('data-var')) parts.push(`{{${n.getAttribute('data-var')}}}`);
        else n.childNodes.forEach(walk);
      }
    };
    walk(node);
    return R().renderVars(parts.join('')).replace(/[ \t\r\n]+/g, ' ').trim();
  };
  const INLINE = 'strong,b,em,i,u,s,a,sub,sup,code';

  /* -> { blocks, issues: [{ level, label, detail }] } */
  W.htmlToBlocks = (html) => {
    const doc = new DOMParser().parseFromString('<!doctype html><body>' + (html || '') + '</body>', 'text/html');
    const blocks = [];
    const issues = [];
    const bad = (label, detail) => issues.push({ level: 'error', label, detail });
    const warn = (label, detail) => issues.push({ level: 'warn', label, detail });
    let styled = 0, broken = 0;
    const text = (el) => {
      if (el.querySelector(INLINE)) styled++;
      if (el.querySelector('br')) broken++;
      if (el.querySelector('img')) bad('Images inside the text are not shown on the website', 'Use the main image; inline images are not supported by the article page yet.');
      return flat(el);
    };
    let loose = '';
    const flush = () => { const t = R().renderVars(loose).replace(/[ \t\r\n]+/g, ' ').trim(); if (t) blocks.push({ type: 'p', text: t }); loose = ''; };
    doc.body.childNodes.forEach((n) => {
      if (n.nodeType === 3) { loose += n.nodeValue; return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName.toLowerCase();
      if (tag === 'br') { flush(); return; }
      if (['span', 'strong', 'b', 'em', 'i', 'u', 'a'].includes(tag)) { if (tag !== 'span') styled++; loose += flat(n); return; }
      flush();
      if (tag === 'p' || tag === 'div') { const t = text(n); if (t) blocks.push({ type: 'p', text: t }); }
      else if (tag === 'h2' || tag === 'h3') { const t = text(n); if (t) blocks.push({ type: 'h', level: +tag[1], text: t }); }
      else if (/^h[1456]$/.test(tag)) bad(`${tag.toUpperCase()} headings are not shown on the website`, 'Use Heading 2 or Heading 3.');
      else if (tag === 'ul') {
        const items = Array.from(n.children).filter((li) => li.tagName === 'LI').map(text).filter(Boolean);
        if (n.querySelector('ul,ol')) bad('Lists inside lists are not shown on the website', 'Keep each list one level deep.');
        if (items.length) blocks.push({ type: 'ul', items });
      } else if (tag === 'ol') bad('Numbered lists are not shown on the website yet', 'Use a bulleted list, or headings for steps.');
      else if (tag === 'dl') {
        const items = [];
        let cur = null;
        Array.from(n.children).forEach((c) => {
          if (c.tagName === 'DT') { cur = { title: text(c), text: '' }; items.push(cur); }
          else if (c.tagName === 'DD') { if (!cur || cur.text) { cur = { title: '', text: '' }; items.push(cur); } cur.text = text(c); }
        });
        if (items.some((i) => !i.title || !i.text)) bad('A key point is missing its title or its text', 'Each key point needs both.');
        else if (items.length) blocks.push({ type: 'dl', items });
      } else if (tag === 'blockquote') bad('Quotes are not shown on the website yet', 'Use a paragraph.');
      else if (tag === 'table') bad('Tables are not shown in articles on the website yet', 'Use a bulleted list or key points.');
      else if (tag === 'img' || tag === 'figure') bad('Images inside the text are not shown on the website', 'Use the main image; inline images are not supported by the article page yet.');
      else if (tag === 'hr') warn('Divider lines are left out on the website');
      else { const t = text(n); if (t) blocks.push({ type: 'p', text: t }); }
    });
    flush();
    if (styled) warn('Bold, italic and links show as plain text on the website', 'The article page shows plain text only for now.');
    if (broken) warn('Line breaks inside a paragraph become spaces on the website');
    if (!blocks.length) bad('The body has no text the website can show');
    return { blocks, issues };
  };

  /* ---------------- articles against the website ---------------- */
  W.imageOf = (it) => {
    const m = it.imageId ? S().media(it.imageId) : null;
    return { m, path: (m && m.sitePath) || null, alt: R().renderVars(it.imageAlt != null && it.imageAlt !== '' ? it.imageAlt : (m && m.alt) || '').trim() };
  };
  /* While a publish is being sent, that item counts as live at the version being sent (R.publish in core/rules.js).
     Only the export sees this: the item itself changes once the website has the update. */
  let pendingLive = null;
  W.asLive = (c) => (pendingLive && c && pendingLive.id === c.id ? Object.assign({}, c, { live: pendingLive.live }) : c);
  W.liveArticles = () => S().state.content
    .map(W.asLive)
    .filter((c) => c.type === 'article' && c.live)
    .map((c) => ({ c, s: R().versionSnap(c, c.live.v) || c }));
  const otherFeatured = (it) => W.liveArticles().filter(({ c, s }) => c.id !== it.id && (s.listing || {}).featured).length;

  /* Checks shown in the editor's Checks box; errors stop publishing (CMS-017: nothing half-made reaches the site) */
  W.articleIssues = (it) => {
    const out = [];
    const add = (key, level, label, detail = '') => out.push({ key, level, label, detail });
    const conv = W.htmlToBlocks(it.body);
    conv.issues.forEach((x, i) => add('site-body-' + i, x.level, `Website: ${/^[A-Z][a-z]/.test(x.label) ? x.label.charAt(0).toLowerCase() + x.label.slice(1) : x.label}`, x.detail || ''));
    const img = W.imageOf(it);
    if (!it.imageId) add('site-image', 'error', 'Website: choose a main image', 'Every article on the website shows one of its blog images.');
    else if (!img.path) add('site-image', 'error', 'Website: this image is not on the website yet', 'Choose one of the website’s blog images. New art is added to the website first (public/images/blog/).');
    else if (!img.alt) add('site-image', 'error', 'Website: the main image needs alt text');
    if (/[\r\n]/.test(it.summary || '')) add('site-summary', 'warn', 'Website: line breaks in the summary become spaces');
    if ((it.listing || {}).featured && otherFeatured(it) >= W.FEATURED) add('site-featured', 'error', `Website: ${W.FEATURED} other articles are already featured`, 'Turn off “Feature on the homepage” on one of them first.');
    if (!out.some((x) => x.level === 'error')) add('site', 'ok', `Website: ready · ${conv.blocks.length} blocks`);
    return out;
  };

  /* ---------------- the export ---------------- */
  const clean = (s) => R().renderVars(String(s || '')).replace(/[ \t\r\n]+/g, ' ').trim();
  /* -> { data, errors: [string], notes: [string] } from live versions only */
  W.buildExport = () => {
    const errors = [];
    const notes = [];
    const list = W.liveArticles();
    // Blogs page order: articles without a position first (newest first), then by position
    list.sort((a, b) => {
      const pa = (a.s.listing || {}).order, pb = (b.s.listing || {}).order;
      const ha = Number.isFinite(pa), hb = Number.isFinite(pb);
      if (ha !== hb) return ha ? 1 : -1;
      if (ha && pa !== pb) return pa - pb;
      return String(b.c.live.at).localeCompare(String(a.c.live.at));
    });
    const articles = list.map(({ c, s }) => {
      const name = `“${U().truncate(s.title || c.id, 50)}”`;
      const conv = W.htmlToBlocks(s.body);
      conv.issues.filter((x) => x.level === 'error').forEach((x) => errors.push(`${name}: ${x.label}`));
      const img = W.imageOf(s);
      if (!img.path) errors.push(`${name}: the main image is not one of the website’s blog images`);
      if (!img.alt) errors.push(`${name}: the main image has no alt text`);
      const seo = s.seo || {};
      const a = { slug: s.slug, title: clean(s.title), excerpt: clean(s.summary) };
      if (clean(seo.crumb)) a.crumb = clean(seo.crumb);
      Object.assign(a, { image: img.path || '', alt: img.alt, featured: !!(s.listing || {}).featured });
      const so = {};
      if (clean(seo.title)) so.title = clean(seo.title);
      if (clean(seo.description)) so.description = clean(seo.description);
      if (Object.keys(so).length) a.seo = so;
      a.body = conv.blocks;
      a.cms = { id: c.id, version: c.live.v, publishedAt: c.live.at };
      return a;
    });
    const featured = articles.filter((a) => a.featured);
    if (featured.length > W.FEATURED) errors.push(`${featured.length} live articles are featured; the homepage shows ${W.FEATURED}`);
    else if (featured.length < W.FEATURED && articles.length >= W.FEATURED) {
      const fill = articles.filter((a) => !a.featured).slice(0, W.FEATURED - featured.length);
      fill.forEach((a) => { a.featured = true; });
      notes.push(`Fewer than ${W.FEATURED} live articles are featured, so the homepage also shows ${fill.map((a) => `“${U().truncate(a.title, 40)}”`).join(' and ')}.`);
    }
    if (!articles.length) errors.push('No articles are live');
    // the product pages: live versions only, checked against the website's rules (core/products.js)
    const products = C.products ? C.products.buildExport() : { pages: [], errors: ['Product pages are not loaded in this studio'] };
    errors.push(...products.errors);
    const now = new Date();
    const data = {
      format: W.FORMAT, version: 2,
      exportId: `cs-${now.toISOString().replace(/\D/g, '').slice(0, 14)}-${U().rand(4).toLowerCase()}`,
      generatedAt: now.toISOString(),
      environment: S().state.env === 'prod' ? 'production' : 'uat',
      blog: { articles },
      products: { pages: products.pages },
    };
    return { data, errors, notes };
  };

  W.download = () => {
    const { data, errors } = W.buildExport();
    const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'content-studio-export.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return { data, errors };
  };

  /* ---------------- hand-off to the server ---------------- */
  /* The server commits the export into the website repository, which starts the
     website build. -> { ok, skipped?, exportId?, website?: { configured, commit?, url?, unchanged? }, error? } */
  W.push = async (reason, { pending = null } = {}) => {
    if (!W.served()) return { ok: true, skipped: true };
    pendingLive = pending && pending.id && pending.live ? pending : null;
    let built;
    try { built = W.buildExport(); } finally { pendingLive = null; }
    const { data, errors, notes } = built;
    try {
      const res = await fetch('api/website/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Content-Studio': '1' },
        body: JSON.stringify({ reason: String(reason || ''), export: data, errors, notes }),
      });
      // served by some other web server, with no hand-off: publishing carries on as before
      if (res.status === 404 || res.status === 405) return { ok: true, skipped: true, noApi: true };
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: body.error || `HTTP ${res.status}` };
      const website = body.website || { configured: false };
      S().state.website = { exportId: data.exportId, at: data.generatedAt, errors, notes, website };
      return { ok: true, exportId: data.exportId, errors, website };
    } catch (e) {
      return { ok: false, error: 'the Content Studio server did not answer' };
    }
  };
  W.status = async () => {
    if (!W.served()) return null;
    try {
      const r = await fetch('api/website/status', { headers: { 'X-Content-Studio': '1' } });
      if (r.status === 404 || r.status === 405) return { noApi: true }; // a static host (for example GitHub Pages): no hand-off server
      return r.ok ? r.json() : null;
    } catch (e) { return null; }
  };

  /* ---------------- the website's blog, taken over word for word ---------------- */
  W.isSiteArticle = (c) => {
    const src = window.CMS_WEBSITE_BLOG;
    return !!(src && src.blog) && c.type === 'article' && src.blog.articles.some((a) => a.slug === c.slug);
  };

  /* The author profile for the company; made once, already approved and live. */
  W.companyAuthor = (st, at) => {
    let a = st.authors.find((x) => x.company);
    if (a) return a;
    st.counters.author = (st.counters.author || 0) + 1;
    a = Object.assign(U().clone(COMPANY), {
      id: 'AUT-' + U().pad(st.counters.author, 3), company: true, status: 'published', v: 1, owner: 'system',
      createdAt: at, updatedAt: at, comments: [], submittedBy: null,
      approval: { by: 'system', at, v: 1 }, live: { v: 1, at, by: 'system' },
      publishLog: [{ at, by: 'system', v: 1, result: 'success', jobRef: '', message: 'Matches the website: its articles name the company as the author' }],
    });
    a.versions = [{ v: 1, at, by: 'system', note: 'Set up from the website', snapshot: S().authorSnap(a) }];
    st.authors.unshift(a);
    return a;
  };

  /* Applies data/website-blog.js (the website's own export) word for word: each of its
     articles gets one version, made by the system, live, exactly as the website shows it.
     Articles missing from the studio are created. skip(item) leaves an article alone
     (someone has worked on it in the studio since). -> number of articles taken over */
  W.importBlog = (state, { at = new Date().toISOString(), skip = () => false } = {}) => {
    const src = window.CMS_WEBSITE_BLOG;
    if (!src || !src.blog) return 0;
    const st = state;
    // the blog art as media, each knowing its place on the website
    Object.entries(W.BLOG_IMAGES).forEach(([sitePath, [file, size]]) => {
      let m = st.media.find((x) => x.sitePath === sitePath) || st.media.find((x) => x.name === file || (x.src || '').endsWith('/' + file));
      const a = src.blog.articles.find((x) => x.image === sitePath);
      if (!m) {
        st.counters.media = (st.counters.media || 0) + 1;
        m = { id: 'MED-' + U().pad(st.counters.media, 3), name: file, type: 'image/webp', size, width: 800, height: 500, alt: '', decorative: false, title: 'Blog: ' + file.replace(/-800\.webp$/, '').replace(/-/g, ' '), src: 'assets/media/' + file, uploadedBy: 'system', uploadedAt: at };
        st.media.push(m);
      }
      Object.assign(m, { sitePath, name: file, size, width: 800, height: 500, src: 'assets/media/' + file, type: 'image/webp', decorative: false });
      if (a) m.alt = a.alt;
    });
    const author = W.companyAuthor(st, at);
    const taken = new Set(st.content.map((c) => c.id));
    let n = 0;
    src.blog.articles.forEach((a, i) => {
      let it = st.content.find((c) => c.type === 'article' && c.slug === a.slug);
      if (it && skip(it)) return;
      const [placeId, category] = PLACES[a.slug] || [];
      if (!it) {
        let id = placeId && !taken.has(placeId) ? placeId : null;
        while (!id || taken.has(id)) { st.counters.article = (st.counters.article || 0) + 1; id = 'ART-' + U().pad(st.counters.article); }
        taken.add(id);
        if (placeId === id) st.counters.article = Math.max(st.counters.article || 0, +id.slice(4));
        it = { id, type: 'article', template: 'article', blocks: [], slug: a.slug, category: category || '', seo: { h1: '', canonical: '', index: true, follow: true, schema: 'BlogPosting' } };
        st.content.push(it);
      }
      const m = st.media.find((x) => x.sitePath === a.image);
      const short = a.title.length > 40 ? a.title.split(' - ')[0] : a.title;
      Object.assign(it, {
        title: a.title, summary: a.excerpt, body: W.blocksToHtml(a.body),
        imageId: m ? m.id : null, imageAlt: null, imageDecorative: false,
        listing: { featured: !!a.featured, order: i + 1 },
        category: it.category || category || '', authorId: author.id, related: [], disclaimers: ['standard'],
        status: 'published', owner: 'system', createdAt: at, updatedAt: at, v: 1,
        comments: [], schedule: null, lastError: null, submittedBy: null, batchRef: null, externalKey: null,
        approval: { by: 'system', at, v: 1 }, live: { v: 1, at, by: 'system', url: null },
        publishLog: [{ at, by: 'system', v: 1, result: 'success', jobRef: '', message: 'Already live on the website when Content Studio took it over' }],
      });
      it.seo = Object.assign({}, it.seo, { title: `${short} | Shriram Credit`, description: a.excerpt, crumb: a.crumb || '' });
      it.versions = [{ v: 1, at, by: 'system', note: `Imported word for word from the website (${src.exportId})`, snapshot: S().contentSnap(it) }];
      n++;
    });
    st.websiteImport = { exportId: src.exportId, at, articles: n };
    return n;
  };
})(window.CMS);
