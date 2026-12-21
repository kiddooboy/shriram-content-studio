/* Content Studio CMS: database access helpers.
   Uses the SQLite built into Node (node:sqlite, Node 22.13 or later); no packages.

     const D = require('./db/db');
     const db = D.open('.data/content-studio.sqlite');   // creates the schema if the file is new
     D.tx(db, () => {
       const ref = D.nextRef(db, 'article');                // ART-0015
       ...
       D.appendAudit(db, { actorId, action: 'Created', entityType: 'article', entityRef: ref, entityLabel: title });
     });

   Every connection must turn foreign keys on; open() does that. */
'use strict';
const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SCHEMA_FILE = path.join(__dirname, 'schema.sql');
const SCHEMA_VERSION = 1;
const GENESIS_HASH = '0'.repeat(64);

const now = () => new Date().toISOString();
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
/* Random uppercase reference, like the studio's own (LOG-M81D1RXX). */
const randomCode = (n = 8) => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.randomBytes(n), (b) => abc[b % abc.length]).join('');
};

/* Open (or create) a database with the settings every connection needs. */
function open(file, { readOnly = false, migrate: doMigrate = true } = {}) {
  const db = new DatabaseSync(file, { readOnly, enableForeignKeyConstraints: true });
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  if (!readOnly && file !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL');      // readers don't block the writer
    db.exec('PRAGMA synchronous = NORMAL');    // safe with WAL, much faster than FULL
  }
  if (!readOnly && doMigrate) migrate(db);
  return db;
}

/* Bring the schema up to date. Version 1 is schema.sql. */
function migrate(db) {
  const current = db.prepare('PRAGMA user_version').get().user_version;
  if (current > SCHEMA_VERSION) throw new Error(`This database has schema version ${current}; this code knows up to ${SCHEMA_VERSION}. Update the studio first.`);
  if (current === SCHEMA_VERSION) return false;
  const sql = fs.readFileSync(SCHEMA_FILE, 'utf8');
  tx(db, () => {
    db.exec(sql);
    db.prepare('INSERT INTO schema_migrations (version, name, checksum) VALUES (?, ?, ?)').run(1, 'schema.sql: initial schema', sha256(sql));
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  });
  return true;
}

/* Run fn in one transaction. BEGIN IMMEDIATE takes the write lock at once, so two
   writers never interleave. Nested calls join the outer transaction. */
function tx(db, fn) {
  if (db.isTransaction) return fn();
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw e;
  }
}

/* Next public reference from ref_sequences: ART-0015, PUB-2026-0214 … */
function nextRef(db, name) {
  const row = db.prepare('UPDATE ref_sequences SET last_value = last_value + 1 WHERE name = ? RETURNING prefix, width, last_value').get(name);
  if (!row) throw new Error(`There is no reference sequence called “${name}”.`);
  return formatRef(row.prefix, row.width, row.last_value);
}
const formatRef = (prefix, width, n, year = new Date().getFullYear()) => prefix.replace('{YYYY}', String(year)) + String(n).padStart(width, '0');

/* ------------------------------------------------------------------ */
/* Activity log (CMS-041): append-only, each entry chained to the last */
/* ------------------------------------------------------------------ */
const AUDIT_FIELDS = ['ref', 'occurred_at', 'actor_id', 'action', 'entity_type', 'entity_ref', 'entity_label', 'details', 'environment_code'];
const auditHash = (prevHash, e) => sha256(prevHash + '\n' + JSON.stringify(AUDIT_FIELDS.map((k) => (e[k] === undefined || e[k] === null ? '' : e[k]))));

function appendAudit(db, e) {
  return tx(db, () => {
    const last = db.prepare('SELECT entry_hash FROM audit_log ORDER BY id DESC LIMIT 1').get();
    const row = {
      ref: e.ref || 'LOG-' + randomCode(8),
      occurred_at: e.occurredAt || now(),
      actor_id: e.actorId,
      action: String(e.action || ''),
      entity_type: e.entityType || '',
      entity_ref: String(e.entityRef || ''),
      entity_label: String(e.entityLabel || ''),
      details: String(e.details || ''),
      environment_code: e.environment || 'uat',
    };
    row.prev_hash = last ? last.entry_hash : GENESIS_HASH;
    row.entry_hash = auditHash(row.prev_hash, row);
    db.prepare(`INSERT INTO audit_log (ref, occurred_at, actor_id, action, entity_type, entity_ref, entity_label, details, environment_code, ip_address, user_agent, prev_hash, entry_hash)
                VALUES (:ref, :occurred_at, :actor_id, :action, :entity_type, :entity_ref, :entity_label, :details, :environment_code, :ip, :ua, :prev_hash, :entry_hash)`)
      .run({ ...row, ip: e.ipAddress || null, ua: e.userAgent || null });
    return row;
  });
}

/* Recompute the chain. Entries removed after the retention period leave the chain
   starting at the oldest remaining entry, which is reported, not treated as an error. */
function verifyAuditChain(db) {
  const rows = db.prepare(`SELECT id, ${AUDIT_FIELDS.join(', ')}, prev_hash, entry_hash FROM audit_log ORDER BY id`).all();
  let prev = rows.length ? rows[0].prev_hash : GENESIS_HASH;
  for (const r of rows) {
    if (r.prev_hash !== prev) return { ok: false, entries: rows.length, brokenAt: r.ref, why: 'does not follow the entry before it (an entry was removed or reordered)' };
    if (auditHash(r.prev_hash, r) !== r.entry_hash) return { ok: false, entries: rows.length, brokenAt: r.ref, why: 'its contents changed after it was written' };
    prev = r.entry_hash;
  }
  return { ok: true, entries: rows.length, startsAtGenesis: !rows.length || rows[0].prev_hash === GENESIS_HASH };
}

/* Health check: SQLite's own integrity check, foreign keys and the activity log chain. */
function check(db) {
  const integrity = db.prepare('PRAGMA integrity_check').all().map((r) => r.integrity_check);
  const foreignKeys = db.prepare('PRAGMA foreign_key_check').all();
  const audit = verifyAuditChain(db);
  return { ok: integrity.join() === 'ok' && !foreignKeys.length && audit.ok, integrity, foreignKeys, audit };
}

module.exports = { open, migrate, tx, nextRef, formatRef, appendAudit, verifyAuditChain, check, now, sha256, randomCode, SCHEMA_VERSION, GENESIS_HASH };
