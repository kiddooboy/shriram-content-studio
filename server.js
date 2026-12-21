#!/usr/bin/env node
/* Local web server for the Shriram Credit CMS prototype. No dependencies.
   Usage:  node server.js [port]      then open http://localhost:5173/
   Listens on this computer only (127.0.0.1).

   Website hand-off (core/website.js): when an article is published or
   unpublished, the CMS page sends the site export here, and this server commits
   it into the website's GitHub repository. That commit starts the website's own
   UAT build. Nothing calls into the CMS from outside.
     POST /api/website/export    from the CMS page only (same origin)
     GET  /api/website/status    what was last handed off
   Connect a repository with WEBSITE_REPO (owner/repo) and WEBSITE_TOKEN (a token
   with Contents: read and write on that repository only). Optional:
   WEBSITE_BRANCH (default main), WEBSITE_FILE (default src/data/content-studio.json).
   Not connected: the export is only kept in .data/site-export.json.
   Prototype only: the real CMS checks the signed-in user on the server. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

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
      // Only the content matters: a new export id with the same articles is not a change.
      if (was && JSON.stringify(was.blog) === JSON.stringify(x.blog)) return { ok: true, unchanged: true };
    } else if (cur.status !== 404) return { ok: false, error: ghError(cur.status) };
    const message = `Content Studio: ${oneLine(reason, 100) || 'update'}\n\nExport ${x.exportId}, ${x.blog.articles.length} live articles.`;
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

async function api(req, res, rel) {
  // the CMS page's own calls only: same origin, with the CMS's marker header
  if (req.headers['x-content-studio'] !== '1') return json(res, rel.startsWith('/api/website/') ? 403 : 404, { error: rel.startsWith('/api/website/') ? 'Not allowed' : 'Not found' });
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
    if (req.headers.origin !== `http://${req.headers.host}`) return json(res, 403, { error: 'Only the CMS page can send an export' });
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return json(res, 415, { error: 'Send JSON' });
    let body;
    try { body = JSON.parse(await readBody(req)); } catch (e) { return json(res, e.message === 'too large' ? 413 : 400, { error: e.message === 'too large' ? 'The export is larger than 5 MB' : 'Not valid JSON' }); }
    const x = body && body.export;
    if (!x || x.format !== 'content-studio/site-export' || x.version !== 1 || typeof x.exportId !== 'string' || !x.blog || !Array.isArray(x.blog.articles)) return json(res, 400, { error: 'Not a Content Studio site export' });
    const errors = Array.isArray(body.errors) ? body.errors.map(String).slice(0, 100) : [];
    const reason = oneLine(body.reason, 200);
    saveAtomic(EXPORT_FILE, JSON.stringify({ savedAt: new Date().toISOString(), reason, errors, notes: Array.isArray(body.notes) ? body.notes.map(String).slice(0, 20) : [], export: x }, null, 1));
    console.log(`Website export ${x.exportId} saved (${x.blog.articles.length} articles${errors.length ? `, ${errors.length} problems` : ''}): ${reason.slice(0, 80)}`);
    // Content the website cannot show never reaches its repository.
    if (errors.length) return json(res, 422, { error: `the website cannot show this content yet (${errors.length === 1 ? '1 problem' : errors.length + ' problems'}; see Settings → Website hand-off)` });
    if (!REPO.configured) return json(res, 200, { ok: true, exportId: x.exportId, website: { configured: false } });
    const r = await queueCommit(x, reason);
    if (!r.ok) return json(res, 502, { error: `not committed to the website repository: ${r.error}` });
    return json(res, 200, { ok: true, exportId: x.exportId, website: { configured: true, repo: REPO.name, branch: REPO.branch, commit: r.commit || null, url: r.url || null, unchanged: !!r.unchanged } });
  }
  return json(res, 404, { error: 'Not found' });
}

http.createServer((req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch (e) { return send(res, 400, 'Bad request'); }
  if (rel.includes('\0')) return send(res, 400, 'Bad request');
  if (rel.startsWith('/api/')) return api(req, res, rel).catch((e) => { console.error(e); json(res, 500, { error: 'Server error' }); });
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
  // nothing under a dot-folder or dot-file is ever served (.data holds the last export)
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
  console.log(REPO.configured ? `Website hand-off: each publish is committed to ${REPO.name} (${REPO.branch}, ${REPO.file}).` : 'Website hand-off: no website repository connected (set WEBSITE_REPO and WEBSITE_TOKEN); exports are kept in .data/site-export.json.');
  console.log('Press Ctrl+C to stop.');
});
