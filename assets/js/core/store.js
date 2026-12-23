/* Shriram Credit CMS: data store
   Served by the Content Studio server (server.js), the studio is shared: everything lives in the
   server's database, every change is sent there, and everyone else's changes arrive every few
   seconds (see "Shared studio" below). Opened any other way (a file, a plain static host), it is
   a single-browser prototype: content in localStorage and uploaded files in IndexedDB.
   Every read/write goes through this module.
   Nothing here is made up: the studio starts with the website's live blog and product pages and fills up
   as people work. */
(function (C) {
  'use strict';
  const U = C.util;
  const KEY = 'sccl-cms-state-v1';
  const S = (C.store = { state: null, blobUrls: {}, listeners: [] });

  /* ------------------------------------------------------------------ */
  /* IndexedDB for uploaded media files                                  */
  /* ------------------------------------------------------------------ */
  const IDB = {
    db: null,
    open() {
      return new Promise((res) => {
        try {
          const r = indexedDB.open('sccl-cms-media', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('blobs');
          r.onsuccess = () => { IDB.db = r.result; res(true); };
          r.onerror = () => res(false);
        } catch (e) { res(false); }
      });
    },
    put(id, blob) {
      if (!IDB.db) return Promise.resolve();
      return new Promise((res, rej) => { const tx = IDB.db.transaction('blobs', 'readwrite'); tx.objectStore('blobs').put(blob, id); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    },
    del(id) {
      if (!IDB.db) return Promise.resolve();
      return new Promise((res) => { const tx = IDB.db.transaction('blobs', 'readwrite'); tx.objectStore('blobs').delete(id); tx.oncomplete = res; tx.onerror = res; });
    },
    all() {
      if (!IDB.db) return Promise.resolve({});
      return new Promise((res) => {
        const out = {};
        const req = IDB.db.transaction('blobs').objectStore('blobs').openCursor();
        req.onsuccess = () => { const c = req.result; if (c) { out[c.key] = c.value; c.continue(); } else res(out); };
        req.onerror = () => res(out);
      });
    },
    clear() {
      if (!IDB.db) return Promise.resolve();
      return new Promise((res) => { const tx = IDB.db.transaction('blobs', 'readwrite'); tx.objectStore('blobs').clear(); tx.oncomplete = res; tx.onerror = res; });
    },
  };
  S.idb = IDB;

  /* ------------------------------------------------------------------ */
  /* Access: one primary administrator decides who else gets in          */
  /* ------------------------------------------------------------------ */
  /* The studio's primary administrator. This account always exists, is always an active
     administrator with UAT and Production access, and no one can disable, demote or remove it. */
  const OWNER = { email: 'yogeshwaran.n@shriramcredit.in', name: 'Yogeshwaran N' };
  S.OWNER_EMAIL = OWNER.email;
  const isOwnerEmail = (e) => String(e || '').toLowerCase() === OWNER.email;
  const numId = (id) => +(String(id).match(/\d+$/) || [0])[0];
  /* Removed accounts keep their number, so a new person never takes over someone else's history. */
  const nextUserId = (st) => 'USR-' + U.pad(Math.max(0, (st.counters || {}).user || 0, ...st.users.map((u) => numId(u.id)), ...(st.formerUsers || []).map((u) => numId(u.id))) + 1, 2);
  S.nextUserId = () => nextUserId(S.state);
  const sysLog = (st, action, title, details, kind = 'user') => st.activity.unshift(Object.freeze({ id: 'LOG-' + U.rand(8), at: U.now(), by: 'system', action, kind, targetId: '', targetTitle: title, details, env: st.env }));
  /* Takes an account out of the studio. Its name stays on record only so the protected
     activity log and version history keep showing who did what; it can never sign in again. */
  S.retireUser = (st, u, reason, by) => {
    // an old backup can bring back someone already on record: keep one entry per account
    st.formerUsers = (st.formerUsers || []).filter((f) => f.id !== u.id);
    st.formerUsers.push({ id: u.id, name: u.name, email: u.email, team: u.team || '', removedAt: U.now(), removedBy: by, reason });
    st.users = st.users.filter((x) => x !== u);
    if (st.currentUserId === u.id) st.currentUserId = null;
  };
  const RESET_REASON = 'Studio access reset';

  function settleAccess(st) {
    st.formerUsers = st.formerUsers || [];
    // Once (2026-12-19): every earlier account goes, demo people and self-made accounts alike.
    if (!st.accessReset) {
      const gone = st.users.filter((u) => !isOwnerEmail(u.email));
      gone.forEach((u) => S.retireUser(st, u, RESET_REASON, 'system'));
      st.accessReset = U.now();
      if (gone.length) sysLog(st, 'Removed all accounts', `${gone.length} accounts`, `Access reset: only ${OWNER.email} remains, as the administrator. Removed: ${gone.map((u) => u.name).join(', ')}`);
    }
    let o = st.users.find((u) => isOwnerEmail(u.email));
    if (!o) {
      o = { id: nextUserId(st), name: OWNER.name, email: OWNER.email, team: '', roles: ['admin'], access: { uat: true, prod: true }, active: true, createdAt: U.now(), source: 'setup' };
      st.users.unshift(o);
      sysLog(st, 'Set up the administrator', o.name, `${o.email} · primary administrator`);
    }
    st.users.forEach((u) => { if (u !== o) delete u.owner; });
    Object.assign(o, { owner: true, active: true, access: { uat: true, prod: true } });
    delete o.pending; delete o.requestedRole;
    if (!o.roles.includes('admin')) o.roles = ['admin'];
    const me = st.users.find((u) => u.id === st.currentUserId);
    if (!me || !me.active || me.pending) st.currentUserId = null;
    return st;
  }

  /* ------------------------------------------------------------------ */
  /* Starting point: the website as it is today, and nothing made up      */
  /* ------------------------------------------------------------------ */
  /* The studio starts with only what is real: the website's eight live blog articles, word
     for word, with their images and the company as their author (core/website.js), and the
     figures the website quotes. Drafts, reviews, redirects, uploads, notifications and the
     activity log fill up as people do things. */
  const CATEGORIES = [
    { id: 'CAT-01', name: 'Loan Against Securities', slug: 'loan-against-securities', for: 'article' },
    { id: 'CAT-02', name: 'Loan Against Mutual Fund', slug: 'loan-against-mutual-fund', for: 'article' },
    { id: 'CAT-03', name: 'Loan Against Shares', slug: 'loan-against-shares', for: 'article' },
    { id: 'CAT-04', name: 'Personal Finance', slug: 'personal-finance', for: 'article' },
    { id: 'CAT-05', name: 'Credit & Borrowing', slug: 'credit-and-borrowing', for: 'article' },
    { id: 'CAT-06', name: 'Products', slug: 'products', for: 'page' },
    { id: 'CAT-07', name: 'Calculators', slug: 'calculators', for: 'page' },
    { id: 'CAT-08', name: 'Company', slug: 'company', for: 'page' },
    { id: 'CAT-09', name: 'Legal', slug: 'legal', for: 'page' },
    { id: 'CAT-10', name: 'Campaigns', slug: 'campaigns', for: 'page' },
  ];
  /* The figures the website quotes, as its own config holds them
     (Shriram-Credit-Website: src/config/lending.ts, src/data/contact.ts). */
  const VARIABLES = [
    { key: 'rate_from', name: 'Starting interest rate (% p.a.)', type: 'number', value: '9.5' },
    { key: 'max_limit', name: 'Maximum loan limit', type: 'text', value: '₹2 Cr' },
    { key: 'min_loan', name: 'Minimum loan amount', type: 'text', value: '₹10,000' },
    { key: 'ltv_equity', name: 'LTV on equity mutual funds (%)', type: 'number', value: '45' },
    { key: 'ltv_debt', name: 'LTV on debt mutual funds (%)', type: 'number', value: '75' },
    { key: 'ltv_shares', name: 'LTV on approved shares (%)', type: 'number', value: '50' },
    { key: 'toll_free', name: 'Customer care toll-free number', type: 'text', value: '1800 410 5988' },
  ];
  /* The website's own pages, which are not made in the studio: links to them are not flagged as unknown. */
  const SITE_PATHS = ['/', '/about-us', '/become-a-partner', '/blogs', '/contact-us', '/faqs', '/grievance-redressal', '/investors',
    '/loan-against-mutual-fund', '/loan-against-mutual-fund-calculator', '/loan-against-securities', '/loan-against-shares',
    '/loan-against-shares-calculator', '/our-partners', '/privacy-policy', '/quicklend', '/sitemap', '/terms-and-conditions'];

  function seed() {
    const at = U.now();
    const st = {
      schema: 1,
      env: 'uat',
      currentUserId: null,
      mfaVerified: false,
      theme: 'light',
      counters: { article: 0, page: 0, product: 0, author: 0, media: 0, redirect: 0, job: 0, bulk: 0, log: 0, comment: 0, category: CATEGORIES.length, user: 0 },
      settings: {
        prodBase: 'https://www.shriramcredit.in',
        uatBase: 'https://uat1.shriramcredit.in',
        timezone: 'Asia/Kolkata',
        allowSelfApproval: false,
        allowSignup: true,
        materialFields: ['title', 'slug', 'summary', 'body', 'blocks', 'authorId', 'imageId', 'category', 'seo.canonical', 'seo.index', 'page'],
        seoTitleMin: 30, seoTitleMax: 60, metaMin: 70, metaMax: 160,
        uploadTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'],
        maxImageMB: 5, maxDocMB: 10,
        bulkBatchSize: 5,
        simulateFailure: false,
        previewHours: 24,
        retentionYears: 8,
        rpo: 'To be agreed with IT', rto: 'To be agreed with IT', lastBackupAt: null,
        disclaimers: [
          { id: 'standard', name: 'Standard lending disclaimer', text: 'Shriram Credit Company Limited is a Non-Banking Financial Company registered with the Reserve Bank of India. *Interest rates and loan limits are subject to credit assessment and approval at the sole discretion of SCCL. Terms and conditions apply.', mandatoryFor: ['article', 'product', 'landing', 'company', 'legal'] },
          { id: 'calculator', name: 'Calculator estimate disclaimer', text: 'Figures shown are estimates for illustration only and are not an offer of credit. Your final limit, rate and charges follow Shriram Credit’s assessment when you apply.', mandatoryFor: ['calculator'] },
          { id: 'market', name: 'Market risk disclaimer', text: 'Investments in securities are subject to market risks. The value of pledged securities can go down as well as up.', mandatoryFor: [] },
        ],
        knownPaths: SITE_PATHS.slice(),
      },
      users: [], formerUsers: [],
      categories: U.clone(CATEGORIES),
      media: [], authors: [], content: [], redirects: [],
      variables: VARIABLES.map((v) => ({ ...v, pending: null, scope: 'all', updatedBy: 'system', updatedAt: at })),
      activity: [], jobs: [], uploads: [], notifications: [], exceptions: [],
      sampleCleared: at,
    };
    const n = C.website ? C.website.importBlog(st, { at }) : 0;
    if (n) sysLog(st, 'Imported the website’s blog', `${n} live articles`, `Word for word from ${st.websiteImport.exportId}, with their images`, 'article');
    ensureProducts(st, at);
    return settleAccess(st);
  }

  /* ------------------------------------------------------------------ */
  /* Product pages (2026-12-21): the website's live product pages, once   */
  /* ------------------------------------------------------------------ */
  /* Every studio, new or already in use, takes over the website's product pages word for
     word the first time it opens with this version (core/products.js). Each is live as
     version 1, made by the system; nothing anyone has done is touched. */
  function ensureProducts(st, at = U.now()) {
    const PR = C.products;
    st.counters.product = st.counters.product || 0;
    const mf = st.settings.materialFields || [];
    if (!mf.includes('page')) st.settings.materialFields = mf.concat('page');
    if (!PR || st.productsImport) return 0;
    const n = PR.importProducts(st, { at, skip: (c) => (c.versions || []).some((v) => v.by !== 'system') });
    if (n) sysLog(st, 'Imported the website’s product pages', `${n} live product pages`, `Word for word from ${st.productsImport.exportId}: ${st.content.filter((c) => c.type === 'product').map((c) => '/' + c.slug).join(', ')}`, 'product');
    return n;
  }

  /* ------------------------------------------------------------------ */
  /* Once: take out the sample content earlier versions started with     */
  /* ------------------------------------------------------------------ */
  /* Until 2026-12-19 the studio started with made-up drafts, pages, people, author profiles,
     redirects, uploads, notifications and log entries, to show how it works. All of that is
     dated before the access reset (settleAccess), so it goes; what people have done since
     stays. The website's live articles take the website's own words again, unless someone
     has worked on them since. */
  const SAMPLE_LOG = ['Removed all accounts', 'Imported the website’s blog'];
  function clearSample(st) {
    if (st.sampleCleared) return;
    const at = U.now();
    const cut = Date.parse(st.accessReset || at);
    const real = (when) => !!when && Date.parse(when) > cut;
    const W = C.website;
    const before = { content: st.content.length, authors: st.authors.length, redirects: st.redirects.length, activity: st.activity.length };

    // people: everyone here now, and anyone the administrator has removed since
    st.counters.user = Math.max(st.counters.user || 0, ...st.users.map((u) => numId(u.id)), ...(st.formerUsers || []).map((u) => numId(u.id)));
    st.formerUsers = (st.formerUsers || []).filter((f) => real(f.removedAt) && f.reason !== RESET_REASON);
    const people = new Set([...st.users, ...st.formerUsers].map((u) => u.id));
    const who = (by) => (people.has(by) ? by : 'system');

    // content and author profiles: what people made since; the website's blog comes back word for word
    const worked = (c) => (c.versions || []).some((v) => real(v.at));
    st.content = st.content.filter((c) => (W && W.isSiteArticle(c)) || real(c.createdAt));
    const keptContent = st.content.length;
    st.authors = st.authors.filter((a) => real(a.createdAt));
    const keptAuthors = st.authors.length;
    const n = W ? W.importBlog(st, { at, skip: worked }) : 0;
    const company = W ? W.companyAuthor(st, at) : null;
    const authorIds = new Set(st.authors.map((a) => a.id));
    st.content.forEach((c) => {
      if (c.authorId && !authorIds.has(c.authorId)) c.authorId = company && W.isSiteArticle(c) ? company.id : '';
      const keep = (v) => real(v.at) || v.v === c.v || v.v === (c.live || {}).v || v.v === (c.approval || {}).v;
      c.versions = (c.versions || []).filter(keep);
      c.versions.forEach((v) => { if (!real(v.at)) v.by = who(v.by); });
      if (c.approval && !real(c.approval.at)) c.approval.by = who(c.approval.by);
      if (c.live && !real(c.live.at)) c.live.by = who(c.live.by);
      c.publishLog = (c.publishLog || []).filter((p) => real(p.at));
      c.comments = (c.comments || []).filter((x) => real(x.at));
      if (c.owner && !people.has(c.owner)) c.owner = 'system';
      if (c.submittedBy && !people.has(c.submittedBy)) c.submittedBy = null;
    });

    // media: the website's blog art and what people uploaded since; the sample's other files are gone
    const mediaBefore = st.media.length;
    st.media = st.media.filter((m) => m.sitePath || real(m.uploadedAt));
    const mediaIds = new Set(st.media.map((m) => m.id));
    st.media.forEach((m) => {
      if (!people.has(m.uploadedBy)) m.uploadedBy = 'system';
      if (!real(m.uploadedAt)) m.uploadedAt = at;
    });
    st.content.forEach((c) => {
      if (c.imageId && !mediaIds.has(c.imageId)) c.imageId = null;
      (c.blocks || []).forEach((b) => { if (b.data && b.data.imageId && !mediaIds.has(b.data.imageId)) b.data.imageId = null; });
      c.body = String(c.body || '').replace(/<img\b[^>]*data-media="([^"]+)"[^>]*>/g, (tag, id) => (mediaIds.has(id) ? tag : ''));
    });

    // the rest: only what happened since
    const since = (list) => (list || []).filter((x) => real(x.at));
    st.redirects = since(st.redirects);
    st.notifications = since(st.notifications);
    st.jobs = since(st.jobs);
    st.uploads = since(st.uploads);
    st.exceptions = since(st.exceptions);
    st.activity = st.activity.filter((e) => (real(e.at) || e.action === 'Set up the administrator') && !SAMPLE_LOG.includes(e.action));
    st.variables = st.variables.filter((v) => VARIABLES.some((x) => x.key === v.key) || real(v.updatedAt));
    st.variables.forEach((v) => {
      if (v.pending && !real(v.pending.at)) v.pending = null;
      if (!real(v.updatedAt)) Object.assign(v, { value: VARIABLES.find((x) => x.key === v.key).value, updatedBy: 'system', updatedAt: at });
    });
    st.settings.knownPaths = Array.from(new Set([...SITE_PATHS, ...(st.settings.knownPaths || []).filter((p) => p !== '/documents/grievance-redressal-policy.pdf')]));

    const gone = [
      [before.content - keptContent, 'sample article or page', 'sample articles and pages'],
      [before.authors - keptAuthors, 'sample author profile'],
      [mediaBefore - st.media.length, 'sample media file'],
      [before.redirects - st.redirects.length, 'sample redirect'],
      [before.activity - st.activity.length, 'sample log entry', 'sample log entries'],
    ].filter(([k]) => k > 0).map(([k, one, many]) => U.plural(k, one, many));
    const siteLive = st.content.filter((c) => W && W.isSiteArticle(c) && c.live).length;
    sysLog(st, 'Removed the sample content', 'Sample content', `Kept the website’s ${siteLive} live blog articles${n ? ` (${n} taken over word for word again)` : ''} and everything people have done since the access reset.${gone.length ? ` Removed ${gone.join(', ')}.` : ''}`, 'system');
    st.sampleCleared = at;
  }

  /* Snapshot = the fields that make up a version (CMS-040) */
  function contentSnap(it) {
    return U.clone({
      title: it.title, slug: it.slug, category: it.category, summary: it.summary, body: it.body, blocks: it.blocks, template: it.template,
      authorId: it.authorId, imageId: it.imageId, imageAlt: it.imageAlt, imageDecorative: it.imageDecorative, related: it.related, seo: it.seo, disclaimers: it.disclaimers,
      listing: it.listing,
      page: it.page, // product pages: the page in the website's product model
    });
  }
  function authorSnap(a) {
    return U.clone({ fullName: a.fullName, title: a.title, bio: a.bio, credentials: a.credentials, links: a.links });
  }
  S.contentSnap = contentSnap;
  S.authorSnap = authorSnap;

  /* ------------------------------------------------------------------ */
  /* Load / save                                                          */
  /* ------------------------------------------------------------------ */
  S.load = async () => {
    const info = await probe();
    if (info) return loadLive(info);
    try {
      const raw = localStorage.getItem(KEY);
      S.state = raw ? JSON.parse(raw) : seed();
      if (!S.state || S.state.schema !== 1) S.state = seed();
    } catch (e) { S.state = seed(); }
    settleAccess(S.state);
    clearSample(S.state); // older saved data: the made-up sample goes, once
    ensureProducts(S.state); // older saved data: the website's product pages arrive, once
    if (S.state.settings && S.state.settings.allowSignup === undefined) S.state.settings.allowSignup = true;
    S.state.activity.forEach((e) => Object.freeze(e));
    await IDB.open();
    const blobs = await IDB.all();
    for (const [id, blob] of Object.entries(blobs)) {
      if (S.media(id)) S.blobUrls[id] = URL.createObjectURL(blob);
      else await IDB.del(id); // its media record is gone, so is the file
    }
    S.save();
  };
  S.save = () => {
    if (LIVE.on) { savePrefs(); schedulePush(); }
    else {
      try { localStorage.setItem(KEY, JSON.stringify(S.state)); }
      catch (e) { if (C.ui) C.ui.toast('Browser storage is full. Export a backup in Settings, then remove old media.', 'err'); }
    }
    S.listeners.forEach((fn) => { try { fn(); } catch (err) { console.error(err); } });
  };
  S.onChange = (fn) => S.listeners.push(fn);
  S.reset = async () => {
    if (LIVE.on) throw new Error('The shared studio can’t be started over from a browser.');
    localStorage.removeItem(KEY);
    await IDB.clear();
    Object.values(S.blobUrls).forEach((u) => URL.revokeObjectURL(u));
    S.blobUrls = {};
    S.state = seed();
    S.save();
  };
  S.replace = (data) => {
    if (!data || data.schema !== 1 || !Array.isArray(data.content)) throw new Error('This is not a Shriram Credit CMS backup file.');
    if (LIVE.on) {
      // the shared studio keeps its own people; the backup's content, settings and log come in
      const keep = {};
      [...LOCAL_KEYS, ...SERVER_KEYS].forEach((k) => { keep[k] = S.state[k]; });
      const log = new Map([...(data.activity || []), ...S.state.activity].map((e) => [e.id, e]));
      S.state = { ...data, ...keep, activity: [...log.values()].sort(byAtDesc) };
      delete S.state.exportedAt;
      S.state.activity.forEach((e) => Object.freeze(e));
      clearSample(S.state);
      ensureProducts(S.state); // a backup from before 2026-12-21 still has the product pages
      S.save();
      return;
    }
    S.state = data;
    S.state.activity.forEach((e) => Object.freeze(e));
    settleAccess(S.state);
    clearSample(S.state); // a backup from before 2026-12-19 brings no sample back
    ensureProducts(S.state); // a backup from before 2026-12-21 still has the product pages
    S.save();
  };

  /* ------------------------------------------------------------------ */
  /* Shared studio: the Content Studio server holds the data             */
  /* ------------------------------------------------------------------ */
  /* The studio's views keep working on S.state as before. After every S.save() this module
     sends the server what changed (record by record: an article, a media file's details, a log
     entry, the settings), and every few seconds asks for what other people changed. Each record
     carries the server's revision: if someone else saved a record first, the server keeps
     theirs and sends it back, and this browser shows it (nothing is silently overwritten).
     People (users, formerUsers) only change through the server's own Team & Access actions. */
  const LIVE = (S.live = { on: false, user: null, info: {}, rev: 0, epoch: '', offline: false });
  const PREFS = 'sccl-cms-prefs-v1';
  // kept by each browser for itself, never shared
  const LOCAL_KEYS = ['env', 'currentUserId', 'mfaVerified', 'theme', 'showReq'];
  // changed only by the server
  const SERVER_KEYS = ['users', 'formerUsers', 'accessReset'];
  // lists of records, and the field that names each record
  const KEYED = {
    categories: 'id', media: 'id', authors: 'id', content: 'id', redirects: 'id', variables: 'key',
    activity: 'id', jobs: 'id', uploads: 'id', notifications: 'id', users: 'id', formerUsers: 'id',
    exceptions: (e) => e.id || [e.at, e.by, e.from, e.to].join('|'),
  };
  // lists the studio keeps newest first
  const NEWEST_FIRST = new Set(['content', 'media', 'redirects', 'activity', 'notifications', 'jobs', 'uploads']);
  const byAtDesc = (a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
  const keyOf = (c, el) => { const k = KEYED[c]; const v = el == null ? null : typeof k === 'function' ? k(el) : el[k]; return v == null || v === '' ? null : String(v); };
  const sk = (c, id) => c + '\u0001' + id;
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  /* What this browser last agreed with the server: record → { json, rev, by } */
  const shadow = new Map();

  /* Is this page served by a Content Studio server? */
  async function probe() {
    if (typeof document === 'undefined' || typeof fetch === 'undefined' || typeof location === 'undefined' || !/^https?:$/.test(location.protocol)) return null;
    const served = !!document.querySelector('meta[name="content-studio"][content="live"]');
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch('api/session', { headers: { 'X-Content-Studio': '1' }, credentials: 'same-origin', cache: 'no-store' });
        if (res.ok) { const j = await res.json(); if (j && j.mode === 'live') return j; }
        if (!served) return null;
      } catch (e) { if (!served) return null; }
      // the server sent this page, so it is there: wait for it rather than fall back to a private copy
      if (attempt >= 2) { unreachable(); return new Promise(() => {}); }
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  function unreachable() {
    document.getElementById('root').innerHTML = `<div style="display:grid;place-items:center;align-content:center;gap:12px;min-height:100vh;padding:24px;text-align:center;font:15px -apple-system,'Segoe UI',system-ui,sans-serif;color:#1d1d1f">
      <img src="assets/brand/shriram-credit-logo.png" alt="Shriram Credit" style="height:44px;mix-blend-mode:multiply">
      <b style="font-size:20px">Content Studio can’t be reached</b>
      <span style="color:#6e6e73;max-width:420px">The server didn’t answer. Check your internet connection and try again. If it keeps happening, tell the Content Studio administrator.</span>
      <button onclick="location.reload()" style="font:inherit;font-weight:600;padding:10px 18px;border-radius:10px;border:0;background:#1d1d1f;color:#fff;cursor:pointer">Try again</button></div>`;
  }

  const readPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS) || '{}') || {}; } catch (e) { return {}; } };
  function savePrefs() {
    const p = { env: S.state.env, theme: S.state.theme, showReq: !!S.state.showReq };
    try { localStorage.setItem(PREFS, JSON.stringify(p)); } catch (e) { /* private browsing: prefs aren't kept */ }
  }
  /* What the sign-in page needs before anyone has signed in. */
  function stub() {
    const p = readPrefs();
    return {
      schema: 1, env: p.env === 'prod' ? 'prod' : 'uat', theme: p.theme === 'dark' ? 'dark' : 'light', showReq: !!p.showReq,
      currentUserId: null, mfaVerified: false, counters: {},
      settings: { allowSignup: LIVE.info.allowSignup !== false },
      users: [], formerUsers: [], categories: [], media: [], authors: [], content: [], redirects: [], variables: [],
      activity: [], jobs: [], uploads: [], notifications: [], exceptions: [],
    };
  }

  /* Uploaded files go to the server, which serves them to everyone signed in. */
  const REMOTE_FILES = {
    open: async () => true,
    async put(id, blob) {
      const res = await fetch('api/media/' + encodeURIComponent(id), { method: 'PUT', credentials: 'same-origin', headers: { 'X-Content-Studio': '1', 'Content-Type': blob.type || 'application/octet-stream' }, body: blob });
      if (!res.ok) { let m = ''; try { m = (await res.json()).error; } catch (e) { /* not JSON */ } throw new Error(m || `the server answered ${res.status}`); }
    },
    async del(id) { try { await fetch('api/media/' + encodeURIComponent(id), { method: 'DELETE', credentials: 'same-origin', headers: { 'X-Content-Studio': '1' } }); } catch (e) { /* offline: the record is gone anyway */ } },
    all: async () => ({}),
    clear: async () => {},
  };

  async function api(method, url, body) {
    let res;
    try {
      res = await fetch(url, { method, credentials: 'same-origin', cache: 'no-store', headers: { 'X-Content-Studio': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    } catch (e) {
      const err = new Error('Content Studio can’t be reached. Check your connection and try again.');
      err.offline = true;
      throw err;
    }
    let data = null;
    try { data = await res.json(); } catch (e) { /* not JSON */ }
    if (!res.ok) {
      if (res.status === 401 && LIVE.user) sessionEnded();
      const err = new Error((data && data.error) || `The server answered ${res.status}.`);
      err.status = res.status; err.data = data || {};
      throw err;
    }
    return data;
  }
  S.api = api;

  async function loadLive(info) {
    LIVE.on = true;
    LIVE.info = info.public || {};
    S.idb = REMOTE_FILES;
    S.state = stub();
    if (info.user) {
      try { await S.startSession(info.user); }
      catch (e) { if (!e.status) { unreachable(); return new Promise(() => {}); } S.state = stub(); LIVE.user = null; }
    }
  }

  /* Signed in: get the whole studio, then keep in step with everyone. */
  S.startSession = async (user) => {
    const snap = await api('GET', 'api/state');
    LIVE.user = snap.user || user;
    LIVE.rev = snap.rev;
    LIVE.epoch = snap.epoch;
    LIVE.offline = false;
    const st = snap.state || {};
    shadow.clear();
    for (const [k, [rev, by]] of Object.entries(snap.revs || {})) shadow.set(k, { json: null, rev, by });
    Object.keys(st).forEach((c) => {
      if (KEYED[c] && Array.isArray(st[c])) {
        if (NEWEST_FIRST.has(c)) st[c].reverse();
        st[c].forEach((el) => { const id = keyOf(c, el); const s = id && shadow.get(sk(c, id)); if (s) s.json = JSON.stringify(el); });
      } else { const s = shadow.get(sk('$', c)); if (s) s.json = JSON.stringify(st[c]); }
    });
    const base = stub();
    S.state = { ...base, ...st, env: base.env, theme: base.theme, showReq: base.showReq, currentUserId: LIVE.user.id, mfaVerified: true };
    if (!st.schema && (LIVE.user.roles || []).includes('admin')) {
      // a brand-new shared studio: the administrator's first visit fills it with the website's live blog
      const fresh = seed();
      Object.keys(fresh).forEach((k) => { if (!LOCAL_KEYS.includes(k) && !SERVER_KEYS.includes(k)) S.state[k] = fresh[k]; });
      S.state.activity = [...S.state.activity, ...fresh.activity.filter((e) => e.action !== 'Set up the administrator')]
        .filter((e, i, all) => all.findIndex((x) => x.id === e.id) === i);
      S.state.users = st.users || [];
      S.state.formerUsers = st.formerUsers || [];
    }
    // a studio started before product pages: the administrator's next visit takes them over, once
    // (an administrator, because only an administrator may change the settings that come with them)
    if ((LIVE.user.roles || []).includes('admin') && S.state.settings && !S.state.productsImport) ensureProducts(S.state);
    if (S.state.settings.allowSignup === undefined) S.state.settings.allowSignup = true;
    S.state.activity.sort(byAtDesc);
    S.state.activity.forEach((e) => Object.freeze(e));
    const me = S.me();
    if (me && S.state.env === 'prod' && !me.access.prod) S.state.env = 'uat';
    startPolling();
    if (diff().length) await S.sync();
  };

  /* ---- what changed here since the server last heard from this browser ---- */
  function diff() {
    const out = [];
    const seen = new Set();
    const st = S.state;
    for (const c of Object.keys(st)) {
      if (LOCAL_KEYS.includes(c) || SERVER_KEYS.includes(c)) continue;
      const v = st[c];
      if (v === undefined) continue;
      if (KEYED[c] && Array.isArray(v)) {
        // oldest first, so the server keeps the same order
        const list = NEWEST_FIRST.has(c) ? v.slice().reverse() : v;
        for (const el of list) {
          const id = keyOf(c, el);
          if (id === null) continue;
          const k = sk(c, id);
          if (seen.has(k)) continue;
          seen.add(k);
          const json = JSON.stringify(el);
          const s = shadow.get(k);
          if (!s || s.json !== json) out.push({ c, id, d: el, json, b: s ? s.rev : 0 });
        }
      } else {
        const k = sk('$', c);
        seen.add(k);
        const json = JSON.stringify(v);
        const s = shadow.get(k);
        if (!s || s.json !== json) out.push({ c: '$', id: c, d: v, json, b: s ? s.rev : 0 });
      }
    }
    for (const [k, s] of shadow) {
      if (seen.has(k) || s.json === null) continue;
      const [c, id] = k.split('\u0001');
      if (SERVER_KEYS.includes(c) || (c === '$' && (LOCAL_KEYS.includes(id) || SERVER_KEYS.includes(id)))) continue;
      out.push({ c, id, d: null, json: null, b: s.rev });
    }
    return out;
  }

  /* ---- take in records from the server ---- */
  function replaceInPlace(target, src) {
    Object.keys(target).forEach((k) => { if (!(k in src)) delete target[k]; });
    Object.assign(target, src);
  }
  const clashes = [];
  function applyRemote(list, { force = false } = {}) {
    const touched = [];
    const resort = new Set();
    for (const ch of list) {
      const k = sk(ch.c, ch.id);
      const s = shadow.get(k);
      if (!force && s && s.rev >= ch.rev) continue; // already have this or newer
      const json = ch.d === null || ch.d === undefined ? null : JSON.stringify(ch.d);
      if (ch.c === '$') {
        if (LOCAL_KEYS.includes(ch.id)) continue;
        const cur = S.state[ch.id];
        const curJson = cur === undefined ? null : JSON.stringify(cur);
        if (!force && s && curJson !== s.json && curJson !== json && !SERVER_KEYS.includes(ch.id)) clashes.push({ c: ch.c, id: ch.id, by: ch.by });
        if (json === null) delete S.state[ch.id];
        else if (isObj(cur) && isObj(ch.d)) replaceInPlace(cur, ch.d);
        else S.state[ch.id] = ch.d;
      } else {
        if (!KEYED[ch.c]) continue;
        const arr = Array.isArray(S.state[ch.c]) ? S.state[ch.c] : (S.state[ch.c] = []);
        const i = arr.findIndex((el) => keyOf(ch.c, el) === ch.id);
        const cur = i >= 0 ? arr[i] : null;
        const curJson = cur ? JSON.stringify(cur) : null;
        if (!force && s && curJson !== s.json && curJson !== json && !SERVER_KEYS.includes(ch.c)) clashes.push({ c: ch.c, id: ch.id, by: ch.by, title: cur && (cur.title || cur.fullName || cur.name) });
        if (json === null) { if (i >= 0) arr.splice(i, 1); }
        else if (cur) {
          if (Object.isFrozen(cur)) arr[i] = ch.c === 'activity' ? Object.freeze(ch.d) : ch.d;
          else replaceInPlace(cur, ch.d);
        } else {
          const el = ch.c === 'activity' ? Object.freeze(ch.d) : ch.d;
          if (NEWEST_FIRST.has(ch.c)) arr.unshift(el); else arr.push(el);
          if (ch.c === 'activity' || ch.c === 'notifications') resort.add(ch.c);
        }
      }
      if (json === null) shadow.delete(k); else shadow.set(k, { json, rev: ch.rev, by: ch.by || '' });
      touched.push(ch);
    }
    resort.forEach((c) => S.state[c].sort(byAtDesc));
    return touched;
  }

  /* ---- talking to the server: one exchange at a time, in order ---- */
  let queue = Promise.resolve();
  const enqueue = (fn) => (queue = queue.then(fn, fn));
  let pushTimer = null;
  function schedulePush() {
    if (!LIVE.on || !LIVE.user) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => { enqueue(push).catch(() => {}); }, 250);
  }
  async function push() {
    if (!LIVE.user) return [];
    const changes = diff();
    if (!changes.length) return [];
    const sent = new Map(changes.map((x) => [sk(x.c, x.id), x.json]));
    let r;
    try { r = await api('POST', 'api/sync', { since: LIVE.rev, changes: changes.map(({ c, id, d, b }) => ({ c, id, d, b })) }); }
    catch (e) { wentOffline(e); return []; }
    backOnline();
    if (r.epoch !== LIVE.epoch) { location.reload(); return []; }
    for (const a of r.applied || []) {
      const k = sk(a.c, a.id);
      if (a.ignored || sent.get(k) === null) shadow.delete(k);
      else shadow.set(k, { json: sent.get(k), rev: a.rev, by: LIVE.user.id });
    }
    const theirs = applyRemote(r.changes || []);
    // the server kept a newer version someone else saved, or refused the change: show its version
    const titleOf = (x) => { const el = KEYED[x.c] && Array.isArray(S.state[x.c]) ? S.state[x.c].find((e) => keyOf(x.c, e) === x.id) : null; return el && (el.title || el.fullName || el.name); };
    (r.conflicts || []).forEach((x) => clashes.push({ c: x.c, id: x.id, by: x.by, title: titleOf(x) || (x.d && (x.d.title || x.d.fullName || x.d.name)), refused: x.reason === 'refused' }));
    const back = applyRemote(r.conflicts || [], { force: true });
    LIVE.rev = Math.max(LIVE.rev, r.rev);
    return [...theirs, ...back];
  }
  async function pull() {
    if (!LIVE.user) return [];
    let r;
    try { r = await api('GET', 'api/sync?since=' + LIVE.rev); }
    catch (e) { wentOffline(e); return []; }
    backOnline();
    if (r.epoch !== LIVE.epoch || r.reload) { location.reload(); return []; }
    const touched = applyRemote(r.changes || []);
    LIVE.rev = Math.max(LIVE.rev, r.rev);
    return touched;
  }
  function wentOffline(e) {
    if (!e.offline || LIVE.offline) return;
    LIVE.offline = true;
    connectionChanged();
    if (C.ui) C.ui.toast('You’re offline. Your changes are kept on this page and sent when the connection is back.', 'warn', 6000);
  }
  function backOnline() {
    if (!LIVE.offline) return;
    LIVE.offline = false;
    connectionChanged();
    if (C.ui) C.ui.toast('Back online. Your changes are saved.', 'ok');
  }
  // the top bar shows an Offline chip while the server cannot be reached
  function connectionChanged() { try { window.dispatchEvent(new Event('cs-connection')); } catch (e) { /* no page to tell */ } }

  const remoteListeners = [];
  S.onRemote = (fn) => remoteListeners.push(fn);
  /* Send what changed here, then get everyone else's changes. */
  S.sync = () => enqueue(async () => {
    clearTimeout(pushTimer);
    const a = await push();
    const b = await pull();
    const touched = [...a, ...b];
    const found = clashes.splice(0);
    if (touched.length || found.length) {
      S.listeners.forEach((fn) => { try { fn(); } catch (err) { console.error(err); } });
      remoteListeners.forEach((fn) => { try { fn(touched, found); } catch (err) { console.error(err); } });
    }
    return touched;
  });
  /* Who last changed a record, and at which revision (for "someone else changed this"). */
  S.revOf = (c, id) => { const s = shadow.get(sk(c, String(id))); return s ? { rev: s.rev, by: s.by } : { rev: 0, by: '' }; };

  let pollTimer = null;
  function startPolling() {
    clearInterval(pollTimer);
    pollTimer = setInterval(() => { if (LIVE.user && document.visibilityState === 'visible') S.sync(); }, 8000);
  }
  if (typeof document !== 'undefined' && typeof window.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => { if (LIVE.user && document.visibilityState === 'visible') S.sync(); });
    window.addEventListener('online', () => { if (LIVE.user) S.sync(); });
    // changes not yet sent: ask before the page closes
    window.addEventListener('beforeunload', (e) => {
      if (LIVE.user && diff().length) { schedulePush(); e.preventDefault(); e.returnValue = ''; }
    });
  }

  /* New record numbers come from the server, so two people never make the same ART-0016. */
  const pools = {};
  const asked = {};
  function liveNumber(name) {
    const pool = pools[name] || (pools[name] = []);
    if (!pool.length) {
      const burst = Date.now() - (asked[name] || 0) < 3000; // many at once (bulk upload): ask for ten
      asked[name] = Date.now();
      const x = new XMLHttpRequest();
      x.open('POST', 'api/ids', false); // the studio expects the number straight away
      x.setRequestHeader('X-Content-Studio', '1');
      x.setRequestHeader('Content-Type', 'application/json');
      try { x.send(JSON.stringify({ name, count: burst ? 10 : 1 })); } catch (e) { /* offline */ }
      if (x.status !== 200) {
        const msg = 'Content Studio couldn’t get a new number from the server. Check your connection and try again.';
        if (C.ui) C.ui.toast(msg, 'err', 6000);
        throw new Error(msg);
      }
      pool.push(...JSON.parse(x.responseText).numbers);
    }
    return pool.shift();
  }

  function sessionEnded() {
    if (!LIVE.user) return;
    LIVE.user = null;
    clearInterval(pollTimer);
    shadow.clear();
    S.state = stub();
    if (C.auth) { C.auth.render('signin'); if (C.ui) C.ui.toast('Your session has ended. Sign in again.', 'info', 5000); }
  }
  S.signOut = async () => {
    if (!LIVE.on) return;
    await S.sync().catch(() => {});
    try { await api('POST', 'api/auth/signout', { env: S.state.env }); } catch (e) { /* signed out already */ }
    LIVE.user = null;
    clearInterval(pollTimer);
    shadow.clear();
    S.state = stub();
  };

  /* ------------------------------------------------------------------ */
  /* Lookups                                                              */
  /* ------------------------------------------------------------------ */
  S.me = () => S.state.users.find((u) => u.id === S.state.currentUserId) || null;
  S.user = (id) => {
    if (id === 'system') return { id: 'system', name: 'System', roles: [] };
    if (id === 'scheduler') return { id: 'scheduler', name: 'Scheduler', roles: [] };
    const u = S.state.users.find((x) => x.id === id);
    if (u) return u;
    const f = (S.state.formerUsers || []).find((x) => x.id === id);
    return f ? { id, name: f.name, email: f.email, roles: [], access: {}, active: false, removed: true } : { id, name: 'Unknown user', roles: [] };
  };
  /* Removed people still appear in history, marked as removed. */
  S.userName = (id) => { const u = S.user(id); return u.removed ? `${u.name} (removed)` : u.name; };
  S.owner = () => S.state.users.find((u) => u.owner) || null;
  S.content = (type) => S.state.content.filter((c) => !type || c.type === type);
  S.get = (id) => S.state.content.find((c) => c.id === id) || null;
  S.author = (id) => S.state.authors.find((a) => a.id === id) || null;
  S.media = (id) => S.state.media.find((m) => m.id === id) || null;
  S.category = (id) => S.state.categories.find((c) => c.id === id) || null;
  S.categoryName = (id) => (S.category(id) || {}).name || '—';
  S.variable = (key) => S.state.variables.find((v) => v.key === key) || null;
  S.mediaUrl = (id) => {
    const m = S.media(id);
    if (!m) return null;
    return m.src || S.blobUrls[id] || (LIVE.on ? 'api/media/' + encodeURIComponent(id) : null);
  };
  S.next = (name, prefix, width = 4) => {
    if (LIVE.on && LIVE.user) return prefix + U.pad(liveNumber(name), width);
    S.state.counters[name] = (S.state.counters[name] || 0) + 1;
    return prefix + U.pad(S.state.counters[name], width);
  };

  /* ------------------------------------------------------------------ */
  /* Protected activity log (CMS-041): append-only, entries frozen        */
  /* ------------------------------------------------------------------ */
  S.log = (action, target = {}, details = '', by) => {
    const me = S.me();
    const entry = Object.freeze({
      id: 'LOG-' + U.rand(8), at: U.now(), by: by || (me ? me.id : 'system'), action,
      kind: target.kind || '', targetId: target.id || '', targetTitle: target.title || '', details: String(details || ''), env: S.state.env,
    });
    S.state.activity.unshift(entry);
    if (S.state.activity.length > 3000) S.state.activity.length = 3000;
    return entry;
  };

  S.notify = ({ text, link = '', kind = 'info', roles = [], users = [] }) => {
    S.state.notifications.unshift({ id: 'NTF-' + U.rand(6), at: U.now(), text, link, kind, roles, users, readBy: [] });
    if (S.state.notifications.length > 200) S.state.notifications.length = 200;
  };
  S.myNotifications = () => {
    const me = S.me();
    if (!me) return [];
    return S.state.notifications.filter((n) => n.users.includes(me.id) || n.roles.some((r) => me.roles.includes(r)) || (me.roles.includes('admin') && n.roles.length));
  };
})(window.CMS);
