/* Shriram Credit CMS: UI components (icons, modals, menus, toasts, chips) */
(function (C) {
  'use strict';
  const U = C.util;
  const UI = (C.ui = {});

  /* ---- Icons: simple line icons in the spirit of SF Symbols ---- */
  const P = {
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
    doc: '<path d="M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M14 3v5h5M8.5 13h7M8.5 16.5h7M8.5 9.5h3"/>',
    pages: '<rect x="6" y="3" width="13" height="16" rx="2.5"/><path d="M6 7H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-1"/>',
    photo: '<rect x="3" y="4.5" width="18" height="15" rx="3"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="M21 15.5l-5-5-9 9"/>',
    person: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5c1.2-3.8 4-5.6 7.5-5.6s6.3 1.8 7.5 5.6"/>',
    people: '<circle cx="9" cy="8.5" r="3.3"/><path d="M2.8 19.5c.9-3.3 3.2-5 6.2-5s5.3 1.7 6.2 5"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 14.6c2.4.1 4 1.5 4.7 4.4"/>',
    seal: '<path d="M12 2.8l2.2 1.6 2.7-.2.9 2.6 2.3 1.4-.6 2.7 1.1 2.5-2 1.8-.4 2.7-2.7.6-1.7 2.1-2.5-1-2.5 1-1.7-2.1-2.7-.6-.4-2.7-2-1.8 1.1-2.5-.6-2.7 2.3-1.4.9-2.6 2.7.2z"/><path d="M8.7 12.2l2.2 2.2 4.4-4.6"/>',
    tray: '<path d="M3.5 13.5l2.2-7.2A2 2 0 0 1 7.6 5h8.8a2 2 0 0 1 1.9 1.3l2.2 7.2V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M3.5 13.5h5l1 2h5l1-2h5"/><path d="M12 12V7.5M9.8 9.6L12 7.4l2.2 2.2"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z"/>',
    branch: '<circle cx="6" cy="5.5" r="2"/><circle cx="6" cy="18.5" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 7.5v9M18 10c0 4-5 3.5-11 7"/>',
    braces: '<path d="M8 4c-2 0-2.5 1-2.5 3v2.2c0 1.3-.8 2.3-2 2.8 1.2.5 2 1.5 2 2.8V17c0 2 .5 3 2.5 3M16 4c2 0 2.5 1 2.5 3v2.2c0 1.3.8 2.3 2 2.8-1.2.5-2 1.5-2 2.8V17c0 2-.5 3-2.5 3"/>',
    list: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.5" cy="6.5" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="17.5" r="1"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    bell: '<path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
    chevD: '<path d="M6 9.5l6 6 6-6"/>',
    chevR: '<path d="M9.5 6l6 6-6 6"/>',
    chevL: '<path d="M14.5 6l-6 6 6 6"/>',
    chevU: '<path d="M6 14.5l6-6 6 6"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    alert: '<path d="M12 3.8l9.2 16H2.8z"/><path d="M12 10v4.2M12 17.3v.2"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8v.2"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>',
    upload: '<path d="M12 15.5V4M7.5 8.5L12 4l4.5 4.5M4.5 15v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3"/>',
    download: '<path d="M12 4v11.5M7.5 11L12 15.5l4.5-4.5M4.5 15v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3"/>',
    grip: '<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    dup: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2M14 11v6M11 14h6"/>',
    edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    monitor: '<rect x="3" y="4" width="18" height="12.5" rx="2"/><path d="M8.5 20h7M12 16.5V20"/>',
    tablet: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M11 18h2"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    unlink: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1M4 4l16 16"/>',
    ul: '<path d="M9.5 6.5H20M9.5 12H20M9.5 17.5H20"/><circle cx="5" cy="6.5" r="1.3" fill="currentColor"/><circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="5" cy="17.5" r="1.3" fill="currentColor"/>',
    ol: '<path d="M10 6.5h10M10 12h10M10 17.5h10M4 5l1.5-1v5M3.8 14.2c.3-.8 2.6-1 2.4.6-.1.8-2.4 2.2-2.4 3.2h2.6"/>',
    quote: '<path d="M7 7h4v4c0 3-1.5 5-4 6M15 7h4v4c0 3-1.5 5-4 6"/>',
    table: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10M15 9.5v10"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 15.5l-4.5-4.5-8 8"/>',
    undo: '<path d="M9 14L4.5 9.5 9 5"/><path d="M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3"/>',
    redo: '<path d="M15 14l4.5-4.5L15 5"/><path d="M19.5 9.5H10a5.5 5.5 0 0 0 0 11h3"/>',
    clear: '<path d="M6 5h12M12 5l-3 14M4 20l16-16"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    logout: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16.5L5.5 12 10 7.5M5.5 12H15"/>',
    sidebar: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9.5 4v16M5.5 8h1.5M5.5 11h1.5"/>',
    layout: '<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M3.5 9h17M9.5 9v11.5"/>',
    product: '<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M3.5 10.5h17"/><path d="M7 7h5.5M7 14h10M7 17.5h6"/>',
    tag: '<path d="M3.5 12.4V4.5a1 1 0 0 1 1-1h7.9l8.1 8.1a1.5 1.5 0 0 1 0 2.1l-6.8 6.8a1.5 1.5 0 0 1-2.1 0z"/><circle cx="8" cy="8" r="1.4"/>',
    shield: '<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
    history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4.5h4.5M12 7.5V12l3 2"/>',
    send: '<path d="M21 3L10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5z"/>',
    star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    more: '<circle cx="5.5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="18.5" cy="12" r="1.4" fill="currentColor"/>',
    play: '<path d="M7 4.5v15l12-7.5z"/>',
    refresh: '<path d="M20 11.5A8 8 0 0 0 6 6.5L4 8.5M4 4v4.5h4.5M4 12.5a8 8 0 0 0 14 5l2-2M20 20v-4.5h-4.5"/>',
    file: '<path d="M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M14 3v5h5"/>',
    sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
    crumbs: '<path d="M3.5 12h4M10 12h4M16.5 12h4"/><path d="M6.5 9.5L9 12l-2.5 2.5M13 9.5l2.5 2.5-2.5 2.5"/>',
    hero: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M6.5 9h8M6.5 12.5h5M6.5 16h3.5"/>',
    stats: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
    text: '<path d="M5 6.5h14M5 10.5h14M5 14.5h14M5 18.5h9"/>',
    cards: '<rect x="3" y="4.5" width="8" height="7" rx="1.8"/><rect x="13" y="4.5" width="8" height="7" rx="1.8"/><rect x="3" y="13.5" width="8" height="6" rx="1.8"/><rect x="13" y="13.5" width="8" height="6" rx="1.8"/>',
    steps: '<circle cx="5.5" cy="6.5" r="2"/><circle cx="5.5" cy="17.5" r="2"/><path d="M10 6.5h10M10 17.5h10M5.5 8.5v7"/>',
    compare: '<rect x="3" y="4" width="8" height="16" rx="2"/><rect x="13" y="4" width="8" height="16" rx="2"/><path d="M5.5 9h3M15.5 9h3M5.5 12.5h3M15.5 12.5h3"/>',
    faq: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2 1-1.2 1.9v.4M12 17v.2"/>',
    cta: '<rect x="3" y="6" width="18" height="12" rx="6"/><path d="M9 12h6M13 10l2 2-2 2"/>',
    component: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l2.5 2.5M15 8l2 2"/>',
    sitemap: '<rect x="9" y="3" width="6" height="5" rx="1.2"/><rect x="3" y="16" width="6" height="5" rx="1.2"/><rect x="15" y="16" width="6" height="5" rx="1.2"/><path d="M12 8v4M6 16v-2h12v2"/>',
    code: '<path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15"/>',
    filter: '<path d="M4 5h16l-6.2 7.5V19l-3.6-1.8v-4.7z"/>',
  };
  UI.icon = (name, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || P.info}</svg>`;

  /* ---- chips & avatars ---- */
  UI.status = (s, extra = '') => {
    const st = C.rules.STATUS[s] || { label: s, tone: 'gray' };
    return `<span class="chip dot t-${st.tone} ${extra}">${U.esc(st.label)}</span>`;
  };
  UI.avatar = (user, cls = '') => {
    const name = (user && user.name) || '?';
    const h = U.hue(name);
    return `<span class="avatar ${cls}" style="--h:${h}" title="${U.esc(name)}">${U.esc(U.initials(name))}</span>`;
  };
  UI.roleChips = (roles) => roles.map((r) => `<span class="role-chip">${U.esc(C.rules.roleLabel(r))}</span>`).join(' ');
  UI.empty = (icon, title, text = '', action = '') => `<div class="empty">${UI.icon(icon)}<h4>${U.esc(title)}</h4><div class="small">${text}</div>${action ? `<div style="margin-top:14px">${action}</div>` : ''}</div>`;
  UI.toggle = (attrs = '', checked = false, disabled = false) => `<label class="switch"><input type="checkbox" ${attrs} ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span></span></label>`;
  UI.box = ({ title, icon, body, foot = '', tools = '', cls = '', id = '', collapsible = true, flush = false }) => `
    <section class="box ${cls}" ${id ? `id="${id}"` : ''}>
      <header class="box-head"><h3>${icon ? UI.icon(icon, 'sm') : ''}${title}</h3><div class="tools">${tools}${collapsible ? `<button class="icon-btn sm toggle" data-toggle-box aria-label="Collapse">${UI.icon('chevD', 'sm')}</button>` : ''}</div></header>
      <div class="box-body ${flush ? 'flush' : ''}">${body}</div>
      ${foot ? `<footer class="box-foot">${foot}</footer>` : ''}
    </section>`;

  /* ---- toast ---- */
  UI.toast = (msg, kind = 'ok', ms = 3200) => {
    let host = document.querySelector('.toasts');
    if (!host) { host = document.createElement('div'); host.className = 'toasts'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite'); document.body.appendChild(host); }
    const ic = { ok: 'check', err: 'x', warn: 'alert', info: 'info' }[kind] || 'info';
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = `<span class="ti">${UI.icon(ic)}</span><span>${U.esc(msg)}</span>`;
    host.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, ms);
  };

  /* ---- modal ---- */
  UI.modal = ({ title, body, actions = [], width = 520, onOpen, onClose, dismissible = true, className = '' }) => {
    const root = document.getElementById('overlay-root');
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    const tid = 'm' + U.rand(5);
    wrap.innerHTML = `<div class="modal ${className}" role="dialog" aria-modal="true" aria-labelledby="${tid}" style="max-width:${width}px">
      ${title !== null ? `<header class="modal-head"><h2 id="${tid}">${title}</h2><button class="icon-btn" data-close aria-label="Close">${UI.icon('x')}</button></header>` : ''}
      <div class="modal-body">${body}</div>
      ${actions.length ? `<footer class="modal-foot">${actions.map((a, i) => `<button class="btn ${a.kind ? 'btn-' + a.kind : ''}" data-act="${i}" ${a.disabled ? 'disabled' : ''} ${a.id ? `id="${a.id}"` : ''}>${a.icon ? UI.icon(a.icon, 'sm') : ''}${U.esc(a.label)}</button>`).join('')}</footer>` : ''}
    </div>`;
    root.appendChild(wrap);
    const prevFocus = document.activeElement;
    requestAnimationFrame(() => wrap.classList.add('open'));
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      wrap.classList.remove('open');
      document.removeEventListener('keydown', onKey, true);
      setTimeout(() => wrap.remove(), 200);
      onClose && onClose();
      if (prevFocus && prevFocus.focus) try { prevFocus.focus(); } catch (e) { /* ignore */ }
    };
    const onKey = (e) => {
      if (e.key === 'Escape' && dismissible && root.lastElementChild === wrap) { e.stopPropagation(); close(); }
      if (e.key === 'Tab') {
        const f = Array.from(wrap.querySelectorAll('button:not([disabled]),input:not([disabled]),select,textarea,a[href],[tabindex]:not([tabindex="-1"])')).filter((x) => x.offsetParent !== null);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener('keydown', onKey, true);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap && dismissible) close(); });
    const x = wrap.querySelector('[data-close]');
    if (x) x.onclick = close;
    wrap.querySelectorAll('[data-act]').forEach((b) => {
      b.onclick = async () => {
        const a = actions[+b.dataset.act];
        let r;
        if (a.onClick) {
          b.disabled = true;
          try { r = await a.onClick({ close, el: wrap, btn: b }); } finally { if (!closed) b.disabled = false; }
        }
        if (r !== false && a.keepOpen !== true) close();
      };
    });
    if (onOpen) onOpen(wrap, close);
    setTimeout(() => {
      const first = wrap.querySelector('[autofocus]') || wrap.querySelector('.modal-body input:not([type=checkbox]):not([type=radio]):not([disabled]), .modal-body textarea, .modal-body select');
      (first || wrap.querySelector('.modal-foot .btn-primary, .modal-foot .btn:last-child') || wrap.querySelector('[data-close]'))?.focus();
    }, 60);
    return { close, el: wrap };
  };

  UI.confirm = (title, message, { ok = 'Confirm', danger = false, cancel = 'Cancel' } = {}) => new Promise((res) => {
    let done = false;
    const fin = (v) => { if (!done) { done = true; res(v); } };
    UI.modal({ title, body: `<div class="muted" style="font-size:14px">${message}</div>`, width: 460, onClose: () => fin(false),
      actions: [{ label: cancel, onClick: () => fin(false) }, { label: ok, kind: danger ? 'danger-solid' : 'primary', onClick: () => fin(true) }] });
  });

  UI.prompt = ({ title, label = '', value = '', placeholder = '', textarea = false, required = true, ok = 'OK', hint = '', validate }) => new Promise((res) => {
    let done = false;
    const fin = (v) => { if (!done) { done = true; res(v); } };
    UI.modal({
      title, width: 480, onClose: () => fin(null),
      body: `<div class="field">${label ? `<label>${U.esc(label)}</label>` : ''}${textarea ? `<textarea class="textarea" id="pr-v" placeholder="${U.esc(placeholder)}">${U.esc(value)}</textarea>` : `<input class="input" id="pr-v" value="${U.esc(value)}" placeholder="${U.esc(placeholder)}">`}<div class="hint" id="pr-h">${hint}</div></div>`,
      onOpen: (el) => {
        const inp = el.querySelector('#pr-v');
        if (!textarea) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.querySelector('.modal-foot .btn-primary').click(); } });
      },
      actions: [{ label: 'Cancel', onClick: () => fin(null) }, {
        label: ok, kind: 'primary', onClick: ({ el }) => {
          const v = el.querySelector('#pr-v').value.trim();
          const h = el.querySelector('#pr-h');
          if (required && !v) { h.textContent = 'This field is required.'; h.className = 'hint err'; return false; }
          const err = validate ? validate(v) : '';
          if (err) { h.textContent = err; h.className = 'hint err'; el.querySelector('#pr-v').classList.add('invalid'); return false; }
          fin(v);
        },
      }],
    });
  });

  /* ---- popover menu ---- */
  let openMenu = null;
  UI.closeMenu = () => { if (openMenu) { openMenu.remove(); openMenu = null; } };
  UI.menu = (anchor, items, { align = 'left', width } = {}) => {
    const wasSame = openMenu && openMenu._anchor === anchor;
    UI.closeMenu();
    if (wasSame) return;
    const el = document.createElement('div');
    el.className = 'popover';
    el.setAttribute('role', 'menu');
    if (width) el.style.width = width + 'px';
    el.innerHTML = items.map((it, i) => {
      if (it.divider) return '<div class="mdiv"></div>';
      if (it.header) return `<div class="mhead ${it.norm ? 'norm' : ''}">${it.header}</div>`;
      if (it.html) return it.html;
      return `<button class="mi ${it.danger ? 'danger' : ''} ${it.unread ? 'unread' : ''}" role="menuitem" data-i="${i}" ${it.disabled ? 'disabled' : ''} title="${U.esc(it.title || '')}">${it.icon ? UI.icon(it.icon, 'sm') : ''}<span>${U.esc(it.label)}</span>${it.kbd ? `<span class="k">${U.esc(it.kbd)}</span>` : ''}${it.checked ? `<span class="k">${UI.icon('check', 'xs')}</span>` : ''}</button>`;
    }).join('');
    document.body.appendChild(el);
    el._anchor = anchor;
    openMenu = el;
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight;
    let left = align === 'right' ? r.right - w : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    let top = r.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      const it = items[+b.dataset.i];
      UI.closeMenu();
      it.onClick && it.onClick();
    });
    const first = el.querySelector('.mi:not([disabled])');
    if (first) first.focus({ preventScroll: true });
    el.addEventListener('keydown', (e) => {
      const btns = Array.from(el.querySelectorAll('.mi:not([disabled])'));
      const i = btns.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length].focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus(); }
      if (e.key === 'Escape') { UI.closeMenu(); anchor.focus(); }
    });
    return el;
  };
  document.addEventListener('mousedown', (e) => { if (openMenu && !openMenu.contains(e.target) && !openMenu._anchor.contains(e.target)) UI.closeMenu(); });
  window.addEventListener('resize', UI.closeMenu);
  window.addEventListener('scroll', (e) => { if (openMenu && !openMenu.contains(e.target)) UI.closeMenu(); }, true);

  /* collapsible boxes */
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-toggle-box]');
    if (t) t.closest('.box').classList.toggle('collapsed');
  });

  /* ---- Responsive tables ----
     Each cell gets its column's heading as data-label, so on a narrow screen the CSS can show
     every row as a card ("Status: Published"). A heading's hide-lg / hide-md class is copied to
     the cells below it, so the CSS can drop that column when the table runs out of room.
     Views redraw their tables often, so this runs again whenever the page changes. */
  UI.labelTables = (root = document) => {
    root.querySelectorAll('table.t').forEach((t) => {
      const heads = [];
      t.querySelectorAll('thead th').forEach((th) => {
        const span = +th.getAttribute('colspan') || 1;
        const info = { label: th.textContent.replace(/[▲▼]/g, '').trim(), hide: [...th.classList].filter((c) => c.startsWith('hide-')) };
        for (let i = 0; i < span; i++) heads.push(span > 1 ? { label: '', hide: [] } : info);
      });
      if (!heads.length) return;
      t.querySelectorAll('tbody > tr').forEach((tr) => {
        let col = 0;
        [...tr.children].forEach((td) => {
          const span = +td.getAttribute('colspan') || 1;
          const h = span === 1 ? heads[col] : null;
          if (h) {
            if (td.getAttribute('data-label') !== h.label) td.setAttribute('data-label', h.label);
            h.hide.forEach((c) => td.classList.add(c));
          }
          col += span;
        });
      });
    });
  };
  let labelQueued = false;
  new MutationObserver(() => {
    if (labelQueued) return;
    labelQueued = true;
    requestAnimationFrame(() => { labelQueued = false; UI.labelTables(); });
  }).observe(document.body, { childList: true, subtree: true });
})(window.CMS);
