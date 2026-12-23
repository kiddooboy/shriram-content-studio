/* Article, page and product page editor: WordPress classic-editor layout, Apple styling.
   Left: title, address, text editor, page blocks or the product page builder (views/product-builder.js),
   summary, SEO, related links, comments, versions.
   Right: Publish box, checks, category, author, main image, page details, structured data, disclosures. */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, R = C.rules, UI = C.ui, Z = C.sanitize;
  C.views = C.views || {};
  const FIELDS = ['title', 'slug', 'category', 'summary', 'body', 'blocks', 'template', 'authorId', 'imageId', 'imageAlt', 'imageDecorative', 'related', 'seo', 'disclaimers', 'listing', 'page'];
  const esc = U.esc;

  /* ------------------------------------------------------------------ */
  /* Rich text editor (CMS-006): word-processor style, cleaned output     */
  /* ------------------------------------------------------------------ */
  const decorate = (html) => String(html || '')
    .replace(/<span data-var="([a-z0-9_]+)">\{\{[^}]*\}\}<\/span>/gi, '{{$1}}')
    .replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (m, k) => `<span data-var="${k.toLowerCase()}" class="var-token" contenteditable="false">{{${k.toLowerCase()}}}</span>`);
  const undecorate = (html) => Z.html(html).replace(/<span data-var="([a-z0-9_]+)">\{\{[a-z0-9_]+\}\}<\/span>/g, '{{$1}}');
  const pretty = (html) => html.replace(/(<\/(p|h2|h3|h4|ul|ol|li|table|thead|tbody|tr|blockquote|figure)>|<br>|<hr>)/g, '$1\n').replace(/\n{2,}/g, '\n');
  const paint = (root) => {
    root.querySelectorAll('img[data-media]').forEach((img) => {
      const m = S.media(img.dataset.media);
      const url = S.mediaUrl(img.dataset.media);
      if (url && img.getAttribute('src') !== url) img.src = url;
      img.classList.toggle('no-alt', !img.hasAttribute('alt') && !(m && (m.alt || m.decorative)));
    });
    root.querySelectorAll('a').forEach((a) => a.classList.toggle('bad-link', R.checkLink(a.getAttribute('href')).level === 'error'));
  };

  const linkModal = () => new Promise((res) => {
    UI.modal({
      title: 'Insert link', width: 480, onClose: () => res(null),
      body: `<div class="field"><label for="lk-u">Address</label><input class="input" id="lk-u" placeholder="/loan-against-mutual-fund or https://…"><div class="hint" id="lk-h">Internal pages start with /. Only https://, mailto: and tel: links are allowed. Test-site addresses are blocked.</div></div>
        <div class="field"><label for="lk-t">Text to show <span class="muted" style="font-weight:400">(optional)</span></label><input class="input" id="lk-t"></div>
        <label class="check"><input type="checkbox" id="lk-b"> Open in a new tab</label>`,
      actions: [{ label: 'Cancel', onClick: () => res(null) }, {
        label: 'Insert link', kind: 'primary', onClick: ({ el }) => {
          const u = el.querySelector('#lk-u').value.trim();
          const h = el.querySelector('#lk-h');
          const chk = R.checkLink(u);
          if (!u || chk.level === 'error') { h.textContent = u ? `${chk.msg}. This link cannot be used.` : 'Enter an address.'; h.className = 'hint err'; el.querySelector('#lk-u').classList.add('invalid'); return false; }
          if (chk.level === 'warn' && !el.dataset.warned) { el.dataset.warned = '1'; h.textContent = `${chk.msg}. Click “Insert link” again to use it anyway.`; h.className = 'hint warn'; return false; }
          res({ url: u, text: el.querySelector('#lk-t').value.trim(), blank: el.querySelector('#lk-b').checked });
        },
      }],
    });
  });

  function buildRte(host, { html = '', full = true, disabled = false, onChange, minHeight }) {
    host.innerHTML = `<div class="rte">
      <div class="rte-bar" ${disabled ? 'hidden' : ''}>
        ${full ? '<select class="select" data-r="fmt" aria-label="Text style"><option value="p">Paragraph</option><option value="h2">Heading 2</option><option value="h3">Heading 3</option><option value="h4">Heading 4</option></select><span class="sepv"></span>' : ''}
        <button type="button" class="icon-btn" data-c="bold" title="Bold (Ctrl+B)"><b>B</b></button>
        <button type="button" class="icon-btn" data-c="italic" title="Italic (Ctrl+I)"><i style="font-family:Georgia,serif">I</i></button>
        ${full ? '<button type="button" class="icon-btn" data-c="underline" title="Underline (Ctrl+U)"><u>U</u></button>' : ''}
        <span class="sepv"></span>
        <button type="button" class="icon-btn" data-c="insertUnorderedList" title="Bulleted list">${UI.icon('ul', 'sm')}</button>
        <button type="button" class="icon-btn" data-c="insertOrderedList" title="Numbered list">${UI.icon('ol', 'sm')}</button>
        ${full ? `<button type="button" class="icon-btn" data-c="keypoints" title="Key points: a title and a sentence or two each">${UI.icon('list', 'sm')}</button>` : ''}
        ${full ? `<button type="button" class="icon-btn" data-c="quote" title="Quote">${UI.icon('quote', 'sm')}</button>` : ''}
        <span class="sepv"></span>
        <button type="button" class="icon-btn" data-c="link" title="Insert link">${UI.icon('link', 'sm')}</button>
        <button type="button" class="icon-btn" data-c="unlink" title="Remove link">${UI.icon('unlink', 'sm')}</button>
        ${full ? `<button type="button" class="icon-btn" data-c="table" title="Insert table">${UI.icon('table', 'sm')}</button><button type="button" class="icon-btn" data-c="image" title="Insert image from the media library">${UI.icon('image', 'sm')}</button>` : ''}
        <button type="button" class="icon-btn var-btn" data-c="var" title="Insert variable">{{ }}</button>
        <span class="sepv"></span>
        <button type="button" class="icon-btn" data-c="removeFormat" title="Clear formatting">${UI.icon('clear', 'sm')}</button>
        ${full ? `<button type="button" class="icon-btn" data-c="undo" title="Undo (Ctrl+Z)">${UI.icon('undo', 'sm')}</button><button type="button" class="icon-btn" data-c="redo" title="Redo (Ctrl+Y)">${UI.icon('redo', 'sm')}</button>
          <div class="seg" data-r="mode"><button type="button" class="on" data-m="visual">Visual</button><button type="button" data-m="html">HTML</button></div>` : ''}
      </div>
      <div class="rte-area" contenteditable="${disabled ? 'false' : 'true'}" role="textbox" aria-multiline="true" aria-label="${full ? 'Body text' : 'Text'}" data-placeholder="${full ? 'Start writing, or paste from Word or Google Docs. Formatting is cleaned automatically.' : 'Write text…'}" style="${minHeight ? `min-height:${minHeight}px;padding:14px 16px;font-size:15px` : ''}"></div>
      ${full ? '<textarea class="rte-html" hidden aria-label="HTML source" spellcheck="false"></textarea>' : ''}
      ${full ? '<div class="rte-status"><span data-r="words"></span><span data-r="save"></span><span class="grow"></span><span class="rte-hint">The title is the H1 · use H2–H4 inside the text</span></div>' : ''}
    </div>`;
    const area = host.querySelector('.rte-area');
    const ta = host.querySelector('.rte-html');
    const bar = host.querySelector('.rte-bar');
    let mode = 'visual';
    let range = null;
    area.innerHTML = decorate(html);
    paint(area);
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* ignore */ }

    const api = {
      el: area,
      getHtml: () => (mode === 'html' ? undecorate(ta.value) : undecorate(area.innerHTML)),
      setHtml: (h) => { area.innerHTML = decorate(h); paint(area); },
      status: (words, saveTxt, dirtyFlag) => {
        const w = host.querySelector('[data-r="words"]');
        const s = host.querySelector('[data-r="save"]');
        if (w) w.textContent = `${U.plural(words, 'word')} · ${Math.max(1, Math.round(words / 200))} min read`;
        if (s) { s.textContent = saveTxt; s.className = dirtyFlag ? 'dot-dirty' : 'dot-ok'; }
      },
    };
    const emit = () => onChange && onChange(api.getHtml());
    const saveSel = () => { const s = getSelection(); if (s.rangeCount && area.contains(s.anchorNode)) range = s.getRangeAt(0).cloneRange(); };
    const restoreSel = () => { area.focus({ preventScroll: true }); if (range) { const s = getSelection(); s.removeAllRanges(); s.addRange(range); } };
    const exec = (cmd, val = null) => { restoreSel(); document.execCommand(cmd, false, val); paint(area); saveSel(); emit(); updState(); };
    const insert = (h) => exec('insertHTML', h);

    const updState = () => {
      if (!area.isConnected || mode !== 'visual') return;
      const s = getSelection();
      if (!s.rangeCount || !area.contains(s.anchorNode)) return;
      ['bold', 'italic', 'underline', 'insertUnorderedList', 'insertOrderedList'].forEach((c) => {
        const b = bar.querySelector(`[data-c="${c}"]`);
        if (b) { let on = false; try { on = document.queryCommandState(c); } catch (e) { /* ignore */ } b.classList.toggle('on', on); }
      });
      const fmt = bar.querySelector('[data-r="fmt"]');
      if (fmt) { let v = ''; try { v = String(document.queryCommandValue('formatBlock') || '').toLowerCase().replace(/[<>]/g, ''); } catch (e) { /* ignore */ } fmt.value = ['h2', 'h3', 'h4'].includes(v) ? v : 'p'; }
    };
    const onSel = () => { if (!area.isConnected) { document.removeEventListener('selectionchange', onSel); return; } updState(); };
    document.addEventListener('selectionchange', onSel);

    area.addEventListener('input', () => { emit(); });
    ['keyup', 'mouseup', 'blur'].forEach((ev) => area.addEventListener(ev, saveSel));
    area.addEventListener('paste', (e) => {
      e.preventDefault();
      const cd = e.clipboardData;
      const h = cd.getData('text/html');
      const t = cd.getData('text/plain');
      const clean = h ? decorate(undecorate(h)) : esc(t).split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
      document.execCommand('insertHTML', false, clean);
      paint(area); emit();
      if (h && /<script|on\w+=|javascript:/i.test(h)) UI.toast('Unsafe code was removed from the pasted content', 'warn');
    });
    area.addEventListener('drop', (e) => { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); UI.toast('Upload files in the Media library, then insert them from there', 'info'); } });
    bar.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });

    bar.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      const c = b.dataset.c;
      if (c === 'link') {
        saveSel();
        const sel = range ? range.toString() : '';
        const r = await linkModal();
        if (!r) return;
        const text = r.text || sel || r.url;
        if (range && !range.collapsed && !r.text) {
          exec('createLink', r.url);
          area.querySelectorAll(`a[href="${CSS.escape(r.url)}"]`).forEach((a) => (r.blank ? a.setAttribute('target', '_blank') : a.removeAttribute('target')));
          paint(area); emit();
        } else insert(`<a href="${esc(r.url)}"${r.blank ? ' target="_blank"' : ''}>${esc(text)}</a>&nbsp;`);
      } else if (c === 'quote') exec('formatBlock', '<blockquote>');
      else if (c === 'keypoints') insert('<dl><dt>Key point</dt><dd>Explain it in a sentence or two.</dd><dt>Another point</dt><dd>Explain it in a sentence or two.</dd></dl><p><br></p>');
      else if (c === 'table') insert('<table><thead><tr><th>Heading</th><th>Heading</th><th>Heading</th></tr></thead><tbody><tr><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr><tr><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr></tbody></table><p><br></p>');
      else if (c === 'image') {
        saveSel();
        C.views.mediaPicker({ kind: 'image', onPick: (m) => {
          const altAttr = m.alt ? ` alt="${esc(m.alt)}"` : m.decorative ? ' alt=""' : '';
          insert(`<img data-media="${m.id}"${altAttr} src="${esc(S.mediaUrl(m.id) || '')}">`);
          if (!m.alt && !m.decorative) UI.toast('This image has no alt text. Add it in the Media library.', 'warn', 4500);
        } });
      } else if (c === 'var') {
        saveSel();
        UI.menu(b, [{ header: 'Insert a variable' }, ...S.state.variables.map((v) => ({ label: `{{${v.key}}}`, kbd: U.truncate(R.renderVars(`{{${v.key}}}`), 18), onClick: () => insert(`<span data-var="${v.key}" class="var-token" contenteditable="false">{{${v.key}}}</span>&nbsp;`) }))], { width: 300 });
      } else exec(c);
    });
    const fmt = bar.querySelector('[data-r="fmt"]');
    if (fmt) fmt.addEventListener('change', () => exec('formatBlock', `<${fmt.value}>`));
    const seg = bar.querySelector('[data-r="mode"]');
    if (seg) seg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-m]');
      if (!b || b.dataset.m === mode) return;
      if (b.dataset.m === 'html') {
        ta.value = pretty(undecorate(area.innerHTML));
        ta.hidden = false; area.hidden = true; mode = 'html';
        bar.querySelectorAll('[data-c],[data-r="fmt"]').forEach((x) => { x.disabled = true; });
      } else {
        const raw = ta.value;
        const clean = undecorate(raw);
        area.innerHTML = decorate(clean); paint(area);
        ta.hidden = true; area.hidden = false; mode = 'visual';
        bar.querySelectorAll('[data-c],[data-r="fmt"]').forEach((x) => { x.disabled = false; });
        if (Z.hasUnsafe(raw)) UI.toast('Unsafe code was removed (scripts, event handlers or javascript: links)', 'warn', 4500);
        emit();
      }
      seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    });
    if (ta) ta.addEventListener('input', emit);
    return api;
  }
  C.views.buildRte = buildRte;

  /* ------------------------------------------------------------------ */
  /* Editor view                                                          */
  /* ------------------------------------------------------------------ */
  C.views.editor = (el, { params, query }) => {
    const type = params.type;
    if (C.app.editorTimer) clearInterval(C.app.editorTimer);
    let item;
    if (params.id === 'new') {
      if (!R.can('content.create')) { el.innerHTML = UI.empty('lock', 'You cannot create content', 'Your role does not include writing.', `<a class="btn" href="#/content/${type}">Back</a>`); return; }
      item = R.newContent(type, query.get('template') || 'product');
    } else item = S.get(params.id);
    if (!item || item.type !== type) { el.innerHTML = UI.empty('alert', 'Not found', 'This item does not exist or was deleted.', `<a class="btn" href="#/content/${type}">Back to list</a>`); return; }

    const d = U.clone(item);
    if (type === 'article' && !d.listing) d.listing = { featured: false, order: null };
    let dirty = false;
    let slugAuto = !item.slug && params.id === 'new';
    let editingSlug = false;
    let rte = null;
    let pb = null; // the product page builder
    const PR = C.products;
    const isProduct = type === 'product';
    const fixedAddress = isProduct && PR && PR.isProtected(item);
    const openBlocks = new Set();
    const locked = ['review', 'scheduled'].includes(item.status);
    const canContent = R.can('content.edit') && !locked;
    const canSeo = (R.can('content.seo') || R.can('content.edit')) && !locked;
    const canCanon = R.can('content.canonical') && !locked;
    const canRobots = R.can('content.robots') && !locked;
    const readOnly = !canContent && !canSeo;
    const dis = (flag) => (flag ? '' : 'disabled');
    const one = { article: 'Article', product: 'Product Page' }[type] || 'Page';
    const st = S.state.settings;

    /* ---------- markup ---------- */
    const permalinkHtml = () => {
      const isHome = R.isHome(item);
      const base = st.prodBase + (type === 'article' ? '/blogs/' : '/');
      if (editingSlug) return `<span>Address:</span><span class="url">${esc(base)}</span><input class="input" id="slug-in" value="${esc(d.slug)}" aria-label="Web address"><button class="btn btn-sm" id="slug-ok">OK</button><button class="btn btn-sm btn-plain" id="slug-cancel">Cancel</button>`;
      return `<span>Address:</span><span class="url">${esc(base)}<b>${esc(d.slug || (isHome ? '' : '…'))}</b></span>${fixedAddress ? `<span class="chip" title="The website’s menus link to this page, so its address stays and it stays live">${UI.icon('lock', 'xs')}Fixed: in the website’s menus</span>` : !isHome && canContent ? '<button class="btn btn-sm btn-ghost" id="slug-edit">Edit</button>' : ''}${item.live && R.pathOf(d) !== R.pathOf(item, (R.versionSnap(item, item.live.v) || {}).slug) ? `<span class="chip t-orange">${UI.icon('alert', 'xs')}Live address changes: a redirect will be needed</span>` : ''}`;
    };

    const bannersHtml = () => {
      const b = [];
      const lastChange = (item.comments || []).filter((c) => c.kind === 'change').slice(-1)[0];
      if (S.state.env === 'prod') b.push(['warn', 'alert', '<b>Production.</b> Changes you publish here appear on the live website.']);
      if (readOnly && !locked) b.push(['info', 'eye', `<b>View only.</b> Your role (${S.me().roles.map(R.roleLabel).join(', ')}) cannot edit this ${one.toLowerCase()}. You can preview it${R.can('content.review') ? ', comment' : ''}${R.actions(item).length ? ' and use the actions in the Publish box' : ''}.`]);
      if (item.status === 'review') b.push(['info', 'lock', `<b>In review — locked.</b> Submitted by ${esc(S.userName(item.submittedBy || item.owner))} ${U.rel(item.updatedAt)}. Withdraw it to make changes.`]);
      if (item.status === 'scheduled' && item.schedule) b.push(['info', 'calendar', `<b>Scheduled to go live ${U.fmtDateTime(item.schedule.at)} ${U.tzLabel()}.</b> Cancel the schedule to make changes.`]);
      if (item.status === 'changes' && lastChange) b.push(['warn', 'edit', `<b>Changes requested by ${esc(S.userName(lastChange.by))}:</b> ${esc(lastChange.text)}`]);
      if (item.status === 'rejected') b.push(['err', 'x', '<b>Rejected.</b> Edit and save to reopen it as a draft.']);
      if (item.status === 'failed') b.push(['err', 'alert', `<b>Publishing failed.</b> ${esc(item.lastError || '')}`]);
      if (item.live && item.status !== 'published') b.push(['info', 'globe', `<b>Live version v${item.live.v} stays on the website</b> until this update is ${item.status === 'approved' ? 'published' : 'approved and published'}. <a href="${esc(R.siteUrl(item))}" target="_blank" rel="noopener">View live</a>`]);
      if (item.schedule && item.schedule.action === 'unpublish') b.push(['warn', 'calendar', `<b>Take-down scheduled</b> for ${U.fmtDateTime(item.schedule.at)} ${U.tzLabel()}.`]);
      return b.map(([k, i, t]) => `<div class="banner ${k}">${UI.icon(i)}<div>${t}</div></div>`).join('');
    };

    const seoBody = () => (isProduct ? `
      <div class="snippet" id="snip"></div>
      <div class="field"><label for="f-seo-t">SEO title <span class="req">*</span><span class="grow"></span><span class="counter" id="c-title"></span></label>
        <input class="input" id="f-seo-t" data-f="seo.title" value="${esc(d.seo.title)}" placeholder="Shown in search results and browser tabs" ${dis(canSeo)}><div class="meter" id="m-title"><i></i></div></div>
      <div class="field"><label for="f-seo-d">Meta description <span class="req">*</span><span class="grow"></span><span class="counter" id="c-desc"></span></label>
        <textarea class="textarea" id="f-seo-d" data-f="seo.description" style="min-height:70px" placeholder="A short description search engines may show under the title" ${dis(canSeo)}>${esc(d.seo.description)}</textarea><div class="meter" id="m-desc"><i></i></div>
        <div class="hint">The website needs both. Guidance: title ${st.seoTitleMin}–${st.seoTitleMax} characters, description ${st.metaMin}–${st.metaMax}. Variables such as {{rate_from}} work here and in the page’s text.</div></div>
      <div class="hint" style="margin-bottom:6px">${UI.icon('info', 'xs')} The page’s H1 is the hero heading. Its canonical address is its own web address, and its structured data comes from the page (Page details).</div>
      <div class="switch-row"><div><div class="t">Show in search results (index)</div><div class="d">Off adds noindex and leaves the page out of the XML sitemap.${canRobots ? '' : ' Only SEO managers can change this.'}</div></div>${UI.toggle('data-f="seo.index"', d.seo.index !== false, !canRobots)}</div>` : `
      <div class="snippet" id="snip"></div>
      <div class="field"><label for="f-seo-t">SEO title <span class="grow"></span><span class="counter" id="c-title"></span></label>
        <input class="input" id="f-seo-t" data-f="seo.title" value="${esc(d.seo.title)}" placeholder="${esc(d.title || 'Shown in search results and browser tabs')}" ${dis(canSeo)}><div class="meter" id="m-title"><i></i></div></div>
      <div class="field"><label for="f-seo-d">Meta description <span class="grow"></span><span class="counter" id="c-desc"></span></label>
        <textarea class="textarea" id="f-seo-d" data-f="seo.description" style="min-height:70px" placeholder="A short description search engines may show under the title" ${dis(canSeo)}>${esc(d.seo.description)}</textarea><div class="meter" id="m-desc"><i></i></div>
        <div class="hint">Guidance: title ${st.seoTitleMin}–${st.seoTitleMax} characters, description ${st.metaMin}–${st.metaMax}. You can use variables such as {{rate_from}}.</div></div>
      <div class="grid-2">
        <div class="field"><label for="f-h1">Main heading (H1)</label><input class="input" id="f-h1" data-f="seo.h1" value="${esc(d.seo.h1)}" placeholder="Same as the title" ${dis(canSeo)}><div class="hint">Leave empty to use the title.</div></div>
        <div class="field"><label for="f-can">Canonical URL ${canCanon ? '' : UI.icon('lock', 'xs')}</label><input class="input" id="f-can" data-f="seo.canonical" value="${esc(d.seo.canonical)}" placeholder="${esc(R.canonicalDefault(d))}" ${dis(canCanon)}><div class="hint">${canCanon ? 'Leave empty to point to itself. Must be a full live-site address.' : 'Only SEO managers can change this.'}</div></div>
      </div>
      ${type === 'article' ? `<div class="field"><label for="f-crumb">Breadcrumb label</label><input class="input" id="f-crumb" data-f="seo.crumb" value="${esc(d.seo.crumb || '')}" placeholder="${esc(d.title || 'Same as the title')}" ${dis(canSeo)}><div class="hint">What the website’s breadcrumb trail calls this article. Leave empty to use the title.</div></div>` : ''}
      <div class="switch-row"><div><div class="t">Show in search results (index)</div><div class="d">Off adds noindex and removes the page from the XML sitemap.${canRobots ? '' : ' Only SEO managers can change this.'}</div></div>${UI.toggle('data-f="seo.index"', d.seo.index !== false, !canRobots)}</div>
      <div class="switch-row"><div><div class="t">Let search engines follow links (follow)</div><div class="d">Off adds nofollow to the page.</div></div>${UI.toggle('data-f="seo.follow"', d.seo.follow !== false, !canRobots)}</div>`);

    const relatedBody = () => `<div class="list-field" id="rel-list">${(d.related || []).map((l, j) => `<div class="list-row" style="--cols:2"><input class="input" data-rel="${j}" data-k="label" value="${esc(l.label)}" placeholder="Label" ${dis(canContent)}><input class="input" data-rel="${j}" data-k="url" value="${esc(l.url)}" placeholder="/page or https://…" ${dis(canContent)}><button class="icon-btn sm" data-rel-del="${j}" ${dis(canContent)} aria-label="Remove link">${UI.icon('x', 'sm')}</button></div>`).join('') || '<div class="small muted">No related links yet.</div>'}</div>
      ${canContent ? `<button class="btn btn-sm btn-ghost" id="rel-add" style="margin-top:10px">${UI.icon('plus', 'sm')}Add related link</button>` : ''}`;

    const commentsBody = () => {
      const list = item.comments || [];
      const can = R.can('content.review') || R.can('content.edit') || R.can('content.seo');
      const kindLbl = { change: 'Change request', approval: 'Approved', rejection: 'Rejected' };
      return `<div class="thread">${list.length ? list.map((c) => `<div class="comment ${c.kind}">${UI.avatar(S.user(c.by))}<div class="bubble"><div class="who"><b>${esc(S.userName(c.by))}</b>${kindLbl[c.kind] ? `<span class="chip ${c.kind === 'change' ? 't-orange' : c.kind === 'approval' ? 't-green' : 't-red'}" style="height:18px;font-size:11px">${kindLbl[c.kind]}</span>` : ''}<span>${U.rel(c.at)}</span></div>${esc(c.text)}</div></div>`).join('') : '<div class="small muted">No comments yet. Reviewers’ feedback and change requests appear here.</div>'}</div>
        ${can && item.id ? `<div style="margin-top:14px"><textarea class="textarea" id="cmt" placeholder="Add a comment for the team…" style="min-height:64px"></textarea><div class="row" style="margin-top:8px;justify-content:flex-end"><button class="btn btn-sm" id="cmt-add">Add Comment</button></div></div>` : ''}`;
    };

    const versionsBody = () => {
      const vs = [...(item.versions || [])].reverse();
      if (!vs.length) return '<div class="box-body small muted">Versions are kept each time you save.</div>';
      return `<div class="vlist">${vs.slice(0, 12).map((v) => `<div class="vrow"><span class="vnum">v${v.v}</span><div class="grow" style="min-width:0"><div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(v.note || 'Saved')}</div><div class="small muted">${esc(S.userName(v.by))} · ${U.fmtDateTime(v.at)}</div></div>
        ${item.live && item.live.v === v.v ? '<span class="chip t-live">Live</span>' : ''}${item.approval && item.approval.v === v.v ? '<span class="chip t-green">Approved</span>' : ''}${v.v === item.v ? '<span class="chip">Current</span>' : ''}
        ${isProduct && v.v !== item.v ? `<button class="btn btn-sm btn-ghost" data-vcmp="${v.v}">Compare</button>` : ''}<button class="btn btn-sm btn-ghost" data-vprev="${v.v}">Preview</button>${canContent && v.v !== item.v ? `<button class="btn btn-sm btn-ghost" data-vrest="${v.v}">Restore</button>` : ''}</div>`).join('')}${vs.length > 12 ? `<div class="vrow small muted">${vs.length - 12} older versions kept</div>` : ''}</div>`;
    };

    const recordBody = () => {
      const log = item.publishLog || [];
      if (!log.length) return '<div class="box-body small muted">Every publish attempt is recorded here with its version, live link, time and result.</div>';
      return `<div class="vlist">${log.map((p) => `<div class="vrow"><span class="chip ${p.result === 'success' ? 't-green' : 't-red'}">${p.result === 'success' ? 'Live' : 'Failed'}</span><div class="grow"><div>v${p.v} · <span class="mono">${esc(p.jobRef)}</span></div><div class="small muted">${esc(S.userName(p.by))} · ${U.fmtDateTime(p.at)} · ${esc(U.truncate(p.message, 90))}</div></div></div>`).join('')}</div>`;
    };

    const authorCard = () => {
      const a = S.author(d.authorId);
      if (!a) return '<div class="hint" style="margin-top:8px">Only approved profiles can be chosen. Details are managed centrally in Authors.</div>';
      return `<div class="pick-card">${UI.avatar({ name: a.fullName }, 'lg')}<div class="grow" style="min-width:0"><div class="t1">${esc(a.fullName)}</div><div class="t2">${esc(a.title || '')}</div><div style="margin-top:4px">${a.live ? '<span class="chip t-green" style="height:19px;font-size:11px">Approved</span>' : '<span class="chip t-orange" style="height:19px;font-size:11px">Not approved</span>'}</div></div><a class="icon-btn sm" href="#/authors/${a.id}" title="Open profile">${UI.icon('ext', 'sm')}</a></div>`;
    };

    const imageBox = () => {
      const m = S.media(d.imageId);
      const url = S.mediaUrl(d.imageId);
      return `<div class="feat-img" id="feat" role="button" tabindex="0" aria-label="Choose main image">${url ? `<img src="${esc(url)}" alt="">` : `<div style="text-align:center">${UI.icon('image', 'lg')}<div>Set main image</div></div>`}</div>
        ${m ? `<div class="field" style="margin:12px 0 6px"><label for="f-alt">Alt text</label><input class="input" id="f-alt" data-f="imageAlt" value="${esc(d.imageAlt ?? '')}" placeholder="${esc(m.alt || 'Describe the image for screen readers')}" ${dis(canContent)}><div class="hint">${m.alt ? 'Leave empty to use the library description.' : 'Required unless the image is decorative.'}</div></div>
        <div class="switch-row"><div class="t" style="font-size:13px">Decorative image</div>${UI.toggle('data-f="imageDecorative"', !!d.imageDecorative, !canContent)}</div>
        ${type === 'article' ? (m.sitePath ? `<div class="hint">${UI.icon('globe', 'xs')} On the website as <code>${esc(m.sitePath)}</code></div>` : '<div class="hint warn">Not one of the website’s blog images, so this article cannot go live with it.</div>') : ''}
        ${canContent ? '<div class="row" style="margin-top:6px"><button class="btn btn-sm" id="img-change">Replace</button><button class="btn btn-sm btn-ghost btn-danger" id="img-remove">Remove</button></div>' : ''}` : ''}`;
    };

    const siteBody = () => {
      const others = C.website ? C.website.liveArticles().filter((x) => x.c.id !== item.id && (x.s.listing || {}).featured).length : 0;
      const lst = d.listing || {};
      return `<div class="switch-row" style="padding-top:0"><div><div class="t">Feature on the homepage</div><div class="d">The homepage shows ${C.website ? C.website.FEATURED : 3}. ${others} other live ${others === 1 ? 'article is' : 'articles are'} featured.</div></div>${UI.toggle('data-f="listing.featured"', !!lst.featured, !canContent)}</div>
        <div class="field" style="margin:12px 0 0"><label for="f-pos">Position on the Blogs page</label><input class="input" id="f-pos" type="number" min="1" step="1" inputmode="numeric" data-f="listing.order" value="${Number.isFinite(lst.order) ? lst.order : ''}" placeholder="Newest first" ${dis(canContent)}><div class="hint">1 is first. Leave empty to list it ahead of the numbered ones, newest first.</div></div>`;
    };

    const disclosuresBody = () => {
      const req = R.requiredDisclaimers(d);
      const present = R.presentDisclaimers(d);
      const all = [...new Set([...req, ...present])];
      if (!all.length) return '<div class="small muted">No mandatory disclosures for this template.</div>';
      return `<div class="lock-list">${all.map((id) => { const x = st.disclaimers.find((y) => y.id === id) || { name: id, text: '' }; const ok = present.includes(id); return `<div class="lock-item">${UI.icon(ok ? 'lock' : 'alert', 'sm')}<div><b>${esc(x.name)}</b>${req.includes(id) ? ' <span class="muted">· mandatory</span>' : ''}<div class="muted" style="margin-top:3px">${esc(U.truncate(x.text, 140))}</div>${!ok ? '<div style="color:var(--red);margin-top:3px">Missing: add the Disclaimer block.</div>' : ''}</div></div>`; }).join('')}</div>
        <div class="hint" style="margin-top:10px">${R.can('disclaimer.remove') ? 'As an administrator you can remove disclaimers; this is logged.' : 'Text is approved by Compliance. Only administrators can remove it.'}</div>`;
    };

    const productDetails = () => {
      const pg = d.page || {};
      const cats = S.state.categories.filter((c) => c.for === 'page');
      return `<dl class="kv">
          <dt>${UI.icon('product', 'sm')}Kind</dt><dd>${esc(PR ? PR.kindOf(pg) : 'Product page')}</dd>
          <dt>${UI.icon('layout', 'sm')}Template</dt><dd>The website’s product template</dd>
          <dt>${UI.icon('key', 'sm')}Page key</dt><dd><code>${esc(pg.slug || '')}</code></dd>
          <dt>${UI.icon('list', 'sm')}Sections</dt><dd>${(pg.sections || []).length}${pg.apply && !pg.noClose ? ' and the closing band' : ''}</dd>
          <dt>${UI.icon('sitemap', 'sm')}In menus</dt><dd>${fixedAddress ? 'Yes: its address is fixed and it stays live' : 'No: link to it from other pages'}</dd>
        </dl>
        <div class="field" style="margin:12px 0 0"><label for="f-sec">Section</label><select class="select" id="f-sec" data-f="category" ${dis(canContent)}><option value="">Choose a section…</option>${cats.map((c) => `<option value="${c.id}" ${d.category === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>`;
    };
    const productSchema = () => {
      const pg = d.page || {};
      const faqs = []; if (PR) PR.eachBlock(pg, (b) => { if (b.type === 'faq') faqs.push(...(b.items || []).slice(0, 6)); });
      return `<div class="small" style="display:grid;gap:6px">
        <div>${UI.icon(pg.loan ? 'check' : 'x', 'xs')} <b>FinancialProduct and LoanOrCredit</b>: ${pg.loan ? `“${esc(pg.loan.product)}”, secured by ${esc(pg.loan.collateral)}` : 'off (no product details in Page settings)'}</div>
        <div>${UI.icon(faqs.length ? 'check' : 'x', 'xs')} <b>FAQPage</b>: ${faqs.length ? U.plural(faqs.length, 'question') : 'no FAQ block'}</div>
        <div>${UI.icon('check', 'xs')} <b>BreadcrumbList</b>: from the breadcrumb trail</div></div>
        <div class="hint" style="margin-top:8px">Filled in by the website from the page itself. Change it in Page settings.</div>`;
    };

    const sideHtml = () => {
      const cats = S.state.categories.filter((c) => c.for === type);
      const sideBoxes = [];
      sideBoxes.push('<div id="pub"></div>');
      sideBoxes.push(UI.box({ title: 'Checks', icon: 'shield', id: 'chk', body: '<div id="chk-body"></div>' }));
      if (isProduct) {
        sideBoxes.push(UI.box({ title: 'Page details', icon: 'product', id: 'pd-box', body: `<div id="pd-body">${productDetails()}</div>` }));
        sideBoxes.push(UI.box({ title: 'Structured data', icon: 'code', cls: 'collapsed', body: `<div id="pd-schema">${productSchema()}</div>` }));
        return sideBoxes.join('');
      }
      if (type === 'article') {
        sideBoxes.push(UI.box({ title: 'Category', icon: 'tag', body: `<select class="select" data-f="category" ${dis(canContent)} aria-label="Category"><option value="">Choose a category…</option>${cats.map((c) => `<option value="${c.id}" ${d.category === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select><a class="small" href="#/categories" style="display:inline-block;margin-top:8px">Manage categories</a>` }));
        sideBoxes.push(UI.box({ title: 'Author profile', icon: 'person', body: `<select class="select" data-f="authorId" ${dis(canContent)} aria-label="Author profile"><option value="">Choose an approved author…</option>${S.state.authors.map((a) => `<option value="${a.id}" ${a.live ? '' : 'disabled'} ${d.authorId === a.id ? 'selected' : ''}>${esc(a.fullName)}${a.live ? '' : ' (not approved)'}</option>`).join('')}</select><div id="author-card">${authorCard()}</div>` }));
        sideBoxes.push(UI.box({ title: 'Main image', icon: 'image', body: `<div id="img-box">${imageBox()}</div>` }));
        sideBoxes.push(UI.box({ title: 'On the website', icon: 'globe', id: 'site-box', body: siteBody() }));
      } else {
        sideBoxes.push(UI.box({ title: 'Page attributes', icon: 'layout', body: `<div class="field"><label>Template</label><div class="row"><span class="chip lg">${UI.icon('layout', 'xs')}${esc((R.TEMPLATES[d.template] || {}).name || d.template)}</span><a class="small" href="#/templates">View templates</a></div></div>
          <div class="field" style="margin-bottom:0"><label for="f-sec">Section</label><select class="select" id="f-sec" data-f="category" ${dis(canContent)}><option value="">Choose a section…</option>${cats.map((c) => `<option value="${c.id}" ${d.category === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>` }));
      }
      sideBoxes.push(UI.box({ title: 'Structured data', icon: 'code', cls: 'collapsed', body: `<select class="select" data-f="seo.schema" ${dis(canSeo)} aria-label="Structured data template">${Object.entries(R.SCHEMAS).map(([k, s]) => `<option value="${k}" ${d.seo.schema === k ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select><div id="schema-info" class="small muted" style="margin-top:10px"></div><div class="hint" style="margin-top:8px">Approved templates only. Free-form schema code is not allowed.</div>` }));
      sideBoxes.push(UI.box({ title: 'Disclosures', icon: 'lock', id: 'disc', body: `<div id="disc-body">${disclosuresBody()}</div>` }));
      return sideBoxes.join('');
    };

    const render = () => {
      el.innerHTML = `<div class="ed-root">
        <div class="page-head">
          <div>
            <div class="crumbs"><a href="#/content/${type}">${{ article: 'Articles', product: 'Product Pages' }[type] || 'Pages'}</a> ${UI.icon('chevR', 'xs')} ${item.id ? 'Edit' : 'Add New'}</div>
            <h1>${item.id ? `Edit ${one}` : `Add New ${one}`} <span id="h-status">${UI.status(item.status, 'lg')}</span>${item.id ? `<span class="id-tag">${item.id}</span>` : ''}</h1>
          </div>
          <div class="head-actions">
            ${R.can('content.create') ? `<a class="btn" href="${type === 'page' ? '#/templates' : `#/edit/${type}/new`}">${UI.icon('plus', 'sm')}Add New</a>` : ''}
            <button class="icon-btn" id="ed-more" title="More actions" aria-label="More actions">${UI.icon('more')}</button>
          </div>
        </div>
        <div id="banners">${bannersHtml()}</div>
        <div class="editor-grid">
          <div class="editor-main">
            <textarea class="title-input" data-f="title" rows="1" placeholder="${isProduct ? 'Product name, for example Loan Against Bonds' : 'Add title'}" aria-label="${isProduct ? 'Page name' : 'Title'}" ${dis(canContent)}>${esc(d.title)}</textarea>
            ${isProduct ? '<div class="hint" style="margin:-4px 0 8px">The page’s name: breadcrumbs and search engines use it. The heading visitors see is the hero heading below.</div>' : ''}
            <div class="permalink" id="permalink">${permalinkHtml()}</div>
            ${type === 'article' ? '<div id="rte-host"></div>' : isProduct ? '<div id="pb-host"></div>' : `<div class="blocks" id="blocks"></div>`}
            <div class="main-boxes">
              ${isProduct ? '' : UI.box({ title: type === 'article' ? 'Summary' : 'Page summary', icon: 'text', body: `<textarea class="textarea" data-f="summary" placeholder="${type === 'article' ? 'One or two sentences shown on listing cards and used as a fallback description.' : 'Internal summary of what this page is for.'}" style="min-height:70px" ${dis(canContent)}>${esc(d.summary)}</textarea><div class="hint" id="sum-count"></div>` })}
              ${UI.box({ title: 'Search appearance (SEO)', icon: 'globe', id: 'seo-box', body: seoBody() })}
              ${type === 'article' ? UI.box({ title: 'Related content', icon: 'link', body: `<div id="rel-body">${relatedBody()}</div>` }) : ''}
              ${UI.box({ title: `Review & comments <span class="role-chip">${(item.comments || []).length}</span>`, icon: 'seal', id: 'cmt-box', body: `<div id="cmt-body">${commentsBody()}</div>` })}
              ${UI.box({ title: `Version history <span class="role-chip">${(item.versions || []).length}</span>`, icon: 'history', id: 'ver-box', flush: true, body: versionsBody() })}
              ${UI.box({ title: 'Publishing record', icon: 'clock', cls: (item.publishLog || []).length ? '' : 'collapsed', flush: true, body: recordBody() })}
            </div>
          </div>
          <aside class="editor-side" aria-label="Publishing and settings">${sideHtml()}</aside>
        </div></div>`;

      if (type === 'article') {
        rte = buildRte(el.querySelector('#rte-host'), { html: d.body, full: true, disabled: !canContent, onChange: (h) => { d.body = h; changed('body'); } });
      } else if (isProduct) {
        if (!d.page && PR) d.page = PR.starter(PR.uniqueKey('product'));
        pb = C.views.productBuilder(el.querySelector('#pb-host'), { d, item, can: canContent, onChange: () => changed('page') });
      } else renderBlocks();
      renderPub(); renderChecks(); renderSnippet(); renderSchema(); updSave();
      bind();
    };

    /* ---------- Publish box ---------- */
    function renderPub() {
      const host = el.querySelector('#pub');
      const acts = item.id ? R.actions(item) : [];
      const primary = acts.filter((a) => ['primary', 'success'].includes(a.kind));
      const others = acts.filter((a) => !['primary', 'success'].includes(a.kind));
      const sched = item.schedule;
      const why = acts.filter((a) => a.disabled && a.why).map((a) => a.why);
      host.outerHTML = UI.box({
        title: 'Publish', icon: 'send', id: 'pub', collapsible: false,
        body: `<dl class="kv">
            <dt>${UI.icon('info', 'sm')}Status</dt><dd>${UI.status(item.status)}</dd>
            <dt>${UI.icon('eye', 'sm')}Visibility</dt><dd>${d.seo.index === false ? 'Public · noindex' : 'Public · indexed'}</dd>
            <dt>${UI.icon('history', 'sm')}Revisions</dt><dd>${item.v || 0} ${item.v ? '<button class="btn btn-plain" id="p-hist">Browse</button>' : ''}</dd>
            <dt>${UI.icon('globe', 'sm')}On website</dt><dd>${item.live ? `v${item.live.v} · <a href="${esc(R.siteUrl(item))}" target="_blank" rel="noopener">View</a>` : '<span class="muted">Not live</span>'}</dd>
            <dt>${UI.icon('calendar', 'sm')}Schedule</dt><dd>${sched ? `${sched.action === 'publish' ? 'Live' : 'Down'} ${U.fmtDateTime(sched.at)}` : '<span class="muted">None</span>'}</dd>
            ${item.approval ? `<dt>${UI.icon('seal', 'sm')}Approved</dt><dd>${esc(S.userName(item.approval.by).split(' ')[0])} · v${item.approval.v}</dd>` : ''}
          </dl>
          <div class="row" style="margin-top:14px">
            <button class="btn grow" id="p-save" ${readOnly ? 'disabled' : ''}>${UI.icon('check', 'sm')}Save Draft</button>
            <div class="btn-group"><button class="btn" id="p-prev">${UI.icon('eye', 'sm')}Preview</button><button class="btn" id="p-prev-m" aria-label="Preview options">${UI.icon('chevD', 'xs')}</button></div>
          </div>
          <div class="tiny muted" id="p-saved" style="margin-top:8px"></div>`,
        foot: `<div style="display:grid;gap:8px;width:100%">
            ${!item.id ? '<div class="small muted">Save the draft first, then submit it for review.</div>' : ''}
            ${primary.map((a) => `<button class="btn btn-${a.kind} btn-lg btn-block" data-act="${a.id}" ${a.disabled ? 'disabled' : ''}>${esc(a.label)}</button>`).join('')}
            ${others.length ? `<div class="row wrap">${others.map((a) => `<button class="btn btn-sm ${a.kind === 'danger' ? 'btn-danger' : ''} grow" data-act="${a.id}" ${a.disabled ? 'disabled' : ''}>${esc(a.label)}</button>`).join('')}</div>` : ''}
            ${item.live && R.can('content.unpublish') && !item.schedule && !fixedAddress ? '<button class="btn btn-plain btn-sm" id="p-sched-down" style="justify-self:start">Schedule take-down…</button>' : ''}
            ${why.length ? `<div class="tiny" style="color:var(--orange)">${esc(why.join(' '))}</div>` : ''}
            ${item.id && !acts.length && !readOnly && !locked ? `<div class="tiny muted">${item.status === 'published' ? 'Edit and save to start an update. The live version stays until the update is published.' : 'Save your changes. Other actions appear here when your role allows them.'}</div>` : ''}
          </div>`,
      });
      const box = el.querySelector('#pub');
      box.querySelector('#p-save').onclick = () => save();
      box.querySelector('#p-prev').onclick = () => preview('desktop');
      box.querySelector('#p-prev-m').onclick = (e) => UI.menu(e.currentTarget, [
        { label: 'Desktop', icon: 'monitor', onClick: () => preview('desktop') },
        { label: 'Tablet', icon: 'tablet', onClick: () => preview('tablet') },
        { label: 'Mobile', icon: 'phone', onClick: () => preview('mobile') },
        { divider: true },
        { label: 'Copy preview link', icon: 'link', disabled: !item.id, onClick: () => C.preview.copyLink(item) },
      ], { align: 'right' });
      const h = box.querySelector('#p-hist');
      if (h) h.onclick = () => { const vb = el.querySelector('#ver-box'); vb.classList.remove('collapsed'); vb.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
      const sd = box.querySelector('#p-sched-down');
      if (sd) sd.onclick = () => scheduleFlow('unpublish');
      box.querySelectorAll('[data-act]').forEach((b) => { b.onclick = () => doAction(acts.find((a) => a.id === b.dataset.act)); });
      updSave();
    }

    function renderChecks() {
      const host = el.querySelector('#chk-body');
      if (!host) return;
      const list = R.checks(d);
      const sum = R.checkSummary(list);
      const head = el.querySelector('#chk .box-head h3');
      if (head) head.innerHTML = `${UI.icon('shield', 'sm')}Checks ${sum.errors ? `<span class="chip t-red">${sum.errors} to fix</span>` : '<span class="chip t-green">Ready</span>'}${sum.warns ? `<span class="chip t-orange">${sum.warns}</span>` : ''}`;
      host.innerHTML = `<div class="checks">${list.map((c, i) => `<div class="check-item ${c.level}"><span class="ci">${UI.icon(c.level === 'ok' ? 'check' : c.level === 'warn' ? 'alert' : 'x')}</span><div><div>${esc(c.label)}</div>${c.detail ? `<div class="cd">${esc(c.detail)}</div>` : ''}${pb && c.path ? `<button class="btn btn-plain btn-sm" data-chk-go="${i}">Show me</button>` : ''}</div></div>`).join('')}</div>
        <div class="hint" style="margin-top:8px">Red items block review and publishing. Orange items are advice.</div>`;
      host.querySelectorAll('[data-chk-go]').forEach((b) => { b.onclick = () => pb.reveal(list[+b.dataset.chkGo].path.join('.'), { focus: true }); });
      const pd = el.querySelector('#pd-body');
      if (pd) pd.innerHTML = productDetails();
      const ps = el.querySelector('#pd-schema');
      if (ps) ps.innerHTML = productSchema();
      const disc = el.querySelector('#disc-body');
      if (disc) disc.innerHTML = disclosuresBody();
    }
    const renderChecksSoon = U.debounce(renderChecks, 250);

    function renderSnippet() {
      const s = el.querySelector('#snip');
      if (!s) return;
      const t = R.renderVars(d.seo.title || d.title || 'Untitled');
      const desc = R.renderVars(d.seo.description || d.summary || '');
      s.innerHTML = `<div class="s-url"><span class="s-fav">S</span><div><div style="color:var(--text);font-size:13.5px">Shriram Credit</div><div>${esc(st.prodBase + R.pathOf(d))}</div></div></div><div class="s-title">${esc(U.truncate(t, 62))}</div><div class="s-desc">${esc(U.truncate(desc, 158)) || '<span style="opacity:.6">Search engines will choose text from the page.</span>'}</div>`;
      const meter = (len, min, max, cId, mId) => {
        const c = el.querySelector(cId), m = el.querySelector(mId);
        const cls = !len ? '' : len < min || len > max ? (len > max * 1.15 || len < min * 0.5 ? 'err' : 'warn') : '';
        if (c) { c.textContent = `${len} / ${max}`; c.className = 'counter ' + cls; }
        if (m) { m.className = 'meter ' + cls; m.firstElementChild.style.width = Math.min(100, (len / max) * 100) + '%'; }
      };
      meter(R.renderVars(d.seo.title).length, st.seoTitleMin, st.seoTitleMax, '#c-title', '#m-title');
      meter(R.renderVars(d.seo.description).length, st.metaMin, st.metaMax, '#c-desc', '#m-desc');
      const sc = el.querySelector('#sum-count');
      if (sc) sc.textContent = `${(d.summary || '').length} characters`;
    }
    function renderSchema() {
      const h = el.querySelector('#schema-info');
      const s = R.SCHEMAS[d.seo.schema];
      if (h && s) h.innerHTML = `<div style="margin-bottom:4px;color:var(--text-2)">Filled in automatically:</div>${s.fields.map((f) => `<div>· ${esc(f)}</div>`).join('')}`;
    }
    function updSave() {
      const t = dirty ? 'Unsaved changes' : item.lastSavedAt || item.id ? `Saved ${U.rel(item.lastSavedAt || item.updatedAt)}` : 'Not saved yet';
      const p = el.querySelector('#p-saved');
      if (p) p.innerHTML = `${dirty ? '<span style="color:var(--orange)">●</span> ' : ''}${t} · Ctrl+S to save`;
      if (rte) rte.status(U.words(d.body), t, dirty);
    }

    /* ---------- page blocks (CMS-009, CMS-010) ---------- */
    function fieldHtml(b, f) {
      const v = (b.data || {})[f.key];
      const dd = dis(canContent);
      switch (f.type) {
        case 'note': return `<p class="hint">${esc(f.label)}</p>`;
        case 'textarea': return `<div class="field"><label>${esc(f.label)}</label><textarea class="textarea ${f.mono ? 'mono' : ''}" data-bk="${f.key}" ${dd}>${esc(v || '')}</textarea></div>`;
        case 'rich': return `<div class="field"><label>${esc(f.label)}</label><div data-rich="${f.key}"></div></div>`;
        case 'toggle': return `<div class="switch-row"><div class="t">${esc(f.label)}</div>${UI.toggle(`data-bk="${f.key}"`, !!v, !canContent)}</div>`;
        case 'select': return `<div class="field"><label>${esc(f.label)}</label><select class="select" data-bk="${f.key}" ${dd}>${f.options.map((o) => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`;
        case 'media': {
          const url = S.mediaUrl(v);
          return `<div class="field"><label>${esc(f.label)}</label><div class="row">${url ? `<img src="${esc(url)}" alt="" style="width:96px;height:60px;object-fit:cover;border-radius:8px">` : '<span class="small muted">No image</span>'}<button class="btn btn-sm" data-bmedia="${f.key}" ${dd}>${url ? 'Replace' : 'Choose image'}</button>${url && canContent ? `<button class="btn btn-sm btn-ghost" data-bmedia-clear="${f.key}">Remove</button>` : ''}</div></div>`;
        }
        case 'disclaimer': {
          const x = st.disclaimers.find((y) => y.id === (v || 'standard')) || st.disclaimers[0];
          return `<div class="field"><label>${esc(f.label)}</label><select class="select" data-bk="${f.key}" ${dd}>${st.disclaimers.map((o) => `<option value="${o.id}" ${o.id === x.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div><div class="lock-item">${UI.icon('lock', 'sm')}<div>${esc(x.text)}<div class="muted" style="margin-top:4px">Approved by Compliance. Text is edited in Settings by administrators.</div></div></div>`;
        }
        case 'list': {
          const items = Array.isArray(v) ? v : [];
          const cols = Math.min(2, f.item.length);
          return `<div class="field"><label>${esc(f.label)}</label><div class="list-field">${items.map((it, j) => `<div class="list-row" style="--cols:${cols}">${f.item.map((sf) => (sf.type === 'textarea'
            ? `<textarea class="textarea" style="min-height:58px" data-bl="${f.key}" data-j="${j}" data-k="${sf.key}" placeholder="${esc(sf.label)}" ${dd}>${esc(it[sf.key] || '')}</textarea>`
            : `<input class="input" data-bl="${f.key}" data-j="${j}" data-k="${sf.key}" placeholder="${esc(sf.label)}" value="${esc(it[sf.key] || '')}" ${dd}>`)).join('')}
            <button class="icon-btn sm" data-bl-del="${f.key}" data-j="${j}" ${canContent && items.length > (f.min || 0) ? '' : 'disabled'} aria-label="Remove">${UI.icon('x', 'sm')}</button></div>`).join('')}</div>
            ${canContent && items.length < (f.max || 99) ? `<button class="btn btn-sm btn-ghost" data-bl-add="${f.key}" style="margin-top:8px">${UI.icon('plus', 'sm')}Add</button>` : ''}</div>`;
        }
        default: return `<div class="field"><label>${esc(f.label)}${f.req ? ' <span class="req">*</span>' : ''}</label><input class="input" data-bk="${f.key}" value="${esc(v || '')}" ${dd} ${f.type === 'url' ? 'placeholder="/page or https://…"' : ''}>${f.type === 'url' && v ? (() => { const c = R.checkLink(v); return c.level !== 'ok' ? `<div class="hint ${c.level === 'error' ? 'err' : 'warn'}">${esc(c.msg)}</div>` : ''; })() : ''}</div>`;
      }
    }

    function renderBlocks() {
      const host = el.querySelector('#blocks');
      if (!host) return;
      host.innerHTML = (d.blocks || []).map((b, i) => {
        const def = R.BLOCKS[b.type] || { label: b.type, icon: 'component', fields: [], summary: () => '' };
        const lockedBlock = def.locked && !R.can('disclaimer.remove');
        const summary = def.summary ? def.summary(b.data || {}) : '';
        return `<div class="block ${openBlocks.has(b.id) ? 'open' : ''}" data-bid="${b.id}">
          <div class="block-head" data-bhead>
            <span class="grip" title="Drag to reorder" ${canContent ? '' : 'style="visibility:hidden"'}>${UI.icon('grip', 'sm')}</span>
            <span class="bico">${UI.icon(def.icon, 'sm')}</span>
            <div style="min-width:0"><div class="bt">${esc(def.label)} ${def.locked ? `<span class="muted">${UI.icon('lock', 'xs')}</span>` : ''}</div><div class="bs">${esc(R.renderVars(summary || '')) || '<span style="opacity:.6">Empty</span>'}</div></div>
            <div class="tools">
              ${canContent ? `<button class="icon-btn sm" data-bact="up" ${i === 0 ? 'disabled' : ''} title="Move up" aria-label="Move up">${UI.icon('up', 'sm')}</button>
              <button class="icon-btn sm" data-bact="down" ${i === d.blocks.length - 1 ? 'disabled' : ''} title="Move down" aria-label="Move down">${UI.icon('down', 'sm')}</button>
              <button class="icon-btn sm" data-bact="dup" ${def.locked || b.type === 'breadcrumbs' ? 'disabled' : ''} title="Duplicate" aria-label="Duplicate">${UI.icon('dup', 'sm')}</button>
              <button class="icon-btn sm" data-bact="del" ${lockedBlock ? 'disabled title="Only administrators can remove mandatory disclaimers"' : 'title="Remove"'} aria-label="Remove">${UI.icon('trash', 'sm')}</button>` : ''}
              <span class="icon-btn sm" aria-hidden="true">${UI.icon(openBlocks.has(b.id) ? 'chevU' : 'chevD', 'sm')}</span>
            </div>
          </div>
          <div class="block-body">${def.fields.map((f) => fieldHtml(b, f)).join('')}</div>
        </div>`;
      }).join('') + (canContent ? `<button class="add-block" id="add-block">${UI.icon('plus', 'sm')}Add an approved block</button>` : '');

      host.querySelectorAll('[data-rich]').forEach((div) => {
        const b = d.blocks.find((x) => x.id === div.closest('[data-bid]').dataset.bid);
        const key = div.dataset.rich;
        buildRte(div, { html: b.data[key] || '', full: false, disabled: !canContent, minHeight: 110, onChange: (h) => { b.data[key] = h; changed('blocks'); updBlockSummary(b); } });
      });
      const add = host.querySelector('#add-block');
      if (add) add.onclick = (e) => {
        const has = (t) => d.blocks.some((b) => b.type === t);
        UI.menu(e.currentTarget, [{ header: 'Approved blocks' }, ...Object.entries(R.BLOCKS).map(([k, def]) => ({
          label: def.label, icon: def.icon, kbd: k === 'breadcrumbs' && has(k) ? 'added' : '', disabled: k === 'breadcrumbs' && has(k),
          onClick: () => {
            const nb = R.newBlock(k, d.template);
            const lastDisc = d.blocks.length && d.blocks[d.blocks.length - 1].type === 'disclaimer' && k !== 'disclaimer' ? d.blocks.length - 1 : d.blocks.length;
            d.blocks.splice(k === 'breadcrumbs' ? 0 : lastDisc, 0, nb);
            openBlocks.add(nb.id);
            changed('blocks'); renderBlocks();
            setTimeout(() => host.querySelector(`[data-bid="${nb.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
          },
        }))], { width: 280 });
      };
    }
    function updBlockSummary(b) {
      const card = el.querySelector(`[data-bid="${b.id}"] .bs`);
      const def = R.BLOCKS[b.type];
      if (card && def && def.summary) card.textContent = R.renderVars(def.summary(b.data || {}) || '') || 'Empty';
    }

    /* ---------- events ---------- */
    function bind() {
      /* The title wraps like a heading but stays one line of text: Enter and pasted line breaks become spaces. */
      const ti = el.querySelector('textarea.title-input');
      if (ti) {
        const fit = () => { if (!CSS.supports('field-sizing', 'content')) { ti.style.height = 'auto'; ti.style.height = ti.scrollHeight + 'px'; } };
        ti.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
        ti.addEventListener('input', () => { if (/[\r\n]/.test(ti.value)) ti.value = ti.value.replace(/\s*[\r\n]+\s*/g, ' '); fit(); });
        requestAnimationFrame(fit);
      }
      const onField = (e) => {
        const t = e.target.closest('[data-f]');
        if (!t || t.disabled) return;
        const f = t.dataset.f;
        const val = t.type === 'checkbox' ? t.checked : t.value;
        if (f === 'imageAlt') U.set(d, f, val === '' ? null : val);
        else if (f === 'listing.order') U.set(d, f, val === '' || !Number.isFinite(+val) ? null : Math.max(1, Math.round(+val)));
        else U.set(d, f, val);
        if (f === 'title' && slugAuto) {
          d.slug = R.isHome(item) ? '' : U.slugify(val);
          el.querySelector('#permalink').innerHTML = permalinkHtml(); bindPermalink();
        }
        changed(f);
        if (e.type === 'change') {
          if (f === 'authorId') el.querySelector('#author-card').innerHTML = authorCard();
          if (f === 'seo.schema') renderSchema();
          if (f === 'seo.index') renderPub();
        }
      };
      /* Listen on this render's own root: #view persists between screens, so listeners on it would pile up. */
      const root = el.querySelector('.ed-root');
      root.addEventListener('input', onField);
      root.addEventListener('change', onField);

      root.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
      });

      bindPermalink();
      bindImage();

      const rel = el.querySelector('#rel-body');
      if (rel) {
        rel.addEventListener('input', (e) => {
          const t = e.target.closest('[data-rel]');
          if (!t) return;
          d.related[+t.dataset.rel][t.dataset.k] = t.value;
          changed('related');
        });
        rel.addEventListener('click', (e) => {
          if (e.target.closest('#rel-add')) { d.related = d.related || []; d.related.push({ label: '', url: '' }); changed('related'); rel.innerHTML = relatedBody(); }
          const del = e.target.closest('[data-rel-del]');
          if (del) { d.related.splice(+del.dataset.relDel, 1); changed('related'); rel.innerHTML = relatedBody(); }
        });
      }

      const blocks = el.querySelector('#blocks');
      if (blocks) {
        blocks.addEventListener('input', (e) => {
          const card = e.target.closest('[data-bid]');
          if (!card) return;
          const b = d.blocks.find((x) => x.id === card.dataset.bid);
          const t = e.target;
          if (t.dataset.bk) { b.data[t.dataset.bk] = t.type === 'checkbox' ? t.checked : t.value; changed('blocks'); updBlockSummary(b); if (t.dataset.bk === 'variant') { renderBlocks(); } }
          if (t.dataset.bl) { b.data[t.dataset.bl][+t.dataset.j][t.dataset.k] = t.value; changed('blocks'); updBlockSummary(b); }
        });
        blocks.addEventListener('click', (e) => {
          const card = e.target.closest('[data-bid]');
          if (!card) return;
          const b = d.blocks.find((x) => x.id === card.dataset.bid);
          const i = d.blocks.indexOf(b);
          const act = e.target.closest('[data-bact]');
          if (act) {
            e.stopPropagation();
            const a = act.dataset.bact;
            if (a === 'up' && i > 0) [d.blocks[i - 1], d.blocks[i]] = [d.blocks[i], d.blocks[i - 1]];
            if (a === 'down' && i < d.blocks.length - 1) [d.blocks[i + 1], d.blocks[i]] = [d.blocks[i], d.blocks[i + 1]];
            if (a === 'dup') { const nb = U.clone(b); nb.id = 'BLK-' + U.rand(6); d.blocks.splice(i + 1, 0, nb); openBlocks.add(nb.id); }
            if (a === 'del') {
              if (R.BLOCKS[b.type].locked) S.log('Removed mandatory disclaimer block', R.target(d), 'Administrator override');
              d.blocks.splice(i, 1);
            }
            changed('blocks'); renderBlocks(); return;
          }
          const addL = e.target.closest('[data-bl-add]');
          if (addL) { const k = addL.dataset.blAdd; const def = R.BLOCKS[b.type].fields.find((f) => f.key === k); const blank = {}; def.item.forEach((sf) => { blank[sf.key] = ''; }); b.data[k] = b.data[k] || []; b.data[k].push(blank); changed('blocks'); renderBlocks(); return; }
          const delL = e.target.closest('[data-bl-del]');
          if (delL) { b.data[delL.dataset.blDel].splice(+delL.dataset.j, 1); changed('blocks'); renderBlocks(); return; }
          const med = e.target.closest('[data-bmedia]');
          if (med) { C.views.mediaPicker({ kind: 'image', onPick: (m) => { b.data[med.dataset.bmedia] = m.id; changed('blocks'); renderBlocks(); } }); return; }
          const medC = e.target.closest('[data-bmedia-clear]');
          if (medC) { b.data[medC.dataset.bmediaClear] = null; changed('blocks'); renderBlocks(); return; }
          if (e.target.closest('[data-bhead]') && !e.target.closest('.grip')) {
            openBlocks.has(b.id) ? openBlocks.delete(b.id) : openBlocks.add(b.id);
            card.classList.toggle('open');
            const chev = card.querySelector('.block-head .tools > span.icon-btn');
            if (chev) chev.innerHTML = UI.icon(openBlocks.has(b.id) ? 'chevU' : 'chevD', 'sm');
          }
        });
        /* drag & drop reordering, started from the grip only */
        let dragId = null;
        blocks.addEventListener('mousedown', (e) => { const g = e.target.closest('.grip'); if (g && canContent) g.closest('.block').draggable = true; });
        blocks.addEventListener('dragstart', (e) => { const c = e.target.closest('.block'); if (!c) return; dragId = c.dataset.bid; c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); });
        blocks.addEventListener('dragover', (e) => { if (!dragId) return; e.preventDefault(); const c = e.target.closest('.block'); blocks.querySelectorAll('.drop-before').forEach((x) => x.classList.remove('drop-before')); if (c && c.dataset.bid !== dragId) c.classList.add('drop-before'); });
        blocks.addEventListener('drop', (e) => {
          if (!dragId) return;
          e.preventDefault();
          const c = e.target.closest('.block');
          const from = d.blocks.findIndex((b) => b.id === dragId);
          const [mv] = d.blocks.splice(from, 1);
          const to = c ? d.blocks.findIndex((b) => b.id === c.dataset.bid) : d.blocks.length;
          d.blocks.splice(to < 0 ? d.blocks.length : to, 0, mv);
          dragId = null; changed('blocks'); renderBlocks();
        });
        blocks.addEventListener('dragend', () => { dragId = null; blocks.querySelectorAll('.block').forEach((x) => { x.draggable = false; x.classList.remove('dragging', 'drop-before'); }); });
      }

      const cmt = el.querySelector('#cmt-body');
      cmt.addEventListener('click', (e) => {
        if (!e.target.closest('#cmt-add')) return;
        const ta = el.querySelector('#cmt');
        const text = ta.value.trim();
        if (!text) return UI.toast('Write a comment first', 'warn');
        item.comments = item.comments || [];
        item.comments.push({ id: 'CMT-' + U.rand(6), by: S.me().id, at: U.now(), kind: 'comment', text });
        S.log('Commented', R.target(item), U.truncate(text, 100));
        S.save();
        cmt.innerHTML = commentsBody();
        UI.toast('Comment added', 'ok');
      });

      el.querySelector('#ver-box').addEventListener('click', (e) => {
        const p = e.target.closest('[data-vprev]');
        if (p) { const v = +p.dataset.vprev; const snap = R.versionSnap(item, v); C.preview.open({ ...item, ...U.clone(snap), v }, { label: `Version v${v}` }); }
        const r = e.target.closest('[data-vrest]');
        if (r) restore(+r.dataset.vrest);
        const cmp = e.target.closest('[data-vcmp]');
        if (cmp) compare(+cmp.dataset.vcmp);
      });

      el.querySelector('#ed-more').onclick = (e) => UI.menu(e.currentTarget, [
        { label: 'Preview', icon: 'eye', onClick: () => preview('desktop') },
        { label: 'Copy preview link', icon: 'link', disabled: !item.id, onClick: () => C.preview.copyLink(item) },
        { label: 'Duplicate as new draft', icon: 'dup', disabled: !item.id || !R.can('content.create'), onClick: duplicate },
        { label: 'Version history', icon: 'history', disabled: !item.id, onClick: () => C.views.historyModal(item) },
        { divider: true },
        { label: 'Delete draft', icon: 'trash', danger: true, disabled: !item.id || !!item.live || item.publishLog.some((p) => p.result === 'success') || !R.can('content.delete'), title: 'Only drafts that were never published can be deleted', onClick: () => C.views.deleteDraft(item, () => { dirty = false; C.app.go(`#/content/${type}`); }) },
      ], { align: 'right', width: 240 });

      /* unsaved-changes protection (CMS-012) */
      C.app.guard = async () => !dirty || UI.confirm('Leave without saving?', 'You have unsaved changes. If you leave now they will be lost.', { ok: 'Leave without saving', danger: true, cancel: 'Stay' });
      window.onbeforeunload = (ev) => { if (dirty) { ev.preventDefault(); ev.returnValue = ''; return ''; } return undefined; };
      C.app.editorTimer = setInterval(() => {
        if (!el.isConnected || !document.body.contains(el.querySelector('.editor-grid'))) { clearInterval(C.app.editorTimer); return; }
        if (dirty && !readOnly && (item.id || d.title.trim())) save({ auto: true });
        else updSave();
      }, 20000);
    }

    function bindPermalink() {
      const pl = el.querySelector('#permalink');
      const edit = pl.querySelector('#slug-edit');
      if (edit) edit.onclick = () => { editingSlug = true; pl.innerHTML = permalinkHtml(); bindPermalink(); pl.querySelector('#slug-in').focus(); };
      const ok = pl.querySelector('#slug-ok');
      if (ok) {
        const commit = () => {
          const raw = pl.querySelector('#slug-in').value;
          d.slug = type === 'page' ? raw.split('/').map(U.slugify).filter(Boolean).join('/') : U.slugify(raw);
          slugAuto = false; editingSlug = false;
          pl.innerHTML = permalinkHtml(); bindPermalink(); changed('slug');
        };
        ok.onclick = commit;
        pl.querySelector('#slug-in').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } if (e.key === 'Escape') { editingSlug = false; pl.innerHTML = permalinkHtml(); bindPermalink(); } };
        pl.querySelector('#slug-cancel').onclick = () => { editingSlug = false; pl.innerHTML = permalinkHtml(); bindPermalink(); };
      }
    }
    function bindImage() {
      const box = el.querySelector('#img-box');
      if (!box) return;
      const pick = () => { if (!canContent) return; C.views.mediaPicker({ kind: 'image', onPick: (m) => { d.imageId = m.id; d.imageAlt = null; changed('imageId'); box.innerHTML = imageBox(); bindImage(); } }); };
      box.querySelector('#feat').onclick = pick;
      box.querySelector('#feat').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
      const ch = box.querySelector('#img-change');
      if (ch) ch.onclick = pick;
      const rm = box.querySelector('#img-remove');
      if (rm) rm.onclick = () => { d.imageId = null; d.imageAlt = null; changed('imageId'); box.innerHTML = imageBox(); bindImage(); };
    }

    function changed(f) {
      dirty = true;
      updSave();
      renderChecksSoon();
      if (['title', 'slug', 'summary'].includes(f) || String(f).startsWith('seo')) renderSnippet();
    }

    /* ---------- save (CMS-005, CMS-012, CMS-016, CMS-040) ---------- */
    function syncBody() { if (rte) d.body = rte.getHtml(); }
    /* Shared studio: someone else saved this item while it was open here. Autosave waits; a
       save asks first, so their work is never replaced without anyone noticing. */
    let seenRev = item.id && S.revOf ? S.revOf('content', item.id).rev : 0;
    function theyChanged(auto, opts) {
      if (!S.live || !S.live.on || !item.id) return false;
      const r = S.revOf('content', item.id);
      if (r.rev <= seenRev || r.by === (S.me() || {}).id) { seenRev = Math.max(seenRev, r.rev); return false; }
      if (auto) return true;
      UI.confirm(`${esc(S.userName(r.by))} changed this while you were editing`, 'Saving now replaces their changes with yours. To keep theirs instead, leave without saving and open it again.', { ok: 'Save Mine Anyway', danger: true, cancel: 'Don’t Save' })
        .then((ok) => { if (ok) { seenRev = r.rev; save(opts); } });
      return true;
    }
    function save({ auto = false, quiet = false } = {}) {
      if (readOnly) return false;
      if (theyChanged(auto, { quiet })) return false;
      syncBody();
      if (!d.slug && d.title && !R.isHome(item)) d.slug = U.slugify(d.title);
      const before = item.status;
      const wasNew = !item.id;
      FIELDS.forEach((f) => { item[f] = U.clone(d[f]); });
      if (wasNew) R.insertNew(item);
      const r = R.saveItem(item, { auto });
      dirty = false;
      d.slug = item.slug;
      if (wasNew) {
        const h = `#/edit/${type}/${item.id}`;
        history.replaceState(null, '', h);
        C.app.current.params.id = item.id;
        C.app.markHash && C.app.markHash(h);
      }
      if (r.info) UI.toast(r.info, 'warn', 6500);
      else if (!quiet && !auto) UI.toast(r.changed ? `${one} saved · v${item.v}` : 'No changes to save', r.changed ? 'ok' : 'info');
      if (wasNew || before !== item.status) { if (!auto) { rerender(); return true; } }
      if (wasNew || before !== item.status) { el.querySelector('#h-status').innerHTML = UI.status(item.status, 'lg'); el.querySelector('#banners').innerHTML = bannersHtml(); }
      renderPub();
      const vb = el.querySelector('#ver-box');
      if (vb) { vb.querySelector('.box-body').innerHTML = versionsBody(); vb.querySelector('.box-head h3').innerHTML = `${UI.icon('history', 'sm')}Version history <span class="role-chip">${item.versions.length}</span>`; }
      C.app.renderTop();
      return true;
    }
    function rerender() { C.views.editor(el, { params: { type, id: item.id }, query: new URLSearchParams() }); }

    function preview(device) {
      syncBody();
      C.preview.open({ ...item, ...U.clone(d), v: item.v }, { device, label: `${dirty ? 'Unsaved changes' : R.statusLabel(item.status)} · v${item.v || 0}` });
    }

    function duplicate() {
      const copy = R.newContent(type, item.template);
      FIELDS.forEach((f) => { copy[f] = U.clone(item[f]); });
      copy.title = 'Copy of ' + item.title;
      let slug = (item.slug || 'page') + '-copy', n = 2;
      while (S.state.content.some((c) => c.type === type && c.slug === slug)) slug = `${item.slug}-copy-${n++}`;
      copy.slug = slug;
      copy.seo = { ...copy.seo, canonical: '' };
      if (isProduct && PR) {
        const key = PR.uniqueKey(`${(item.page || {}).slug || 'product'}-copy`);
        copy.page = PR.rekey(U.clone(item.page), key);
        copy.protected = false;
      }
      R.insertNew(copy);
      R.saveItem(copy, { note: `Duplicated from ${item.id}` });
      UI.toast('Duplicate created as a new draft', 'ok');
      C.app.go(`#/edit/${type}/${copy.id}`);
    }

    /* What changed between a version and the draft, part by part (product pages) */
    function compare(v) {
      if (!PR) return;
      const a = R.versionSnap(item, v);
      if (!a) return;
      const list = PR.diffItems(a, d);
      const tag = { changed: ['t-blue', 'Changed'], added: ['t-green', 'Added'], removed: ['t-red', 'Removed'], moved: ['t-orange', 'Moved'] };
      const cut = (x) => esc(U.truncate(R.renderVars(String(x || '')), 400));
      UI.modal({
        title: `Compare v${v} with ${dirty ? 'your unsaved changes' : `v${item.v}`}`, width: 860,
        body: list.length ? `<p class="muted small" style="margin-top:0">${U.plural(list.length, 'change')}, in page order.${item.live && item.live.v === v ? ` v${v} is the version live on the website.` : ''}</p>
          <div class="diff-list">${list.map((x) => `<div class="diff-row"><span class="chip ${tag[x.kind][0]}">${tag[x.kind][1]}</span><div class="grow" style="min-width:0"><div class="diff-where">${esc(x.where)}</div>
            ${x.kind === 'moved' ? `<div class="small muted">${esc(x.before)} → ${esc(x.after)}</div>` : `${x.before ? `<div class="diff-old">${cut(x.before)}</div>` : ''}${x.after ? `<div class="diff-new">${cut(x.after)}</div>` : ''}`}</div></div>`).join('')}</div>`
          : `<p class="muted">No differences: v${v} and ${dirty ? 'your changes' : `v${item.v}`} are the same.</p>`,
        actions: [{ label: 'Close', kind: 'primary' }],
      });
    }

    async function restore(v) {
      const snap = R.versionSnap(item, v);
      if (!snap) return;
      const warn = [];
      if ((snap.seo || {}).canonical !== (d.seo || {}).canonical) warn.push(`Canonical URL changes to “${snap.seo.canonical || 'self'}”.`);
      if ((snap.seo || {}).index !== (d.seo || {}).index) warn.push(`Search visibility changes to ${snap.seo.index === false ? 'noindex' : 'index'}.`);
      if (snap.slug !== d.slug) warn.push(`Web address changes from ${R.pathOf(d)} to ${R.pathOf(item, snap.slug)}${item.live ? ' (a redirect will be needed before publishing)' : ''}.`);
      const ok = await UI.confirm(`Restore version v${v}?`, `The content of v${v} becomes a new version. It then goes through the normal approval process before it can be published.${warn.length ? `<div class="banner warn" style="margin-top:12px">${UI.icon('alert')}<div><b>Check these settings:</b><br>${warn.map(esc).join('<br>')}</div></div>` : ''}`, { ok: `Restore v${v}` });
      if (!ok) return;
      Object.assign(d, U.clone(snap));
      FIELDS.forEach((f) => { if (d[f] !== undefined) item[f] = U.clone(d[f]); });
      R.saveItem(item, { note: `Restored from v${v}` });
      if (!['draft', 'changes'].includes(item.status)) { item.status = 'draft'; item.approval = null; item.schedule = null; S.save(); }
      dirty = false;
      UI.toast(`Restored v${v} as v${item.v}. Submit it for review when ready.`, 'ok', 4500);
      rerender();
    }

    /* ---------- workflow actions ---------- */
    function showErrors(r) {
      if (r.checks && r.checks.length) {
        UI.modal({ title: 'Fix these first', width: 520, body: `<p class="muted">These checks must pass before this action:</p><div class="checks">${r.checks.map((c) => `<div class="check-item error"><span class="ci">${UI.icon('x')}</span><div><div>${esc(c.label)}</div>${c.detail ? `<div class="cd">${esc(c.detail)}</div>` : ''}</div></div>`).join('')}</div>`, actions: [{ label: 'OK', kind: 'primary' }] });
      } else UI.toast(r.error, 'err', 5000);
    }
    async function doAction(a) {
      if (!a) return;
      if (dirty && !save({ quiet: true })) return;
      let r = { ok: true };
      if (a.id === 'submit') { r = R.transition(item, 'review'); if (r.ok) UI.toast('Submitted for review. Reviewers have been notified.', 'ok'); }
      if (a.id === 'withdraw') { r = R.transition(item, 'draft'); if (r.ok) UI.toast('Withdrawn. You can edit again.', 'ok'); }
      if (a.id === 'approve') {
        const c = await UI.prompt({ title: 'Approve', label: 'Note for the publisher (optional)', textarea: true, required: false, ok: 'Approve' });
        if (c === null) return;
        r = R.transition(item, 'approved', { comment: c });
        if (r.ok) UI.toast('Approved. Publishers have been notified.', 'ok');
      }
      if (a.id === 'changes') {
        const c = await UI.prompt({ title: 'Request changes', label: 'What needs to change?', textarea: true, ok: 'Send back to writer' });
        if (c === null) return;
        r = R.transition(item, 'changes', { comment: c });
        if (r.ok) UI.toast('Sent back to the writer', 'ok');
      }
      if (a.id === 'reject') {
        const c = await UI.prompt({ title: 'Reject', label: 'Reason', textarea: true, ok: 'Reject' });
        if (c === null) return;
        r = R.transition(item, 'rejected', { comment: c });
        if (r.ok) UI.toast('Rejected', 'ok');
      }
      if (a.id === 'unschedule') { r = R.transition(item, 'approved'); if (r.ok) UI.toast('Schedule cancelled', 'ok'); }
      if (a.id === 'publish') { await C.views.publishFlow(item); }
      if (a.id === 'schedule') { await scheduleFlow('publish'); return; }
      if (a.id === 'unpublish') { await C.views.unpublishFlow(item); }
      if (!r.ok) { showErrors(r); return; }
      C.app.renderTop();
      rerender();
    }

    function scheduleFlow(action) {
      return new Promise((res) => {
        const def = U.toLocalInput(U.daysFromNow(1));
        UI.modal({
          title: action === 'publish' ? 'Schedule going live' : 'Schedule take-down', width: 460, onClose: () => res(),
          body: `<div class="field"><label for="sch">Date and time (${U.tzLabel()})</label><input type="datetime-local" class="input" id="sch" value="${def.slice(0, 11)}10:00"></div>
            <div class="hint">Times are in ${esc(st.timezone)}. If a scheduled job fails it appears under Reviews › Failed and publishers are notified.</div>
            ${action === 'unpublish' ? `<div class="banner warn" style="margin-top:12px">${UI.icon('alert')}<div>At that time the page will show “no longer available” and leave the menus and sitemap.</div></div>` : ''}`,
          actions: [{ label: 'Cancel' }, {
            label: 'Schedule', kind: 'primary', onClick: ({ el: m }) => {
              const iso = U.fromLocalInput(m.querySelector('#sch').value);
              const r = R.schedule(item, iso, action);
              if (!r.ok) { UI.toast(r.error, 'err', 5000); return false; }
              UI.toast(`Scheduled for ${U.fmtDateTime(iso)} ${U.tzLabel()}`, 'ok');
              setTimeout(rerender, 220);
            },
          }],
        });
      });
    }

    render();
  };

  /* ---- publish with confirmation from the website (CMS-017/019/043) ---- */
  C.views.addressChange = (item, change) => new Promise((res) => {
    const canEx = R.can('content.canonical') || R.can('redirects.manage');
    UI.modal({
      title: 'The live address is changing', width: 540, onClose: () => res(false),
      body: `<p class="muted">This page is live at <code>${esc(change.from)}</code>. Its new address is <code>${esc(change.to)}</code>. A live address must never change silently.</p>
        <div class="stack">
          <label class="check"><input type="radio" name="ac" value="redirect" checked><div><b>Create a permanent redirect (301)</b><div class="small muted">Visitors and search engines are forwarded from the old address to the new one. Recommended.</div></div></label>
          <label class="check"><input type="radio" name="ac" value="exception" ${canEx ? '' : 'disabled'}><div><b>Record an approved exception</b><div class="small muted">${canEx ? 'No redirect. You must give a reason or approval reference.' : 'Only SEO managers and administrators can do this.'}</div></div></label>
          <textarea class="textarea" id="ac-r" placeholder="Reason or approval reference" hidden></textarea>
        </div>`,
      onOpen: (el) => el.querySelectorAll('[name=ac]').forEach((r) => { r.onchange = () => { el.querySelector('#ac-r').hidden = r.value !== 'exception' || !r.checked; }; }),
      actions: [{ label: 'Cancel', onClick: () => res(false) }, {
        label: 'Continue', kind: 'primary', onClick: ({ el }) => {
          const choice = el.querySelector('[name=ac]:checked').value;
          if (choice === 'redirect') {
            const p = R.redirectProblem(change.from, change.to);
            if (p && p.level === 'error') { UI.toast(p.msg, 'err', 5000); return false; }
            const red = { id: S.next('redirect', 'RED-', 3), from: change.from, to: change.to, type: 301, by: S.me().id, at: U.now(), note: `Address change of ${item.id}` };
            S.state.redirects.unshift(red);
            S.log('Created redirect', { kind: 'redirect', id: red.id, title: red.from }, `301 → ${red.to} (address change)`);
          } else {
            const reason = el.querySelector('#ac-r').value.trim();
            if (!reason) { UI.toast('Give a reason for the exception', 'warn'); return false; }
            S.state.exceptions.push({ from: change.from, to: change.to, itemId: item.id, reason, by: S.me().id, at: U.now() });
            S.log('Recorded redirect exception', R.target(item), `${change.from} → ${change.to}: ${reason}`);
          }
          S.save();
          res(true);
        },
      }],
    });
  });

  C.views.publishFlow = async (item) => {
    const change = R.pendingAddressChange(item);
    if (change && !(await C.views.addressChange(item, change))) return;
    await new Promise((res) => {
      const steps = [['build', `Preparing the complete page (v${item.v})`], ['send', 'Sending it to the website in one piece'], ['confirm', 'Waiting for the website to confirm it is live']];
      UI.modal({
        title: item.live ? 'Publishing update' : 'Publishing', width: 500, dismissible: false, onClose: () => res(),
        body: `<div class="pub-steps">${steps.map(([k, l]) => `<div class="pub-step" data-s="${k}"><span class="pi"></span>${l}</div>`).join('')}</div><div id="pres" style="margin-top:16px"><div class="small muted">No success message is shown until the website confirms the page is live. If anything fails, the previous live version stays.</div></div>`,
        actions: [{ label: 'Done', kind: 'primary', id: 'pub-done', disabled: true }],
        onOpen: async (wrap) => {
          const mark = (k, cls) => { const s = wrap.querySelector(`[data-s="${k}"]`); if (!s) return; s.className = 'pub-step ' + cls; s.querySelector('.pi').innerHTML = cls === 'done' ? UI.icon('check') : cls === 'fail' ? UI.icon('x') : ''; };
          let prev = null;
          const r = await R.publish(item, {
            onStep: (k) => {
              if (['build', 'send', 'confirm'].includes(k)) { if (prev) mark(prev, 'done'); mark(k, 'run'); prev = k; }
              if (k === 'done' && prev) mark(prev, 'done');
              if (k === 'fail' && prev) mark(prev, 'fail');
            },
          });
          const out = wrap.querySelector('#pres');
          const w = r.website;
          const said = !w || !w.configured ? '<b>Published in Content Studio.</b> No website repository is connected to this server yet, so the website does not have it. Settings → Website hand-off can download it.'
            : w.unchanged ? '<b>Published.</b> The website repository already has this content.'
              : `<b>Sent to the website.</b> Committed to the website repository, which starts its UAT build. The page is usually live in 5 to 15 minutes.${w.url ? ` <a href="${esc(w.url)}" target="_blank" rel="noopener">View the commit</a>` : ''}`;
          if (r.ok && r.exportId) out.innerHTML = `<div class="banner ok">${UI.icon('check')}<div>${said}${r.url ? `<br><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.url)}</a>` : ''}<br><span class="small muted">${U.fmtDateTime(r.at)} ${U.tzLabel()} · Job ${esc(r.jobRef)} · export ${esc(r.exportId)}${w && w.commit ? ` · commit ${esc(String(w.commit).slice(0, 7))}` : ''}</span></div></div>`;
          else if (r.ok) out.innerHTML = `<div class="banner ok">${UI.icon('check')}<div><b>Live and confirmed by the website.</b>${r.url ? `<br><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.url)}</a>` : ''}<br><span class="small muted">${U.fmtDateTime(r.at)} ${U.tzLabel()} · Job ${esc(r.jobRef)} · cache refreshed</span></div></div>`;
          else out.innerHTML = `<div class="banner err">${UI.icon('alert')}<div><b>Publishing failed.</b> ${esc(r.error)}${r.jobRef ? `<br><span class="small muted">Job ${esc(r.jobRef)} · publishers have been notified · you can retry from the Publish box</span>` : ''}</div></div>`;
          const done = wrap.querySelector('#pub-done');
          done.disabled = false; done.focus();
          C.app.renderTop();
        },
      });
    });
  };

  /* ---- unpublish & retire (CMS-037) ---- */
  C.views.unpublishFlow = (item) => new Promise((res) => {
    const livePaths = S.state.content.filter((c) => c.live && c.id !== item.id).map((c) => R.pathOf(c));
    UI.modal({
      title: `Unpublish “${esc(U.truncate(item.title, 48))}”?`, width: 560, onClose: () => res(),
      body: `<p class="muted">The page leaves the website, the menus and the XML sitemap. Choose what visitors see at <code>${esc(R.pathOf(item))}</code>:</p>
        <div class="stack">
          <label class="check"><input type="radio" name="ur" value="gone" checked><div><b>Show “This page is no longer available”</b><div class="small muted">Returns HTTP 410 so search engines drop it.</div></div></label>
          <label class="check"><input type="radio" name="ur" value="redirect"><div style="flex:1"><b>Redirect visitors (301) to another page</b><input class="input" id="ur-to" list="ur-paths" placeholder="/loan-against-securities" style="margin-top:6px"><datalist id="ur-paths">${livePaths.map((p) => `<option value="${esc(p)}">`).join('')}</datalist></div></label>
        </div>
        <div class="banner warn" style="margin-top:14px">${UI.icon('alert')}<div><b>Traffic and backlink data is not connected yet.</b> Check analytics before retiring pages that may have visitors or links from other sites.</div></div>`,
      actions: [{ label: 'Cancel' }, {
        label: 'Unpublish', kind: 'danger-solid', onClick: ({ el }) => {
          const rule = el.querySelector('[name=ur]:checked').value;
          const r = R.unpublish(item, { rule, target: el.querySelector('#ur-to').value.trim() });
          if (!r.ok) { UI.toast(r.error, 'err', 5000); return false; }
          UI.toast('Unpublished and removed from the sitemap', 'ok');
        },
      }],
    });
  });
})(window.CMS);
