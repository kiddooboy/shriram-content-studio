#!/usr/bin/env node
/* Local web server for the Shriram Credit CMS prototype. No dependencies.
   Usage:  node server.js [port]      then open http://localhost:5173/
   Listens on this computer only (127.0.0.1).

   Website hand-off (core/website.js): when an article is published, the CMS
   page sends the site export here, and the website's build fetches it:
     POST /api/website/export    from the CMS page only (same origin)
     GET  /api/website/status    what was last handed off
     GET  /api/v1/site-export    for the website build: Authorization: Bearer <read token>
   The read token is CMS_READ_TOKEN, or one made on first start and kept in
   .data/read-token (never served). Set GITHUB_DISPATCH_REPO (owner/repo) and
   GITHUB_DISPATCH_TOKEN to ask the website to rebuild after each publish.
   Prototype only: the real CMS checks the signed-in user on the server. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PORT = Number(process.argv[2] || process.env.PORT || 5173);
const HOST = '127.0.0.1';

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
const readToken = (() => {
  if (process.env.CMS_READ_TOKEN) return process.env.CMS_READ_TOKEN;
  const f = path.join(DATA, 'read-token');
  try { const t = fs.readFileSync(f, 'utf8').trim(); if (t.length >= 32) return t; } catch (e) { /* make one */ }
  const t = crypto.randomBytes(32).toString('base64url');
  fs.writeFileSync(f, t + '\n', { mode: 0o600 });
  return t;
})();
const sameToken = (given) => {
  const a = crypto.createHash('sha256').update(String(given)).digest();
  const b = crypto.createHash('sha256').update(readToken).digest();
  return crypto.timingSafeEqual(a, b);
};
const loadSaved = () => { try { return JSON.parse(fs.readFileSync(EXPORT_FILE, 'utf8')); } catch (e) { return null; } };
const saveAtomic = (file, text) => { fs.writeFileSync(file + '.tmp', text); fs.renameSync(file + '.tmp', file); };

const DISPATCH = { repo: process.env.GITHUB_DISPATCH_REPO || '', token: process.env.GITHUB_DISPATCH_TOKEN || '', wait: Number(process.env.DISPATCH_DEBOUNCE_MS || 60000), timer: null, lastAt: null, lastResult: null };
DISPATCH.configured = /^[\w.-]+\/[\w.-]+$/.test(DISPATCH.repo) && !!DISPATCH.token;
const dispatchNow = async (exportId) => {
  DISPATCH.timer = null;
  try {
    const r = await fetch(`https://api.github.com/repos/${DISPATCH.repo}/dispatches`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${DISPATCH.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'content-studio-cms', 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_type: 'content-studio-publish', client_payload: { exportId } }),
      signal: AbortSignal.timeout(15000),
    });
    DISPATCH.lastResult = r.status === 204 ? 'rebuild started' : `GitHub answered HTTP ${r.status}`;
  } catch (e) { DISPATCH.lastResult = 'GitHub could not be reached'; }
  DISPATCH.lastAt = new Date().toISOString();
  console.log(`Website rebuild for ${exportId}: ${DISPATCH.lastResult}`);
};
// Many publishes in a minute make one rebuild, for the latest export.
const queueDispatch = (exportId) => {
  if (!DISPATCH.configured) return false;
  clearTimeout(DISPATCH.timer);
  DISPATCH.timer = setTimeout(() => dispatchNow(exportId), DISPATCH.wait);
  return true;
};

const readBody = (req) => new Promise((resolve, reject) => {
  let size = 0; const chunks = [];
  req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  req.on('error', reject);
});

async function api(req, res, rel) {
  if (rel === '/api/v1/site-export') {
    if (req.method !== 'GET') return json(res, 405, { error: 'GET only' }, { Allow: 'GET' });
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    if (!m || !sameToken(m[1])) return json(res, 401, { error: 'A valid read token is required' }, { 'WWW-Authenticate': 'Bearer' });
    const saved = loadSaved();
    if (!saved) return json(res, 404, { error: 'Nothing has been published to the website yet' });
    if ((saved.errors || []).length) return json(res, 409, { error: 'Published content is not usable by the website', errors: saved.errors });
    const body = JSON.stringify(saved.export);
    const etag = '"' + crypto.createHash('sha256').update(body).digest('base64url').slice(0, 27) + '"';
    if (req.headers['if-none-match'] === etag) return send(res, 304, '', { ETag: etag });
    return json(res, 200, saved.export, { ETag: etag });
  }
  // the CMS page's own calls: same origin, with the CMS's marker header
  if (req.headers['x-content-studio'] !== '1') return json(res, 403, { error: 'Not allowed' });
  if (rel === '/api/website/status') {
    if (req.method !== 'GET') return json(res, 405, { error: 'GET only' }, { Allow: 'GET' });
    const saved = loadSaved();
    return json(res, 200, {
      exportId: saved ? saved.export.exportId : null, savedAt: saved ? saved.savedAt : null, errors: saved ? (saved.errors || []).length : 0,
      dispatch: { configured: DISPATCH.configured, repo: DISPATCH.configured ? DISPATCH.repo : null, lastAt: DISPATCH.lastAt, lastResult: DISPATCH.lastResult },
    });
  }
  if (rel === '/api/website/export') {
    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' }, { Allow: 'POST' });
    if (req.headers.origin !== `http://${req.headers.host}`) return json(res, 403, { error: 'Only the CMS page can send an export' });
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return json(res, 415, { error: 'Send JSON' });
    let body;
    try { body = JSON.parse(await readBody(req)); } catch (e) { return json(res, e.message === 'too large' ? 413 : 400, { error: e.message === 'too large' ? 'The export is larger than 5 MB' : 'Not valid JSON' }); }
    const x = body && body.export;
    if (!x || x.format !== 'content-studio/site-export' || x.version !== 1 || typeof x.exportId !== 'string' || !x.blog || !Array.isArray(x.blog.articles)) return json(res, 400, { error: 'Not a Content Studio site export' });
    const errors = Array.isArray(body.errors) ? body.errors.map(String).slice(0, 100) : [];
    const savedAt = new Date().toISOString();
    saveAtomic(EXPORT_FILE, JSON.stringify({ savedAt, reason: String(body.reason || '').slice(0, 200), errors, notes: Array.isArray(body.notes) ? body.notes.map(String).slice(0, 20) : [], export: x }, null, 1));
    const queued = errors.length ? false : queueDispatch(x.exportId);
    console.log(`Website export ${x.exportId} saved (${x.blog.articles.length} articles${errors.length ? `, ${errors.length} problems` : ''}): ${String(body.reason || '').slice(0, 80)}`);
    return json(res, 200, { ok: true, exportId: x.exportId, dispatch: { configured: DISPATCH.configured, queued } });
  }
  return json(res, 404, { error: 'Not found' });
}

http.createServer((req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch (e) { return send(res, 400, 'Bad request'); }
  if (rel.includes('\0')) return send(res, 400, 'Bad request');
  if (rel.startsWith('/api/')) return api(req, res, rel).catch((e) => { console.error(e); json(res, 500, { error: 'Server error' }); });
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
  // nothing under a dot-folder or dot-file is ever served (.data holds the export and the read token)
  if (rel.split('/').some((seg) => seg.startsWith('.'))) return send(res, 404, 'Not found');
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT + path.sep)) return send(res, 403, 'Forbidden');
  if (path.basename(file).startsWith('.') || file === __filename) return send(res, 404, 'Not found');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache', ...SECURITY });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}).listen(PORT, HOST, () => {
  console.log(`Shriram Credit CMS prototype running at http://localhost:${PORT}/`);
  console.log(`Website hand-off: the build reads http://localhost:${PORT}/api/v1/site-export with the token in ${process.env.CMS_READ_TOKEN ? 'CMS_READ_TOKEN' : path.relative(process.cwd(), path.join(DATA, 'read-token')) || 'read-token'}${DISPATCH.configured ? `; rebuilds ${DISPATCH.repo} after each publish` : ''}.`);
  console.log('Press Ctrl+C to stop.');
});
