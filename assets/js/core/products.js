/* Shriram Credit CMS: product pages (Product Pages section)
   ---------------------------------------------------------------------------
   The website's product pages (Loan Against Securities, Loan Against Mutual Fund,
   Loan Against Shares, both calculators, and any made later) are data in the
   website's own product model (Shriram-Credit-Website, src/data/products/types.ts):
   a hero, then sections, each a stack of blocks, then a closing band. The website
   draws any such page with its product template. Content Studio keeps each page
   as a content item of type "product" whose `page` is that model, word for word,
   so a page goes through the same draft, review, approval, publishing, version
   and rollback rules as an article (core/rules.js), and is handed to the website
   in the site export (core/website.js, products.pages).

   This module holds:
   - the editor's catalogue: every block the template draws, its fields in plain
     words, a starting value for a new one and a one-line summary;
   - the website's contract for product pages (RULES), the same rules the website
     checks before it builds (src/lib/content-studio.ts, PRODUCT_BLOCKS), so nothing
     the website would refuse ever leaves the studio;
   - checks for the Checks box, the export, the import of the live pages,
     links, and a readable comparison of two versions. */
(function (C) {
  'use strict';
  const P = (C.products = {});
  const U = () => C.util;
  const S = () => C.store;
  const R = () => C.rules;

  /* ------------------------------------------------------------------ */
  /* Pages the site's menus link to (the website's PROTECTED_PRODUCT_PATHS) */
  /* ------------------------------------------------------------------ */
  P.PROTECTED = ['/loan-against-securities', '/loan-against-mutual-fund', '/loan-against-shares', '/loan-against-mutual-fund-calculator', '/loan-against-shares-calculator'];
  /* The website's other pages and folders: a product page cannot take their address (its RESERVED_PATHS) */
  P.RESERVED = ['/about-us', '/become-a-partner', '/blogs', '/contact-us', '/faqs', '/grievance-redressal', '/investors', '/our-partners',
    '/privacy-policy', '/quicklend', '/sitemap', '/terms-and-conditions', '/404', '/reference', '/onboarding', '/images',
    '/icons', '/scripts', '/assets', '/documents', '/api', '/admin', '/version', '/robots', '/sitemap-xml'];
  P.TEMPLATE = 'product-page';
  /* What a page is, for lists and the side box: worked out from its key and hero */
  P.kindOf = (page) => {
    if (!page) return 'Product page';
    if (/calculator/.test(page.slug || '')) return 'Calculator';
    if (page.hero && page.hero.hub) return 'Product hub';
    return 'Product page';
  };

  /* ------------------------------------------------------------------ */
  /* The website's contract (src/lib/content-studio.ts), rule for rule   */
  /* ------------------------------------------------------------------ */
  /* A rule is a code, a list (an array holding one rule, at least one item; with '*'
     first the list may be empty), a fixed row (two or more rules, a trailing '?' on
     the last making it optional) or an object of rules, a key ending in '?' being
     optional. Codes: s text, t text that may be empty, h link, b true or false,
     n number, i icon name, id anchor name, B blocks, m words by name, o any object,
     ss text or a list of text, st a step (text, or a title and its text), e:a|b one
     of these words. Keys a rule does not name are kept and let through. */
  const LINK = { label: 's', href: 'h' };
  const PHOTO = { name: 'id', alt: 't', shape: 'e:arch|circle|pill' };
  const ART = { name: 'id', alt: 't' };
  const TITLED = { title: 's', body: 's' };
  const AMOUNT = { amount: 'n', words: 's' };
  const POINTS = [{ 'title?': 's', body: 's' }];
  const PART = { 'label?': 's', 'fold?': 's', title: 's', 'hideTitle?': 'b', 'lead?': 's', blocks: 'B', 'more?': { label: 's', blocks: 'B' } };
  P.RULES = {
    intro: { blocks: 'B' },
    prose: { 'head?': 's', text: ['s'], 'foot?': 'b', 'panel?': 'b', 'columns?': 'b', 'narrow?': 'b', 'opener?': 's', 'caution?': 'b' },
    note: { label: 's', text: 's', 'mark?': 's', 'callout?': 'b' },
    summary: { text: 's', 'label?': 's', 'mark?': 's', 'bold?': 's' },
    statement: { text: 's' },
    ledger: { caption: 's', 'head?': ['t', 't'], rows: [['s', 't']], 'mark?': 's', 'grid?': 'b', 'icons?': ['i'], 'figures?': 'b', 'hold?': 'b', 'look?': 'e:charcoal', 'leads?': [['*', 't']] },
    ticker: { lead: 's', items: ['s'] },
    table: { caption: 's', head: ['t'], rows: [['t']], 'mark?': 'n', 'detail?': 'b', 'icons?': ['i'], 'grouped?': 'b' },
    cards: { 'title?': 's', variant: 'e:grid|rows|open', 'stack?': 'b', items: [{ title: 's', body: 's', 'link?': LINK, 'icon?': 'i' }] },
    list: { 'title?': 's', 'lead?': 's', variant: 'e:rule|tick|bullet|chips', items: ['s'] },
    chain: { 'lead?': 's', caption: 's', items: ['s'] },
    stepper: { caption: 's', items: [{ title: 's', text: 's' }] },
    rows: { caption: 's', items: [{ title: 's', body: 's', 'icon?': 'i' }] },
    steps: { items: ['st'], 'photo?': PHOTO, 'connect?': ['i'], 'large?': 'b' },
    figures: { caption: 's', items: [{ v: 's', l: 's' }] },
    columns: { caption: 's', items: [{ title: 's', items: ['s'] }] },
    'how-options': { current: 'B', items: [{ title: 's', text: 's' }], summary: 's', 'icons?': ['i'] },
    'charges-options': { current: 'B', caption: 's', items: [{ stage: 's', label: 's', 'note?': 's', figure: 's', detail: 's' }], rateNote: { label: 's', text: 's' }, also: { text: 't', label: 's', href: 'h' } },
    'ltv-options': { current: 'B', intro: ['*', 's'], holding: AMOUNT, 'pledged?': AMOUNT, drawn: AMOUNT, kinds: [{ label: 's', pct: 'n', limit: 's' }], steps: [{ label: 's', figure: 's' }], 'tip?': { label: 's', text: 's' } },
    'benefits-options': { current: 'B', items: [{ title: 's', body: 's', 'icon?': 'i', 'wide?': 'b', 'deskAt?': 'n' }], 'top?': 'b' },
    'apply-options': {
      current: 'B',
      you: { title: 's', items: ['s'], 'details?': ['t'], 'icons?': ['i'] },
      docs: { 'title?': 's', caption: 's', head: ['t', 't'], rows: [['s', 't']], 'icons?': ['i'] },
      note: { label: 's', text: 's', 'item?': { title: 's', text: 's', 'icon?': 'i' } },
    },
    'elig-options': { current: 'B', groups: [{ title: 's', items: ['s'] }], figures: [{ figure: 's', label: 's', replaces: 's' }], not: { label: 's', items: ['s'], text: 's', 'also?': 's' } },
    meter: { caption: 's', whole: 's', items: [{ label: 's', pct: 'n', value: 's', aside: 's', example: 's' }] },
    stack: { caption: 's', parts: [{ label: 's', amount: 's', share: 'n', kind: 'e:used|free|rest' }] },
    verdicts: { caption: 's', yes: 's', no: 's', items: [{ name: 's', ok: 'b', note: 's' }] },
    pills: { title: 's', items: ['s'], 'more?': 's' },
    risks: { caption: 's', 'tipsTitle?': 's', risks: [{ title: 's', body: 's', 'art?': ART, 'icon?': 'i' }], 'tips?': [TITLED], 'risksTitle?': 's', 'practicesTitle?': 's', 'practices?': [TITLED] },
    'risks-index': { caption: 's', items: [TITLED] },
    duel: { caption: 's', a: 's', b: 's', 'c?': 's', 'fill?': 'b', 'table?': 'b', rows: [{ metric: 's', a: ['s', 't?'], b: ['s', 't?'], 'c?': ['s', 't?'] }] },
    'calc-sentence': { 'gainLabel?': 's', 'gainOnPortfolio?': 'b', 'ltv?': 'n', 'xirr?': 'n', 'cta?': LINK, 'exact?': 'b', 'split?': 'b', 'first?': 'e:exact|estimate', 'holding?': 'e:funds|shares|securities', 'brief?': 'b', 'noHead?': 'b', 'plan?': 'b', 'value?': 'n', 'loan?': 'n' },
    faq: { items: [{ q: 's', a: 's' }] },
    pair: { caption: 's', panels: [{ 'title?': 's', 'icon?': 'i', 'lead?': 's', 'note?': 's', 'paras?': ['s'], items: ['*', { title: 's', 'text?': 's', 'icon?': 'i', 'bullet?': 'b' }], 'foot?': LINK }] },
    dodont: { layout: 'e:tab', 'paired?': 'b', sides: [{ kind: 'e:do|dont', title: 's', points: POINTS }] },
    offer: { items: [{ title: 's', body: 's', 'icon?': 'i', 'link?': LINK }] },
    path: { items: [{ title: 's', text: 's' }], 'art?': ART },
    switch: { caption: 's', views: [{ label: 's', blocks: 'B' }], 'fill?': 'b' },
    panels: { items: [{ blocks: 'B', 'wide?': 'b' }] },
    timeline: { caption: 's', items: [{ 'title?': 's', text: 's' }] },
    sums: { caption: 's', items: [{ title: 's', sum: ['s'], note: 's', 'icon?': 'i' }] },
    cta: { label: 's', href: 'h', 'primary?': 'b', 'start?': 'b', 'name?': 's' },
    formula: { lines: ['s'] },
    contact: { items: [{ l: 's', v: 's', 'href?': 'h' }] },
    photo: { photo: PHOTO },
  };
  const HERO_RULE = {
    title: 's', 'sub?': 's', lead: 's', claims: ['*', 's'], 'hideClaims?': 'b', stats: ['*', { v: 's', l: 's', 'mark?': 'b' }],
    'cta?': LINK, 'form?': 'b', 'formButton?': 's', 'status?': 's', 'secondary?': LINK, 'photo?': PHOTO, 'options?': 'b',
    'layoutTitles?': 'm', 'layoutLeads?': 'm', 'formPhoto?': ART,
    'tabCards?': { 'title?': 's', sides: [{ kind: 'e:do|dont', title: 's', points: POINTS, 'link?': LINK, 'tag?': 's' }] },
    'leadForm?': 'b', 'hub?': 'b', 'alt?': { lead: 's' },
  };
  const SECTION_RULE = {
    id: 'id', 'nav?': 's', tone: 'e:light|dark', title: 's', 'split?': 'e:start', 'spark?': 'b', 'text?': 'b', 'leadLine?': 'b',
    'snugHead?': 'b', 'hideTitle?': 'b', 'lead?': 's', 'leadMark?': 'ss', blocks: 'B', 'aside?': 'B', 'asideDesk?': 'b',
    'panels?': [PART], 'parts?': [PART], 'after?': 'B', 'seeAlso?': { text: 's', label: 's', href: 'h' },
    'onlyWith?': { section: 'id', version: 'e:current|alt' },
    'subs?': [{ id: 'id', 'nav?': 's', title: 's', 'lead?': 's', 'aside?': 'B', blocks: 'B' }],
    'layouts?': [{ layout: 'id', label: 's', blocks: 'B', 'hides?': ['id'], 'unsplit?': 'b' }], 'layoutStart?': 'id',
    'alt?': { current: 's', label: 's', blocks: 'B', 'start?': 'e:current|alt', 'append?': { title: 's' }, 'replaces?': 'id', 'lead?': 's' },
  };
  P.PAGE_RULE = {
    slug: 'id', name: 's', meta: { title: 's', description: 's' }, 'loan?': { product: 's', collateral: 's' },
    hero: HERO_RULE, sections: [SECTION_RULE],
    'apply?': { id: 'id', tone: 'e:light|dark', title: 's', lead: 's', 'name?': 'b', 'agree?': 's', 'button?': 's' },
    'footnote?': 's', 'crumbs?': [LINK], 'crumbName?': 's', 'noClose?': 'b', 'noindex?': 'b', 'soon?': 'b',
  };

  const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const ROUTE = /^\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const CONTROL_BUT_LINE = /[\u0000-\u0008\u000b-\u001f\u007f]/;
  const HREF = /^(\/(?!\/)|#|https:\/\/|mailto:|tel:)[^\s<>"]*$/;
  const MAX_TEXT = 5000;
  const isObj = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);

  /* Checks a value against a rule. -> [{ path: [..keys], msg }] */
  function follow(v, rule, path, out) {
    const bad = (msg) => out.push({ path: path.slice(), msg });
    if (Array.isArray(rule)) {
      if (!Array.isArray(v)) return bad('should be a list');
      const empty = rule[0] === '*';
      if (rule.length === 1 || empty) {
        const item = rule[empty ? 1 : 0];
        if (!empty && !v.length) bad('needs at least one item');
        if (v.length > 400) bad('has more than 400 items');
        v.forEach((x, i) => follow(x, item, path.concat(i), out));
        return;
      }
      const need = rule.filter((r) => !(typeof r === 'string' && r.endsWith('?'))).length;
      if (v.length < need || v.length > rule.length) bad(`should hold ${need === rule.length ? need : `${need} or ${rule.length}`} entries`);
      v.forEach((x, i) => { if (i < rule.length) follow(x, typeof rule[i] === 'string' ? rule[i].replace(/\?$/, '') : rule[i], path.concat(i), out); });
      return;
    }
    if (typeof rule === 'object') {
      if (!isObj(v)) return bad('should be a group of fields');
      Object.entries(rule).forEach(([k, r]) => {
        const opt = k.endsWith('?');
        const key = opt ? k.slice(0, -1) : k;
        const val = v[key];
        if (val === undefined || (opt && val === null)) { if (!opt) out.push({ path: path.concat(key), msg: 'is missing' }); return; }
        follow(val, r, path.concat(key), out);
      });
      return;
    }
    const text = (empty) => {
      if (typeof v !== 'string') return bad('should be text');
      if (!empty && !v.trim()) bad('is empty');
      if (v.length > MAX_TEXT) bad(`is longer than ${MAX_TEXT} characters`);
      if (CONTROL_BUT_LINE.test(v)) bad('contains a control character');
    };
    if (rule === 's') return text(false);
    if (rule === 't') return text(true);
    if (rule === 'b') return typeof v !== 'boolean' && bad('should be on or off');
    if (rule === 'n') return (typeof v !== 'number' || !Number.isFinite(v)) && bad('should be a number');
    if (rule === 'h') return (typeof v !== 'string' || !HREF.test(v)) && bad(`“${String(v)}” is not a link the website allows: use a /page, a #anchor, https://, mailto: or tel:`);
    if (rule === 'i') {
      if (typeof v !== 'string' || !SLUG.test(v)) return bad(`“${String(v)}” is not an icon name`);
      if (P.icons().size && !P.icons().has(v)) bad(`“${v}” is not a Tabler icon the website has`);
      return;
    }
    if (rule === 'id') return (typeof v !== 'string' || !SLUG.test(v)) && bad(`“${String(v)}” should be lowercase words joined by hyphens`);
    if (rule === 'B') return P.checkBlocks(v, path, out);
    if (rule === 'o') return !isObj(v) && bad('should be a group of fields');
    if (rule === 'm') { if (!isObj(v)) return bad('should be a group of fields'); Object.entries(v).forEach(([k, x]) => follow(x, 's', path.concat(k), out)); return; }
    if (rule === 'ss') return follow(v, Array.isArray(v) ? ['s'] : 's', path, out);
    if (rule === 'st') return follow(v, typeof v === 'string' ? 's' : { title: 's', text: 's' }, path, out);
    if (rule.startsWith('e:')) { const w = rule.slice(2).split('|'); if (!w.includes(v)) bad(`should be one of ${w.join(', ')}`); return; }
    bad(`unknown rule ${rule}`);
  }
  P.checkBlocks = (v, path, out) => {
    if (!Array.isArray(v)) return out.push({ path, msg: 'should be a list of blocks' });
    v.forEach((b, i) => {
      const at = path.concat(i);
      if (!isObj(b)) return out.push({ path: at, msg: 'is not a block' });
      const rule = typeof b.type === 'string' ? P.RULES[b.type] : null;
      if (!rule) return out.push({ path: at, msg: `“${String(b.type)}” is not a block the website can show` });
      follow(b, rule, at, out);
      if (b.type === 'table' && Array.isArray(b.head) && Array.isArray(b.rows)) b.rows.forEach((r, j) => { if (Array.isArray(r) && r.length !== b.head.length) out.push({ path: at.concat('rows', j), msg: `has ${r.length} cells for ${b.head.length} columns` }); });
    });
  };
  /* Every problem the website would refuse in one page. -> [{ path, msg }] */
  P.validate = (page) => {
    const out = [];
    follow(page, P.PAGE_RULE, [], out);
    if (!isObj(page)) return out;
    const ids = new Set();
    (Array.isArray(page.sections) ? page.sections : []).forEach((s, i) => {
      if (!isObj(s)) return;
      [[s, ['sections', i, 'id']], ...(Array.isArray(s.subs) ? s.subs.map((u, j) => [u, ['sections', i, 'subs', j, 'id']]) : [])].forEach(([x, p]) => {
        if (!isObj(x) || typeof x.id !== 'string') return;
        if (ids.has(x.id) || x.id === 'start') out.push({ path: p, msg: `the anchor “${x.id}” is used twice on the page` });
        ids.add(x.id);
      });
    });
    return out;
  };

  /* Tabler icon names (data/tabler-icons.js) */
  let iconSet = null;
  P.icons = () => {
    if (!iconSet) iconSet = new Set(String(window.CMS_TABLER_ICONS || '').split(' ').filter(Boolean));
    return iconSet;
  };

  /* ------------------------------------------------------------------ */
  /* The editor's catalogue: fields in plain words                        */
  /* ------------------------------------------------------------------ */
  /* kind: text (one line), long (lines allowed: \n is a line break on the site), bool, num,
     enum (options), href, icon, lines (a list of texts), icons, group (fields), items (a list
     of groups: item, fields, add), rows (table rows, cells under head), pairs (two-cell rows),
     tuple (fixed cells: labels), blocks, map, step (text, or a title and its text), textlist
     (text or a list of text), photo, art. req: the website needs it. adv: under More options. */
  const f = (key, label, kind, o = {}) => Object.assign({ key, label, kind }, o);
  const LINK_FIELDS = [f('label', 'Link text', 'text', { req: true }), f('href', 'Goes to', 'href', { req: true })];
  const link = (key, label, o = {}) => f(key, label, 'group', Object.assign({ fields: LINK_FIELDS, add: { label: '', href: '' } }, o));
  const PHOTO_FIELDS = [f('name', 'Photo file', 'photoName', { req: true, help: 'The file’s name in the website’s public/images/photos/options, without .webp.' }), f('alt', 'Description (alt text)', 'text', { help: 'What the photo shows, for screen readers. Leave empty only if it is decorative.' }), f('shape', 'Shape', 'enum', { options: [['arch', 'Arch'], ['circle', 'Circle'], ['pill', 'Pill']] })];
  const ART_FIELDS = [f('name', 'Art file', 'photoName', { req: true }), f('alt', 'Description (alt text)', 'text')];
  const photo = (key, label, o = {}) => f(key, label, 'group', Object.assign({ fields: PHOTO_FIELDS, add: { name: '', alt: '', shape: 'arch' } }, o));
  const art = (key, label, o = {}) => f(key, label, 'group', Object.assign({ fields: ART_FIELDS, add: { name: '', alt: '' } }, o));
  const titled = (item, o = {}) => f(o.key || 'items', o.label || `${item}s`, 'items', { item, fields: [f('title', 'Title', 'text', { req: true }), f('body', 'Text', 'long', { req: true })], add: { title: '', body: '' } });
  const CAPTION = f('caption', 'Caption', 'text', { req: true, help: 'Names the block for screen readers and search; most layouts do not show it.' });
  const ICON = f('icon', 'Icon', 'icon');
  const ICONS = (label = 'Icons, one per row', o = {}) => f('icons', label, 'icons', o);
  const current = f('current', 'Current layout (what the page shows now)', 'blocks', { help: 'This block offers review layouts; these are the blocks of the layout the page shows by default.' });

  /* Each block: label, icon (the CMS's own), group, what it is, its fields, a new one, and a summary */
  const first = (s, n = 90) => U().truncate(String(s || '').replace(/\s+/g, ' ').trim(), n);
  const count = (list, one, many) => U().plural((list || []).length, one, many);
  P.BLOCKS = {
    prose: {
      label: 'Text', icon: 'text', group: 'Text', desc: 'Running text, with an optional short heading.',
      fields: [f('head', 'Short heading', 'text'), f('text', 'Paragraphs', 'lines', { req: true, item: 'Paragraph' }), f('opener', 'Opening words in medium weight', 'text', { help: 'Must open the first paragraph word for word.' }), f('foot', 'Last paragraph is a footnote (smaller)', 'bool'), f('panel', 'In a frosted panel', 'bool'), f('columns', 'Two columns from tablet width', 'bool'), f('narrow', 'Held to the reading width', 'bool'), f('caution', 'Caution strip (clay tint)', 'bool')],
      add: { type: 'prose', text: [''] }, summary: (b) => b.head || first((b.text || [])[0]),
    },
    note: {
      label: 'Note', icon: 'info', group: 'Text', desc: 'A short labelled aside: Note, Tip, an advantage.',
      fields: [f('label', 'Label', 'text', { req: true, placeholder: 'Note:' }), f('text', 'Text', 'long', { req: true }), f('mark', 'Phrase in brand gold', 'text', { help: 'Must appear in the text word for word.' }), f('callout', 'Set as a call-out', 'bool')],
      add: { type: 'note', label: 'Note:', text: '' }, summary: (b) => `${b.label || ''} ${first(b.text, 80)}`,
    },
    summary: {
      label: 'Summary', icon: 'star', group: 'Text', desc: 'What the figures above add up to, under a star.',
      fields: [f('label', 'Label', 'text'), f('text', 'Text', 'long', { req: true }), f('mark', 'Phrase in brand gold', 'text'), f('bold', 'Phrase in bold', 'text')],
      add: { type: 'summary', text: '' }, summary: (b) => first(b.text),
    },
    statement: { label: 'Statement', icon: 'quote', group: 'Text', desc: 'One line set large under a gold key line.', fields: [f('text', 'Statement', 'long', { req: true })], add: { type: 'statement', text: '' }, summary: (b) => first(b.text) },
    intro: {
      label: 'Lead-in', icon: 'text', group: 'Text', desc: 'A line ending in a colon, held close to the block it leads into.',
      fields: [f('blocks', 'The line and the block it leads into', 'blocks', { req: true })],
      add: { type: 'intro', blocks: [{ type: 'prose', text: ['Here is what you need:'] }, { type: 'list', variant: 'bullet', items: [''] }] }, summary: (b) => first(((b.blocks || [])[0] || {}).text && b.blocks[0].text[0]),
    },
    formula: { label: 'Formula', icon: 'braces', group: 'Text', desc: 'A formula on its own lines, in a quiet panel.', fields: [f('lines', 'Lines', 'lines', { req: true, item: 'Line' })], add: { type: 'formula', lines: [''] }, summary: (b) => first((b.lines || []).join(' · ')) },
    list: {
      label: 'List', icon: 'ul', group: 'Lists & tables', desc: 'A plain list: ruled, ticked, bulleted or as ticked pills.',
      fields: [f('title', 'Title', 'text'), f('lead', 'Line before the items', 'long'), f('variant', 'Style', 'enum', { req: true, options: [['tick', 'Ticks'], ['bullet', 'Bullets'], ['rule', 'Ruled lines'], ['chips', 'Ticked pills']] }), f('items', 'Items', 'lines', { req: true, item: 'Item' })],
      add: { type: 'list', variant: 'tick', items: [''] }, summary: (b) => `${b.title ? b.title + ' · ' : ''}${count(b.items, 'item')}`,
    },
    table: {
      label: 'Table', icon: 'table', group: 'Lists & tables', desc: 'A comparison across columns.',
      fields: [CAPTION, f('head', 'Column headings', 'lines', { req: true, item: 'Column', columns: true }), f('rows', 'Rows', 'rows', { req: true }), f('mark', 'Our column (number, from 0; -1 for none)', 'num', { adv: true }), f('detail', 'Last column holds the long text', 'bool'), f('grouped', 'As coloured groups of cards, by the second column', 'bool', { adv: true }), ICONS('Icons, one per row', { adv: true })],
      add: { type: 'table', caption: '', head: ['Column 1', 'Column 2'], rows: [['', '']] }, summary: (b) => `${first(b.caption, 50)} · ${(b.head || []).length} columns × ${count(b.rows, 'row')}`,
    },
    ledger: {
      label: 'Term & detail rows', icon: 'list', group: 'Lists & tables', desc: 'Ruled rows of a term and its detail: features, criteria, documents, charges.',
      fields: [CAPTION, f('head', 'Column headings', 'tuple', { labels: ['First column', 'Second column'], add: ['', ''] }), f('rows', 'Rows', 'pairs', { req: true, labels: ['Term', 'Detail'] }), ICONS(), f('mark', 'Phrase in brand gold', 'text'), f('grid', 'As a grid of figures', 'bool'), f('figures', 'Percentages at figure size', 'bool'), f('look', 'Look', 'enum', { options: [['', 'Standard'], ['charcoal', 'Dark card, gold icons']] }), f('hold', 'Held in view beside the heading (desktop)', 'bool', { adv: true }), f('leads', 'Words in gold, per row', 'rows', { adv: true, free: true })],
      add: { type: 'ledger', caption: '', rows: [['', '']] }, summary: (b) => `${first(b.caption, 50)} · ${count(b.rows, 'row')}`,
    },
    figures: { label: 'Key figures', icon: 'stats', group: 'Figures', desc: 'A few figures set large, each over its label.', fields: [CAPTION, f('items', 'Figures', 'items', { item: 'Figure', fields: [f('v', 'Figure', 'text', { req: true }), f('l', 'Label', 'text', { req: true })], add: { v: '', l: '' } })], add: { type: 'figures', caption: '', items: [{ v: '', l: '' }] }, summary: (b) => (b.items || []).map((x) => x.v).join(' · ') },
    columns: { label: 'Ticked columns', icon: 'ol', group: 'Lists & tables', desc: 'Short ticked lists side by side, each under its title.', fields: [CAPTION, f('items', 'Columns', 'items', { item: 'Column', fields: [f('title', 'Title', 'text', { req: true }), f('items', 'Items', 'lines', { req: true, item: 'Item' })], add: { title: '', items: [''] } })], add: { type: 'columns', caption: '', items: [{ title: '', items: [''] }] }, summary: (b) => (b.items || []).map((x) => x.title).join(' · ') },
    rows: { label: 'Icon rows', icon: 'list', group: 'Lists & tables', desc: 'Named lines as ruled rows, the name and its icon on the left.', fields: [CAPTION, f('items', 'Rows', 'items', { item: 'Row', fields: [f('title', 'Name', 'text', { req: true }), f('body', 'Line', 'long', { req: true }), ICON], add: { title: '', body: '' } })], add: { type: 'rows', caption: '', items: [{ title: '', body: '' }] }, summary: (b) => `${first(b.caption, 50)} · ${count(b.items, 'row')}` },
    pills: { label: 'Pills', icon: 'tag', group: 'Lists & tables', desc: 'Names set as quiet pills.', fields: [f('title', 'Title', 'text', { req: true }), f('items', 'Names', 'lines', { req: true, item: 'Name' }), f('more', 'Line after the pills', 'text')], add: { type: 'pills', title: '', items: [''] }, summary: (b) => `${b.title || ''} · ${count(b.items, 'name')}` },
    ticker: { label: 'Scrolling names', icon: 'refresh', group: 'Lists & tables', desc: 'A line, then names running left in a slow loop.', fields: [f('lead', 'Line', 'long', { req: true }), f('items', 'Names', 'lines', { req: true, item: 'Name' })], add: { type: 'ticker', lead: '', items: [''] }, summary: (b) => `${count(b.items, 'name')} · ${first(b.lead, 60)}` },
    chain: { label: 'Stages', icon: 'branch', group: 'Steps & timelines', desc: 'A short chain of stages on one thread.', fields: [f('lead', 'Line before', 'long'), CAPTION, f('items', 'Stages', 'lines', { req: true, item: 'Stage' })], add: { type: 'chain', caption: '', items: [''] }, summary: (b) => (b.items || []).join(' → ') },
    duel: {
      label: 'Comparison', icon: 'compare', group: 'Lists & tables', desc: 'Two or three options worked through the same measures; ours marked.',
      fields: [CAPTION, f('a', 'First option', 'text', { req: true }), f('b', 'Second option', 'text', { req: true }), f('c', 'Third option', 'text'), f('rows', 'Measures', 'items', { item: 'Measure', fields: [f('metric', 'Measure', 'text', { req: true }), f('a', 'First option', 'tuple', { labels: ['Figure', 'Note (optional)'], req: true }), f('b', 'Second option', 'tuple', { labels: ['Figure', 'Note (optional)'], req: true }), f('c', 'Third option', 'tuple', { labels: ['Figure', 'Note (optional)'], add: ['', ''] })], add: { metric: '', a: [''], b: [''] } }), f('fill', 'Fill the width', 'bool'), f('table', 'A table on phones too', 'bool')],
      add: { type: 'duel', caption: '', a: '', b: '', rows: [{ metric: '', a: [''], b: [''] }] }, summary: (b) => [b.a, b.b, b.c].filter(Boolean).join(' vs '),
    },
    cards: {
      label: 'Cards', icon: 'cards', group: 'Cards & panels', desc: 'Title and line pairs: frosted cards, ruled rows, or open with icons.',
      fields: [f('title', 'Title', 'text'), f('variant', 'Style', 'enum', { req: true, options: [['grid', 'Frosted cards'], ['rows', 'Ruled, two across'], ['open', 'Open, icons over titles']] }), f('items', 'Cards', 'items', { item: 'Card', fields: [f('title', 'Title', 'text', { req: true }), f('body', 'Text', 'long', { req: true }), ICON, link('link', 'Link')], add: { title: '', body: '' } }), f('stack', 'One per row on phones', 'bool')],
      add: { type: 'cards', variant: 'grid', items: [{ title: '', body: '' }] }, summary: (b) => `${count(b.items, 'card')} · ${first((b.items || []).map((x) => x.title).join(', '), 70)}`,
    },
    offer: { label: 'Offer cards', icon: 'cards', group: 'Cards & panels', desc: 'One large dark card, the rest light cards beside it.', fields: [f('items', 'Cards', 'items', { item: 'Card', fields: [f('title', 'Title', 'text', { req: true }), f('body', 'Text', 'long', { req: true }), ICON, link('link', 'Link')], add: { title: '', body: '' } })], add: { type: 'offer', items: [{ title: '', body: '' }] }, summary: (b) => first((b.items || []).map((x) => x.title).join(', ')) },
    pair: {
      label: 'Side-by-side panels', icon: 'layout', group: 'Cards & panels', desc: 'Frosted panels side by side, each a title over rows (Eligibility and Documents).',
      fields: [CAPTION, f('panels', 'Panels', 'items', { item: 'Panel', fields: [f('title', 'Title', 'text'), ICON, f('lead', 'Line under the title', 'long'), f('paras', 'Paragraphs', 'lines', { item: 'Paragraph' }), f('items', 'Rows', 'items', { item: 'Row', min: 0, fields: [f('title', 'Row', 'text', { req: true }), f('text', 'Detail', 'long'), ICON, f('bullet', 'As a bullet', 'bool')], add: { title: '' } }), f('note', 'Note at the foot', 'long'), link('foot', 'Link at the foot')], add: { title: '', items: [{ title: '' }] } })],
      add: { type: 'pair', caption: '', panels: [{ title: '', items: [{ title: '' }] }, { title: '', items: [{ title: '' }] }] }, summary: (b) => (b.panels || []).map((x) => x.title).filter(Boolean).join(' · '),
    },
    dodont: {
      label: 'Do & Don’t', icon: 'compare', group: 'Cards & panels', desc: 'Two cards: the green Do side and the clay Don’t side.',
      fields: [f('layout', 'Layout', 'enum', { options: [['tab', 'Cards']], adv: true }), f('paired', 'Line up row by row', 'bool'), f('sides', 'Sides', 'items', { item: 'Side', fields: [f('kind', 'Side', 'enum', { req: true, options: [['do', 'Do (green)'], ['dont', 'Don’t (clay)']] }), f('title', 'Title', 'text', { req: true }), f('points', 'Points', 'items', { item: 'Point', fields: [f('title', 'Title', 'text'), f('body', 'Text', 'long', { req: true })], add: { body: '' } })], add: { kind: 'do', title: '', points: [{ body: '' }] } })],
      add: { type: 'dodont', layout: 'tab', sides: [{ kind: 'do', title: '', points: [{ body: '' }] }, { kind: 'dont', title: '', points: [{ body: '' }] }] }, summary: (b) => (b.sides || []).map((x) => x.title).join(' / '),
    },
    panels: { label: 'Panels', icon: 'grid', group: 'Cards & panels', desc: 'Frosted panels holding blocks, two across from desktop width.', fields: [f('items', 'Panels', 'items', { item: 'Panel', fields: [f('blocks', 'Blocks', 'blocks'), f('wide', 'Full width', 'bool')], add: { blocks: [{ type: 'prose', text: [''] }] } })], add: { type: 'panels', items: [{ blocks: [{ type: 'prose', text: [''] }] }] }, summary: (b) => count(b.items, 'panel') },
    switch: { label: 'Tabs', icon: 'layout', group: 'Cards & panels', desc: 'Views of one band under a segmented control, one shown at a time.', fields: [CAPTION, f('views', 'Tabs', 'items', { item: 'Tab', fields: [f('label', 'Tab name', 'text', { req: true }), f('blocks', 'Blocks', 'blocks')], add: { label: '', blocks: [] } }), f('fill', 'Tabs share the full width', 'bool')], add: { type: 'switch', caption: '', views: [{ label: 'First', blocks: [] }, { label: 'Second', blocks: [] }] }, summary: (b) => (b.views || []).map((x) => x.label).join(' | ') },
    steps: {
      label: 'Steps', icon: 'steps', group: 'Steps & timelines', desc: 'The journey on one thread; each step a line, or a title and its line.',
      fields: [f('items', 'Steps', 'items', { item: 'Step', step: true, fields: [f('title', 'Title', 'text', { req: true }), f('text', 'Text', 'long', { req: true })], add: { title: '', text: '' } }), f('connect', 'Connected layout: icons, one per step', 'icons'), f('large', 'Larger gold dots', 'bool'), photo('photo', 'Photo beside the steps')],
      add: { type: 'steps', items: [{ title: '', text: '' }] }, summary: (b) => `${count(b.items, 'step')} · ${first((b.items || []).map((x) => (typeof x === 'string' ? x : x.title)).join(', '), 70)}`,
    },
    stepper: { label: 'Step picker', icon: 'steps', group: 'Steps & timelines', desc: 'Step names to pick from, the chosen step’s text in a large panel.', fields: [CAPTION, f('items', 'Steps', 'items', { item: 'Step', fields: [f('title', 'Title', 'text', { req: true }), f('text', 'Text', 'long', { req: true })], add: { title: '', text: '' } })], add: { type: 'stepper', caption: '', items: [{ title: '', text: '' }] }, summary: (b) => count(b.items, 'step') },
    path: { label: 'How to apply', icon: 'steps', group: 'Steps & timelines', desc: 'Step n, a gold tick, the title and its line, in columns.', fields: [f('items', 'Steps', 'items', { item: 'Step', fields: [f('title', 'Title', 'text', { req: true }), f('text', 'Text', 'long', { req: true })], add: { title: '', text: '' } }), art('art', 'Art')], add: { type: 'path', items: [{ title: '', text: '' }] }, summary: (b) => first((b.items || []).map((x) => x.title).join(' → ')) },
    timeline: { label: 'Timeline', icon: 'clock', group: 'Steps & timelines', desc: 'Paragraphs pinned to stops on one line.', fields: [CAPTION, f('items', 'Stops', 'items', { item: 'Stop', fields: [f('title', 'Title', 'text'), f('text', 'Text', 'long', { req: true })], add: { text: '' } })], add: { type: 'timeline', caption: '', items: [{ text: '' }] }, summary: (b) => count(b.items, 'stop') },
    sums: { label: 'Sum cards', icon: 'braces', group: 'Figures', desc: 'Short sums, one card each: a title, the sum in a box, one line under it.', fields: [CAPTION, f('items', 'Cards', 'items', { item: 'Card', fields: [f('title', 'Title', 'text', { req: true }), f('sum', 'Sum, one line each', 'lines', { req: true, item: 'Line' }), f('note', 'Line under it', 'long', { req: true }), ICON], add: { title: '', sum: [''], note: '' } })], add: { type: 'sums', caption: '', items: [{ title: '', sum: [''], note: '' }] }, summary: (b) => first((b.items || []).map((x) => x.title).join(', ')) },
    meter: { label: 'Ratio bars', icon: 'stats', group: 'Figures', desc: 'Ratios drawn as bars against a whole.', fields: [CAPTION, f('whole', 'The whole', 'text', { req: true }), f('items', 'Bars', 'items', { item: 'Bar', fields: [f('label', 'Label', 'text', { req: true }), f('pct', 'Per cent', 'num', { req: true }), f('value', 'Value', 'text', { req: true }), f('aside', 'Aside', 'text', { req: true }), f('example', 'Example', 'long', { req: true })], add: { label: '', pct: 50, value: '', aside: '', example: '' } })], add: { type: 'meter', caption: '', whole: '', items: [{ label: '', pct: 50, value: '', aside: '', example: '' }] }, summary: (b) => count(b.items, 'bar') },
    stack: { label: 'Amount split bar', icon: 'stats', group: 'Figures', desc: 'One amount split into parts, drawn as a single bar.', fields: [CAPTION, f('parts', 'Parts', 'items', { item: 'Part', fields: [f('label', 'Label', 'text', { req: true }), f('amount', 'Amount', 'text', { req: true }), f('share', 'Share (per cent)', 'num', { req: true }), f('kind', 'Kind', 'enum', { req: true, options: [['used', 'Used'], ['free', 'Free'], ['rest', 'Rest']] })], add: { label: '', amount: '', share: 50, kind: 'used' } })], add: { type: 'stack', caption: '', parts: [{ label: '', amount: '', share: 50, kind: 'used' }] }, summary: (b) => count(b.parts, 'part') },
    verdicts: { label: 'Qualifies or not', icon: 'check', group: 'Lists & tables', desc: 'What qualifies and what does not, side by side.', fields: [CAPTION, f('yes', 'Word for yes', 'text', { req: true }), f('no', 'Word for no', 'text', { req: true }), f('items', 'Items', 'items', { item: 'Item', fields: [f('name', 'Name', 'text', { req: true }), f('ok', 'Qualifies', 'bool'), f('note', 'Note', 'long', { req: true })], add: { name: '', ok: true, note: '' } })], add: { type: 'verdicts', caption: '', yes: 'Qualifies', no: 'Does not qualify', items: [{ name: '', ok: true, note: '' }] }, summary: (b) => count(b.items, 'item') },
    risks: {
      label: 'Risks', icon: 'alert', group: 'Questions & help', desc: 'Risks, each with the step that keeps it in hand, or two lists.',
      fields: [CAPTION, f('risksTitle', 'Risks heading', 'text'), titled('Risk', { key: 'risks', label: 'Risks' }), f('tipsTitle', 'Tips heading', 'text'), titled('Tip', { key: 'tips', label: 'Tips, one per risk' }), f('practicesTitle', 'Good practice heading', 'text'), titled('Practice', { key: 'practices', label: 'Good practices' })],
      add: { type: 'risks', caption: '', risks: [{ title: '', body: '' }] }, summary: (b) => `${count(b.risks, 'risk')}${b.practices ? ' · ' + count(b.practices, 'practice') : ''}`,
    },
    'risks-index': { label: 'Risks index', icon: 'alert', group: 'Questions & help', desc: 'Risks and margin calls as an index.', fields: [CAPTION, titled('Entry', { label: 'Entries' })], add: { type: 'risks-index', caption: '', items: [{ title: '', body: '' }] }, summary: (b) => count(b.items, 'entry', 'entries') },
    faq: {
      label: 'FAQs', icon: 'faq', group: 'Questions & help', desc: 'Questions and answers. The website shows the first six, and they go into its FAQ structured data.',
      fields: [f('items', 'Questions', 'items', { item: 'Question', fields: [f('q', 'Question', 'text', { req: true }), f('a', 'Answer', 'long', { req: true })], add: { q: '', a: '' } })],
      add: { type: 'faq', items: [{ q: '', a: '' }] }, summary: (b) => `${count(b.items, 'question')} · ${first(((b.items || [])[0] || {}).q, 60)}`,
    },
    contact: { label: 'Contact details', icon: 'phone', group: 'Questions & help', desc: 'Ways to reach us: a label over each value, a link where it has one.', fields: [f('items', 'Details', 'items', { item: 'Detail', fields: [f('l', 'Label', 'text', { req: true }), f('v', 'Value', 'text', { req: true }), f('href', 'Link', 'href')], add: { l: '', v: '' } })], add: { type: 'contact', items: [{ l: '', v: '' }] }, summary: (b) => (b.items || []).map((x) => x.v).join(' · ') },
    cta: {
      label: 'Button', icon: 'cta', group: 'Actions & media', desc: 'A call to action, centred under the band’s content.',
      fields: [f('label', 'Button words', 'text', { req: true }), f('href', 'Goes to', 'href', { req: true, help: 'A page (/contact-us), the page’s form (#key-start) or a full https:// address.' }), f('primary', 'Brand (gold) button', 'bool'), f('start', 'At the start of the line, not centred', 'bool'), f('name', 'Words read after it by screen readers', 'text')],
      add: { type: 'cta', label: 'Apply Now', href: '#', primary: true }, summary: (b) => `${b.label || ''} → ${b.href || ''}`,
    },
    photo: { label: 'Photo', icon: 'image', group: 'Actions & media', desc: 'A photo from the website’s photo folder.', fields: [photo('photo', 'Photo', { req: true })], add: { type: 'photo', photo: { name: '', alt: '', shape: 'arch' } }, summary: (b) => ((b.photo || {}).name || '') },
    'calc-sentence': {
      label: 'Calculator', icon: 'component', group: 'Calculator', desc: 'The website’s own loan calculator. It is built by developers; here you set its starting values, words and options.',
      fields: [f('holding', 'What is pledged', 'enum', { options: [['funds', 'Mutual funds'], ['shares', 'Shares'], ['securities', 'Securities']] }), f('value', 'Starting holding value (₹)', 'num'), f('loan', 'Starting loan (₹)', 'num'), f('ltv', 'Loan-to-value (%)', 'num'), f('gainLabel', 'Name of the gain', 'text'), f('gainOnPortfolio', 'Gain on the whole portfolio, less interest', 'bool'), link('cta', 'Button under it'), f('split', 'As the two-card form', 'bool'), f('plan', 'Inputs as Investment Details and Borrowing Plan', 'bool'), f('brief', 'Compact version', 'bool'), f('noHead', 'No heading on the inputs card', 'bool'), f('exact', 'Adds the exact-limit tab', 'bool', { adv: true }), f('first', 'Tab shown first', 'enum', { options: [['', '—'], ['exact', 'Exact'], ['estimate', 'Estimate']], adv: true }), f('xirr', 'XIRR (%)', 'num', { adv: true })],
      add: { type: 'calc-sentence', holding: 'funds' }, summary: (b) => `Calculator · ${b.holding || 'funds'}${b.value ? ' · from ' + b.value : ''}`,
    },
    /* Review layouts: a block that offers the team several designs of the same content.
       Kept as they are; their content is edited here like any other. */
    'how-options': { label: 'How it works (review layouts)', icon: 'steps', group: 'Review layouts', review: true, desc: 'How it works, with layouts to choose between.', fields: [current, f('items', 'Steps', 'items', { item: 'Step', fields: [f('title', 'Title', 'text', { req: true }), f('text', 'Text', 'long', { req: true })], add: { title: '', text: '' } }), f('summary', 'Summary line', 'long', { req: true }), ICONS('Icons, one per step')], summary: (b) => count(b.items, 'step') },
    'charges-options': { label: 'Charges (review layouts)', icon: 'table', group: 'Review layouts', review: true, desc: 'Interest and charges, in the order a loan meets them.', fields: [current, CAPTION, f('items', 'Charges', 'items', { item: 'Charge', fields: [f('stage', 'Stage', 'text', { req: true }), f('label', 'Charge', 'text', { req: true }), f('figure', 'Figure', 'text', { req: true }), f('detail', 'Detail', 'long', { req: true }), f('note', 'Note', 'text')], add: { stage: '', label: '', figure: '', detail: '' } }), f('rateNote', 'Rate note', 'group', { req: true, fields: [f('label', 'Label', 'text', { req: true }), f('text', 'Text', 'long', { req: true })] }), f('also', 'See also', 'group', { req: true, fields: [f('text', 'Text', 'text'), f('label', 'Link text', 'text', { req: true }), f('href', 'Goes to', 'href', { req: true })] })], summary: (b) => count(b.items, 'charge') },
    'ltv-options': { label: 'Loan-to-value (review layouts)', icon: 'stats', group: 'Review layouts', review: true, desc: 'How much can be borrowed against a holding, worked through.', fields: [current, f('intro', 'Paragraphs', 'lines', { item: 'Paragraph' }), f('holding', 'Holding', 'group', { req: true, fields: [f('amount', 'Amount (₹)', 'num', { req: true }), f('words', 'In words', 'text', { req: true })] }), f('pledged', 'Pledged', 'group', { fields: [f('amount', 'Amount (₹)', 'num', { req: true }), f('words', 'In words', 'text', { req: true })], add: { amount: 0, words: '' } }), f('drawn', 'Drawn', 'group', { req: true, fields: [f('amount', 'Amount (₹)', 'num', { req: true }), f('words', 'In words', 'text', { req: true })] }), f('kinds', 'Kinds', 'items', { item: 'Kind', fields: [f('label', 'Label', 'text', { req: true }), f('pct', 'Per cent', 'num', { req: true }), f('limit', 'Limit', 'text', { req: true })], add: { label: '', pct: 0, limit: '' } }), f('steps', 'Working', 'items', { item: 'Line', fields: [f('label', 'Label', 'text', { req: true }), f('figure', 'Figure', 'text', { req: true })], add: { label: '', figure: '' } }), f('tip', 'Tip', 'group', { fields: [f('label', 'Label', 'text', { req: true }), f('text', 'Text', 'long', { req: true })], add: { label: 'Tip', text: '' } })], summary: (b) => count(b.kinds, 'kind') },
    'benefits-options': { label: 'Benefits (review layouts)', icon: 'cards', group: 'Review layouts', review: true, desc: 'The benefits, with layouts to choose between.', fields: [current, f('items', 'Benefits', 'items', { item: 'Benefit', fields: [f('title', 'Title', 'text', { req: true }), f('body', 'Text', 'long', { req: true }), ICON, f('wide', 'Two cells wide', 'bool'), f('deskAt', 'Place on desktop (1 is first)', 'num')], add: { title: '', body: '' } }), f('top', 'Each line under its name', 'bool')], summary: (b) => `${count(b.items, 'benefit')} · ${first((b.items || []).map((x) => x.title).join(', '), 60)}` },
    'apply-options': { label: 'Eligibility & documents (review layouts)', icon: 'list', group: 'Review layouts', review: true, desc: 'Who can apply and the documents needed.', fields: [current, f('you', 'Who can apply', 'group', { req: true, fields: [f('title', 'Title', 'text', { req: true }), f('items', 'Criteria', 'lines', { req: true, item: 'Criterion' }), f('details', 'A line under each, in order', 'lines', { item: 'Line' }), ICONS('Icons, one per criterion')] }), f('docs', 'Documents', 'group', { req: true, fields: [f('title', 'Title', 'text'), CAPTION, f('head', 'Column headings', 'tuple', { labels: ['First column', 'Second column'], req: true }), f('rows', 'Documents', 'pairs', { req: true, labels: ['Document', 'Details'] }), ICONS()] }), f('note', 'Note', 'group', { req: true, fields: [f('label', 'Label', 'text', { req: true }), f('text', 'Text', 'long', { req: true })] })], summary: (b) => `${count((b.you || {}).items, 'criterion', 'criteria')} · ${count((b.docs || {}).rows, 'document')}` },
    'elig-options': { label: 'Eligibility (review layouts)', icon: 'list', group: 'Review layouts', review: true, desc: 'Eligibility groups, figures and what is not accepted.', fields: [current, f('groups', 'Groups', 'items', { item: 'Group', fields: [f('title', 'Title', 'text', { req: true }), f('items', 'Items', 'lines', { req: true, item: 'Item' })], add: { title: '', items: [''] } }), f('figures', 'Figures', 'items', { item: 'Figure', fields: [f('figure', 'Figure', 'text', { req: true }), f('label', 'Label', 'text', { req: true }), f('replaces', 'The list item it stands for', 'text', { req: true })], add: { figure: '', label: '', replaces: '' } }), f('not', 'Not accepted', 'group', { req: true, fields: [f('label', 'Label', 'text', { req: true }), f('items', 'Items', 'lines', { req: true, item: 'Item' }), f('text', 'As a sentence', 'long', { req: true }), f('also', 'Also', 'text')] })], summary: (b) => count(b.groups, 'group') },
  };
  P.GROUPS = ['Text', 'Lists & tables', 'Cards & panels', 'Steps & timelines', 'Figures', 'Questions & help', 'Actions & media', 'Calculator'];
  P.blockLabel = (b) => ((b && P.BLOCKS[b.type]) || { label: b && b.type ? `Unknown block “${b.type}”` : 'Block' }).label;
  P.blockSummary = (b) => { const def = b && P.BLOCKS[b.type]; try { return def && def.summary ? def.summary(b) || '' : ''; } catch (e) { return ''; } };
  P.newBlock = (type, page) => {
    const def = P.BLOCKS[type];
    const b = U().clone(def.add || { type });
    if (type === 'cta' && page && page.slug) b.href = `#${page.slug}-start`;
    return b;
  };

  const PART_FIELDS = [f('title', 'Heading', 'long', { req: true }), f('lead', 'Lead', 'long'), f('label', 'Tab name', 'text'), f('fold', 'Behind a disclosure named', 'text'), f('blocks', 'Blocks', 'blocks'), f('more', 'Read more', 'group', { fields: [f('label', 'Link words', 'text', { req: true }), f('blocks', 'Blocks', 'blocks')], add: { label: 'Read more', blocks: [] } }), f('hideTitle', 'Heading for screen readers only', 'bool')];
  P.SECTION_FIELDS = [
    f('title', 'Heading (H2)', 'long', { req: true }),
    f('nav', 'Name on the section rail', 'text', { help: 'The short name in the page’s floating rail. Leave empty to keep this band off the rail.' }),
    f('tone', 'Background', 'enum', { req: true, options: [['light', 'Light'], ['dark', 'Dark']] }),
    f('lead', 'Lead', 'long', { help: 'Under the heading. A new line starts a new paragraph.' }),
    f('leadMark', 'Phrases in the lead to highlight', 'textlist'),
    f('blocks', 'Content', 'blocks'),
    f('aside', 'Beside the heading', 'blocks', { help: 'Blocks set under the lead, in the heading’s column on desktop.' }),
    f('parts', 'Sub-sections', 'items', { item: 'Sub-section', fields: PART_FIELDS, add: { title: '', blocks: [{ type: 'prose', text: [''] }] } }),
    f('panels', 'Views under a switch', 'items', { item: 'View', fields: PART_FIELDS, add: { title: '', blocks: [] }, adv: true }),
    f('subs', 'Sections inside this band', 'items', { item: 'Inner section', fields: [f('id', 'Anchor', 'anchor', { req: true }), f('title', 'Heading', 'long', { req: true }), f('nav', 'Name on the section rail', 'text'), f('lead', 'Lead', 'long'), f('blocks', 'Blocks', 'blocks'), f('aside', 'Beside the heading', 'blocks')], add: { id: '', title: '', blocks: [] }, adv: true }),
    f('after', 'After the sub-sections', 'blocks', { adv: true }),
    f('seeAlso', 'See-also line', 'group', { fields: [f('text', 'Text', 'text', { req: true }), f('label', 'Link text', 'text', { req: true }), f('href', 'Goes to', 'href', { req: true })], add: { text: '', label: '', href: '' } }),
    f('split', 'Heading beside the content on desktop', 'enum', { options: [['', 'No: above it'], ['start', 'Yes: on the left']] }),
    f('spark', 'Spark mark on the heading (at most three a page)', 'bool'),
    f('text', 'Text only: centred type, no panels or icons', 'bool', { adv: true }),
    f('leadLine', 'First lead paragraph on one line where it fits', 'bool', { adv: true }),
    f('snugHead', 'Heading paragraphs closer together', 'bool', { adv: true }),
    f('hideTitle', 'Heading for screen readers only', 'bool', { adv: true }),
    f('asideDesk', 'Beside-the-heading blocks on desktop only', 'bool', { adv: true }),
    f('id', 'Anchor', 'anchor', { req: true, help: 'The section’s address on the page (#key-anchor). Links and the page’s styling use it, so it is fixed once published.' }),
  ];
  P.HERO_FIELDS = [
    f('title', 'Page heading (H1)', 'long', { req: true, help: 'A new line is a line break on the website.' }),
    f('sub', 'Line under the heading', 'text'),
    f('lead', 'Lead', 'long', { req: true }),
    f('claims', 'Claims, ruled under the lead', 'lines', { item: 'Claim' }),
    f('hideClaims', 'Keep the claims but do not show them', 'bool'),
    f('stats', 'Figures', 'items', { item: 'Figure', min: 0, fields: [f('v', 'Figure', 'text', { req: true }), f('l', 'Label', 'text', { req: true }), f('mark', 'In brand gold (ours, in a comparison)', 'bool')], add: { v: '', l: '' } }),
    link('cta', 'Main button', { help: 'A link to the page’s own form (#key-start) goes to the closing band’s form.' }),
    link('secondary', 'Second, quieter button'),
    f('status', 'Status line in place of the button', 'text', { help: 'For example “Opening soon”.' }),
    f('form', 'Mobile-number entry in place of the buttons', 'bool'),
    f('formButton', 'Its button words', 'text', { placeholder: 'Check Eligibility' }),
    f('leadForm', 'Lead form on the right (name, mobile with code, email, amount)', 'bool'),
    photo('photo', 'Photo (kept with the page)', { adv: true, help: 'The website’s heroes do not draw this photo at present; it stays with the page.' }),
    art('formPhoto', 'Photo for the review layouts (kept with the page)', { adv: true, help: 'Not drawn by the website at present.' }),
    f('tabCards', 'Products in the hero (hub)', 'group', { adv: true, fields: [f('title', 'Title (screen readers and search)', 'text'), f('sides', 'Products', 'items', { item: 'Product', fields: [f('kind', 'Side', 'enum', { req: true, options: [['do', 'Green'], ['dont', 'Clay']] }), f('title', 'Name', 'text', { req: true }), f('tag', 'Tag (for example Upcoming)', 'text'), f('points', 'Points', 'items', { item: 'Point', fields: [f('title', 'Title', 'text'), f('body', 'Text', 'long', { req: true })], add: { body: '' } }), link('link', 'Link')], add: { kind: 'do', title: '', points: [{ body: '' }] } })], add: { sides: [] } }),
    f('hub', 'Hub hero: the copy beside the products', 'bool', { adv: true }),
    f('options', 'The Horizon hero', 'bool', { adv: true, help: 'The heading and lead (or their “horizon” versions below) over the dusk photo, with the mobile-number form. Claims, figures and buttons are not shown with it.' }),
    f('layoutTitles', 'Headline per hero layout', 'map', { adv: true, help: 'With the Horizon hero, its “horizon” entry is the heading shown.' }),
    f('layoutLeads', 'Lead per hero layout', 'map', { adv: true, help: 'With the Horizon hero, its “horizon” entry is the lead shown.' }),
    f('alt', 'Revised version for review', 'group', { adv: true, fields: [f('lead', 'Lead', 'long', { req: true })], add: { lead: '' } }),
  ];
  P.APPLY_FIELDS = [
    f('title', 'Heading', 'long', { req: true }),
    f('lead', 'Lead', 'long', { req: true }),
    f('tone', 'Background', 'enum', { req: true, options: [['light', 'Light'], ['dark', 'Dark']] }),
    f('name', 'The form asks for a full name too', 'bool'),
    f('agree', 'Consent line (By continuing…)', 'long'),
    f('button', 'Button words', 'text', { placeholder: 'Check Eligibility' }),
    f('id', 'Anchor', 'anchor', { req: true, help: 'Fixed: every Apply Now on the page leads to it.' }),
  ];
  P.SETTINGS_FIELDS = [
    f('crumbs', 'Breadcrumb trail above the heading', 'items', { item: 'Crumb', min: 0, fields: [f('label', 'Name', 'text', { req: true }), f('href', 'Goes to', 'href', { req: true })], add: { label: '', href: '/' }, help: 'The pages this one sits under. Empty: Home.' }),
    f('crumbName', 'What the breadcrumb calls this page', 'text', { help: 'Leave empty to use the page name.' }),
    f('loan', 'Product details for search engines', 'group', { help: 'Adds the FinancialProduct, LoanOrCredit and FAQ structured data. Leave out on calculator pages.', fields: [f('product', 'Product name', 'text', { req: true }), f('collateral', 'What is pledged', 'text', { req: true })], add: { product: '', collateral: '' } }),
    f('footnote', 'Footnote at the foot of the page', 'long'),
    f('soon', 'Not open yet: no way to apply', 'bool'),
    f('noClose', 'No closing band (the hero holds the form)', 'bool'),
    f('slug', 'Page key', 'pagekey', { req: true, help: 'Starts every anchor on the page (#key-start); the website styles some pages by it. Fixed once published.' }),
  ];

  /* Whether a field must be there comes from the website's rules, never set by hand: a required
     field emptied in the editor stays (and the checks say it is empty); an optional one emptied
     is taken out. -> the fields the rules do not know, for the tests */
  P.syncRequired = () => {
    const unknown = [];
    const walk = (fields, rule, where) => {
      if (!isObj(rule)) return;
      fields.forEach((fd) => {
        const has = fd.key in rule;
        const r = has ? rule[fd.key] : rule[fd.key + '?'];
        if (r === undefined) { unknown.push(`${where}.${fd.key}`); return; }
        fd.req = has;
        if (fd.kind === 'items' && Array.isArray(r)) walk(fd.fields || [], r[0] === '*' ? r[1] : r[0], `${where}.${fd.key}[]`);
        if (fd.kind === 'group') walk(fd.fields || [], r, `${where}.${fd.key}`);
      });
    };
    Object.entries(P.BLOCKS).forEach(([type, def]) => walk(def.fields, P.RULES[type], type));
    walk(P.HERO_FIELDS, P.PAGE_RULE.hero, 'hero');
    walk(P.SECTION_FIELDS, P.PAGE_RULE.sections[0], 'section');
    walk(P.APPLY_FIELDS, P.PAGE_RULE['apply?'], 'apply');
    walk(P.SETTINGS_FIELDS, P.PAGE_RULE, 'page');
    return unknown;
  };
  P.syncRequired();

  /* A field the catalogue does not name, in words: bodyPhone -> "Body phone" */
  P.humanKey = (k) => {
    const s = String(k).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
  };

  /* Where a path is, in words: "Benefits › Cards › Card 3 › Text" */
  P.where = (page, path) => {
    const out = [];
    let val = page;
    let spec = null;
    for (let i = 0; i < path.length; i++) {
      const k = path[i];
      const parent = val;
      val = val == null ? undefined : val[k];
      if (i === 0) {
        if (k === 'sections') continue;
        if (k === 'hero') { out.push('Hero'); spec = { kind: 'group', fields: P.HERO_FIELDS }; continue; }
        if (k === 'apply') { out.push('Closing band'); spec = { kind: 'group', fields: P.APPLY_FIELDS }; continue; }
        if (k === 'meta') { out.push('Search appearance'); spec = null; continue; }
        if (k === 'name') { out.push('Page name'); continue; }
        const s = P.SETTINGS_FIELDS.find((x) => x.key === k);
        out.push('Page settings', s ? s.label : k);
        spec = s || null;
        continue;
      }
      if (i === 1 && path[0] === 'sections') {
        out.push(`“${U().truncate(String((val && val.title) || `Section ${+k + 1}`).replace(/\s+/g, ' '), 40)}”`);
        spec = { kind: 'group', fields: P.SECTION_FIELDS };
        continue;
      }
      if (spec && spec.kind === 'blocks') {
        const def = val && P.BLOCKS[val.type];
        const same = (parent || []).filter((b) => b && val && b.type === val.type).length > 1;
        out.push(`${P.blockLabel(val)}${same ? ` ${(parent || []).filter((b, j) => b && b.type === val.type && j <= k).length}` : ''}`);
        spec = def ? { kind: 'group', fields: def.fields } : null;
        continue;
      }
      if (spec && spec.kind === 'items') { out.push(`${spec.item || 'Item'} ${+k + 1}`); spec = { kind: 'group', fields: spec.fields }; continue; }
      if (spec && (spec.kind === 'lines' || spec.kind === 'icons')) { out.push(`${spec.item || 'Item'} ${+k + 1}`); spec = null; continue; }
      if (spec && (spec.kind === 'rows' || spec.kind === 'pairs')) { out.push(`Row ${+k + 1}`); spec = { kind: 'row', labels: spec.labels }; continue; }
      if (spec && (spec.kind === 'row' || spec.kind === 'tuple')) { out.push((spec.labels || [])[k] || `Cell ${+k + 1}`); spec = null; continue; }
      const fs = spec && spec.fields;
      const fsp = fs && fs.find((x) => x.key === k);
      // a section's main content goes without saying: “Benefits › Cards”, not “Benefits › Content › Cards”
      if (!(fsp && fsp.key === 'blocks' && fsp.label === 'Content')) out.push(fsp ? fsp.label : typeof k === 'number' || /^\d+$/.test(k) ? `Item ${+k + 1}` : P.humanKey(k));
      spec = fsp || (Array.isArray(val) ? { kind: val.length && val[0] && typeof val[0] === 'object' && val[0].type ? 'blocks' : 'items' } : null);
    }
    return out.join(' › ') || 'Page';
  };

  /* ------------------------------------------------------------------ */
  /* An item <-> the page the website reads                               */
  /* ------------------------------------------------------------------ */
  const deepVars = (v) => {
    if (typeof v === 'string') return v.includes('{{') ? R().renderVars(v) : v;
    if (Array.isArray(v)) return v.map(deepVars);
    if (isObj(v)) { const o = {}; Object.keys(v).forEach((k) => { o[k] = deepVars(v[k]); }); return o; }
    return v;
  };
  const clean = (s) => R().renderVars(String(s || '')).trim();
  /* The page as the website gets it: the studio's title and SEO box written into the
     page's own name, meta and noindex (where they already stand, so the order of its
     fields never moves), variables filled in. */
  P.compose = (snap) => {
    const page = U().clone(snap.page || {});
    const seo = snap.seo || {};
    page.name = clean(snap.title);
    page.meta = Object.assign(page.meta || {}, { title: clean(seo.title), description: clean(seo.description) });
    if (seo.index === false) page.noindex = true;
    else delete page.noindex;
    return deepVars(page);
  };

  P.liveItems = () => S().state.content
    .map((c) => (C.website && C.website.asLive ? C.website.asLive(c) : c)) // an item being published counts as live in the export
    .filter((c) => c.type === 'product' && c.live)
    .map((c) => ({ c, s: R().versionSnap(c, c.live.v) || c }))
    .sort((a, b) => String(a.c.id).localeCompare(String(b.c.id)));

  /* -> { pages: [{ path, page, cms }], errors: [string] } from live versions only */
  P.buildExport = () => {
    const errors = [];
    const pages = P.liveItems().map(({ c, s }) => {
      const page = P.compose(s);
      const path = '/' + s.slug;
      P.validate(page).slice(0, 5).forEach((x) => errors.push(`Product page ${path}: ${P.where(page, x.path)} ${x.msg}`));
      return { path, page, cms: { id: c.id, version: c.live.v, publishedAt: c.live.at } };
    });
    const seen = new Set(pages.map((p) => p.path));
    P.PROTECTED.forEach((p) => { if (!seen.has(p)) errors.push(`Product page ${p} is not live: the website’s menus link to it, so the website will not build without it`); });
    return { pages, errors };
  };

  /* ------------------------------------------------------------------ */
  /* Checks (the Checks box; errors stop review, approval and publishing) */
  /* ------------------------------------------------------------------ */
  P.isProtected = (it) => !!it && it.type === 'product' && (!!it.protected || P.PROTECTED.includes('/' + ((it.live && (R().versionSnap(it, it.live.v) || {}).slug) || it.slug)));
  P.checks = (it) => {
    const st = S().state.settings;
    const out = [];
    const add = (key, level, label, detail = '', path = null) => out.push({ key, level, label, detail, path });
    const page = it.page || {};
    if (!String(it.title || '').trim()) add('title', 'error', 'Page name is missing', 'The product’s name: breadcrumbs and search results use it.');
    else add('title', 'ok', 'Page name set');

    const slugIss = R().slugIssues(it);
    if (slugIss.length) slugIss.forEach((s) => add('slug', s.level, s.label, s.detail));
    else add('slug', 'ok', 'Web address is valid', R().pathOf(it));

    const seoT = clean((it.seo || {}).title);
    const desc = clean((it.seo || {}).description);
    if (!seoT) add('seo-title', 'error', 'SEO title is missing', 'The website needs it for the browser tab and search results.');
    else if (seoT.length < st.seoTitleMin || seoT.length > st.seoTitleMax) add('seo-title', 'warn', `SEO title is ${seoT.length} characters`, `Aim for ${st.seoTitleMin}–${st.seoTitleMax}.`);
    else add('seo-title', 'ok', `SEO title · ${seoT.length} characters`);
    if (!desc) add('meta', 'error', 'Meta description is missing', 'The website needs it for search results and the page’s structured data.');
    else if (desc.length < st.metaMin || desc.length > st.metaMax) add('meta', 'warn', `Meta description is ${desc.length} characters`, `Aim for ${st.metaMin}–${st.metaMax}.`);
    else add('meta', 'ok', `Meta description · ${desc.length} characters`);
    if ((it.seo || {}).index === false) add('robots', 'warn', 'Hidden from search (noindex)', 'The page is left out of the XML sitemap.');

    // the website's own rules, on the page as it would be sent
    const composed = P.compose(it);
    const probs = P.validate(composed).filter((x) => !['name', 'meta'].includes(x.path[0]));
    if (probs.length) {
      probs.slice(0, 8).forEach((x, i) => add('site-' + i, 'error', `${P.where(composed, x.path)} ${x.msg}`, '', x.path));
      if (probs.length > 8) add('site-more', 'error', `${probs.length - 8} more problems on the page`, 'Fix the ones above first; the rest are listed after.');
    } else {
      const n = (page.sections || []).length;
      add('site', 'ok', `Website: ready · hero and ${U().plural(n, 'section')}`);
    }

    // FAQs: the website shows six
    let faqs = 0;
    P.eachBlock(page, (b, path) => { if (b.type === 'faq' && (b.items || []).length > 6 && faqs++ === 0) add('faq-6', 'warn', `${P.where(page, path)} has ${b.items.length} questions`, 'The website shows the first six; the rest stay out of the page and its FAQ structured data.', path); });

    const links = P.links(it);
    const issues = links.map((l) => Object.assign({}, l, l.anchorMissing ? { level: 'warn', msg: 'No section with this anchor on the page' } : R().checkLink(l.url))).filter((l) => l.level !== 'ok');
    const errs = issues.filter((l) => l.level === 'error');
    const warns = issues.filter((l) => l.level === 'warn');
    if (errs.length) add('links', 'error', `${U().plural(errs.length, 'link')} must be fixed`, errs.map((l) => `${l.msg}: ${l.url} (${l.where})`).join(' · '));
    if (warns.length) add('links-w', 'warn', `${U().plural(warns.length, 'link')} to check`, warns.map((l) => `${l.msg}: ${l.url} (${l.where})`).join(' · '));
    if (!issues.length) add('links', 'ok', links.length ? `${U().plural(links.length, 'link')} look fine` : 'No links to check');

    const unknownVars = [...new Set(R().varTokens(R().itemText(it)).filter((k) => !S().variable(k)))];
    if (unknownVars.length) add('vars', 'error', 'Unknown variables', unknownVars.map((k) => `{{${k}}}`).join(', '));
    if (C.sanitize.hasUnsafe(JSON.stringify(page))) add('unsafe', 'error', 'Unsafe code found', 'Scripts, event handlers or javascript: links are not allowed in page text.');

    const order = { error: 0, warn: 1, ok: 2 };
    return out.sort((a, b) => order[a.level] - order[b.level]);
  };

  /* ------------------------------------------------------------------ */
  /* Walking a page                                                       */
  /* ------------------------------------------------------------------ */
  /* Calls fn(block, path) for every block, however deep */
  P.eachBlock = (page, fn) => {
    const walk = (v, path) => {
      if (Array.isArray(v)) v.forEach((x, i) => walk(x, path.concat(i)));
      else if (isObj(v)) {
        if (typeof v.type === 'string' && P.RULES[v.type] !== undefined) fn(v, path);
        Object.keys(v).forEach((k) => { if (k !== 'type') walk(v[k], path.concat(k)); });
      }
    };
    walk(page, []);
  };
  /* Every link on a page: { url, text, where, path } */
  P.links = (it) => {
    const page = it.page || {};
    const out = [];
    const walk = (v, path) => {
      if (Array.isArray(v)) v.forEach((x, i) => walk(x, path.concat(i)));
      else if (isObj(v)) {
        if (typeof v.href === 'string') out.push({ url: v.href, text: v.label || v.v || '', where: P.where(page, path), path });
        Object.keys(v).forEach((k) => { if (k !== 'href') walk(v[k], path.concat(k)); });
      }
    };
    walk(page, []);
    // a #anchor on the page itself is fine when the page has it
    const anchors = new Set(['start']);
    (page.sections || []).forEach((s) => { anchors.add(s.id); (s.subs || []).forEach((u) => anchors.add(u.id)); });
    return out.map((l) => {
      const m = /^#(.+)$/.exec(l.url);
      if (m && page.slug && m[1].startsWith(page.slug + '-') && !anchors.has(m[1].slice(page.slug.length + 1))) return Object.assign(l, { url: l.url, anchorMissing: true });
      return l;
    });
  };
  /* Every text a visitor reads on a page, for Find and replace: [{ path, text }].
     Names the website reads as settings (anchors, styles, icons, file names, links) are left out. */
  const SETTING_KEYS = new Set(['type', 'slug', 'id', 'variant', 'tone', 'kind', 'shape', 'layout', 'look', 'split', 'holding', 'first', 'icon', 'icons', 'connect', 'href', 'section', 'version', 'replaces', 'hides', 'layoutStart', 'current']);
  P.texts = (page) => {
    const out = [];
    const walk = (v, path, key) => {
      if (typeof v === 'string') { if (v.trim()) out.push({ path, text: v }); return; }
      if (Array.isArray(v)) { v.forEach((x, i) => walk(x, path.concat(i), key)); return; }
      if (!isObj(v)) return;
      const isPhoto = typeof v.name === 'string' && 'alt' in v;
      Object.keys(v).forEach((k) => {
        if (SETTING_KEYS.has(k) || (isPhoto && k === 'name') || (path.length === 0 && ['name', 'meta'].includes(k))) return;
        walk(v[k], path.concat(k), k);
      });
    };
    walk(page, [], '');
    return out;
  };

  /* ------------------------------------------------------------------ */
  /* Comparing two versions                                               */
  /* ------------------------------------------------------------------ */
  /* -> [{ path, where, kind: 'changed'|'added'|'removed'|'moved', before, after }] in page order */
  P.diff = (a, b) => {
    const out = [];
    const show = (v) => (v === undefined ? '' : typeof v === 'string' ? v : Array.isArray(v) && v.every((x) => typeof x === 'string') ? v.join(' · ') : isObj(v) && v.type ? `${P.blockLabel(v)}: ${P.blockSummary(v)}` : isObj(v) && (v.title || v.q || v.label) ? String(v.title || v.q || v.label) : JSON.stringify(v));
    const key = (x) => (isObj(x) ? x.id || (x.type ? x.type + ':' + JSON.stringify(x).slice(0, 120) : JSON.stringify(x).slice(0, 160)) : JSON.stringify(x));
    const walk = (x, y, path, page) => {
      if (JSON.stringify(x) === JSON.stringify(y)) return;
      if (Array.isArray(x) && Array.isArray(y)) {
        // sections match by anchor; other lists by position, with moves noticed
        const byId = x.concat(y).every((v) => isObj(v) && typeof v.id === 'string');
        if (byId) {
          const ya = y.map((v) => v.id), xa = x.map((v) => v.id);
          x.forEach((v, i) => { const j = ya.indexOf(v.id); if (j < 0) out.push({ path: path.concat(i), where: P.where(page.a, path.concat(i)), kind: 'removed', before: show(v.title || v) }); });
          y.forEach((v, j) => {
            const i = xa.indexOf(v.id);
            if (i < 0) out.push({ path: path.concat(j), where: P.where(page.b, path.concat(j)), kind: 'added', after: show(v.title || v) });
            else { if (i !== j && xa.filter((id) => ya.includes(id)).indexOf(v.id) !== ya.filter((id) => xa.includes(id)).indexOf(v.id)) out.push({ path: path.concat(j), where: P.where(page.b, path.concat(j)), kind: 'moved', before: `position ${i + 1}`, after: `position ${j + 1}` }); walk(x[i], v, path.concat(j), page); }
          });
          return;
        }
        const xk = x.map(key), yk = y.map(key);
        if (x.length !== y.length && xk.join('\n') !== yk.join('\n')) {
          // an item added or taken out: line the rest up by content
          let i = 0, j = 0;
          while (i < x.length || j < y.length) {
            if (i < x.length && j < y.length && JSON.stringify(x[i]) === JSON.stringify(y[j])) { i++; j++; continue; }
            if (j < y.length && !x.slice(i).some((v) => JSON.stringify(v) === JSON.stringify(y[j])) && (x.length - i) < (y.length - j)) { out.push({ path: path.concat(j), where: P.where(page.b, path.concat(j)), kind: 'added', after: show(y[j]) }); j++; continue; }
            if (i < x.length && !y.slice(j).some((v) => JSON.stringify(v) === JSON.stringify(x[i])) && (x.length - i) > (y.length - j)) { out.push({ path: path.concat(i), where: P.where(page.a, path.concat(i)), kind: 'removed', before: show(x[i]) }); i++; continue; }
            if (i < x.length && j < y.length) { walk(x[i], y[j], path.concat(j), page); i++; j++; continue; }
            if (j < y.length) { out.push({ path: path.concat(j), where: P.where(page.b, path.concat(j)), kind: 'added', after: show(y[j]) }); j++; }
            else { out.push({ path: path.concat(i), where: P.where(page.a, path.concat(i)), kind: 'removed', before: show(x[i]) }); i++; }
          }
          return;
        }
        for (let i = 0; i < Math.max(x.length, y.length); i++) walk(x[i], y[i], path.concat(i), page);
        return;
      }
      if (isObj(x) && isObj(y) && x.type === y.type) {
        new Set([...Object.keys(x), ...Object.keys(y)]).forEach((k) => walk(x[k], y[k], path.concat(k), page));
        return;
      }
      const kind = x === undefined ? 'added' : y === undefined ? 'removed' : 'changed';
      out.push({ path, where: P.where(kind === 'removed' ? page.a : page.b, path), kind, before: show(x), after: show(y) });
    };
    walk(a || {}, b || {}, [], { a: a || {}, b: b || {} });
    return out;
  };
  /* The whole item: name, address, SEO and the page */
  P.diffItems = (sa, sb) => {
    const out = [];
    const one = (label, x, y) => { if ((x || '') !== (y || '')) out.push({ path: [], where: label, kind: !x ? 'added' : !y ? 'removed' : 'changed', before: x || '', after: y || '' }); };
    one('Page name', sa.title, sb.title);
    one('Web address', sa.slug ? '/' + sa.slug : '', sb.slug ? '/' + sb.slug : '');
    one('SEO title', (sa.seo || {}).title, (sb.seo || {}).title);
    one('Meta description', (sa.seo || {}).description, (sb.seo || {}).description);
    if (((sa.seo || {}).index !== false) !== ((sb.seo || {}).index !== false)) out.push({ path: [], where: 'Search visibility', kind: 'changed', before: (sa.seo || {}).index === false ? 'noindex' : 'indexed', after: (sb.seo || {}).index === false ? 'noindex' : 'indexed' });
    const strip = (p) => { const c = U().clone(p || {}); delete c.name; delete c.meta; delete c.noindex; return c; };
    return out.concat(P.diff(strip(sa.page), strip(sb.page)));
  };

  /* ------------------------------------------------------------------ */
  /* New pages                                                             */
  /* ------------------------------------------------------------------ */
  /* A starting page: a hero, one section, FAQs and the closing form */
  P.starter = (key) => ({
    slug: key, name: '', meta: { title: '', description: '' },
    crumbs: [{ label: 'Home', href: '/' }, { label: 'Loan Against Securities', href: '/loan-against-securities' }],
    hero: { title: '', lead: '', claims: [], stats: [], cta: { label: 'Apply Now', href: `#${key}-start` } },
    sections: [
      { id: 'overview', nav: 'Overview', tone: 'light', title: '', blocks: [{ type: 'prose', text: [''] }] },
      { id: 'faq', nav: 'FAQs', tone: 'light', title: 'Frequently Asked Questions', blocks: [{ type: 'faq', items: [{ q: '', a: '' }] }] },
    ],
    apply: { id: 'start', tone: 'dark', title: 'Check Your Eligibility', lead: '' },
  });
  /* A new page key: the key starts every anchor (#key-start), so the page's own links follow it. -> page */
  P.rekey = (page, to) => {
    const from = page.slug;
    const walk = (v) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (isObj(v)) Object.keys(v).forEach((k) => { if (k === 'href' && typeof v[k] === 'string' && from && v[k].startsWith(`#${from}-`)) v[k] = `#${to}-` + v[k].slice(from.length + 2); else walk(v[k]); });
    };
    walk(page);
    page.slug = to;
    return page;
  };
  P.uniqueKey = (base) => {
    const taken = new Set(S().state.content.filter((c) => c.type === 'product').map((c) => (c.page || {}).slug));
    let k = U().slugify(base || 'product').slice(0, 30).replace(/-+$/, '') || 'product';
    let n = 2;
    const b = k;
    while (taken.has(k)) k = `${b}-${n++}`;
    return k;
  };

  /* ------------------------------------------------------------------ */
  /* The website's product pages, taken over word for word                */
  /* ------------------------------------------------------------------ */
  /* Each page in data/website-products.js gets one version, made by the system, live,
     exactly as the website shows it. skip(item) leaves a page alone (someone has worked
     on it in the studio since). -> number of pages taken over */
  P.importProducts = (state, { at = new Date().toISOString(), skip = () => false } = {}) => {
    const src = window.CMS_WEBSITE_PRODUCTS;
    if (!src || !Array.isArray(src.pages)) return 0;
    const st = state;
    st.counters.product = st.counters.product || 0;
    const taken = new Set(st.content.map((c) => c.id));
    let n = 0;
    src.pages.forEach((p, i) => {
      const slug = p.path.slice(1);
      let it = st.content.find((c) => c.type === 'product' && c.slug === slug);
      if (it && skip(it)) return;
      if (!it) {
        let id = 'PRD-' + U().pad(i + 1);
        while (taken.has(id)) { st.counters.product += 1; id = 'PRD-' + U().pad(st.counters.product); }
        taken.add(id);
        st.counters.product = Math.max(st.counters.product, +id.slice(4));
        it = { id, type: 'product' };
        st.content.push(it);
      }
      const page = U().clone(p.page);
      const calc = /calculator/.test(page.slug);
      Object.assign(it, {
        template: P.TEMPLATE, title: page.name, slug, category: calc ? 'CAT-07' : 'CAT-06',
        summary: (page.meta || {}).description || '', body: '', blocks: [], page,
        authorId: '', imageId: null, imageAlt: null, imageDecorative: false, related: [], disclaimers: [],
        seo: { title: (page.meta || {}).title || '', description: (page.meta || {}).description || '', h1: '', canonical: '', index: !page.noindex, follow: true, schema: page.loan ? 'FinancialProduct' : 'WebPage' },
        protected: P.PROTECTED.includes(p.path),
        status: 'published', owner: 'system', createdAt: at, updatedAt: at, v: 1,
        comments: [], schedule: null, lastError: null, submittedBy: null, batchRef: null, externalKey: null,
        approval: { by: 'system', at, v: 1 }, live: { v: 1, at, by: 'system', url: null },
        publishLog: [{ at, by: 'system', v: 1, result: 'success', jobRef: '', message: 'Already live on the website when Content Studio took it over' }],
      });
      it.versions = [{ v: 1, at, by: 'system', note: `Imported word for word from the website (${src.exportId})`, snapshot: S().contentSnap(it) }];
      n++;
    });
    st.productsImport = { exportId: src.exportId, at, pages: n };
    return n;
  };
  P.isSitePage = (c) => {
    const src = window.CMS_WEBSITE_PRODUCTS;
    return !!(src && src.pages) && c.type === 'product' && src.pages.some((p) => p.path === '/' + c.slug);
  };
})(window.CMS);
