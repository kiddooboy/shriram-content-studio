/* Shriram Credit Content Studio: application shell, router, sign-in (CMS-001), search and notifications */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, R = C.rules, UI = C.ui;
  const A = (C.app = { guard: null, current: null });
  C.views = C.views || {};

  const ROUTES = [
    [/^\/dashboard$/, 'dashboard', []],
    [/^\/content\/(article|page|product)$/, 'list', ['type']],
    [/^\/edit\/(article|page|product)\/([A-Za-z0-9-]+)$/, 'editor', ['type', 'id']],
    [/^\/categories$/, 'categories', []],
    [/^\/templates$/, 'templates', []],
    [/^\/media$/, 'media', []],
    [/^\/authors$/, 'authors', []],
    [/^\/authors\/([A-Za-z0-9-]+)$/, 'authorEdit', ['id']],
    [/^\/reviews$/, 'reviews', []],
    [/^\/bulk$/, 'bulk', []],
    [/^\/seo\/(redirects|variables|sitemap|schema)$/, 'seo', ['tab']],
    [/^\/activity$/, 'activity', []],
    [/^\/access$/, 'access', []],
    [/^\/users$/, 'access', []], // the old Users & Roles address
    [/^\/settings$/, 'settings', []],
  ];

  const NAV = [
    { id: 'dashboard', label: 'Dashboard', icon: 'grid', href: '#/dashboard', match: /^\/dashboard/ },
    { sep: 'Content' },
    { id: 'articles', label: 'Articles', icon: 'doc', href: '#/content/article', match: /^\/(content\/article|edit\/article|categories)/, sub: [['All Articles', '#/content/article'], ['Add New', '#/edit/article/new', 'content.create'], ['Categories', '#/categories']] },
    { id: 'products', label: 'Product Pages', icon: 'product', href: '#/content/product', match: /^\/(content\/product|edit\/product)/, sub: [['All Product Pages', '#/content/product'], ['Add New', '#/edit/product/new', 'content.create']] },
    { id: 'pages', label: 'Pages', icon: 'pages', href: '#/content/page', match: /^\/(content\/page|edit\/page|templates)/, sub: [['All Pages', '#/content/page'], ['Add New', '#/edit/page/new', 'content.create'], ['Templates & Blocks', '#/templates']] },
    { id: 'media', label: 'Media', icon: 'photo', href: '#/media', match: /^\/media/, sub: [['Library', '#/media'], ['Add New', '#/media?upload=1', 'media.upload']] },
    { id: 'authors', label: 'Authors', icon: 'person', href: '#/authors', match: /^\/authors/, sub: [['All Authors', '#/authors'], ['Add New', '#/authors/new', 'authors.edit']] },
    { sep: 'Workflow' },
    { id: 'reviews', label: 'Reviews', icon: 'seal', href: '#/reviews', match: /^\/reviews/, badge: () => reviewCount() },
    { id: 'bulk', label: 'Bulk Upload', icon: 'tray', href: '#/bulk', match: /^\/bulk/, sub: [['Upload', '#/bulk'], ['Templates', '#/bulk?tab=templates'], ['History', '#/bulk?tab=history']] },
    { sep: 'Site & SEO' },
    { id: 'seo', label: 'SEO', icon: 'globe', href: '#/seo/redirects', match: /^\/seo/, sub: [['Redirects', '#/seo/redirects'], ['Variables', '#/seo/variables'], ['XML Sitemap', '#/seo/sitemap'], ['Structured Data', '#/seo/schema']] },
    { sep: 'Admin' },
    { id: 'activity', label: 'Activity Log', icon: 'clock', href: '#/activity', match: /^\/activity/ },
    { id: 'access', label: 'Team & Access', icon: 'people', href: '#/access', match: /^\/(access|users)/, perm: 'users.manage', badge: () => S.state.users.filter((u) => u.pending && u.active).length },
    { id: 'settings', label: 'Settings', icon: 'sliders', href: '#/settings', match: /^\/settings/ },
  ];

  const reviewCount = () => S.state.content.filter((c) => c.status === 'review').length + S.state.authors.filter((a) => a.status === 'review').length + S.state.variables.filter((v) => v.pending).length;

  const parseHash = () => {
    const raw = (location.hash || '#/dashboard').slice(1);
    const [path, qs] = raw.split('?');
    return { path: path || '/dashboard', query: new URLSearchParams(qs || ''), raw: '#' + raw };
  };

  /* ------------------------------------------------------------------ */
  /* Sign-in and account creation (CMS-001) live in views/auth.js.       */
  /* ------------------------------------------------------------------ */
  function renderLogin() { C.auth.render('signin'); }

  /* ------------------------------------------------------------------ */
  /* Shell                                                                */
  /* ------------------------------------------------------------------ */
  function renderShell() {
    const root = document.getElementById('root');
    const collapsed = localStorage.getItem('sccl-cms-sb') === '1';
    root.innerHTML = `<a class="skip-link" href="#view" id="skip-link">Skip to main content</a><div class="app ${collapsed ? 'sb-collapsed' : ''}" id="app">
      <header class="topbar" id="topbar"></header>
      <aside class="sidebar" id="sidebar" aria-label="Main menu"></aside>
      <main class="main" id="view" tabindex="-1"></main>
    </div>`;
    renderTop();
    renderNav();
    // the skip link moves focus to the page itself, without changing the address
    document.getElementById('skip-link').onclick = (e) => { e.preventDefault(); const v = document.getElementById('view'); v.focus(); v.scrollIntoView({ block: 'start' }); };
  }

  function renderTop() {
    const me = S.me();
    const st = S.state;
    const n = S.myNotifications().filter((x) => !x.readBy.includes(me.id)).length;
    const app = document.getElementById('app');
    app.classList.toggle('env-prod', st.env === 'prod');
    document.getElementById('topbar').innerHTML = `
      <button class="icon-btn mobile-menu" id="mob" aria-label="Menu">${UI.icon('menu')}</button>
      <a class="brand" href="#/dashboard" aria-label="Shriram Credit Content Studio: dashboard"><img class="brand-logo" src="assets/brand/shriram-credit-logo.png" alt="Shriram Credit"><span class="brand-sep" aria-hidden="true"></span><span class="brand-name">Content Studio <b>CMS</b></span></a>
      <button class="env-badge ${st.env}" id="env-btn" title="Environment">${st.env === 'prod' ? 'Production' : 'UAT'}</button>
      <span class="chip dot t-orange offline-chip" id="offline-chip" role="status" title="Your changes are kept on this page and sent when the connection is back" ${S.live && S.live.offline ? '' : 'hidden'}>Offline</span>
      <button class="search-trigger" id="search-btn">${UI.icon('search', 'sm')}<span>Search or jump to…</span><kbd>Ctrl K</kbd></button>
      <span class="spacer"></span>
      <div class="top-actions">
        <button class="btn btn-primary btn-sm" id="new-btn">${UI.icon('plus', 'sm')}<span class="new-lbl">New</span></button>
        <a class="icon-btn view-site" href="${U.esc(R.base())}" target="_blank" rel="noopener" title="View website">${UI.icon('ext')}</a>
        <button class="icon-btn" id="theme-btn" title="Appearance">${UI.icon(st.theme === 'dark' ? 'sun' : 'moon')}</button>
        <button class="icon-btn badge-dot" id="bell-btn" ${n ? `data-count="${n > 9 ? '9+' : n}"` : ''} title="Notifications" aria-label="${n ? `Notifications, ${n} unread` : 'Notifications'}">${UI.icon('bell')}</button>
        <button class="user-btn" id="user-btn">${UI.avatar(me)}<span class="meta"><b>${U.esc(me.name)}</b><span>${me.roles.map(R.roleLabel).join(', ')}</span></span>${UI.icon('chevD', 'xs')}</button>
      </div>`;
    const $ = (id) => document.getElementById(id);
    $('mob').onclick = () => app.classList.toggle('sb-open');
    $('search-btn').onclick = openPalette;
    $('theme-btn').onclick = () => { st.theme = st.theme === 'dark' ? 'light' : 'dark'; applyTheme(); S.save(); renderTop(); };
    $('env-btn').onclick = (e) => UI.menu(e.currentTarget, [
      { header: 'Environment' },
      { label: 'UAT · Test', icon: 'sparkle', checked: st.env === 'uat', disabled: !me.access.uat, onClick: () => switchEnv('uat') },
      { label: 'Production · Live', icon: 'globe', checked: st.env === 'prod', disabled: !me.access.prod, title: me.access.prod ? '' : 'You do not have Production access', onClick: () => switchEnv('prod') },
      { divider: true },
      { header: me.access.prod ? 'Test and live have separate access' : 'You have UAT access only', norm: true },
    ], { width: 250 });
    $('new-btn').onclick = (e) => UI.menu(e.currentTarget, [
      { label: 'Article', icon: 'doc', disabled: !R.can('content.create'), onClick: () => A.go('#/edit/article/new') },
      { label: 'Product page', icon: 'product', disabled: !R.can('content.create'), onClick: () => A.go('#/edit/product/new') },
      { label: 'Page from template', icon: 'pages', disabled: !R.can('content.create'), onClick: () => C.views.pickTemplate() },
      { label: 'Author profile', icon: 'person', disabled: !R.can('authors.edit'), onClick: () => A.go('#/authors/new') },
      { divider: true },
      { label: 'Upload media', icon: 'photo', disabled: !R.can('media.upload'), onClick: () => A.go('#/media?upload=1') },
      { label: 'Bulk upload', icon: 'tray', disabled: !R.can('bulk.upload'), onClick: () => A.go('#/bulk') },
    ], { align: 'right', width: 220 });
    $('bell-btn').onclick = (e) => {
      const list = S.myNotifications().slice(0, 8);
      const unread = (x) => !x.readBy.includes(me.id);
      // opening one marks it read; unread ones stand out
      const open = (x) => { if (unread(x)) { x.readBy.push(me.id); S.save(); renderTop(); } if (x.link) A.go(x.link); };
      UI.menu(e.currentTarget, [
        { header: n ? `Notifications · ${n} new` : 'Notifications' },
        ...(list.length ? list.map((x) => ({ label: U.truncate(x.text, 58), title: x.text, unread: unread(x), icon: { err: 'alert', warn: 'info', ok: 'check' }[x.kind] || 'bell', kbd: U.rel(x.at), onClick: () => open(x) })) : [{ header: 'You are all caught up', norm: true }]),
        { divider: true },
        { label: 'Mark all as read', icon: 'check', disabled: !n, onClick: () => { S.myNotifications().forEach((x) => { if (!x.readBy.includes(me.id)) x.readBy.push(me.id); }); S.save(); renderTop(); } },
      ], { align: 'right', width: 380 });
    };
    $('user-btn').onclick = (e) => UI.menu(e.currentTarget, [
      { html: `<div style="display:flex;gap:10px;align-items:center;padding:8px 10px 10px">${UI.avatar(me, 'lg')}<div><div style="font-weight:600">${U.esc(me.name)}</div><div class="small muted">${U.esc(me.email)}</div><div style="margin-top:4px">${UI.roleChips(me.roles)}</div></div></div>` },
      { divider: true },
      ...(R.can('users.manage') ? [{ label: 'Team & Access', icon: 'people', onClick: () => A.go('#/access') }] : []),
      { label: S.state.showReq ? 'Hide requirement IDs' : 'Show requirement IDs', icon: 'tag', kbd: 'Prototype', onClick: () => { S.state.showReq = !S.state.showReq; S.save(); applyTheme(); } },
      { label: 'Sign out', icon: 'logout', onClick: signOut },
    ], { align: 'right', width: 330 });
  }

  function renderNav() {
    const { path } = parseHash();
    const sb = document.getElementById('sidebar');
    const curHash = location.hash;
    sb.innerHTML = NAV.filter((n) => !n.perm || R.can(n.perm)).map((n) => {
      if (n.sep) return `<div class="nav-sep">${n.sep}</div>`;
      const active = n.match.test(path);
      const badge = n.badge ? n.badge() : 0;
      const subs = (n.sub || []).filter((s) => !s[2] || R.can(s[2]));
      const exact = subs.find((s) => s[1] === curHash);
      const isOn = (s) => (exact ? s === exact : s[1] === curHash.split('?')[0]);
      return `<div class="nav-item ${active ? 'active' : ''}">
        <a class="nav-link" href="${n.href}" title="${n.label}" ${active ? 'aria-current="page"' : ''}>${UI.icon(n.icon)}<span class="lbl">${n.label}</span>${badge ? `<span class="nav-count">${badge}</span>` : ''}</a>
        ${subs.length ? `<div class="nav-sub fly">${subs.map((s) => `<a href="${s[1]}" class="${isOn(s) ? 'on' : ''}">${s[0]}</a>`).join('')}</div>` : ''}
      </div>`;
    }).join('') + `<div class="sidebar-foot"><button class="collapse-btn" id="collapse-btn">${UI.icon('sidebar')}<span>Collapse menu</span></button></div>`;
    sb.querySelectorAll('.nav-item').forEach((item) => {
      const fly = item.querySelector('.nav-sub.fly');
      if (!fly) return;
      item.addEventListener('mouseenter', () => { const r = item.getBoundingClientRect(); fly.style.top = r.top + 'px'; });
    });
    document.getElementById('collapse-btn').onclick = () => {
      const app = document.getElementById('app');
      app.classList.toggle('sb-collapsed');
      localStorage.setItem('sccl-cms-sb', app.classList.contains('sb-collapsed') ? '1' : '0');
    };
  }

  function applyTheme() {
    document.documentElement.dataset.theme = S.state.theme === 'dark' ? 'dark' : 'light';
    document.documentElement.classList.toggle('show-req', !!S.state.showReq);
  }

  async function switchEnv(env) {
    if (env === S.state.env) return;
    if (env === 'prod') {
      const ok = await UI.confirm('Switch to Production?', 'You are moving to the <b>live</b> environment. Everything you publish here appears on <b>www.shriramcredit.in</b>. Bulk publishing and settings are limited to administrators in Production.', { ok: 'Switch to Production', danger: true });
      if (!ok) return;
    }
    S.state.env = env;
    S.log('Switched environment', { kind: 'system', id: env, title: env === 'prod' ? 'Production' : 'UAT' });
    S.save();
    renderTop(); renderNav(); route();
    UI.toast(env === 'prod' ? 'You are now in Production' : 'You are now in UAT (test)', env === 'prod' ? 'warn' : 'ok');
  }
  async function signOut() {
    if (A.guard && !(await A.guard())) return;
    A.guard = null;
    if (S.live && S.live.on) { await S.signOut(); renderLogin(1); return; } // the server records it
    S.log('Signed out', { kind: 'user', id: S.me().id, title: S.me().name });
    S.state.currentUserId = null;
    S.save();
    renderLogin(1);
  }

  /* ------------------------------------------------------------------ */
  /* Router                                                               */
  /* ------------------------------------------------------------------ */
  let lastHash = location.hash;
  let ignoreHash = false;
  function route() {
    const { path, query } = parseHash();
    const el = document.getElementById('view');
    if (!el) return;
    let found = null;
    for (const [re, name, keys] of ROUTES) {
      const m = path.match(re);
      if (m) { const params = {}; keys.forEach((k, i) => { params[k] = m[i + 1]; }); found = { name, params }; break; }
    }
    renderNav();
    renderTop();
    document.getElementById('app').classList.remove('sb-open');
    UI.closeMenu();
    if (!found || !C.views[found.name]) {
      el.innerHTML = UI.empty('alert', 'Page not found', 'This address does not exist in the CMS.', '<a class="btn" href="#/dashboard">Go to Dashboard</a>');
      return;
    }
    A.current = { ...found, query };
    A.guard = null;
    window.onbeforeunload = null;
    if (C.views.productBuilder) C.views.productBuilder.closeAll(); // a product page's live preview stays with its editor
    try {
      C.views[found.name](el, { params: found.params, query });
    } catch (err) {
      console.error(err);
      el.innerHTML = UI.empty('alert', 'Something went wrong', U.esc(err.message));
    }
    if (!query.has('keep')) window.scrollTo(0, 0);
    setTitle();
  }
  /* The browser tab names the screen, so several open tabs can be told apart */
  function setTitle() {
    const h = document.querySelector('#view h1');
    const name = A.current && A.current.name === 'dashboard' ? 'Dashboard' : h && h.firstChild ? String(h.firstChild.textContent || '').trim() : '';
    document.title = name ? `${name} · Content Studio CMS` : 'Content Studio CMS · Shriram Credit';
  }
  A.setTitle = setTitle;
  A.go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
  /* A view replaced the address without navigating (for example /new → /ART-0015). */
  A.markHash = (hash) => { lastHash = hash; if (A.current) A.current.query = new URLSearchParams((hash.split('?')[1]) || ''); };
  A.refresh = () => {
    if (!A.current) return;
    const y = window.scrollY;
    renderNav(); renderTop();
    try { C.views[A.current.name](document.getElementById('view'), { params: A.current.params, query: A.current.query }); } catch (err) { console.error(err); }
    window.scrollTo(0, y);
  };
  window.addEventListener('hashchange', async () => {
    if (ignoreHash) { ignoreHash = false; return; }
    if (!S.me()) return;
    const target = location.hash;
    if (A.guard) {
      ignoreHash = true;
      history.replaceState(null, '', lastHash);
      ignoreHash = false;
      const ok = await A.guard();
      if (!ok) return;
      A.guard = null;
      lastHash = target;
      history.replaceState(null, '', target);
      route();
      return;
    }
    lastHash = target;
    route();
  });

  /* ------------------------------------------------------------------ */
  /* Search palette (Ctrl/Cmd + K)                                        */
  /* ------------------------------------------------------------------ */
  function openPalette() {
    const cmds = [
      ['Go to Dashboard', '#/dashboard', 'grid'], ['All Articles', '#/content/article', 'doc'], ['Product Pages', '#/content/product', 'product'], ['All Pages', '#/content/page', 'pages'],
      ['Media Library', '#/media', 'photo'], ['Authors', '#/authors', 'person'], ['Reviews', '#/reviews', 'seal'], ['Bulk Upload', '#/bulk', 'tray'],
      ['Redirects', '#/seo/redirects', 'branch'], ['Variables', '#/seo/variables', 'braces'], ['XML Sitemap', '#/seo/sitemap', 'sitemap'],
      ['Activity Log', '#/activity', 'clock'], ['Team & Access', '#/access', 'people', 'users.manage'], ['Settings', '#/settings', 'sliders'],
      ['New Article', '#/edit/article/new', 'plus'],
    ].filter((c) => !c[3] || R.can(c[3]));
    let sel = 0, results = [];
    const m = UI.modal({
      title: null, width: 640, className: 'palette',
      body: `<div class="p-input">${UI.icon('search', 'lg')}<input id="p-q" placeholder="Search articles, product pages, pages, authors, media or commands" autocomplete="off" autofocus><kbd class="small muted">Esc</kbd></div><div class="p-list" id="p-list"></div>`,
      onOpen: (el, close) => {
        const q = el.querySelector('#p-q');
        const list = el.querySelector('#p-list');
        const draw = () => {
          const t = q.value.trim().toLowerCase();
          const match = (s) => String(s || '').toLowerCase().includes(t);
          results = [];
          const content = S.state.content.filter((c) => !t || match(c.title) || match(c.slug) || match(c.id)).slice(0, t ? 8 : 5)
            .map((c) => ({ g: { article: 'Articles', product: 'Product Pages' }[c.type] || 'Pages', label: c.title || '(no title)', sub: `${c.id} · ${R.statusLabel(c.status)} · ${R.pathOf(c)}`, href: `#/edit/${c.type}/${c.id}`, icon: { article: 'doc', product: 'product' }[c.type] || 'pages' }));
          const authors = t ? S.state.authors.filter((a) => match(a.fullName) || match(a.id)).slice(0, 4).map((a) => ({ g: 'Authors', label: a.fullName, sub: `${a.id} · ${R.statusLabel(a.status)}`, href: `#/authors/${a.id}`, icon: 'person' })) : [];
          const media = t ? S.state.media.filter((x) => match(x.name) || match(x.id) || match(x.title)).slice(0, 4).map((x) => ({ g: 'Media', label: x.name, sub: x.id, href: `#/media?sel=${x.id}`, icon: 'photo' })) : [];
          const c2 = cmds.filter((c) => !t || match(c[0])).slice(0, t ? 6 : 6).map((c) => ({ g: 'Go to', label: c[0], sub: '', href: c[1], icon: c[2] }));
          results = [...content, ...authors, ...media, ...c2];
          sel = Math.min(sel, Math.max(0, results.length - 1));
          let g = '';
          list.innerHTML = results.length ? results.map((r, i) => { const head = r.g !== g ? `<div class="p-group">${r.g}</div>` : ''; g = r.g; return `${head}<a class="p-item ${i === sel ? 'on' : ''}" data-i="${i}" href="${r.href}">${UI.icon(r.icon)}<div><div>${U.esc(r.label)}</div>${r.sub ? `<div class="t2">${U.esc(r.sub)}</div>` : ''}</div></a>`; }).join('') : `<div class="empty small">No results for “${U.esc(q.value)}”</div>`;
        };
        q.addEventListener('input', () => { sel = 0; draw(); });
        q.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(results.length - 1, sel + 1); draw(); list.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }
          if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); list.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }
          if (e.key === 'Enter' && results[sel]) { e.preventDefault(); close(); A.go(results[sel].href); }
        });
        list.addEventListener('click', (e) => { const a = e.target.closest('[data-i]'); if (a) { e.preventDefault(); close(); A.go(results[+a.dataset.i].href); } });
        draw();
      },
    });
    return m;
  }
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && S.me()) { e.preventDefault(); if (!document.querySelector('.palette')) openPalette(); }
  });

  /* ------------------------------------------------------------------ */
  /* Boot                                                                 */
  /* ------------------------------------------------------------------ */
  async function boot() {
    applyTheme();
    const me = S.me();
    // only active, approved people get in; anyone else goes back to sign-in
    if (!me || !me.active || me.pending) { S.state.currentUserId = null; renderLogin(1); return; }
    document.title = 'Content Studio CMS · Shriram Credit';
    renderShell();
    lastHash = location.hash || '#/dashboard';
    if (!location.hash) history.replaceState(null, '', '#/dashboard');
    route();
    const ran = await R.runScheduler();
    if (ran.length) { UI.toast(`${U.plural(ran.length, 'scheduled job')} ran while you were away`, 'info'); A.refresh(); }
  }
  A.boot = boot;
  A.renderTop = () => { if (S.me() && document.getElementById('topbar')) { renderTop(); renderNav(); } };
  A.openPalette = openPalette;

  /* ------------------------------------------------------------------ */
  /* Shared studio: other people's changes arriving                       */
  /* ------------------------------------------------------------------ */
  const KIND_NAME = { content: 'item', authors: 'author profile', media: 'media file', redirects: 'redirect', variables: 'variable', categories: 'category', $: 'setting' };
  S.onRemote((touched, clashes) => {
    if (!S.live.user || !document.getElementById('topbar')) return;
    const me = S.me();
    // an administrator disabled or removed this account: it signs out here too
    if (!me || !me.active || me.pending) {
      S.signOut().then(() => { renderLogin(1); UI.toast('Your access to Content Studio has changed. Ask the administrator if you need it back.', 'info', 7000); });
      return;
    }
    if (S.state.env === 'prod' && !me.access.prod) { S.state.env = 'uat'; S.save(); UI.toast('You no longer have Production access, so you’re in UAT', 'info', 5000); }
    clashes.forEach((x) => {
      const what = x.title ? `“${U.truncate(x.title, 40)}”` : `this ${KIND_NAME[x.c] || 'item'}`;
      UI.toast(x.refused ? `You can’t change ${what}, so it’s back as it was.` : `${S.userName(x.by)} changed ${what} at the same moment. Their version is kept.`, 'warn', 7000);
    });
    const others = touched.filter((ch) => ch.by !== me.id);
    const cur = A.current;
    const forms = ['editor', 'authorEdit', 'settings'];
    if (cur && forms.includes(cur.name)) {
      // never redraw a form someone is filling in; say when what they have open changed
      const open = cur.name === 'editor' ? ['content', cur.params.id] : cur.name === 'authorEdit' ? ['authors', cur.params.id] : ['$', 'settings'];
      const ch = others.find((x) => x.c === open[0] && x.id === open[1]);
      if (ch) UI.toast(`${S.userName(ch.by)} just saved changes to this ${cur.name === 'settings' ? 'page' : KIND_NAME[open[0]]}.`, 'info', 6000);
      renderTop(); renderNav();
      return;
    }
    const typing = document.activeElement && document.activeElement.closest && document.activeElement.closest('#view') && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    const busy = typing || document.querySelector('#overlay-root > *') || document.querySelector('.popover[role="menu"]');
    if (others.length && !busy) A.refresh();
    else { renderTop(); renderNav(); }
  });

  window.addEventListener('cs-connection', () => { const c = document.getElementById('offline-chip'); if (c) c.hidden = !(S.live && S.live.offline); });

  setInterval(async () => {
    if (!S.me()) return;
    const ran = await R.runScheduler();
    ran.forEach(({ it, r, action }) => UI.toast(r.ok ? `Scheduled: “${U.truncate(R.titleOf(it), 40)}” is now ${it.status === 'published' ? 'live' : 'unpublished'}` : `Scheduled ${action === 'unpublish' ? 'take-down' : 'publish'} failed: “${U.truncate(R.titleOf(it), 40)}”`, r.ok ? 'ok' : 'err', 5000));
    if (ran.length && C.app.current && C.app.current.name !== 'editor') A.refresh();
  }, 30000);

  document.addEventListener('DOMContentLoaded', async () => {
    await S.load();
    boot();
  });
})(window.CMS);
