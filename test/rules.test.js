/* Tests for the workflow rules: node --test test/
   The studio's browser modules run in a sandbox, as in products.test.js, signed in as the
   primary administrator. Each test starts from a fresh studio. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const FILES = ['core/util.js', 'core/sanitize.js', 'data/website-blog.js', 'data/website-products.js', 'data/tabler-icons.js',
  'core/store.js', 'core/rules.js', 'core/products.js', 'core/website.js', 'views/auth.js'];

async function studio() {
  const storage = {};
  const ctx = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, URL, Intl, structuredClone, TextEncoder, TextDecoder,
    localStorage: { getItem: (k) => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); }, removeItem: (k) => { delete storage[k]; } },
    location: { protocol: 'file:' },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets', 'js', f), 'utf8'), ctx, { filename: f });
  await ctx.CMS.store.load();
  const S = ctx.CMS.store;
  S.state.currentUserId = S.state.users.find((u) => u.email === S.OWNER_EMAIL).id;
  S.state.mfaVerified = true;
  return { C: ctx.CMS, S, R: ctx.CMS.rules, ctx };
}
const product = (S, id = 'PRD-0001') => S.state.content.find((c) => c.id === id);
const past = () => new Date(Date.now() - 60000).toISOString();
const future = () => new Date(Date.now() + 86400000).toISOString();

test('a long history never loses the versions the website, the approval and restoring rely on', async () => {
  const { C, S, R } = await studio();
  const it = product(S);
  const liveTitle = it.title;
  assert.equal(it.live.v, 1);
  for (let i = 0; i < 70; i++) { it.seo.title = `Loan Against Securities, version ${i} | Shriram Credit`; R.saveItem(it); }
  assert.equal(it.versions.length, R.MAX_VERSIONS);
  const vs = it.versions.map((x) => x.v);
  assert.ok(vs.includes(1), 'the live and approved version 1 is kept');
  assert.equal(vs[vs.length - 1], it.v, 'the newest is kept');
  assert.equal(it.status, 'approved', 'SEO title edits are minor: the approval stands');
  // a major change is still recognised against the approved version
  it.title = it.title + ' (renamed)';
  const r = R.saveItem(it);
  assert.equal(it.status, 'draft');
  assert.equal(it.approval, null);
  assert.match(r.info, /Approval withdrawn/);
  // and the website still gets the live version, never the draft
  const sent = C.products.buildExport().pages.find((p) => p.cms.id === it.id);
  assert.equal(sent.cms.version, 1);
  assert.equal(sent.page.name, liveTitle);
});

test('an approved version missing from older histories counts as a major change, never a minor one', async () => {
  const { S, R } = await studio();
  const it = product(S, 'PRD-0002');
  it.seo.title = 'Loan Against Mutual Funds, rates and eligibility | Shriram Credit';
  R.saveItem(it);
  assert.equal(it.status, 'approved');
  it.versions = it.versions.filter((x) => x.v !== it.approval.v); // as an older studio could have trimmed it
  it.seo.title = 'Loan Against Mutual Funds, eligibility and rates | Shriram Credit';
  const r = R.saveItem(it);
  assert.equal(it.status, 'draft');
  assert.match(r.info, /approved version is no longer in the history/);
});

test('a failed publish can be scheduled again', async () => {
  const { S, R } = await studio();
  const it = product(S, 'PRD-0003');
  it.status = 'failed';
  assert.ok(R.actions(it).some((a) => a.id === 'schedule'), 'the Publish box offers it');
  const r = R.schedule(it, future(), 'publish');
  assert.equal(r.ok, true, r.error);
  assert.equal(it.status, 'scheduled');
});

test('view-only people can export the activity log, and change nothing', async () => {
  const { S, R } = await studio();
  const viewer = { id: 'USR-77', name: 'View Only', roles: ['viewer'], active: true, access: { uat: true, prod: false } };
  assert.equal(R.can('activity.export', viewer), true);
  for (const p of ['content.edit', 'content.create', 'media.upload', 'content.publish', 'settings.manage']) assert.equal(R.can(p, viewer), false, p);
});

test('a scheduled publish that cannot run is marked failed once, not retried every 30 seconds', async () => {
  const { S, R } = await studio();
  const it = product(S, 'PRD-0004');
  it.title = ''; // a check now fails
  it.status = 'scheduled';
  it.schedule = { action: 'publish', at: past(), by: S.me().id };
  const first = await R.runScheduler();
  assert.equal(first.length, 1);
  assert.equal(first[0].r.ok, false);
  assert.equal(it.status, 'failed');
  assert.equal(it.schedule, null);
  assert.match(it.lastError, /Page name is missing/);
  assert.ok(S.state.notifications.some((n) => /Scheduled publish failed/.test(n.text)));
  assert.deepEqual([...await R.runScheduler()], [], 'nothing runs again');
});

test('pages the menus link to cannot be scheduled for take-down, and a stray schedule is cleared once', async () => {
  const { S, R } = await studio();
  const it = product(S, 'PRD-0001');
  const r = R.schedule(it, future(), 'unpublish');
  assert.equal(r.ok, false);
  assert.match(r.error, /menus link to this page/);
  it.schedule = { action: 'unpublish', at: past(), by: S.me().id };
  const ran = await R.runScheduler();
  assert.equal(ran.length, 1);
  assert.equal(ran[0].r.ok, false);
  assert.equal(it.schedule, null);
  assert.ok(it.live, 'still live');
  assert.deepEqual([...await R.runScheduler()], []);
});

test('view-only browsers leave scheduled jobs to everyone else', async () => {
  const { S, R } = await studio();
  const it = product(S, 'PRD-0005');
  it.status = 'scheduled';
  it.schedule = { action: 'publish', at: past(), by: S.me().id };
  const v = { id: 'USR-78', name: 'View Only', email: 'v@shriramcredit.in', roles: ['viewer'], active: true, pending: false, access: { uat: true, prod: false } };
  S.state.users.push(v);
  S.state.currentUserId = v.id;
  assert.deepEqual([...await R.runScheduler()], []);
  assert.equal(it.status, 'scheduled');
});

test('publishing sends the new version to the website without changing the item until the website has it', async () => {
  const { C, S, R, ctx } = await studio();
  const it = product(S, 'PRD-0002');
  it.seo.title = 'Loan Against Mutual Fund: borrow without selling | Shriram Credit';
  R.saveItem(it);
  assert.equal(it.status, 'approved');
  assert.equal(it.v, 2);
  let sent = null, liveDuring = null;
  ctx.location.protocol = 'http:'; // served by a Content Studio server
  C.website.liveArticles = () => []; // the blog's rich text needs a browser
  ctx.fetch = async (url, opts) => {
    sent = JSON.parse(opts.body);
    liveDuring = product(S, 'PRD-0002').live.v;
    return { status: 200, ok: true, json: async () => ({ ok: true, website: { configured: false } }) };
  };
  const r = await R.publish(it);
  assert.equal(r.ok, true, r.error);
  assert.equal(liveDuring, 1, 'the item still showed version 1 live while the website was being sent version 2');
  const p = sent.export.products.pages.find((x) => x.cms.id === 'PRD-0002');
  assert.equal(p.cms.version, 2);
  assert.equal(p.page.meta.title, it.seo.title);
  assert.equal(it.live.v, 2);
  assert.equal(it.status, 'published');
});

test('links: only the website itself counts as internal', async () => {
  const { S, R } = await studio();
  const prod = S.state.settings.prodBase;
  assert.equal(R.checkLink(prod + '/loan-against-securities').level, 'ok');
  assert.equal(R.checkLink(prod).level, 'ok');
  assert.equal(R.checkLink(prod + '.example.com/x').level, 'ok', 'a look-alike address is an ordinary outside link');
  assert.equal(R.checkLink(prod + '.example.com/x').external, true);
  assert.equal(R.checkLink('//example.com/x').level, 'warn');
});
