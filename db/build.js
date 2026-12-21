#!/usr/bin/env node
/* Builds the Content Studio database (SQLite) and fills it with the studio's data.

     node db/build.js                       the studio's starting data, as a fresh browser sees it
     node db/build.js --from backup.json    a backup from Settings → Backup & recovery
   Options:
     --out <file>   where to write it (default .data/content-studio.sqlite: git-ignored and never served)
     --force        replace an existing database; the old file is kept beside it as .bak

   The studio's own browser modules run in a sandbox, so the database gets exactly what the
   studio has: the same seed, roles, permissions, workflow, templates and blocks. Needs Node 22.13+. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const D = require('./db');

const ROOT = path.resolve(__dirname, '..');
const STATE_KEY = 'sccl-cms-state-v1';

/* ------------------------------------------------------------------ */
/* Command line                                                         */
/* ------------------------------------------------------------------ */
function parseArgs(argv) {
  const a = { from: null, out: path.join(ROOT, '.data', 'content-studio.sqlite'), force: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--from') a.from = path.resolve(argv[++i] || '');
    else if (k === '--out') a.out = path.resolve(argv[++i] || '');
    else if (k === '--force') a.force = true;
    else if (k === '--help' || k === '-h') a.help = true;
    else throw new Error(`Unknown option ${k}. Try --help.`);
  }
  return a;
}

/* ------------------------------------------------------------------ */
/* The studio, in a sandbox                                             */
/* ------------------------------------------------------------------ */
async function loadStudio(backupText) {
  const storage = {};
  if (backupText) storage[STATE_KEY] = backupText;
  const ctx = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, URL, Intl, structuredClone, TextEncoder, TextDecoder,
    localStorage: { getItem: (k) => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); }, removeItem: (k) => { delete storage[k]; } },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const files = ['core/util.js', 'core/sanitize.js', 'data/website-blog.js', 'core/store.js', 'core/rules.js', 'core/website.js', 'views/auth.js', 'views/bulk.js'];
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets', 'js', f), 'utf8'), ctx, { filename: f });
  // Starting with saved data is what the studio does when a browser opens it after a restore.
  await ctx.CMS.store.load();
  return ctx.CMS;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', rupee: '₹' };
const htmlToText = (html) => String(html || '')
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => { if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m; try { return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)); } catch (err) { return ' '; } })
  .replace(/\s+/g, ' ').trim();
const numOf = (ref) => +(String(ref).match(/(\d+)$/) || [0, 0])[1];
const snake = (k) => k.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9_]/g, '_');
const isHttp = (u) => /^https?:\/\/[^\s]+$/i.test(String(u || ''));

/* ------------------------------------------------------------------ */
/* Import                                                               */
/* ------------------------------------------------------------------ */
function importStudio(db, C, source) {
  const S = C.store, R = C.rules, st = S.state, settings = st.settings || {};
  const warnings = [];
  const warn = (m) => warnings.push(m);
  const T0 = D.now();
  const iso = (x, fallback) => { const d = x ? new Date(x) : null; return d && !isNaN(d) ? d.toISOString() : fallback; };
  const env = st.env === 'prod' ? 'prod' : 'uat';

  // The earliest time in the data: when records without a creation time are taken to start.
  const allTimes = [];
  (function scan(o, depth) {
    if (!o || typeof o !== 'object' || depth > 6) return;
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'string' && /^(at|createdAt|updatedAt|uploadedAt|removedAt)$/.test(k) && /^\d{4}-\d\d-\d\dT/.test(v)) allTimes.push(v);
      else if (v && typeof v === 'object' && k !== 'snapshot') scan(v, depth + 1);
    }
  })(st, 0);
  const EPOCH = allTimes.sort()[0] || T0;

  /* one cached INSERT per table and column set */
  const cache = new Map();
  const ins = (table, row) => {
    const cols = Object.keys(row);
    const key = table + ':' + cols.join(',');
    let s = cache.get(key);
    if (!s) { s = db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => ':' + c).join(', ')})`); cache.set(key, s); }
    const vals = {};
    for (const c of cols) { let v = row[c]; if (v === undefined) v = null; if (typeof v === 'boolean') v = v ? 1 : 0; vals[c] = v; }
    try { return Number(s.run(vals).lastInsertRowid); } catch (e) { e.message = `${table}: ${e.message}\n  row: ${JSON.stringify(row).slice(0, 400)}`; throw e; }
  };

  /* ---------------- reference data ---------------- */
  ins('environments', { code: 'uat', name: 'UAT (test)', base_url: (settings.uatBase || 'https://uat1.shriramcredit.in').replace(/\/$/, ''), is_production: 0, sort_order: 1 });
  ins('environments', { code: 'prod', name: 'Production', base_url: (settings.prodBase || 'https://www.shriramcredit.in').replace(/\/$/, ''), is_production: 1, sort_order: 2 });

  Object.entries(R.ROLES).forEach(([code, r], i) => ins('roles', { code, name: r.label, description: r.desc, is_system: 1, sort_order: i + 1 }));
  const PERM_FALLBACK = { 'media.edit': 'Edit media details', 'categories.manage': 'Manage categories and sections', 'activity.export': 'Export the activity log' };
  const PROD_ADMIN_ONLY = new Set(['settings.manage', 'bulk.publish', 'users.manage']); // PROD_ONLY_ADMIN in core/rules.js
  const perms = Object.keys(R.PERMS);
  perms.forEach((code) => ins('permissions', { code, name: R.PERM_LABELS[code] || PERM_FALLBACK[code] || code, is_production_admin_only: PROD_ADMIN_ONLY.has(code) }));
  const grants = new Set();
  Object.entries(R.PERMS).forEach(([perm, roles]) => roles.forEach((role) => grants.add(role + '|' + perm)));
  perms.forEach((perm) => grants.add('admin|' + perm)); // administrators may do everything
  [...grants].sort().forEach((g) => { const [role_code, permission_code] = g.split('|'); ins('role_permissions', { role_code, permission_code }); });

  const TEAMS = (C.auth && C.auth.TEAMS) || [];
  TEAMS.forEach((t, i) => ins('teams', { code: t.id, name: t.label, default_role_code: t.role, sort_order: i + 1 }));
  const teamCodes = new Set(TEAMS.map((t) => t.id));

  ins('content_types', { code: 'page', name: 'Page', plural_name: 'Pages', ref_prefix: 'PG-', url_prefix: '/', sort_order: 1 });
  ins('content_types', { code: 'article', name: 'Article', plural_name: 'Articles', ref_prefix: 'ART-', url_prefix: '/blogs/', sort_order: 2 });
  const urlPrefix = { page: '/', article: '/blogs/' };

  Object.entries(R.SCHEMAS).forEach(([code, s]) => ins('structured_data_types', { code, name: s.name, field_mapping: JSON.stringify(s.fields || []) }));
  const schemaCodes = new Set(Object.keys(R.SCHEMAS));
  ins('templates', { code: 'article', content_type: 'article', name: 'Article', description: 'Blog article: text, main image, author, summary and related content.', schema_type: 'BlogPosting', sort_order: 0 });
  Object.entries(R.TEMPLATES).forEach(([code, t], i) => ins('templates', { code, content_type: 'page', name: t.name, description: t.desc, schema_type: schemaCodes.has(t.schema) ? t.schema : null, sort_order: i + 1 }));
  const templateCodes = new Set(['article', ...Object.keys(R.TEMPLATES)]);
  Object.entries(R.BLOCKS).forEach(([code, b], i) => ins('block_types', { code, name: b.label, description: b.desc || '', icon: b.icon || '', is_locked: !!b.locked, field_schema: JSON.stringify(b.fields || []), sort_order: i + 1 }));
  const blockCodes = new Set(Object.keys(R.BLOCKS));
  Object.entries(R.TEMPLATES).forEach(([code, t]) => t.blocks.forEach((b, i) => ins('template_blocks', { template_code: code, position: i + 1, block_type_code: b, is_required: b === 'disclaimer' })));

  // Workflow (CMS-013): the moves people make (R.TRANSITIONS, with the permission R.transition asks for) …
  Object.keys(R.STATUS).forEach((code, i) => ins('workflow_states', { code, name: R.STATUS[code].label, tone: R.STATUS[code].tone || 'gray', is_initial: code === 'draft', sort_order: i + 1 }));
  const ACTION = {
    'draft>review': 'submit', 'review>approved': 'approve', 'review>changes': 'request_changes', 'review>rejected': 'reject', 'review>draft': 'withdraw',
    'changes>review': 'resubmit', 'changes>draft': 'edit', 'approved>published': 'publish', 'approved>scheduled': 'schedule', 'approved>draft': 'edit',
    'scheduled>published': 'publish_now', 'scheduled>approved': 'cancel_schedule', 'scheduled>failed': 'publish_failed', 'published>unpublished': 'unpublish',
    'published>draft': 'edit', 'published>approved': 'minor_edit', 'failed>published': 'retry_publish', 'failed>approved': 'back_to_approved', 'failed>draft': 'edit',
    'rejected>draft': 'edit', 'unpublished>draft': 'edit', 'unpublished>review': 'submit',
  };
  const NEED = (from, to) => ({ review: 'content.submit', approved: from === 'review' ? 'content.approve' : 'content.publish', changes: 'content.review', rejected: 'content.review', scheduled: 'content.publish', unpublished: 'content.unpublish', published: 'content.publish', draft: from === 'review' ? 'content.submit' : 'content.edit' }[to] || null);
  const moves = new Map();
  const addMove = (from, to, action, perm, auto) => { const k = `${from}>${to}>${action}`; if (!moves.has(k)) moves.set(k, { from_state: from, to_state: to, action, permission_code: perm, is_automatic: auto }); };
  Object.entries(R.TRANSITIONS).forEach(([from, tos]) => tos.forEach((to) => { const auto = to === 'failed' || (from === 'published' && to === 'approved'); addMove(from, to, ACTION[`${from}>${to}`] || 'move', auto ? null : NEED(from, to), auto); }));
  // … and the moves the studio makes itself: a failed publish, a major edit withdrawing the approval,
  // and unpublishing a live item that has newer work in progress.
  ['approved', 'scheduled'].forEach((s) => addMove(s, 'failed', 'publish_failed', null, true));
  ['approved', 'scheduled', 'failed', 'published', 'rejected', 'unpublished', 'review', 'changes'].forEach((s) => addMove(s, 'draft', 'major_edit', null, true));
  ['draft', 'review', 'changes', 'approved', 'scheduled', 'failed', 'rejected'].forEach((s) => addMove(s, 'unpublished', 'unpublish', 'content.unpublish', false));
  [...moves.values()].forEach((m) => ins('workflow_transitions', m));

  /* ---------------- people ---------------- */
  const userId = new Map();
  const SYSTEM = ins('users', { ref: 'SVC-SYSTEM', account_type: 'service', full_name: 'System', status: 'active', source: 'system', created_at: EPOCH, updated_at: EPOCH });
  const SCHEDULER = ins('users', { ref: 'SVC-SCHEDULER', account_type: 'service', full_name: 'Scheduler', status: 'active', source: 'system', created_at: EPOCH, updated_at: EPOCH, created_by: SYSTEM });
  userId.set('system', SYSTEM).set('scheduler', SCHEDULER);
  const active = st.users || [], former = st.formerUsers || [];
  // ids first, so people can refer to each other in any order
  let nextUser = SCHEDULER;
  [...active, ...former].forEach((u) => { if (!userId.has(u.id)) userId.set(u.id, ++nextUser); });
  const uid = (id) => {
    if (!id) return null;
    if (userId.has(id)) return userId.get(id);
    warn(`Someone the data mentions (${id}) is not among the studio's people or removed people; recorded as an unknown, removed person.`);
    const n = ins('users', { id: ++nextUser, ref: String(id), full_name: 'Unknown person', status: 'disabled', source: 'system', created_at: EPOCH, updated_at: T0, created_by: SYSTEM, deleted_at: T0, deleted_by: SYSTEM, deletion_reason: 'Not in the studio’s records when the database was built' });
    userId.set(id, n);
    return n;
  };
  const SOURCE = { setup: 'setup', self: 'self_signup', admin: 'admin', sso: 'sso' };
  const validMobile = (m) => /^[6-9]\d{9}$/.test(String(m || ''));
  active.forEach((u) => {
    const mobile = validMobile(u.mobile) ? u.mobile : null;
    if (u.mobile && !mobile) warn(`${u.id}: mobile number “${u.mobile}” is not a valid Indian mobile number; left empty.`);
    ins('users', {
      id: userId.get(u.id), ref: u.id, account_type: 'person', full_name: u.name, email: u.email || null, mobile,
      mobile_verified_at: u.mobileVerifiedAt ? iso(u.mobileVerifiedAt) : null, team_code: teamCodes.has(u.team) ? u.team : null,
      status: u.pending ? 'pending' : u.active === false ? 'disabled' : 'active', is_primary_admin: !!u.owner,
      source: SOURCE[u.source] || 'seed', approved_at: u.approvedAt ? iso(u.approvedAt) : null, approved_by: uid(u.approvedBy),
      created_at: iso(u.createdAt, EPOCH), created_by: u.source === 'self' ? null : uid(u.createdBy) || SYSTEM, updated_at: iso(u.updatedAt || u.approvedAt || u.createdAt, EPOCH),
    });
    const grantedAt = iso(u.approvedAt || u.createdAt, EPOCH), grantedBy = uid(u.approvedBy) || SYSTEM;
    (u.roles || []).filter((r) => R.ROLES[r]).forEach((r) => ins('user_roles', { user_id: userId.get(u.id), role_code: r, granted_at: grantedAt, granted_by: grantedBy }));
    ['uat', 'prod'].forEach((e) => (u.access || {})[e] && ins('user_environment_access', { user_id: userId.get(u.id), environment_code: e, granted_at: grantedAt, granted_by: grantedBy }));
    const wants = u.requestedRole || (u.pending && TEAMS.find((t) => t.id === u.team) || {}).role || null;
    if (u.pending || (u.requestedRole && !(u.roles || []).includes(u.requestedRole))) {
      ins('access_requests', { user_id: userId.get(u.id), requested_role_code: R.ROLES[wants] ? wants : null, team_code: teamCodes.has(u.team) ? u.team : null, status: 'pending', requested_at: iso(u.createdAt, EPOCH) });
    }
  });
  former.forEach((f) => {
    if (active.some((u) => u.id === f.id)) return;
    ins('users', {
      id: userId.get(f.id), ref: f.id, account_type: 'person', full_name: f.name || 'Removed person', email: f.email || null, team_code: teamCodes.has(f.team) ? f.team : null,
      status: 'disabled', source: 'seed', created_at: iso(f.createdAt, EPOCH), created_by: SYSTEM, updated_at: iso(f.removedAt, T0),
      deleted_at: iso(f.removedAt, T0), deleted_by: uid(f.removedBy) || SYSTEM, deletion_reason: f.reason || 'Removed',
    });
    if (/declin/i.test(f.reason || '')) {
      const role = (TEAMS.find((t) => t.id === f.team) || {}).role || null;
      ins('access_requests', { user_id: userId.get(f.id), requested_role_code: role, team_code: teamCodes.has(f.team) ? f.team : null, status: 'declined', requested_at: iso(f.requestedAt || f.removedAt, T0), decided_at: iso(f.removedAt, T0), decided_by: uid(f.removedBy) || SYSTEM, decision_note: f.reason });
    }
  });

  /* ---------------- settings and disclaimers ---------------- */
  const SET = [
    ['general.timezone', 'timezone', 'string', 'Timezone', 'Times are stored in UTC and shown in this timezone (CMS-018).'],
    ['auth.allow_signup', 'allowSignup', 'boolean', 'People can ask to join', 'Shows “Create an account” on the sign-in page (CMS-001).'],
    ['workflow.allow_self_approval', 'allowSelfApproval', 'boolean', 'Allow self-approval', 'Whether someone may approve their own work (CMS-015).'],
    ['workflow.material_fields', 'materialFields', 'json', 'Major-change fields', 'A change to any of these withdraws the approval (CMS-016).'],
    ['seo.title_min', 'seoTitleMin', 'number', 'SEO title: shortest (characters)', 'CMS-029'],
    ['seo.title_max', 'seoTitleMax', 'number', 'SEO title: longest (characters)', 'CMS-029'],
    ['seo.meta_min', 'metaMin', 'number', 'Meta description: shortest (characters)', 'CMS-029'],
    ['seo.meta_max', 'metaMax', 'number', 'Meta description: longest (characters)', 'CMS-029'],
    ['media.allowed_types', 'uploadTypes', 'json', 'File types that can be uploaded', 'CMS-038'],
    ['media.max_image_mb', 'maxImageMB', 'number', 'Largest image (MB)', 'CMS-038'],
    ['media.max_document_mb', 'maxDocMB', 'number', 'Largest document (MB)', 'CMS-038'],
    ['bulk.batch_size', 'bulkBatchSize', 'number', 'Batch publishing group size', 'CMS-026'],
    ['preview.link_hours', 'previewHours', 'number', 'Preview links expire after (hours)', 'CMS-048'],
    ['audit.retention_years', 'retentionYears', 'number', 'Activity log retention (years)', 'Entries can be removed only after this long (CMS-041).'],
    ['backup.rpo', 'rpo', 'string', 'Recovery point objective', 'CMS-046'],
    ['backup.rto', 'rto', 'string', 'Recovery time objective', 'CMS-046'],
    ['links.known_paths', 'knownPaths', 'json', 'Website paths outside the CMS', 'Links to these are not flagged as unknown (CMS-045).'],
  ];
  const typeOf = (v) => (typeof v === 'boolean' ? 'boolean' : typeof v === 'number' ? 'number' : typeof v === 'string' ? 'string' : 'json');
  const putSetting = (key, value, type, label, description) => ins('settings', { key, value: JSON.stringify(value), value_type: type, label, description, updated_at: T0, updated_by: SYSTEM });
  const usedKeys = new Set(['prodBase', 'uatBase', 'disclaimers', 'simulateFailure', 'lastBackupAt']);
  SET.forEach(([key, from, type, label, description]) => {
    usedKeys.add(from);
    let v = settings[from];
    if (from === 'allowSignup' && v === undefined) v = true;
    if (v === undefined || v === null) return;
    putSetting(key, v, type, label, description);
  });
  putSetting('website.featured_count', (C.website && C.website.FEATURED) || 3, 'number', 'Articles featured on the website’s homepage', 'Publishing a fourth featured article is refused.');
  // Settings this script doesn't know yet are kept, not dropped.
  Object.entries(settings).filter(([k, v]) => !usedKeys.has(k) && v !== undefined && v !== null && typeof v !== 'function').forEach(([k, v]) => {
    putSetting('studio.' + snake(k), v, typeOf(v), k, 'Taken over from the studio as it was.');
    warn(`Setting “${k}” has no column of its own yet; kept as studio.${snake(k)}.`);
  });

  (settings.disclaimers || []).forEach((d) => {
    ins('disclaimers', { code: d.id, name: d.name, body_text: d.text, is_active: 1, created_at: EPOCH, created_by: SYSTEM, updated_at: EPOCH, updated_by: SYSTEM });
    (d.mandatoryFor || []).filter((t) => templateCodes.has(t)).forEach((t) => ins('disclaimer_requirements', { disclaimer_code: d.id, template_code: t }));
  });
  const disclaimerCodes = new Set((settings.disclaimers || []).map((d) => d.id));

  /* ---------------- categories and media ---------------- */
  const catId = new Map();
  (st.categories || []).forEach((c, i) => {
    catId.set(c.id, ins('categories', { ref: c.id, content_type: c.for === 'page' ? 'page' : 'article', name: c.name, slug: c.slug, sort_order: i + 1, created_at: iso(c.createdAt, EPOCH), created_by: uid(c.createdBy) || SYSTEM, updated_at: iso(c.updatedAt || c.createdAt, EPOCH) }));
  });

  const mediaId = new Map();
  (st.media || []).forEach((m) => {
    let storage = m.src && !/^(data|blob):/.test(m.src) ? m.src : null;
    let size = m.size > 0 ? m.size : null, sum = null;
    if (storage && !/^https?:/i.test(storage)) {
      const file = path.resolve(ROOT, storage);
      if (file.startsWith(ROOT + path.sep) && fs.existsSync(file)) {
        const bytes = fs.readFileSync(file);
        sum = D.sha256(bytes);
        if (!size) size = bytes.length;
      } else warn(`${m.id}: file ${storage} is not in the studio folder; its checksum is left empty.`);
    }
    if (!storage) warn(`${m.id} (${m.name}): the file itself lives only in the browser that uploaded it (or nowhere, for the sample PDFs); storage_path is empty.`);
    let alt = m.alt === undefined ? null : m.alt;
    if (m.decorative && alt) { warn(`${m.id}: decorative image had alt text; cleared, as decorative images must have none.`); alt = ''; }
    mediaId.set(m.id, ins('media_assets', {
      ref: m.id, file_name: m.name, title: m.title || '', mime_type: m.type, file_size_bytes: size, width: m.width && m.height ? m.width : null, height: m.width && m.height ? m.height : null,
      storage_path: storage, site_path: m.sitePath || null, checksum_sha256: sum, alt_text: alt, is_decorative: !!m.decorative,
      uploaded_at: iso(m.uploadedAt, EPOCH), uploaded_by: uid(m.uploadedBy) || SYSTEM, updated_at: iso(m.updatedAt || m.uploadedAt, EPOCH), updated_by: uid(m.updatedBy),
    }));
  });

  /* ---------------- redirects ---------------- */
  const redirectBySource = new Map();
  (st.redirects || []).forEach((r) => {
    const id = ins('redirects', { ref: r.id, source_path: r.from, target_url: r.to, status_code: [301, 302, 307, 308].includes(+r.type) ? +r.type : 301, note: r.note || '', created_at: iso(r.at, EPOCH), created_by: uid(r.by) || SYSTEM, updated_at: iso(r.updatedAt || r.at, EPOCH) });
    redirectBySource.set(r.from, id);
  });

  /* ---------------- bulk upload templates and batches ---------------- */
  const tplVersions = new Set();
  Object.entries((C.bulk && C.bulk.TPL) || {}).forEach(([code, t]) => {
    const cols = t.cols().map((c) => ({ name: c.name, required: !!c.req, rule: c.rule || '', example: c.example || '' }));
    ins('bulk_templates', { code, version: t.version, name: t.name, content_type: ['article', 'page'].includes(t.type) ? t.type : null, operation: t.type === 'update' ? 'update' : 'create', description: t.desc || '', columns: JSON.stringify(cols), is_current: 1, released_at: EPOCH });
    tplVersions.add(code + '@' + t.version);
  });
  const batchId = new Map();
  const jobBatch = new Map(); // job ref → batch ref
  const BATCH_STATES = new Set(['review', 'approved', 'publishing', 'partial', 'completed', 'cancelled']);
  (st.uploads || []).forEach((b) => {
    const version = b.version && tplVersions.has(b.kind + '@' + b.version) ? b.version : null;
    if (!version) warn(`${b.id}: made before template versions were recorded (or with a version no longer offered); template_version left empty.`);
    const res = b.results || {};
    const publishedAts = Object.values(b.publish || {}).map((p) => p.at).filter(Boolean).sort();
    batchId.set(b.id, ins('bulk_batches', {
      ref: b.id, template_code: b.kind, template_version: version, file_name: b.file || 'upload', status: BATCH_STATES.has(b.status) ? b.status : 'review',
      total_rows: b.total || 0, valid_rows: b.valid || 0, invalid_rows: b.invalid || 0, warning_rows: Math.min(b.warnings || 0, b.valid || 0), duplicate_rows: b.duplicates || 0,
      approved_count: res.approved || 0, published_count: res.published || 0, failed_count: res.failed || 0, skipped_count: res.skipped || 0,
      uploaded_at: iso(b.at, EPOCH), uploaded_by: uid(b.by) || SYSTEM, completed_at: b.status === 'completed' ? iso(publishedAts.pop() || b.at, EPOCH) : null,
    }));
    Object.values(b.publish || {}).forEach((p) => p.jobRef && jobBatch.set(p.jobRef, b.id));
  });

  /* ---------------- versioned items: authors, articles, pages ---------------- */
  // Each item is written with its versions in one go: versions first, then the item that points at them.
  const sortVersions = (it, snapNow, label) => {
    const vs = [...(it.versions || [])].sort((a, b) => a.v - b.v);
    const last = vs[vs.length - 1];
    // The working copy is normally the latest version; if not, it becomes one more.
    if (!last || JSON.stringify(last.snapshot) !== JSON.stringify(snapNow)) {
      if (last) warn(`${it.id}: the working copy differed from its latest saved version; recorded as v${(last.v || 0) + 1}.`);
      vs.push({ v: (last ? last.v : 0) + 1, at: it.updatedAt || T0, by: it.owner, note: last ? 'Working copy when the database was built' : label, snapshot: snapNow });
    }
    return vs;
  };
  const verIdOf = (map, it, v, what) => {
    if (v === undefined || v === null) return null;
    if (map.has(v)) return map.get(v);
    throw new Error(`${it.id}: its ${what} version v${v} is missing from its version history.`);
  };
  const lastActivity = (id, action) => (st.activity || []).filter((e) => e.targetId === id && e.action === action).map((e) => e.at).sort().pop();

  let authorVersionSeq = 0, contentVersionSeq = 0;
  const authorId = new Map();
  (st.authors || []).forEach((a, i) => authorId.set(a.id, i + 1));
  (st.authors || []).forEach((a) => {
    const id = authorId.get(a.id);
    const vmap = new Map();
    sortVersions(a, S.authorSnap(a), 'Created').forEach((ver) => {
      const s = ver.snapshot || {};
      const vid = ++authorVersionSeq;
      vmap.set(ver.v, vid);
      ins('author_versions', { id: vid, author_id: id, version_no: ver.v, full_name: s.fullName || '', job_title: s.title || '', bio: s.bio || '', credentials: s.credentials || '', change_note: ver.note || '', is_autosave: !!ver.auto, created_at: iso(ver.at, EPOCH), created_by: uid(ver.by) || SYSTEM });
      let pos = 0;
      (s.links || []).forEach((l) => {
        if (!isHttp(l.url)) { warn(`${a.id} v${ver.v}: link “${l.label}” (${l.url}) is not http or https; the database refuses it (CMS-057), so it was left out.`); return; }
        ins('author_links', { author_version_id: vid, position: ++pos, label: l.label || '', url: l.url });
      });
    });
    const current = Math.max(...vmap.keys());
    ins('authors', {
      id, ref: a.id, status: a.status, current_version_id: vmap.get(current),
      approved_version_id: a.approval ? verIdOf(vmap, a, a.approval.v, 'approved') : null, approved_by: a.approval ? uid(a.approval.by) : null, approved_at: a.approval ? iso(a.approval.at) : null,
      live_version_id: a.live ? verIdOf(vmap, a, a.live.v, 'live') : null, live_at: a.live ? iso(a.live.at) : null, live_by: a.live ? uid(a.live.by) : null,
      submitted_by: uid(a.submittedBy), owner_id: uid(a.owner) || SYSTEM, last_error: a.lastError || null,
      created_at: iso(a.createdAt, EPOCH), created_by: uid(a.owner) || SYSTEM, updated_at: iso(a.updatedAt, EPOCH), updated_by: uid((a.versions || []).slice(-1)[0]?.by),
    });
  });

  const contentId = new Map();
  const items = [...(st.content || [])].sort((x, y) => x.type.localeCompare(y.type) || numOf(x.id) - numOf(y.id));
  items.forEach((it, i) => contentId.set(it.id, i + 1));
  const cleanSlug = (it, slug) => {
    const s = String(slug || '').replace(/^\/+|\/+$/g, '');
    if (/^[a-z0-9/-]*$/.test(s) && !s.includes('//')) return s;
    const fixed = s.split('/').map(C.util.slugify).filter(Boolean).join('/');
    warn(`${it.id}: web address “${s}” had characters an address can't have; stored as “${fixed}”.`);
    return fixed;
  };
  const mediaRefsOf = (s) => {
    const out = new Set();
    if (s.imageId) out.add(`${s.imageId}|featured_image|`);
    for (const m of String(s.body || '').matchAll(/data-media="([^"]+)"/g)) out.add(`${m[1]}|body|`);
    (s.blocks || []).forEach((b) => {
      (function walk(o) { if (!o || typeof o !== 'object') return; for (const [k, v] of Object.entries(o)) { if (k === 'imageId' && typeof v === 'string' && v) out.add(`${v}|block|${b.id}`); else if (typeof v === 'object') walk(v); } })(b.data);
    });
    return [...out].map((x) => x.split('|'));
  };
  const workflowEvents = [];
  items.forEach((it) => {
    const id = contentId.get(it.id);
    const vmap = new Map();
    sortVersions(it, S.contentSnap(it), 'Created').forEach((ver) => {
      const s = ver.snapshot || {};
      const seo = s.seo || {};
      const listing = s.listing || {};
      const vid = ++contentVersionSeq;
      vmap.set(ver.v, vid);
      let template = s.template || it.template || (it.type === 'article' ? 'article' : 'company');
      if (!templateCodes.has(template)) { warn(`${it.id} v${ver.v}: template “${template}” is not an approved template; stored as company.`); template = it.type === 'article' ? 'article' : 'company'; }
      const cat = s.category ? catId.get(s.category) : null;
      if (s.category && !cat) warn(`${it.id} v${ver.v}: category ${s.category} does not exist; left empty.`);
      const author = s.authorId ? authorId.get(s.authorId) : null;
      if (s.authorId && !author) warn(`${it.id} v${ver.v}: author ${s.authorId} does not exist; left empty.`);
      const image = s.imageId ? mediaId.get(s.imageId) : null;
      if (s.imageId && !image) warn(`${it.id} v${ver.v}: main image ${s.imageId} is not in the media library; left empty.`);
      ins('content_versions', {
        id: vid, content_id: id, version_no: ver.v, template_code: template, title: s.title || '', slug: cleanSlug(it, s.slug), category_id: cat,
        summary: s.summary || '', body_html: s.body || '', body_text: htmlToText(s.body), author_id: author, featured_image_id: image,
        featured_image_alt: s.imageAlt === undefined ? null : s.imageAlt, featured_image_is_decorative: !!s.imageDecorative,
        seo_title: seo.title || '', seo_description: seo.description || '', seo_h1: seo.h1 || '', canonical_url: seo.canonical || '',
        robots_index: seo.index !== false, robots_follow: seo.follow !== false, schema_type: schemaCodes.has(seo.schema) ? seo.schema : null, breadcrumb_label: seo.crumb || '',
        is_featured: !!listing.featured, listing_position: Number.isFinite(listing.order) && listing.order >= 1 ? listing.order : null,
        change_note: ver.note || '', is_autosave: !!ver.auto, created_at: iso(ver.at, EPOCH), created_by: uid(ver.by) || SYSTEM,
      });
      const keys = new Set();
      (s.blocks || []).forEach((b, bi) => {
        if (!blockCodes.has(b.type)) { warn(`${it.id} v${ver.v}: block type “${b.type}” is not approved; left out.`); return; }
        let key = b.id || `BLK-${bi + 1}`;
        if (keys.has(key)) { key = `${key}-${bi + 1}`; warn(`${it.id} v${ver.v}: two blocks shared the id ${b.id}; the second is ${key}.`); }
        keys.add(key);
        ins('content_blocks', { content_version_id: vid, position: bi + 1, block_key: key, block_type: b.type, data: JSON.stringify(b.data || {}) });
      });
      let pos = 0;
      (s.related || []).forEach((l) => {
        if (!(String(l.url || '').startsWith('/') || isHttp(l.url))) { warn(`${it.id} v${ver.v}: related link “${l.label}” (${l.url}) is not a path or web address; left out.`); return; }
        ins('content_related_links', { content_version_id: vid, position: ++pos, label: l.label || '', url: l.url });
      });
      (s.disclaimers || []).filter((d) => disclaimerCodes.has(d)).forEach((d) => ins('content_version_disclaimers', { content_version_id: vid, disclaimer_code: d }));
      mediaRefsOf(s).forEach(([mref, location, block]) => {
        const mid = mediaId.get(mref);
        if (!mid) { warn(`${it.id} v${ver.v}: uses ${mref}, which is not in the media library.`); return; }
        ins('media_references', { media_id: mid, content_version_id: vid, location, block_key: block || null });
      });
    });

    const current = Math.max(...vmap.keys());
    const successes = (it.publishLog || []).filter((p) => p.result === 'success').map((p) => p.at).sort();
    const lastLive = it.lastLive && vmap.has(it.lastLive.v) ? vmap.get(it.lastLive.v) : null;
    let retireRule = null, retireRedirect = null;
    if (it.retireRule && lastLive) {
      const m = /^301 redirect to (.+)$/.exec(it.retireRule);
      retireRule = m ? 'redirect' : 'gone';
      if (m) {
        const oldSlug = ((it.versions || []).find((v) => v.v === it.lastLive.v) || {}).snapshot?.slug;
        retireRedirect = redirectBySource.get(urlPrefix[it.type] + (oldSlug || '')) || null;
      }
    }
    ins('content_items', {
      id, ref: it.id, content_type: it.type, status: it.status, current_version_id: vmap.get(current),
      approved_version_id: it.approval ? verIdOf(vmap, it, it.approval.v, 'approved') : null, approved_by: it.approval ? uid(it.approval.by) : null, approved_at: it.approval ? iso(it.approval.at) : null,
      live_version_id: it.live ? verIdOf(vmap, it, it.live.v, 'live') : null, live_url: it.live ? it.live.url || null : null, live_at: it.live ? iso(it.live.at) : null, live_by: it.live ? uid(it.live.by) : null,
      first_published_at: iso(successes[0] || (it.live && it.live.at), null),
      last_live_version_id: lastLive, unpublished_at: it.status === 'unpublished' ? iso(lastActivity(it.id, 'Unpublished') || it.updatedAt, T0) : null,
      retire_rule: retireRule, retire_redirect_id: retireRedirect,
      owner_id: uid(it.owner) || SYSTEM, submitted_by: uid(it.submittedBy), last_error: it.lastError || null,
      external_key: it.externalKey || null, bulk_batch_id: it.batchRef ? batchId.get(it.batchRef) || null : null,
      created_at: iso(it.createdAt, EPOCH), created_by: uid(it.owner) || SYSTEM, updated_at: iso(it.updatedAt, EPOCH), updated_by: uid((it.versions || []).slice(-1)[0]?.by),
    });
    if (retireRedirect) db.prepare('UPDATE redirects SET content_id = ? WHERE id = ?').run(id, retireRedirect);

    if (it.schedule && it.schedule.at) {
      const at = iso(it.schedule.at, null);
      if (!at) warn(`${it.id}: scheduled time “${it.schedule.at}” is not a date; schedule left out.`);
      else ins('scheduled_actions', { content_id: id, action: it.schedule.action === 'unpublish' ? 'unpublish' : 'publish', run_at: at, timezone: settings.timezone || 'Asia/Kolkata', status: 'pending', created_at: iso(lastActivity(it.id, 'Scheduled publish') || it.updatedAt, T0), created_by: uid(it.schedule.by) || SYSTEM });
    }
    workflowEvents.push({ content_id: id, version_no: current, to_state: it.status });
  });
  (st.authors || []).forEach((a) => workflowEvents.push({ author_id: authorId.get(a.id), version_no: Math.max(1, ...(a.versions || []).map((v) => v.v)), to_state: a.status }));
  workflowEvents.forEach((w) => ins('workflow_events', { ...w, from_state: null, action: 'imported', note: `Stage when the database was built from ${source}`, actor_id: SYSTEM, occurred_at: T0 }));

  (st.exceptions || []).forEach((x) => {
    const cid = contentId.get(x.itemId);
    if (!cid) { warn(`Address-change exception for ${x.itemId}, which no longer exists; left out.`); return; }
    ins('url_change_exceptions', { content_id: cid, from_path: x.from, to_path: x.to, reason: x.reason || '(no reason recorded)', approved_by: uid(x.by) || SYSTEM, created_at: iso(x.at, EPOCH) });
  });

  /* ---------------- comments ---------------- */
  const commentRefs = new Set();
  const COMMENT_KIND = { comment: 'comment', change: 'change_request', rejection: 'rejection', approval: 'approval' };
  const addComments = (list, target) => (list || []).forEach((c, i) => {
    let ref = c.id || `CMT-X${i + 1}`;
    while (commentRefs.has(ref)) ref += '-' + (i + 1);
    commentRefs.add(ref);
    ins('comments', { ref, ...target, kind: COMMENT_KIND[c.kind] || 'comment', body: c.text || '', created_at: iso(c.at, EPOCH), created_by: uid(c.by) || SYSTEM });
  });
  items.forEach((it) => addComments(it.comments, { content_id: contentId.get(it.id) }));
  (st.authors || []).forEach((a) => addComments(a.comments, { author_id: authorId.get(a.id) }));

  /* ---------------- publishing record ---------------- */
  const jobId = new Map();
  const addJob = (ref, target, p) => {
    if (jobId.has(ref)) return;
    const failed = p.result === 'failed' || p.status === 'failed';
    const by = p.by || 'system';
    const at = iso(p.at, EPOCH);
    jobId.set(ref, ins('publish_jobs', {
      ref, job_type: 'publish', ...target, version_no: p.v || null, environment_code: env,
      trigger_source: jobBatch.has(ref) ? 'bulk' : by === 'scheduler' ? 'scheduler' : by === 'system' ? 'system' : 'user',
      status: failed ? 'failed' : 'succeeded', requested_by: uid(by) || SYSTEM, bulk_batch_id: jobBatch.has(ref) ? batchId.get(jobBatch.get(ref)) : null,
      export_ref: p.exportId || null, live_url: p.url || null, message: failed ? '' : p.message || '', error_message: failed ? p.message || p.error || 'Failed' : null,
      requested_at: at, started_at: at, finished_at: at,
    }));
  };
  items.forEach((it) => (it.publishLog || []).forEach((p, i) => addJob(p.jobRef || `${it.id}-PUB-${i + 1}`, { content_id: contentId.get(it.id) }, { ...p, url: it.live && it.live.v === p.v ? it.live.url : null })));
  (st.authors || []).forEach((a) => (a.publishLog || []).forEach((p, i) => addJob(p.jobRef || `${a.id}-PUB-${i + 1}`, { author_id: authorId.get(a.id) }, p)));
  (st.jobs || []).forEach((j) => {
    const target = contentId.has(j.targetId) ? { content_id: contentId.get(j.targetId) } : authorId.has(j.targetId) ? { author_id: authorId.get(j.targetId) } : null;
    if (!target) { if (!jobId.has(j.id)) warn(`Publish job ${j.id} is for ${j.targetId}, which no longer exists; left out.`); return; }
    addJob(j.id, target, { at: j.at, by: j.by, status: j.status, result: j.status === 'failed' ? 'failed' : 'success', error: j.error, message: j.error || '' });
  });

  /* ---------------- bulk report rows ---------------- */
  const OUTCOME = (r) => (/not imported/i.test(r) ? 'not_imported' : /already imported/i.test(r) ? 'skipped_duplicate' : /nothing to change/i.test(r) ? 'skipped_no_change' : /draft/i.test(r) ? 'imported_as_draft' : /updat/i.test(r) ? 'updated' : 'in_review');
  (st.uploads || []).forEach((b) => (b.report || []).forEach((r, i) => {
    const p = r.id && b.publish ? b.publish[r.id] : null;
    ins('bulk_batch_rows', {
      batch_id: batchId.get(b.id), row_number: r.row || i + 1, external_key: r.key || null, title: r.title || '', outcome: OUTCOME(r.result || ''), details: r.details || '',
      content_id: r.id && contentId.has(r.id) ? contentId.get(r.id) : null,
      publish_status: p ? (p.skipped ? 'skipped' : p.ok ? 'succeeded' : 'failed') : null, publish_job_id: p && p.jobRef ? jobId.get(p.jobRef) || null : null,
      published_at: p && p.ok ? iso(p.at, null) : null, live_url: p ? p.url || null : null, publish_error: p && !p.ok ? p.error || null : null,
    });
  }));

  /* ---------------- variables ---------------- */
  (st.variables || []).forEach((v) => {
    const vid = ins('variables', { key: v.key, name: v.name, data_type: ['text', 'number', 'date'].includes(v.type) ? v.type : 'text', value: String(v.value), scope: ['all', 'article', 'page'].includes(v.scope) ? v.scope : 'all', created_at: EPOCH, created_by: SYSTEM, updated_at: iso(v.updatedAt, EPOCH), updated_by: uid(v.updatedBy) });
    if (v.pending && String(v.pending.value) !== String(v.value)) ins('variable_change_requests', { variable_id: vid, previous_value: String(v.value), proposed_value: String(v.pending.value), note: v.pending.note || '', status: 'pending', requested_at: iso(v.pending.at, T0), requested_by: uid(v.pending.by) || SYSTEM });
  });

  /* ---------------- notifications ---------------- */
  const SEVERITY = new Set(['info', 'ok', 'warn', 'err']);
  (st.notifications || []).forEach((n, i) => {
    const nid = ins('notifications', { ref: n.id || `NTF-X${i + 1}`, severity: SEVERITY.has(n.kind) ? n.kind : 'info', message: n.text || '', link_path: n.link || '', created_at: iso(n.at, EPOCH) });
    [...new Set(n.roles || [])].filter((r) => R.ROLES[r]).forEach((r) => ins('notification_recipients', { notification_id: nid, role_code: r }));
    [...new Set(n.users || [])].map(uid).filter(Boolean).forEach((u) => ins('notification_recipients', { notification_id: nid, user_id: u }));
    [...new Set(n.readBy || [])].map(uid).filter(Boolean).forEach((u) => ins('notification_reads', { notification_id: nid, user_id: u, read_at: T0 }));
  });

  /* ---------------- website hand-offs and backups ---------------- */
  if (st.websiteImport && st.websiteImport.exportId) {
    ins('website_handoffs', { export_ref: st.websiteImport.exportId, direction: 'import', reason: 'The website’s blog taken over word for word', article_count: st.websiteImport.articles || 0, status: 'imported', created_at: iso(st.websiteImport.at, EPOCH), created_by: SYSTEM });
  }
  if (settings.lastBackupAt) {
    ins('backups', { ref: 'BAK-' + iso(settings.lastBackupAt, T0).slice(0, 10), kind: 'manual', file_name: 'sccl-cms-backup (downloaded from the browser)', status: 'completed', created_at: iso(settings.lastBackupAt, T0), created_by: SYSTEM, note: 'Recorded by the prototype; the file was a JSON download.' });
  }

  /* ---------------- activity log, oldest first, chained ---------------- */
  const logRefs = new Set();
  (st.activity || []).map((e, i) => ({ e, i })).sort((a, b) => (a.e.at < b.e.at ? -1 : a.e.at > b.e.at ? 1 : b.i - a.i)).forEach(({ e }) => {
    let ref = e.id || 'LOG-' + D.randomCode(8);
    while (logRefs.has(ref)) ref = 'LOG-' + D.randomCode(8);
    logRefs.add(ref);
    const type = /^[a-z_]+$/.test(e.kind || '') ? e.kind : '';
    D.appendAudit(db, { ref, occurredAt: iso(e.at, EPOCH), actorId: uid(e.by) || SYSTEM, action: e.action, entityType: type, entityRef: e.targetId, entityLabel: e.targetTitle, details: e.details, environment: e.env === 'prod' ? 'prod' : 'uat' });
  });

  /* ---------------- reference counters ---------------- */
  const counters = st.counters || {};
  const SEQ = [
    ['article', 'ART-', 4, items.filter((c) => c.type === 'article').map((c) => c.id)],
    ['page', 'PG-', 4, items.filter((c) => c.type === 'page').map((c) => c.id)],
    ['author', 'AUT-', 3, (st.authors || []).map((a) => a.id)],
    ['media', 'MED-', 3, (st.media || []).map((m) => m.id)],
    ['redirect', 'RED-', 3, (st.redirects || []).map((r) => r.id)],
    ['category', 'CAT-', 2, (st.categories || []).map((c) => c.id)],
    ['user', 'USR-', 2, [...active, ...former].map((u) => u.id)],
    ['job', 'PUB-{YYYY}-', 4, [...jobId.keys()]],
    ['bulk', 'BUL-{YYYY}-', 4, (st.uploads || []).map((b) => b.id)],
    ['comment', 'CMT-', 4, [...commentRefs].filter((r) => /^CMT-\d+$/.test(r))],
    ['notification', 'NTF-', 4, (st.notifications || []).map((n) => n.id).filter((r) => /^NTF-\d+$/.test(r || ''))],
    ['backup', 'BAK-{YYYY}-', 4, []],
  ];
  SEQ.forEach(([name, prefix, width, refs]) => ins('ref_sequences', { name, prefix, width, last_value: Math.max(counters[name] || 0, 0, ...refs.map(numOf)) }));

  D.appendAudit(db, { actorId: SYSTEM, action: 'Created the database', entityType: 'system', entityLabel: 'Content Studio database', details: `Schema v${D.SCHEMA_VERSION}, from ${source}: ${items.length} articles and pages, ${(st.authors || []).length} authors, ${(st.media || []).length} files, ${(st.activity || []).length} log entries`, environment: env });

  return { warnings };
}

/* ------------------------------------------------------------------ */
/* Main                                                                 */
/* ------------------------------------------------------------------ */
async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n\/\* ?/, '')); return; }

  let backupText = null, source = 'the studio’s starting data';
  if (args.from) {
    backupText = fs.readFileSync(args.from, 'utf8');
    let data;
    try { data = JSON.parse(backupText); } catch (e) { throw new Error(`${args.from} is not valid JSON.`); }
    if (!data || data.schema !== 1 || !Array.isArray(data.content)) throw new Error(`${args.from} is not a Content Studio backup (Settings → Backup & recovery → Download Backup).`);
    source = `backup ${path.basename(args.from)}${data.exportedAt ? ` of ${data.exportedAt}` : ''}`;
  }

  if (fs.existsSync(args.out) && !args.force) throw new Error(`${args.out} already exists. Add --force to replace it (the old file is kept as a .bak).`);
  fs.mkdirSync(path.dirname(args.out), { recursive: true });
  const tmp = `${args.out}.building`;
  for (const f of [tmp, tmp + '-wal', tmp + '-shm', tmp + '-journal']) fs.rmSync(f, { force: true });

  const C = await loadStudio(backupText);
  const db = D.open(tmp);
  let result;
  try {
    db.exec('BEGIN IMMEDIATE');
    db.exec('PRAGMA defer_foreign_keys = ON'); // items and their versions point at each other; checked at commit
    try {
      result = importStudio(db, C, source);
      db.exec('COMMIT');
    } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
    const health = D.check(db);
    if (!health.ok) throw new Error('The new database failed its checks: ' + JSON.stringify(health, null, 1));
    db.exec('ANALYZE');
    db.exec('PRAGMA journal_mode = DELETE'); // one self-contained file; the studio's server turns WAL on when it opens it
    db.exec('VACUUM');
    var counts = db.prepare(`SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'content_search_%' ORDER BY name`).all()
      .map(({ name }) => [name, db.prepare(`SELECT count(*) AS n FROM "${name}"`).get().n]);
    var audit = health.audit;
  } finally { db.close(); }

  if (fs.existsSync(args.out)) {
    const bak = `${args.out}.${new Date().toISOString().replace(/[:.]/g, '-')}.bak`;
    fs.renameSync(args.out, bak);
    console.log(`Kept the previous database as ${path.relative(process.cwd(), bak)}`);
  }
  fs.renameSync(tmp, args.out);

  const rows = counts.reduce((n, [, c]) => n + c, 0);
  console.log(`\nBuilt ${path.relative(process.cwd(), args.out) || args.out} from ${source}.`);
  console.log(`Schema v${D.SCHEMA_VERSION}: ${counts.length} tables, ${rows} rows. Integrity, foreign keys and the activity-log chain (${audit.entries} entries) check out.\n`);
  const w = Math.max(...counts.map(([n]) => n.length));
  counts.filter(([, c]) => c).forEach(([n, c]) => console.log(`  ${n.padEnd(w)}  ${String(c).padStart(5)}`));
  const empty = counts.filter(([, c]) => !c).map(([n]) => n);
  if (empty.length) console.log(`\n  Empty until the studio uses them: ${empty.join(', ')}`);
  if (result.warnings.length) {
    console.log(`\n${result.warnings.length} note${result.warnings.length === 1 ? '' : 's'} about the data:`);
    result.warnings.forEach((m) => console.log('  - ' + m));
  }
}

main().catch((e) => { console.error('\n' + (e && e.message ? e.message : e)); process.exit(1); });
