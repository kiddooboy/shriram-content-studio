/* Shriram Credit CMS: data store
   Prototype storage: content lives in the browser (localStorage) and uploaded files in IndexedDB.
   Every read/write goes through this module so it can later be swapped for the real CMS API.
   Nothing here is made up: the studio starts with the website's live blog and fills up as people work. */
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
      counters: { article: 0, page: 0, author: 0, media: 0, redirect: 0, job: 0, bulk: 0, log: 0, comment: 0, category: CATEGORIES.length, user: 0 },
      settings: {
        prodBase: 'https://www.shriramcredit.in',
        uatBase: 'https://uat1.shriramcredit.in',
        timezone: 'Asia/Kolkata',
        allowSelfApproval: false,
        allowSignup: true,
        materialFields: ['title', 'slug', 'summary', 'body', 'blocks', 'authorId', 'imageId', 'category', 'seo.canonical', 'seo.index'],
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
    return settleAccess(st);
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
    try {
      const raw = localStorage.getItem(KEY);
      S.state = raw ? JSON.parse(raw) : seed();
      if (!S.state || S.state.schema !== 1) S.state = seed();
    } catch (e) { S.state = seed(); }
    settleAccess(S.state);
    clearSample(S.state); // older saved data: the made-up sample goes, once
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
    try { localStorage.setItem(KEY, JSON.stringify(S.state)); }
    catch (e) { if (C.ui) C.ui.toast('Browser storage is full. Export a backup in Settings, then remove old media.', 'err'); }
    S.listeners.forEach((fn) => { try { fn(); } catch (err) { console.error(err); } });
  };
  S.onChange = (fn) => S.listeners.push(fn);
  S.reset = async () => {
    localStorage.removeItem(KEY);
    await IDB.clear();
    Object.values(S.blobUrls).forEach((u) => URL.revokeObjectURL(u));
    S.blobUrls = {};
    S.state = seed();
    S.save();
  };
  S.replace = (data) => {
    if (!data || data.schema !== 1 || !Array.isArray(data.content)) throw new Error('This is not a Shriram Credit CMS backup file.');
    S.state = data;
    S.state.activity.forEach((e) => Object.freeze(e));
    settleAccess(S.state);
    clearSample(S.state); // a backup from before 2026-12-19 brings no sample back
    S.save();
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
    return m.src || S.blobUrls[id] || null;
  };
  S.next = (name, prefix, width = 4) => {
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
