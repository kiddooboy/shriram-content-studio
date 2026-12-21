/* Content Studio: the shared studio's API (everything under /api/ except the website hand-off).

   Sign-in:        a one-time code goes to the person's work email; the server checks it and
                   gives the browser a session cookie (HttpOnly, 12 hours).
   Joining:        name, work email, mobile and team → a code to the work email → the request
                   waits, with no access at all, until an administrator approves it. Every
                   administrator gets a notification and an email.
   Team & Access:  approve, decline, add, change, disable and remove people. Only administrators,
                   and only the primary administrator can make or change another administrator.
   Studio data:    GET /api/state for everything, then /api/sync to send changes and get
                   everyone else's. Each record carries a revision, so two people changing the
                   same thing never silently overwrite each other: the second gets the first's
                   version back. The activity log is append-only here too.

   Permissions are checked on the server for what matters most: who is signed in and approved,
   who may manage people, who may change settings, and that view-only people change nothing.
   Finer workflow rules (who may approve or publish) are enforced by the studio's own pages. */
'use strict';
const crypto = require('node:crypto');
const Mail = require('./mail');

/* Must match assets/js/core/rules.js (R.ROLES) and assets/js/views/auth.js (AU.TEAMS). */
const ROLES = { writer: 'Writer', seo: 'SEO Manager', reviewer: 'Reviewer', approver: 'Approver', publisher: 'Publisher', admin: 'Administrator', viewer: 'View only' };
const TEAMS = {
  content: { label: 'Content & Marketing', role: 'writer' },
  seo: { label: 'SEO & Digital', role: 'seo' },
  compliance: { label: 'Compliance & Legal', role: 'reviewer' },
  product: { label: 'Product & Business', role: 'approver' },
  web: { label: 'Web & IT', role: 'publisher' },
  audit: { label: 'Internal Audit', role: 'viewer' },
};

/* What the browser keeps for itself, and what only the server changes. */
const LOCAL_KEYS = new Set(['env', 'currentUserId', 'mfaVerified', 'theme', 'showReq']);
const SERVER_COLLS = new Set(['users', 'formerUsers']);
const SERVER_SINGLES = new Set(['accessReset']);
const SNAPSHOT_CAP = { activity: 3000, notifications: 300 };

const CODE_TTL = 5 * 60 * 1000;
const RESEND_AFTER = 30 * 1000;
const MAX_TRIES = 5;
const MAX_SENDS = 5;
const SESSION_TTL = 12 * 3600 * 1000;
const MEDIA_TYPES = { 'image/jpeg': 'image', 'image/png': 'image', 'image/webp': 'image', 'image/gif': 'image', 'application/pdf': 'doc' };

const now = () => new Date().toISOString();
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rid = (n) => Array.from(crypto.randomBytes(n), (b) => ABC[b % ABC.length]).join('');
const pad = (n, w) => String(n).padStart(w, '0');
const digits = (v) => String(v || '').replace(/\D/g, '');
const normMobile = (v) => { let d = digits(v); if (d.length > 10 && d.startsWith('91')) d = d.slice(2); if (d.length > 10 && d.startsWith('0')) d = d.slice(1); return d; };
const validMobile = (m) => /^[6-9]\d{9}$/.test(m);
const validName = (n) => /^[\p{L}][\p{L} .'-]{1,59}$/u.test(n);
const validEmail = (e) => Mail.EMAIL_RE.test(e) && e.length <= 120;
const maskEmail = (e) => { const [l, d] = String(e).split('@'); return `${l.slice(0, 2)}${'•'.repeat(Math.min(8, Math.max(3, l.length - 2)))}@${d}`; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
const roleNames = (rs) => rs.map((r) => ROLES[r] || r).join(', ');
const envNames = (a) => [a.uat && 'UAT', a.prod && 'Production'].filter(Boolean).join(' and ') || 'no environment';
const isAdmin = (u) => !!u && (u.roles || []).includes('admin');
const viewerOnly = (u) => (u.roles || []).length === 1 && u.roles[0] === 'viewer';
const approved = (u) => !!u && u.active && !u.pending;
/* JSON with keys in a fixed order, to compare two objects by content */
const stable = (v) => (Array.isArray(v) ? `[${v.map(stable).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}` : JSON.stringify(v === undefined ? null : v));

class Refusal extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}
const refuse = (status, message, extra) => { throw new Refusal(status, message, extra); };

function createStudio({ live, publicUrl = '', owner, joinDomains = [], mailCfg = Mail.config(), devCodes = false, secureCookie = false }) {
  const COOKIE = secureCookie ? '__Host-cs_session' : 'cs_session';

  /* ---------------- people ---------------- */
  const users = () => live.list('users');
  const userById = (id) => live.value('users', String(id || ''));
  const byEmail = (e) => users().find((u) => (u.email || '').toLowerCase() === String(e).toLowerCase()) || null;
  const byMobile = (m) => users().find((u) => u.mobile && u.mobile === m) || null;
  const ownerUser = () => users().find((u) => u.owner) || null;
  const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, team: u.team || '', roles: u.roles, access: u.access, active: u.active, owner: !!u.owner });
  const teamLabel = (t) => (TEAMS[t] || {}).label || '';

  /* One change: every write shares one revision. */
  const commit = (by, fn) => live.tx(() => { const rev = live.change(); return fn((c, id, d) => live.put(rev, c, id, d, by), rev); });
  const logEntry = (by, action, kind, target, details, env) => ({
    id: 'LOG-' + rid(8), at: now(), by, action, kind, targetId: target.id || '', targetTitle: target.title || '', details: String(details || ''), env: env === 'prod' ? 'prod' : 'uat',
  });
  const notice = ({ text, link = '', kind = 'info', roles = [], usersTo = [] }) => ({ id: 'NTF-' + rid(6), at: now(), text, link, kind, roles, users: usersTo, readBy: [] });
  const newUserId = () => 'USR-' + pad(live.allocate('user', 1)[0], 2);
  const retire = (put, u, reason, by) => {
    put('formerUsers', u.id, { id: u.id, name: u.name, email: u.email, team: u.team || '', removedAt: now(), removedBy: by, reason });
    put('users', u.id, null);
  };
  const url = (hash = '') => (publicUrl ? publicUrl.replace(/\/?$/, '/') : '/') + hash;
  const mailLater = (to, tpl) => {
    if (!mailCfg.configured || !to || (Array.isArray(to) && !to.length)) return;
    Mail.send(mailCfg, { to, ...tpl }).catch((e) => console.error(`Email "${tpl.subject}" not sent: ${e.message}`));
  };

  /* The primary administrator always exists and is always an active administrator. */
  function ensureOwner() {
    const email = owner.email.toLowerCase();
    let o = byEmail(email);
    if (!o) {
      // the counter starts after anyone already on record
      const known = [...users(), ...live.list('formerUsers')].map((u) => +(String(u.id).match(/\d+$/) || [0])[0]);
      const counters = live.value('$', 'counters') || {};
      if (known.length && (counters.user || 0) < Math.max(...known)) live.write('$', 'counters', { ...counters, user: Math.max(...known) }, 'system');
      o = { id: newUserId(), name: owner.name, email, mobile: '', team: '', roles: ['admin'], access: { uat: true, prod: true }, active: true, createdAt: now(), source: 'setup' };
      commit('system', (put) => {
        put('users', o.id, { ...o, owner: true });
        const e = logEntry('system', 'Set up the administrator', 'user', { id: o.id, title: o.name }, `${o.email} · primary administrator`);
        put('activity', e.id, e);
      });
      console.log(`Primary administrator: ${o.name} <${o.email}> (${o.id})`);
    }
    commit('system', (put) => {
      users().forEach((u) => {
        const isOwner = (u.email || '').toLowerCase() === email;
        const want = isOwner
          ? { ...u, owner: true, active: true, access: { uat: true, prod: true }, roles: u.roles.includes('admin') ? u.roles : ['admin'] }
          : (() => { const x = { ...u }; delete x.owner; return x; })();
        if (isOwner) { delete want.pending; delete want.requestedRole; }
        if (stable(want) !== stable(u)) put('users', u.id, want);
      });
    });
  }
  ensureOwner();

  /* ---------------- sessions ---------------- */
  const cookies = (req) => Object.fromEntries(String(req.headers.cookie || '').split(';').map((p) => p.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, v.join('=')]));
  const cookieOut = (token, maxAgeS) => `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeS}${secureCookie ? '; Secure' : ''}`;
  /* The signed-in, approved person making this request, or null. */
  function who(req) {
    const token = cookies(req)[COOKIE];
    const s = live.sessionGet(token);
    if (!s) return null;
    const u = userById(s.user_id);
    if (!approved(u)) { live.sessionEnd(token); return null; }
    return { u, token };
  }
  const need = (req, test, message = 'You can’t do this.') => {
    const w = who(req);
    if (!w) refuse(401, 'Your session has ended. Sign in again.');
    if (test && !test(w.u)) refuse(403, message);
    return w.u;
  };

  /* ---------------- rate limits (in memory) ---------------- */
  const hits = new Map();
  const limited = (key, max, windowMs) => {
    const t = Date.now();
    const list = (hits.get(key) || []).filter((x) => t - x < windowMs);
    const over = list.length >= max;
    if (!over) list.push(t);
    hits.set(key, list);
    return over;
  };
  setInterval(() => { const t = Date.now(); for (const [k, v] of hits) if (!v.some((x) => t - x < 3600e3)) hits.delete(k); live.purge(); }, 10 * 60 * 1000).unref();

  /* ---------------- one-time codes ---------------- */
  const newCode = () => pad(crypto.randomInt(0, 1e6), 6);
  async function sendCode(email, code, purpose, name) {
    if (!mailCfg.configured) {
      if (devCodes) return;
      refuse(503, 'Email isn’t set up on the Content Studio server yet, so no code can be sent. Ask the administrator.');
    }
    try { await Mail.send(mailCfg, { to: email, ...Mail.templates.code({ code, purpose, name, minutes: CODE_TTL / 60000 }) }); }
    catch (e) {
      console.error(`Sign-in code email to ${maskEmail(email)} not sent: ${e.message}`);
      refuse(502, 'We couldn’t send the email just now. Try again in a minute.');
    }
  }
  const codeReply = (id, to, code) => ({ challenge: id, to, expiresIn: CODE_TTL, resendIn: RESEND_AFTER, ...(devCodes && !mailCfg.configured ? { devCode: code } : {}) });
  const tooMany = () => refuse(429, 'Too many codes asked for. Wait a while and try again.');

  const auth = {
    async code(req, body, ctx) {
      if (limited('code-ip:' + ctx.ip, 20, 3600e3)) tooMany();
      const ident = String(body.ident || '').trim().slice(0, 120);
      let u = null;
      if (!ident) refuse(400, 'Enter your work email or mobile number.', { code: 'invalid' });
      if (ident.includes('@')) { if (!validEmail(ident)) refuse(400, 'Enter a valid email address.', { code: 'invalid' }); u = byEmail(ident); }
      else { const m = normMobile(ident); if (!validMobile(m)) refuse(400, 'Enter a valid email address or 10-digit mobile number.', { code: 'invalid' }); u = byMobile(m); }
      if (!u) refuse(404, 'We couldn’t find an account with these details.', { code: 'not_found' });
      if (u.pending) refuse(403, 'Your request to join is waiting for the administrator. You can sign in once it’s approved.', { code: 'pending' });
      if (!u.active) refuse(403, 'This account is disabled. Ask the Content Studio administrator to turn it back on.', { code: 'disabled' });
      if (live.challengesFor(u.email, Date.now() - 3600e3) >= 6) tooMany();
      const id = crypto.randomBytes(18).toString('base64url');
      const code = newCode();
      await sendCode(u.email, code, 'signin', u.name);
      live.challengeAdd({ id, purpose: 'signin', email: u.email, userId: u.id, codeHash: live.codeHash(id, code), expiresAt: Date.now() + CODE_TTL, ip: ctx.ip });
      return codeReply(id, maskEmail(u.email), code);
    },

    async join(req, body, ctx) {
      const settings = live.value('$', 'settings') || {};
      if (settings.allowSignup === false) refuse(403, 'Asking to join is turned off. Ask the Content Studio administrator to add you.', { code: 'closed' });
      if (limited('join-ip:' + ctx.ip, 8, 3600e3)) tooMany();
      const d = {
        name: String(body.name || '').trim().replace(/\s+/g, ' ').slice(0, 80),
        email: String(body.email || '').trim().toLowerCase().slice(0, 120),
        mobile: normMobile(body.mobile),
        team: String(body.team || ''),
      };
      const errors = {};
      if (!d.name) errors.name = 'Enter your full name.';
      else if (!validName(d.name)) errors.name = 'Use letters, spaces, dots, hyphens or apostrophes (2–60 characters).';
      if (!d.email) errors.email = 'Enter your work email.';
      else if (!validEmail(d.email)) errors.email = 'Enter a valid email address, like name@shriramcredit.in.';
      else if (joinDomains.length && !joinDomains.includes(d.email.split('@')[1])) errors.email = `Use your work email (${joinDomains.map((x) => '@' + x).join(' or ')}).`;
      else {
        const u = byEmail(d.email);
        if (u && u.pending) errors.email = 'You have already asked to join with this email. The administrator will review it.';
        else if (u) errors.email = 'An account with this email already exists.';
        if (u && !u.pending) errors.emailTaken = true;
      }
      if (!d.mobile) errors.mobile = 'Enter your mobile number.';
      else if (!validMobile(d.mobile)) errors.mobile = 'Use a 10-digit number starting with 6–9.';
      else if (byMobile(d.mobile)) { errors.mobile = 'Already registered.'; errors.mobileTaken = true; }
      if (!TEAMS[d.team]) errors.team = 'Choose your team.';
      if (Object.keys(errors).length) refuse(400, 'Check your details.', { code: 'fields', errors });
      if (live.challengesFor(d.email, Date.now() - 3600e3) >= 6) tooMany();
      const id = crypto.randomBytes(18).toString('base64url');
      const code = newCode();
      await sendCode(d.email, code, 'join', d.name);
      live.challengeAdd({ id, purpose: 'join', email: d.email, draft: d, codeHash: live.codeHash(id, code), expiresAt: Date.now() + CODE_TTL, ip: ctx.ip });
      return codeReply(id, d.email, code);
    },

    async resend(req, body, ctx) {
      const c = live.challengeGet(body.challenge);
      if (!c || c.used) refuse(400, 'This code has expired. Start again.', { code: 'expired' });
      if (Date.now() - c.sent_at < RESEND_AFTER - 1000) refuse(429, 'Wait a few seconds before asking for a new code.');
      if (c.sends >= MAX_SENDS || limited('code-ip:' + ctx.ip, 20, 3600e3)) tooMany();
      const code = newCode();
      const u = c.user_id ? userById(c.user_id) : null;
      await sendCode(c.email, code, c.purpose, u ? u.name : (c.draft || {}).name);
      live.challengeResent(c.id, live.codeHash(c.id, code), Date.now() + CODE_TTL);
      return codeReply(c.id, c.purpose === 'join' ? c.email : maskEmail(c.email), code);
    },

    async verify(req, body, ctx) {
      if (limited('verify-ip:' + ctx.ip, 60, 3600e3)) refuse(429, 'Too many attempts from this network. Wait a while and try again.');
      const c = live.challengeGet(body.challenge);
      if (!c || c.used || Date.now() > c.expires_at) refuse(400, 'This code has expired. Send a new one.', { code: 'expired' });
      if (c.tries >= MAX_TRIES) refuse(429, 'Too many wrong attempts. Send a new code.', { code: 'locked' });
      const given = Buffer.from(live.codeHash(c.id, digits(body.code)));
      const right = Buffer.from(c.code_hash);
      if (given.length !== right.length || !crypto.timingSafeEqual(given, right)) {
        live.challengeTried(c.id);
        const left = MAX_TRIES - (c.tries + 1);
        if (!left) commit('system', (put) => { const e = logEntry(c.user_id || 'system', 'Sign-in code locked', 'user', { id: c.user_id || '', title: maskEmail(c.email) }, `${MAX_TRIES} wrong attempts`, body.env); put('activity', e.id, e); });
        refuse(400, left ? `That code isn’t right. ${plural(left, 'try', 'tries')} left.` : 'Too many wrong attempts. Send a new code.', { code: 'wrong', left });
      }
      live.challengeUsed(c.id);

      if (c.purpose === 'signin') {
        const u = userById(c.user_id);
        if (!approved(u)) refuse(403, 'This account can’t sign in. Ask the Content Studio administrator.', { code: 'not_allowed' });
        const token = live.sessionAdd(u.id, SESSION_TTL, ctx.ip, req.headers['user-agent']);
        commit(u.id, (put) => { const e = logEntry(u.id, 'Signed in', 'user', { id: u.id, title: u.name }, 'Work email one-time code', body.env); put('activity', e.id, e); });
        console.log(`Signed in: ${u.name} (${u.id})`);
        return { body: { ok: true, kind: 'signin', user: publicUser(u) }, headers: { 'Set-Cookie': cookieOut(token, SESSION_TTL / 1000) } };
      }

      // a request to join: it waits, with no access, for an administrator
      const d = c.draft;
      const settings = live.value('$', 'settings') || {};
      if (settings.allowSignup === false) refuse(403, 'Asking to join is turned off. Ask the Content Studio administrator to add you.', { code: 'closed' });
      if (byEmail(d.email)) refuse(409, 'An account with this email already exists.', { code: 'fields', errors: { email: 'An account with this email already exists.' } });
      if (byMobile(d.mobile)) refuse(409, 'This mobile number is already registered.', { code: 'fields', errors: { mobile: 'Already registered.' } });
      const t = TEAMS[d.team];
      const u = {
        id: newUserId(), name: d.name, email: d.email, mobile: d.mobile, team: d.team,
        roles: [], requestedRole: t.role, pending: true, access: { uat: true, prod: false }, active: true,
        createdAt: now(), emailVerifiedAt: now(), source: 'self',
      };
      commit(u.id, (put) => {
        put('users', u.id, u);
        const e = logEntry(u.id, 'Asked to join', 'user', { id: u.id, title: u.name }, `${t.label}; work email verified; team usually gets ${ROLES[t.role]}`, body.env);
        put('activity', e.id, e);
        const n = notice({ text: `${u.name} (${t.label}) asked to join Content Studio`, link: '#/access', kind: 'info', roles: ['admin'] });
        put('notifications', n.id, n);
      });
      console.log(`Request to join: ${u.name} (${u.id}, ${t.label})`);
      const admins = users().filter((x) => approved(x) && isAdmin(x)).map((x) => x.email);
      mailLater(admins, Mail.templates.joinRequest({ name: u.name, email: u.email, team: t.label, url: url('#/access') }));
      return { ok: true, kind: 'join', sent: { name: u.name, email: u.email, team: u.team } };
    },

    signout(req, body) {
      const w = who(req);
      if (w) {
        commit(w.u.id, (put) => { const e = logEntry(w.u.id, 'Signed out', 'user', { id: w.u.id, title: w.u.name }, '', body.env); put('activity', e.id, e); });
        live.sessionEnd(w.token);
      }
      return { body: { ok: true }, headers: { 'Set-Cookie': cookieOut('', 0) } };
    },
  };

  /* ---------------- Team & Access (administrators) ---------------- */
  const readRoles = (list, me, current = []) => {
    const rs = [...new Set((Array.isArray(list) ? list : []).map(String))].filter((r) => ROLES[r]);
    if (!rs.length) refuse(400, 'Choose at least one role.');
    if (rs.includes('admin') && !current.includes('admin') && !me.owner) refuse(403, 'Only the primary administrator can make someone an administrator.');
    return rs;
  };
  const readAccess = (a) => {
    const x = { uat: !!(a && a.uat), prod: !!(a && a.prod) };
    if (!x.uat && !x.prod) refuse(400, 'Give access to UAT, Production or both.');
    return x;
  };
  const readMobile = (v, u) => {
    const m = normMobile(v);
    if (!m) return '';
    if (!validMobile(m)) refuse(400, 'Enter a valid 10-digit mobile number, or leave it empty.');
    const other = byMobile(m);
    if (other && (!u || other.id !== u.id)) refuse(409, 'This mobile number is already registered to someone else.');
    return m;
  };
  const readTeam = (t) => (t && TEAMS[t] ? t : '');
  // No one changes the primary administrator, and only the primary administrator changes another administrator.
  const canChange = (me, u) => !u.owner && u.id !== me.id && (me.owner || !isAdmin(u));
  const target = (id, me, { pending } = {}) => {
    const u = userById(id);
    if (!u) refuse(404, 'This person is no longer in Content Studio.');
    if (pending !== undefined && !!u.pending !== pending) refuse(409, pending ? 'This request was already dealt with.' : 'This person hasn’t been approved yet.');
    if (!pending && !canChange(me, u)) refuse(403, u.owner ? 'No one can change the primary administrator.' : 'Only the primary administrator can change another administrator.');
    return u;
  };

  const access = {
    approve(me, b) {
      const u = target(b.id, me, { pending: true });
      if (!u.active) refuse(409, 'This request was already dealt with.');
      const roles = readRoles(b.roles, me);
      const acc = readAccess(b.access);
      const asked = u.requestedRole;
      const next = { ...u, roles, access: acc, approvedAt: now(), approvedBy: me.id };
      delete next.pending; delete next.requestedRole;
      commit(me.id, (put) => {
        put('users', u.id, next);
        const e = logEntry(me.id, 'Approved request to join', 'user', { id: u.id, title: u.name }, `${roleNames(roles)}; ${envNames(acc)}${asked && !roles.includes(asked) ? `; team usually gets ${ROLES[asked]}` : ''}`, b.env);
        put('activity', e.id, e);
        const n = notice({ text: `Welcome to Content Studio. ${me.name} gave you ${roleNames(roles)} access.`, link: '#/dashboard', kind: 'ok', usersTo: [u.id] });
        put('notifications', n.id, n);
      });
      mailLater(u.email, Mail.templates.approved({ name: u.name, by: me.name, roles: roleNames(roles), url: url() }));
      return { ok: true, user: publicUser(next) };
    },
    decline(me, b) {
      const u = target(b.id, me, { pending: true });
      commit(me.id, (put) => {
        retire(put, u, 'Request declined', me.id);
        const e = logEntry(me.id, 'Declined request to join', 'user', { id: u.id, title: u.name }, u.email, b.env);
        put('activity', e.id, e);
      });
      live.sessionsEndFor(u.id);
      mailLater(u.email, Mail.templates.declined({ name: u.name }));
      return { ok: true };
    },
    add(me, b) {
      const name = String(b.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
      const email = String(b.email || '').trim().toLowerCase();
      if (!name) refuse(400, 'Enter their full name.');
      if (!validEmail(email)) refuse(400, 'Enter a valid work email.');
      if (byEmail(email)) refuse(409, 'Someone with this email is already in Content Studio.');
      const mobile = readMobile(b.mobile, null);
      const roles = readRoles(b.roles, me);
      const acc = readAccess(b.access);
      if (roles.includes('admin') && !me.owner) refuse(403, 'Only the primary administrator can make someone an administrator.');
      const u = { id: newUserId(), name, email, mobile, team: readTeam(b.team), roles, access: acc, active: true, createdAt: now(), source: 'admin', addedBy: me.id };
      commit(me.id, (put) => {
        put('users', u.id, u);
        const e = logEntry(me.id, 'Added person', 'user', { id: u.id, title: u.name }, `${roleNames(roles)}; ${envNames(acc)}`, b.env);
        put('activity', e.id, e);
        const n = notice({ text: `Welcome to Content Studio. You have ${roleNames(roles)} access.`, link: '#/dashboard', kind: 'ok', usersTo: [u.id] });
        put('notifications', n.id, n);
      });
      mailLater(u.email, Mail.templates.added({ name: u.name, by: me.name, roles: roleNames(roles), url: url() }));
      return { ok: true, user: publicUser(u) };
    },
    update(me, b) {
      const u = target(b.id, me, { pending: false });
      const roles = readRoles(b.roles, me, u.roles);
      const acc = readAccess(b.access);
      const mobile = readMobile(b.mobile, u);
      const team = readTeam(b.team);
      const diff = [];
      if (u.roles.join() !== roles.join()) diff.push(`roles ${roleNames(u.roles)} → ${roleNames(roles)}`);
      if (!!u.access.uat !== acc.uat) diff.push(`UAT ${acc.uat ? 'given' : 'taken away'}`);
      if (!!u.access.prod !== acc.prod) diff.push(`Production ${acc.prod ? 'given' : 'taken away'}`);
      const accessChanged = diff.length > 0;
      if ((u.mobile || '') !== mobile) diff.push(mobile ? `mobile +91 ${mobile.slice(0, 5)} ${mobile.slice(5)}` : 'mobile removed');
      if ((u.team || '') !== team) diff.push(`team ${teamLabel(team) || 'none'}`);
      if (!diff.length) return { ok: true, unchanged: true };
      const next = { ...u, roles, access: acc, mobile, team };
      commit(me.id, (put) => {
        put('users', u.id, next);
        const e = logEntry(me.id, 'Changed access', 'user', { id: u.id, title: u.name }, diff.join('; '), b.env);
        put('activity', e.id, e);
        if (accessChanged) { const n = notice({ text: `Your Content Studio access changed: ${roleNames(roles)}; ${envNames(acc)}`, link: '#/dashboard', kind: 'info', usersTo: [u.id] }); put('notifications', n.id, n); }
      });
      return { ok: true, user: publicUser(next) };
    },
    self(me, b) {
      const mobile = readMobile(b.mobile, me);
      const team = readTeam(b.team);
      const diff = [];
      if ((me.mobile || '') !== mobile) diff.push(mobile ? `mobile +91 ${mobile.slice(0, 5)} ${mobile.slice(5)}` : 'mobile removed');
      if ((me.team || '') !== team) diff.push(`team ${teamLabel(team) || 'none'}`);
      if (!diff.length) return { ok: true, unchanged: true };
      commit(me.id, (put) => {
        put('users', me.id, { ...me, mobile, team });
        const e = logEntry(me.id, 'Changed own details', 'user', { id: me.id, title: me.name }, diff.join('; '), b.env);
        put('activity', e.id, e);
      });
      return { ok: true };
    },
    active(me, b) {
      const u = target(b.id, me, { pending: false });
      const on = !!b.active;
      if (u.active === on) return { ok: true, unchanged: true };
      commit(me.id, (put) => {
        put('users', u.id, { ...u, active: on });
        const e = logEntry(me.id, on ? 'Enabled account' : 'Disabled account', 'user', { id: u.id, title: u.name }, on ? 'Can sign in again' : 'Can’t sign in; history kept', b.env);
        put('activity', e.id, e);
      });
      if (!on) live.sessionsEndFor(u.id);
      return { ok: true };
    },
    remove(me, b) {
      const u = target(b.id, me, { pending: false });
      commit(me.id, (put) => {
        retire(put, u, 'Removed by the administrator', me.id);
        const e = logEntry(me.id, 'Removed from Content Studio', 'user', { id: u.id, title: u.name }, `${u.email}; had ${roleNames(u.roles)}`, b.env);
        put('activity', e.id, e);
      });
      live.sessionsEndFor(u.id);
      return { ok: true };
    },
  };

  /* ---------------- studio data ---------------- */
  // People's mobile numbers are for administrators only.
  const shape = (row, me) => {
    if (row.coll === 'users' && row.data && !isAdmin(me)) { const d = { ...row.data }; delete d.mobile; return { ...row, data: d }; }
    return row;
  };
  function snapshot(me) {
    const state = {};
    const revs = {};
    const lists = {};
    for (const row0 of live.all()) {
      const row = shape(row0, me);
      if (row.coll === '$') { state[row.id] = row.data; revs['$\u0001' + row.id] = [row.rev, row.by]; continue; }
      (lists[row.coll] = lists[row.coll] || []).push(row);
    }
    for (const [coll, rows] of Object.entries(lists)) {
      const keep = SNAPSHOT_CAP[coll] ? rows.slice(-SNAPSHOT_CAP[coll]) : rows;
      state[coll] = keep.map((r) => r.data);
      keep.forEach((r) => { revs[coll + '\u0001' + r.id] = [r.rev, r.by]; });
    }
    return { rev: live.rev(), epoch: live.epoch, state, revs };
  }
  const wire = (row, me) => { const r = shape(row, me); return { c: r.coll, id: r.id, d: r.data, rev: r.rev, by: r.by }; };

  /* May this person write this record? (coarse: the studio's pages apply the finer rules) */
  function mayWrite(me, c, id, d, cur) {
    if (SERVER_COLLS.has(c) || (c === '$' && (SERVER_SINGLES.has(id) || LOCAL_KEYS.has(id)))) return false;
    if (isAdmin(me)) return true;
    if (c === 'activity' || c === 'notifications') return true;
    if (viewerOnly(me)) return false;
    if (c === '$' && id === 'settings') {
      // a publish turns the "make the next publish fail" test switch back off; nothing else
      if (!cur || !cur.data || !d || d.simulateFailure !== false) return false;
      return stable({ ...cur.data, simulateFailure: false }) === stable(d);
    }
    if (c === '$' && id === 'schema') return false;
    return true;
  }

  function sync(me, body) {
    const since = Number(body.since) || 0;
    const list = Array.isArray(body.changes) ? body.changes : [];
    if (list.length > 20000) refuse(413, 'Too many changes at once.');
    const applied = [];
    const conflicts = [];
    const merged = [];
    const back = (cur, c, id, reason) => conflicts.push({ c, id, d: cur ? shape(cur, me).data : null, rev: cur ? cur.rev : 0, by: cur ? cur.by : '', reason });
    const rev = commit(me.id, (put, rev) => {
      for (const ch of list) {
        const c = String(ch && ch.c || '');
        const id = String(ch && ch.id != null ? ch.id : '');
        if (!/^(\$|[A-Za-z][A-Za-z0-9_]{0,39})$/.test(c) || !id || id.length > 160 || (c === '$' && !/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(id))) continue;
        const d = ch.d === undefined ? null : ch.d;
        if (d !== null && (typeof d !== 'object' && c !== '$')) continue;
        if (d !== null && JSON.stringify(d).length > 8 * 1024 * 1024) { back(live.get(c, id), c, id, 'too_large'); continue; }
        const cur = live.get(c, id);
        if (!mayWrite(me, c, id, d, cur)) { back(cur, c, id, 'refused'); continue; }

        // the activity log: entries are added, never changed or deleted
        if (c === 'activity') {
          if (d === null || (cur && cur.data)) { applied.push({ c, id, rev: cur ? cur.rev : 0, ignored: true }); continue; }
          if (d.id !== id) continue;
          const e = { ...d, by: ['system', 'scheduler', me.id].includes(d.by) ? d.by : me.id };
          put(c, id, e);
          applied.push({ c, id, rev });
          if (e.by !== d.by) merged.push({ c, id, d: e, rev, by: me.id });
          continue;
        }
        // notifications: people only mark them read; old ones drop off each browser's list
        if (c === 'notifications') {
          if (d === null) { applied.push({ c, id, rev: cur ? cur.rev : 0, ignored: true }); continue; }
          if (cur && cur.data) {
            const readBy = [...new Set([...(cur.data.readBy || []), ...(Array.isArray(d.readBy) ? d.readBy : [])])];
            const next = { ...cur.data, readBy };
            put(c, id, next);
            applied.push({ c, id, rev });
            merged.push({ c, id, d: next, rev, by: me.id });
          } else { put(c, id, d); applied.push({ c, id, rev }); }
          continue;
        }
        // numbers for new ids only ever go up
        if (c === '$' && id === 'counters') {
          const next = { ...(cur && cur.data) || {} };
          if (d && typeof d === 'object') for (const [k, v] of Object.entries(d)) if (Number.isFinite(+v)) next[k] = Math.max(+next[k] || 0, +v);
          put(c, id, next);
          applied.push({ c, id, rev });
          merged.push({ c, id, d: next, rev, by: me.id });
          continue;
        }
        // everything else: refuse to overwrite a newer version someone else saved
        const base = Number(ch.b) || 0;
        const recreate = cur && cur.data === null && base === 0;
        if (cur && cur.rev > base && !recreate) { back(cur, c, id, 'changed'); continue; }
        if (!cur && d === null) { applied.push({ c, id, rev: 0 }); continue; }
        put(c, id, d);
        applied.push({ c, id, rev });
      }
      return rev;
    });
    const changes = live.since(since).filter((r) => r.rev !== rev).map((r) => wire(r, me));
    return { rev: live.rev(), epoch: live.epoch, applied, conflicts, changes: [...changes, ...merged] };
  }

  /* ---------------- routes ---------------- */
  const readJson = async (req, limit) => {
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) refuse(415, 'Send JSON.');
    const raw = await readRaw(req, limit);
    try { return JSON.parse(raw.toString('utf8') || '{}') || {}; } catch (e) { refuse(400, 'Not valid JSON.'); }
  };
  const readRaw = (req, limit) => new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Refusal(413, `Larger than ${Math.round(limit / 1048576)} MB.`)); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });

  const MAGIC = {
    'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
    'image/png': (b) => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'image/gif': (b) => b.slice(0, 4).toString('latin1') === 'GIF8',
    'image/webp': (b) => b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP',
    'application/pdf': (b) => b.slice(0, 5).toString('latin1') === '%PDF-',
  };

  /* Handles /api/… ; returns false when the address isn't one of these. */
  async function handle(req, res, rel, ctx, json) {
    const m = rel.match(/^\/api\/(session|state|sync|ids|auth\/(code|join|resend|verify|signout)|access\/(approve|decline|add|update|self|active|remove)|media\/([A-Za-z0-9][A-Za-z0-9-]{0,39}))$/);
    if (!m) return false;
    await route(req, res, rel, ctx, json, m);
    return true;
  }
  async function route(req, res, rel, ctx, json, m) {
    const method = req.method;
    const reply = (code, out) => {
      if (out && out.body && out.headers) return json(res, code, out.body, out.headers);
      return json(res, code, out);
    };
    try {
      if (rel === '/api/session') {
        if (method !== 'GET') refuse(405, 'GET only');
        const w = who(req);
        const o = ownerUser();
        const settings = live.value('$', 'settings') || {};
        return reply(200, { mode: 'live', user: w ? publicUser(w.u) : null, public: { allowSignup: settings.allowSignup !== false, ownerName: o ? o.name : '', domains: joinDomains, mail: mailCfg.configured, devCodes: devCodes && !mailCfg.configured } });
      }
      if (m[2]) {
        if (method !== 'POST') refuse(405, 'POST only');
        const body = await readJson(req, 64 * 1024);
        const out = await auth[m[2]](req, body, ctx);
        return reply(200, out);
      }
      if (m[3]) {
        if (method !== 'POST') refuse(405, 'POST only');
        const me = m[3] === 'self' ? need(req) : need(req, isAdmin, 'Only an administrator can manage people.');
        const body = await readJson(req, 64 * 1024);
        return reply(200, access[m[3]](me, body));
      }
      if (rel === '/api/state') {
        if (method !== 'GET') refuse(405, 'GET only');
        const me = need(req);
        return reply(200, { ...snapshot(me), user: publicUser(me) });
      }
      if (rel === '/api/sync') {
        const me = need(req);
        if (method === 'GET') {
          const since = Number(new URL(req.url, 'http://x').searchParams.get('since')) || 0;
          const rows = live.since(since);
          if (rows.length > 5000) return reply(200, { rev: live.rev(), epoch: live.epoch, reload: true, changes: [] });
          return reply(200, { rev: live.rev(), epoch: live.epoch, changes: rows.map((r) => wire(r, me)) });
        }
        if (method !== 'POST') refuse(405, 'GET or POST');
        const body = await readJson(req, 40 * 1024 * 1024);
        return reply(200, sync(me, body));
      }
      if (rel === '/api/ids') {
        if (method !== 'POST') refuse(405, 'POST only');
        const me = need(req, (u) => !viewerOnly(u), 'View-only people can’t create anything.');
        const b = await readJson(req, 4096);
        const name = String(b.name || '');
        if (!/^[a-z][A-Za-z0-9_]{0,30}$/.test(name) || name === 'user') refuse(400, 'Unknown counter.');
        const count = Math.min(20, Math.max(1, Math.floor(Number(b.count) || 1)));
        void me;
        return reply(200, { numbers: live.allocate(name, count) });
      }
      if (m[4]) {
        const id = m[4];
        if (method === 'GET' || method === 'HEAD') {
          need(req);
          const f = live.mediaGet(id);
          if (!f) refuse(404, 'Not found');
          res.writeHead(200, {
            'Content-Type': f.type, 'Content-Length': f.size, 'Cache-Control': 'private, max-age=86400',
            'Content-Disposition': `inline; filename="${id}"`, 'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
            'Cross-Origin-Resource-Policy': 'same-origin', ETag: `"${f.sha256.slice(0, 32)}"`,
          });
          if (method === 'HEAD') return res.end();
          require('node:fs').createReadStream(live.mediaPath(id)).pipe(res);
          return;
        }
        const me = need(req, (u) => !viewerOnly(u), 'View-only people can’t change media.');
        if (method === 'DELETE') { live.mediaDel(id); return reply(200, { ok: true }); }
        if (method !== 'PUT') refuse(405, 'GET, PUT or DELETE');
        const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
        const settings = live.value('$', 'settings') || {};
        if (!MEDIA_TYPES[type] || (Array.isArray(settings.uploadTypes) && !settings.uploadTypes.includes(type))) refuse(415, `${type || 'This file type'} is not allowed.`);
        const maxMB = Math.min(50, Number(MEDIA_TYPES[type] === 'image' ? settings.maxImageMB : settings.maxDocMB) || 10);
        const buf = await readRaw(req, maxMB * 1048576);
        if (!buf.length) refuse(400, 'The file is empty.');
        if (!MAGIC[type](buf)) refuse(415, `The file isn’t really ${type}.`);
        const had = live.mediaGet(id);
        if (had && had.by !== me.id) refuse(409, 'This file number was just taken by someone else. Upload the file again.');
        live.mediaPut(id, type, buf, me.id);
        return reply(200, { ok: true, id, size: buf.length });
      }
      refuse(404, 'Not found');
    } catch (e) {
      if (e instanceof Refusal) return reply(e.status, { error: e.message, ...e.extra });
      throw e;
    }
  }

  return { handle, who, publicUser, snapshot, ensureOwner, users, TEAMS, ROLES };
}

module.exports = { createStudio, ROLES, TEAMS };
