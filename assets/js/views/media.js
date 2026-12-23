/* Media library (CMS-038) with in-use protection (CMS-039) and a picker used by the editor. */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, R = C.rules, UI = C.ui;
  const esc = U.esc;
  C.views = C.views || {};

  const isImg = (m) => String(m.type || '').startsWith('image/');
  const missingAlt = (m) => isImg(m) && !m.alt && !m.decorative;
  const typeLabel = (t) => ({ 'image/jpeg': 'JPEG', 'image/png': 'PNG', 'image/webp': 'WebP', 'image/gif': 'GIF', 'application/pdf': 'PDF' }[t] || t || 'File');
  const thumb = (m) => {
    const url = S.mediaUrl(m.id);
    return isImg(m) && url ? `<img src="${esc(url)}" alt="" loading="lazy">` : `<div class="doc">${UI.icon('file')}<span>${esc(U.truncate(m.name, 34))}</span></div>`;
  };

  /* Validate, store (IndexedDB) and register uploaded files. Returns the new media records. */
  C.views.uploadFiles = async (files, { onlyImages = false } = {}) => {
    const st = S.state.settings;
    const out = [], errs = [], warns = [];
    for (const f of Array.from(files || [])) {
      const img = String(f.type).startsWith('image/');
      if (onlyImages && !img) { errs.push(`${f.name}: only images can be used here`); continue; }
      if (!st.uploadTypes.includes(f.type)) { errs.push(`${f.name}: ${f.type || 'this file type'} is not allowed. Allowed: ${st.uploadTypes.map(typeLabel).join(', ')}`); continue; }
      const maxMB = img ? st.maxImageMB : st.maxDocMB;
      if (f.size > maxMB * 1048576) { errs.push(`${f.name}: ${U.bytes(f.size)} is over the ${maxMB} MB limit for ${img ? 'images' : 'documents'}`); continue; }
      if (S.state.media.some((m) => m.name === f.name)) warns.push(`${f.name}: a file with this name already exists; both are kept`);
      const id = S.next('media', 'MED-', 3);
      try { await S.idb.put(id, f); } catch (e) { errs.push(`${f.name}: could not be stored in this browser (${e.message || e})`); continue; }
      const url = URL.createObjectURL(f);
      S.blobUrls[id] = url;
      const dim = img ? await U.imageSize(url) : {};
      if (img && dim.width > 3000) warns.push(`${f.name}: ${dim.width}px wide; the website resizes images, but smaller files load faster`);
      const m = {
        id, name: f.name, type: f.type, size: f.size, width: dim.width || null, height: dim.height || null,
        alt: img ? null : '', decorative: !img, title: f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
        src: null, uploadedBy: S.me().id, uploadedAt: U.now(),
      };
      S.state.media.unshift(m);
      out.push(m);
      S.log('Uploaded media', { kind: 'media', id, title: f.name }, `${typeLabel(f.type)} · ${U.bytes(f.size)}${dim.width ? ` · ${dim.width}×${dim.height}` : ''}`);
    }
    if (out.length) S.save();
    if (errs.length || warns.length) {
      UI.modal({
        title: errs.length ? `${U.plural(errs.length, 'file')} could not be uploaded` : 'Uploaded with notes', width: 560,
        body: `${out.length ? `<div class="banner ok">${UI.icon('check')}<div>${U.plural(out.length, 'file')} uploaded.${out.some(isImg) ? ' Add alt text before using images in content.' : ''}</div></div>` : ''}
          <div class="checks">${errs.map((e) => `<div class="check-item error"><span class="ci">${UI.icon('x')}</span><div>${esc(e)}</div></div>`).join('')}${warns.map((e) => `<div class="check-item warn"><span class="ci">${UI.icon('alert')}</span><div>${esc(e)}</div></div>`).join('')}</div>`,
        actions: [{ label: 'OK', kind: 'primary' }],
      });
    } else if (out.length) UI.toast(`${U.plural(out.length, 'file')} uploaded${out.some(isImg) ? '. Add alt text next.' : ''}`, 'ok');
    return out;
  };

  const state = { type: 'all', filter: 'all', q: '', view: 'grid', sel: null };

  C.views.media = (el, { query }) => {
    if (query.get('sel')) state.sel = query.get('sel');
    let showUpload = query.get('upload') === '1' && R.can('media.upload');
    const accept = S.state.settings.uploadTypes.join(',');

    const list = () => {
      const q = state.q.trim().toLowerCase();
      return S.state.media.filter((m) => (state.type === 'all' || (state.type === 'image' ? isImg(m) : !isImg(m)))
        && (state.filter === 'all' || (state.filter === 'noalt' && missingAlt(m)) || (state.filter === 'unused' && !R.mediaUsage(m.id).length) || (state.filter === 'used' && R.mediaUsage(m.id).length))
        && (!q || [m.name, m.title, m.alt, m.id].some((x) => String(x || '').toLowerCase().includes(q))));
    };

    const detailsHtml = () => {
      const m = S.media(state.sel);
      if (!m) return UI.box({ title: 'Attachment details', icon: 'info', collapsible: false, body: '<div class="empty" style="padding:24px 8px">' + UI.icon('photo') + '<h4>Select a file</h4><div class="small">Choose a file to see its details, edit alt text and see where it is used.</div></div>' });
      const usage = R.mediaUsage(m.id);
      const liveN = usage.filter((u) => u.live).length;
      const canEdit = R.can('media.edit');
      const canDel = R.can('media.delete');
      const url = S.mediaUrl(m.id);
      return UI.box({
        title: 'Attachment details', icon: 'info', collapsible: false, id: 'm-det',
        body: `<div class="attach-preview">${isImg(m) && url ? `<img src="${esc(url)}" alt="">` : `<div class="doc" style="display:grid;place-items:center;gap:6px;color:var(--text-3)">${UI.icon('file', 'xl')}<span class="small">${typeLabel(m.type)}</span></div>`}</div>
          <div style="font-weight:600;word-break:break-all">${esc(m.name)}</div>
          <dl class="kv" style="margin:10px 0 14px">
            <dt>ID</dt><dd class="mono">${m.id}</dd>
            <dt>Type</dt><dd>${typeLabel(m.type)}</dd>
            <dt>Size</dt><dd>${U.bytes(m.size)}</dd>
            ${m.width ? `<dt>Dimensions</dt><dd>${m.width} × ${m.height}</dd>` : ''}
            ${m.sitePath ? `<dt>On the website</dt><dd><code>${esc(m.sitePath)}</code> · a blog image</dd>` : ''}
            <dt>Uploaded</dt><dd>${U.fmtDate(m.uploadedAt)} · ${esc(S.userName(m.uploadedBy).split(' ')[0])}</dd>
          </dl>
          ${missingAlt(m) ? `<div class="banner warn">${UI.icon('alert')}<div><b>Alt text missing.</b> Describe the image for screen readers, or mark it as decorative.</div></div>` : ''}
          <div class="field"><label for="m-title">Title</label><input class="input" id="m-title" value="${esc(m.title || '')}" ${canEdit ? '' : 'disabled'}></div>
          ${isImg(m) ? `<div class="field"><label for="m-alt">Alt text ${UI.icon('info', 'xs')}</label><textarea class="textarea" id="m-alt" style="min-height:70px" placeholder="What does the image show?" ${canEdit && !m.decorative ? '' : 'disabled'}>${esc(m.alt || '')}</textarea><div class="hint">Used wherever the image appears, unless a page sets its own.</div></div>
          <div class="switch-row"><div><div class="t">Decorative image</div><div class="d">Screen readers skip it (empty alt).</div></div>${UI.toggle('id="m-dec"', !!m.decorative, !canEdit)}</div>` : ''}
          ${canEdit ? `<button class="btn btn-primary btn-block" id="m-save" style="margin-top:12px">Save Details</button>` : ''}
          <div class="row" style="margin-top:8px"><button class="btn btn-sm grow" id="m-copy">${UI.icon('copy', 'sm')}Copy URL</button>${url ? `<a class="btn btn-sm grow" href="${esc(url)}" download="${esc(m.name)}">${UI.icon('download', 'sm')}Download</a>` : ''}</div>`,
        foot: `<div style="width:100%">
            <div class="small" style="font-weight:600;margin-bottom:6px">Used in ${usage.length ? `${U.plural(usage.length, 'item')}${liveN ? ` · ${liveN} live` : ''}` : '—'}</div>
            ${usage.length ? `<div class="stack" style="gap:6px;margin-bottom:10px">${usage.map((u) => `<a class="small" href="${R.editHref(u.c)}">${esc(U.truncate(u.c.title, 46))}</a><div class="tiny muted" style="margin-top:-6px">${esc(u.where.join(', '))}${u.live ? ' · live' : ''}</div>`).join('')}</div>` : '<div class="tiny muted" style="margin-bottom:10px">Not used in any article or page.</div>'}
            ${canDel ? `<button class="btn btn-sm btn-danger btn-block" id="m-del" ${usage.length ? `disabled title="Remove it from ${U.plural(usage.length, 'item')} first"` : ''}>${UI.icon('trash', 'sm')}Delete permanently</button>${usage.length ? `<div class="tiny muted" style="margin-top:6px">${UI.icon('lock', 'xs')} Protected: files in use cannot be deleted.</div>` : ''}` : ''}
          </div>`,
      });
    };

    const gridHtml = (items) => (state.view === 'grid'
      ? `<div class="media-grid">${items.map((m) => `<button class="tile ${state.sel === m.id ? 'sel' : ''}" data-id="${m.id}" title="${esc(m.name)}">${thumb(m)}${missingAlt(m) ? `<span class="flag chip t-orange" style="height:19px;font-size:10.5px">No alt</span>` : ''}<span class="name">${esc(m.name)}</span></button>`).join('')}</div>`
      : `<div class="table-scroll"><table class="t"><thead><tr><th style="width:64px"></th><th>File</th><th>Type</th><th class="num">Size</th><th>Alt text</th><th>Used in</th><th>Uploaded</th></tr></thead><tbody>${items.map((m) => {
        const n = R.mediaUsage(m.id).length;
        return `<tr data-id="${m.id}" class="${state.sel === m.id ? 'sel' : ''}" style="cursor:pointer"><td><div style="width:48px;height:36px;border-radius:7px;overflow:hidden;background:var(--fill-2)">${isImg(m) && S.mediaUrl(m.id) ? `<img src="${esc(S.mediaUrl(m.id))}" alt="" style="width:100%;height:100%;object-fit:cover">` : `<div style="display:grid;place-items:center;height:100%;color:#ff3b30">${UI.icon('file', 'sm')}</div>`}</div></td>
          <td><div class="row-title">${esc(m.title || m.name)}</div><div class="row-sub">${esc(m.name)} · ${m.id}</div></td><td>${typeLabel(m.type)}</td><td class="num">${U.bytes(m.size)}</td>
          <td>${!isImg(m) ? '<span class="muted">—</span>' : m.decorative ? '<span class="chip">Decorative</span>' : m.alt ? `<span class="small">${esc(U.truncate(m.alt, 50))}</span>` : '<span class="chip t-orange">Missing</span>'}</td>
          <td>${n ? U.plural(n, 'item') : '<span class="muted">Unused</span>'}</td><td class="small muted">${U.fmtDate(m.uploadedAt)}</td></tr>`;
      }).join('')}</tbody></table></div>`);

    const draw = () => {
      const items = list();
      const all = S.state.media;
      const noAlt = all.filter(missingAlt).length;
      el.innerHTML = `<div class="m-root">
        <div class="page-head">
          <div><h1>Media Library ${R.can('media.upload') ? `<button class="btn btn-sm btn-pill" id="m-add">${UI.icon('plus', 'sm')}Add New</button>` : ''}<span class="req-tag">CMS-038</span></h1>
          <div class="sub">Images and documents used across the website. ${U.plural(all.length, 'file')} · ${U.bytes(all.reduce((s, m) => s + (m.size || 0), 0))}${noAlt ? ` · <a href="#" id="m-noalt">${noAlt} missing alt text</a>` : ''}</div></div>
        </div>
        ${showUpload ? `<div class="dropzone" id="m-drop" style="margin-bottom:16px">${UI.icon('upload')}<h4>Drop files to upload</h4><div class="small">or</div><button class="btn btn-primary" id="m-pick" style="margin-top:8px">Select Files</button>
          <div class="tiny" style="margin-top:12px">Allowed: ${S.state.settings.uploadTypes.map(typeLabel).join(', ')} · images up to ${S.state.settings.maxImageMB} MB · documents up to ${S.state.settings.maxDocMB} MB</div>
          <input type="file" id="m-file" multiple accept="${esc(accept)}" hidden></div>` : ''}
        <div class="media-layout">
          <div class="table-wrap">
            <div class="toolbar">
              <div class="seg" id="m-view"><button class="${state.view === 'grid' ? 'on' : ''}" data-v="grid" title="Grid">${UI.icon('grid', 'sm')}</button><button class="${state.view === 'list' ? 'on' : ''}" data-v="list" title="List">${UI.icon('list', 'sm')}</button></div>
              <select class="select" id="m-type" aria-label="File type"><option value="all">All media</option><option value="image" ${state.type === 'image' ? 'selected' : ''}>Images</option><option value="doc" ${state.type === 'doc' ? 'selected' : ''}>Documents</option></select>
              <select class="select" id="m-filter" aria-label="Filter"><option value="all">Any status</option><option value="noalt" ${state.filter === 'noalt' ? 'selected' : ''}>Missing alt text</option><option value="used" ${state.filter === 'used' ? 'selected' : ''}>In use</option><option value="unused" ${state.filter === 'unused' ? 'selected' : ''}>Unused</option></select>
              <div class="search">${UI.icon('search', 'sm')}<input class="input" id="m-q" placeholder="Search media" value="${esc(state.q)}" aria-label="Search media"></div>
            </div>
            <div id="m-grid">${items.length ? gridHtml(items) : UI.empty('photo', 'No media found', state.q || state.type !== 'all' || state.filter !== 'all' ? 'Try another filter or search.' : 'Upload images and documents to use them in content.')}</div>
            <div class="table-foot"><span>${U.plural(items.length, 'item')}</span><span>${S.live && S.live.on ? 'Files are stored on the Content Studio server' : 'Files are stored in this browser'}</span></div>
          </div>
          <aside class="editor-side" id="m-side">${detailsHtml()}</aside>
        </div></div>`;
      bind();
    };

    const drawSide = () => { el.querySelector('#m-side').innerHTML = detailsHtml(); bindSide(); };
    const drawGrid = () => {
      const items = list();
      el.querySelector('#m-grid').innerHTML = items.length ? gridHtml(items) : UI.empty('photo', 'No media found', 'Try another filter or search.');
      el.querySelector('.table-foot span').textContent = U.plural(items.length, 'item');
    };

    function bind() {
      const root = el.querySelector('.m-root');
      const add = root.querySelector('#m-add');
      if (add) add.onclick = () => { showUpload = !showUpload; draw(); if (showUpload) root.ownerDocument.getElementById('m-drop')?.scrollIntoView({ block: 'nearest' }); };
      const na = root.querySelector('#m-noalt');
      if (na) na.onclick = (e) => { e.preventDefault(); state.filter = 'noalt'; state.type = 'all'; draw(); };
      const drop = root.querySelector('#m-drop');
      if (drop) {
        const file = drop.querySelector('#m-file');
        drop.querySelector('#m-pick').onclick = () => file.click();
        file.onchange = async () => { const added = await C.views.uploadFiles(file.files); if (added.length) { state.sel = added[0].id; } draw(); };
        ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
        ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
        drop.addEventListener('drop', async (e) => { const added = await C.views.uploadFiles(e.dataTransfer.files); if (added.length) state.sel = added[0].id; draw(); });
      }
      root.querySelector('#m-view').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { state.view = b.dataset.v; draw(); } };
      root.querySelector('#m-type').onchange = (e) => { state.type = e.target.value; drawGrid(); };
      root.querySelector('#m-filter').onchange = (e) => { state.filter = e.target.value; drawGrid(); };
      root.querySelector('#m-q').oninput = U.debounce((e) => { state.q = e.target.value; drawGrid(); }, 150);
      root.querySelector('#m-grid').addEventListener('click', (e) => {
        const t = e.target.closest('[data-id]');
        if (!t) return;
        state.sel = t.dataset.id;
        root.querySelectorAll('#m-grid [data-id]').forEach((x) => x.classList.toggle('sel', x.dataset.id === state.sel));
        drawSide();
      });
      bindSide();
    }

    function bindSide() {
      const m = S.media(state.sel);
      if (!m) return;
      const side = el.querySelector('#m-side');
      const dec = side.querySelector('#m-dec');
      if (dec) dec.onchange = () => { const a = side.querySelector('#m-alt'); a.disabled = dec.checked; };
      const save = side.querySelector('#m-save');
      if (save) save.onclick = () => {
        const before = { title: m.title, alt: m.alt, decorative: m.decorative };
        m.title = side.querySelector('#m-title').value.trim();
        if (isImg(m)) {
          m.decorative = side.querySelector('#m-dec').checked;
          const alt = side.querySelector('#m-alt').value.trim();
          m.alt = m.decorative ? '' : alt || null;
          if (C.sanitize.hasUnsafe(alt)) { m.alt = before.alt; UI.toast('Alt text cannot contain code', 'err'); return; }
        }
        const changed = Object.keys(before).filter((k) => before[k] !== m[k]);
        if (!changed.length) { UI.toast('No changes', 'info'); return; }
        S.log('Edited media details', { kind: 'media', id: m.id, title: m.name }, changed.map((k) => `${k}: “${before[k] ?? ''}” → “${m[k] ?? ''}”`).join('; '));
        S.save();
        const live = R.mediaUsage(m.id).filter((u) => u.live).length;
        UI.toast(live && changed.includes('alt') ? `Saved. ${U.plural(live, 'live page')} will show the new alt text after the next site refresh.` : 'Media details saved', 'ok', 4200);
        draw();
      };
      side.querySelector('#m-copy').onclick = () => {
        const url = `${R.base()}/media/${encodeURIComponent(m.name)}`;
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).catch(() => {});
        UI.toast(`Copied ${url}`, 'ok');
      };
      const del = side.querySelector('#m-del');
      if (del) del.onclick = async () => {
        if (R.mediaUsage(m.id).length) return;
        const ok = await UI.confirm('Delete this file permanently?', `<b>${esc(m.name)}</b> will be removed from the media library. This cannot be undone.`, { ok: 'Delete', danger: true });
        if (!ok) return;
        S.state.media = S.state.media.filter((x) => x.id !== m.id);
        await S.idb.del(m.id);
        if (S.blobUrls[m.id]) { URL.revokeObjectURL(S.blobUrls[m.id]); delete S.blobUrls[m.id]; }
        S.log('Deleted media', { kind: 'media', id: m.id, title: m.name }, 'Not used anywhere');
        S.save();
        state.sel = null;
        UI.toast('File deleted', 'ok');
        draw();
      };
    }

    draw();
  };

  /* ---- Picker used by the editor (main image, inline images, block images) ---- */
  C.views.mediaPicker = ({ kind = 'image', onPick } = {}) => {
    let sel = null, q = '';
    const pool = () => S.state.media.filter((m) => (kind !== 'image' || isImg(m)) && (!q || [m.name, m.title, m.alt].some((x) => String(x || '').toLowerCase().includes(q))));
    UI.modal({
      title: kind === 'image' ? 'Choose an image' : 'Choose a file', width: 980,
      body: `<div class="row" style="margin-bottom:12px">
          <div class="toolbar" style="padding:0;border:0;flex:1"><div class="search" style="margin-left:0">${UI.icon('search', 'sm')}<input class="input" id="mp-q" placeholder="Search media" aria-label="Search media"></div></div>
          ${R.can('media.upload') ? `<button class="btn btn-sm" id="mp-up">${UI.icon('upload', 'sm')}Upload New</button><input type="file" id="mp-file" multiple accept="${esc(S.state.settings.uploadTypes.filter((t) => kind !== 'image' || t.startsWith('image/')).join(','))}" hidden>` : ''}
        </div>
        <div style="display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:16px">
          <div class="media-grid" id="mp-grid" style="max-height:56vh;overflow:auto;padding:2px;background:none"></div>
          <div id="mp-det" class="small muted">Select an image to see its details.</div>
        </div>`,
      actions: [{ label: 'Cancel' }, { label: kind === 'image' ? 'Use This Image' : 'Use This File', kind: 'primary', id: 'mp-use', disabled: true, onClick: () => { const m = S.media(sel); if (m && onPick) onPick(m); } }],
      onOpen: (wrap) => {
        const grid = wrap.querySelector('#mp-grid');
        const det = wrap.querySelector('#mp-det');
        const use = wrap.querySelector('#mp-use');
        const drawDet = () => {
          const m = S.media(sel);
          use.disabled = !m;
          det.innerHTML = m ? `<div class="attach-preview" style="aspect-ratio:4/3">${thumb(m)}</div><div style="font-weight:600;color:var(--text);word-break:break-all">${esc(m.name)}</div>${m.sitePath ? `<span class="chip" style="margin-top:6px">${UI.icon('globe', 'xs')}Website blog image</span>` : ''}<div class="tiny" style="margin:4px 0 10px">${m.width ? `${m.width} × ${m.height} · ` : ''}${U.bytes(m.size)} · ${m.id}</div>
            ${missingAlt(m) ? `<div class="banner warn" style="font-size:12.5px">${UI.icon('alert')}<div>No alt text yet. Add it in the Media library, or the checks will flag it.</div></div>` : m.decorative ? '<span class="chip">Decorative</span>' : `<div class="lock-item"><div><b>Alt text</b><div style="margin-top:3px">${esc(m.alt)}</div></div></div>`}` : 'Select an image to see its details.';
        };
        const draw = () => {
          const items = pool();
          grid.innerHTML = items.length ? items.map((m) => `<button class="tile ${sel === m.id ? 'sel' : ''}" data-id="${m.id}" title="${esc(m.name)}">${thumb(m)}${missingAlt(m) ? '<span class="flag chip t-orange" style="height:19px;font-size:10.5px">No alt</span>' : ''}<span class="name">${esc(m.name)}</span></button>`).join('') : `<div style="grid-column:1/-1">${UI.empty('photo', 'No images found', 'Upload one to continue.')}</div>`;
          drawDet();
        };
        grid.addEventListener('click', (e) => { const t = e.target.closest('[data-id]'); if (!t) return; sel = t.dataset.id; grid.querySelectorAll('.tile').forEach((x) => x.classList.toggle('sel', x.dataset.id === sel)); drawDet(); });
        grid.addEventListener('dblclick', (e) => { if (e.target.closest('[data-id]') && sel) use.click(); });
        wrap.querySelector('#mp-q').oninput = U.debounce((e) => { q = e.target.value.trim().toLowerCase(); draw(); }, 120);
        const up = wrap.querySelector('#mp-up');
        if (up) {
          const f = wrap.querySelector('#mp-file');
          up.onclick = () => f.click();
          f.onchange = async () => { const added = await C.views.uploadFiles(f.files, { onlyImages: kind === 'image' }); if (added.length) sel = added[0].id; draw(); };
        }
        draw();
      },
    });
  };
})(window.CMS);
