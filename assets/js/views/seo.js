/* SEO: redirects (CMS-036), variables (CMS-051), XML sitemap (CMS-034), structured data templates (CMS-033). */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, R = C.rules, UI = C.ui;
  const esc = U.esc;
  C.views = C.views || {};

  const TABS = [['redirects', 'Redirects', 'branch', 'CMS-036'], ['variables', 'Variables', 'braces', 'CMS-051'], ['sitemap', 'XML Sitemap', 'sitemap', 'CMS-034'], ['schema', 'Structured Data', 'code', 'CMS-033']];

  C.views.seo = (el, { params }) => {
    const tab = params.tab;
    const t = TABS.find((x) => x[0] === tab);
    const head = `<div class="page-head"><div><h1>${t[1]} <span class="req-tag">${t[3]}</span></h1><div class="sub">${{
      redirects: 'Send visitors and search engines from old addresses to new ones. Loops and long chains are blocked.',
      variables: 'Shared values such as the interest rate. Change them once, with approval, and every page that uses them updates.',
      sitemap: 'Built automatically from what is live. Pages set to noindex, drafts and unpublished pages are left out.',
      schema: 'Approved structured-data templates, filled in automatically from each page. Free-form code is not allowed.',
    }[tab]}</div></div></div>
      <div class="tabs">${TABS.map(([k, l, i]) => `<a class="tab ${k === tab ? 'on' : ''}" href="#/seo/${k}">${UI.icon(i, 'sm')}${l}</a>`).join('')}</div>`;
    ({ redirects, variables, sitemap, schema })[tab](el, head);
  };

  /* ------------------------------------------------------------------ */
  /* Redirects                                                            */
  /* ------------------------------------------------------------------ */
  let rq = '';
  const chainOf = (path) => {
    const map = new Map(S.state.redirects.map((r) => [r.from, r]));
    const hops = [];
    let cur = path.split(/[?#]/)[0];
    const seen = new Set();
    while (map.has(cur)) {
      if (seen.has(cur)) return { hops, loop: true };
      seen.add(cur);
      const r = map.get(cur);
      hops.push(r);
      cur = r.to;
      if (hops.length > 20) break;
    }
    return { hops, final: cur, loop: false };
  };

  function redirects(el, head) {
    const can = R.can('redirects.manage');
    const list = S.state.redirects.filter((r) => !rq || [r.from, r.to, r.note].some((x) => String(x || '').toLowerCase().includes(rq.toLowerCase())));
    const n301 = S.state.redirects.filter((r) => r.type === 301).length;
    el.innerHTML = `${head}
      <div class="dash-grid">
        <div>
          <div class="table-wrap">
            <div class="toolbar"><b>${U.plural(S.state.redirects.length, 'redirect')}</b><span class="small muted">${n301} permanent (301) · ${S.state.redirects.length - n301} temporary (302)</span>
              <div class="search">${UI.icon('search', 'sm')}<input class="input" id="r-q" placeholder="Search redirects" value="${esc(rq)}"></div></div>
            <div class="table-scroll"><table class="t"><thead><tr><th>From</th><th></th><th>To</th><th>Type</th><th>Created</th>${can ? '<th></th>' : ''}</tr></thead>
            <tbody>${list.map((r) => `<tr><td class="mono small c-labeled" style="word-break:break-all">${esc(r.from)}</td><td class="c-arrow">${UI.icon('chevR', 'sm')}</td><td class="mono small" style="word-break:break-all">${esc(r.to)}${r.note ? `<div class="row-sub" style="font-family:var(--font)">${esc(r.note)}</div>` : ''}</td>
              <td><span class="chip ${r.type === 301 ? 't-blue' : 't-orange'}">${r.type}</span></td><td class="small">${esc(S.userName(r.by))}<div class="muted">${U.fmtDate(r.at)}</div></td>
              ${can ? `<td style="white-space:nowrap;text-align:right"><button class="btn btn-sm btn-ghost" data-edit="${r.id}">Edit</button><button class="btn btn-sm btn-ghost btn-danger" data-del="${r.id}">Delete</button></td>` : ''}</tr>`).join('') || `<tr><td colspan="6">${UI.empty('branch', 'No redirects found')}</td></tr>`}</tbody></table></div>
          </div>
          ${S.state.exceptions.length ? `<div class="table-wrap" style="margin-top:16px"><div class="toolbar"><b>Approved exceptions</b><span class="small muted">Address changes recorded without a redirect</span></div><div class="table-scroll"><table class="t"><thead><tr><th>Old address</th><th>New address</th><th>Reason</th><th>By</th></tr></thead><tbody>${S.state.exceptions.map((x) => `<tr><td class="mono small">${esc(x.from)}</td><td class="mono small">${esc(x.to)}</td><td class="small">${esc(x.reason)}</td><td class="small">${esc(S.userName(x.by))}<div class="muted">${U.fmtDate(x.at)}</div></td></tr>`).join('')}</tbody></table></div></div>` : ''}
        </div>
        <div>
          ${can ? UI.box({ title: 'Add redirect', icon: 'plus', collapsible: false, body: `
            <div class="field"><label for="r-from">From (old address)</label><input class="input mono" id="r-from" placeholder="/old-page"></div>
            <div class="field"><label for="r-to">To (new address)</label><input class="input mono" id="r-to" placeholder="/new-page or https://…" list="r-paths"><datalist id="r-paths">${S.state.content.filter((c) => c.live).map((c) => `<option value="${esc(R.pathOf(c))}">`).join('')}</datalist></div>
            <div class="field"><label>Type</label><div class="seg" id="r-type"><button class="on" data-t="301">301 Permanent</button><button data-t="302">302 Temporary</button></div></div>
            <div class="field"><label for="r-note">Note <span class="muted" style="font-weight:400">(optional)</span></label><input class="input" id="r-note" placeholder="Why this redirect exists"></div>
            <div id="r-msg" class="hint" style="min-height:18px"></div>`, foot: '<button class="btn btn-primary btn-block" id="r-add">Add Redirect</button>' }) : `<div class="banner info">${UI.icon('lock')}<div>Only SEO managers and administrators can change redirects.</div></div>`}
          ${UI.box({ title: 'Test an address', icon: 'search', collapsible: false, body: `<div class="row"><input class="input mono" id="r-test" placeholder="/blog"><button class="btn" id="r-run">Test</button></div><div id="r-res" style="margin-top:12px"></div>` })}
        </div>
      </div>`;

    el.querySelector('#r-q').oninput = U.debounce((e) => { rq = e.target.value; redirects(el, head); el.querySelector('#r-q').focus(); el.querySelector('#r-q').setSelectionRange(rq.length, rq.length); }, 200);
    const runTest = () => {
      const p = el.querySelector('#r-test').value.trim();
      const out = el.querySelector('#r-res');
      if (!p) { out.innerHTML = ''; return; }
      const c = chainOf(p);
      const live = S.state.content.find((x) => x.live && R.pathOf(x) === (c.final || p));
      out.innerHTML = c.loop ? `<div class="banner err">${UI.icon('alert')}<div>Endless loop: ${c.hops.map((h) => esc(h.from)).join(' → ')} → …</div></div>`
        : !c.hops.length ? `<div class="small">${live ? `${UI.icon('check', 'sm')} <b>${esc(p)}</b> is a live page: “${esc(live.title)}”.` : `No redirect for <b>${esc(p)}</b>.${R.knownPaths().has(p) ? '' : ' It is not a known page either, so visitors would see “Page not found”.'}`}</div>`
        : `<div class="stack" style="gap:6px">${c.hops.map((h, i) => `<div class="small mono">${i + 1}. ${esc(h.from)} → ${esc(h.to)} <span class="chip ${h.type === 301 ? 't-blue' : 't-orange'}" style="height:18px">${h.type}</span></div>`).join('')}</div>
          <div class="small" style="margin-top:8px">${c.hops.length > 1 ? `<span style="color:var(--orange)">${UI.icon('alert', 'xs')} ${c.hops.length} hops. Point ${esc(c.hops[0].from)} straight to ${esc(c.final)}.</span>` : `Ends at <b class="mono">${esc(c.final)}</b>${live ? ' (live page)' : ''}.`}</div>`;
    };
    el.querySelector('#r-run').onclick = runTest;
    el.querySelector('#r-test').onkeydown = (e) => { if (e.key === 'Enter') runTest(); };
    if (!can) return;
    let type = 301;
    el.querySelector('#r-type').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; type = +b.dataset.t; el.querySelectorAll('#r-type button').forEach((x) => x.classList.toggle('on', x === b)); };
    const msg = el.querySelector('#r-msg');
    const check = () => {
      const from = el.querySelector('#r-from').value.trim();
      const to = el.querySelector('#r-to').value.trim();
      if (!from || !to) { msg.textContent = ''; msg.className = 'hint'; return null; }
      const p = R.redirectProblem(from, to);
      msg.textContent = p ? p.msg : 'Looks good.';
      msg.className = 'hint ' + (p ? (p.level === 'error' ? 'err' : 'warn') : '');
      return p;
    };
    el.querySelector('#r-from').oninput = check;
    el.querySelector('#r-to').oninput = check;
    el.querySelector('#r-add').onclick = async () => {
      const from = el.querySelector('#r-from').value.trim();
      const to = el.querySelector('#r-to').value.trim();
      if (!from || !to) { msg.textContent = 'Enter both addresses.'; msg.className = 'hint err'; return; }
      const p = check();
      if (p && p.level === 'error') return;
      if (p && p.level === 'warn' && !(await UI.confirm('Add this redirect anyway?', esc(p.msg), { ok: 'Add Redirect' }))) return;
      const r = { id: S.next('redirect', 'RED-', 3), from, to, type, by: S.me().id, at: U.now(), note: el.querySelector('#r-note').value.trim() };
      S.state.redirects.unshift(r);
      S.log('Created redirect', { kind: 'redirect', id: r.id, title: from }, `${type} → ${to}`);
      S.save();
      UI.toast('Redirect added. Content Studio does not send redirects to the website yet, so ask the website team to add it there too.', 'ok', 6000);
      redirects(el, head);
    };
    el.querySelectorAll('[data-del]').forEach((b) => {
      b.onclick = async () => {
        const r = S.state.redirects.find((x) => x.id === b.dataset.del);
        if (!(await UI.confirm('Delete this redirect?', `Visitors to <code>${esc(r.from)}</code> will ${S.state.content.some((c) => c.live && R.pathOf(c) === r.from) ? 'see the live page at that address' : 'see “Page not found”'} instead of being sent to <code>${esc(r.to)}</code>.`, { ok: 'Delete', danger: true }))) return;
        S.state.redirects = S.state.redirects.filter((x) => x.id !== r.id);
        S.log('Deleted redirect', { kind: 'redirect', id: r.id, title: r.from }, `was ${r.type} → ${r.to}`);
        S.save();
        redirects(el, head);
      };
    });
    el.querySelectorAll('[data-edit]').forEach((b) => {
      b.onclick = async () => {
        const r = S.state.redirects.find((x) => x.id === b.dataset.edit);
        const to = await UI.prompt({ title: `Edit redirect from ${esc(r.from)}`, label: 'New destination', value: r.to, ok: 'Save', validate: (v) => { const p = R.redirectProblem(r.from, v, r.id); return p && p.level === 'error' ? p.msg : ''; } });
        if (to === null || to === r.to) return;
        const old = r.to;
        r.to = to;
        S.log('Edited redirect', { kind: 'redirect', id: r.id, title: r.from }, `${old} → ${to}`);
        S.save();
        redirects(el, head);
      };
    });
  }

  /* ------------------------------------------------------------------ */
  /* Variables                                                            */
  /* ------------------------------------------------------------------ */
  function variables(el, head) {
    const canEdit = R.can('variables.manage');
    const canApprove = R.can('variables.approve');
    const me = S.me();
    const show = (v, val) => {
      if (v.type !== 'date') return val;
      try { return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(val)); } catch (e) { return val; }
    };
    el.innerHTML = `${head}
      <div class="banner info">${UI.icon('braces')}<div>Type a variable such as <code>{{rate_from}}</code> in any title, text, SEO field or block. The website shows the current approved value. Changes need an approver${S.state.settings.allowSelfApproval ? '' : ', and you cannot approve your own change'}.</div></div>
      <div class="table-wrap">
        <div class="toolbar"><b>${U.plural(S.state.variables.length, 'variable')}</b>${S.state.variables.some((v) => v.pending) ? `<span class="chip t-orange">${S.state.variables.filter((v) => v.pending).length} waiting for approval</span>` : ''}<span class="grow"></span>${canEdit ? `<button class="btn btn-sm btn-primary" id="v-add">${UI.icon('plus', 'sm')}Add Variable</button>` : ''}</div>
        <div class="table-scroll"><table class="t"><thead><tr><th>Variable</th><th>Current value</th><th>Change waiting for approval</th><th class="hide-md">Used in</th><th class="hide-lg">Updated</th><th></th></tr></thead>
        <tbody>${S.state.variables.map((v) => {
          const used = R.variableUsage(v.key);
          const p = v.pending;
          const self = p && p.by === me.id && !S.state.settings.allowSelfApproval;
          return `<tr><td><code style="font-size:13px">{{${esc(v.key)}}}</code><div class="row-sub">${esc(v.name)}</div></td>
            <td><b>${esc(show(v, v.value))}</b></td>
            <td>${p ? `<span class="chip t-blue">${esc(show(v, p.value))}</span><div class="small muted" style="margin-top:4px">${esc(S.userName(p.by))} · ${U.rel(p.at)}${p.note ? ` · “${esc(U.truncate(p.note, 60))}”` : ''}</div>
              ${canApprove ? `<div class="row" style="margin-top:6px"><button class="btn btn-sm btn-success" data-ok="${v.key}" ${self ? 'disabled title="Company policy: you cannot approve your own change"' : ''}>Approve</button><button class="btn btn-sm btn-danger" data-no="${v.key}">Reject</button></div>` : ''}` : '<span class="muted small">—</span>'}</td>
            <td>${used.length ? `<button class="btn btn-plain btn-sm" data-use="${v.key}">${U.plural(used.length, 'item')}</button><div class="tiny muted">${used.filter((c) => c.live).length} live</div>` : '<span class="muted small">Not used</span>'}</td>
            <td class="small">${esc(S.userName(v.updatedBy))}<div class="muted">${U.fmtDate(v.updatedAt)}</div></td>
            <td style="text-align:right">${canEdit ? `<button class="btn btn-sm" data-chg="${v.key}" ${p ? 'disabled title="A change is already waiting for approval"' : ''}>Propose Change</button>` : ''}</td></tr>`;
        }).join('')}</tbody></table></div>
        <div class="table-foot"><span>Values are shown on the website exactly as entered</span><span>Changes are recorded in the activity log</span></div>
      </div>`;
    const redraw = () => variables(el, head);
    el.querySelectorAll('[data-ok]').forEach((b) => { b.onclick = () => { C.views.approveVariable(b.dataset.ok); redraw(); }; });
    el.querySelectorAll('[data-no]').forEach((b) => { b.onclick = async () => { await C.views.rejectVariable(b.dataset.no); redraw(); }; });
    el.querySelectorAll('[data-use]').forEach((b) => {
      b.onclick = () => {
        const used = R.variableUsage(b.dataset.use);
        UI.modal({ title: `Where {{${esc(b.dataset.use)}}} is used`, width: 560, body: `<div class="stack" style="gap:0">${used.map((c) => `<a class="list-item" href="${R.editHref(c)}" style="padding:10px 4px"><div class="grow"><div class="t1">${esc(c.title)}</div><div class="t2">${c.id} · ${esc(R.pathOf(c))}</div></div>${UI.status(c.status)}${c.live ? '<span class="chip t-green">Live</span>' : ''}</a>`).join('')}</div>`, actions: [{ label: 'Close', kind: 'primary' }], onOpen: (w, close) => w.querySelectorAll('a').forEach((a) => a.addEventListener('click', close)) });
      };
    });
    el.querySelectorAll('[data-chg]').forEach((b) => {
      b.onclick = () => {
        const v = S.variable(b.dataset.chg);
        const used = R.variableUsage(v.key);
        UI.modal({
          title: `Propose a new value for {{${esc(v.key)}}}`, width: 500,
          body: `<div class="field"><label>Current value</label><div class="chip lg">${esc(show(v, v.value))}</div></div>
            <div class="field"><label for="v-new">New value</label><input class="input" id="v-new" type="${v.type === 'number' ? 'number' : v.type === 'date' ? 'date' : 'text'}" step="any" value="${esc(v.value)}"></div>
            <div class="field"><label for="v-why">Reason or approval reference</label><textarea class="textarea" id="v-why" style="min-height:64px" placeholder="e.g. Rate revision approved by ALCO on 15 Dec"></textarea></div>
            <div class="banner warn" style="margin:0">${UI.icon('alert')}<div>After approval this changes <b>${U.plural(used.length, 'item')}</b> (${used.filter((c) => c.live).length} live) everywhere the variable is used.</div></div>`,
          actions: [{ label: 'Cancel' }, {
            label: 'Send for Approval', kind: 'primary', onClick: ({ el: m }) => {
              const val = m.querySelector('#v-new').value.trim();
              const why = m.querySelector('#v-why').value.trim();
              if (!val) { UI.toast('Enter a value', 'warn'); return false; }
              if (val === v.value) { UI.toast('The value has not changed', 'warn'); return false; }
              if (C.sanitize.hasUnsafe(val) || /[<>]/.test(val)) { UI.toast('Values cannot contain code or HTML', 'err'); return false; }
              if (!why) { UI.toast('Give a reason so the approver can check it', 'warn'); return false; }
              v.pending = { value: val, by: S.me().id, at: U.now(), note: why };
              S.log('Proposed variable change', { kind: 'variable', id: v.key, title: v.name }, `${v.value} → ${val} (awaiting approval): ${why}`);
              S.notify({ text: `Variable change waiting for approval: ${v.key} ${v.value} → ${val}`, link: '#/seo/variables', kind: 'warn', roles: ['approver'] });
              S.save();
              UI.toast('Sent for approval', 'ok');
              C.app.renderTop();
              redraw();
            },
          }],
        });
      };
    });
    const add = el.querySelector('#v-add');
    if (add) add.onclick = () => {
      UI.modal({
        title: 'Add variable', width: 500,
        body: `<div class="field"><label for="nv-k">Key</label><div class="input-group"><span class="addon">{{</span><input class="input mono" id="nv-k" placeholder="processing_fee" style="border-radius:0"><span class="addon" style="border-left:0;border-right:1px solid var(--line-2);border-radius:0 8px 8px 0">}}</span></div><div class="hint">Lowercase letters, numbers and underscores. Cannot be changed later.</div></div>
          <div class="field"><label for="nv-n">Description</label><input class="input" id="nv-n" placeholder="Processing fee (% of loan)"></div>
          <div class="grid-2"><div class="field"><label for="nv-t">Type</label><select class="select" id="nv-t"><option value="text">Text</option><option value="number">Number</option><option value="date">Date</option></select></div>
          <div class="field"><label for="nv-v">Value</label><input class="input" id="nv-v"></div></div>`,
        actions: [{ label: 'Cancel' }, {
          label: 'Add Variable', kind: 'primary', onClick: ({ el: m }) => {
            const key = m.querySelector('#nv-k').value.trim().toLowerCase();
            const name = m.querySelector('#nv-n').value.trim();
            const value = m.querySelector('#nv-v').value.trim();
            if (!/^[a-z][a-z0-9_]{1,39}$/.test(key)) { UI.toast('Key: start with a letter; use lowercase letters, numbers and _', 'err'); return false; }
            if (S.variable(key)) { UI.toast('That key already exists', 'err'); return false; }
            if (!name || !value) { UI.toast('Enter a description and a value', 'warn'); return false; }
            if (/[<>]/.test(value)) { UI.toast('Values cannot contain HTML', 'err'); return false; }
            S.state.variables.push({ key, name, type: m.querySelector('#nv-t').value, value, pending: null, scope: 'all', updatedBy: S.me().id, updatedAt: U.now() });
            S.log('Added variable', { kind: 'variable', id: key, title: name }, value);
            S.save();
            UI.toast(`{{${key}}} added. It is not used anywhere yet.`, 'ok');
            redraw();
          },
        }],
      });
    };
  }

  /* ------------------------------------------------------------------ */
  /* Sitemap                                                              */
  /* ------------------------------------------------------------------ */
  function sitemap(el, head) {
    const sm = R.sitemap();
    const lastLive = S.state.content.filter((c) => c.live).map((c) => c.live.at).sort().pop();
    el.innerHTML = `${head}
      <div class="sum-grid"><div class="sum ok"><div class="v">${sm.included.length}</div><div class="l">Addresses in the sitemap</div></div><div class="sum"><div class="v">${sm.excluded.length}</div><div class="l">Left out</div></div><div class="sum"><div class="v">${sm.excluded.filter((x) => x.why === 'Set to noindex').length}</div><div class="l">Set to noindex</div></div><div class="sum"><div class="v" style="font-size:17px;padding-top:7px">${U.rel(lastLive)}</div><div class="l">Last updated</div></div></div>
      <div class="dash-grid">
        <div class="table-wrap"><div class="toolbar"><b class="mono small">${esc(S.state.settings.prodBase)}/sitemap.xml</b><span class="grow"></span><button class="btn btn-sm" id="s-copy">${UI.icon('copy', 'sm')}Copy</button><button class="btn btn-sm" id="s-dl">${UI.icon('download', 'sm')}Download</button></div>
          <pre class="code" style="margin:0;border:0;border-radius:0;max-height:560px;overflow:auto">${esc(sm.xml)}</pre></div>
        <div>${UI.box({ title: `Left out <span class="role-chip">${sm.excluded.length}</span>`, icon: 'eye', flush: true, body: sm.excluded.map((x) => `<a class="list-item" href="${R.editHref(x.c)}"><div class="grow" style="min-width:0"><div class="t1" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.c.title)}</div><div class="t2 mono">${esc(R.pathOf(x.c))}</div></div><span class="chip ${x.why === 'Set to noindex' ? 't-orange' : ''}">${esc(x.why)}</span></a>`).join('') || '<div class="box-body small muted">Everything live is included.</div>' })}
          <div class="banner info">${UI.icon('info')}<div>Addresses always use the live domain (<b>${esc(S.state.settings.prodBase)}</b>), even in UAT, so test addresses can never reach search engines.</div></div></div>
      </div>`;
    el.querySelector('#s-copy').onclick = () => { if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(sm.xml).catch(() => {}); UI.toast('Sitemap copied', 'ok'); };
    el.querySelector('#s-dl').onclick = () => U.download('sitemap.xml', sm.xml, 'application/xml');
  }

  /* ------------------------------------------------------------------ */
  /* Structured data                                                      */
  /* ------------------------------------------------------------------ */
  C.views.jsonLd = (it) => {
    const base = S.state.settings.prodBase;
    const url = base + R.pathOf(it);
    const v = (s) => R.renderVars(s || '');
    const desc = v(it.seo.description || it.summary);
    const org = { '@type': 'Organization', name: 'Shriram Credit Company Limited', url: base };
    switch (it.seo.schema) {
      case 'BlogPosting': {
        const a = S.author(it.authorId);
        const m = S.media(it.imageId);
        const first = (it.publishLog || []).filter((p) => p.result === 'success').slice(-1)[0];
        return { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: v(it.title), description: desc, image: m ? `${base}/media/${m.name}` : undefined, author: a && a.live ? { '@type': 'Person', name: a.fullName, jobTitle: a.title || undefined } : org, publisher: org, datePublished: first ? first.at.slice(0, 10) : undefined, dateModified: it.live ? it.live.at.slice(0, 10) : undefined, mainEntityOfPage: url };
      }
      case 'FinancialProduct': return { '@context': 'https://schema.org', '@type': 'FinancialProduct', name: v(it.title), description: desc, url, provider: org, interestRate: { '@type': 'QuantitativeValue', minValue: Number(v('{{rate_from}}')) || v('{{rate_from}}'), unitText: 'percent per annum' }, feesAndCommissionsSpecification: `${base}/terms-and-conditions` };
      case 'FAQPage': return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: (it.blocks || []).filter((b) => b.type === 'faq').flatMap((b) => b.data.items || []).filter((x) => x.q).map((x) => ({ '@type': 'Question', name: v(x.q), acceptedAnswer: { '@type': 'Answer', text: v(x.a) } })) };
      case 'FinancialService': return { '@context': 'https://schema.org', '@type': 'FinancialService', name: 'Shriram Credit Company Limited', url: base, telephone: v('{{toll_free}}'), address: { '@type': 'PostalAddress', streetAddress: 'Shriram House, No.4, Burkit Road, T.Nagar', addressLocality: 'Chennai', postalCode: '600017', addressCountry: 'IN' } };
      default: return { '@context': 'https://schema.org', '@type': 'WebPage', name: v(it.seo.title || it.title), description: desc, url, breadcrumb: { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: base + '/' }, ...(R.pathOf(it) !== '/' ? [{ '@type': 'ListItem', position: 2, name: v(it.title), item: url }] : [])] } };
    }
  };

  let schemaSel = null;
  function schema(el, head) {
    const items = S.state.content.filter((c) => c.status !== 'rejected');
    if (!schemaSel || !S.get(schemaSel)) schemaSel = (items.find((c) => c.live && c.type === 'article') || items[0] || {}).id;
    const it = S.get(schemaSel);
    el.innerHTML = `${head}
      <div class="tpl-grid" style="margin-bottom:20px">${Object.entries(R.SCHEMAS).map(([k, s]) => { const n = S.state.content.filter((c) => c.seo.schema === k).length; return `<div class="box" style="margin:0"><div class="box-body"><div class="row" style="margin-bottom:8px"><b class="grow">${esc(s.name)}</b><span class="chip">${U.plural(n, 'item')}</span></div><div class="small muted mono" style="margin-bottom:8px">@type: ${esc(k)}</div><div class="stack small" style="gap:4px">${s.fields.map((f) => `<div>${esc(f)}</div>`).join('')}</div></div></div>`; }).join('')}</div>
      <div class="table-wrap"><div class="toolbar"><b>Generated JSON-LD</b><select class="select" id="sd-it" style="max-width:420px">${items.map((c) => `<option value="${c.id}" ${c.id === schemaSel ? 'selected' : ''}>${esc(U.truncate(c.title, 60))} · ${esc(R.SCHEMAS[c.seo.schema] ? R.SCHEMAS[c.seo.schema].name : c.seo.schema)}</option>`).join('')}</select><span class="grow"></span>${it ? `<a class="btn btn-sm" href="${R.editHref(it)}">Open</a>` : ''}</div>
        <pre class="code" style="margin:0;border:0;border-radius:0;max-height:480px;overflow:auto">${it ? esc(`<script type="application/ld+json">\n${JSON.stringify(C.views.jsonLd(it), null, 2)}\n</script>`) : ''}</pre>
        <div class="table-foot"><span>Built from the item's fields when it is published</span><span>Change the template in the editor › Structured data</span></div></div>`;
    el.querySelector('#sd-it').onchange = (e) => { schemaSel = e.target.value; schema(el, head); };
  }
})(window.CMS);
