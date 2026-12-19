/* Shriram Credit Content Studio: sign-in and account creation (CMS-001)
   Passwordless sign-in: a one-time code goes to the person's registered mobile number.
   New accounts: details → confirm → verify mobile with a one-time code → dashboard.
   New accounts start with view-only access until an administrator confirms the role
   their team needs (CMS-002), and with UAT access only (CMS-003).
   Prototype: no SMS is sent. The code is shown on screen instead. */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, R = C.rules, UI = C.ui;
  const AU = (C.auth = {});
  const esc = U.esc;

  AU.TEAMS = [
    { id: 'content', label: 'Content & Marketing', role: 'writer' },
    { id: 'seo', label: 'SEO & Digital', role: 'seo' },
    { id: 'compliance', label: 'Compliance & Legal', role: 'reviewer' },
    { id: 'product', label: 'Product & Business', role: 'approver' },
    { id: 'web', label: 'Web & IT', role: 'publisher' },
    { id: 'audit', label: 'Internal Audit', role: 'viewer' },
  ];
  AU.team = (id) => AU.TEAMS.find((t) => t.id === id) || null;
  AU.teamLabel = (id) => (AU.team(id) || {}).label || '';

  const OTP_LEN = 6;
  const OTP_TTL = 5 * 60 * 1000;
  const RESEND_AFTER = 30 * 1000;
  const MAX_TRIES = 5;

  /* ---- helpers ---- */
  const digits = (v) => String(v || '').replace(/\D/g, '');
  // Accepts 98765 43210, +91 98765 43210, 091-98765-43210 and similar.
  AU.normMobile = (v) => {
    let d = digits(v);
    if (d.length > 10 && d.startsWith('91')) d = d.slice(2);
    if (d.length > 10 && d.startsWith('0')) d = d.slice(1);
    return d;
  };
  // Formats as the person types or pastes: "98765 43210".
  AU.typeMobile = (v) => { const d = AU.normMobile(v).slice(0, 10); return d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d; };
  AU.validMobile = (m) => /^[6-9]\d{9}$/.test(m);
  AU.fmtMobile = (m) => (m ? `+91 ${m.slice(0, 5)} ${m.slice(5)}` : '');
  const maskMobile = (m) => `+91 ${m.slice(0, 2)}••• ••${m.slice(7)}`;
  const validEmail = (e) => /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(e) && /\.[a-z]{2,}$/i.test(e);
  const validName = (n) => /^[\p{L}][\p{L} .'-]{1,59}$/u.test(n);
  const findByEmail = (e) => S.state.users.find((u) => (u.email || '').toLowerCase() === e.toLowerCase());
  const findByMobile = (m) => S.state.users.find((u) => u.mobile === m);
  const newCode = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return String(a[0] % 10 ** OTP_LEN).padStart(OTP_LEN, '0'); };
  const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const nextUserId = () => {
    const max = S.state.users.reduce((m, u) => Math.max(m, +(String(u.id).match(/\d+$/) || [0])[0]), 0);
    return 'USR-' + U.pad(max + 1, 2);
  };

  /* ---- flow state (in memory only, never saved) ---- */
  let flow;
  let timer = null;
  const fresh = (view) => ({ view, ident: '', draft: { name: '', email: '', mobile: '', team: '' }, errors: {}, otp: null, confirm: false });

  AU.render = (view = 'signin') => { flow = fresh(view); draw(); };

  /* ---- layout ---- */
  // The brand panel: a still, tilted mosaic of brand imagery and pattern tiles (no text, no motion).
  const img = (f, shape) => `<div class="mtile ${shape}"><img src="assets/media/${f}.webp" alt="" decoding="async"></div>`;
  const pat = (kind, shape) => `<div class="mtile ${shape} ${kind}"></div>`;
  const WALL = [
    [img('hero-doorstep-1200', 'tall'), pat('t-dots', 'sq'), img('mistakes-800', 'wide'), pat('t-ink', 'sq')],
    [img('credit-score-800', 'wide'), pat('t-arch', 'sq'), img('footer-scene-sky-1440', 'tall'), pat('t-rings', 'sq')],
    [img('lamf-hero-horizon-1260', 'tall'), pat('t-ink', 'sq'), img('documents-800', 'wide'), pat('t-lines', 'sq')],
    [img('market-timing-800', 'wide'), pat('t-rings', 'sq'), img('debt-management-800', 'tall'), pat('t-dots', 'sq')],
    [img('key-fact-statement-800', 'tall'), img('mutual-funds-800', 'wide'), pat('t-arch', 'sq'), img('las-800', 'sq')],
  ];
  const art = () => `<aside class="auth-art" aria-label="Shriram Credit Content Studio">
        <div class="auth-wall" aria-hidden="true">${WALL.map((col) => `<div class="wall-col">${col.join('')}</div>`).join('')}</div>
        <div class="auth-grid" aria-hidden="true"></div>
        <div class="auth-pitch"><h2>Content Studio</h2></div>
      </aside>`;
  // Work-account buttons. The real build keeps the one company IT uses.
  const LOGO = {
    microsoft: '<svg viewBox="0 0 21 21" aria-hidden="true"><path fill="#f25022" d="M1 1h9v9H1z"/><path fill="#7fba00" d="M11 1h9v9h-9z"/><path fill="#00a4ef" d="M1 11h9v9H1z"/><path fill="#ffb900" d="M11 11h9v9h-9z"/></svg>',
    google: '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#ffc107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#ff3d00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4caf50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A11.9 11.9 0 0 1 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976d2" d="M43.6 20.1H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>',
  };
  const PROVIDERS = { microsoft: 'Microsoft', google: 'Google' };
  function shell(inner) {
    const env = S.state.env;
    return `<div class="auth">
      ${art()}
      <div class="auth-side">
        <div class="auth-top"><div class="brand"><img class="brand-logo" src="assets/brand/shriram-credit-logo.png" alt="Shriram Credit"><span class="brand-sep" aria-hidden="true"></span><span class="brand-name">Content Studio <b>CMS</b></span></div><span class="env-badge ${env}">${env === 'prod' ? 'Production' : 'UAT'}</span></div>
        <div class="auth-card">${inner}</div>
        <div class="auth-meta">For authorised Shriram Credit staff only. Every sign-in is recorded.</div>
      </div>
    </div>`;
  }
  const tabs = (on) => S.state.settings.allowSignup === false ? '' : `<div class="seg auth-tabs" role="tablist"><button type="button" role="tab" class="${on === 'signin' ? 'on' : ''}" data-go="signin" aria-selected="${on === 'signin'}">Sign in</button><button type="button" role="tab" class="${on === 'signup' ? 'on' : ''}" data-go="signup" aria-selected="${on === 'signup'}">Create account</button></div>`;
  const steps = (n) => `<ol class="auth-steps" aria-label="Steps">${['Your details', 'Confirm', 'Verify mobile'].map((l, i) => `<li class="${i + 1 < n ? 'done' : i + 1 === n ? 'on' : ''}"><span>${i + 1 < n ? UI.icon('check', 'xs') : i + 1}</span>${l}</li>`).join('')}</ol>`;
  const err = (k) => (flow.errors[k] ? `<div class="hint err" id="${k}-err">${flow.errors[k]}</div>` : '');
  const inv = (k) => (flow.errors[k] ? 'invalid' : '');
  const back = (to, label = 'Back') => `<button type="button" class="login-back" data-go="${to}">${UI.icon('chevL', 'sm')}${label}</button>`;

  /* ---- screens ---- */
  const screens = {
    signin: () => `
      ${tabs('signin')}
      <h1>Welcome back</h1>
      <p class="auth-lead">Sign in with your work account, or get a one-time code on your registered mobile.</p>
      <div class="auth-providers">
        <button class="auth-provider" type="button" id="sso" data-provider="microsoft">${LOGO.microsoft}Continue with Microsoft</button>
        <button class="auth-provider" type="button" id="sso-google" data-provider="google">${LOGO.google}Continue with Google</button>
      </div>
      <div class="auth-or"><span>OR</span></div>
      <form id="f-signin" novalidate>
        <div class="field"><label for="si-id">Work email or mobile number</label>
          <input class="input input-lg ${inv('ident')}" id="si-id" autocomplete="username" inputmode="email" placeholder="name@shriramcredit.in or 98765 43210" value="${esc(flow.ident)}" aria-describedby="ident-err">${err('ident')}</div>
        <button class="btn btn-primary btn-xl" type="submit" id="si-send">Send code</button>
      </form>
      ${S.state.settings.allowSignup === false ? '<p class="auth-switch">Need access? Ask the CMS administrator to add you.</p>' : '<p class="auth-switch">New to the CMS? <button type="button" class="link" data-go="signup">Create an account</button></p>'}`,

    signup: () => `
      ${tabs('signup')}
      ${steps(1)}
      <h1>Create your account</h1>
      <form id="f-signup" novalidate>
        <div class="field"><label for="su-name">Full name</label><input class="input input-lg ${inv('name')}" id="su-name" autocomplete="name" value="${esc(flow.draft.name)}" placeholder="As it appears on your company ID" aria-describedby="name-err">${err('name')}</div>
        <div class="field"><label for="su-email">Work email</label><input class="input input-lg ${inv('email')}" id="su-email" type="email" autocomplete="email" value="${esc(flow.draft.email)}" placeholder="name@shriramcredit.in" aria-describedby="email-err">${err('email')}</div>
        <div class="auth-row">
        <div class="field"><label for="su-mobile">Mobile number</label><div class="input-group"><span class="addon">+91</span><input class="input input-lg ${inv('mobile')}" id="su-mobile" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="16" value="${esc(AU.typeMobile(flow.draft.mobile))}" placeholder="98765 43210" aria-describedby="mobile-err"></div>${err('mobile')}</div>
        <div class="field"><label for="su-team">Team</label><select class="select input-lg ${inv('team')}" id="su-team" aria-describedby="team-err"><option value="">Choose team</option>${AU.TEAMS.map((t) => `<option value="${t.id}" ${flow.draft.team === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select>${err('team')}</div>
        </div>
        <button class="btn btn-primary btn-xl" type="submit" id="su-next">Continue</button>
      </form>
      <p class="auth-switch">Already have an account? <button type="button" class="link" data-go="signin">Sign in</button></p>`,

    confirm: () => {
      const d = flow.draft, t = AU.team(d.team);
      return `
      ${back('signup', 'Edit details')}
      ${steps(2)}
      <h1>Check your details</h1>
      <p class="auth-lead">Make sure everything is right before we send the code.</p>
      <dl class="auth-review">
        <div><dt>Full name</dt><dd>${esc(d.name)}</dd></div>
        <div><dt>Work email</dt><dd>${esc(d.email)}</dd></div>
        <div><dt>Mobile number</dt><dd>${esc(AU.fmtMobile(d.mobile))}</dd></div>
        <div><dt>Team</dt><dd>${esc(t.label)}</dd></div>
        <div><dt>Access</dt><dd>${t.role === 'viewer' ? 'View only' : `View only until an administrator confirms <b>${esc(R.roleLabel(t.role))}</b>`}<span>UAT (test) environment. Production access is given separately.</span></dd></div>
      </dl>
      <label class="check auth-consent"><input type="checkbox" id="su-ok" ${flow.confirm ? 'checked' : ''}><span>These details are correct, and I’ll use the CMS in line with company policy.</span></label>
      ${err('confirm')}
      <button class="btn btn-primary btn-xl" type="button" id="su-send">Send verification code</button>`;
    },

    otp: () => {
      const o = flow.otp;
      return `
      ${back(o.purpose === 'signup' ? 'confirm' : 'signin', o.purpose === 'signup' ? 'Back' : 'Use a different email or number')}
      ${o.purpose === 'signup' ? steps(3) : ''}
      <h1>${o.purpose === 'signup' ? 'Verify your mobile number' : 'Enter your code'}</h1>
      <p class="auth-lead">We sent a ${OTP_LEN}-digit code to <b>${esc(maskMobile(o.mobile))}</b>. It expires in <span id="otp-exp">${mmss(o.exp - Date.now())}</span>.</p>
      <form id="f-otp" novalidate>
        <div class="otp" role="group" aria-label="${OTP_LEN}-digit code">${Array.from({ length: OTP_LEN }, (_, i) => `<input class="otp-box" inputmode="numeric" pattern="[0-9]*" ${i === 0 ? 'autocomplete="one-time-code"' : 'autocomplete="off"'} aria-label="Digit ${i + 1}" data-i="${i}">`).join('')}</div>
        <div class="hint err" id="otp-err" role="alert">${flow.errors.otp || ''}</div>
        <button class="btn btn-primary btn-xl" type="submit" id="otp-verify">${o.purpose === 'signup' ? 'Verify and create account' : 'Verify and sign in'}</button>
      </form>
      <p class="auth-switch">Didn’t get it? <button type="button" class="link" id="otp-resend" disabled>Resend in <span id="otp-wait">${mmss(o.resendAt - Date.now())}</span></button></p>
      <div class="auth-demo">${UI.icon('info', 'sm')}<div><b>Prototype:</b> no SMS is sent. Your code is <span class="code" id="otp-demo">${o.code.slice(0, 3)} ${o.code.slice(3)}</span></div></div>`;
    },

    sso: () => `
      ${back('signin')}
      <h1>Choose an account</h1>
      <p class="auth-lead">Prototype: ${PROVIDERS[flow.provider] || 'Company'} sign-in is simulated. Pick a demo user to see what each role can do.</p>
      <div class="login-users">${S.state.users.filter((u) => u.active).map((u) => `<button type="button" class="login-user" data-u="${u.id}">${UI.avatar(u)}<div><div class="t1">${esc(u.name)}</div><div class="t2">${u.roles.map(R.roleLabel).join(' · ')}</div></div><span class="grow"></span>${UI.icon('chevR', 'sm')}</button>`).join('')}</div>`,

    ssoWait: () => `
      <h1>Confirm it’s you</h1>
      <p class="auth-lead">Approve the sign-in request in your authenticator app.</p>
      <div class="mfa"><div class="mfa-boxes">${'••••••'.split('').map(() => '<span>•</span>').join('')}</div><div class="small muted row"><span class="btn-spin"></span>Waiting for approval…</div></div>`,
  };

  function draw() {
    if (timer) { clearInterval(timer); timer = null; }
    if (flow.view === 'signup' && S.state.settings.allowSignup === false) flow.view = 'signin';
    document.title = { signin: 'Sign in', signup: 'Create account', confirm: 'Check your details', otp: 'Enter code', sso: 'Choose an account', ssoWait: 'Confirm it’s you' }[flow.view] + ' · Content Studio CMS';
    const root = document.getElementById('root');
    root.innerHTML = shell(screens[flow.view]());
    bind(root);
  }
  const go = (view) => { flow.errors = {}; flow.view = view; draw(); };

  /* ---- validation ---- */
  function checkDraft() {
    const d = flow.draft, e = {};
    if (!d.name) e.name = 'Enter your full name.';
    else if (!validName(d.name)) e.name = 'Use letters, spaces, dots, hyphens or apostrophes (2–60 characters).';
    if (!d.email) e.email = 'Enter your work email.';
    else if (!validEmail(d.email)) e.email = 'Enter a valid email address, like name@shriramcredit.in.';
    else if (findByEmail(d.email)) e.email = 'An account with this email already exists. <button type="button" class="link" data-go="signin">Sign in instead</button>';
    if (!d.mobile) e.mobile = 'Enter your mobile number.';
    else if (!AU.validMobile(d.mobile)) e.mobile = 'Use a 10-digit number starting with 6–9.';
    else if (findByMobile(d.mobile)) e.mobile = 'Already registered. <button type="button" class="link" data-go="signin">Sign in instead</button>';
    if (!d.team) e.team = 'Choose your team.';
    return e;
  }
  function readDraft(root) {
    const v = (id) => (root.querySelector(id) || {}).value || '';
    flow.draft = { name: v('#su-name').trim().replace(/\s+/g, ' '), email: v('#su-email').trim().toLowerCase(), mobile: AU.normMobile(v('#su-mobile')), team: v('#su-team') };
  }

  /* ---- one-time code ---- */
  function sendCode(purpose, mobile, userId) {
    flow.otp = { purpose, mobile, userId, code: newCode(), exp: Date.now() + OTP_TTL, resendAt: Date.now() + RESEND_AFTER, tries: 0 };
    flow.errors = {};
    flow.view = 'otp';
    draw();
  }

  function verify(root) {
    const o = flow.otp;
    const boxes = [...root.querySelectorAll('.otp-box')];
    const code = boxes.map((b) => b.value).join('');
    const out = root.querySelector('#otp-err');
    const fail = (msg) => {
      out.textContent = msg;
      boxes.forEach((b) => b.classList.add('invalid'));
      root.querySelector('.otp').classList.remove('shake'); void root.querySelector('.otp').offsetWidth; root.querySelector('.otp').classList.add('shake');
    };
    if (code.length < OTP_LEN) return fail(`Enter all ${OTP_LEN} digits.`);
    if (Date.now() > o.exp) return fail('This code has expired. Send a new one.');
    if (o.tries >= MAX_TRIES) return fail('Too many wrong attempts. Send a new code.');
    if (code !== o.code) {
      o.tries++;
      const left = MAX_TRIES - o.tries;
      if (!left) S.log('Sign-in code locked', { kind: 'user', id: o.userId || '', title: maskMobile(o.mobile) }, `${MAX_TRIES} wrong attempts`, o.userId || 'system');
      boxes.forEach((b) => { b.value = ''; });
      boxes[0].focus();
      return fail(left ? `That code isn’t right. ${U.plural(left, 'try', 'tries')} left.` : 'Too many wrong attempts. Send a new code.');
    }
    const btn = root.querySelector('#otp-verify');
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span>Verifying…';
    setTimeout(() => (o.purpose === 'signup' ? finishSignup() : finishSignin(o.userId)), 500);
  }

  function signIn(u, how) {
    if (S.state.env === 'prod' && !u.access.prod) S.state.env = 'uat';
    S.state.currentUserId = u.id;
    S.state.mfaVerified = true;
    S.log('Signed in', { kind: 'user', id: u.id, title: u.name }, how, u.id);
    S.save();
    // every sign-in opens the dashboard, whatever page the last person was on
    history.replaceState(null, '', '#/dashboard');
    flow = fresh('signin');
    C.app.boot();
  }
  function finishSignin(id) {
    const u = S.state.users.find((x) => x.id === id);
    if (!u || !u.active) { AU.render('signin'); return; }
    signIn(u, 'Mobile one-time code');
  }
  function finishSignup() {
    const d = flow.draft, t = AU.team(d.team);
    // re-check in case another account took these details while the code was open
    const clash = checkDraft();
    if (clash.email || clash.mobile) { flow.errors = clash; flow.view = 'signup'; draw(); return; }
    const u = {
      id: nextUserId(), name: d.name, email: d.email, mobile: d.mobile, team: d.team,
      roles: ['viewer'], requestedRole: t.role === 'viewer' ? null : t.role,
      access: { uat: true, prod: false }, active: true,
      createdAt: U.now(), mobileVerifiedAt: U.now(), source: 'self',
    };
    S.state.users.push(u);
    S.log('Created account', { kind: 'user', id: u.id, title: u.name }, `${t.label}; mobile ${maskMobile(u.mobile)} verified${u.requestedRole ? `; requested ${R.roleLabel(u.requestedRole)}` : ''}`, u.id);
    if (u.requestedRole) S.notify({ text: `${u.name} (${t.label}) created an account and needs ${R.roleLabel(u.requestedRole)} access`, link: '#/users', kind: 'info', roles: ['admin'] });
    signIn(u, 'New account · mobile one-time code');
    UI.toast(`Welcome, ${u.name.split(' ')[0]}. Your account is ready.`, 'ok', 4000);
  }

  /* ---- events ---- */
  function bind(root) {
    root.querySelectorAll('[data-go]').forEach((b) => { b.onclick = (e) => { e.preventDefault(); go(b.dataset.go); }; });
    const $ = (s) => root.querySelector(s);

    if (flow.view === 'signin') {
      const inp = $('#si-id');
      if (!flow.ident) inp.focus();
      $('#f-signin').addEventListener('submit', (e) => {
        e.preventDefault();
        flow.ident = inp.value.trim();
        const id = flow.ident;
        let u = null, msg = '';
        if (!id) msg = 'Enter your work email or mobile number.';
        else if (id.includes('@')) { if (!validEmail(id)) msg = 'Enter a valid email address.'; else u = findByEmail(id); }
        else { const m = AU.normMobile(id); if (!AU.validMobile(m)) msg = 'Enter a valid email address or 10-digit mobile number.'; else u = findByMobile(m); }
        if (!msg && !u) msg = `We couldn’t find an account with these details.${S.state.settings.allowSignup === false ? ' Ask the CMS administrator for access.' : ' <button type="button" class="link" data-go="signup">Create an account</button>'}`;
        if (!msg && !u.active) msg = 'This account is disabled. Ask the CMS administrator to turn it back on.';
        if (!msg && !u.mobile) msg = 'This account has no mobile number yet. Continue with your work account, or ask the administrator to add one.';
        if (msg) { flow.errors = { ident: msg }; draw(); root.querySelector('#si-id').focus(); return; }
        sendCode('signin', u.mobile, u.id);
      });
      root.querySelectorAll('[data-provider]').forEach((b) => { b.onclick = () => { flow.provider = b.dataset.provider; go('sso'); }; });
    }

    if (flow.view === 'signup') {
      const first = Object.keys(flow.errors)[0];
      const focusMap = { name: '#su-name', email: '#su-email', mobile: '#su-mobile', team: '#su-team' };
      ($(focusMap[first] || '#su-name')).focus();
      const mob = $('#su-mobile');
      mob.addEventListener('input', () => { mob.value = AU.typeMobile(mob.value); });
      // an error clears as soon as the person edits that field
      [['name', '#su-name'], ['email', '#su-email'], ['mobile', '#su-mobile'], ['team', '#su-team']].forEach(([k, sel]) => {
        const x = $(sel);
        x.addEventListener(x.tagName === 'SELECT' ? 'change' : 'input', () => {
          if (!flow.errors[k]) return;
          delete flow.errors[k];
          x.classList.remove('invalid');
          const h = root.querySelector('#' + k + '-err');
          if (h) h.remove();
        });
      });
      $('#f-signup').addEventListener('submit', (e) => {
        e.preventDefault();
        readDraft(root);
        flow.errors = checkDraft();
        if (Object.keys(flow.errors).length) { draw(); return; }
        flow.confirm = false;
        go('confirm');
      });
    }

    if (flow.view === 'confirm') {
      const ok = $('#su-ok');
      ok.onchange = () => { flow.confirm = ok.checked; };
      $('#su-send').onclick = () => {
        if (!ok.checked) { flow.errors = { confirm: 'Tick the box to confirm your details.' }; draw(); return; }
        const clash = checkDraft();
        if (Object.keys(clash).length) { flow.errors = clash; flow.view = 'signup'; draw(); return; }
        sendCode('signup', flow.draft.mobile, null);
      };
    }

    if (flow.view === 'otp') {
      const o = flow.otp;
      const boxes = [...root.querySelectorAll('.otp-box')];
      const fill = (start, str) => { let i = start; digits(str).split('').forEach((ch) => { if (i < OTP_LEN) boxes[i++].value = ch; }); return i; };
      const complete = () => boxes.every((b) => b.value);
      const clear = () => { root.querySelector('#otp-err').textContent = ''; boxes.forEach((b) => b.classList.remove('invalid')); };
      boxes.forEach((b, i) => {
        b.addEventListener('input', () => {
          const v = digits(b.value);
          clear();
          if (v.length > 1) { b.value = ''; const n = fill(i, v); boxes[Math.min(n, OTP_LEN - 1)].focus(); }
          else { b.value = v; if (v && i < OTP_LEN - 1) boxes[i + 1].focus(); }
          if (complete()) verify(root);
        });
        b.addEventListener('keydown', (e) => {
          if (e.key === 'Backspace' && !b.value && i > 0) { e.preventDefault(); boxes[i - 1].value = ''; boxes[i - 1].focus(); }
          if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); boxes[i - 1].focus(); }
          if (e.key === 'ArrowRight' && i < OTP_LEN - 1) { e.preventDefault(); boxes[i + 1].focus(); }
        });
        b.addEventListener('paste', (e) => {
          e.preventDefault();
          clear();
          const n = fill(i, (e.clipboardData || window.clipboardData).getData('text'));
          boxes[Math.min(n, OTP_LEN - 1)].focus();
          if (complete()) verify(root);
        });
        b.addEventListener('focus', () => b.select());
      });
      boxes[0].focus();
      $('#f-otp').addEventListener('submit', (e) => { e.preventDefault(); verify(root); });
      const resend = $('#otp-resend');
      resend.onclick = () => {
        if (Date.now() < o.resendAt) return;
        Object.assign(o, { code: newCode(), exp: Date.now() + OTP_TTL, resendAt: Date.now() + RESEND_AFTER, tries: 0 });
        flow.errors = {};
        draw();
        UI.toast(`New code sent to ${maskMobile(o.mobile)}`, 'info');
      };
      const tick = () => {
        const exp = root.querySelector('#otp-exp'), wait = root.querySelector('#otp-wait');
        if (!exp) return;
        exp.textContent = mmss(o.exp - Date.now());
        if (Date.now() >= o.resendAt) { resend.disabled = false; resend.textContent = 'Resend code'; } else if (wait) wait.textContent = mmss(o.resendAt - Date.now());
        if (Date.now() > o.exp) { exp.textContent = '0:00'; root.querySelector('#otp-err').textContent = 'This code has expired. Send a new one.'; }
      };
      timer = setInterval(tick, 1000);
    }

    if (flow.view === 'sso') {
      root.querySelectorAll('[data-u]').forEach((b) => { b.onclick = () => { flow.ssoUser = b.dataset.u; go('ssoWait'); }; });
    }
    if (flow.view === 'ssoWait') {
      setTimeout(() => {
        const u = S.state.users.find((x) => x.id === flow.ssoUser);
        if (u) signIn(u, `${PROVIDERS[flow.provider] || 'Company'} work account + verification`);
      }, 1100);
    }
  }
})(window.CMS);
