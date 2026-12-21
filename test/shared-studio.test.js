/* Tests for the shared studio server: node --test test/
   Starts server.js on a spare port with an empty data folder and a stand-in mail server that
   keeps every email, then goes through what people do: ask to join, get approved or declined,
   sign in, work on the same content, and try what they shouldn't be able to. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const OWNER = 'yogeshwaran.n@shriramcredit.in';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-studio-live-'));
let base, proc;
const mails = [];

/* ---- a mail server that keeps what it is sent ---- */
function fakeSmtp() {
  return new Promise((resolve) => {
    const srv = net.createServer((s) => {
      let buf = '', data = false, msg = '', to = [];
      s.write('220 fake ESMTP\r\n');
      s.on('data', (d) => {
        buf += d.toString('utf8');
        let i;
        while ((i = buf.indexOf('\r\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 2);
          if (data) {
            if (line === '.') { data = false; mails.push({ to, raw: msg }); msg = ''; s.write('250 queued\r\n'); }
            else msg += line.replace(/^\.\./, '.') + '\r\n';
            continue;
          }
          const cmd = line.slice(0, 4).toUpperCase();
          if (cmd === 'EHLO') s.write('250-fake\r\n250 AUTH PLAIN\r\n');
          else if (cmd === 'MAIL') { to = []; s.write('250 ok\r\n'); }
          else if (cmd === 'RCPT') { to.push(line.match(/<(.+)>/)[1]); s.write('250 ok\r\n'); }
          else if (cmd === 'DATA') { data = true; s.write('354 go\r\n'); }
          else if (cmd === 'QUIT') { s.write('221 bye\r\n'); s.end(); }
          else s.write('250 ok\r\n');
        }
      });
      s.on('error', () => {});
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}
const textOf = (raw) => {
  const part = raw.split(/--cs-[0-9a-f]+/)[1] || '';
  const b64 = part.split('\r\n\r\n')[1] || '';
  return Buffer.from(b64.replace(/\s+/g, ''), 'base64').toString('utf8');
};
const subjectOf = (raw) => {
  const m = raw.match(/^Subject: (.*)$/m)[1];
  const e = m.match(/^=\?UTF-8\?B\?(.+)\?=$/);
  return e ? Buffer.from(e[1], 'base64').toString('utf8') : m;
};
/* emails about decisions go out just after the answer: wait for them */
const waitFor = async (fn, ms = 4000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 50)); } };
const lastMailTo = (email) => [...mails].reverse().find((m) => m.to.includes(email));
const codeFor = (email) => { const m = lastMailTo(email); assert.ok(m, `no email to ${email}`); return textOf(m.raw).match(/\b(\d{6})\b/)[1]; };

/* ---- a browser: cookies kept, the studio's own headers ---- */
function browser() {
  const jar = {};
  const call = async (method, p, body, extra = {}) => {
    const headers = { 'X-Content-Studio': '1', Origin: base.replace(/\/$/, ''), Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...extra };
    let payload = body;
    if (body !== undefined && !Buffer.isBuffer(body)) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(base + p, { method, headers, body: payload });
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    set.forEach((c) => { const [kv] = c.split(';'); const [k, v] = kv.split('='); if (v) jar[k] = v; else delete jar[k]; });
    let json = null;
    try { json = await res.json(); } catch (e) { /* not JSON */ }
    return { status: res.status, body: json };
  };
  return {
    call,
    get: (p) => call('GET', p),
    post: (p, b) => call('POST', p, b),
    async signIn(ident, email = ident) {
      const r = await call('POST', 'api/auth/code', { ident });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      const v = await call('POST', 'api/auth/verify', { challenge: r.body.challenge, code: codeFor(email) });
      assert.equal(v.status, 200, JSON.stringify(v.body));
      return v.body.user;
    },
    async join(d) {
      const r = await call('POST', 'api/auth/join', d);
      if (r.status !== 200) return r;
      return call('POST', 'api/auth/verify', { challenge: r.body.challenge, code: codeFor(d.email) });
    },
  };
}

let smtp;
test.after(async () => {
  if (proc && proc.exitCode === null) { proc.kill(); await new Promise((r) => proc.once('exit', r)); }
  if (smtp) smtp.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});
test.before(async () => {
  smtp = await fakeSmtp();
  const port = await new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  base = `http://127.0.0.1:${port}/`;
  proc = spawn(process.execPath, [path.join(ROOT, 'server.js'), String(port)], {
    env: { ...process.env, CMS_DATA_DIR: dir, SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.address().port), SMTP_SECURE: '0', SMTP_USER: '', SMTP_PASS: '', MAIL_FROM: 'studio@example.com', PUBLIC_URL: '', WEBSITE_REPO: '', WEBSITE_TOKEN: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stderr.on('data', (d) => process.stderr.write(d));
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (/running at/.test(d)) resolve(); });
    proc.once('exit', (c) => reject(new Error('server stopped: ' + c)));
  });
});

const admin = browser();
const ashok = browser();
const ASHOK = { name: 'Ashok Bharathi Ganesaperumal', email: 'ashokbharathi@shriramcredit.in', mobile: '98765 43210', team: 'seo' };

test('only the page and its assets are served: no code, data or notes', async () => {
  for (const p of ['', 'index.html', 'assets/css/cms.css']) assert.equal((await fetch(base + p)).status, 200, p);
  for (const p of ['server.js', 'server/studio.js', 'db/schema.sql', 'README.md', '.data/studio.sqlite', 'test/shared-studio.test.js']) assert.equal((await fetch(base + p)).status, 404, p);
  assert.match(await (await fetch(base)).text(), /<meta name="content-studio" content="live">/);
});

test('the primary administrator signs in with a code sent to their work email', async () => {
  const s = await admin.get('api/session');
  assert.equal(s.body.user, null);
  assert.equal(s.body.public.ownerName, 'Yogeshwaran N');
  assert.equal(s.body.public.devCodes, false, 'with email set up, codes are never shown on screen');
  const r = await admin.post('api/auth/code', { ident: OWNER });
  assert.equal(r.body.devCode, undefined);
  assert.match(subjectOf(lastMailTo(OWNER).raw), /^\d{6} is your Content Studio code$/);
  const wrong = await admin.post('api/auth/verify', { challenge: r.body.challenge, code: '000000' === codeFor(OWNER) ? '111111' : '000000' });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.left, 4);
  const v = await admin.post('api/auth/verify', { challenge: r.body.challenge, code: codeFor(OWNER) });
  assert.equal(v.status, 200);
  assert.equal(v.body.user.owner, true);
  assert.deepEqual(v.body.user.roles, ['admin']);
  const again = await admin.post('api/auth/verify', { challenge: r.body.challenge, code: codeFor(OWNER) });
  assert.equal(again.status, 400, 'a code works once');
  const st = await admin.get('api/state');
  assert.equal(st.status, 200);
  assert.ok(st.body.state.activity.some((e) => e.action === 'Signed in' && e.by === v.body.user.id));
});

test('a request to join reaches every administrator, and gives no access until approved', async () => {
  const before = mails.length;
  const v = await ashok.join(ASHOK);
  assert.equal(v.status, 200, JSON.stringify(v.body));
  assert.equal(v.body.kind, 'join');
  // the administrator's studio has the request, a notification and an email
  const st = (await admin.get('api/state')).body.state;
  const u = st.users.find((x) => x.email === ASHOK.email);
  assert.ok(u && u.pending && u.roles.length === 0 && u.requestedRole === 'seo');
  assert.ok(st.notifications.some((n) => n.link === '#/access' && n.roles.includes('admin') && n.text.includes(ASHOK.name)));
  const toAdmin = await waitFor(() => mails.slice(before).find((m) => m.to.includes(OWNER) && /asked to join/.test(subjectOf(m.raw))));
  assert.ok(toAdmin, 'the administrator gets an email');
  assert.equal(subjectOf(toAdmin.raw), `${ASHOK.name} asked to join Content Studio`);
  // waiting: no session, no data, no code
  assert.equal((await ashok.get('api/state')).status, 401);
  const c = await ashok.post('api/auth/code', { ident: ASHOK.email });
  assert.equal(c.status, 403);
  assert.equal(c.body.code, 'pending');
  // asking twice is refused
  const twice = await browser().post('api/auth/join', ASHOK);
  assert.equal(twice.status, 400);
  assert.match(twice.body.errors.email, /already asked/);
});

test('only work emails may ask to join', async () => {
  const r = await browser().post('api/auth/join', { name: 'Someone Else', email: 'someone@gmail.com', mobile: '9123456780', team: 'content' });
  assert.equal(r.status, 400);
  assert.match(r.body.errors.email, /@shriramcredit\.in/);
});

test('people who are not administrators cannot approve anyone', async () => {
  const st = (await admin.get('api/state')).body.state;
  const id = st.users.find((x) => x.email === ASHOK.email).id;
  const stranger = browser();
  assert.equal((await stranger.post('api/access/approve', { id, roles: ['admin'], access: { uat: true, prod: true } })).status, 401);
});

test('the administrator approves: the person is emailed and can sign in with the roles given', async () => {
  const st = (await admin.get('api/state')).body.state;
  const id = st.users.find((x) => x.email === ASHOK.email).id;
  const r = await admin.post('api/access/approve', { id, roles: ['seo', 'writer'], access: { uat: true, prod: false } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(await waitFor(() => subjectOf(lastMailTo(ASHOK.email).raw) === 'You can now sign in to Content Studio'), 'they get an email');
  // by mobile number too: the code still goes to the work email
  const me = await ashok.signIn('98765 43210', ASHOK.email);
  assert.deepEqual(me.roles, ['seo', 'writer']);
  const again = await admin.post('api/access/approve', { id, roles: ['admin'], access: { uat: true, prod: true } });
  assert.equal(again.status, 409, 'a request is dealt with once');
});

test('a non-administrator cannot manage people, change settings or rewrite the log', async () => {
  assert.equal((await ashok.post('api/access/add', { name: 'X Y', email: 'x@shriramcredit.in', roles: ['admin'], access: { uat: true } })).status, 403);
  const snap = (await ashok.get('api/state')).body;
  assert.ok(snap.state.users.every((u) => u.mobile === undefined), 'mobile numbers are for administrators only');
  const s = snap.state.settings || { allowSignup: true };
  const log = snap.state.activity[0];
  const r = await ashok.post('api/sync', {
    since: snap.rev,
    changes: [
      { c: '$', id: 'settings', d: { ...s, allowSignup: false }, b: (snap.revs['$\u0001settings'] || [0])[0] },
      { c: 'users', id: 'USR-99', d: { id: 'USR-99', name: 'Me', email: 'me@x.in', roles: ['admin'], access: { uat: true, prod: true }, active: true }, b: 0 },
      { c: 'activity', id: log.id, d: { ...log, details: 'changed' }, b: 0 },
      { c: 'activity', id: log.id, d: null, b: 0 },
    ],
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.conflicts.map((x) => `${x.c}:${x.reason}`).sort(), ['$:refused', 'users:refused']);
  const after = (await admin.get('api/state')).body.state;
  assert.ok(!after.users.some((u) => u.id === 'USR-99'));
  assert.equal(after.activity.find((e) => e.id === log.id).details, log.details, 'log entries never change');
});

test('two people saving the same article: the second gets the first one’s version back', async () => {
  const [n] = (await ashok.post('api/ids', { name: 'article', count: 1 })).body.numbers;
  const [m] = (await admin.post('api/ids', { name: 'article', count: 1 })).body.numbers;
  assert.notEqual(n, m, 'new numbers are never given out twice');
  const id = 'ART-' + String(n).padStart(4, '0');
  const made = await ashok.post('api/sync', { since: 0, changes: [{ c: 'content', id, d: { id, title: 'First' }, b: 0 }] });
  const rev = made.body.applied[0].rev;
  const a = await admin.post('api/sync', { since: rev, changes: [{ c: 'content', id, d: { id, title: 'Admin edit' }, b: rev }] });
  assert.equal(a.body.applied[0].c, 'content');
  const b = await ashok.post('api/sync', { since: rev, changes: [{ c: 'content', id, d: { id, title: 'Ashok edit' }, b: rev }] });
  assert.equal(b.body.conflicts.length, 1);
  assert.equal(b.body.conflicts[0].d.title, 'Admin edit');
  const pulled = await ashok.get('api/sync?since=' + rev);
  assert.ok(pulled.body.changes.some((x) => x.id === id && x.d.title === 'Admin edit'));
});

test('uploaded files: checked, and only for people signed in', async () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4a80000000049454e44ae426082', 'hex');
  assert.equal((await ashok.call('PUT', 'api/media/MED-900', png, { 'Content-Type': 'image/png' })).status, 200);
  assert.equal((await ashok.call('PUT', 'api/media/MED-901', Buffer.from('<script>alert(1)</script>'), { 'Content-Type': 'image/png' })).status, 415);
  assert.equal((await admin.call('PUT', 'api/media/MED-900', png, { 'Content-Type': 'image/png' })).status, 409, 'someone else’s file is never replaced');
  const got = await fetch(base + 'api/media/MED-900', { headers: { 'X-Content-Studio': '1' } });
  assert.equal(got.status, 401);
});

test('changes come only from the studio page itself', async () => {
  const res = await fetch(base + 'api/auth/code', { method: 'POST', headers: { 'X-Content-Studio': '1', 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{"ident":"x"}' });
  assert.equal(res.status, 403);
});

test('a declined request: emailed, kept on record, and they can ask again later', async () => {
  const pat = browser();
  const d = { name: 'Pat Kumar', email: 'pat.kumar@shriramcredit.in', mobile: '9000000001', team: 'content' };
  assert.equal((await pat.join(d)).status, 200);
  const id = (await admin.get('api/state')).body.state.users.find((u) => u.email === d.email).id;
  assert.equal((await admin.post('api/access/decline', { id })).status, 200);
  assert.ok(await waitFor(() => subjectOf(lastMailTo(d.email).raw) === 'Your request to join Content Studio'), 'they get an email');
  const st = (await admin.get('api/state')).body.state;
  assert.ok(!st.users.some((u) => u.id === id));
  assert.ok(st.formerUsers.some((u) => u.id === id && u.reason === 'Request declined'));
  assert.equal((await pat.post('api/auth/code', { ident: d.email })).body.code, 'not_found');
});

test('disabling someone ends their session straight away', async () => {
  const id = (await admin.get('api/state')).body.state.users.find((u) => u.email === ASHOK.email).id;
  assert.equal((await admin.post('api/access/active', { id, active: false })).status, 200);
  assert.equal((await ashok.get('api/state')).status, 401);
  assert.equal((await ashok.post('api/auth/code', { ident: ASHOK.email })).body.code, 'disabled');
  assert.equal((await admin.post('api/access/active', { id, active: true })).status, 200);
});

test('no one can change the primary administrator', async () => {
  const st = (await admin.get('api/state')).body.state;
  const owner = st.users.find((u) => u.owner);
  assert.equal((await admin.post('api/access/remove', { id: owner.id })).status, 403);
  assert.equal((await admin.post('api/access/active', { id: owner.id, active: false })).status, 403);
});

test('five wrong codes lock that code', async () => {
  const b = browser();
  const r = await b.post('api/auth/code', { ident: OWNER });
  const right = codeFor(OWNER);
  const wrong = right === '123456' ? '654321' : '123456';
  for (let i = 0; i < 5; i++) await b.post('api/auth/verify', { challenge: r.body.challenge, code: wrong });
  const last = await b.post('api/auth/verify', { challenge: r.body.challenge, code: right });
  assert.equal(last.status, 429);
});

test('signing out ends the session', async () => {
  assert.equal((await admin.post('api/auth/signout', {})).status, 200);
  assert.equal((await admin.get('api/state')).status, 401);
});
