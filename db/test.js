/* Tests for the Content Studio database: node --test db/
   Builds a fresh database from the studio's starting data in a temporary folder, then checks
   what it holds and tries to break each rule the database enforces. Every change a test makes
   is rolled back. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const D = require('./db');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-studio-db-'));
const file = path.join(dir, 'test.sqlite');
execFileSync(process.execPath, [path.join(__dirname, 'build.js'), '--out', file], { stdio: 'pipe' });
const db = D.open(file);
test.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const one = (sql, ...p) => db.prepare(sql).get(...p);
const all = (sql, ...p) => db.prepare(sql).all(...p);
const run = (sql, ...p) => db.prepare(sql).run(...p);
/* run fn, then undo whatever it changed */
const rollback = (fn) => { db.exec('SAVEPOINT t'); try { return fn(); } finally { db.exec('ROLLBACK TO t'); db.exec('RELEASE t'); } };
const refuses = (fn, pattern) => rollback(() => assert.throws(fn, pattern));
const item = (ref) => one('SELECT * FROM content_items WHERE ref = ?', ref);
const sys = () => one(`SELECT id FROM users WHERE ref = 'SVC-SYSTEM'`).id;

test('the database is healthy', () => {
  const h = D.check(db);
  assert.equal(h.integrity.join(), 'ok');
  assert.deepEqual(h.foreignKeys, []);
  assert.ok(h.audit.ok && h.audit.startsAtGenesis);
  assert.equal(one('PRAGMA user_version').user_version, D.SCHEMA_VERSION);
});

test('it holds what the studio holds', () => {
  assert.equal(one(`SELECT count(*) n FROM content_items WHERE content_type = 'page'`).n, 15);
  assert.equal(one(`SELECT count(*) n FROM content_items WHERE content_type = 'article'`).n, 14);
  assert.equal(one(`SELECT count(*) n FROM v_live_content WHERE content_type = 'article'`).n, 8, 'the eight live articles of the website');
  // the Loan Against Shares page: v1 live, v2 (new SEO text) in review
  const las = one(`SELECT status, version, live_version, live_path FROM v_content WHERE ref = 'PG-0005'`);
  assert.deepEqual({ ...las }, { status: 'review', version: 2, live_version: 1, live_path: '/loan-against-shares' });
  assert.match(one(`SELECT seo_title FROM v_live_content WHERE ref = 'PG-0005'`).seo_title, /^Borrow with Loan Against Shares/);
  // one primary administrator, the demo people kept as removed accounts
  assert.equal(one('SELECT count(*) n FROM users WHERE is_primary_admin = 1 AND status = \'active\'').n, 1);
  assert.ok(one(`SELECT count(*) n FROM users WHERE deleted_at IS NOT NULL AND account_type = 'person'`).n >= 8);
  assert.equal(one(`SELECT count(*) n FROM v_activity_log WHERE actor LIKE '% (removed)'`).n > 0, true);
});

test('views answer the everyday questions', () => {
  // the website never sees drafts
  assert.equal(one(`SELECT count(*) n FROM v_live_content WHERE ref IN ('ART-0009', 'ART-0011', 'PG-0015')`).n, 0);
  // sitemap: live and indexable only, on the Production address
  const sm = all('SELECT loc FROM v_sitemap').map((r) => r.loc);
  assert.ok(sm.includes('https://www.shriramcredit.in/'));
  assert.ok(sm.includes('https://www.shriramcredit.in/blogs/how-a-loan-against-securities-can-help'));
  assert.ok(!sm.some((l) => l.includes('festive-lamf')), 'a noindex draft is not in the sitemap');
  // live articles show the approved bio of their author
  assert.equal(one(`SELECT count(*) n FROM v_live_content WHERE content_type = 'article' AND author_bio IS NULL`).n, 0);
  // the primary administrator may do everything, in both environments
  const owner = one('SELECT ref FROM users WHERE is_primary_admin = 1').ref;
  assert.equal(one('SELECT count(*) n FROM v_user_permissions WHERE user_ref = ?', owner).n, 2 * one('SELECT count(*) n FROM permissions').n);
  assert.ok(all('SELECT queue FROM v_work_queue').some((r) => r.queue === 'variable'), 'the pending ltv_debt change waits for approval');
  assert.equal(one(`SELECT count(*) n FROM v_redirect_chains WHERE is_loop = 1`).n, 0);
  assert.ok(one(`SELECT count(*) n FROM v_media_usage WHERE media_ref = 'MED-002'`).n > 0);
});

test('search finds articles by their words', () => {
  const hits = all(`SELECT ref FROM content_search WHERE content_search MATCH 'margin calls' ORDER BY rank`).map((r) => r.ref);
  assert.ok(hits.includes('ART-0013'));
});

test('references continue where the studio left off', () => rollback(() => {
  assert.equal(D.nextRef(db, 'article'), 'ART-0015');
  assert.equal(D.nextRef(db, 'page'), 'PG-0016');
  assert.match(D.nextRef(db, 'job'), new RegExp(`^PUB-${new Date().getFullYear()}-0214$`));
}));

test('CMS-041: the activity log is append-only and tamper-evident', () => {
  refuses(() => run(`UPDATE audit_log SET details = 'changed' WHERE id = 1`), /append-only/);
  refuses(() => run('DELETE FROM audit_log WHERE id = (SELECT max(id) FROM audit_log)'), /retention period/);
  rollback(() => {
    D.appendAudit(db, { actorId: sys(), action: 'Test entry', entityType: 'system' });
    assert.ok(D.verifyAuditChain(db).ok, 'a new entry extends the chain');
    // someone with the file and their own SQLite: drop the guard, edit an entry, and the chain shows it
    db.exec('DROP TRIGGER trg_audit_log_no_update');
    run(`UPDATE audit_log SET details = 'rewritten' WHERE id = 2`);
    const v = D.verifyAuditChain(db);
    assert.equal(v.ok, false);
    assert.match(v.why, /changed/);
  });
});

test('CMS-013: only allowed workflow moves', () => {
  const draft = item('ART-0011');
  refuses(() => run(`UPDATE content_items SET status = 'published' WHERE id = ?`, draft.id), /CMS-013|CHECK/);
  refuses(() => run(`UPDATE content_items SET status = 'approved' WHERE id = ?`, draft.id), /CMS-013/);
  rollback(() => assert.equal(run(`UPDATE content_items SET status = 'review' WHERE id = ?`, draft.id).changes, 1));
  refuses(() => run(`UPDATE content_items SET status = 'unpublished' WHERE id = ?`, draft.id), /only live content/);
});

test('CMS-015: nothing goes live without an approval', () => {
  const draft = item('ART-0011');
  refuses(() => run('UPDATE content_items SET live_version_id = current_version_id, live_at = ? WHERE id = ?', D.now(), draft.id), /CMS-015/);
  const approved = item('ART-0014');
  rollback(() => {
    run(`UPDATE content_items SET live_version_id = current_version_id, live_at = ?, live_by = ?, status = 'published' WHERE id = ?`, D.now(), sys(), approved.id);
    assert.equal(item('ART-0014').live_path, '/blogs/how-interest-only-repayment-works', 'the live address follows the live version');
  });
});

test('two live items can never share an address', () => {
  const a = item('ART-0014');
  const b = item('ART-0001');
  refuses(() => {
    const vid = run(`INSERT INTO content_versions (content_id, version_no, template_code, title, slug, created_by) SELECT content_id, 99, template_code, title, ?, created_by FROM content_versions WHERE id = ?`,
      one('SELECT slug FROM content_versions WHERE id = ?', b.live_version_id).slug, a.current_version_id).lastInsertRowid;
    run(`UPDATE content_items SET live_version_id = ?, live_at = ?, status = 'published' WHERE id = ?`, vid, D.now(), a.id);
  }, /UNIQUE.*live_path/);
});

test('an item only points at its own versions', () => {
  const a = item('ART-0011'), b = item('ART-0001');
  refuses(() => run('UPDATE content_items SET current_version_id = ? WHERE id = ?', b.current_version_id, a.id), /FOREIGN KEY/);
});

test('CMS-040: saved versions are read-only; autosaves may be overwritten', () => {
  const v = item('ART-0001').live_version_id;
  refuses(() => run(`UPDATE content_versions SET title = 'Rewritten history' WHERE id = ?`, v), /CMS-040/);
  refuses(() => run(`UPDATE content_blocks SET data = '{}' WHERE content_version_id = (SELECT current_version_id FROM content_items WHERE ref = 'PG-0001')`), /CMS-040/);
  rollback(() => {
    const it = item('ART-0011');
    const vid = run(`INSERT INTO content_versions (content_id, version_no, template_code, title, slug, is_autosave, created_by) VALUES (?, 2, 'article', 'Draft', 'draft-x', 1, ?)`, it.id, sys()).lastInsertRowid;
    run('UPDATE content_items SET current_version_id = ? WHERE id = ?', vid, it.id);
    assert.equal(run(`UPDATE content_versions SET title = 'Draft, autosaved again', body_text = 'pledged shares autosave' WHERE id = ?`, vid).changes, 1);
    assert.equal(one(`SELECT count(*) n FROM content_search WHERE content_search MATCH 'autosave'`).n, 1, 'search follows the autosave');
  });
});

test('CMS-057: author links must be http or https', () => {
  const v = one(`SELECT current_version_id id FROM authors WHERE ref = 'AUT-004'`).id;
  refuses(() => run(`INSERT INTO author_links (author_version_id, position, label, url) VALUES (?, 9, 'x', 'javascript:alert(1)')`, v), /CHECK/);
  rollback(() => run(`INSERT INTO author_links (author_version_id, position, label, url) VALUES (?, 9, 'LinkedIn', 'https://www.linkedin.com/in/x')`, v));
});

test('CMS-039: a file in use cannot be deleted', () => {
  refuses(() => run(`UPDATE media_assets SET deleted_at = ?, deleted_by = ? WHERE ref = 'MED-002'`, D.now(), sys()), /CMS-039/);
  refuses(() => run(`DELETE FROM media_assets WHERE ref = 'MED-002'`), /FOREIGN KEY/);
  rollback(() => {
    run(`INSERT INTO media_assets (ref, file_name, mime_type, uploaded_by) VALUES ('MED-999', 'unused.png', 'image/png', ?)`, sys());
    assert.equal(run(`UPDATE media_assets SET deleted_at = ?, deleted_by = ? WHERE ref = 'MED-999'`, D.now(), sys()).changes, 1);
  });
});

test('the primary administrator cannot be disabled, demoted or removed', () => {
  const o = one('SELECT id FROM users WHERE is_primary_admin = 1').id;
  refuses(() => run(`UPDATE users SET status = 'disabled' WHERE id = ?`, o), /primary administrator/);
  refuses(() => run(`UPDATE users SET deleted_at = ?, deleted_by = ?, deletion_reason = 'x' WHERE id = ?`, D.now(), sys(), o), /primary administrator/);
  refuses(() => run(`DELETE FROM user_roles WHERE user_id = ? AND role_code = 'admin'`, o), /primary administrator/);
  refuses(() => run(`DELETE FROM user_environment_access WHERE user_id = ? AND environment_code = 'prod'`, o), /primary administrator/);
  refuses(() => run(`UPDATE users SET is_primary_admin = 1 WHERE ref = 'SVC-SYSTEM'`), /UNIQUE|CHECK/);
});

test('people: unique email among current accounts, valid mobile numbers', () => {
  const email = one('SELECT email FROM users WHERE is_primary_admin = 1').email;
  refuses(() => run(`INSERT INTO users (ref, full_name, email, source) VALUES ('USR-98', 'Copy', ?, 'admin')`, email.toUpperCase()), /UNIQUE/);
  refuses(() => run(`INSERT INTO users (ref, full_name, email, mobile, source) VALUES ('USR-98', 'X', 'x@example.com', '12345', 'admin')`), /CHECK/);
  // a removed person's email can be used again by a new account
  const removed = one(`SELECT email FROM users WHERE deleted_at IS NOT NULL AND email IS NOT NULL LIMIT 1`).email;
  rollback(() => run(`INSERT INTO users (ref, full_name, email, source) VALUES ('USR-98', 'Returning', ?, 'self_signup')`, removed));
});

test('redirects: one per address, and loops show up', () => {
  refuses(() => run(`INSERT INTO redirects (ref, source_path, target_url, created_by) VALUES ('RED-900', '/blog', '/x', ?)`, sys()), /UNIQUE/);
  rollback(() => {
    run(`INSERT INTO redirects (ref, source_path, target_url, created_by) VALUES ('RED-901', '/blogs', '/blog', ?)`, sys());
    assert.equal(one(`SELECT is_loop FROM v_redirect_chains WHERE ref = 'RED-901'`).is_loop, 1);
  });
});

test('CMS-051: variables keep their type; one pending change at a time', () => {
  refuses(() => run(`UPDATE variables SET value = 'nine' WHERE key = 'rate_from'`), /CHECK/);
  refuses(() => run(`UPDATE variables SET value = '2026-13-45' WHERE key = 'rate_effective_date'`), /CHECK/);
  const v = one(`SELECT id FROM variables WHERE key = 'ltv_debt'`).id;
  refuses(() => run(`INSERT INTO variable_change_requests (variable_id, previous_value, proposed_value, requested_by) VALUES (?, '75', '85', ?)`, v, sys()), /UNIQUE/);
});

test('CMS-027: a bulk external key is never imported twice', () => {
  rollback(() => {
    run(`UPDATE content_items SET external_key = 'blog-2027-001' WHERE ref = 'ART-0011'`);
    assert.throws(() => run(`UPDATE content_items SET external_key = 'blog-2027-001' WHERE ref = 'ART-0010'`), /UNIQUE/);
  });
});

test('settings values must match their declared type', () => {
  refuses(() => run(`UPDATE settings SET value = '"sixty"' WHERE key = 'seo.title_max'`), /CHECK/);
  rollback(() => run(`UPDATE settings SET value = '65' WHERE key = 'seo.title_max'`));
});
