#!/usr/bin/env node
/* Web server for the Shriram Credit Content Studio. No dependencies (Node 22.13 or later).
   Usage:  node server.js [port]      then open http://localhost:5173/
   Listens on this computer only (127.0.0.1) unless HOST says otherwise.

   The shared studio (server/studio.js): everyone signs in here, and everything people do is
   kept in one SQLite database (server/live.js) in CMS_DATA_DIR (default .data/), so every
   phone and laptop sees the same studio. Requests to join wait there for an administrator.
   Settings, all optional on this computer:
     PUBLIC_URL          the address people open, e.g. https://d123.cloudfront.net (emails link to it;
                         https also turns on secure cookies and HSTS)
     OWNER_EMAIL / OWNER_NAME   the primary administrator (default yogeshwaran.n@shriramcredit.in)
     JOIN_EMAIL_DOMAINS  who may ask to join, comma-separated (default shriramcredit.in)
     SMTP_USER / SMTP_PASS / SMTP_HOST / SMTP_PORT   where sign-in codes are emailed from (server/mail.js)
     TRUST_PROXY=1       behind a reverse proxy on this machine (Caddy, see deploy/): the visitor's
                         address is read from X-Forwarded-For
     ORIGIN_SECRET       when behind CloudFront: the X-Origin-Verify value CloudFront adds; other
                         requests are refused, and the visitor's address is read from X-Forwarded-For
   Without SMTP and PUBLIC_URL on this computer, codes are shown on the sign-in screen instead
   (local testing only; never in production).

   Website hand-off (core/website.js): when an article or a product page is
   published or unpublished, the CMS page sends the site export here, and this server commits
   it into the website's GitHub repository. That commit starts the website's own
   UAT build. Nothing calls into the CMS from outside.
     POST /api/website/export    from the CMS page only (same origin)
     GET  /api/website/status    what was last handed off
   Connect a repository with WEBSITE_REPO (owner/repo) and WEBSITE_TOKEN (a token
   with Contents: read and write on that repository only). Optional:
   WEBSITE_BRANCH (default main), WEBSITE_FILE (default src/data/content-studio.json).
   Not connected: the export is only kept in .data/site-export.json.
   Only signed-in people who can change content may send an export. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Live = require('./server/live');
const Mail = require('./server/mail');
const { createStudio } = require('./server/studio');

const ROOT = __dirname;
const PORT = Number(process.argv[2] || process.env.PORT || 5173);
const HOST = process.env.HOST || '127.0.0.1';
const LOOPBACK = /^(127\.0\.0\.1|::1|localhost)$/.test(HOST);
const PUBLIC_URL = String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const HTTPS = /^https:\/\//.test(PUBLIC_URL);
const ORIGIN_SECRET = process.env.ORIGIN_SECRET || '';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.md': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  ...(HTTPS ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
};

const send = (res, code, body, headers = {}) => {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY, ...headers });
  res.end(body);
};
const json = (res, code, obj, headers = {}) => send(res, code, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });

/* ---------------- website hand-off ---------------- */
const DATA = path.resolve(process.env.CMS_DATA_DIR || path.join(ROOT, '.data'));
const EXPORT_FILE = path.join(DATA, 'site-export.json');
const MAX_BODY = 5 * 1024 * 1024;
fs.mkdirSync(DATA, { recursive: true });
const loadSaved = () => { try { return JSON.parse(fs.readFileSync(EXPORT_FILE, 'utf8')); } catch (e) { return null; } };
const saveAtomic = (file, text) => { fs.writeFileSync(file + '.tmp', text); fs.renameSync(file + '.tmp', file); };

/* ---- commit the export into the website's repository (GitHub contents API) ---- */
const GITHUB_API = (() => {
  const u = process.env.GITHUB_API_URL || 'https://api.github.com'; // another address is for tests only
  return /^https:\/\//.test(u) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(u) ? u.replace(/\/$/, '') : 'https://api.github.com';
})();
const REPO = {
  name: process.env.WEBSITE_REPO || '',
  token: process.env.WEBSITE_TOKEN || '',
  branch: process.env.WEBSITE_BRANCH || 'main',
  file: process.env.WEBSITE_FILE || 'src/data/content-studio.json',
  last: null, // { at, ok, commit?, url?, unchanged?, error? }
};
REPO.configured = /^[\w.-]+\/[\w.-]+$/.test(REPO.name) && !!REPO.token && /^[\w.-]+(\/[\w.-]+)*$/.test(REPO.file) && !REPO.file.split('/').includes('..') && /^[\w./-]+$/.test(REPO.branch);
const gh = (p, opt = {}) => fetch(`${GITHUB_API}/repos/${REPO.name}/${p}`, {
  ...opt,
  headers: { Authorization: `Bearer ${REPO.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'content-studio-cms', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) },
  redirect: 'error',
  signal: AbortSignal.timeout(20000),
});
const ghError = (status) => ({
  401: 'GitHub refused the website token',
  403: `the website token may not write to ${REPO.name}`,
  404: `GitHub cannot find ${REPO.name}, its ${REPO.branch} branch, or the token cannot see them`,
  409: 'the file changed on GitHub at the same moment: send it again',
  422: 'GitHub refused the commit (is the branch protected?)',
}[status] || `GitHub answered HTTP ${status}`);
// The website's own tools write the file in this format too, so commits show only real changes.
const fileText = (x) => JSON.stringify(x, null, 2) + '\n';
const oneLine = (t, n) => String(t || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, n);

async function commitExport(x, reason) {
  const at = `contents/${REPO.file.split('/').map(encodeURIComponent).join('/')}`;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const cur = await gh(`${at}?ref=${encodeURIComponent(REPO.branch)}`);
    let sha;
    if (cur.status === 200) {
      const j = await cur.json();
      sha = j.sha;
      let was = null;
      try { was = JSON.parse(Buffer.from(j.content || '', 'base64').toString('utf8')); } catch (e) { /* unreadable: replace it */ }
      // Only the content matters: a new export id with the same articles and product pages is not a change.
      if (was && JSON.stringify([was.blog, was.products]) === JSON.stringify([x.blog, x.products])) return { ok: true, unchanged: true };
    } else if (cur.status !== 404) return { ok: false, error: ghError(cur.status) };
    const message = `Content Studio: ${oneLine(reason, 100) || 'update'}\n\nExport ${x.exportId}, ${x.blog.articles.length} live articles, ${x.products.pages.length} product pages.`;
    const put = await gh(at, { method: 'PUT', body: JSON.stringify({ message, content: Buffer.from(fileText(x)).toString('base64'), branch: REPO.branch, ...(sha ? { sha } : {}) }) });
    if (put.status === 200 || put.status === 201) {
      const j = await put.json();
      return { ok: true, commit: j.commit && j.commit.sha, url: j.commit && j.commit.html_url };
    }
    if ((put.status === 409 || put.status === 422) && attempt === 1 && sha) continue; // changed meanwhile: read it again
    return { ok: false, error: ghError(put.status) };
  }
  return { ok: false, error: ghError(409) };
}
// One commit at a time, in the order publishes happen.
let commitChain = Promise.resolve();
const queueCommit = (x, reason) => {
  const run = commitChain.then(() => commitExport(x, reason)).catch((e) => ({ ok: false, error: e && e.name === 'TimeoutError' ? 'GitHub did not answer within 20 seconds' : 'GitHub could not be reached' }));
  commitChain = run;
  return run.then((r) => {
    REPO.last = { at: new Date().toISOString(), exportId: x.exportId, ...r };
    console.log(`Website commit for ${x.exportId}: ${r.ok ? (r.unchanged ? 'no change to the content, nothing committed' : `committed ${String(r.commit).slice(0, 7)} to ${REPO.name} ${REPO.branch}`) : r.error}`);
    return r;
  });
};

const readBody = (req) => new Promise((resolve, reject) => {
  let size = 0; const chunks = [];
  req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  req.on('error', reject);
});

/* ---------------- the shared studio ---------------- */
const live = Live.open(path.join(DATA, 'studio.sqlite'));
const mailCfg = Mail.config();
const studio = createStudio({
  live,
  publicUrl: PUBLIC_URL,
  owner: { email: (process.env.OWNER_EMAIL || 'yogeshwaran.n@shriramcredit.in').toLowerCase(), name: process.env.OWNER_NAME || 'Yogeshwaran N' },
  joinDomains: String(process.env.JOIN_EMAIL_DOMAINS ?? 'shriramcredit.in').split(',').map((d) => d.trim().toLowerCase()).filter(Boolean),
  mailCfg,
  // only for testing on this computer: no email, so the code shows on screen
  devCodes: LOOPBACK && !PUBLIC_URL && process.env.NODE_ENV !== 'production',
  secureCookie: HTTPS,
});
const allowedOrigin = (req) => (PUBLIC_URL ? new URL(PUBLIC_URL).origin : `http://${req.headers.host}`);
const PROXIED = !!ORIGIN_SECRET || process.env.TRUST_PROXY === '1';
const clientIp = (req) => (PROXIED ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '') || req.socket.remoteAddress || '';
const sameSecret = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

/* A copy of the database every day; the last 14 are kept. */
const BACKUPS = path.join(DATA, 'backups');
function backupNow() {
  try {
    fs.mkdirSync(BACKUPS, { recursive: true });
    const day = new Date().toISOString().slice(0, 10);
    const to = path.join(BACKUPS, `studio-${day}.sqlite`);
    if (fs.existsSync(to)) return;
    live.backup(to);
    fs.readdirSync(BACKUPS).filter((f) => /^studio-\d{4}-\d{2}-\d{2}\.sqlite$/.test(f)).sort().slice(0, -14).forEach((f) => fs.unlinkSync(path.join(BACKUPS, f)));
    console.log(`Backup saved: ${to}`);
  } catch (e) { console.error(`Backup failed: ${e.message}`); }
}
setTimeout(backupNow, 60 * 1000).unref();
setInterval(backupNow, 3600 * 1000).unref();

async function api(req, res, rel) {
  // the CMS page's own calls only: same origin, with the CMS's marker header
  if (req.headers['x-content-studio'] !== '1') return json(res, rel.startsWith('/api/website/') ? 403 : 404, { error: rel.startsWith('/api/website/') ? 'Not allowed' : 'Not found' });
  // changes only from the studio's own page (a cross-site form or script can't send these)
  if (!['GET', 'HEAD'].includes(req.method) && req.headers.origin !== allowedOrigin(req)) return json(res, 403, { error: 'Only the Content Studio page can do this' });
  if (await studio.handle(req, res, rel, { ip: clientIp(req) }, json)) return;
  if (rel.startsWith('/api/website/')) {
    const w = studio.who(req);
    if (!w) return json(res, 401, { error: 'Your session has ended. Sign in again.' });
    if (req.method !== 'GET' && w.u.roles.length === 1 && w.u.roles[0] === 'viewer') return json(res, 403, { error: 'View-only people can’t send content to the website' });
  }
  if (rel === '/api/website/status') {
    if (req.method !== 'GET') return json(res, 405, { error: 'GET only' }, { Allow: 'GET' });
    const saved = loadSaved();
    return json(res, 200, {
      exportId: saved ? saved.export.exportId : null, savedAt: saved ? saved.savedAt : null, errors: saved ? (saved.errors || []).length : 0,
      website: REPO.configured ? { configured: true, repo: REPO.name, branch: REPO.branch, file: REPO.file, last: REPO.last } : { configured: false },
    });
  }
  if (rel === '/api/website/export') {
    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' }, { Allow: 'POST' });
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return json(res, 415, { error: 'Send JSON' });
    let body;
    try { body = JSON.parse(await readBody(req)); } catch (e) { return json(res, e.message === 'too large' ? 413 : 400, { error: e.message === 'too large' ? 'The export is larger than 5 MB' : 'Not valid JSON' }); }
    const x = body && body.export;
    if (!x || x.format !== 'content-studio/site-export' || x.version !== 2 || typeof x.exportId !== 'string' || !x.blog || !Array.isArray(x.blog.articles) || !x.products || !Array.isArray(x.products.pages)) return json(res, 400, { error: 'Not a Content Studio site export' });
    const errors = Array.isArray(body.errors) ? body.errors.map(String).slice(0, 100) : [];
    const reason = oneLine(body.reason, 200);
    saveAtomic(EXPORT_FILE, JSON.stringify({ savedAt: new Date().toISOString(), reason, errors, notes: Array.isArray(body.notes) ? body.notes.map(String).slice(0, 20) : [], export: x }, null, 1));
    console.log(`Website export ${x.exportId} saved (${x.blog.articles.length} articles, ${x.products.pages.length} product pages${errors.length ? `, ${errors.length} problems` : ''}): ${reason.slice(0, 80)}`);
    // Content the website cannot show never reaches its repository.
    if (errors.length) return json(res, 422, { error: `the website cannot show this content yet (${errors.length === 1 ? '1 problem' : errors.length + ' problems'}; see Settings → Website hand-off)` });
    if (!REPO.configured) return json(res, 200, { ok: true, exportId: x.exportId, website: { configured: false } });
    const r = await queueCommit(x, reason);
    if (!r.ok) return json(res, 502, { error: `not committed to the website repository: ${r.error}` });
    return json(res, 200, { ok: true, exportId: x.exportId, website: { configured: true, repo: REPO.name, branch: REPO.branch, commit: r.commit || null, url: r.url || null, unchanged: !!r.unchanged } });
  }
  return json(res, 404, { error: 'Not found' });
}

/* The page tells the studio it is served by a Content Studio server, so the studio uses the
   shared data (and says so if the server can't be reached) instead of this browser's own copy. */
const INDEX = path.join(ROOT, 'index.html');
const indexHtml = () => fs.readFileSync(INDEX, 'utf8').replace('</head>', '  <meta name="content-studio" content="live">\n</head>');

const server = http.createServer((req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch (e) { return send(res, 400, 'Bad request'); }
  if (rel.includes('\0')) return send(res, 400, 'Bad request');
  if (rel === '/healthz') return send(res, 200, 'ok', { 'Cache-Control': 'no-store' });
  // behind CloudFront, only CloudFront may call in
  if (ORIGIN_SECRET && !sameSecret(req.headers['x-origin-verify'], ORIGIN_SECRET)) return send(res, 403, 'Forbidden');
  if (rel.startsWith('/api/')) return api(req, res, rel).catch((e) => { console.error(e); if (!res.headersSent) json(res, 500, { error: 'Server error' }); });
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
  // only the page and what it loads: never the server's code, the database, tests or notes
  if (rel === '/' || rel === '/index.html') {
    const html = indexHtml();
    res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Content-Length': Buffer.byteLength(html), 'Cache-Control': 'no-cache', ...SECURITY });
    return res.end(req.method === 'HEAD' ? undefined : html);
  }
  if (!rel.startsWith('/assets/') || rel.split('/').some((seg) => seg.startsWith('.'))) return send(res, 404, 'Not found');
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(path.join(ROOT, 'assets') + path.sep)) return send(res, 403, 'Forbidden');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache', ...SECURITY });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
});
server.listen(PORT, HOST, () => {
  console.log(`Shriram Credit Content Studio running at ${PUBLIC_URL || `http://localhost:${PORT}/`}${PUBLIC_URL ? ` (listening on ${HOST}:${PORT})` : ''}`);
  console.log(`Shared studio data: ${live.file}`);
  console.log(mailCfg.configured ? `Sign-in codes are emailed from ${mailCfg.from} via ${mailCfg.host}.` : LOOPBACK && !HTTPS ? 'Email is not set up: sign-in codes show on screen (this computer only).' : 'WARNING: email is not set up (SMTP_USER, SMTP_PASS), so no one can get a sign-in code.');
  console.log(REPO.configured ? `Website hand-off: each publish is committed to ${REPO.name} (${REPO.branch}, ${REPO.file}).` : 'Website hand-off: no website repository connected (set WEBSITE_REPO and WEBSITE_TOKEN); exports are kept in .data/site-export.json.');
  if (process.stdout.isTTY) console.log('Press Ctrl+C to stop.');
});
const stop = () => { server.close(); try { live.close(); } catch (e) { /* closing */ } process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
