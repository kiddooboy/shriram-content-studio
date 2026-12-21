/* Bulk upload: versioned templates (CMS-021), Excel/CSV upload (CMS-020), checks before anything is created (CMS-022),
   row-by-row report (CMS-023), partly-good files (CMS-024), preview & approval (CMS-025), background publishing in
   groups (CMS-026), retries without duplicates (CMS-027), final report (CMS-028) and upload history (CMS-049). */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, R = C.rules, UI = C.ui, Z = C.sanitize;
  const esc = U.esc;
  C.views = C.views || {};

  const MAX_ROWS = 500;
  const MAX_FILE_MB = 5;
  const st = () => S.state.settings;
  /* Real IDs for examples and the sample file: an approved author profile, and the website's blog art by its place on the site */
  const liveAuthorId = () => (S.state.authors.find((a) => a.live) || {}).id || 'AUT-001';
  const artId = (name, fallback) => (S.state.media.find((m) => m.sitePath === '/images/blog/' + name) || {}).id || fallback;

  /* ---- Templates (CMS-021). Older versions are rejected. ---- */
  const col = (name, req, rule, example) => ({ name, req, rule, example });
  const TPL = {
    articles: {
      name: 'New articles', version: '1.2', type: 'article', icon: 'doc', desc: 'Create blog articles. Each row becomes a draft article that goes to review.',
      cols: () => [
        col('external_key', true, 'Your own unique reference for the row. Uploading the same key again never creates a duplicate.', 'blog-2027-001'),
        col('title', true, '10–120 characters. Shown as the H1.', 'How to Read Your Loan Statement'),
        col('slug', false, 'Lowercase letters, numbers and hyphens. Made from the title if empty.', 'how-to-read-your-loan-statement'),
        col('category', true, 'Category ID or exact name.', 'CAT-04'),
        col('author_id', true, 'ID of an approved author profile.', liveAuthorId()),
        col('summary', true, 'One or two sentences.', 'A line-by-line guide to your monthly loan statement.'),
        col('body', true, 'At least 20 words. Leave a blank line between paragraphs; start a line with “## ” for a heading. HTML is cleaned.', 'Your statement shows…'),
        col('seo_title', false, `Guidance: ${st().seoTitleMin}–${st().seoTitleMax} characters.`, 'How to Read Your Loan Statement | Shriram Credit'),
        col('meta_description', false, `Guidance: ${st().metaMin}–${st().metaMax} characters.`, 'Understand each line of your loan statement…'),
        col('image_id', true, 'One of the website’s blog images, by its Media ID.', artId('credit-score', 'MED-002')),
        col('image_alt', false, 'Required if the library image has no alt text.', ''),
        col('index', false, 'yes or no. Default yes.', 'yes'),
      ],
    },
    pages: {
      name: 'New landing pages', version: '1.0', type: 'page', icon: 'pages', desc: 'Create campaign or product pages from an approved template, with hero text and SEO fields.',
      cols: () => [
        col('external_key', true, 'Your own unique reference for the row.', 'campaign-diwali-01'),
        col('title', true, '10–120 characters.', 'Diwali Offer: Loan Against Mutual Fund'),
        col('slug', true, 'Lowercase letters, numbers, hyphens; “/” allowed for sub-pages.', 'offers/diwali-lamf'),
        col('template', true, `One of: ${Object.keys(R.TEMPLATES).join(', ')}.`, 'landing'),
        col('section', false, 'Page section ID or name.', 'CAT-10'),
        col('hero_heading', true, 'Main heading in the hero banner.', 'Celebrate without selling your funds'),
        col('hero_intro', false, 'Short intro under the heading.', 'Rates from {{rate_from}}%* p.a.'),
        col('cta_label', false, 'Button text.', 'Check Eligibility'),
        col('cta_url', false, 'Internal path (/…) or https:// address.', '/loan-against-mutual-fund'),
        col('seo_title', false, `Guidance: ${st().seoTitleMin}–${st().seoTitleMax} characters.`, ''),
        col('meta_description', false, `Guidance: ${st().metaMin}–${st().metaMax} characters.`, ''),
        col('index', false, 'yes or no. Default yes.', 'no'),
      ],
    },
    updates: {
      name: 'Update SEO fields', version: '1.1', type: 'update', icon: 'refresh', desc: 'Change SEO title, meta description, summary or index settings on existing content.',
      cols: () => [
        col('content_id', true, 'ID of an existing article or page.', 'ART-0003'),
        col('seo_title', false, 'Leave empty to keep the current value.', ''),
        col('meta_description', false, 'Leave empty to keep the current value.', ''),
        col('summary', false, 'Leave empty to keep the current value.', ''),
        col('index', false, 'yes or no. Empty keeps the current value.', ''),
      ],
    },
  };

  const KIND_LABEL = { articles: 'New articles', pages: 'New pages', updates: 'SEO updates' };
  const templateCsv = (kind, rows = []) => U.csvStringify([['#template', kind, TPL[kind].version], TPL[kind].cols().map((c) => c.name), ...rows]);

  /* Sample with deliberate problems, to see the row-by-row report. */
  const sampleRows = () => {
    const aut = liveAuthorId();
    const body = 'Your monthly statement lists the amount you have drawn, the interest charged for the month and the value of your pledged securities.\n\n## Interest for the month\nInterest is charged only on the amount you use, at rates from {{rate_from}}% p.a.\n\n## Drawing power\nYour drawing power changes with the market value of the securities you have pledged.';
    return [
      ['sample-001', 'How to Read Your Loan Against Securities Statement', '', 'CAT-01', aut, 'A line-by-line guide to your monthly loan statement.', body, 'How to Read Your Loan Statement | Shriram Credit', 'Understand drawing power, interest and pledged value on your Loan Against Securities statement, line by line.', artId('las', 'MED-001'), '', 'yes'],
      ['sample-002', 'Five Habits That Keep Your Credit Score Healthy', '', 'Credit & Borrowing', aut, 'Small, regular habits that protect your credit score.', 'Paying on time, keeping card balances low and avoiding many loan applications at once are the habits that matter most for your credit score over the long term.', 'Five Simple Habits That Keep Your Credit Score Healthy Through Every Season of Life | Shriram Credit', '', artId('credit-score', 'MED-002'), '', 'yes'],
      ['sample-003', 'What Compliance Checks Happen Before a Loan Is Approved', '', 'CAT-05', 'AUT-999', 'The checks a lender completes before approving your loan.', 'Before approval, a lender confirms your identity, checks the securities you pledge and reviews your repayment capacity, in line with regulations from the Reserve Bank of India.', '', '', artId('debt-management', 'MED-003'), '', 'yes'],
      ['sample-004', 'Margin Calls Explained Simply', '', 'Market Updates', aut, 'A plain guide to margin calls.', 'If your pledged value falls, the lender may ask you to add securities or repay part of the loan. <a href="https://uatlamf.shriramcredit.in/">See the test calculator</a> for an example with your own numbers today.', '', '', artId('market-timing', 'MED-004'), '', 'yes'],
      ['sample-005', 'How a Loan Against Securities Can Help', 'how-a-loan-against-securities-can-help', 'CAT-01', aut, 'Borrow against your investments without selling them.', 'With a loan against securities you usually pay interest only, every month, on the amount you have used, and repay the principal whenever it suits you best.', '', '', artId('key-fact-statement', 'MED-005'), '', 'yes'],
      ['sample-001', 'Duplicate Row With the Same Key', '', 'CAT-01', aut, 'This row repeats an external key.', 'This row uses the same external key as the first row in the file, so it is rejected to avoid creating the same article twice by mistake.', '', '', '', '', 'yes'],
      ['sample-007', 'Year-End Tax Planning and Your Pledged Funds', '', 'CAT-04', aut, '', 'Year-end is a good time to review your pledged funds, your outstanding amount and any capital gains you may have booked earlier in the year before planning repayments.', '', '', 'MED-099', '', 'maybe'],
    ];
  };

  /* ---- Reading the file ---- */
  async function readRows(file) {
    const n = file.name.toLowerCase();
    if (file.size > MAX_FILE_MB * 1048576) throw new Error(`The file is ${U.bytes(file.size)}. The limit is ${MAX_FILE_MB} MB.`);
    if (n.endsWith('.xlsx')) return U.readXlsx(file);
    if (n.endsWith('.csv')) return U.csvParse(await file.text());
    if (n.endsWith('.xls')) throw new Error('Old .xls files are not supported. Save the sheet as .xlsx or .csv.');
    throw new Error('Upload a .csv or .xlsx file made from one of the templates.');
  }

  const yesNo = (v) => { const s = String(v || '').trim().toLowerCase(); if (!s) return null; if (['yes', 'y', 'true', '1'].includes(s)) return true; if (['no', 'n', 'false', '0'].includes(s)) return false; return 'bad'; };
  const findCat = (v, type) => { const s = String(v || '').trim().toLowerCase(); return S.state.categories.find((c) => c.for === type && (c.id.toLowerCase() === s || c.name.toLowerCase() === s)); };
  const textToHtml = (t) => {
    const s = String(t || '').trim();
    if (/<\/?[a-z][^>]*>/i.test(s)) return Z.html(s);
    return s.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => {
      if (p.startsWith('### ')) return `<h3>${esc(p.slice(4))}</h3>`;
      if (p.startsWith('## ')) { const [h, ...rest] = p.slice(3).split('\n'); return `<h2>${esc(h)}</h2>${rest.length ? `<p>${esc(rest.join(' '))}</p>` : ''}`; }
      return `<p>${esc(p).replace(/\n/g, '<br>')}</p>`;
    }).join('');
  };

  /* ---- Checks (CMS-022/023) ---- */
  function analyse(fileName, raw) {
    const fileIssues = [];
    const rowsIdx = raw.map((r, i) => ({ r: (r || []).map((x) => String(x ?? '')), n: i + 1 })).filter((x) => x.r.some((c) => c.trim()));
    if (!rowsIdx.length) return { fileIssues: [{ sev: 'error', msg: 'The file is empty.' }], rows: [] };
    let kind = null, version = null;
    let head = rowsIdx[0];
    if (head.r[0].trim().toLowerCase() === '#template') {
      kind = head.r[1].trim().toLowerCase(); version = head.r[2].trim();
      rowsIdx.shift();
      head = rowsIdx[0];
      if (!TPL[kind]) return { fileIssues: [{ sev: 'error', msg: `Unknown template “${kind}”. Download a template from the Templates tab.` }], rows: [] };
      if (version !== TPL[kind].version) return { kind, version, fileIssues: [{ sev: 'error', msg: `This file uses the ${TPL[kind].name} template version ${version || '?'}. The current version is ${TPL[kind].version}. Download the latest template and copy your rows into it.` }], rows: [] };
    }
    if (!head) return { fileIssues: [{ sev: 'error', msg: 'The column header row is missing.' }], rows: [] };
    const headers = head.r.map((h) => h.trim().toLowerCase());
    rowsIdx.shift();
    if (!kind) {
      kind = headers.includes('content_id') ? 'updates' : headers.includes('template') ? 'pages' : headers.includes('author_id') ? 'articles' : null;
      if (!kind) return { fileIssues: [{ sev: 'error', msg: 'The columns do not match any template. Download a template from the Templates tab.' }], rows: [] };
      version = TPL[kind].version;
      fileIssues.push({ sev: 'warning', msg: `The “#template” line is missing. The columns look like the ${TPL[kind].name} template v${version}, so the file was checked against it.` });
    }
    const T = TPL[kind];
    const missing = T.cols().filter((c) => c.req && !headers.includes(c.name)).map((c) => c.name);
    if (missing.length) return { kind, version, fileIssues: [...fileIssues, { sev: 'error', msg: `Required column${missing.length > 1 ? 's' : ''} missing: ${missing.join(', ')}.` }], rows: [] };
    const extra = headers.filter((h) => h && !T.cols().some((c) => c.name === h));
    if (extra.length) fileIssues.push({ sev: 'warning', msg: `Unknown column${extra.length > 1 ? 's' : ''} ignored: ${extra.join(', ')}.` });
    if (rowsIdx.length > MAX_ROWS) return { kind, version, fileIssues: [...fileIssues, { sev: 'error', msg: `The file has ${rowsIdx.length} rows. The limit is ${MAX_ROWS} per upload; split it into smaller files.` }], rows: [] };
    if (!rowsIdx.length) return { kind, version, fileIssues: [...fileIssues, { sev: 'error', msg: 'The file has no data rows.' }], rows: [] };

    const seenKeys = new Map(), seenSlugs = new Map(), seenIds = new Map();
    const rows = rowsIdx.map(({ r, n }) => {
      const v = {};
      headers.forEach((h, i) => { v[h] = (r[i] ?? '').trim(); });
      const issues = [];
      const err = (c, msg) => issues.push({ col: c, sev: 'error', msg });
      const warn = (c, msg) => issues.push({ col: c, sev: 'warning', msg });
      Object.entries(v).forEach(([k, x]) => { if (/^[=+@]/.test(x) || /^-[^\d]/.test(x)) warn(k, 'Looks like a spreadsheet formula. It will be imported as plain text.'); });
      const row = { n, v, issues, key: v.external_key || v.content_id || '', title: v.title || '' };

      if (kind === 'updates') {
        const it = S.get(v.content_id);
        if (!v.content_id) err('content_id', 'Required.');
        else if (!it) err('content_id', `${v.content_id} does not exist.`);
        else {
          row.title = it.title;
          if (['review', 'scheduled'].includes(it.status)) err('content_id', `${it.id} is ${R.statusLabel(it.status).toLowerCase()} and locked. Wait until it is decided.`);
          if (seenIds.has(it.id)) err('content_id', `Same content_id as row ${seenIds.get(it.id)}.`); else seenIds.set(it.id, n);
        }
        if (!v.seo_title && !v.meta_description && !v.summary && !v.index) warn('', 'Nothing to change in this row. It will be skipped.');
        if (v.seo_title) { const L = R.renderVars(v.seo_title).length; if (L < st().seoTitleMin || L > st().seoTitleMax) warn('seo_title', `${L} characters; guidance is ${st().seoTitleMin}–${st().seoTitleMax}.`); }
        if (v.meta_description) { const L = R.renderVars(v.meta_description).length; if (L < st().metaMin || L > st().metaMax) warn('meta_description', `${L} characters; guidance is ${st().metaMin}–${st().metaMax}.`); }
        if (yesNo(v.index) === 'bad') err('index', 'Use yes or no.');
        if (it && yesNo(v.index) === false && it.live) warn('index', 'This live page will be removed from search results and the sitemap.');
      } else {
        if (!v.external_key) err('external_key', 'Required.');
        else {
          const prior = S.state.content.find((c) => c.externalKey === v.external_key);
          if (prior) { row.duplicate = prior; issues.push({ col: 'external_key', sev: 'skip', msg: `Already imported as ${prior.id} (batch ${prior.batchRef || '—'}). This row will be skipped, so nothing is created twice.` }); }
          if (seenKeys.has(v.external_key)) err('external_key', `Same external_key as row ${seenKeys.get(v.external_key)}.`); else seenKeys.set(v.external_key, n);
        }
        if (!row.duplicate) {
          if (!v.title) err('title', 'Required.');
          else if (v.title.length > 120) err('title', `${v.title.length} characters; the maximum is 120.`);
          else if (v.title.length < 10) warn('title', 'Very short title.');
          const type = T.type;
          const slug = v.slug ? (type === 'page' ? v.slug.replace(/^\/+|\/+$/g, '') : v.slug) : type === 'article' ? U.slugify(v.title) : '';
          row.slug = slug;
          if (type === 'page' && !v.slug) err('slug', 'Required for pages.');
          else R.slugIssues({ id: null, type, slug }).forEach((s) => (s.level === 'error' ? err('slug', `${s.label}. ${s.detail || ''}`.trim()) : warn('slug', s.label)));
          if (slug && seenSlugs.has(slug)) err('slug', `Same web address as row ${seenSlugs.get(slug)}.`); else if (slug) seenSlugs.set(slug, n);
          if (v.seo_title) { const L = R.renderVars(v.seo_title).length; if (L < st().seoTitleMin || L > st().seoTitleMax) warn('seo_title', `${L} characters; guidance is ${st().seoTitleMin}–${st().seoTitleMax}.`); }
          else warn('seo_title', 'Empty: the title will be used.');
          if (v.meta_description) { const L = R.renderVars(v.meta_description).length; if (L < st().metaMin || L > st().metaMax) warn('meta_description', `${L} characters; guidance is ${st().metaMin}–${st().metaMax}.`); }
          else warn('meta_description', 'Empty: search engines will pick text from the page.');
          if (yesNo(v.index) === 'bad') err('index', 'Use yes or no.');
          const unknownVars = [...new Set(R.varTokens(Object.values(v).join(' ')).filter((k) => !S.variable(k)))];
          if (unknownVars.length) err('', `Unknown variable${unknownVars.length > 1 ? 's' : ''}: ${unknownVars.map((k) => `{{${k}}}`).join(', ')}.`);
        }
        if (!row.duplicate && kind === 'articles') {
          if (!findCat(v.category, 'article')) err('category', v.category ? `“${v.category}” is not an article category.` : 'Required.');
          const a = S.author(v.author_id);
          if (!v.author_id) err('author_id', 'Required.');
          else if (!a) err('author_id', `${v.author_id} does not exist.`);
          else if (!a.live) err('author_id', `${a.fullName}'s profile is not approved yet.`);
          if (!v.summary) err('summary', 'Required.');
          const html = textToHtml(v.body);
          row.html = html;
          if (!v.body) err('body', 'Required.');
          else if (U.words(html) < 20) err('body', `${U.words(html)} words; at least 20 are needed.`);
          if (Z.hasUnsafe(v.body)) warn('body', 'Unsafe code (scripts or event handlers) will be removed.');
          new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').querySelectorAll('a').forEach((x) => {
            const c = R.checkLink(x.getAttribute('href'));
            if (c.level === 'error') err('body', `${c.msg}: ${x.getAttribute('href')}`);
            else if (c.level === 'warn') warn('body', `${c.msg}: ${x.getAttribute('href')}`);
          });
          if (v.image_id) {
            const m = S.media(v.image_id);
            if (!m) err('image_id', `${v.image_id} is not in the media library.`);
            else if (!m.sitePath) err('image_id', `${m.id} is not one of the website’s blog images, so the article could not go live with it.`);
            else if (!m.alt && !m.decorative && !v.image_alt) err('image_alt', `${m.id} has no alt text in the library; add image_alt.`);
          } else err('image_id', `Required: one of the website’s blog images (see the Media library), for example ${artId('las', 'MED-001')}.`);
        }
        if (!row.duplicate && kind === 'pages') {
          if (!R.TEMPLATES[(v.template || '').toLowerCase()]) err('template', v.template ? `“${v.template}” is not a template. Use ${Object.keys(R.TEMPLATES).join(', ')}.` : 'Required.');
          if (v.section && !findCat(v.section, 'page')) warn('section', `“${v.section}” is not a page section; it will be left empty.`);
          if (!v.hero_heading) err('hero_heading', 'Required.');
          if (v.cta_url) { const c = R.checkLink(v.cta_url); if (c.level === 'error') err('cta_url', c.msg); else if (c.level === 'warn') warn('cta_url', c.msg); }
          if (v.cta_url && !v.cta_label) warn('cta_label', 'A button link is set but the label is empty.');
        }
      }
      row.status = issues.some((i) => i.sev === 'error') ? 'error' : row.duplicate ? 'duplicate' : (kind === 'updates' && !v.seo_title && !v.meta_description && !v.summary && !v.index) ? 'skip' : issues.some((i) => i.sev === 'warning') ? 'warning' : 'valid';
      return row;
    });
    return { kind, version, fileIssues, rows, fileName };
  }

  /* ---- Create the batch (CMS-024/025) ---- */
  function createBatch(p) {
    const me = S.me();
    const id = S.next('bulk', `BUL-${new Date().getFullYear()}-`);
    const T = TPL[p.kind];
    const items = [], report = [];
    p.rows.forEach((r) => {
      const base = { row: r.n, key: r.key, title: r.title };
      if (r.status === 'error') { report.push({ ...base, result: 'Not imported', details: r.issues.filter((i) => i.sev === 'error').map((i) => `${i.col ? i.col + ': ' : ''}${i.msg}`).join(' ') }); return; }
      if (r.status === 'duplicate') { report.push({ ...base, id: r.duplicate.id, result: 'Skipped (already imported)', details: `Existing item ${r.duplicate.id}` }); return; }
      if (r.status === 'skip') { report.push({ ...base, result: 'Skipped (nothing to change)', details: '' }); return; }
      let it;
      const v = r.v;
      if (p.kind === 'updates') {
        it = S.get(v.content_id);
        if (v.seo_title) it.seo.title = v.seo_title;
        if (v.meta_description) it.seo.description = v.meta_description;
        if (v.summary) it.summary = v.summary;
        const ix = yesNo(v.index);
        if (ix === true || ix === false) it.seo.index = ix;
        R.saveItem(it, { note: `Bulk update ${id}, row ${r.n}` });
        if (it.status === 'approved') { it.status = 'draft'; it.approval = null; }
      } else {
        it = R.newContent(T.type, T.type === 'page' ? v.template.toLowerCase() : 'product');
        it.title = v.title;
        it.slug = r.slug;
        it.seo.title = v.seo_title || '';
        it.seo.description = v.meta_description || '';
        const ix = yesNo(v.index);
        if (ix === false) it.seo.index = false;
        if (p.kind === 'articles') {
          it.category = findCat(v.category, 'article').id;
          it.authorId = v.author_id;
          it.summary = v.summary;
          it.body = r.html;
          if (v.image_id) { it.imageId = v.image_id; it.imageAlt = v.image_alt || null; }
        } else {
          const sec = findCat(v.section, 'page');
          it.category = sec ? sec.id : '';
          const hero = it.blocks.find((b) => b.type === 'hero');
          if (hero) Object.assign(hero.data, { heading: v.hero_heading, subheading: v.hero_intro || '', ctaLabel: v.cta_label || '', ctaUrl: v.cta_url || '' });
        }
        it.externalKey = v.external_key;
        R.insertNew(it);
        R.saveItem(it, { note: `Bulk upload ${id}, row ${r.n}` });
      }
      it.batchRef = id;
      let result = 'In review';
      if (['draft', 'changes', 'unpublished', 'rejected'].includes(it.status)) {
        const t = R.transition(it, 'review', { silent: true, comment: `Uploaded in batch ${id} (row ${r.n}).` });
        if (!t.ok) result = 'Imported as draft (checks failed)';
      }
      items.push(it.id);
      report.push({ ...base, id: it.id, title: it.title, result, details: r.issues.filter((i) => i.sev === 'warning').map((i) => `${i.col ? i.col + ': ' : ''}${i.msg}`).join(' ') });
    });
    const count = (s) => p.rows.filter((r) => r.status === s).length;
    const rec = {
      id, file: p.fileName, kind: p.kind, version: p.version, at: U.now(), by: me.id,
      total: p.rows.length, valid: count('valid') + count('warning'), invalid: count('error'), warnings: count('warning'), duplicates: count('duplicate'),
      items, status: 'review', results: { approved: 0, published: 0, failed: 0, skipped: count('duplicate') + count('skip') }, report, publish: {},
    };
    S.state.uploads.unshift(rec);
    S.log('Bulk upload sent for review', { kind: 'bulk', id, title: p.fileName }, `${U.plural(items.length, 'item')} in review; ${rec.invalid} rows not imported; ${rec.duplicates || 0} duplicates skipped`);
    if (items.length) S.notify({ text: `Batch ${id} waiting for approval: ${U.plural(items.length, 'item')}`, link: `#/bulk?batch=${id}`, roles: ['approver'] });
    S.save();
    return rec;
  }

  /* ---- Batch state ---- */
  const running = new Set();
  let progressHook = null;
  const batchItems = (rec) => rec.items.map((id) => S.get(id)).filter(Boolean);
  const batchState = (rec) => {
    if (running.has(rec.id)) return 'publishing';
    const items = batchItems(rec);
    if (!items.length) return rec.status;
    const s = items.map((i) => i.status);
    if (s.includes('review')) return 'review';
    if (s.includes('failed')) return 'partial';
    if (s.includes('approved')) return 'approved';
    if (s.includes('published')) return 'completed';
    return 'returned';
  };
  const STATE_CHIP = { review: ['Waiting for approval', 't-blue'], approved: ['Ready to publish', 't-green'], publishing: ['Publishing', 't-purple'], partial: ['Partly failed', 't-red'], completed: ['Completed', 't-live'], returned: ['Sent back', 't-orange'], rejected: ['Rejected', 't-red'] };
  const stateChip = (s) => { const [l, t] = STATE_CHIP[s] || [s, 't-gray']; return `<span class="chip dot ${t}">${l}</span>`; };

  /* ---- Background publishing in groups (CMS-026), idempotent retries (CMS-027) ---- */
  async function runPublish(rec) {
    if (running.has(rec.id)) return;
    if (!R.can('bulk.publish')) { UI.toast(S.state.env === 'prod' ? 'In Production only administrators can publish batches' : 'Your role cannot publish batches', 'err'); return; }
    const targets = batchItems(rec).filter((it) => ['approved', 'failed'].includes(it.status));
    if (!targets.length) { UI.toast('Nothing in this batch is ready to publish', 'info'); return; }
    running.add(rec.id);
    const size = Math.max(1, +st().bulkBatchSize || 5);
    rec.progress = { done: 0, total: targets.length, startedAt: U.now(), groupSize: size };
    rec.publish = rec.publish || {};
    S.log('Batch publishing started', { kind: 'bulk', id: rec.id, title: rec.file }, `${U.plural(targets.length, 'item')} in groups of ${size}`);
    S.save();
    progressHook && progressHook(rec);
    for (let i = 0; i < targets.length; i += size) {
      const group = targets.slice(i, i + size);
      const res = await Promise.all(group.map(async (it) => {
        if (it.live && it.live.v === it.v && it.status === 'published') return { it, r: { ok: true, skipped: true } };
        return { it, r: await R.publish(it) };
      }));
      res.forEach(({ it, r }) => { rec.publish[it.id] = { ok: r.ok, skipped: !!r.skipped, at: U.now(), jobRef: r.jobRef || '', url: r.url || '', error: r.ok ? '' : r.error }; });
      rec.progress.done += group.length;
      S.save();
      progressHook && progressHook(rec);
    }
    running.delete(rec.id);
    const items = batchItems(rec);
    rec.results.published = items.filter((x) => x.status === 'published').length;
    rec.results.failed = items.filter((x) => x.status === 'failed').length;
    rec.status = batchState(rec);
    rec.finishedAt = U.now();
    S.log(rec.results.failed ? 'Batch publishing finished with failures' : 'Batch published', { kind: 'bulk', id: rec.id, title: rec.file }, `${rec.results.published} live, ${rec.results.failed} failed`);
    S.notify({ text: `Batch ${rec.id}: ${rec.results.published} live${rec.results.failed ? `, ${rec.results.failed} failed` : ''}`, link: `#/bulk?batch=${rec.id}`, kind: rec.results.failed ? 'err' : 'ok', roles: ['publisher'], users: [rec.by] });
    S.save();
    UI.toast(`Batch ${rec.id}: ${rec.results.published} live${rec.results.failed ? `, ${rec.results.failed} failed` : ''}`, rec.results.failed ? 'warn' : 'ok', 5000);
    C.app.renderTop();
    progressHook && progressHook(rec);
  }

  /* ---- Final report (CMS-028) ---- */
  const finalReport = (rec) => {
    const byId = {};
    batchItems(rec).forEach((it) => { byId[it.id] = it; });
    return (rec.report || []).map((r) => {
      const it = r.id && byId[r.id];
      const pub = r.id && rec.publish && rec.publish[r.id];
      let result = r.result, details = r.details || '';
      if (it) {
        result = it.status === 'published' ? (pub && pub.skipped ? 'Already live (skipped)' : 'Published') : R.statusLabel(it.status);
        if (it.status === 'published') details = R.siteUrl(it);
        if (it.status === 'failed') details = it.lastError || details;
      }
      return { ...r, result, details, jobRef: (pub && pub.jobRef) || '', url: it && it.status === 'published' ? R.siteUrl(it) : '' };
    });
  };
  const downloadReport = (rec) => {
    const rows = finalReport(rec);
    U.download(`${rec.id}-report.csv`, U.csvStringify([['row', 'key', 'title', 'content_id', 'result', 'live_url', 'job_ref', 'details'], ...rows.map((r) => [r.row, r.key, r.title, r.id || '', r.result, r.url, r.jobRef, r.details])]));
    S.log('Downloaded batch report', { kind: 'bulk', id: rec.id, title: rec.file });
    S.save();
  };

  /* ------------------------------------------------------------------ */
  /* View                                                                 */
  /* ------------------------------------------------------------------ */
  let pending = null;
  let rowFilter = 'all';

  C.views.bulk = (el, { query }) => {
    const tab = query.get('tab') || 'upload';
    const batchId = query.get('batch');
    progressHook = null;
    const head = `<div class="page-head"><div><h1>Bulk Upload <span class="req-tag">CMS-020–028</span></h1>
      <div class="sub">Create or update many items from a spreadsheet. Every row is checked first, then the batch goes through review, approval and publishing like any other content.</div></div>
      ${tab !== 'templates' ? '<div class="head-actions"><a class="btn" href="#/bulk?tab=templates">' + UI.icon('download', 'sm') + 'Templates</a></div>' : ''}</div>
      <div class="tabs"><a class="tab ${tab === 'upload' && !batchId ? 'on' : ''}" href="#/bulk">Upload</a><a class="tab ${tab === 'templates' ? 'on' : ''}" href="#/bulk?tab=templates">Templates</a><a class="tab ${tab === 'history' ? 'on' : ''}" href="#/bulk?tab=history">History <span class="n">${S.state.uploads.length}</span></a>${batchId ? `<span class="tab on">${esc(batchId)}</span>` : ''}</div>`;

    const steps = (on) => {
      const L = ['Upload file', 'Check rows', 'Send for review', 'Approve', 'Publish', 'Report'];
      return `<div class="steps">${L.map((l, i) => `<div class="step ${i + 1 === on ? 'on' : i + 1 < on ? 'done' : ''}"><span class="n">${i + 1 < on ? '✓' : i + 1}</span>${l}</div>`).join('')}</div>`;
    };

    if (batchId) return batchView(el, head, steps, batchId);
    if (tab === 'templates') return templatesView(el, head);
    if (tab === 'history') return historyView(el, head);
    if (pending) return checkView(el, head, steps);
    return uploadView(el, head, steps);
  };

  function uploadView(el, head, steps) {
    const canUp = R.can('bulk.upload');
    const open = S.state.uploads.filter((u) => ['review', 'approved', 'partial', 'publishing'].includes(batchState(u)));
    el.innerHTML = `${head}${steps(1)}
      <div class="dash-grid">
        <div>
          ${canUp ? `<div class="dropzone" id="b-drop" style="padding:44px 28px">${UI.icon('tray')}<h4>Drop a .csv or .xlsx file here</h4><div class="small">Use one of the current templates. Nothing is created until you review the check results.</div>
            <div class="row" style="justify-content:center;margin-top:14px"><button class="btn btn-primary" id="b-pick">${UI.icon('upload', 'sm')}Choose File</button><button class="btn" id="b-sample">Try the sample file</button></div>
            <div class="tiny" style="margin-top:12px">Up to ${MAX_ROWS} rows and ${MAX_FILE_MB} MB per file</div><input type="file" id="b-file" accept=".csv,.xlsx" hidden></div>`
          : `<div class="banner info">${UI.icon('lock')}<div>Your role cannot upload files. Writers and SEO managers can. You can still see templates and history${R.can('bulk.approve') ? ', and approve batches' : ''}.</div></div>`}
          ${open.length ? `<div class="box" style="margin-top:16px"><header class="box-head"><h3>${UI.icon('tray', 'sm')}Batches needing action</h3></header><div class="box-body flush">${open.map((u) => `<a class="list-item" href="#/bulk?batch=${u.id}"><div class="grow"><div class="t1">${esc(u.id)} · ${esc(u.file)}</div><div class="t2">${KIND_LABEL[u.kind] || u.kind} · ${U.plural(u.items.length, 'item')} · ${esc(S.userName(u.by))} · ${U.rel(u.at)}</div></div>${stateChip(batchState(u))}${UI.icon('chevR', 'sm')}</a>`).join('')}</div></div>` : ''}
        </div>
        <div>${UI.box({ title: 'How it works', icon: 'info', collapsible: false, body: `<div class="stack small">
            <div><b>1. Download a template.</b> ${Object.entries(TPL).map(([k, t]) => `${esc(t.name)} v${t.version}`).join(' · ')}. Older versions are rejected.</div>
            <div><b>2. Upload it.</b> Every row is checked: required fields, web addresses, authors, links, images, variables and duplicates.</div>
            <div><b>3. Keep the good rows.</b> Rows with errors are left out and listed in a report you can download and fix.</div>
            <div><b>4. Review and approve.</b> The batch goes to approvers, who can preview each item and approve all or some.</div>
            <div><b>5. Publish in the background.</b> Items go live in groups of ${st().bulkBatchSize}. Failed items can be retried without creating duplicates.</div></div>` })}</div>
      </div>`;
    if (!canUp) return;
    const drop = el.querySelector('#b-drop');
    const file = el.querySelector('#b-file');
    const handle = async (f) => {
      if (!f) return;
      try {
        const raw = await readRows(f);
        pending = analyse(f.name, raw);
        pending.fileName = f.name;
        rowFilter = 'all';
        S.log('Checked bulk file', { kind: 'bulk', id: '', title: f.name }, pending.rows.length ? `${pending.rows.length} rows · ${pending.rows.filter((r) => r.status === 'error').length} with errors` : 'Rejected: ' + (pending.fileIssues[0] || {}).msg);
        S.save();
      } catch (e) { pending = { fileName: f.name, fileIssues: [{ sev: 'error', msg: e.message }], rows: [] }; }
      C.views.bulk(el, { query: new URLSearchParams() });
    };
    el.querySelector('#b-pick').onclick = () => file.click();
    file.onchange = () => handle(file.files[0]);
    el.querySelector('#b-sample').onclick = () => handle(new File([templateCsv('articles', sampleRows())], 'sample-articles-with-errors.csv', { type: 'text/csv' }));
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => handle(e.dataTransfer.files[0]));
  }

  function checkView(el, head, steps) {
    const p = pending;
    const fatal = p.fileIssues.some((i) => i.sev === 'error');
    const count = (s) => p.rows.filter((r) => r.status === s).length;
    const good = count('valid') + count('warning');
    const bad = count('error');
    const filters = [['all', 'All rows', p.rows.length], ['error', 'Errors', bad], ['warning', 'Warnings', count('warning')], ['valid', 'Ready', count('valid')], ['duplicate', 'Duplicates', count('duplicate')], ['skip', 'Skipped', count('skip')]];
    const shown = p.rows.filter((r) => rowFilter === 'all' || r.status === rowFilter);
    const resultChip = { error: '<span class="chip t-red">Error</span>', warning: '<span class="chip t-orange">Ready · warnings</span>', valid: '<span class="chip t-green">Ready</span>', duplicate: '<span class="chip t-gray">Duplicate · skip</span>', skip: '<span class="chip t-gray">Nothing to change</span>' };
    el.innerHTML = `${head}${steps(2)}
      <div class="box" style="margin-bottom:16px"><div class="box-body row wrap" style="gap:14px">
        <span class="bico" style="width:40px;height:40px;border-radius:10px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent)">${UI.icon('file')}</span>
        <div class="grow"><div style="font-weight:600">${esc(p.fileName)}</div><div class="small muted">${p.kind ? `${esc(TPL[p.kind].name)} template v${esc(p.version || '?')}` : 'Template not recognised'} · checked ${U.fmtTime(U.now())}</div></div>
        <button class="btn" id="b-again">${UI.icon('upload', 'sm')}Upload a Different File</button>
      </div></div>
      ${p.fileIssues.map((i) => `<div class="banner ${i.sev === 'error' ? 'err' : 'warn'}">${UI.icon('alert')}<div>${i.sev === 'error' ? '<b>This file cannot be used.</b> ' : ''}${esc(i.msg)}</div></div>`).join('')}
      ${fatal ? '' : `
      <div class="sum-grid"><div class="sum"><div class="v">${p.rows.length}</div><div class="l">Rows in file</div></div><div class="sum ok"><div class="v">${good}</div><div class="l">Ready to import</div></div><div class="sum err"><div class="v">${bad}</div><div class="l">With errors (left out)</div></div><div class="sum warn"><div class="v">${count('warning')}</div><div class="l">Ready, with warnings</div></div></div>
      <div class="tabs">${filters.filter((f) => f[0] === 'all' || f[2]).map(([k, l, n]) => `<button class="tab ${rowFilter === k ? 'on' : ''}" data-rf="${k}">${l} <span class="n">${n}</span></button>`).join('')}</div>
      <div class="table-wrap"><div class="table-scroll"><table class="t">
        <thead><tr><th class="num">Row</th><th>${p.kind === 'updates' ? 'Content' : 'Key / title'}</th><th>Result</th><th>Issues</th></tr></thead>
        <tbody>${shown.map((r) => `<tr><td class="num mono">${r.n}</td><td style="min-width:220px"><div class="row-title" style="font-size:13.5px">${esc(U.truncate(r.title || '(no title)', 70))}</div><div class="row-sub mono">${esc(r.key)}</div></td><td>${resultChip[r.status]}</td>
          <td style="min-width:300px">${r.issues.length ? r.issues.map((i) => `<div style="margin-bottom:4px"><span class="sev ${i.sev === 'skip' ? 'warning' : i.sev}">${i.sev === 'error' ? 'Error' : i.sev === 'skip' ? 'Skip' : 'Warning'}</span> ${i.col ? `<code>${esc(i.col)}</code> ` : ''}<span class="small">${esc(i.msg)}</span></div>`).join('') : '<span class="small muted">No issues</span>'}</td></tr>`).join('') || `<tr><td colspan="4">${UI.empty('check', 'No rows in this view')}</td></tr>`}</tbody>
      </table></div>
      <div class="table-foot"><button class="btn btn-sm" id="b-rep">${UI.icon('download', 'sm')}Download Check Report</button><span>Row numbers match the spreadsheet</span></div></div>
      <div class="box" style="margin-top:16px"><div class="box-body">
        ${bad ? `<label class="check" style="margin-bottom:12px"><input type="checkbox" id="b-ack"><span><b>Leave out the ${U.plural(bad, 'row')} with errors</b> and import the other ${good}. You can fix the left-out rows using the report and upload them again later.</span></label>` : ''}
        <div class="row wrap"><button class="btn btn-primary btn-lg" id="b-go" ${good && !bad ? '' : 'disabled'}>${UI.icon('send', 'sm')}Send ${U.plural(good, 'Item')} for Review</button>
        <span class="small muted">${good ? 'Items are created as drafts and submitted for review together as one batch.' : 'Nothing in this file can be imported. Fix the rows and upload the file again.'}</span></div>
      </div></div>`}`;
    el.querySelector('#b-again').onclick = () => { pending = null; C.views.bulk(el, { query: new URLSearchParams() }); };
    if (fatal) return;
    el.querySelectorAll('[data-rf]').forEach((b) => { b.onclick = () => { rowFilter = b.dataset.rf; checkView(el, head, steps); }; });
    el.querySelector('#b-rep').onclick = () => U.download(`${p.fileName.replace(/\.[^.]+$/, '')}-check-report.csv`, U.csvStringify([['row', 'key', 'title', 'result', 'severity', 'column', 'message'], ...p.rows.flatMap((r) => (r.issues.length ? r.issues.map((i) => [r.n, r.key, r.title, r.status, i.sev, i.col, i.msg]) : [[r.n, r.key, r.title, r.status, '', '', '']]))]));
    const ack = el.querySelector('#b-ack');
    const go = el.querySelector('#b-go');
    if (ack) ack.onchange = () => { go.disabled = !(ack.checked && good); };
    go.onclick = () => {
      const rec = createBatch(p);
      pending = null;
      UI.toast(`Batch ${rec.id} created: ${U.plural(rec.items.length, 'item')} sent for review`, 'ok', 4500);
      C.app.renderTop();
      C.app.go(`#/bulk?batch=${rec.id}`);
    };
  }

  function batchView(el, head, steps, id) {
    const rec = S.state.uploads.find((u) => u.id === id);
    if (!rec) { el.innerHTML = head + UI.empty('alert', 'Batch not found', '', '<a class="btn" href="#/bulk?tab=history">Upload history</a>'); return; }
    const sel = new Set();
    const draw = () => {
      const state = batchState(rec);
      const items = batchItems(rec);
      const inReview = items.filter((i) => i.status === 'review');
      const ready = items.filter((i) => ['approved', 'failed'].includes(i.status));
      const failed = items.filter((i) => i.status === 'failed');
      const published = items.filter((i) => i.status === 'published');
      const stepOn = { review: 4, approved: 5, publishing: 5, partial: 5, completed: 7, returned: 4 }[state] || 6;
      if (!sel.size && state === 'review') inReview.forEach((i) => sel.add(i.id));
      const selfUpload = rec.by === S.me().id && !st().allowSelfApproval;
      const canApprove = R.can('bulk.approve') && R.can('content.approve');
      const canPublish = R.can('bulk.publish');
      const prog = rec.progress && running.has(rec.id) ? rec.progress : null;
      const rows = finalReport(rec);
      el.innerHTML = `${head}${steps(stepOn)}
        <div class="box" style="margin-bottom:16px"><div class="box-body row wrap" style="gap:16px">
          <span class="bico" style="width:40px;height:40px;border-radius:10px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent)">${UI.icon('tray')}</span>
          <div class="grow"><div style="font-weight:600;font-size:15px">${esc(rec.id)} <span class="muted" style="font-weight:400">· ${esc(rec.file)}</span></div>
          <div class="small muted">${KIND_LABEL[rec.kind] || rec.kind} · template v${esc(rec.version || '—')} · uploaded by ${esc(S.userName(rec.by))} · ${U.fmtDateTime(rec.at)} ${U.tzLabel()}</div></div>
          ${stateChip(state)}
        </div></div>
        <div class="sum-grid"><div class="sum"><div class="v">${rec.total}</div><div class="l">Rows in file</div></div><div class="sum ok"><div class="v">${items.length || rec.valid}</div><div class="l">Imported</div></div><div class="sum ${published.length ? 'ok' : ''}"><div class="v">${items.length ? published.length : rec.results.published}</div><div class="l">Live on website</div></div><div class="sum ${failed.length || rec.invalid ? 'err' : ''}"><div class="v">${failed.length} / ${rec.invalid}</div><div class="l">Failed / not imported</div></div></div>
        ${!items.length ? `<div class="banner info">${UI.icon('info')}<div>This batch was completed before item-level history was recorded. ${rec.results.published} items were published, ${rec.invalid} rows were left out.</div></div>` : ''}
        ${state === 'review' ? `<div class="banner info">${UI.icon('seal')}<div><b>Waiting for approval.</b> ${canApprove ? (selfUpload ? 'Company policy: you uploaded this batch, so another approver must approve it.' : 'Preview the items, then approve all or only some of them.') : 'An approver needs to review this batch.'}</div></div>` : ''}
        ${prog ? `<div class="box" style="margin-bottom:16px"><div class="box-body"><div class="row" style="margin-bottom:8px"><b>Publishing in groups of ${prog.groupSize}…</b><span class="grow"></span><span class="small muted">${prog.done} of ${prog.total}</span></div><div class="progress"><i style="width:${Math.round((prog.done / prog.total) * 100)}%"></i></div><div class="tiny muted" style="margin-top:8px">This runs in the background. You can leave this page; you will be notified when it finishes.</div></div></div>` : ''}
        ${state === 'partial' && !prog ? `<div class="banner err">${UI.icon('alert')}<div><b>${U.plural(failed.length, 'item')} failed to publish.</b> The items that went live are not affected. Retrying only sends the failed items, so nothing is published twice.</div></div>` : ''}
        ${state === 'completed' ? `<div class="banner ok">${UI.icon('check')}<div><b>Batch completed.</b> ${U.plural(published.length, 'item')} live. Download the final report for your records.</div></div>` : ''}
        <div class="table-wrap">
          <div class="toolbar">
            ${state === 'review' && canApprove ? `<button class="btn btn-success btn-sm" id="bt-approve" ${selfUpload ? 'disabled' : ''}>${UI.icon('check', 'sm')}Approve Selected (<span id="bt-n">${sel.size}</span>)</button><button class="btn btn-sm" id="bt-back">Send Back Selected</button>` : ''}
            ${['approved', 'partial'].includes(state) && !prog ? (canPublish ? `<button class="btn btn-primary btn-sm" id="bt-pub">${UI.icon('send', 'sm')}${state === 'partial' ? `Retry ${U.plural(failed.length, 'Failed Item')}` : `Publish ${U.plural(ready.length, 'Item')}`}</button>` : `<span class="small muted">${S.state.env === 'prod' ? 'In Production only administrators can publish batches.' : 'A publisher needs to publish this batch.'}</span>`) : ''}
            <span class="grow"></span>
            <button class="btn btn-sm" id="bt-rep">${UI.icon('download', 'sm')}Download Report</button>
          </div>
          <div class="table-scroll"><table class="t">
            <thead><tr>${state === 'review' && canApprove ? '<th class="cb"><input type="checkbox" id="bt-all" aria-label="Select all"></th>' : ''}<th class="num">Row</th><th>Item</th><th>Status</th><th>Result</th><th></th></tr></thead>
            <tbody>${rows.map((r) => {
              const it = r.id ? S.get(r.id) : null;
              const inBatch = it && rec.items.includes(it.id);
              return `<tr class="${it && sel.has(it.id) ? 'sel' : ''}">${state === 'review' && canApprove ? `<td class="cb">${inBatch && it.status === 'review' ? `<input type="checkbox" data-sel="${it.id}" ${sel.has(it.id) ? 'checked' : ''} aria-label="Select row ${r.row}">` : ''}</td>` : ''}
                <td class="num mono">${r.row}</td>
                <td style="min-width:240px">${it && inBatch ? `<a class="row-title" style="font-size:13.5px" href="${R.editHref(it)}">${esc(U.truncate(it.title, 70))}</a><div class="row-sub mono">${it.id} · ${esc(r.key)}</div>` : `<div style="font-weight:500">${esc(U.truncate(r.title || '(no title)', 70))}</div><div class="row-sub mono">${esc(r.key)}</div>`}</td>
                <td>${it && inBatch ? UI.status(it.status) : `<span class="chip ${/^Not imported/.test(r.result) ? 't-red' : 't-gray'}">${esc(r.result)}</span>`}</td>
                <td class="small" style="max-width:380px">${it && it.status === 'published' ? `<a href="${esc(R.siteUrl(it))}" target="_blank" rel="noopener">${esc(R.pathOf(it))}</a>${r.jobRef ? ` <span class="muted mono">${esc(r.jobRef)}</span>` : ''}` : `<span class="${it && it.status === 'failed' ? '' : 'muted'}" style="${it && it.status === 'failed' ? 'color:var(--red)' : ''}">${esc(U.truncate(r.details || '', 160))}</span>`}</td>
                <td style="text-align:right">${it && inBatch ? `<button class="btn btn-sm btn-ghost" data-prev="${it.id}">${UI.icon('eye', 'sm')}Preview</button>` : ''}</td></tr>`;
            }).join('') || `<tr><td colspan="6">${UI.empty('tray', 'No row details for this batch')}</td></tr>`}</tbody>
          </table></div>
          <div class="table-foot"><span>${U.plural(rows.length, 'row')}</span><span>Publishing group size: ${st().bulkBatchSize} · change it in Settings</span></div>
        </div>`;
      bind();
    };
    function bind() {
      el.querySelectorAll('[data-prev]').forEach((b) => { b.onclick = () => C.preview.open(S.get(b.dataset.prev)); });
      el.querySelector('#bt-rep').onclick = () => downloadReport(rec);
      el.querySelectorAll('[data-sel]').forEach((c) => { c.onchange = () => { c.checked ? sel.add(c.dataset.sel) : sel.delete(c.dataset.sel); c.closest('tr').classList.toggle('sel', c.checked); const n = el.querySelector('#bt-n'); if (n) n.textContent = sel.size; }; });
      const all = el.querySelector('#bt-all');
      if (all) { const boxes = el.querySelectorAll('[data-sel]'); all.checked = boxes.length && Array.from(boxes).every((b) => b.checked); all.onchange = () => { boxes.forEach((b) => { b.checked = all.checked; b.onchange(); }); }; }
      const ap = el.querySelector('#bt-approve');
      if (ap) ap.onclick = async () => {
        if (!sel.size) return UI.toast('Select items to approve', 'warn');
        const ok = await UI.confirm(`Approve ${U.plural(sel.size, 'item')}?`, 'Approved items can then be published by a publisher. Items you leave unselected stay in review.', { ok: 'Approve' });
        if (!ok) return;
        let okN = 0; const errs = [];
        sel.forEach((id) => { const it = S.get(id); const r = R.transition(it, 'approved', { silent: true, comment: `Approved in batch ${rec.id}.` }); if (r.ok) okN++; else errs.push(`${it.id}: ${r.error}`); });
        rec.results.approved = (rec.results.approved || 0) + okN;
        rec.status = batchState(rec);
        S.log('Approved batch items', { kind: 'bulk', id: rec.id, title: rec.file }, `${okN} approved${errs.length ? `; ${errs.length} could not be approved` : ''}`);
        S.notify({ text: `Batch ${rec.id}: ${U.plural(okN, 'item')} approved and ready to publish`, link: `#/bulk?batch=${rec.id}`, kind: 'ok', roles: ['publisher'], users: [rec.by] });
        S.save();
        sel.clear();
        if (errs.length) UI.modal({ title: 'Some items were not approved', body: `<div class="checks">${errs.map((e) => `<div class="check-item error"><span class="ci">${UI.icon('x')}</span><div>${esc(e)}</div></div>`).join('')}</div>`, actions: [{ label: 'OK', kind: 'primary' }] });
        else UI.toast(`${U.plural(okN, 'item')} approved`, 'ok');
        C.app.renderTop();
        draw();
      };
      const back = el.querySelector('#bt-back');
      if (back) back.onclick = async () => {
        if (!sel.size) return UI.toast('Select items to send back', 'warn');
        const why = await UI.prompt({ title: `Send ${U.plural(sel.size, 'item')} back`, label: 'What needs to change?', textarea: true, ok: 'Send back' });
        if (why === null) return;
        sel.forEach((id) => R.transition(S.get(id), 'changes', { silent: true, comment: why }));
        S.log('Sent batch items back', { kind: 'bulk', id: rec.id, title: rec.file }, `${sel.size} items: ${U.truncate(why, 80)}`);
        S.save();
        sel.clear();
        UI.toast('Sent back to the uploader', 'ok');
        C.app.renderTop();
        draw();
      };
      const pub = el.querySelector('#bt-pub');
      if (pub) pub.onclick = async () => {
        const n = batchItems(rec).filter((i) => ['approved', 'failed'].includes(i.status)).length;
        const ok = await UI.confirm(`Publish ${U.plural(n, 'item')}?`, `They go live on <b>${esc(R.base())}</b> in groups of ${st().bulkBatchSize}. Each item is confirmed by the website before it counts as live. Items already live are skipped.`, { ok: 'Publish' });
        if (!ok) return;
        runPublish(rec);
      };
    }
    progressHook = (r) => { if (r.id === rec.id && el.isConnected && C.app.current && C.app.current.name === 'bulk' && C.app.current.query.get('batch') === rec.id) draw(); };
    draw();
  }

  function templatesView(el, head) {
    el.innerHTML = `${head}
      <div class="banner info">${UI.icon('info')}<div>Always start from the latest template. Each file starts with a <code>#template</code> line that names the template and version; files made from older versions are rejected so columns are never mixed up.</div></div>
      <div class="tpl-grid" style="margin-bottom:20px">${Object.entries(TPL).map(([k, t]) => `<div class="box" style="margin:0"><div class="box-body">
        <div class="row" style="margin-bottom:10px"><span class="bico" style="width:36px;height:36px;border-radius:10px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent)">${UI.icon(t.icon)}</span><div class="grow"><div style="font-weight:600">${esc(t.name)}</div><div class="small muted">${t.cols().length} columns</div></div><span class="chip t-blue">v${t.version}</span></div>
        <p class="small muted" style="min-height:40px">${esc(t.desc)}</p>
        <div class="row wrap"><button class="btn btn-sm btn-primary" data-dl="${k}">${UI.icon('download', 'sm')}Template (.csv)</button>${k === 'articles' ? `<button class="btn btn-sm" data-sample="1">Sample with errors</button>` : ''}<button class="btn btn-sm btn-ghost" data-guide="${k}">Field guide</button></div>
      </div></div>`).join('')}</div>
      <div id="guide"></div>`;
    const guide = (k) => {
      const t = TPL[k];
      el.querySelector('#guide').innerHTML = `<div class="table-wrap"><div class="toolbar"><b>${esc(t.name)} · v${t.version} · field guide</b></div><div class="table-scroll"><table class="t"><thead><tr><th>Column</th><th>Required</th><th>Rules</th><th>Example</th></tr></thead><tbody>${t.cols().map((c) => `<tr><td><code>${esc(c.name)}</code></td><td>${c.req ? '<span class="chip t-blue">Required</span>' : '<span class="muted small">Optional</span>'}</td><td class="small">${esc(c.rule)}</td><td class="small mono">${esc(c.example) || '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table></div><div class="table-foot"><span>Max ${MAX_ROWS} rows · ${MAX_FILE_MB} MB · .csv or .xlsx</span><span>Values starting with = + - @ are imported as plain text</span></div></div>`;
    };
    el.querySelectorAll('[data-dl]').forEach((b) => { b.onclick = () => { U.download(`sccl-cms-${b.dataset.dl}-template-v${TPL[b.dataset.dl].version}.csv`, templateCsv(b.dataset.dl)); S.log('Downloaded bulk template', { kind: 'bulk', id: b.dataset.dl, title: TPL[b.dataset.dl].name }, `v${TPL[b.dataset.dl].version}`); S.save(); }; });
    el.querySelectorAll('[data-sample]').forEach((b) => { b.onclick = () => U.download('sample-articles-with-errors.csv', templateCsv('articles', sampleRows())); });
    el.querySelectorAll('[data-guide]').forEach((b) => { b.onclick = () => { guide(b.dataset.guide); el.querySelector('#guide').scrollIntoView({ behavior: 'smooth', block: 'start' }); }; });
    guide('articles');
  }

  function historyView(el, head) {
    const list = S.state.uploads;
    el.innerHTML = `${head}
      <div class="table-wrap"><div class="table-scroll"><table class="t">
        <thead><tr><th>Batch</th><th>Template</th><th>Uploaded</th><th class="num">Rows</th><th class="num">Imported</th><th class="num">Not imported</th><th>Status</th></tr></thead>
        <tbody>${list.map((u) => `<tr style="cursor:pointer" data-go="${u.id}"><td><a class="row-title" href="#/bulk?batch=${u.id}">${esc(u.id)}</a><div class="row-sub">${esc(u.file)}</div></td>
          <td class="small">${KIND_LABEL[u.kind] || esc(u.kind)}<div class="muted">v${esc(u.version || '—')}</div></td>
          <td class="small">${esc(S.userName(u.by))}<div class="muted">${U.fmtDateTime(u.at)}</div></td>
          <td class="num">${u.total}</td><td class="num">${u.items.length || u.valid}</td><td class="num">${u.invalid}</td><td>${stateChip(batchState(u))}</td></tr>`).join('') || `<tr><td colspan="7">${UI.empty('tray', 'No uploads yet')}</td></tr>`}</tbody>
      </table></div><div class="table-foot"><span>${U.plural(list.length, 'upload')}</span><span>Kept for ${st().retentionYears} years with the activity log</span></div></div>`;
    el.querySelectorAll('[data-go]').forEach((tr) => { tr.onclick = (e) => { if (!e.target.closest('a')) C.app.go(`#/bulk?batch=${tr.dataset.go}`); }; });
  }

  C.bulk = { TPL, analyse, templateCsv, sampleRows };
})(window.CMS);
