/* Tests for the Product Pages section: node --test test/
   The studio's own browser modules run in a sandbox (as in db/build.js), starting from a
   fresh browser. The website's pages must come through Content Studio unchanged: what the
   studio would send back for each page is checked against what the website has now
   (data/website-products.js, generated from the website's src/data/content-studio.json). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const FILES = ['core/util.js', 'core/sanitize.js', 'data/website-blog.js', 'data/website-products.js', 'data/tabler-icons.js',
  'core/store.js', 'core/rules.js', 'core/products.js', 'core/website.js', 'views/auth.js'];

async function studio(saved) {
  const storage = {};
  if (saved) storage['sccl-cms-state-v1'] = saved;
  const ctx = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, URL, Intl, structuredClone, TextEncoder, TextDecoder,
    localStorage: { getItem: (k) => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); }, removeItem: (k) => { delete storage[k]; } },
    location: { protocol: 'file:' },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets', 'js', f), 'utf8'), ctx, { filename: f });
  await ctx.CMS.store.load();
  // signed in as the owner, as the studio is when someone works in it
  const S = ctx.CMS.store;
  const owner = S.state.users.find((u) => u.email === S.OWNER_EMAIL);
  S.state.currentUserId = owner.id;
  S.state.mfaVerified = true;
  return { C: ctx.CMS, ctx, storage };
}
const plain = (x) => JSON.parse(JSON.stringify(x));

test('a fresh studio holds the website’s five product pages, live', async () => {
  const { C, ctx } = await studio();
  const src = ctx.CMS_WEBSITE_PRODUCTS;
  const items = C.store.state.content.filter((c) => c.type === 'product');
  assert.equal(items.length, 5);
  assert.deepEqual(plain(items.map((c) => '/' + c.slug)), plain(src.pages.map((p) => p.path)));
  assert.deepEqual(plain(items.map((c) => c.id)), ['PRD-0001', 'PRD-0002', 'PRD-0003', 'PRD-0004', 'PRD-0005']);
  items.forEach((c) => {
    assert.equal(c.status, 'published');
    assert.equal(c.live.v, 1);
    assert.equal(c.versions.length, 1);
    assert.ok(c.protected, `${c.slug} is one the menus link to`);
  });
  assert.equal(C.store.state.counters.product, 5);
  assert.ok(C.store.state.settings.materialFields.includes('page'));
});

/* The website clone to compare with, when there is one: WEBSITE_DIR=../Shriram-Credit-Website node --test test/ */
const WEB_DIR = process.env.WEBSITE_DIR ? path.resolve(process.env.WEBSITE_DIR) : null;
const WEB = WEB_DIR ? path.join(WEB_DIR, 'src', 'data', 'content-studio.json') : null;
const NO_WEB = !WEB_DIR && 'set WEBSITE_DIR to the website clone to compare with it';
const samePages = (out, pages) => {
  assert.equal(out.length, pages.length);
  out.forEach((p, i) => {
    assert.equal(p.path, pages[i].path);
    // the same fields in the same order, so a publish changes only what was edited
    assert.equal(JSON.stringify(p.page), JSON.stringify(pages[i].page), `${p.path} is unchanged`);
  });
};

test('the export gives back each page exactly as the website has it', async () => {
  const { C, ctx } = await studio();
  const { pages, errors } = C.products.buildExport();
  assert.deepEqual(plain(errors), []);
  samePages(pages, ctx.CMS_WEBSITE_PRODUCTS.pages);
  pages.forEach((p) => assert.equal(p.cms.version, 1));
  // the site export carries them as version 2 (the blog's rich text needs a browser, so it is left out here)
  C.website.liveArticles = () => [];
  const { data } = C.website.buildExport();
  assert.equal(data.version, 2);
  samePages(data.products.pages, ctx.CMS_WEBSITE_PRODUCTS.pages);
});

test('…and as the website clone has it', { skip: NO_WEB }, async () => {
  const site = JSON.parse(fs.readFileSync(WEB, 'utf8'));
  const { C } = await studio();
  samePages(C.products.buildExport().pages, site.products.pages);
});

test('the website’s rules pass on every page, and every block type has an editor', async () => {
  const { C } = await studio();
  const P = C.products;
  C.store.state.content.filter((c) => c.type === 'product').forEach((c) => {
    assert.deepEqual(plain(P.validate(P.compose(c))), [], c.slug);
    const errs = C.rules.checks(c).filter((x) => x.level === 'error');
    assert.deepEqual(plain(errs), [], `${c.slug} has no errors in its Checks box`);
  });
  assert.deepEqual(Object.keys(P.RULES).sort(), Object.keys(P.BLOCKS).sort());
  // each catalogue field names a key the rules know (or one the template reads)
  Object.entries(P.BLOCKS).forEach(([type, def]) => {
    const keys = Object.keys(P.RULES[type]).map((k) => k.replace(/\?$/, ''));
    def.fields.forEach((f) => assert.ok(keys.includes(f.key), `${type}.${f.key} is in the website’s rules`));
    if (def.add) assert.deepEqual(plain(P.validate({ slug: 'x', name: 'x', meta: { title: 'x', description: 'x' }, hero: { title: 'x', lead: 'x', claims: [], stats: [] }, sections: [{ id: 'a', tone: 'light', title: 'x', blocks: [def.add] }] })).filter((e) => !/is empty|needs at least one/.test(e.msg) && !/“” /.test(e.msg)), [], `a new ${type} block has the right shape`);
  });
});

test('the studio checks pages by the same rules as the website', { skip: NO_WEB }, async () => {
  // the website's rules (src/lib/content-studio.ts), read from its source: the rule constants are plain object literals
  const ts = fs.readFileSync(path.join(WEB_DIR, 'src', 'lib', 'content-studio.ts'), 'utf8');
  const from = ts.indexOf('const LINK: Rule');
  const to = ts.indexOf('const MAX_PRODUCT_TEXT');
  assert.ok(from > 0 && to > from, 'the website’s rule constants are where this test expects them');
  const js = ts.slice(from, to).replace(/export /g, '').replace(/: Rule\b/g, '').replace(/: Record<string, Record<string, Rule>>/g, '');
  const site = vm.runInNewContext(`${js}; ({ PRODUCT_BLOCKS, PRODUCT_PAGE })`);
  const { C } = await studio();
  assert.deepEqual(plain(C.products.RULES), plain(site.PRODUCT_BLOCKS));
  assert.deepEqual(plain(C.products.PAGE_RULE), plain(site.PRODUCT_PAGE));
  assert.deepEqual(plain(C.products.PROTECTED), JSON.parse(/PROTECTED_PRODUCT_PATHS = (\[[^\]]*\])/.exec(ts)[1].replace(/'/g, '"').replace(/,\s*\]/, ']')));
  assert.deepEqual(plain(C.products.RESERVED), JSON.parse(/RESERVED_PATHS = (\[[^\]]*\])/.exec(ts)[1].replace(/'/g, '"').replace(/,\s*\]/, ']')));
});

test('the editor’s fields follow the rules', async () => {
  const { C } = await studio();
  assert.deepEqual(plain(C.products.syncRequired()), [], 'every field in the catalogue is one the website reads');
});

test('the website’s rules refuse what its build would refuse', async () => {
  const { C } = await studio();
  const P = C.products;
  const c = C.store.state.content.find((x) => x.slug === 'loan-against-mutual-fund');
  const bad = (fn) => { const p = P.compose(c); fn(p); return plain(P.validate(p)).map((e) => `${P.where(p, e.path)} ${e.msg}`); };
  assert.match(bad((p) => { p.hero.title = ' '; }).join(), /Hero › Page heading \(H1\) is empty/);
  assert.match(bad((p) => { p.sections[0].blocks.push({ type: 'scenarios', items: [] }); }).join(), /“scenarios” is not a block the website can show/);
  assert.match(bad((p) => { p.hero.cta.href = 'javascript:alert(1)'; }).join(), /is not a link the website allows/);
  assert.match(bad((p) => { p.sections[1].id = p.sections[0].id; }).join(), /is used twice on the page/);
  assert.match(bad((p) => { const t = []; P.eachBlock(p, (b) => { if (b.type === 'table') t.push(b); }); t[0].rows[0].push('extra'); }).join(), /cells for \d+ columns/);
  assert.match(bad((p) => { const hit = (v) => { if (Array.isArray(v)) v.forEach(hit); else if (v && typeof v === 'object') Object.keys(v).forEach((k) => { if (k === 'icon') v[k] = 'not-an-icon-at-all'; else hit(v[k]); }); }; hit(p); }).join(), /“not-an-icon-at-all” is not a Tabler icon/);
  assert.match(bad((p) => { delete p.sections[0].tone; }).join(), /Background is missing/);
});

test('an edit goes through review, approval and publishing, and can be rolled back', async () => {
  const { C } = await studio();
  const R = C.rules, P = C.products, S = C.store;
  S.state.settings.allowSelfApproval = true;
  const c = S.state.content.find((x) => x.slug === 'loan-against-shares');
  const before = plain(c.page);
  const faq = c.page.sections.find((s) => s.blocks.some((b) => b.type === 'faq')).blocks.find((b) => b.type === 'faq');
  faq.items[0].a = 'A clearer answer.';
  c.status = 'draft';
  R.saveItem(c, { note: 'Clearer first answer' });
  assert.equal(c.v, 2);
  const d = plain(P.diffItems(R.versionSnap(c, 1), R.versionSnap(c, 2)));
  assert.equal(d.length, 1);
  assert.equal(d[0].kind, 'changed');
  assert.match(d[0].where, /^“[^”]+” › FAQs › Questions › Question 1 › Answer$/);
  assert.equal(d[0].after, 'A clearer answer.');
  assert.ok(R.transition(c, 'review').ok);
  assert.ok(R.transition(c, 'approved').ok);
  const r = await R.publish(c);
  assert.ok(r.ok, r.error);
  assert.equal(c.live.v, 2);
  const out = C.products.buildExport().pages.find((p) => p.path === '/loan-against-shares');
  assert.equal(out.cms.version, 2);
  assert.match(JSON.stringify(out.page), /A clearer answer\./);
  // the menus link to it: it cannot be taken off the site
  assert.equal(R.actions(c).find((a) => a.id === 'unpublish').disabled, true);
  assert.equal(R.unpublish(c).ok, false);
  // rollback: version 1 back as a new version
  const snap = R.versionSnap(c, 1);
  Object.assign(c, plain(snap));
  c.status = 'draft';
  R.saveItem(c, { note: 'Restored v1' });
  assert.deepEqual(plain(c.page), before);
  assert.equal(c.v, 3);
});

test('a protected page keeps its address; a new page gets a free one', async () => {
  const { C } = await studio();
  const R = C.rules;
  const c = C.store.state.content.find((x) => x.slug === 'loan-against-mutual-fund');
  c.slug = 'lamf';
  assert.ok(R.slugIssues(c).some((x) => /address is fixed/.test(x.label)));
  c.slug = 'loan-against-mutual-fund';
  const n = R.insertNew(R.newContent('product'));
  assert.equal(n.id, 'PRD-0006');
  assert.equal(n.page.slug, 'product');
  n.slug = 'about-us';
  assert.ok(R.slugIssues(n).some((x) => x.level === 'error'));
  n.slug = 'loan-against-bonds';
  assert.deepEqual(plain(R.slugIssues(n).filter((x) => x.level === 'error')), []);
  // an empty new page is not ready: the checks say what is missing
  const errs = R.checks(n).filter((x) => x.level === 'error').map((x) => x.label).join(' | ');
  assert.match(errs, /Page name is missing/);
  assert.match(errs, /Hero › Page heading \(H1\) is empty/);
});

test('a studio saved before product pages takes them over once, and keeps them', async () => {
  const first = await studio();
  const st = JSON.parse(first.storage['sccl-cms-state-v1'] || JSON.stringify(first.C.store.state));
  st.content = st.content.filter((c) => c.type !== 'product');
  delete st.productsImport;
  st.settings.materialFields = st.settings.materialFields.filter((f) => f !== 'page');
  const again = await studio(JSON.stringify(st));
  assert.equal(again.C.store.state.content.filter((c) => c.type === 'product').length, 5);
  assert.ok(again.C.store.state.settings.materialFields.includes('page'));
  // opening it again adds nothing
  const logged = (st) => st.activity.filter((a) => /product pages/.test(a.action)).length;
  const third = await studio(JSON.stringify(again.C.store.state));
  assert.equal(third.C.store.state.content.filter((c) => c.type === 'product').length, 5);
  assert.equal(logged(third.C.store.state), logged(again.C.store.state));
});
