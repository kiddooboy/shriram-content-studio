/* Content lists (CMS-004), export (CMS-050), categories, templates & blocks library (CMS-008/009) */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, R = C.rules, UI = C.ui;
  C.views = C.views || {};

  const listState = {};

  C.views.list = (el, { params, query }) => {
    const type = params.type;
    const key = type;
    if (!listState[key] || query.toString()) {
      listState[key] = { status: query.get('status') || 'all', cat: '', author: '', owner: query.get('owner') || '', month: '', q: '', sort: 'updated', dir: 'desc', page: 1, sel: new Set() };
    }
    const st = listState[key];
    const label = { article: 'Articles', product: 'Product Pages' }[type] || 'Pages';
    const one = { article: 'Article', product: 'Product Page' }[type] || 'Page';
    const PR = C.products;
    const items = S.content(type);

    const tabs = [['all', 'All'], ['draft', 'Draft'], ['review', 'In Review'], ['changes', 'Changes Requested'], ['approved', 'Approved'], ['scheduled', 'Scheduled'], ['published', 'Published'], ['live', 'Live on site'], ['failed', 'Failed'], ['unpublished', 'Unpublished'], ['rejected', 'Rejected']];
    const tabMatch = (c, s) => (s === 'all' ? true : s === 'live' ? !!c.live : c.status === s);

    const filtered = () => {
      const q = st.q.trim().toLowerCase();
      let list = items.filter((c) => tabMatch(c, st.status)
        && (!st.cat || c.category === st.cat)
        && (!st.author || c.authorId === st.author)
        && (!st.owner || c.owner === st.owner)
        && (!st.month || (c.updatedAt || '').slice(0, 7) === st.month)
        && (!q || [c.title, c.slug, c.id, c.summary, R.pathOf(c)].some((x) => String(x || '').toLowerCase().includes(q))));
      const dir = st.dir === 'asc' ? 1 : -1;
      const val = (c) => ({ title: (c.title || '').toLowerCase(), updated: c.updatedAt || '', status: R.statusLabel(c.status), category: S.categoryName(c.category), author: (S.author(c.authorId) || {}).fullName || '' }[st.sort]);
      list.sort((a, b) => (val(a) > val(b) ? dir : val(a) < val(b) ? -dir : 0));
      return list;
    };

    const draw = () => {
      const list = filtered();
      const per = 15;
      const pages = Math.max(1, Math.ceil(list.length / per));
      st.page = Math.min(st.page, pages);
      const slice = list.slice((st.page - 1) * per, st.page * per);
      const months = [...new Set(items.map((c) => (c.updatedAt || '').slice(0, 7)))].filter(Boolean).sort().reverse();
      const cats = S.state.categories.filter((c) => c.for === (type === 'product' ? 'page' : type));
      const sortTh = (k, l, cls = '') => `<th class="sortable ${cls}" data-sort="${k}">${l}${st.sort === k ? `<span class="sort-ind">${st.dir === 'asc' ? '▲' : '▼'}</span>` : ''}</th>`;
      const allSel = slice.length && slice.every((c) => st.sel.has(c.id));

      el.innerHTML = `
        <div class="page-head">
          <div><h1>${label} ${R.can('content.create') ? `<button class="btn btn-sm btn-pill" id="l-add">${UI.icon('plus', 'sm')}Add New ${one}</button>` : ''}</h1>
          <div class="sub">${type === 'article' ? 'Blog articles published under /blogs/. Each article uses an approved author profile.' : type === 'product' ? 'The website’s loan product and calculator pages. Each keeps its address and the website’s design; you edit its words, sections and blocks, and publishing updates the website.' : 'Website pages built from approved templates and blocks.'}</div></div>
          <div class="head-actions"><button class="btn" id="l-export">${UI.icon('download', 'sm')}Export CSV</button></div>
        </div>
        <div class="tabs">${tabs.map(([k, l]) => { const c = items.filter((x) => tabMatch(x, k)).length; return k === 'all' || c ? `<button class="tab ${st.status === k ? 'on' : ''}" data-tab="${k}">${l} <span class="n">${c}</span></button>` : ''; }).join('')}</div>
        <div class="table-wrap">
          <div class="toolbar">
            <select class="select" id="l-bulk" aria-label="Bulk actions"><option value="">Bulk actions</option><option value="submit">Submit for review</option><option value="export">Export selected</option><option value="trash">Delete drafts</option></select>
            <button class="btn btn-sm" id="l-apply" style="height:30px">Apply</button>
            <span class="tb-gap"></span>
            <select class="select" id="l-cat" aria-label="Category"><option value="">${type === 'article' ? 'All categories' : 'All sections'}</option>${cats.map((c) => `<option value="${c.id}" ${st.cat === c.id ? 'selected' : ''}>${U.esc(c.name)}</option>`).join('')}</select>
            ${type === 'article' ? `<select class="select" id="l-author" aria-label="Author"><option value="">All authors</option>${S.state.authors.map((a) => `<option value="${a.id}" ${st.author === a.id ? 'selected' : ''}>${U.esc(a.fullName)}</option>`).join('')}</select>` : ''}
            <select class="select" id="l-owner" aria-label="Owner"><option value="">All owners</option>${[...new Set(S.state.content.map((c) => c.owner))].map((id) => [id, S.userName(id)]).sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => `<option value="${U.esc(id)}" ${st.owner === id ? 'selected' : ''}>${U.esc(name)}</option>`).join('')}</select>
            <select class="select" id="l-month" aria-label="Date"><option value="">All dates</option>${months.map((m) => `<option value="${m}" ${st.month === m ? 'selected' : ''}>${new Date(m + '-01').toLocaleString('en-IN', { month: 'long', year: 'numeric' })}</option>`).join('')}</select>
            <div class="search">${UI.icon('search', 'sm')}<input class="input" id="l-q" placeholder="Search ${label.toLowerCase()}" value="${U.esc(st.q)}"></div>
          </div>
          <div class="table-scroll"><table class="t">
            <thead><tr><th class="cb"><input type="checkbox" id="l-all" ${allSel ? 'checked' : ''} aria-label="Select all"></th>${sortTh('title', 'Title')}${type === 'article' ? sortTh('author', 'Author') : type === 'product' ? '<th>Kind</th>' : '<th>Template</th>'}${sortTh('category', type === 'article' ? 'Category' : 'Section', 'hide-md')}${sortTh('status', 'Status')}<th class="hide-lg">Owner</th>${sortTh('updated', 'Updated')}</tr></thead>
            <tbody>${slice.length ? slice.map((c) => {
              const a = S.author(c.authorId);
              const chk = R.checkSummary(R.checks(c));
              return `<tr class="${st.sel.has(c.id) ? 'sel' : ''}">
                <td class="cb"><input type="checkbox" data-sel="${c.id}" ${st.sel.has(c.id) ? 'checked' : ''} aria-label="Select ${U.esc(c.title)}"></td>
                <td><a class="row-title" href="#/edit/${type}/${c.id}">${U.esc(c.title || '(no title)')}</a>${c.status === 'draft' && c.live ? ' <span class="chip t-orange" style="height:19px;font-size:11px">Update in progress</span>' : ''}${type === 'product' && PR && PR.isProtected(c) ? ` <span class="chip t-gray" style="height:19px;font-size:11px" title="The website’s menus link to this page, so its address is fixed and it stays live">${UI.icon('lock', 'xs')}In menus</span>` : ''}
                  <div class="row-sub mono">${c.id} · ${U.esc(R.pathOf(c))}${chk.errors ? ` · <span style="color:var(--red)">${U.plural(chk.errors, 'issue')}</span>` : ''}</div>
                  <div class="row-actions"><a href="#/edit/${type}/${c.id}">Edit</a><span class="sep">|</span><button data-prev="${c.id}">Preview</button>${c.live ? `<span class="sep">|</span><a href="${U.esc(R.siteUrl(c))}" target="_blank" rel="noopener">View live</a>` : ''}<span class="sep">|</span><button data-hist="${c.id}">History</button>${!c.live && !c.publishLog.some((p) => p.result === 'success') && R.can('content.delete') ? `<span class="sep">|</span><button class="danger" data-del="${c.id}">Delete</button>` : ''}</div></td>
                <td class="c-author">${type === 'article' ? (a ? `<div class="row">${UI.avatar({ name: a.fullName })}<div><div class="small" style="font-weight:500">${U.esc(a.fullName)}</div>${a.live ? '' : '<div class="tiny" style="color:var(--orange)">Not approved</div>'}</div></div>` : '<span class="muted">—</span>') : type === 'product' ? `<span class="small">${U.esc(PR ? PR.kindOf(c.page) : 'Product page')}</span><div class="tiny muted">${U.plural(((c.page || {}).sections || []).length, 'section')}</div>` : `<span class="small">${U.esc((R.TEMPLATES[c.template] || {}).name || c.template)}</span>`}</td>
                <td class="small">${U.esc(S.categoryName(c.category))}</td>
                <td>${UI.status(c.status)}${c.live ? `<div class="live-v">${UI.icon('check', 'xs')}Live · v${c.live.v}</div>` : ''}${c.schedule ? `<div class="tiny muted" style="margin-top:4px">${c.schedule.action === 'publish' ? 'Live' : 'Down'} ${U.fmtDateTime(c.schedule.at)}</div>` : ''}</td>
                <td><div class="row">${UI.avatar(S.user(c.owner))}<span class="small">${U.esc(S.userName(c.owner).split(' ')[0])}</span></div></td>
                <td class="small nowrap">${U.fmtDate(c.updatedAt)}<div class="tiny muted">${U.fmtTime(c.updatedAt)}</div></td>
              </tr>`;
            }).join('') : `<tr><td colspan="7">${UI.empty('search', `No ${label.toLowerCase()} found`, 'Try a different filter or search.')}</td></tr>`}</tbody>
          </table></div>
          <div class="table-foot"><span>${U.plural(list.length, 'item')}${st.sel.size ? ` · ${st.sel.size} selected` : ''}</span>
            <div class="pager"><button class="icon-btn sm" id="l-prev" ${st.page <= 1 ? 'disabled' : ''} aria-label="Previous page">${UI.icon('chevL', 'sm')}</button><span>Page ${st.page} of ${pages}</span><button class="icon-btn sm" id="l-next" ${st.page >= pages ? 'disabled' : ''} aria-label="Next page">${UI.icon('chevR', 'sm')}</button></div></div>
        </div>`;

      const $ = (s) => el.querySelector(s);
      const add = $('#l-add');
      if (add) add.onclick = () => (type === 'page' ? C.views.pickTemplate() : C.app.go(`#/edit/${type}/new`));
      el.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { st.status = b.dataset.tab; st.page = 1; st.sel.clear(); draw(); }; });
      el.querySelectorAll('[data-sort]').forEach((th) => { th.onclick = () => { if (st.sort === th.dataset.sort) st.dir = st.dir === 'asc' ? 'desc' : 'asc'; else { st.sort = th.dataset.sort; st.dir = th.dataset.sort === 'updated' ? 'desc' : 'asc'; } draw(); }; });
      [['#l-cat', 'cat'], ['#l-author', 'author'], ['#l-owner', 'owner'], ['#l-month', 'month']].forEach(([s, k]) => { const x = $(s); if (x) x.onchange = () => { st[k] = x.value; st.page = 1; draw(); }; });
      const q = $('#l-q');
      q.oninput = U.debounce(() => { st.q = q.value; st.page = 1; draw(); const n = $('#l-q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 200);
      $('#l-all').onchange = (e) => { slice.forEach((c) => (e.target.checked ? st.sel.add(c.id) : st.sel.delete(c.id))); draw(); };
      el.querySelectorAll('[data-sel]').forEach((cb) => { cb.onchange = () => { cb.checked ? st.sel.add(cb.dataset.sel) : st.sel.delete(cb.dataset.sel); draw(); }; });
      $('#l-prev').onclick = () => { st.page--; draw(); };
      $('#l-next').onclick = () => { st.page++; draw(); };
      el.querySelectorAll('[data-prev]').forEach((b) => { b.onclick = () => C.preview.open(S.get(b.dataset.prev)); });
      el.querySelectorAll('[data-hist]').forEach((b) => { b.onclick = () => C.views.historyModal(S.get(b.dataset.hist)); });
      el.querySelectorAll('[data-del]').forEach((b) => { b.onclick = () => deleteDraft(S.get(b.dataset.del), draw); });
      $('#l-export').onclick = () => exportCsv(list, `${type}s`);
      $('#l-apply').onclick = async () => {
        const action = $('#l-bulk').value;
        const sel = items.filter((c) => st.sel.has(c.id));
        if (!action) return UI.toast('Choose a bulk action', 'warn');
        if (!sel.length) return UI.toast('Select at least one item', 'warn');
        if (action === 'export') return exportCsv(sel, `${type}s-selected`);
        if (action === 'submit') {
          let ok = 0; const fails = [];
          sel.forEach((c) => { if (['draft', 'changes'].includes(c.status)) { const r = R.transition(c, 'review', { silent: true }); r.ok ? ok++ : fails.push(`${c.id}: ${r.error}`); } else fails.push(`${c.id}: not a draft`); });
          S.save();
          UI.toast(`${U.plural(ok, 'item')} submitted for review${fails.length ? ` · ${fails.length} skipped` : ''}`, fails.length ? 'warn' : 'ok', 4500);
          if (fails.length) console.info(fails.join('\n'));
          st.sel.clear(); draw(); C.app.renderTop();
        }
        if (action === 'trash') {
          const del = sel.filter((c) => !c.live && !c.publishLog.some((p) => p.result === 'success'));
          if (!del.length) return UI.toast('Only drafts that were never published can be deleted', 'warn');
          if (!(await UI.confirm(`Delete ${U.plural(del.length, 'draft')}?`, 'Deleted drafts cannot be recovered. Published content must be unpublished instead.', { ok: 'Delete', danger: true }))) return;
          del.forEach((c) => { S.state.content.splice(S.state.content.indexOf(c), 1); S.log('Deleted draft', R.target(c), c.id); });
          S.save(); st.sel.clear(); draw();
          UI.toast(`${U.plural(del.length, 'draft')} deleted`, 'ok');
        }
      };
    };
    draw();
  };

  async function deleteDraft(c, after) {
    if (!(await UI.confirm('Delete this draft?', `“${U.esc(c.title || '(no title)')}” will be removed. This cannot be undone.`, { ok: 'Delete', danger: true }))) return;
    S.state.content.splice(S.state.content.indexOf(c), 1);
    S.log('Deleted draft', R.target(c), c.id);
    S.save();
    UI.toast('Draft deleted', 'ok');
    after && after();
  }
  C.views.deleteDraft = deleteDraft;

  function exportCsv(list, name) {
    const rows = [['ID', 'Type', 'Title', 'Status', 'Web address', 'Live URL', 'Live version', 'Category', 'Author', 'Owner', 'SEO title', 'Meta description', 'Index', 'Created', 'Updated']];
    list.forEach((c) => rows.push([c.id, c.type, c.title, R.statusLabel(c.status), R.pathOf(c), c.live ? S.state.settings.prodBase + R.pathOf(c) : '', c.live ? 'v' + c.live.v : '', S.categoryName(c.category), (S.author(c.authorId) || {}).fullName || '', S.userName(c.owner), c.seo.title, c.seo.description, c.seo.index ? 'yes' : 'no', c.createdAt, c.updatedAt]));
    U.download(`sccl-cms-${name}-${new Date().toISOString().slice(0, 10)}.csv`, U.csvStringify(rows));
    S.log('Exported content list', { kind: 'system', id: '', title: name }, U.plural(list.length, 'row'));
    S.save();
    UI.toast(`Exported ${U.plural(list.length, 'row')}`, 'ok');
  }
  C.views.exportCsv = exportCsv;

  /* Version history quick view from list rows */
  C.views.historyModal = (it) => {
    const rows = [...it.versions].reverse();
    UI.modal({
      title: `Version history · ${U.esc(U.truncate(R.titleOf(it), 50))}`, width: 640,
      body: `<div class="vlist" style="margin:0 -22px">${rows.map((v) => `<div class="vrow"><span class="vnum">v${v.v}</span><div class="grow"><div>${U.esc(v.note || 'Saved')}</div><div class="small muted">${U.esc(S.userName(v.by))} · ${U.fmtDateTime(v.at)}</div></div>${it.live && it.live.v === v.v ? '<span class="chip t-live">Live</span>' : ''}${it.approval && it.approval.v === v.v ? '<span class="chip t-green">Approved</span>' : ''}</div>`).join('')}</div>`,
      actions: [{ label: 'Open editor', kind: 'primary', onClick: () => C.app.go(R.editHref(it)) }],
    });
  };

  /* Template picker for new pages (CMS-008) */
  C.views.pickTemplate = () => {
    if (!R.can('content.create')) return UI.toast('Your role cannot create pages', 'warn');
    UI.modal({
      title: 'Create a page from an approved layout', width: 820,
      body: `<p class="muted">Pick a template. Each one starts with the approved blocks for that kind of page; mandatory disclaimers are locked in.</p>
        <div class="tpl-grid" style="grid-template-columns:repeat(auto-fill,minmax(230px,1fr))">${Object.entries(R.TEMPLATES).map(([k, t]) => `
          <button class="box" data-tpl="${k}" style="text-align:left;padding:16px;cursor:pointer;font:inherit;color:inherit">
            <div class="row" style="margin-bottom:8px"><span class="bico" style="width:34px;height:34px;border-radius:10px;background:var(--accent-soft);color:var(--accent-text);display:grid;place-items:center">${UI.icon('layout')}</span><b style="font-size:14.5px">${U.esc(t.name)}</b></div>
            <div class="small muted" style="margin-bottom:10px">${U.esc(t.desc)}</div>
            <div class="row wrap" style="gap:4px">${t.blocks.map((b) => `<span class="role-chip">${U.esc(R.BLOCKS[b].label)}</span>`).join('')}</div>
          </button>`).join('')}</div>`,
      onOpen: (el, close) => el.querySelectorAll('[data-tpl]').forEach((b) => { b.onclick = () => { close(); C.app.go(`#/edit/page/new?template=${b.dataset.tpl}`); }; }),
    });
  };

  /* Categories */
  C.views.categories = (el) => {
    const canM = R.can('categories.manage');
    const count = (c) => S.state.content.filter((x) => x.category === c.id).length;
    el.innerHTML = `
      <div class="page-head"><div><div class="crumbs"><a href="#/content/article">Articles</a> › Categories</div><h1>Categories</h1><div class="sub">Article categories and page sections used for filtering, breadcrumbs and bulk upload.</div></div></div>
      <div class="editor-grid">
        <div class="table-wrap"><table class="t"><thead><tr><th>Name</th><th>Slug</th><th>Used for</th><th class="right">Items</th><th></th></tr></thead><tbody>
          ${S.state.categories.map((c) => `<tr><td><b>${U.esc(c.name)}</b><div class="row-sub mono">${c.id}</div></td><td class="mono small">${U.esc(c.slug)}</td><td><span class="role-chip">${c.for === 'article' ? 'Articles' : 'Pages'}</span></td><td class="right num">${count(c)}</td>
            <td class="right">${canM ? `<button class="btn btn-sm btn-ghost" data-ren="${c.id}">Rename</button> <button class="btn btn-sm btn-ghost btn-danger" data-del="${c.id}" ${count(c) ? 'disabled title="In use"' : ''}>Delete</button>` : ''}</td></tr>`).join('')}
        </tbody></table></div>
        <div class="editor-side" style="position:static">${UI.box({ title: 'Add New Category', icon: 'tag', collapsible: false, body: canM ? `
          <div class="field"><label for="c-n">Name</label><input class="input" id="c-n" placeholder="e.g. Tax Planning"></div>
          <div class="field"><label for="c-f">Used for</label><select class="select" id="c-f"><option value="article">Articles</option><option value="page">Pages</option></select></div>
          <button class="btn btn-primary" id="c-add">Add Category</button>` : '<p class="muted small">Only SEO managers and administrators can manage categories.</p>' })}</div>
      </div>`;
    const add = el.querySelector('#c-add');
    if (add) add.onclick = () => {
      const name = el.querySelector('#c-n').value.trim();
      if (!name) return UI.toast('Enter a name', 'warn');
      const slug = U.slugify(name);
      if (S.state.categories.some((c) => c.slug === slug)) return UI.toast('A category with this name already exists', 'err');
      const cat = { id: S.next('category', 'CAT-', 2), name, slug, for: el.querySelector('#c-f').value };
      S.state.categories.push(cat);
      S.log('Created category', { kind: 'category', id: cat.id, title: name });
      S.save(); UI.toast('Category added', 'ok'); C.app.refresh();
    };
    el.querySelectorAll('[data-ren]').forEach((b) => { b.onclick = async () => {
      const c = S.category(b.dataset.ren);
      const v = await UI.prompt({ title: 'Rename category', label: 'Name', value: c.name });
      if (!v) return;
      S.log('Renamed category', { kind: 'category', id: c.id, title: v }, `${c.name} → ${v}`);
      c.name = v; S.save(); C.app.refresh();
    }; });
    el.querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => {
      const c = S.category(b.dataset.del);
      if (!(await UI.confirm('Delete category?', `“${U.esc(c.name)}” is not used by any content.`, { ok: 'Delete', danger: true }))) return;
      S.state.categories.splice(S.state.categories.indexOf(c), 1);
      S.log('Deleted category', { kind: 'category', id: c.id, title: c.name });
      S.save(); C.app.refresh();
    }; });
  };

  /* Templates & approved blocks library */
  C.views.templates = (el) => {
    el.innerHTML = `
      <div class="page-head"><div><div class="crumbs"><a href="#/content/page">Pages</a> › Templates & Blocks</div><h1>Templates & Blocks</h1><div class="sub">Approved page layouts and the building blocks they use. Blocks match what the current website already uses; editors can reorder and fill them but cannot add custom code.</div></div>
        <div class="head-actions">${R.can('content.create') ? `<button class="btn btn-primary" id="t-new">${UI.icon('plus', 'sm')}New Page</button>` : ''}</div></div>
      <h3 style="font-size:17px;margin:4px 0 12px">Page templates <span class="req-tag">CMS-008</span></h3>
      <div class="tpl-grid" style="margin-bottom:28px">${Object.entries(R.TEMPLATES).map(([k, t]) => `<div class="box"><div class="box-body">
        <div class="row" style="margin-bottom:6px"><b style="font-size:15px">${U.esc(t.name)}</b><span class="grow"></span><span class="role-chip">${S.state.content.filter((c) => c.template === k).length} pages</span></div>
        <p class="small muted">${U.esc(t.desc)}</p>
        <ol class="small" style="padding-left:18px;margin:0 0 12px;color:var(--text-2)">${t.blocks.map((b) => `<li>${U.esc(R.BLOCKS[b].label)}${R.BLOCKS[b].locked ? ` ${UI.icon('lock', 'xs')}` : ''}</li>`).join('')}</ol>
        <div class="small muted">Structured data: ${U.esc((R.SCHEMAS[t.schema] || {}).name || t.schema)}</div>
        ${R.can('content.create') ? `<button class="btn btn-sm" style="margin-top:12px" data-new="${k}">Use this template</button>` : ''}
      </div></div>`).join('')}</div>
      <h3 style="font-size:17px;margin:4px 0 12px">Approved blocks <span class="req-tag">CMS-009 · CMS-010</span></h3>
      <div class="table-wrap"><table class="t"><thead><tr><th>Block</th><th>What it is for</th><th>Editable fields</th><th>Rules</th></tr></thead><tbody>
        ${Object.entries(R.BLOCKS).map(([k, b]) => `<tr><td><div class="row"><span class="bico" style="width:30px;height:30px;border-radius:9px;background:var(--fill-2);display:grid;place-items:center">${UI.icon(b.icon, 'sm')}</span><b>${U.esc(b.label)}</b></div></td><td class="small">${U.esc(b.desc)}</td><td class="small muted">${b.fields.filter((f) => f.type !== 'note').map((f) => U.esc(f.label.split(' (')[0])).join(', ') || 'None'}</td><td class="small">${b.locked ? `${UI.icon('lock', 'xs')} Text comes from Compliance; only admins can remove it` : k === 'embed' ? 'Developer-owned component; editors only choose which one' : 'Plain text, links checked; no HTML or scripts'}</td></tr>`).join('')}
      </tbody></table></div>`;
    const n = el.querySelector('#t-new');
    if (n) n.onclick = () => C.views.pickTemplate();
    el.querySelectorAll('[data-new]').forEach((b) => { b.onclick = () => C.app.go(`#/edit/page/new?template=${b.dataset.new}`); });
  };
})(window.CMS);
