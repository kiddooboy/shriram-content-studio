/* Shriram Credit CMS: the hand-off to the website (Shriram-Credit-Website repo)
   ---------------------------------------------------------------------------
   The website is a static Astro site. It builds its blog from one file, the
   site export, that Content Studio produces: format "content-studio/site-export",
   version 1, checked on the website by src/lib/content-studio.ts. This module:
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
  /* The website's blog art: its base path and the copy bundled in assets/media/ */
  W.BLOG_IMAGES = {
    '/images/blog/las': 'las-800.webp',
    '/images/blog/credit-score': 'credit-score-800.webp',
    '/images/blog/debt-management': 'debt-management-800.webp',
    '/images/blog/market-timing': 'market-timing-800.webp',
    '/images/blog/key-fact-statement': 'key-fact-statement-800.webp',
    '/images/blog/mutual-funds': 'mutual-funds-800.webp',
    '/images/blog/mistakes': 'mistakes-800.webp',
    '/images/blog/documents': 'documents-800.webp',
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
  W.liveArticles = () => S().state.content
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
    const now = new Date();
    const data = {
      format: W.FORMAT, version: 1,
      exportId: `cs-${now.toISOString().replace(/\D/g, '').slice(0, 14)}-${U().rand(4).toLowerCase()}`,
      generatedAt: now.toISOString(),
      environment: S().state.env === 'prod' ? 'production' : 'uat',
      blog: { articles },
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
  /* -> { ok, skipped?, exportId?, error? } */
  W.push = async (reason) => {
    if (!W.served()) return { ok: true, skipped: true };
    const { data, errors, notes } = W.buildExport();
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
      S().state.website = { exportId: data.exportId, at: data.generatedAt, errors, notes, dispatch: body.dispatch || null };
      return { ok: true, exportId: data.exportId, errors, dispatch: body.dispatch };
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

  /* ---------------- one-time import of the website's blog ---------------- */
  /* Applies data/website-blog.js (the website's own export) to the articles
     with the same web address, word for word. On a fresh seed it becomes v1;
     on older saved data it is a new version, made live, recorded in the log. */
  W.importBlog = (state, { fresh = false } = {}) => {
    const src = window.CMS_WEBSITE_BLOG;
    if (!src || !src.blog) return 0;
    const st = state;
    // the blog art as media, each knowing its place on the website
    Object.entries(W.BLOG_IMAGES).forEach(([sitePath, file]) => {
      let m = st.media.find((x) => x.sitePath === sitePath) || st.media.find((x) => x.name === file || (x.src || '').endsWith('/' + file));
      const a = src.blog.articles.find((x) => x.image === sitePath);
      if (!m) {
        st.counters.media = (st.counters.media || 0) + 1;
        m = { id: 'MED-' + U().pad(st.counters.media, 3), name: file, type: 'image/webp', size: 0, width: 800, height: 500, alt: '', decorative: false, title: 'Blog: ' + file.replace(/-800\.webp$/, '').replace(/-/g, ' '), src: 'assets/media/' + file, uploadedBy: 'USR-01', uploadedAt: new Date().toISOString() };
        st.media.push(m);
      }
      m.sitePath = sitePath;
      if (a) m.alt = a.alt;
    });
    let n = 0;
    src.blog.articles.forEach((a, i) => {
      const it = st.content.find((c) => c.type === 'article' && c.slug === a.slug);
      if (!it) return;
      if (!fresh && it.v !== (it.live || {}).v) return; // unpublished edits in progress: leave them alone
      const m = st.media.find((x) => x.sitePath === a.image);
      const title = a.title.length > 40 ? a.title.split(' - ')[0] : a.title;
      Object.assign(it, {
        title: a.title, summary: a.excerpt, body: W.blocksToHtml(a.body),
        imageId: m ? m.id : null, imageAlt: null, imageDecorative: false,
        listing: { featured: !!a.featured, order: i + 1 },
      });
      it.seo = Object.assign({}, it.seo, { title: `${title} | Shriram Credit`, description: a.excerpt, crumb: a.crumb || '' });
      const snap = S().contentSnap(it);
      if (fresh) {
        it.versions = [{ v: 1, at: it.updatedAt, by: it.owner, note: 'Imported from current website', snapshot: snap }];
      } else {
        const at = new Date().toISOString();
        it.v = (it.v || 1) + 1;
        it.versions = [{ v: it.v, at, by: 'system', note: `Imported word for word from the website (${src.exportId})`, snapshot: snap }, ...(it.versions || [])];
        it.updatedAt = at;
        it.approval = { by: 'system', at, v: it.v };
        if (it.live) it.live = Object.assign({}, it.live, { v: it.v });
      }
      n++;
    });
    st.websiteImport = { exportId: src.exportId, at: new Date().toISOString(), articles: n };
    return n;
  };
})(window.CMS);
