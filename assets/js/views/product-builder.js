/* Shriram Credit CMS: product page builder (Product Pages)
   The structured editor for a product page, laid out like the website draws it: page
   settings, the hero, each section (a light or dark band) with its blocks, then the closing
   band. Each part opens to a form in plain words (core/products.js names every field), and
   sections, blocks and list items can be added, duplicated, moved and removed. Fields the
   catalogue does not name still show, under More options, so nothing on a page is out of
   reach. Find & replace works across the page's words, and the live preview beside it
   follows the part being edited.

   The builder edits the editor's working copy (d.page) in place and tells the editor after
   each change; saving, versions, review and publishing stay with the editor (views/editor.js). */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, R = C.rules, UI = C.ui;
  const P = () => C.products;
  const esc = U.esc;
  C.views = C.views || {};

  /* ---------------- paths: "sections.2.blocks.0.items.1.q" ---------------- */
  const parse = (p) => (p === '' || p == null ? [] : String(p).split('.').map((k) => (/^\d+$/.test(k) ? +k : k)));
  const getAt = (o, p) => parse(p).reduce((x, k) => (x == null ? undefined : x[k]), o);
  const setAt = (o, p, v) => { const a = parse(p); const k = a.pop(); const t = a.reduce((x, j) => x[j], o); t[k] = v; };
  const delAt = (o, p) => { const a = parse(p); const k = a.pop(); const t = a.reduce((x, j) => x[j], o); if (Array.isArray(t)) t.splice(k, 1); else delete t[k]; };
  const up = (p) => { const a = parse(p); a.pop(); return a.join('.'); };
  const last = (p) => parse(p).pop();
  const isObj = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);
  const kj = (base, k) => (base === '' ? String(k) : `${base}.${k}`);

  /* the field types the catalogue uses, and what value each expects */
  const ARRAYS = ['lines', 'icons', 'items', 'rows', 'pairs', 'blocks', 'tuple'];
  const STRINGS = ['text', 'long', 'href', 'icon', 'anchor', 'pagekey', 'photoName', 'enum'];
  const fits = (f, v) => v === undefined || (ARRAYS.includes(f.kind) ? Array.isArray(v) : ['group', 'map'].includes(f.kind) ? isObj(v)
    : STRINGS.includes(f.kind) ? typeof v === 'string' : f.kind === 'num' ? typeof v === 'number' : f.kind === 'bool' ? typeof v === 'boolean'
      : f.kind === 'textlist' ? typeof v === 'string' || Array.isArray(v) : true);
  /* a field the catalogue does not name: its editor follows its value. Never removed by emptying it. */
  const infer = (key, v) => {
    const label = P().humanKey(key);
    const base = { key, label, req: true, inferred: true };
    if (typeof v === 'string') return { ...base, kind: v.includes('\n') || v.length > 70 ? 'long' : 'text' };
    if (typeof v === 'number') return { ...base, kind: 'num' };
    if (typeof v === 'boolean') return { ...base, kind: 'bool' };
    if (Array.isArray(v)) {
      if (v.every((x) => typeof x === 'string')) return { ...base, kind: 'lines', item: 'Item' };
      if (v.length && v.every((x) => isObj(x) && typeof x.type === 'string' && P().RULES[x.type])) return { ...base, kind: 'blocks' };
      if (v.every((x) => Array.isArray(x))) return { ...base, kind: 'rows', free: true };
      if (v.every(isObj)) {
        const keys = [...new Set(v.flatMap((x) => Object.keys(x)))];
        const fields = keys.map((k) => infer(k, (v.find((x) => x[k] !== undefined) || {})[k])).filter(Boolean).map((x) => ({ ...x, req: v.every((y) => y[x.key] !== undefined) }));
        return { ...base, kind: 'items', item: 'Item', fields, add: blank(v[v.length - 1] || {}) };
      }
      return null;
    }
    if (isObj(v)) return { ...base, kind: 'group', fields: Object.keys(v).map((k) => infer(k, v[k])).filter(Boolean) };
    return null;
  };
  /* the shape of a value with its words taken out: a new list item like the last one */
  const blank = (v) => (typeof v === 'string' ? '' : Array.isArray(v) ? (v.every((x) => typeof x === 'string') ? [''] : v.slice(0, 1).map(blank)) : isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'boolean' || typeof x === 'number' || ['type', 'kind', 'variant', 'tone', 'shape'].includes(k) ? x : blank(x)])) : v);
  const summaryOf = (x) => {
    if (typeof x === 'string') return x;
    if (Array.isArray(x)) return x.filter((y) => typeof y === 'string').join(' · ');
    if (!isObj(x)) return '';
    if (x.type && P().BLOCKS[x.type]) return P().blockSummary(x);
    const k = ['title', 'q', 'label', 'name', 'metric', 'v', 'stage', 'l', 'figure', 'text', 'body'].find((y) => typeof x[y] === 'string' && x[y].trim());
    return k ? x[k] : '';
  };
  const oneLine = (s, n = 90) => U.truncate(R.renderVars(String(s || '')).replace(/\s+/g, ' ').trim(), n);

  /* Icon and photo names for suggestions, added to the page once */
  const lists = () => {
    if (!document.getElementById('pb-icons')) {
      const dl = document.createElement('datalist');
      dl.id = 'pb-icons';
      dl.innerHTML = [...P().icons()].map((n) => `<option value="${n}">`).join('');
      document.body.appendChild(dl);
    }
    if (!document.getElementById('pb-photos')) {
      const dl = document.createElement('datalist');
      dl.id = 'pb-photos';
      dl.innerHTML = (window.CMS_WEBSITE_PHOTOS || []).map((n) => `<option value="${esc(n)}">`).join('');
      document.body.appendChild(dl);
    }
  };

  /* Sections to start from */
  const STARTERS = [
    ['Text', 'text', ['prose']],
    ['Cards', 'cards', ['cards']],
    ['Steps', 'steps', ['steps']],
    ['Table', 'table', ['table']],
    ['Term & detail rows', 'list', ['ledger']],
    ['Questions & answers', 'faq', ['faq']],
    ['Button band', 'cta', ['prose', 'cta']],
  ];

  C.views.productBuilder = (host, { d, item, can, onChange }) => {
    const open = new Set(['hero']);
    const more = new Set();
    let specs = {};
    let sel = null;
    let findOn = false;
    let undo = null;
    const autoIds = new WeakSet(); // new sections whose anchor follows their heading
    const page = () => d.page;
    const livePage = () => (item.live ? (R.versionSnap(item, item.live.v) || {}).page || null : null);
    const liveIds = () => { const lp = livePage(); const s = new Set(); ((lp && lp.sections) || []).forEach((x) => { s.add(x.id); (x.subs || []).forEach((u) => s.add(u.id)); }); return s; };
    const keyLocked = () => !!item.live;
    // one builder at a time: a preview left by the last one goes
    C.views.productBuilder.closeAll();
    host.innerHTML = '<div class="pb-root"></div>';
    const root = host.querySelector('.pb-root');
    lists();

    /* ---------------- markup ---------------- */
    const dis = can ? '' : 'disabled';
    const tools = (path, i, n, { dup = true } = {}) => (can ? `
      <button type="button" class="icon-btn sm" data-act="up" data-p="${esc(path)}" ${i === 0 ? 'disabled' : ''} title="Move up" aria-label="Move up">${UI.icon('up', 'sm')}</button>
      <button type="button" class="icon-btn sm" data-act="down" data-p="${esc(path)}" ${i === n - 1 ? 'disabled' : ''} title="Move down" aria-label="Move down">${UI.icon('down', 'sm')}</button>
      ${dup ? `<button type="button" class="icon-btn sm" data-act="dup" data-p="${esc(path)}" title="Duplicate" aria-label="Duplicate">${UI.icon('dup', 'sm')}</button>` : ''}
      <button type="button" class="icon-btn sm" data-act="del" data-p="${esc(path)}" title="Remove" aria-label="Remove">${UI.icon('trash', 'sm')}</button>` : '');
    const label = (f, extra = '') => `<label>${esc(f.label)}${f.req && !f.inferred && !['bool'].includes(f.kind) ? ' <span class="req">*</span>' : ''}${extra}</label>`;
    const help = (f) => (f.help ? `<div class="hint">${esc(f.help)}</div>` : '');

    function card(path, { icon, title, sub = '', chips = '', toolsHtml = '', body, cls = '' }) {
      const on = open.has(path);
      return `<div class="pb-card ${on ? 'open' : ''} ${sel === path ? 'sel' : ''} ${cls}" data-card="${path}">
        <div class="pb-head" data-act="toggle" data-p="${esc(path)}">
          <span class="bico">${UI.icon(icon, 'sm')}</span>
          <div class="pb-ht"><div class="bt">${title}${chips}</div><div class="bs">${sub ? esc(sub) : '<span class="muted">Empty</span>'}</div></div>
          <div class="tools">${toolsHtml}<span class="icon-btn sm" aria-hidden="true">${UI.icon(on ? 'chevU' : 'chevD', 'sm')}</span></div>
        </div>
        ${on ? `<div class="pb-body">${body()}</div>` : ''}
      </div>`;
    }

    function form(fields, obj, path, { skip = [] } = {}) {
      obj = obj || {};
      const known = new Set(fields.map((f) => f.key).concat(['type'], skip));
      const main = fields.filter((f) => !f.adv);
      const adv = fields.filter((f) => f.adv);
      const others = Object.keys(obj).filter((k) => !known.has(k) && obj[k] !== null && obj[k] !== undefined).map((k) => infer(k, obj[k])).filter(Boolean);
      const moreKey = `more:${path}`;
      const advSet = adv.some((f) => obj[f.key] !== undefined);
      return `${main.map((f) => field(f, obj, path)).join('')}
        ${adv.length || others.length ? `<details class="pb-more" data-more="${moreKey}" ${more.has(moreKey) ? 'open' : ''}><summary>More options${advSet || others.length ? ` <span class="role-chip">${adv.filter((f) => obj[f.key] !== undefined).length + others.length} set</span>` : ''}</summary>
          ${adv.map((f) => field(f, obj, path)).join('')}${others.length ? `<div class="pb-others"><div class="hint">Also on this part of the page:</div>${others.map((f) => field(f, obj, path)).join('')}</div>` : ''}</details>` : ''}`;
    }

    function field(f0, obj, path) {
      const v = obj[f0.key];
      const f = fits(f0, v) ? f0 : infer(f0.key, v) || f0;
      const fp = kj(path, f.key);
      specs[fp] = f;
      const attr = (k) => `data-p="${esc(fp)}" data-k="${k}" ${dis}`;
      switch (f.kind) {
        case 'text': case 'photoName':
          return `<div class="field">${label(f)}<input class="input" ${attr('text')} value="${esc(v ?? '')}" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} ${f.kind === 'photoName' ? 'list="pb-photos"' : ''}>${help(f)}</div>`;
        case 'long':
          return `<div class="field">${label(f)}<textarea class="textarea pb-ta" rows="2" ${attr('text')}>${esc(v ?? '')}</textarea>${help(f)}</div>`;
        case 'num':
          return `<div class="field">${label(f)}<input class="input pb-num" type="number" step="any" ${attr('num')} value="${esc(v ?? '')}">${help(f)}</div>`;
        case 'bool':
          return `<div class="switch-row"><div><div class="t">${esc(f.label)}</div>${f.help ? `<div class="d">${esc(f.help)}</div>` : ''}</div>${UI.toggle(`data-p="${esc(fp)}" data-k="bool"`, !!v, !can)}</div>`;
        case 'enum': {
          const opts = f.options.slice();
          if (!f.req && !opts.some((o) => o[0] === '')) opts.unshift(['', '—']);
          if (v !== undefined && !opts.some((o) => o[0] === v)) opts.push([v, v]);
          return `<div class="field">${label(f)}<select class="select" ${attr('enum')}>${opts.map(([k, l]) => `<option value="${esc(k)}" ${(v ?? '') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${help(f)}</div>`;
        }
        case 'href': {
          const c = v ? R.checkLink(v) : null;
          const fmt = v && !/^(\/(?!\/)|#|https:\/\/|mailto:|tel:)[^\s<>"]*$/.test(v);
          return `<div class="field">${label(f)}<input class="input mono-ish" ${attr('text')} value="${esc(v ?? '')}" placeholder="/page, #${esc(page().slug || 'key')}-start or https://…">${fmt ? '<div class="hint err">The website accepts a /page, a #anchor, https://, mailto: or tel:.</div>' : c && c.level !== 'ok' ? `<div class="hint ${c.level === 'error' ? 'err' : 'warn'}">${esc(c.msg)}</div>` : ''}${help(f)}</div>`;
        }
        case 'icon': {
          const bad = v && !P().icons().has(v);
          return `<div class="field">${label(f)}<input class="input" list="pb-icons" ${attr('text')} value="${esc(v ?? '')}" placeholder="A Tabler icon name, for example shield-check">${bad ? '<div class="hint err">Not an icon the website has.</div>' : ''}${help(f)}</div>`;
        }
        case 'anchor': case 'pagekey': {
          const lp = livePage();
          const locked = f.kind === 'pagekey' ? keyLocked() : fp === 'apply.id' ? !!(lp && lp.apply && lp.apply.id === v) : !!obj.id && liveIds().has(obj.id);
          const pre = f.kind === 'pagekey' ? '' : `#${page().slug || 'key'}-`;
          if (locked) return `<div class="field">${label(f)}<div class="pb-lock">${UI.icon('lock', 'xs')}<code>${esc(pre)}${esc(v)}</code><span class="small muted">Fixed: it is live on the website.</span></div>${help(f)}</div>`;
          return `<div class="field">${label(f)}<div class="input-group">${pre ? `<span class="addon">${esc(pre)}</span>` : ''}<input class="input" data-p="${esc(fp)}" data-k="${f.kind}" value="${esc(v ?? '')}" ${dis}></div>${help(f)}</div>`;
        }
        case 'textlist':
          return Array.isArray(v) ? lines(f, v, fp) : `<div class="field">${label(f)}<input class="input" ${attr('text')} value="${esc(v ?? '')}">${can && v ? `<button type="button" class="btn btn-plain btn-sm" data-act="to-list" data-p="${esc(fp)}">Highlight more than one phrase</button>` : ''}${help(f)}</div>`;
        case 'lines': case 'icons':
          return lines(f, v, fp);
        case 'items':
          return itemList(f, v, fp);
        case 'rows': case 'pairs':
          return rows(f, v, fp, obj);
        case 'tuple':
          return tuple(f, v, fp);
        case 'group':
          return group(f, v, fp);
        case 'map':
          return `<div class="field">${label(f)}<div class="pb-map">${Object.keys(v || {}).map((k) => { specs[kj(fp, k)] = { kind: 'text', req: true }; return `<div class="pb-kv"><code>${esc(k)}</code><textarea class="textarea pb-ta" rows="1" data-p="${esc(kj(fp, k))}" data-k="text" ${dis}>${esc(v[k])}</textarea></div>`; }).join('') || '<div class="small muted">None</div>'}</div>${help(f)}</div>`;
        case 'blocks':
          return blockList(f, v, fp);
        default:
          return '';
      }
    }

    function lines(f, v, fp) {
      const list = Array.isArray(v) ? v : [];
      const icons = f.kind === 'icons';
      const n = list.length;
      return `<div class="field pb-lines">${label(f, n ? ` <span class="role-chip">${n}</span>` : '')}
        ${list.map((x, i) => { specs[kj(fp, i)] = { kind: 'text', req: true }; const bad = icons && x && !P().icons().has(x); return `<div class="pb-line"><span class="pb-n">${i + 1}</span>${icons || f.columns ? `<input class="input ${bad ? 'invalid' : ''}" ${icons ? 'list="pb-icons"' : ''} data-p="${esc(kj(fp, i))}" data-k="text" value="${esc(x)}" ${dis}>` : `<textarea class="textarea pb-ta" rows="1" data-p="${esc(kj(fp, i))}" data-k="text" ${dis}>${esc(x)}</textarea>`}<span class="pb-tools">${tools(kj(fp, i), i, n, { dup: false })}</span></div>`; }).join('')}
        ${can ? `<button type="button" class="btn btn-sm btn-ghost" data-act="line-add" data-p="${esc(fp)}">${UI.icon('plus', 'sm')}Add ${esc((f.item || 'item').toLowerCase())}</button>` : ''}${help(f)}</div>`;
    }

    function itemList(f, v, fp) {
      const list = Array.isArray(v) ? v : [];
      const n = list.length;
      return `<div class="field pb-items">${label(f, ` <span class="role-chip">${n}</span>`)}
        ${list.map((x, i) => {
          const ip = kj(fp, i);
          const body = typeof x === 'string'
            ? (specs[ip] = { kind: 'text', req: true }, `<textarea class="textarea pb-ta" rows="2" data-p="${esc(ip)}" data-k="text" ${dis}>${esc(x)}</textarea>${can && f.step ? `<button type="button" class="btn btn-plain btn-sm" data-act="step-title" data-p="${esc(ip)}">Give this step a title</button>` : ''}`)
            : isObj(x) ? form(f.fields || [], x, ip) : '';
          return `<div class="pb-item" data-item="${ip}"><div class="pb-item-head"><b>${esc(f.item || 'Item')} ${i + 1}</b><span class="bs">${esc(oneLine(summaryOf(x), 70))}</span><span class="grow"></span>${tools(ip, i, n)}</div><div class="pb-item-body">${body}</div></div>`;
        }).join('')}
        ${can ? `<button type="button" class="btn btn-sm btn-ghost" data-act="item-add" data-p="${esc(fp)}">${UI.icon('plus', 'sm')}Add ${esc((f.item || 'item').toLowerCase())}</button>` : ''}${help(f)}</div>`;
    }

    function rows(f, v, fp, obj) {
      const list = Array.isArray(v) ? v : [];
      const n = list.length;
      const head = f.kind === 'pairs' ? (f.labels || ['First', 'Second']) : Array.isArray(obj.head) && !f.free ? obj.head : null;
      const cols = head ? head.length : Math.max(1, ...list.map((r) => (Array.isArray(r) ? r.length : 1)));
      return `<div class="field pb-rows">${label(f, ` <span class="role-chip">${n}</span>`)}
        <div class="pb-grid" style="--cols:${cols}">
          ${head ? `<div class="pb-grow head"><span class="pb-n"></span>${head.map((h) => `<span class="pb-colh">${esc(oneLine(h, 40)) || '<span class="muted">(no heading)</span>'}</span>`).join('')}<span></span></div>` : ''}
          ${list.map((r, i) => { const rp = kj(fp, i); return `<div class="pb-grow"><span class="pb-n">${i + 1}</span>${(Array.isArray(r) ? r : []).map((c, j) => { specs[kj(rp, j)] = { kind: 'text', req: true }; return `<textarea class="textarea pb-ta" rows="1" data-p="${esc(kj(rp, j))}" data-k="text" ${dis}>${esc(c)}</textarea>`; }).join('')}<span class="pb-tools">${tools(rp, i, n)}</span></div>`; }).join('')}
        </div>
        ${can ? `<div class="row" style="gap:6px;margin-top:6px"><button type="button" class="btn btn-sm btn-ghost" data-act="row-add" data-p="${esc(fp)}" data-cols="${cols}">${UI.icon('plus', 'sm')}Add row</button>${f.key === 'rows' && Array.isArray(obj.head) && obj.type === 'table' ? `<button type="button" class="btn btn-sm btn-ghost" data-act="col-add" data-p="${esc(up(fp))}">${UI.icon('plus', 'sm')}Add column</button>` : ''}</div>` : ''}${help(f)}</div>`;
    }

    function tuple(f, v, fp) {
      if (!Array.isArray(v)) {
        return `<div class="field">${label(f)}${can && f.add ? `<button type="button" class="btn btn-sm btn-ghost" data-act="group-add" data-p="${esc(fp)}">${UI.icon('plus', 'sm')}Add</button>` : '<div class="small muted">None</div>'}</div>`;
      }
      const labels = f.labels || v.map((_, j) => `Entry ${j + 1}`);
      return `<div class="field">${label(f)}<div class="pb-tuple" style="--cols:${labels.length}">${labels.map((l, j) => { specs[kj(fp, j)] = { kind: 'text', req: j === 0 || !/optional/i.test(l) }; return `<div><div class="hint">${esc(l)}</div><textarea class="textarea pb-ta" rows="1" data-p="${esc(kj(fp, j))}" data-k="cell" ${dis}>${esc(v[j] ?? '')}</textarea></div>`; }).join('')}</div>${can && !f.req ? `<button type="button" class="btn btn-plain btn-sm" data-act="group-del" data-p="${esc(fp)}">Remove</button>` : ''}${help(f)}</div>`;
    }

    function group(f, v, fp) {
      if (!isObj(v)) {
        return `<div class="field pb-add-group">${label(f)}${can ? `<button type="button" class="btn btn-sm btn-ghost" data-act="group-add" data-p="${esc(fp)}">${UI.icon('plus', 'sm')}Add ${esc(f.label.toLowerCase())}</button>` : '<div class="small muted">None</div>'}${help(f)}</div>`;
      }
      return `<fieldset class="pb-group"><legend>${esc(f.label)}${can && !f.req ? ` <button type="button" class="btn btn-plain btn-sm" data-act="group-del" data-p="${esc(fp)}">Remove</button>` : ''}</legend>${help(f)}${form(f.fields || [], v, fp)}</fieldset>`;
    }

    function blockCard(b, bp, i, n) {
      const def = (b && P().BLOCKS[b.type]) || null;
      return card(bp, {
        icon: def ? def.icon : 'alert', cls: 'pb-block',
        title: `${esc(P().blockLabel(b))}${def && def.review ? ' <span class="role-chip">review layouts</span>' : ''}`,
        sub: oneLine(P().blockSummary(b), 110),
        toolsHtml: tools(bp, i, n),
        body: () => (def ? `${def.desc ? `<p class="hint pb-desc">${esc(def.desc)}</p>` : ''}${form(def.fields, b, bp)}` : `<div class="banner err">${UI.icon('alert')}<div>The website cannot show a “${esc(b && b.type)}” block. Remove it, or ask the developers.</div></div>`),
      });
    }
    function blockList(f, v, fp) {
      const list = Array.isArray(v) ? v : [];
      return `<div class="field pb-blocks-f">${label(f, list.length ? ` <span class="role-chip">${list.length}</span>` : '')}${help(f)}
        <div class="pb-blocks">${list.map((b, i) => blockCard(b, kj(fp, i), i, list.length)).join('')}
        ${can ? `<button type="button" class="add-block" data-act="block-add" data-p="${esc(fp)}">${UI.icon('plus', 'sm')}Add a block</button>` : list.length ? '' : '<div class="small muted">None</div>'}</div></div>`;
    }

    function sectionCard(s, i, n) {
      const sp = `sections.${i}`;
      const key = page().slug || 'key';
      const nBlocks = (s.blocks || []).length + (s.parts || []).length + (s.panels || []).length + (s.subs || []).length;
      return card(sp, {
        icon: 'layout', cls: `pb-section tone-${s.tone === 'dark' ? 'dark' : 'light'}`,
        title: `<span class="pb-idx">${i + 1}</span>${esc(oneLine(s.title, 70) || 'Untitled section')}`,
        chips: ` <span class="chip pb-tone">${s.tone === 'dark' ? 'Dark' : 'Light'}</span>${s.nav ? ` <span class="role-chip">Rail: ${esc(s.nav)}</span>` : ''}`,
        sub: `#${key}-${s.id || '…'} · ${U.plural(nBlocks, 'part')}: ${[...(s.blocks || []).map((b) => P().blockLabel(b)), ...(s.parts || []).map((p) => p.title)].slice(0, 5).join(', ')}`,
        toolsHtml: tools(sp, i, n),
        body: () => form(P().SECTION_FIELDS, s, sp),
      });
    }

    function render() {
      specs = {};
      const pg = page();
      const secs = Array.isArray(pg.sections) ? pg.sections : [];
      const h = pg.hero || {};
      const kind = P().kindOf(pg);
      root.innerHTML = `<div class="pb">
        <div class="pb-bar">
          <div class="pb-title"><b>Page content</b><span class="small muted">${esc(kind)} · ${U.plural(secs.length, 'section')} · drawn by the website’s product template</span></div>
          <span class="grow"></span>
          <button type="button" class="btn btn-sm btn-ghost" data-act="fold">${UI.icon(open.size > 1 ? 'chevU' : 'chevD', 'sm')}${open.size > 1 ? 'Collapse all' : 'Expand sections'}</button>
          <button type="button" class="btn btn-sm ${findOn ? 'on' : ''}" data-act="find">${UI.icon('search', 'sm')}Find & replace</button>
          <button type="button" class="btn btn-sm ${C.views.productBuilder.liveOn ? 'btn-primary' : ''}" data-act="live">${UI.icon('monitor', 'sm')}Live preview</button>
        </div>
        ${undo ? `<div class="banner info pb-undo">${UI.icon('info')}<div>${esc(undo.label)}</div><button type="button" class="btn btn-sm" data-act="undo">Undo</button></div>` : ''}
        ${findOn ? `<div class="pb-find" id="pb-find">
          <div class="row" style="gap:8px;flex-wrap:wrap"><input class="input" id="pb-fq" placeholder="Find words on this page" value="${esc(findState.q)}" style="flex:2 1 200px"><input class="input" id="pb-rq" placeholder="Replace with" value="${esc(findState.r)}" style="flex:2 1 200px" ${dis}>
          <label class="check small" style="flex:none"><input type="checkbox" id="pb-fc" ${findState.cs ? 'checked' : ''}> Match case</label>${can ? '<button type="button" class="btn btn-sm" data-act="replace-all">Replace all</button>' : ''}</div>
          <div class="pb-hits" id="pb-hits"></div></div>` : ''}
        <div class="pb-tree">
          ${card('settings', { icon: 'sliders', title: 'Page settings', sub: `Key “${pg.slug || ''}” · ${(pg.crumbs || []).map((c) => c.label).concat(pg.crumbName || d.title || '').join(' › ')}${pg.loan ? ' · product details for search' : ''}${pg.soon ? ' · not open yet' : ''}`, body: () => `<p class="hint pb-desc">The page name, address and search appearance are above and in Search appearance (SEO). The page’s H1 is the hero heading.</p>${form(P().SETTINGS_FIELDS, pg, '', { skip: ['name', 'meta', 'noindex', 'hero', 'sections', 'apply'] })}` })}
          ${card('hero', { icon: 'hero', title: 'Hero', sub: oneLine(h.title, 110), body: () => form(P().HERO_FIELDS, h, 'hero') })}
          <div class="pb-sec-head"><b>Sections</b><span class="role-chip">${secs.length}</span><span class="small muted">Top to bottom, as the page shows them. Light and dark bands alternate on the website.</span></div>
          ${secs.map((s, i) => (isObj(s) ? sectionCard(s, i, secs.length) : '')).join('')}
          ${can ? `<button type="button" class="add-block" data-act="sec-add" data-p="sections">${UI.icon('plus', 'sm')}Add a section</button>` : ''}
          ${pg.apply ? card('apply', { icon: 'cta', title: `Closing band${pg.noClose ? ' <span class="role-chip">hidden: no closing band</span>' : ''}`, sub: oneLine(pg.apply.title, 110), toolsHtml: can ? `<button type="button" class="icon-btn sm" data-act="apply-del" title="Remove the closing band" aria-label="Remove the closing band">${UI.icon('trash', 'sm')}</button>` : '', body: () => form(P().APPLY_FIELDS, pg.apply, 'apply') })
            : can ? `<button type="button" class="add-block" data-act="apply-add">${UI.icon('plus', 'sm')}Add the closing band (eligibility form)</button>` : ''}
        </div>
      </div>`;
      fitAreas(root);
      if (findOn) drawHits();
      live.update(true);
    }
    const fitAreas = (scope) => { if (CSS.supports('field-sizing', 'content')) return; scope.querySelectorAll('textarea.pb-ta').forEach((ta) => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 2 + 'px'; }); };

    /* ---------------- changes ---------------- */
    const changed = () => { onChange && onChange(); live.update(); };
    /* keep open parts open when items move: shift the paths under a list */
    const remap = (listPath, fn) => {
      const pre = listPath + '.';
      [open, more].forEach((set) => {
        const next = [];
        set.forEach((p) => {
          const raw = p.startsWith('more:') ? p.slice(5) : p;
          if (!raw.startsWith(pre)) { next.push(p); return; }
          const rest = raw.slice(pre.length).split('.');
          const j = fn(+rest[0]);
          if (j >= 0) next.push((p.startsWith('more:') ? 'more:' : '') + pre + [j, ...rest.slice(1)].join('.'));
        });
        set.clear(); next.forEach((p) => set.add(p));
      });
      if (sel && sel.startsWith(pre)) { const rest = sel.slice(pre.length).split('.'); const j = fn(+rest[0]); sel = j >= 0 ? pre + [j, ...rest.slice(1)].join('.') : null; }
    };
    const uniqueId = (base, except) => {
      const ids = new Set(); (page().sections || []).forEach((s) => { if (s !== except) { ids.add(s.id); (s.subs || []).forEach((u) => ids.add(u.id)); } });
      ids.add('start');
      let id = U.slugify(base || 'section').slice(0, 40).replace(/-+$/, '') || 'section';
      const b = id; let n = 2;
      while (ids.has(id)) id = `${b}-${n++}`;
      return id;
    };

    function onInput(e) {
      const t = e.target;
      if (t.id === 'pb-fq' || t.id === 'pb-rq' || t.id === 'pb-fc') { findState.q = root.querySelector('#pb-fq').value; findState.r = root.querySelector('#pb-rq').value; findState.cs = root.querySelector('#pb-fc').checked; drawHits(); return; }
      const path = t.dataset.p;
      const k = t.dataset.k;
      if (!path || !k || t.disabled) return;
      const f = specs[path] || {};
      const pg = page();
      if (k === 'anchor' || k === 'pagekey') { if (e.type !== 'change') return; }
      let val = t.type === 'checkbox' ? t.checked : t.value;
      if (k === 'text') { if (val === '' && !f.req) delAt(pg, path); else setAt(pg, path, val); }
      else if (k === 'num') { if (val === '') { if (!f.req) delAt(pg, path); } else if (Number.isFinite(+val)) setAt(pg, path, +val); else return; }
      else if (k === 'bool') { if (val) setAt(pg, path, true); else if (f.req) setAt(pg, path, false); else delAt(pg, path); }
      else if (k === 'enum') { if (val === '' && !f.req) delAt(pg, path); else setAt(pg, path, val); }
      else if (k === 'cell') {
        const arr = getAt(pg, up(path)); const j = last(path);
        if (val === '' && !f.req && j === arr.length - 1) arr.length = j; else setAt(pg, path, val);
      } else if (k === 'anchor') {
        val = U.slugify(val);
        const obj = getAt(pg, up(path));
        const id = uniqueId(val || obj.title, obj);
        if (val && id !== val) UI.toast(`“${val}” is already an anchor on this page, so it is “${id}”`, 'warn', 4500);
        obj.id = id; t.value = id;
        if (isObj(obj)) autoIds.delete(obj);
      } else if (k === 'pagekey') {
        val = U.slugify(val).slice(0, 30).replace(/-+$/, '');
        const from = pg.slug;
        const taken = S.state.content.some((c) => c.type === 'product' && c.id !== item.id && (c.page || {}).slug === val);
        if (!val || taken) { UI.toast(taken ? `Another product page uses the key “${val}”` : 'The page key cannot be empty', 'err', 4500); t.value = from; return; }
        if (val !== from) { P().rekey(pg, val); changed(); render(); return; }
        return;
      }
      // a new section's anchor follows its heading until someone sets it
      const m = /^sections\.(\d+)\.title$/.exec(path);
      if (m) { const s = pg.sections[+m[1]]; if (autoIds.has(s) && s.title) { s.id = uniqueId(String(s.title).split('\n')[0], s); const a = root.querySelector(`[data-p="sections.${m[1]}.id"]`); if (a) a.value = s.id; } }
      if (t.tagName === 'TEXTAREA' && !CSS.supports('field-sizing', 'content')) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }
      refreshHeads(path);
      if (t.classList.contains('invalid')) t.classList.remove('invalid');
      changed();
    }
    /* the summaries on the cards around a field, kept current while typing */
    function refreshHeads(path) {
      const a = parse(path);
      for (let n = a.length - 1; n >= 1; n--) {
        const p = a.slice(0, n).join('.');
        const el = root.querySelector(`[data-card="${CSS.escape(p)}"] > .pb-head .bs`);
        if (!el) continue;
        const v = getAt(page(), p);
        el.textContent = /^sections\.\d+$/.test(p) ? `#${page().slug}-${v.id} · ${oneLine(summaryOf(v.blocks && v.blocks[0]) || '', 80)}` : oneLine(isObj(v) && v.type ? P().blockSummary(v) : p === 'hero' ? v.title : p === 'apply' ? v.title : summaryOf(v), 110) || 'Empty';
        if (/^sections\.\d+$/.test(p)) { const tt = root.querySelector(`[data-card="${p}"] > .pb-head .bt`); if (tt && tt.firstChild && tt.childNodes[1]) tt.childNodes[1].textContent = oneLine(v.title, 70) || 'Untitled section'; }
      }
      const it = root.querySelector(`[data-item="${CSS.escape(a.slice(0, -1).join('.'))}"] > .pb-item-head .bs`);
      if (it) it.textContent = oneLine(summaryOf(getAt(page(), a.slice(0, -1).join('.'))), 70);
    }

    async function onClick(e) {
      const sum = e.target.closest('details.pb-more > summary');
      if (sum) { const k = sum.parentElement.dataset.more; setTimeout(() => { sum.parentElement.open ? more.add(k) : more.delete(k); }, 0); return; }
      const hit = e.target.closest('[data-hit]');
      if (hit) { reveal(hit.dataset.hit, { focus: true }); return; }
      const b = e.target.closest('[data-act]');
      if (!b || !root.contains(b)) return;
      const act = b.dataset.act;
      const path = b.dataset.p;
      const pg = page();
      if (act === 'toggle') {
        if (e.target.closest('.tools button')) return;
        open.has(path) ? open.delete(path) : open.add(path);
        sel = path; render(); live.follow(path); return;
      }
      if (act === 'fold') { if (open.size > 1) { open.clear(); } else { open.add('settings'); open.add('hero'); open.add('apply'); (pg.sections || []).forEach((_, i) => open.add(`sections.${i}`)); } render(); return; }
      if (act === 'find') { findOn = !findOn; render(); if (findOn) root.querySelector('#pb-fq').focus(); return; }
      if (act === 'live') { live.toggle(); render(); return; }
      if (act === 'undo' && undo) { undo.restore(); undo = null; changed(); render(); return; }
      if (!can) return;
      undo = null;
      if (act === 'replace-all') return replaceAll();
      if (['up', 'down', 'dup', 'del'].includes(act)) {
        const lp = up(path); const i = last(path); const arr = getAt(pg, lp);
        if (!Array.isArray(arr)) return;
        if (act === 'up' && i > 0) { [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; remap(lp, (j) => (j === i ? i - 1 : j === i - 1 ? i : j)); }
        if (act === 'down' && i < arr.length - 1) { [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]]; remap(lp, (j) => (j === i ? i + 1 : j === i + 1 ? i : j)); }
        if (act === 'dup') {
          const copy = U.clone(arr[i]);
          if (lp === 'sections') { copy.id = uniqueId(`${copy.id}-copy`); (copy.subs || []).forEach((u) => { u.id = uniqueId(`${u.id}-copy`); }); autoIds.add(copy); }
          arr.splice(i + 1, 0, copy); remap(lp, (j) => (j > i ? j + 1 : j));
          if (open.has(path)) open.add(kj(lp, i + 1));
        }
        if (act === 'del') {
          const gone = arr[i];
          const what = lp === 'sections' ? `section “${oneLine(gone.title, 50)}”` : isObj(gone) && gone.type ? `${P().blockLabel(gone)} block` : 'item';
          if (lp === 'sections' && liveIds().has(gone.id) && !(await UI.confirm('Remove this section?', `“${esc(oneLine(gone.title, 60))}” is live on the website. When this version is published it leaves the page, and links to <code>#${esc(pg.slug)}-${esc(gone.id)}</code> stop landing on it.`, { ok: 'Remove section', danger: true }))) return;
          arr.splice(i, 1); remap(lp, (j) => (j === i ? -1 : j > i ? j - 1 : j));
          // the head of a table and its rows stay in step: a column goes with its heading
          const tb = getAt(pg, up(lp));
          const column = isObj(tb) && tb.type === 'table' && last(lp) === 'head' && Array.isArray(tb.rows);
          const cells = column ? tb.rows.map((r) => (Array.isArray(r) ? r.splice(i, 1)[0] : undefined)) : null;
          undo = { label: `Removed the ${column ? 'column' : what}.`, restore: () => {
            getAt(page(), lp).splice(i, 0, gone); remap(lp, (j) => (j >= i ? j + 1 : j));
            if (column) tb.rows.forEach((r, n) => { if (Array.isArray(r)) r.splice(i, 0, cells[n] ?? ''); });
          } };
        }
        changed(); render(); return;
      }
      if (act === 'line-add') {
        let arr = getAt(pg, path);
        if (!Array.isArray(arr)) { arr = []; setAt(pg, path, arr); }
        arr.push('');
        const tb = getAt(pg, up(path));
        if (isObj(tb) && tb.type === 'table' && last(path) === 'head' && Array.isArray(tb.rows)) tb.rows.forEach((r) => { if (Array.isArray(r)) r.push(''); });
        changed(); render(); focusLast(path); return;
      }
      if (act === 'item-add') {
        const f = specs[path] || {};
        let arr = getAt(pg, path);
        if (!Array.isArray(arr)) { arr = []; setAt(pg, path, arr); }
        arr.push(U.clone(f.add !== undefined ? f.add : arr.length ? blank(arr[arr.length - 1]) : {}));
        changed(); render(); focusLast(path); return;
      }
      if (act === 'row-add') {
        let arr = getAt(pg, path);
        if (!Array.isArray(arr)) { arr = []; setAt(pg, path, arr); }
        arr.push(Array.from({ length: +b.dataset.cols || 2 }, () => ''));
        changed(); render(); focusLast(path); return;
      }
      if (act === 'col-add') {
        const tb = getAt(pg, path);
        tb.head.push(`Column ${tb.head.length + 1}`);
        (tb.rows || []).forEach((r) => r.push(''));
        changed(); render(); return;
      }
      if (act === 'group-add') { const f = specs[path] || {}; setAt(pg, path, U.clone(f.add !== undefined ? f.add : f.kind === 'tuple' ? ['', ''] : {})); changed(); render(); return; }
      if (act === 'group-del') { delAt(pg, path); changed(); render(); return; }
      if (act === 'to-list') { const v = getAt(pg, path); setAt(pg, path, [v, '']); changed(); render(); return; }
      if (act === 'step-title') { const v = getAt(pg, path); setAt(pg, path, { title: '', text: v }); changed(); render(); return; }
      if (act === 'apply-add') { pg.apply = { id: 'start', tone: 'dark', title: 'Check Your Eligibility', lead: '' }; open.add('apply'); changed(); render(); return; }
      if (act === 'apply-del') {
        if (!(await UI.confirm('Remove the closing band?', 'Its eligibility form leaves the page. Every “Apply Now” on the page that leads to it needs another place to go.', { ok: 'Remove', danger: true }))) return;
        const gone = pg.apply; delete pg.apply; undo = { label: 'Removed the closing band.', restore: () => { page().apply = gone; } };
        changed(); render(); return;
      }
      if (act === 'sec-add') {
        UI.menu(b, [{ header: 'Start the section with' }, ...STARTERS.map(([l, icon, types]) => ({
          label: l, icon, onClick: () => {
            const s = { id: uniqueId('new-section'), nav: '', tone: 'light', title: '', blocks: types.map((ty) => P().newBlock(ty, page())) };
            delete s.nav;
            autoIds.add(s);
            page().sections = page().sections || [];
            page().sections.push(s);
            const sp = `sections.${page().sections.length - 1}`;
            open.add(sp); sel = sp;
            changed(); render();
            reveal(`${sp}.title`, { focus: true });
          },
        }))], { width: 260 });
        return;
      }
      if (act === 'block-add') { pickBlock(path); }
    }
    const focusLast = (listPath) => setTimeout(() => {
      const all = [...root.querySelectorAll('[data-p]')].filter((x) => x.dataset.p.startsWith(listPath + '.') && !x.disabled && /^(INPUT|TEXTAREA|SELECT)$/.test(x.tagName));
      const f = all[all.length - 1] || null;
      // the first field of the new last entry
      if (f) { const lastIdx = parse(f.dataset.p)[parse(listPath).length]; const first = all.find((x) => parse(x.dataset.p)[parse(listPath).length] === lastIdx); (first || f).focus(); (first || f).scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    }, 30);

    /* Add a block: the website's blocks, by group */
    function pickBlock(listPath) {
      const groups = P().GROUPS.map((g) => [g, Object.entries(P().BLOCKS).filter(([, def]) => def.group === g && !def.review)]);
      UI.modal({
        title: 'Add a block', width: 760,
        body: `<p class="muted small" style="margin-top:0">Blocks the website’s product template draws. Each starts with a little sample structure for you to fill in.</p><input class="input" id="bk-q" placeholder="Search blocks" autocomplete="off" style="margin-bottom:12px">
          <div class="pb-pick">${groups.map(([g, list]) => `<div class="pb-pick-g" data-g="${esc(g)}"><div class="pb-pick-h">${esc(g)}</div>${list.map(([k, def]) => `<button type="button" class="pb-pick-b" data-type="${k}" data-s="${esc((def.label + ' ' + def.desc).toLowerCase())}"><span class="bico">${UI.icon(def.icon, 'sm')}</span><span><b>${esc(def.label)}</b><span class="small muted">${esc(def.desc)}</span></span></button>`).join('')}</div>`).join('')}</div>`,
        onOpen: (el, close) => {
          const q = el.querySelector('#bk-q');
          q.focus();
          q.oninput = () => { const s = q.value.trim().toLowerCase(); el.querySelectorAll('.pb-pick-b').forEach((x) => { x.hidden = !!s && !x.dataset.s.includes(s); }); el.querySelectorAll('.pb-pick-g').forEach((g) => { g.hidden = ![...g.querySelectorAll('.pb-pick-b')].some((x) => !x.hidden); }); };
          el.querySelectorAll('[data-type]').forEach((x) => { x.onclick = () => {
            close();
            const pg = page();
            let arr = getAt(pg, listPath);
            if (!Array.isArray(arr)) { arr = []; setAt(pg, listPath, arr); }
            arr.push(P().newBlock(x.dataset.type, pg));
            const bp = kj(listPath, arr.length - 1);
            open.add(bp); sel = bp;
            // the parents stay open
            parse(listPath).forEach((_, n) => { const p = parse(listPath).slice(0, n + 1).join('.'); if (isCard(p)) open.add(p); });
            changed(); render(); reveal(bp, { focus: true });
          }; });
        },
      });
    }

    /* ---------------- find & replace ---------------- */
    const findState = { q: '', r: '', cs: false };
    const reFor = (q, cs) => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), cs ? 'g' : 'gi');
    function hits() {
      const q = findState.q;
      if (!q) return [];
      const re = reFor(q, findState.cs);
      return P().texts(page()).map((x) => ({ ...x, n: (x.text.match(re) || []).length })).filter((x) => x.n);
    }
    function drawHits() {
      const box = root.querySelector('#pb-hits');
      if (!box) return;
      const list = hits();
      const total = list.reduce((a, x) => a + x.n, 0);
      if (!findState.q) { box.innerHTML = '<div class="small muted">Searches the words a visitor reads on this page: headings, text, lists, tables, buttons and questions. Anchors, icons and links are left alone.</div>'; return; }
      const re = reFor(findState.q, findState.cs);
      box.innerHTML = `<div class="small" style="margin-bottom:6px"><b>${total}</b> ${total === 1 ? 'match' : 'matches'} in ${U.plural(list.length, 'place')}</div>${list.slice(0, 40).map((x) => {
        const i = x.text.search(re);
        const from = Math.max(0, i - 40);
        const snip = esc(x.text.slice(from, i + findState.q.length + 60)).replace(reFor(esc(findState.q), findState.cs), (m) => `<mark>${m}</mark>`);
        return `<button type="button" class="pb-hit" data-hit="${x.path.join('.')}"><span class="small muted">${esc(P().where(page(), x.path))}</span><span>${from ? '…' : ''}${snip}</span></button>`;
      }).join('')}${list.length > 40 ? `<div class="small muted">${list.length - 40} more places</div>` : ''}`;
    }
    async function replaceAll() {
      const list = hits();
      if (!list.length) return UI.toast('Nothing to replace', 'info');
      const total = list.reduce((a, x) => a + x.n, 0);
      if (!(await UI.confirm('Replace all?', `Replace <b>${total}</b> ${total === 1 ? 'match' : 'matches'} of “${esc(findState.q)}” with “${esc(findState.r)}” in ${U.plural(list.length, 'place')}? You can review the change in Version history before it is published.`, { ok: 'Replace all' }))) return;
      const re = reFor(findState.q, findState.cs);
      list.forEach((x) => setAt(page(), x.path.join('.'), x.text.replace(re, () => findState.r)));
      UI.toast(`Replaced ${U.plural(total, 'match', 'matches')}`, 'ok');
      changed(); render();
    }

    /* ---------------- going to a part ---------------- */
    const isCard = (p) => p === 'settings' || p === 'hero' || p === 'apply' || /^sections\.\d+$/.test(p) || (() => { const v = getAt(page(), p); return isObj(v) && typeof v.type === 'string' && Array.isArray(getAt(page(), up(p))); })();
    function reveal(path, { focus = false } = {}) {
      const a = parse(path);
      if (!a.length) return;
      if (!['hero', 'sections', 'apply'].includes(a[0])) open.add('settings');
      for (let n = 1; n <= a.length; n++) {
        const p = a.slice(0, n).join('.');
        if (isCard(p)) open.add(p);
        more.add(`more:${a.slice(0, n - 1).join('.')}`);
      }
      more.add('more:');
      sel = a.slice(0, a.length).join('.');
      render();
      const elx = root.querySelector(`[data-p="${CSS.escape(path)}"]`) || root.querySelector(`[data-card="${CSS.escape(path)}"]`) || root.querySelector(`[data-item="${CSS.escape(path)}"]`);
      if (elx) {
        elx.scrollIntoView({ block: 'center', behavior: 'smooth' });
        if (focus && /^(INPUT|TEXTAREA|SELECT)$/.test(elx.tagName)) elx.focus({ preventScroll: true });
        elx.classList.add('pb-flash'); setTimeout(() => elx.classList.remove('pb-flash'), 1400);
      }
      live.follow(path);
    }

    /* ---------------- live preview ---------------- */
    const live = (() => {
      const API = {};
      let drawer = null, frame = null, ready = false, device = localStorage.getItem('sccl-cms-pb-dev') || 'desktop';
      const W = { desktop: 1280, tablet: 820, mobile: 390 };
      const itemNow = () => ({ ...item, ...d, page: d.page });
      const fit = () => {
        if (!drawer || drawer.hidden) return;
        const stage = drawer.querySelector('.pb-live-stage');
        const w = W[device];
        const s = Math.min(1, (stage.clientWidth - 2) / w);
        frame.style.width = `${w}px`;
        frame.style.height = `${Math.ceil(stage.clientHeight / s)}px`;
        frame.style.transform = `scale(${s})`;
        drawer.querySelector('#pb-scale').textContent = s < 1 ? `${w}px wide, shown at ${Math.round(s * 100)}%` : `${w}px wide`;
      };
      const mark = () => {
        if (!ready) return;
        const doc = frame.contentDocument;
        doc.querySelectorAll('.pb-sel').forEach((x) => x.classList.remove('pb-sel'));
        if (!sel) return;
        const a = parse(sel);
        for (let n = a.length; n > 0; n--) {
          const elx = doc.querySelector(`[data-pb="${CSS.escape(a.slice(0, n).join('.'))}"]`);
          if (elx) { elx.classList.add('pb-sel'); return elx; }
        }
        return null;
      };
      const build = () => {
        drawer = document.createElement('aside');
        drawer.className = 'pb-live';
        drawer.setAttribute('aria-label', 'Live preview');
        drawer.innerHTML = `<div class="pb-live-bar"><b>${UI.icon('monitor', 'sm')}Live preview</b>
            <div class="seg" id="pb-dev">${[['desktop', 'monitor', 'Desktop'], ['tablet', 'tablet', 'Tablet'], ['mobile', 'phone', 'Mobile']].map(([k, i, l]) => `<button type="button" data-d="${k}" class="${k === device ? 'on' : ''}" title="${l}">${UI.icon(i, 'sm')}<span>${l}</span></button>`).join('')}</div>
            <span class="grow"></span><button type="button" class="icon-btn sm" id="pb-live-x" aria-label="Close live preview">${UI.icon('x', 'sm')}</button></div>
          <div class="pb-live-note small muted"><span id="pb-scale"></span> · Updates as you type. Click a part to edit it.</div>
          <div class="pb-live-stage"><iframe title="Live preview of the page" sandbox="allow-same-origin"></iframe></div>`;
        document.body.appendChild(drawer);
        frame = drawer.querySelector('iframe');
        frame.addEventListener('load', () => {
          ready = true;
          const doc = frame.contentDocument;
          doc.addEventListener('click', (e) => {
            e.preventDefault();
            const g = e.target.closest('[data-goto]');
            const x = g ? null : e.target.closest('[data-pb]');
            const p = g ? g.dataset.goto : x ? x.dataset.pb : null;
            if (p && p !== 'crumbs') reveal(p);
            else if (p === 'crumbs') reveal('crumbs');
          });
          mark();
          fit();
        });
        drawer.querySelector('#pb-live-x').onclick = () => { API.toggle(false); render(); };
        drawer.querySelectorAll('#pb-dev button').forEach((x) => { x.onclick = () => { device = x.dataset.d; localStorage.setItem('sccl-cms-pb-dev', device); drawer.querySelectorAll('#pb-dev button').forEach((y) => y.classList.toggle('on', y === x)); fit(); }; });
        window.addEventListener('resize', fit);
      };
      const label = () => `${R.statusLabel(item.status)} · v${item.v || 0} with your changes`;
      API.toggle = (on) => {
        const want = on === undefined ? !C.views.productBuilder.liveOn : on;
        C.views.productBuilder.liveOn = want;
        localStorage.setItem('sccl-cms-pb-live', want ? '1' : '0');
        if (want) {
          if (!drawer) build();
          drawer.hidden = false;
          document.body.classList.add('pb-live-on');
          ready = false;
          frame.srcdoc = C.preview.product(itemNow(), label(), { live: true });
          requestAnimationFrame(fit);
        } else if (drawer) { drawer.hidden = true; document.body.classList.remove('pb-live-on'); }
      };
      let timer = null;
      API.update = (now) => {
        if (!C.views.productBuilder.liveOn || !drawer || drawer.hidden || !ready) return;
        clearTimeout(timer);
        const go = () => {
          const doc = frame.contentDocument;
          const main = doc && doc.getElementById('pp-main');
          if (!main) return;
          main.innerHTML = C.preview.productMain(itemNow());
          mark();
        };
        if (now) go(); else timer = setTimeout(go, 300);
      };
      API.follow = (path) => {
        if (!ready || !C.views.productBuilder.liveOn) return;
        sel = path || sel;
        const elx = mark();
        if (elx) elx.scrollIntoView({ block: 'start', behavior: 'smooth' });
      };
      API.close = () => { if (drawer) { drawer.remove(); drawer = null; frame = null; ready = false; } document.body.classList.remove('pb-live-on'); window.removeEventListener('resize', fit); };
      return API;
    })();

    root.addEventListener('input', onInput);
    root.addEventListener('change', onInput);
    root.addEventListener('click', onClick);
    root.addEventListener('focusin', (e) => {
      const p = e.target.dataset && e.target.dataset.p;
      if (!p) return;
      const a = parse(p);
      for (let n = a.length; n > 0; n--) { const q = a.slice(0, n).join('.'); if (isCard(q)) { if (sel !== q) { sel = q; live.follow(q); } break; } }
    });

    // the preview stays open from one visit to the next
    if (localStorage.getItem('sccl-cms-pb-live') === '1') setTimeout(() => { if (host.isConnected) { live.toggle(true); render(); } }, 0);
    render();
    return {
      render, reveal,
      close: live.close,
      refreshPreview: () => live.update(true),
    };
  };
  C.views.productBuilder.liveOn = false;
  /* leaving the editor: the live preview goes with it */
  C.views.productBuilder.closeAll = () => {
    document.querySelectorAll('.pb-live').forEach((x) => x.remove());
    document.body.classList.remove('pb-live-on');
  };
})(window.CMS);
