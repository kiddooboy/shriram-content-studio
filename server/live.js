/* Content Studio: the shared studio's data, in one SQLite file (node:sqlite, no packages).

   Everything the studio keeps (articles, pages, media records, authors, settings, the activity
   log, people) is stored as records: a collection name, an id and the record as JSON. A
   setting-like value that is not a list ("settings", "counters") is a record in the "$"
   collection, named after its key.

   Every change gets a revision number. A browser keeps the last revision it has seen and asks
   for what changed since, so everyone sees the same studio within seconds. A deleted record
   stays as a tombstone (data NULL) so the deletion reaches everyone too.

   Sign-in codes, sessions and uploaded files live in their own tables. */
'use strict';
const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS records (
  coll TEXT NOT NULL,
  id   TEXT NOT NULL,
  data TEXT,                         -- NULL: deleted
  rev  INTEGER NOT NULL,             -- the change that last touched it
  ord  INTEGER NOT NULL,             -- when it was first added, for list order
  by   TEXT NOT NULL DEFAULT '',     -- who last changed it (user id or "system")
  at   TEXT NOT NULL,
  PRIMARY KEY (coll, id)
) STRICT;
CREATE INDEX IF NOT EXISTS records_rev ON records (rev);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  seen_at    INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  ip         TEXT NOT NULL DEFAULT '',
  agent      TEXT NOT NULL DEFAULT ''
) STRICT;
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
CREATE TABLE IF NOT EXISTS challenges (
  id         TEXT PRIMARY KEY,
  purpose    TEXT NOT NULL,            -- signin | join
  email      TEXT NOT NULL,
  user_id    TEXT,
  draft      TEXT,                     -- join: the details they gave
  code_hash  TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  tries      INTEGER NOT NULL DEFAULT 0,
  sends      INTEGER NOT NULL DEFAULT 1,
  sent_at    INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  ip         TEXT NOT NULL DEFAULT '',
  used       INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX IF NOT EXISTS challenges_email ON challenges (email, created_at);
CREATE TABLE IF NOT EXISTS media_files (
  id     TEXT PRIMARY KEY,
  type   TEXT NOT NULL,
  size   INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  by     TEXT NOT NULL,
  at     TEXT NOT NULL
) STRICT;
`;

const now = () => new Date().toISOString();

function open(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA synchronous = NORMAL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(SCHEMA);

  const q = {
    metaGet: db.prepare('SELECT v FROM meta WHERE k = ?'),
    metaSet: db.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v'),
    get: db.prepare('SELECT coll, id, data, rev, ord, by, at FROM records WHERE coll = ? AND id = ?'),
    list: db.prepare('SELECT id, data, rev, by, at FROM records WHERE coll = ? AND data IS NOT NULL ORDER BY ord'),
    all: db.prepare('SELECT coll, id, data, rev, by, at FROM records WHERE data IS NOT NULL ORDER BY coll, ord'),
    since: db.prepare('SELECT coll, id, data, rev, by, at FROM records WHERE rev > ? ORDER BY rev, ord'),
    insert: db.prepare('INSERT INTO records (coll, id, data, rev, ord, by, at) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    update: db.prepare('UPDATE records SET data = ?, rev = ?, by = ?, at = ? WHERE coll = ? AND id = ?'),
  };
  const meta = (k, fallback = null) => { const r = q.metaGet.get(k); return r ? r.v : fallback; };
  const setMeta = (k, v) => q.metaSet.run(k, String(v));

  if (!meta('epoch')) {
    setMeta('epoch', crypto.randomBytes(9).toString('base64url'));
    setMeta('rev', 0);
    setMeta('ord', 0);
    setMeta('created', now());
  }

  const L = { db, file };
  L.epoch = meta('epoch');
  L.rev = () => Number(meta('rev', 0));
  L.meta = meta;
  L.setMeta = setMeta;

  /* Runs fn in one transaction: all of it is saved, or none of it. */
  let depth = 0;
  L.tx = (fn) => {
    if (depth) return fn();
    depth++;
    db.exec('BEGIN IMMEDIATE');
    try { const out = fn(); db.exec('COMMIT'); return out; }
    catch (e) { try { db.exec('ROLLBACK'); } catch (x) { /* already rolled back */ } throw e; }
    finally { depth--; }
  };

  const parse = (row) => (row ? { coll: row.coll, id: row.id, data: row.data == null ? null : JSON.parse(row.data), rev: row.rev, by: row.by, at: row.at } : null);
  L.get = (coll, id) => parse(q.get.get(coll, String(id)));
  L.value = (coll, id) => { const r = L.get(coll, id); return r ? r.data : null; };
  L.list = (coll) => q.list.all(coll).map((r) => JSON.parse(r.data));

  /* Starts a change: every write in it shares one new revision number. */
  L.change = () => {
    const rev = L.rev() + 1;
    setMeta('rev', rev);
    return rev;
  };
  /* Saves (or, with data null, deletes) one record as part of change `rev`. */
  L.put = (rev, coll, id, data, by = 'system') => {
    id = String(id);
    const at = now();
    const json = data == null ? null : JSON.stringify(data);
    const cur = q.get.get(coll, id);
    if (cur) {
      if (cur.data === json) return false;          // nothing changed
      q.update.run(json, rev, by, at, coll, id);
    } else {
      if (json === null) return false;              // deleting what was never there
      const ord = Number(meta('ord', 0)) + 1;
      setMeta('ord', ord);
      q.insert.run(coll, id, json, rev, ord, by, at);
    }
    return true;
  };
  /* One write in its own change. Returns the new revision. */
  L.write = (coll, id, data, by) => L.tx(() => { const rev = L.change(); L.put(rev, coll, id, data, by); return rev; });

  L.since = (rev) => q.since.all(Number(rev) || 0).map(parse);
  L.all = () => q.all.all().map(parse);

  /* Numbers for new ids (ART-0016, MED-004 ...), never given out twice. */
  L.allocate = (name, count = 1) => L.tx(() => {
    const counters = L.value('$', 'counters') || {};
    const start = (Number(counters[name]) || 0) + 1;
    counters[name] = start + count - 1;
    const rev = L.change();
    L.put(rev, '$', 'counters', counters, 'system');
    return Array.from({ length: count }, (_, i) => start + i);
  });

  /* ---- sessions ---- */
  const sq = {
    add: db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, seen_at, expires_at, ip, agent) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    get: db.prepare('SELECT * FROM sessions WHERE token_hash = ?'),
    seen: db.prepare('UPDATE sessions SET seen_at = ? WHERE token_hash = ?'),
    del: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    delUser: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
    purge: db.prepare('DELETE FROM sessions WHERE expires_at < ?'),
  };
  const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
  L.hash = hash;
  L.sessionAdd = (userId, ttlMs, ip, agent) => {
    const token = crypto.randomBytes(32).toString('base64url');
    const t = Date.now();
    sq.add.run(hash(token), userId, t, t, t + ttlMs, String(ip || '').slice(0, 64), String(agent || '').slice(0, 200));
    return token;
  };
  L.sessionGet = (token) => {
    if (!token) return null;
    const s = sq.get.get(hash(token));
    if (!s) return null;
    if (s.expires_at < Date.now()) { sq.del.run(s.token_hash); return null; }
    if (Date.now() - s.seen_at > 60000) sq.seen.run(Date.now(), s.token_hash);
    return s;
  };
  L.sessionEnd = (token) => { if (token) sq.del.run(hash(token)); };
  L.sessionsEndFor = (userId) => sq.delUser.run(userId);

  /* ---- sign-in codes ---- */
  const cq = {
    add: db.prepare('INSERT INTO challenges (id, purpose, email, user_id, draft, code_hash, expires_at, sent_at, created_at, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'),
    get: db.prepare('SELECT * FROM challenges WHERE id = ?'),
    tried: db.prepare('UPDATE challenges SET tries = tries + 1 WHERE id = ?'),
    resent: db.prepare('UPDATE challenges SET code_hash = ?, expires_at = ?, sent_at = ?, sends = sends + 1, tries = 0 WHERE id = ?'),
    used: db.prepare('UPDATE challenges SET used = 1 WHERE id = ?'),
    recent: db.prepare('SELECT COUNT(*) AS n FROM challenges WHERE email = ? AND created_at > ?'),
    purge: db.prepare('DELETE FROM challenges WHERE expires_at < ?'),
  };
  L.codeHash = (id, code) => hash(`${id}:${code}`);
  L.challengeAdd = (c) => cq.add.run(c.id, c.purpose, c.email, c.userId || null, c.draft ? JSON.stringify(c.draft) : null, c.codeHash, c.expiresAt, Date.now(), Date.now(), String(c.ip || '').slice(0, 64));
  L.challengeGet = (id) => { const c = cq.get.get(String(id || '')); if (c && c.draft) c.draft = JSON.parse(c.draft); return c || null; };
  L.challengeTried = (id) => cq.tried.run(id);
  L.challengeResent = (id, codeHash, expiresAt) => cq.resent.run(codeHash, expiresAt, Date.now(), id);
  L.challengeUsed = (id) => cq.used.run(id);
  L.challengesFor = (email, sinceMs) => cq.recent.get(email, sinceMs).n;

  L.purge = () => {
    const t = Date.now();
    sq.purge.run(t);
    cq.purge.run(t - 24 * 3600 * 1000); // keep a day of codes for the rate limits
  };

  /* ---- uploaded files: the bytes are files on disk, named by the media id ---- */
  const mq = {
    get: db.prepare('SELECT * FROM media_files WHERE id = ?'),
    put: db.prepare('INSERT INTO media_files (id, type, size, sha256, by, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET type = excluded.type, size = excluded.size, sha256 = excluded.sha256, by = excluded.by, at = excluded.at'),
    del: db.prepare('DELETE FROM media_files WHERE id = ?'),
  };
  const mediaDir = path.join(path.dirname(file), 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  L.mediaPath = (id) => path.join(mediaDir, id);
  L.mediaGet = (id) => mq.get.get(id) || null;
  L.mediaPut = (id, type, buf, by) => {
    const tmp = L.mediaPath(id) + '.tmp';
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, L.mediaPath(id));
    mq.put.run(id, type, buf.length, crypto.createHash('sha256').update(buf).digest('hex'), by, now());
  };
  L.mediaDel = (id) => { mq.del.run(id); try { fs.unlinkSync(L.mediaPath(id)); } catch (e) { /* already gone */ } };

  /* A consistent copy of the whole database, safe to take while people work. */
  L.backup = (to) => { db.exec(`VACUUM INTO '${String(to).replace(/'/g, "''")}'`); };
  L.close = () => db.close();
  return L;
}

module.exports = { open };
