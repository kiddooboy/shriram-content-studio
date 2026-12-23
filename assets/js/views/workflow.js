/* Reviews: one queue for everything waiting on someone (CMS-013..016, CMS-042 failures, CMS-018 schedule). */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, R = C.rules, UI = C.ui;
  const esc = U.esc;
  C.views = C.views || {};

  let tab = null;
  let mine = false;

  C.views.reviews = (el, { query }) => {
    const me = S.me();
    const everything = () => [...S.state.content, ...S.state.authors];
    const kindLabel = (it) => (it.fullName !== undefined ? 'Author' : it.type === 'article' ? 'Article' : it.type === 'product' ? 'Product page' : 'Page');
    const kindIcon = (it) => (it.fullName !== undefined ? 'person' : it.type === 'article' ? 'doc' : it.type === 'product' ? 'product' : 'pages');
    const isMine = (it) => it.owner === me.id || it.submittedBy === me.id;

    const TABS = [
      { id: 'review', label: 'Waiting for Review', icon: 'seal', items: () => everything().filter((x) => x.status === 'review'), empty: 'Nothing is waiting for review.' },
      { id: 'changes', label: 'Changes Requested', icon: 'edit', items: () => everything().filter((x) => x.status === 'changes'), empty: 'No open change requests.' },
      { id: 'approved', label: 'Ready to Publish', icon: 'check', items: () => everything().filter((x) => x.status === 'approved'), empty: 'Nothing is approved and waiting to be published.' },
      { id: 'scheduled', label: 'Scheduled', icon: 'calendar', items: () => S.state.content.filter((x) => x.schedule), empty: 'Nothing is scheduled.' },
      { id: 'failed', label: 'Failed', icon: 'alert', items: () => everything().filter((x) => x.status === 'failed'), empty: 'No failed publishing jobs.' },
      { id: 'variables', label: 'Variable Changes', icon: 'braces', items: () => S.state.variables.filter((v) => v.pending), empty: 'No variable changes waiting for approval.' },
    ];
    if (!tab) {
      tab = query.get('tab')
        || (R.can('content.review') || R.can('content.approve') ? 'review' : R.can('content.publish') ? 'approved' : R.can('content.edit') ? 'changes' : 'review');
    }
    if (query.get('tab')) tab = query.get('tab');
    if (query.get('mine')) mine = query.get('mine') === '1';
    const cur = TABS.find((t) => t.id === tab) || TABS[0];

    const contentRow = (it) => {
      const chk = R.checkSummary(R.checks(it));
      const acts = R.actions(it).filter((a) => ['approve', 'changes', 'reject', 'publish', 'unschedule', 'submit'].includes(a.id));
      const lastC = (it.comments || []).filter((c) => c.kind === 'change').slice(-1)[0];
      const when = it.schedule ? `${it.schedule.action === 'publish' ? 'Goes live' : 'Taken down'} ${U.fmtDateTime(it.schedule.at)} ${U.tzLabel()}` : `Updated ${U.rel(it.updatedAt)}`;
      return `<tr>
        <td><div class="row" style="gap:10px;align-items:flex-start"><span class="bico" style="width:30px;height:30px;border-radius:8px;display:grid;place-items:center;background:var(--fill-2);flex:none">${UI.icon(kindIcon(it), 'sm')}</span>
          <div style="min-width:0"><a class="row-title" href="${R.editHref(it)}">${esc(R.titleOf(it))}</a>
          <div class="row-sub">${kindLabel(it)} · ${it.id} · v${it.v}${it.live ? ` · live v${it.live.v}` : ''}${it.batchRef ? ` · batch ${esc(it.batchRef)}` : ''}</div>
          ${it.status === 'changes' && lastC ? `<div class="small" style="margin-top:6px;color:var(--orange)">“${esc(U.truncate(lastC.text, 140))}” — ${esc(S.userName(lastC.by))}</div>` : ''}
          ${it.status === 'failed' && it.lastError ? `<div class="small" style="margin-top:6px;color:var(--red)">${esc(U.truncate(it.lastError, 150))}</div>` : ''}
          <div class="row-actions"><a href="${R.editHref(it)}">Open</a>${it.fullName === undefined ? `<span class="sep">|</span><button data-prev="${it.id}">Preview</button>` : ''}</div></div></div></td>
        <td>${UI.status(it.status)}${it.status !== 'published' && chk.errors ? `<div style="margin-top:4px"><span class="chip t-red">${chk.errors} to fix</span></div>` : ''}</td>
        <td class="small">${esc(S.userName(it.submittedBy || it.owner))}<div class="muted">${when}</div></td>
        <td style="text-align:right;white-space:nowrap">${acts.map((a) => `<button class="btn btn-sm ${a.kind === 'success' ? 'btn-success' : a.kind === 'primary' ? 'btn-primary' : a.kind === 'danger' ? 'btn-danger' : ''}" data-q="${a.id}" data-id="${it.id}" ${a.disabled ? `disabled title="${esc(a.why || '')}"` : ''}>${esc(a.label.replace('…', ''))}</button>`).join(' ') || `<a class="btn btn-sm" href="${R.editHref(it)}">Open</a>`}</td>
      </tr>`;
    };

    const varRow = (v) => {
      const p = v.pending;
      const used = R.variableUsage(v.key);
      const self = p.by === me.id && !S.state.settings.allowSelfApproval;
      return `<tr><td><div class="row-title"><code>{{${esc(v.key)}}}</code></div><div class="row-sub">${esc(v.name)}</div>${p.note ? `<div class="small muted" style="margin-top:4px">“${esc(p.note)}”</div>` : ''}</td>
        <td><span class="chip">${esc(v.value)}</span> → <span class="chip t-blue">${esc(p.value)}</span><div class="small muted" style="margin-top:4px">Used in ${U.plural(used.length, 'item')} · ${used.filter((c) => c.live).length} live</div></td>
        <td class="small">${esc(S.userName(p.by))}<div class="muted">${U.rel(p.at)}</div></td>
        <td style="text-align:right;white-space:nowrap">${R.can('variables.approve') ? `<button class="btn btn-sm btn-success" data-vok="${v.key}" ${self ? 'disabled title="Company policy: you cannot approve your own change"' : ''}>Approve</button> <button class="btn btn-sm btn-danger" data-vno="${v.key}">Reject</button>` : '<a class="btn btn-sm" href="#/seo/variables">Open</a>'}</td></tr>`;
    };

    const draw = () => {
      let items = cur.items();
      if (mine && cur.id !== 'variables') items = items.filter(isMine);
      const isVar = cur.id === 'variables';
      el.innerHTML = `
        <div class="page-head">
          <div><h1>Reviews <span class="req-tag">CMS-013–016</span></h1>
          <div class="sub">Everything waiting for a decision. Nothing reaches the website until an approver has approved it and a publisher has published it.</div></div>
          <div class="head-actions"><div class="seg" id="r-mine"><button class="${mine ? '' : 'on'}" data-m="0">Everyone</button><button class="${mine ? 'on' : ''}" data-m="1">My Items</button></div></div>
        </div>
        <div class="tabs">${TABS.map((t) => { const n = t.items().filter((x) => !mine || t.id === 'variables' || isMine(x)).length; return `<button class="tab ${t.id === cur.id ? 'on' : ''}" data-tab="${t.id}">${t.label} <span class="n">${n}</span></button>`; }).join('')}</div>
        ${cur.id === 'review' && !S.state.settings.allowSelfApproval ? `<div class="banner info">${UI.icon('info')}<div>Company policy: people cannot approve content they wrote or submitted themselves. Change this in Settings › Workflow.</div></div>` : ''}
        ${cur.id === 'failed' && items.length ? `<div class="banner err">${UI.icon('alert')}<div><b>Publishing failed for ${U.plural(items.length, 'item')}.</b> The previous live version is still showing for each one. Fix the cause, then retry.</div></div>` : ''}
        <div class="table-wrap"><div class="table-scroll"><table class="t">
          <thead><tr>${isVar ? '<th>Variable</th><th>Change</th><th>Proposed by</th><th></th>' : '<th>Item</th><th>Status</th><th>Owner</th><th></th>'}</tr></thead>
          <tbody>${items.length ? items.map(isVar ? varRow : contentRow).join('') : `<tr><td colspan="4">${UI.empty(cur.icon, cur.empty, mine ? 'Switch to Everyone to see other people’s items.' : '')}</td></tr>`}</tbody>
        </table></div><div class="table-foot"><span>${U.plural(items.length, 'item')}</span><span>Approvals are recorded in the activity log</span></div></div>`;
      bind();
    };

    const find = (id) => S.get(id) || S.author(id);

    function bind() {
      el.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { tab = b.dataset.tab; history.replaceState(null, '', `#/reviews?tab=${tab}`); C.app.markHash(`#/reviews?tab=${tab}`); draw(); }; });
      el.querySelector('#r-mine').onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) { mine = b.dataset.m === '1'; draw(); } };
      el.querySelectorAll('[data-prev]').forEach((b) => { b.onclick = () => C.preview.open(S.get(b.dataset.prev)); });
      el.querySelectorAll('[data-q]').forEach((b) => {
        b.onclick = async () => {
          const it = find(b.dataset.id);
          const a = b.dataset.q;
          let r = { ok: true };
          if (a === 'approve') { const c = await UI.prompt({ title: `Approve “${esc(U.truncate(R.titleOf(it), 50))}”`, label: 'Note for the publisher (optional)', textarea: true, required: false, ok: 'Approve' }); if (c === null) return; r = R.transition(it, 'approved', { comment: c }); }
          if (a === 'changes') { const c = await UI.prompt({ title: 'Request changes', label: 'What needs to change?', textarea: true, ok: 'Send back to writer' }); if (c === null) return; r = R.transition(it, 'changes', { comment: c }); }
          if (a === 'reject') { const c = await UI.prompt({ title: 'Reject', label: 'Reason', textarea: true, ok: 'Reject' }); if (c === null) return; r = R.transition(it, 'rejected', { comment: c }); }
          if (a === 'submit') r = R.transition(it, 'review');
          if (a === 'unschedule') r = R.transition(it, 'approved');
          if (a === 'publish') await C.views.publishFlow(it);
          if (!r.ok) { UI.toast(r.error, 'err', 6000); return; }
          if (a !== 'publish') UI.toast({ approve: 'Approved', changes: 'Sent back to the writer', reject: 'Rejected', submit: 'Submitted for review', unschedule: 'Schedule cancelled' }[a], 'ok');
          C.app.renderTop();
          draw();
        };
      });
      el.querySelectorAll('[data-vok]').forEach((b) => { b.onclick = () => { C.views.approveVariable(b.dataset.vok); draw(); }; });
      el.querySelectorAll('[data-vno]').forEach((b) => { b.onclick = async () => { await C.views.rejectVariable(b.dataset.vno); draw(); }; });
    }

    draw();
  };

  /* Shared with the SEO › Variables screen */
  C.views.approveVariable = (key) => {
    const v = S.variable(key);
    if (!v || !v.pending) return;
    if (!R.can('variables.approve')) { UI.toast('Your role cannot approve variable changes', 'err'); return; }
    if (v.pending.by === S.me().id && !S.state.settings.allowSelfApproval) { UI.toast('Company policy: you cannot approve your own change', 'err'); return; }
    const from = v.value;
    v.value = v.pending.value;
    v.updatedBy = v.pending.by;
    v.updatedAt = U.now();
    v.pending = null;
    const live = R.variableUsage(key).filter((c) => c.live);
    S.log('Approved variable change', { kind: 'variable', id: key, title: v.name }, `${from} → ${v.value}; cache refreshed for ${U.plural(live.length, 'live page')}`);
    S.notify({ text: `Variable updated: {{${key}}} is now ${v.value}`, link: '#/seo/variables', kind: 'ok', roles: ['seo'] });
    S.save();
    UI.toast(`{{${key}}} is now ${v.value}. ${U.plural(live.length, 'live page')} updated.`, 'ok', 4500);
    C.app.renderTop();
    // the website gets variables already filled in: send it the live articles and product pages again with the new value
    const usedOnSite = S.state.content.some((c) => c.live && ['article', 'product'].includes(c.type) && R.varTokens(R.itemText(R.versionSnap(c, c.live.v) || c)).includes(key));
    if (usedOnSite && C.website) C.website.push(`variable {{${key}}} changed: ${from} → ${v.value}`).then((r) => {
      if (r.ok) { S.save(); return; }
      S.log('Website hand-off failed', { kind: 'variable', id: key, title: v.name }, `The new value is not on the website yet: ${r.error}`);
      S.notify({ text: `The website did not get the new value of {{${key}}}. Send it again from Settings → Website hand-off.`, link: '#/settings', kind: 'err', roles: ['publisher', 'admin'] });
      S.save();
      C.app.renderTop();
    });
  };
  C.views.rejectVariable = async (key) => {
    const v = S.variable(key);
    if (!v || !v.pending) return;
    const why = await UI.prompt({ title: `Reject change to {{${esc(key)}}}`, label: 'Reason', textarea: true, ok: 'Reject' });
    if (why === null) return;
    S.log('Rejected variable change', { kind: 'variable', id: key, title: v.name }, `${v.value} → ${v.pending.value} rejected: ${why}`);
    S.notify({ text: `Variable change rejected: {{${key}}}`, link: '#/seo/variables', kind: 'warn', users: [v.pending.by] });
    v.pending = null;
    S.save();
    UI.toast('Change rejected', 'ok');
    C.app.renderTop();
  };
})(window.CMS);
