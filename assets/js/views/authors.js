/* Author profiles: list and editor (CMS-052 required fields, CMS-053 approval, CMS-054 stable IDs,
   CMS-055/056 bio on articles, updated automatically, CMS-057 safe links). */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, R = C.rules, UI = C.ui, Z = C.sanitize;
  const esc = U.esc;
  C.views = C.views || {};

  const articlesBy = (id) => S.state.content.filter((c) => c.type === 'article' && c.authorId === id);
  const avatarFor = (a, cls = '') => UI.avatar({ name: a.fullName || '?' }, cls);

  /* ------------------------------------------------------------------ */
  /* List                                                                 */
  /* ------------------------------------------------------------------ */
  let tab = 'all';
  C.views.authors = (el) => {
    const all = S.state.authors;
    const tabs = [['all', 'All'], ['published', 'Published'], ['review', 'In Review'], ['approved', 'Approved'], ['changes', 'Changes Requested'], ['draft', 'Draft'], ['unpublished', 'Hidden']];
    const items = all.filter((a) => tab === 'all' || a.status === tab);
    const flagged = S.state.content.filter((c) => c.type === 'article' && c.authorId && !(S.author(c.authorId) || {}).live && c.status !== 'rejected');
    el.innerHTML = `
      <div class="page-head">
        <div><h1>Authors ${R.can('authors.edit') ? `<a class="btn btn-sm btn-pill" href="#/authors/new">${UI.icon('plus', 'sm')}Add New Author</a>` : ''}<span class="req-tag">CMS-052–057</span></h1>
        <div class="sub">Author profiles are managed in one place. Articles link to a profile by its ID, so an approved bio update appears on every article automatically.</div></div>
      </div>
      ${flagged.length ? `<div class="banner warn">${UI.icon('alert')}<div><b>${U.plural(flagged.length, 'article')} ${flagged.length === 1 ? 'uses' : 'use'} an author profile that is not approved.</b> ${flagged.map((c) => `<a href="${R.editHref(c)}">${esc(U.truncate(c.title, 50))}</a> (${esc((S.author(c.authorId) || { fullName: c.authorId }).fullName)})`).join(' · ')}. These cannot be submitted or published until the profile is approved.</div></div>` : ''}
      <div class="tabs">${tabs.map(([k, l]) => { const n = all.filter((a) => k === 'all' || a.status === k).length; return k === 'all' || n ? `<button class="tab ${tab === k ? 'on' : ''}" data-tab="${k}">${l} <span class="n">${n}</span></button>` : ''; }).join('')}</div>
      <div class="table-wrap"><div class="table-scroll"><table class="t">
        <thead><tr><th>Name</th><th class="hide-md">ID</th><th>Status</th><th>On website</th><th class="num">Articles</th><th>Updated</th></tr></thead>
        <tbody>${items.map((a) => {
          const arts = articlesBy(a.id);
          const issues = R.checksAuthor(a).filter((c) => c.level === 'error').length;
          return `<tr><td><div class="row" style="gap:12px;align-items:flex-start">${avatarFor(a)}<div><a class="row-title" href="#/authors/${a.id}">${esc(a.fullName || '(no name)')}</a><div class="row-sub">${esc(a.title || '')}</div>
              <div class="row-actions"><a href="#/authors/${a.id}">Edit</a><span class="sep">|</span><button data-prev="${a.id}">Preview bio</button></div></div></div></td>
            <td class="mono small">${a.id}</td>
            <td>${UI.status(a.status)}${issues ? ` <span class="chip t-red">${issues} to fix</span>` : ''}</td>
            <td>${a.live ? `<span class="chip t-green">Live · v${a.live.v}</span>` : '<span class="muted small">Not shown</span>'}</td>
            <td class="num">${arts.length}${arts.filter((c) => c.live).length ? ` <span class="muted small">(${arts.filter((c) => c.live).length} live)</span>` : ''}</td>
            <td class="small muted">${U.rel(a.updatedAt)}<br>${esc(S.userName((a.versions[a.versions.length - 1] || {}).by || a.owner))}</td></tr>`;
        }).join('') || `<tr><td colspan="6">${UI.empty('person', 'No authors here')}</td></tr>`}</tbody>
      </table></div><div class="table-foot"><span>${U.plural(items.length, 'author')}</span><span>Only approved, published profiles can be chosen on articles</span></div></div>`;
    el.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { tab = b.dataset.tab; C.views.authors(el); }; });
    el.querySelectorAll('[data-prev]').forEach((b) => { b.onclick = () => bioModal(S.author(b.dataset.prev)); });
  };

  const bioCard = (a) => {
    const links = (a.links || []).filter((l) => l.url);
    return `<div style="display:flex;gap:14px;padding:16px;border-radius:16px;border:1px solid var(--line);background:var(--surface-2)">
      ${avatarFor(a, 'xl')}<div style="min-width:0"><div style="font-weight:600;font-size:15px">${esc(a.fullName || 'Full name')}</div>
      <div class="small muted" style="margin:2px 0 8px">${esc(a.title || '')}${a.credentials ? ' · ' + esc(a.credentials) : ''}</div>
      <div style="font-size:13.5px;line-height:1.5">${esc(a.bio) || '<span class="muted">Bio summary goes here.</span>'}</div>
      ${links.length ? `<div class="row wrap" style="margin-top:8px;gap:12px">${links.map((l) => (Z.isHttpUrl(l.url) ? `<a class="small" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label || l.url)} ${UI.icon('ext', 'xs')}</a>` : `<span class="small" style="color:var(--red);text-decoration:line-through" title="Blocked: not an http(s) link">${esc(l.label || l.url)}</span>`)).join('')}</div>` : ''}</div></div>`;
  };
  function bioModal(a) {
    if (!a) return;
    const liveSnap = a.live ? R.versionSnap(a, a.live.v) : null;
    UI.modal({
      title: `Author bio · ${esc(a.fullName)}`, width: 560,
      body: `${liveSnap ? `<div class="small muted" style="margin-bottom:8px">Shown on articles now (v${a.live.v}):</div>${bioCard(liveSnap)}` : `<div class="banner warn">${UI.icon('alert')}<div>Not approved yet. Articles do not show this bio.</div></div>`}
        ${!liveSnap || a.v !== a.live.v ? `<div class="small muted" style="margin:16px 0 8px">Working copy (v${a.v}, ${R.statusLabel(a.status)}):</div>${bioCard(a)}` : ''}`,
      actions: [{ label: 'Close' }, { label: 'Edit Profile', kind: 'primary', onClick: () => C.app.go(`#/authors/${a.id}`) }],
    });
  }

  /* ------------------------------------------------------------------ */
  /* Editor                                                               */
  /* ------------------------------------------------------------------ */
  C.views.authorEdit = (el, { params }) => {
    let a;
    if (params.id === 'new') {
      if (!R.can('authors.edit')) { el.innerHTML = UI.empty('lock', 'You cannot create author profiles', 'Ask a writer or an administrator.', '<a class="btn" href="#/authors">Back</a>'); return; }
      a = { id: null, fullName: '', title: '', bio: '', credentials: '', links: [], status: 'draft', v: 0, owner: S.me().id, createdAt: U.now(), updatedAt: U.now(), comments: [], publishLog: [], versions: [], approval: null, live: null, submittedBy: null };
    } else a = S.author(params.id);
    if (!a) { el.innerHTML = UI.empty('alert', 'Author not found', '', '<a class="btn" href="#/authors">Back to Authors</a>'); return; }

    const d = { fullName: a.fullName, title: a.title, bio: a.bio, credentials: a.credentials, links: U.clone(a.links || []) };
    let dirty = false;
    const locked = ['review'].includes(a.status);
    const canEdit = R.can('authors.edit') && !locked;
    const dis = canEdit ? '' : 'disabled';
    const BIO_MAX = 400;

    const linksHtml = () => `<div class="list-field" id="links">${d.links.map((l, i) => {
      const bad = l.url && !Z.isHttpUrl(l.url);
      return `<div><div class="list-row" style="--cols:2"><input class="input" data-l="${i}" data-k="label" value="${esc(l.label)}" placeholder="Label, e.g. LinkedIn" ${dis}><input class="input ${bad ? 'invalid' : ''}" data-l="${i}" data-k="url" value="${esc(l.url)}" placeholder="https://…" ${dis}><button class="icon-btn sm" data-ldel="${i}" aria-label="Remove link" ${dis}>${UI.icon('x', 'sm')}</button></div>${bad ? '<div class="hint err" style="margin:-4px 0 6px">Only http:// or https:// links are allowed. This link will be blocked.</div>' : ''}</div>`;
    }).join('') || '<div class="small muted">No links. Add LinkedIn or a portfolio page if useful.</div>'}</div>
      ${canEdit && d.links.length < 5 ? `<button class="btn btn-sm btn-ghost" id="l-add" style="margin-top:10px">${UI.icon('plus', 'sm')}Add link</button>` : ''}`;

    const banners = () => {
      const b = [];
      const lastChange = (a.comments || []).filter((c) => c.kind === 'change').slice(-1)[0];
      if (a.status === 'review') b.push(['info', 'lock', `<b>In review — locked.</b> Submitted by ${esc(S.userName(a.submittedBy || a.owner))} ${U.rel(a.updatedAt)}.`]);
      if (a.status === 'changes' && lastChange) b.push(['warn', 'edit', `<b>Changes requested by ${esc(S.userName(lastChange.by))}:</b> ${esc(lastChange.text)}`]);
      if (a.live && a.status !== 'published') b.push(['info', 'globe', `<b>Approved bio v${a.live.v} stays on articles</b> until this update is approved and published.`]);
      if (!canEdit && !locked) b.push(['info', 'eye', '<b>View only.</b> Your role cannot edit author profiles.']);
      return b.map(([k, i, t]) => `<div class="banner ${k}">${UI.icon(i)}<div>${t}</div></div>`).join('');
    };

    const checksHtml = () => {
      const list = R.checksAuthor({ ...a, ...d });
      return `<div class="checks">${list.map((c) => `<div class="check-item ${c.level}"><span class="ci">${UI.icon(c.level === 'ok' ? 'check' : c.level === 'warn' ? 'alert' : 'x')}</span><div><div>${esc(c.label)}</div>${c.detail ? `<div class="cd">${esc(c.detail)}</div>` : ''}</div></div>`).join('')}</div>`;
    };

    const pubBox = () => {
      const acts = a.id ? R.actions(a) : [];
      const prim = acts.filter((x) => ['primary', 'success'].includes(x.kind));
      const other = acts.filter((x) => !['primary', 'success'].includes(x.kind));
      const why = acts.filter((x) => x.disabled && x.why).map((x) => x.why);
      const arts = a.id ? articlesBy(a.id) : [];
      return UI.box({
        title: 'Publish', icon: 'send', id: 'a-pub', collapsible: false,
        body: `<dl class="kv">
            <dt>${UI.icon('info', 'sm')}Status</dt><dd>${UI.status(a.status)}</dd>
            <dt>${UI.icon('key', 'sm')}Profile ID</dt><dd class="mono">${a.id || 'Assigned on save'}</dd>
            <dt>${UI.icon('globe', 'sm')}On articles</dt><dd>${a.live ? `v${a.live.v} · approved` : '<span class="muted">Not shown</span>'}</dd>
            ${a.approval ? `<dt>${UI.icon('seal', 'sm')}Approved</dt><dd>${esc(S.userName(a.approval.by))} · v${a.approval.v} · ${U.fmtDateTime(a.approval.at)}</dd>` : ''}
            ${(a.publishLog || [])[0] ? (() => { const p = a.publishLog[0]; return `<dt>${UI.icon('send', 'sm')}Last publish</dt><dd>${p.result === 'success' ? 'Live' : '<span style="color:var(--red)">Failed</span>'} · v${p.v} · ${U.fmtDateTime(p.at)}<div class="tiny muted mono">${esc(p.jobRef || '')}</div></dd>`; })() : ''}
            <dt>${UI.icon('doc', 'sm')}Used on</dt><dd>${U.plural(arts.length, 'article')}</dd>
            <dt>${UI.icon('history', 'sm')}Revisions</dt><dd>${a.v || 0}</dd>
          </dl>
          <div class="row" style="margin-top:14px"><button class="btn grow" id="a-save" ${canEdit ? '' : 'disabled'}>${UI.icon('check', 'sm')}Save Draft</button><button class="btn" id="a-prev">${UI.icon('eye', 'sm')}Preview</button></div>
          <div class="tiny muted" id="a-saved" style="margin-top:8px">${dirty ? '<span style="color:var(--orange)">●</span> Unsaved changes' : a.id ? `Saved ${U.rel(a.updatedAt)}` : 'Not saved yet'}</div>`,
        foot: `<div style="display:grid;gap:8px;width:100%">
            ${!a.id ? '<div class="small muted">Save the profile, then submit it for approval.</div>' : ''}
            ${prim.map((x) => `<button class="btn btn-${x.kind} btn-lg btn-block" data-act="${x.id}" ${x.disabled ? 'disabled' : ''}>${esc(x.label)}</button>`).join('')}
            ${other.length ? `<div class="row wrap">${other.map((x) => `<button class="btn btn-sm ${x.kind === 'danger' ? 'btn-danger' : ''} grow" data-act="${x.id}" ${x.disabled ? 'disabled' : ''}>${esc(x.label)}</button>`).join('')}</div>` : ''}
            ${why.length ? `<div class="tiny" style="color:var(--orange)">${esc(why.join(' '))}</div>` : ''}
          </div>`,
      });
    };

    const versionsHtml = () => {
      const vs = [...(a.versions || [])].reverse();
      return vs.length ? `<div class="vlist">${vs.slice(0, 10).map((v) => `<div class="vrow"><span class="vnum">v${v.v}</span><div class="grow"><div>${esc(v.note || 'Saved')}</div><div class="small muted">${esc(S.userName(v.by))} · ${U.fmtDateTime(v.at)}</div></div>${a.live && a.live.v === v.v ? '<span class="chip t-live">Live</span>' : ''}${v.v === a.v ? '<span class="chip">Current</span>' : ''}${canEdit && v.v !== a.v ? `<button class="btn btn-sm btn-ghost" data-vrest="${v.v}">Restore</button>` : ''}</div>`).join('')}</div>` : '<div class="box-body small muted">Versions are kept each time you save.</div>';
    };

    const commentsHtml = () => {
      const list = a.comments || [];
      const kindLbl = { change: 'Change request', approval: 'Approved', rejection: 'Rejected' };
      return `<div class="thread">${list.length ? list.map((c) => `<div class="comment ${c.kind}">${UI.avatar(S.user(c.by))}<div class="bubble"><div class="who"><b>${esc(S.userName(c.by))}</b>${kindLbl[c.kind] ? `<span class="chip ${c.kind === 'change' ? 't-orange' : c.kind === 'approval' ? 't-green' : 't-red'}" style="height:18px;font-size:11px">${kindLbl[c.kind]}</span>` : ''}<span>${U.rel(c.at)}</span></div>${esc(c.text)}</div></div>`).join('') : '<div class="small muted">No comments yet.</div>'}</div>
        ${a.id && (R.can('content.review') || R.can('authors.edit')) ? '<div style="margin-top:12px"><textarea class="textarea" id="a-cmt" placeholder="Add a comment…" style="min-height:60px"></textarea><div class="row" style="justify-content:flex-end;margin-top:8px"><button class="btn btn-sm" id="a-cmt-add">Add Comment</button></div></div>' : ''}`;
    };

    const render = () => {
      const arts = a.id ? articlesBy(a.id) : [];
      el.innerHTML = `<div class="a-root">
        <div class="page-head"><div>
          <div class="crumbs"><a href="#/authors">Authors</a> ${UI.icon('chevR', 'xs')} ${a.id ? 'Edit' : 'Add New'}</div>
          <h1>${a.id ? 'Edit Author Profile' : 'Add New Author'} ${UI.status(a.status, 'lg')}${a.id ? `<span class="id-tag">${a.id}</span>` : ''}</h1></div></div>
        ${banners()}
        <div class="editor-grid">
          <div class="editor-main">
            <input class="title-input" data-f="fullName" value="${esc(d.fullName)}" placeholder="Full name" aria-label="Full name" ${dis}>
            <div class="main-boxes" style="margin-top:16px">
              ${UI.box({ title: 'Profile', icon: 'person', body: `
                <div class="field"><label for="a-title">Professional title</label><input class="input" id="a-title" data-f="title" value="${esc(d.title)}" placeholder="e.g. Senior Credit Analyst" ${dis}></div>
                <div class="field"><label for="a-bio">Bio summary <span class="req">*</span><span class="grow"></span><span class="counter" id="bio-c"></span></label><textarea class="textarea" id="a-bio" data-f="bio" placeholder="Two or three sentences about the author's experience. Plain text only." style="min-height:110px" ${dis}>${esc(d.bio)}</textarea><div class="hint">Shown at the end of every article by this author. Up to ${BIO_MAX} characters.</div></div>
                <div class="field" style="margin-bottom:0"><label for="a-cred">Credentials <span class="muted" style="font-weight:400">(optional)</span></label><input class="input" id="a-cred" data-f="credentials" value="${esc(d.credentials)}" placeholder="e.g. MBA (Finance); NISM certified" ${dis}></div>` })}
              ${UI.box({ title: 'Links', icon: 'link', body: `<div id="links-host">${linksHtml()}</div>` })}
              ${UI.box({ title: `Review & comments <span class="role-chip">${(a.comments || []).length}</span>`, icon: 'seal', body: `<div id="a-cmts">${commentsHtml()}</div>` })}
              ${UI.box({ title: `Version history <span class="role-chip">${(a.versions || []).length}</span>`, icon: 'history', flush: true, id: 'a-ver', body: versionsHtml() })}
            </div>
          </div>
          <aside class="editor-side">
            <div id="a-pub-host">${pubBox()}</div>
            ${UI.box({ title: 'Checks', icon: 'shield', body: `<div id="a-chk">${checksHtml()}</div>` })}
            ${UI.box({ title: 'How it appears on articles', icon: 'eye', body: `<div id="a-card">${bioCard(d)}</div><div class="hint" style="margin-top:8px">Articles show the latest <b>approved</b> version. Unsafe links are never shown.</div>` })}
            ${UI.box({ title: `Articles <span class="role-chip">${arts.length}</span>`, icon: 'doc', flush: true, cls: arts.length ? '' : 'collapsed', body: arts.length ? arts.map((c) => `<a class="list-item" href="${R.editHref(c)}"><div class="grow" style="min-width:0"><div class="t1" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.title)}</div><div class="t2">${c.id}</div></div>${UI.status(c.status)}</a>`).join('') : '<div class="box-body small muted">No articles use this profile yet.</div>' })}
          </aside>
        </div></div>`;
      bind();
      upd();
    };

    const upd = () => {
      const c = el.querySelector('#bio-c');
      if (c) { const n = (d.bio || '').length; c.textContent = `${n} / ${BIO_MAX}`; c.className = 'counter ' + (n > BIO_MAX ? 'err' : ''); }
      el.querySelector('#a-chk').innerHTML = checksHtml();
      el.querySelector('#a-card').innerHTML = bioCard(d);
      const s = el.querySelector('#a-saved');
      if (s) s.innerHTML = dirty ? '<span style="color:var(--orange)">●</span> Unsaved changes' : a.id ? `Saved ${U.rel(a.updatedAt)}` : 'Not saved yet';
    };
    const changed = () => { dirty = true; upd(); };

    function save({ quiet = false } = {}) {
      if (!canEdit) return false;
      if ((d.bio || '').length > BIO_MAX) { UI.toast(`Bio summary is over ${BIO_MAX} characters`, 'err'); return false; }
      if (Z.hasUnsafe(d.fullName + d.title + d.bio + d.credentials)) { UI.toast('Remove code or HTML from the profile', 'err'); return false; }
      d.links = d.links.filter((l) => l.label || l.url);
      const wasNew = !a.id;
      const before = a.status;
      Object.assign(a, U.clone(d));
      if (wasNew) { a.id = S.next('author', 'AUT-', 3); S.state.authors.push(a); }
      const r = R.saveItem(a);
      dirty = false;
      if (r.info) UI.toast(r.info, 'warn', 6000);
      else if (!quiet) UI.toast(r.changed ? `Profile saved · v${a.v}` : 'No changes to save', r.changed ? 'ok' : 'info');
      if (wasNew) { const h = `#/authors/${a.id}`; history.replaceState(null, '', h); C.app.markHash(h); C.app.current.params.id = a.id; }
      if (wasNew || before !== a.status || r.changed) rerender();
      return true;
    }
    const rerender = () => C.views.authorEdit(el, { params: { id: a.id } });

    async function act(id) {
      if (dirty && !save({ quiet: true })) return;
      let r = { ok: true };
      if (id === 'submit') { r = R.transition(a, 'review'); if (r.ok) UI.toast('Submitted for approval', 'ok'); }
      if (id === 'withdraw') r = R.transition(a, 'draft');
      if (id === 'approve') { const c = await UI.prompt({ title: 'Approve author profile', label: 'Note (optional)', textarea: true, required: false, ok: 'Approve' }); if (c === null) return; r = R.transition(a, 'approved', { comment: c }); }
      if (id === 'changes') { const c = await UI.prompt({ title: 'Request changes', label: 'What needs to change?', textarea: true, ok: 'Send back' }); if (c === null) return; r = R.transition(a, 'changes', { comment: c }); }
      if (id === 'reject') { const c = await UI.prompt({ title: 'Reject profile', label: 'Reason', textarea: true, ok: 'Reject' }); if (c === null) return; r = R.transition(a, 'rejected', { comment: c }); }
      if (id === 'publish') { await C.views.publishFlow(a); }
      if (id === 'unpublish') {
        const live = articlesBy(a.id).filter((c) => c.live);
        const ok = await UI.confirm('Hide this author profile?', `The bio stops showing on articles.${live.length ? `<div class="banner warn" style="margin-top:12px">${UI.icon('alert')}<div><b>${U.plural(live.length, 'live article')}</b> use this profile. Their author box will be hidden, and they cannot be updated until they use an approved author.</div></div>` : ''}`, { ok: 'Hide Profile', danger: true });
        if (!ok) return;
        r = R.unpublish(a, { rule: 'gone' });
        if (r.ok) UI.toast('Profile hidden from articles', 'ok');
      }
      if (!r.ok) {
        if (r.checks) UI.modal({ title: 'Fix these first', width: 480, body: `<div class="checks">${r.checks.map((c) => `<div class="check-item error"><span class="ci">${UI.icon('x')}</span><div><div>${esc(c.label)}</div>${c.detail ? `<div class="cd">${esc(c.detail)}</div>` : ''}</div></div>`).join('')}</div>`, actions: [{ label: 'OK', kind: 'primary' }] });
        else UI.toast(r.error, 'err', 5000);
        return;
      }
      C.app.renderTop();
      rerender();
    }

    function bind() {
      const root = el.querySelector('.a-root');
      root.addEventListener('input', (e) => {
        const t = e.target;
        if (t.dataset.f) { d[t.dataset.f] = t.value; changed(); }
        if (t.dataset.l !== undefined) {
          d.links[+t.dataset.l][t.dataset.k] = t.value; changed();
          if (t.dataset.k === 'url') { const bad = t.value && !Z.isHttpUrl(t.value); t.classList.toggle('invalid', !!bad); }
        }
      });
      root.addEventListener('change', (e) => { if (e.target.dataset.k === 'url') { const pos = e.target.dataset.l; el.querySelector('#links-host').innerHTML = linksHtml(); el.querySelector(`[data-l="${pos}"][data-k="url"]`)?.focus(); } });
      root.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } });
      root.querySelector('#links-host').addEventListener('click', (e) => {
        if (e.target.closest('#l-add')) { d.links.push({ label: '', url: '' }); changed(); el.querySelector('#links-host').innerHTML = linksHtml(); }
        const del = e.target.closest('[data-ldel]');
        if (del) { d.links.splice(+del.dataset.ldel, 1); changed(); el.querySelector('#links-host').innerHTML = linksHtml(); }
      });
      root.querySelector('#a-pub-host').addEventListener('click', (e) => {
        if (e.target.closest('#a-save')) save();
        if (e.target.closest('#a-prev')) {
          UI.modal({ title: 'Preview: author box on an article', width: 560, body: `${bioCard(d)}${!a.live ? `<div class="banner warn" style="margin-top:14px">${UI.icon('alert')}<div>Not approved yet. Articles will not show this bio until it is approved and published.</div></div>` : ''}`, actions: [{ label: 'Close', kind: 'primary' }] });
        }
        const b = e.target.closest('[data-act]');
        if (b) act(b.dataset.act);
      });
      const cm = root.querySelector('#a-cmts');
      cm.addEventListener('click', (e) => {
        if (!e.target.closest('#a-cmt-add')) return;
        const text = el.querySelector('#a-cmt').value.trim();
        if (!text) return UI.toast('Write a comment first', 'warn');
        a.comments.push({ id: 'CMT-' + U.rand(6), by: S.me().id, at: U.now(), kind: 'comment', text });
        S.log('Commented', R.target(a), U.truncate(text, 100));
        S.save();
        cm.innerHTML = commentsHtml();
      });
      root.querySelector('#a-ver').addEventListener('click', async (e) => {
        const r = e.target.closest('[data-vrest]');
        if (!r) return;
        const v = +r.dataset.vrest;
        const snap = R.versionSnap(a, v);
        if (!snap || !(await UI.confirm(`Restore version v${v}?`, 'It becomes a new version and needs approval before it shows on articles.', { ok: `Restore v${v}` }))) return;
        Object.assign(d, U.clone(snap));
        Object.assign(a, U.clone(snap));
        R.saveItem(a, { note: `Restored from v${v}` });
        if (!['draft', 'changes'].includes(a.status)) { a.status = 'draft'; a.approval = null; S.save(); }
        dirty = false;
        rerender();
      });
      C.app.guard = async () => !dirty || UI.confirm('Leave without saving?', 'You have unsaved changes to this author profile.', { ok: 'Leave without saving', danger: true, cancel: 'Stay' });
      window.onbeforeunload = (ev) => { if (dirty) { ev.preventDefault(); ev.returnValue = ''; return ''; } return undefined; };
    }

    render();
  };
})(window.CMS);
