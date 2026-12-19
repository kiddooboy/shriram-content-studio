/* Admin: protected activity log (CMS-041), users & roles (CMS-002/003), settings incl. backup & recovery (CMS-046). */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, R = C.rules, UI = C.ui;
  const esc = U.esc;
  C.views = C.views || {};

  /* ------------------------------------------------------------------ */
  /* Activity log                                                         */
  /* ------------------------------------------------------------------ */
  const af = { user: '', kind: '', env: '', from: '', to: '', q: '', page: 1 };
  const KIND_LABEL = { article: 'Articles', page: 'Pages', author: 'Authors', media: 'Media', redirect: 'Redirects', variable: 'Variables', bulk: 'Bulk upload', user: 'Users & sign-in', system: 'System', settings: 'Settings' };
  const hrefFor = (e) => {
    if (!e.targetId && e.kind !== 'bulk') return '';
    return { article: `#/edit/article/${e.targetId}`, page: `#/edit/page/${e.targetId}`, author: `#/authors/${e.targetId}`, media: `#/media?sel=${e.targetId}`, redirect: '#/seo/redirects', variable: '#/seo/variables', bulk: e.targetId && /^BUL-/.test(e.targetId) ? `#/bulk?batch=${e.targetId}` : '#/bulk?tab=history', user: '#/users' }[e.kind] || '';
  };

  C.views.activity = (el) => {
    const all = S.state.activity;
    const filtered = () => {
      const q = af.q.trim().toLowerCase();
      return all.filter((e) => (!af.user || e.by === af.user) && (!af.kind || e.kind === af.kind) && (!af.env || e.env === af.env)
        && (!af.from || e.at.slice(0, 10) >= af.from) && (!af.to || e.at.slice(0, 10) <= af.to)
        && (!q || [e.action, e.targetTitle, e.targetId, e.details, S.userName(e.by)].some((x) => String(x || '').toLowerCase().includes(q))));
    };
    const draw = () => {
      const list = filtered();
      const per = 25;
      const pages = Math.max(1, Math.ceil(list.length / per));
      af.page = Math.min(af.page, pages);
      const slice = list.slice((af.page - 1) * per, af.page * per);
      const users = [...new Set(all.map((e) => e.by))];
      const kinds = [...new Set(all.map((e) => e.kind).filter(Boolean))];
      el.innerHTML = `<div class="page-head"><div><h1>Activity Log <span class="req-tag">CMS-041</span></h1>
          <div class="sub">Who did what, when and where. Entries are written automatically and cannot be edited or deleted by anyone, including administrators.</div></div>
          <div class="head-actions">${R.can('activity.export') ? `<button class="btn" id="a-exp">${UI.icon('download', 'sm')}Export CSV</button>` : ''}</div></div>
        <div class="banner info">${UI.icon('lock')}<div><b>Protected record.</b> ${all.length.toLocaleString('en-IN')} entries · append-only · kept for ${S.state.settings.retentionYears} years (retention to be confirmed with Compliance).</div></div>
        <div class="table-wrap">
          <div class="toolbar">
            <select class="select" id="f-user" aria-label="User"><option value="">All users</option>${users.map((u) => `<option value="${esc(u)}" ${af.user === u ? 'selected' : ''}>${esc(S.userName(u))}</option>`).join('')}</select>
            <select class="select" id="f-kind" aria-label="Area"><option value="">All areas</option>${kinds.map((k) => `<option value="${k}" ${af.kind === k ? 'selected' : ''}>${esc(KIND_LABEL[k] || k)}</option>`).join('')}</select>
            <select class="select" id="f-env" aria-label="Environment"><option value="">UAT & Production</option><option value="uat" ${af.env === 'uat' ? 'selected' : ''}>UAT only</option><option value="prod" ${af.env === 'prod' ? 'selected' : ''}>Production only</option></select>
            <input class="input" type="date" id="f-from" value="${af.from}" aria-label="From date" title="From"><span class="small muted">to</span><input class="input" type="date" id="f-to" value="${af.to}" aria-label="To date" title="To">
            <div class="search">${UI.icon('search', 'sm')}<input class="input" id="f-q" placeholder="Search activity" value="${esc(af.q)}"></div>
          </div>
          <div class="table-scroll"><table class="t"><thead><tr><th>When (${U.tzLabel()})</th><th>User</th><th>Action</th><th>Item</th><th>Details</th><th>Env</th></tr></thead>
          <tbody>${slice.map((e) => { const h = hrefFor(e); return `<tr><td class="small nowrap">${U.fmtDateTime(e.at)}<div class="muted">${U.rel(e.at)}</div></td>
            <td class="nowrap"><div class="row">${UI.avatar(S.user(e.by), 'sm')}<span class="small">${esc(S.userName(e.by))}</span></div></td>
            <td class="small" style="font-weight:500">${esc(e.action)}</td>
            <td class="small" style="max-width:260px">${e.targetTitle || e.targetId ? `${h ? `<a href="${h}">` : ''}${esc(U.truncate(e.targetTitle || e.targetId, 60))}${h ? '</a>' : ''}<div class="muted mono tiny">${esc(e.targetId || '')}</div>` : '<span class="muted">—</span>'}</td>
            <td class="small muted" style="max-width:340px">${esc(U.truncate(e.details, 200))}</td>
            <td><span class="chip ${e.env === 'prod' ? 't-red' : 't-gray'}" style="height:20px;font-size:11px">${e.env === 'prod' ? 'PROD' : 'UAT'}</span></td></tr>`; }).join('') || `<tr><td colspan="6">${UI.empty('clock', 'No matching activity')}</td></tr>`}</tbody></table></div>
          <div class="table-foot"><span>${U.plural(list.length, 'entry', 'entries')}</span><div class="pager"><button class="btn btn-sm" id="p-prev" ${af.page <= 1 ? 'disabled' : ''}>${UI.icon('chevL', 'sm')}</button><span>Page ${af.page} of ${pages}</span><button class="btn btn-sm" id="p-next" ${af.page >= pages ? 'disabled' : ''}>${UI.icon('chevR', 'sm')}</button></div></div>
        </div>`;
      const on = (id, k) => { el.querySelector(id).onchange = (ev) => { af[k] = ev.target.value; af.page = 1; draw(); }; };
      on('#f-user', 'user'); on('#f-kind', 'kind'); on('#f-env', 'env'); on('#f-from', 'from'); on('#f-to', 'to');
      el.querySelector('#f-q').oninput = U.debounce((ev) => { af.q = ev.target.value; af.page = 1; draw(); const q = el.querySelector('#f-q'); q.focus(); q.setSelectionRange(af.q.length, af.q.length); }, 250);
      el.querySelector('#p-prev').onclick = () => { af.page--; draw(); };
      el.querySelector('#p-next').onclick = () => { af.page++; draw(); };
      const ex = el.querySelector('#a-exp');
      if (ex) ex.onclick = () => {
        U.download(`sccl-cms-activity-${new Date().toISOString().slice(0, 10)}.csv`, U.csvStringify([['time_utc', 'time_local', 'user', 'action', 'area', 'item_id', 'item', 'details', 'environment'], ...list.map((e) => [e.at, U.fmtDateTime(e.at), S.userName(e.by), e.action, e.kind, e.targetId, e.targetTitle, e.details, e.env])]));
        S.log('Exported activity log', { kind: 'system', id: '', title: 'Activity log' }, `${list.length} entries`);
        S.save();
      };
    };
    draw();
  };

  /* ------------------------------------------------------------------ */
  /* Users & roles                                                        */
  /* ------------------------------------------------------------------ */
  C.views.users = (el) => {
    const can = R.can('users.manage');
    const me = S.me();
    const lastSeen = (id) => (S.state.activity.find((e) => e.by === id) || {}).at;
    const roles = Object.keys(R.ROLES);
    const pendingRole = (u) => u.active && u.requestedRole && !u.roles.includes(u.requestedRole);
    const requests = S.state.users.filter(pendingRole);
    el.innerHTML = `<div class="page-head"><div><h1>Users & Roles <span class="req-tag">CMS-002/003</span></h1>
        <div class="sub">People sign in with company SSO or a one-time code on their mobile. Roles decide what each person can do, and UAT and Production access are given separately.</div></div>
        <div class="head-actions">${can ? `<button class="btn btn-primary" id="u-add">${UI.icon('plus', 'sm')}Add User</button>` : ''}</div></div>
      ${!can ? `<div class="banner info">${UI.icon('lock')}<div>${S.state.env === 'prod' ? 'In Production only administrators can change users.' : 'Only administrators can change roles and access.'}</div></div>` : ''}
      ${requests.length ? UI.box({ title: `Access requests <span class="role-chip">${requests.length}</span>`, icon: 'person', flush: true, collapsible: false, cls: 'req-box', body: `<div class="list">${requests.map((u) => `<div class="list-item">${UI.avatar(u)}<div class="grow"><div class="t1">${esc(u.name)} <span class="muted" style="font-weight:400">· ${esc(C.auth.teamLabel(u.team))}</span></div><div class="t2">${esc(u.email)} · mobile verified · created ${U.rel(u.createdAt)}</div></div>${can ? `<button class="btn btn-sm" data-edit="${u.id}">Review</button><button class="btn btn-sm btn-primary" data-grant="${u.id}">Give ${esc(R.roleLabel(u.requestedRole))} access</button>` : `<span class="chip dot t-orange">Requested: ${esc(R.roleLabel(u.requestedRole))}</span>`}</div>`).join('')}</div>` }) : ''}
      <div class="table-wrap"><div class="table-scroll"><table class="t">
        <thead><tr><th>User</th><th>Team</th><th>Roles</th><th>Access</th><th>Status</th><th>Last activity</th>${can ? '<th></th>' : ''}</tr></thead>
        <tbody>${S.state.users.map((u) => `<tr style="${u.active ? '' : 'opacity:.55'}"><td><div class="row" style="gap:10px">${UI.avatar(u)}<div><div class="row-title">${esc(u.name)}${u.id === me.id ? ' <span class="chip" style="height:18px;font-size:11px">You</span>' : ''}</div><div class="row-sub">${esc(u.email)}${u.mobile ? ` · ${esc(C.auth.fmtMobile(u.mobile))}` : ''}</div></div></div></td>
          <td class="small">${esc(C.auth.teamLabel(u.team)) || '<span class="muted">—</span>'}</td>
          <td>${UI.roleChips(u.roles)}${pendingRole(u) ? ` <span class="chip dot t-orange">Requested: ${esc(R.roleLabel(u.requestedRole))}</span>` : ''}</td>
          <td><span class="chip ${u.access.uat ? 't-green' : 't-gray'}">${u.access.uat ? UI.icon('check', 'xs') : UI.icon('x', 'xs')}UAT</span> <span class="chip ${u.access.prod ? 't-red' : 't-gray'}">${u.access.prod ? UI.icon('check', 'xs') : UI.icon('x', 'xs')}Production</span></td>
          <td>${u.active ? '<span class="chip dot t-green">Active</span>' : '<span class="chip dot">Disabled</span>'}</td>
          <td class="small muted">${lastSeen(u.id) ? U.rel(lastSeen(u.id)) : '—'}</td>
          ${can ? `<td style="text-align:right"><button class="btn btn-sm" data-edit="${u.id}">Edit</button></td>` : ''}</tr>`).join('')}</tbody>
      </table></div></div>
      <h2 style="font-size:20px;letter-spacing:-.02em;margin:28px 0 12px">What each role can do</h2>
      <div class="table-wrap"><div class="table-scroll"><table class="t matrix">
        <thead><tr><th>Permission</th>${roles.map((r) => `<th style="${me.roles.includes(r) ? 'color:var(--accent)' : ''}">${esc(R.ROLES[r].label)}</th>`).join('')}</tr></thead>
        <tbody>${Object.entries(R.PERM_LABELS).map(([p, label]) => `<tr><td class="small">${esc(label)}${['settings.manage', 'bulk.publish', 'users.manage'].includes(p) ? ' <span class="chip t-red" style="height:18px;font-size:10.5px">Prod: admin only</span>' : ''}</td>${roles.map((r) => { const yes = r === 'admin' || (r !== 'viewer' && (R.PERMS[p] || []).includes(r)) || (r === 'viewer' && p === 'activity.export'); return `<td class="${yes ? 'yes' : 'no'}">${yes ? UI.icon('check', 'sm') : '<span class="muted">—</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody>
      </table></div><div class="table-foot"><span>One person can have several roles. View-only users can also export the activity log for audit.</span><span>Highlighted: your roles</span></div></div>`;
    if (!can) return;
    const editUser = (u) => {
      const isNew = !u;
      u = u || { id: null, name: '', email: '', roles: ['writer'], access: { uat: true, prod: false }, active: true };
      UI.modal({
        title: isNew ? 'Add user' : `Edit ${esc(u.name)}`, width: 560,
        body: `${isNew ? `<div class="grid-2"><div class="field"><label for="nu-n">Full name</label><input class="input" id="nu-n"></div><div class="field"><label for="nu-e">Company email</label><input class="input" id="nu-e" type="email" placeholder="name@company"></div></div><div class="grid-2"><div class="field"><label for="nu-m">Mobile number</label><div class="input-group"><span class="addon">+91</span><input class="input" id="nu-m" type="tel" inputmode="numeric" maxlength="16" placeholder="98765 43210"></div></div><div class="field"><label for="nu-t">Team</label><select class="select" id="nu-t"><option value="">Choose team</option>${C.auth.TEAMS.map((t) => `<option value="${t.id}">${esc(t.label)}</option>`).join('')}</select></div></div><div class="hint" style="margin:-6px 0 12px">The person signs in with company SSO using this email, or with a one-time code sent to this mobile number.</div>` : ''}
          <div class="field"><label>Roles</label><div class="stack" style="gap:6px">${roles.map((r) => `<label class="check" style="align-items:flex-start"><input type="checkbox" data-role="${r}" ${u.roles.includes(r) ? 'checked' : ''} ${u.id === me.id && r === 'admin' ? 'disabled' : ''}><div><b>${esc(R.ROLES[r].label)}</b><div class="small muted">${esc(R.ROLES[r].desc)}</div></div></label>`).join('')}</div></div>
          <div class="switch-row"><div><div class="t">UAT (test) access</div></div>${UI.toggle('id="nu-uat"', u.access.uat)}</div>
          <div class="switch-row"><div><div class="t">Production (live) access</div><div class="d">Give only to people who need to publish to the live website.</div></div>${UI.toggle('id="nu-prod"', u.access.prod)}</div>
          <div class="switch-row"><div><div class="t">Active</div><div class="d">Disabled users cannot sign in. Their history is kept.</div></div>${UI.toggle('id="nu-act"', u.active, u.id === me.id)}</div>`,
        actions: [{ label: 'Cancel' }, {
          label: isNew ? 'Add User' : 'Save', kind: 'primary', onClick: ({ el: m }) => {
            const newRoles = Array.from(m.querySelectorAll('[data-role]')).filter((c) => c.checked).map((c) => c.dataset.role);
            if (u.id === me.id && !newRoles.includes('admin')) newRoles.push('admin');
            if (!newRoles.length) { UI.toast('Choose at least one role', 'warn'); return false; }
            if (isNew) {
              const name = m.querySelector('#nu-n').value.trim();
              const email = m.querySelector('#nu-e').value.trim().toLowerCase();
              if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { UI.toast('Enter a name and a valid email', 'warn'); return false; }
              if (S.state.users.some((x) => x.email.toLowerCase() === email)) { UI.toast('A user with this email already exists', 'err'); return false; }
              const mobile = C.auth.normMobile(m.querySelector('#nu-m').value);
              const team = m.querySelector('#nu-t').value;
              if (!C.auth.validMobile(mobile)) { UI.toast('Enter a valid 10-digit mobile number', 'warn'); return false; }
              if (S.state.users.some((x) => x.mobile === mobile)) { UI.toast('This mobile number is already registered', 'err'); return false; }
              if (!team) { UI.toast('Choose a team', 'warn'); return false; }
              u.mobile = mobile; u.team = team; u.createdAt = U.now(); u.source = 'admin';
              u.id = 'USR-' + U.pad(S.state.users.length + 1, 2);
              while (S.state.users.some((x) => x.id === u.id)) u.id = 'USR-' + U.rand(3);
              u.name = name; u.email = email;
              S.state.users.push(u);
            }
            const before = { roles: [...u.roles], access: { ...u.access }, active: u.active };
            u.roles = newRoles;
            u.access = { uat: m.querySelector('#nu-uat').checked, prod: m.querySelector('#nu-prod').checked };
            u.active = m.querySelector('#nu-act').checked;
            const diff = [];
            if (u.requestedRole && before.roles.join() !== u.roles.join()) u.requestedRole = null;
            if (before.roles.join() !== u.roles.join()) diff.push(`roles ${before.roles.join(', ')} → ${u.roles.join(', ')}`);
            if (before.access.uat !== u.access.uat) diff.push(`UAT ${u.access.uat ? 'granted' : 'removed'}`);
            if (before.access.prod !== u.access.prod) diff.push(`Production ${u.access.prod ? 'granted' : 'removed'}`);
            if (before.active !== u.active) diff.push(u.active ? 'enabled' : 'disabled');
            S.log(isNew ? 'Added user' : 'Changed roles', { kind: 'user', id: u.id, title: u.name }, isNew ? `${u.roles.join(', ')}; UAT ${u.access.uat ? 'yes' : 'no'}, Production ${u.access.prod ? 'yes' : 'no'}` : diff.join('; ') || 'No change');
            S.save();
            UI.toast(isNew ? `${u.name} added` : 'User updated', 'ok');
            C.views.users(el);
          },
        }],
      });
    };
    el.querySelector('#u-add').onclick = () => editUser(null);
    el.querySelectorAll('[data-grant]').forEach((b) => {
      b.onclick = () => {
        const u = S.state.users.find((x) => x.id === b.dataset.grant);
        if (!u || !u.requestedRole) return;
        const role = u.requestedRole;
        u.roles = [...u.roles.filter((r) => r !== 'viewer'), role];
        u.requestedRole = null;
        S.log('Approved access request', { kind: 'user', id: u.id, title: u.name }, `${R.roleLabel(role)} (UAT)`);
        S.notify({ text: `You now have ${R.roleLabel(role)} access in the CMS`, link: '#/dashboard', kind: 'ok', users: [u.id] });
        S.save();
        UI.toast(`${u.name} now has ${R.roleLabel(role)} access`, 'ok');
        C.app.renderTop();
        C.views.users(el);
      };
    });
    el.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => editUser(S.state.users.find((x) => x.id === b.dataset.edit)); });
  };

  /* ------------------------------------------------------------------ */
  /* Settings                                                             */
  /* ------------------------------------------------------------------ */
  const MATERIAL = [['title', 'Title'], ['slug', 'Web address'], ['summary', 'Summary'], ['body', 'Body text'], ['blocks', 'Page blocks'], ['authorId', 'Author'], ['imageId', 'Main image'], ['category', 'Category / section'], ['seo.title', 'SEO title'], ['seo.description', 'Meta description'], ['seo.canonical', 'Canonical URL'], ['seo.index', 'Index setting']];
  const TYPES = [['image/jpeg', 'JPEG'], ['image/png', 'PNG'], ['image/webp', 'WebP'], ['image/gif', 'GIF'], ['application/pdf', 'PDF']];
  const DISC_FOR = [['article', 'Articles'], ['product', 'Product pages'], ['calculator', 'Calculator pages'], ['landing', 'Landing pages'], ['company', 'Company pages'], ['legal', 'Policy pages']];

  /* Settings → Website hand-off: what the website build gets from Content Studio */
  async function siteConn(el) {
    const host = el.querySelector('#site-conn');
    if (!host || !C.website) return;
    const W = C.website;
    const { data, errors, notes } = W.buildExport();
    const arts = data.blog.articles;
    const srv = await W.status();
    if (!host.isConnected) return;
    const canSend = R.can('content.publish');
    const served = W.served() && !(srv && srv.noApi);
    const disp = srv && srv.dispatch;
    host.innerHTML = `
      <dl class="site-stat">
        <dt>Live articles</dt><dd>${arts.length} · featured on the homepage: ${arts.filter((a) => a.featured).map((a) => esc(U.truncate(a.title, 38))).join(', ') || 'none'}</dd>
        <dt>Website check</dt><dd>${errors.length ? `<b style="color:var(--red)">${U.plural(errors.length, 'problem')}</b>: the website build would stop` : 'Passes: the website can show everything that is live'}</dd>
        <dt>Last hand-off</dt><dd>${!served ? (W.served() ? 'Not available on this host: it serves the CMS pages only, without the hand-off server. Run <code>node server.js</code> for the hand-off, or download the export below.' : 'Not available while the CMS is opened as a file. Start it with <code>node server.js</code>, or download the export below.') : srv && srv.exportId ? `Export <code>${esc(srv.exportId)}</code> · ${esc(U.fmtDateTime(srv.savedAt))}` : 'Nothing sent yet: publish an article, or send it now'}</dd>
        <dt>Website rebuild</dt><dd>${!served ? '—' : disp && disp.configured ? `Requested on every publish (${esc(disp.repo)})${disp.lastAt ? ` · last ${esc(U.fmtDateTime(disp.lastAt))}: ${esc(disp.lastResult || '')}` : ''}` : 'Not connected yet: the website picks up the export at its next build'}</dd>
      </dl>
      ${errors.length ? `<div class="banner warn" style="margin-top:12px">${UI.icon('alert')}<div>${errors.map(esc).join('<br>')}</div></div>` : ''}
      ${notes.map((n) => `<div class="banner info" style="margin-top:12px">${UI.icon('info')}<div>${esc(n)}</div></div>`).join('')}
      <div class="hint" style="margin-top:12px">The website’s build fetches the export with a read-only token (on the CMS server, in <code>.data/read-token</code>):</div>
      <code class="site-cmd">CMS_URL=${esc(served ? location.origin : 'http://localhost:5173')} CMS_READ_TOKEN=… npm run cms:pull</code>
      <div class="row" style="margin-top:12px;gap:8px;flex-wrap:wrap">
        <button class="btn btn-sm" id="site-dl">${UI.icon('download', 'sm')}Download Export</button>
        ${served && canSend ? `<button class="btn btn-sm" id="site-send">${UI.icon('upload', 'sm')}Send to Website Again</button>` : ''}
      </div>`;
    host.querySelector('#site-dl').onclick = () => {
      const r = W.download();
      UI.toast(r.errors.length ? 'Downloaded. The website will refuse it until the problems are fixed.' : 'Export downloaded', r.errors.length ? 'warn' : 'ok');
    };
    const send = host.querySelector('#site-send');
    if (send) send.onclick = async () => {
      send.disabled = true;
      const r = await W.push('sent again from Settings');
      if (r.ok && r.skipped) UI.toast('This host has no hand-off server. Download the export instead.', 'info');
      else if (r.ok) { S.log('Sent the website export again', { kind: 'settings', id: '', title: 'Website hand-off' }, r.exportId); S.save(); UI.toast('Sent to the website build', 'ok'); }
      else UI.toast(`Not sent: ${r.error}`, 'err');
      siteConn(el);
    };
  }

  C.views.settings = (el) => {
    const can = R.can('settings.manage');
    const d = U.clone(S.state.settings);
    const dis = can ? '' : 'disabled';
    const num = (path, label, min, max, hint = '') => `<div class="field"><label>${label}</label><input class="input" type="number" data-n="${path}" value="${esc(U.get(d, path))}" min="${min}" max="${max}" ${dis}>${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
    el.innerHTML = `<div class="s-root">
      <div class="page-head"><div><h1>Settings</h1><div class="sub">Rules that apply to everyone. Every change is recorded in the activity log.</div></div>
        <div class="head-actions">${can ? `<button class="btn btn-primary" id="s-save">${UI.icon('check', 'sm')}Save Changes</button>` : ''}</div></div>
      ${!can ? `<div class="banner info">${UI.icon('lock')}<div>${S.state.env === 'prod' ? 'In Production only administrators can change settings.' : 'Only administrators can change settings.'} You can see the current values.</div></div>` : ''}
      <div class="grid-2" style="gap:16px;align-items:start">
        <div>
          ${UI.box({ title: 'Website & environment', icon: 'globe', body: `
            <div class="field"><label>Live website</label><input class="input mono" value="${esc(d.prodBase)}" disabled></div>
            <div class="field"><label>Test website (UAT)</label><input class="input mono" value="${esc(d.uatBase)}" disabled><div class="hint">Set by IT. Test addresses are blocked from canonicals, links and sitemaps.</div></div>
            <div class="field"><label for="s-tz">Time zone for scheduling and the log</label><select class="select" id="s-tz" data-v="timezone" ${dis}>${['Asia/Kolkata', 'UTC', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London'].map((z) => `<option ${d.timezone === z ? 'selected' : ''}>${z}</option>`).join('')}</select></div>
            ${num('previewHours', 'Preview links expire after (hours)', 1, 168, '<span class="req-tag">CMS-048</span> Preview links only work for signed-in staff.')}` })}
          ${UI.box({ title: 'Website hand-off', icon: 'upload', id: 'site-conn-box', body: '<div id="site-conn"><div class="small muted">Checking…</div></div>' })}
          ${UI.box({ title: 'Sign-in & accounts', icon: 'lock', body: `
            <div class="switch-row"><div><div class="t">Let staff create their own accounts</div><div class="d">New accounts verify their mobile number with a one-time code and start with view-only access in UAT until an administrator confirms their role.</div></div>${UI.toggle('data-v="allowSignup"', d.allowSignup !== false, !can)}</div>` })}
          ${UI.box({ title: 'Workflow & approvals', icon: 'seal', body: `
            <div class="switch-row"><div><div class="t">Allow people to approve their own work</div><div class="d">Off by default (company policy). When on, a writer who is also an approver can approve their own content.</div></div>${UI.toggle('data-v="allowSelfApproval"', d.allowSelfApproval, !can)}</div>
            <div class="field" style="margin-top:12px"><label>Major changes that withdraw an approval</label><div class="hint" style="margin-bottom:8px"><span class="req-tag">CMS-016</span> If any of these change after approval, the item must be approved again. Other edits keep the approval.</div>
              <div class="grid-2">${MATERIAL.map(([k, l]) => `<label class="check"><input type="checkbox" data-arr="materialFields" value="${k}" ${d.materialFields.includes(k) ? 'checked' : ''} ${dis}><span>${l}</span></label>`).join('')}</div></div>` })}
          ${UI.box({ title: 'SEO guidance', icon: 'search', body: `<div class="hint" style="margin-bottom:10px"><span class="req-tag">CMS-029</span> Lengths outside these ranges show a warning. They never block publishing.</div>
            <div class="grid-2">${num('seoTitleMin', 'SEO title: minimum', 10, 100)}${num('seoTitleMax', 'SEO title: maximum', 20, 120)}${num('metaMin', 'Meta description: minimum', 20, 200)}${num('metaMax', 'Meta description: maximum', 50, 320)}</div>` })}
          ${UI.box({ title: 'Uploads & bulk publishing', icon: 'upload', body: `
            <div class="field"><label>Allowed file types</label><div class="row wrap" style="gap:14px">${TYPES.map(([t, l]) => `<label class="check"><input type="checkbox" data-arr="uploadTypes" value="${t}" ${d.uploadTypes.includes(t) ? 'checked' : ''} ${dis}><span>${l}</span></label>`).join('')}</div><div class="hint">SVG and Office files are not allowed because they can carry hidden code.</div></div>
            <div class="grid-3">${num('maxImageMB', 'Max image size (MB)', 1, 50)}${num('maxDocMB', 'Max document size (MB)', 1, 100)}${num('bulkBatchSize', 'Bulk publish group size', 1, 50)}</div>` })}
        </div>
        <div>
          ${UI.box({ title: 'Mandatory disclaimers', icon: 'shield', body: `<div class="hint" style="margin-bottom:10px"><span class="req-tag">CMS-044</span> Text approved by Compliance. Pages of the ticked types cannot be submitted without it, and writers cannot edit or remove it.</div>
            ${d.disclaimers.map((x, i) => `<div style="padding:12px;border:1px solid var(--line);border-radius:12px;margin-bottom:10px">
              <div class="field"><label>Name</label><input class="input" data-disc="${i}" data-k="name" value="${esc(x.name)}" ${dis}></div>
              <div class="field"><label>Text</label><textarea class="textarea" data-disc="${i}" data-k="text" style="min-height:80px" ${dis}>${esc(x.text)}</textarea></div>
              <div class="small" style="font-weight:600;margin-bottom:6px">Mandatory on</div><div class="row wrap" style="gap:12px">${DISC_FOR.map(([k, l]) => `<label class="check"><input type="checkbox" data-discfor="${i}" value="${k}" ${(x.mandatoryFor || []).includes(k) ? 'checked' : ''} ${dis}><span class="small">${l}</span></label>`).join('')}</div></div>`).join('')}` })}
          ${UI.box({ title: 'Backup & recovery', icon: 'history', body: `<div class="hint" style="margin-bottom:10px"><span class="req-tag">CMS-046</span> Targets to be agreed with IT. In this prototype a backup is a JSON file of all content, settings and the log; uploaded media files stay in this browser.</div>
            <div class="grid-2"><div class="field"><label>Recovery point objective (RPO)</label><input class="input" data-v="rpo" value="${esc(d.rpo)}" ${dis}></div><div class="field"><label>Recovery time objective (RTO)</label><input class="input" data-v="rto" value="${esc(d.rto)}" ${dis}></div></div>
            ${num('retentionYears', 'Keep the activity log and versions for (years)', 1, 20)}
            <div class="small muted" style="margin-bottom:12px">Last backup: ${d.lastBackupAt ? `${U.fmtDateTime(d.lastBackupAt)} ${U.tzLabel()}` : 'never'}</div>
            <div class="row wrap"><button class="btn" id="b-down" ${dis}>${UI.icon('download', 'sm')}Download Backup</button><button class="btn" id="b-rest" ${dis}>${UI.icon('upload', 'sm')}Restore from Backup…</button><input type="file" id="b-file" accept=".json,application/json" hidden></div>` })}
          ${UI.box({ title: 'Prototype controls', icon: 'sparkle', body: `
            <div class="switch-row"><div><div class="t">Make the next publish fail</div><div class="d"><span class="req-tag">CMS-042</span> The next publish attempt fails once, so you can see the failure alert and retry. The previous live version stays.</div></div>${UI.toggle('data-v="simulateFailure"', d.simulateFailure, !can)}</div>
            <div class="row" style="margin-top:12px"><button class="btn btn-danger" id="b-reset" ${dis}>${UI.icon('refresh', 'sm')}Reset Demo Data…</button></div>` })}
        </div>
      </div></div>`;
    siteConn(el);
    if (!can) return;
    const root = el.querySelector('.s-root');
    let dirty = false;
    root.addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.v) U.set(d, t.dataset.v, t.type === 'checkbox' ? t.checked : t.value);
      if (t.dataset.n) U.set(d, t.dataset.n, t.value === '' ? '' : Number(t.value));
      if (t.dataset.arr) { const arr = d[t.dataset.arr]; if (t.checked && !arr.includes(t.value)) arr.push(t.value); if (!t.checked) d[t.dataset.arr] = arr.filter((x) => x !== t.value); }
      if (t.dataset.disc) d.disclaimers[+t.dataset.disc][t.dataset.k] = t.value;
      if (t.dataset.discfor) { const x = d.disclaimers[+t.dataset.discfor]; x.mandatoryFor = t.checked ? [...new Set([...(x.mandatoryFor || []), t.value])] : (x.mandatoryFor || []).filter((k) => k !== t.value); }
      dirty = true;
    });
    C.app.guard = async () => !dirty || UI.confirm('Leave without saving?', 'Your settings changes have not been saved.', { ok: 'Leave without saving', danger: true, cancel: 'Stay' });

    el.querySelector('#s-save').onclick = () => {
      const errs = [];
      const n = (k) => Number(d[k]);
      ['previewHours', 'seoTitleMin', 'seoTitleMax', 'metaMin', 'metaMax', 'maxImageMB', 'maxDocMB', 'bulkBatchSize', 'retentionYears'].forEach((k) => { if (!Number.isFinite(n(k)) || n(k) <= 0) errs.push(`${k} must be a positive number`); });
      if (n('seoTitleMin') >= n('seoTitleMax')) errs.push('SEO title minimum must be below the maximum');
      if (n('metaMin') >= n('metaMax')) errs.push('Meta description minimum must be below the maximum');
      if (!d.uploadTypes.length) errs.push('Allow at least one file type');
      if (d.disclaimers.some((x) => !x.name.trim() || !x.text.trim())) errs.push('Every disclaimer needs a name and text');
      if (d.disclaimers.some((x) => C.sanitize.hasUnsafe(x.text) || /<[a-z]/i.test(x.text))) errs.push('Disclaimer text cannot contain HTML or code');
      if (errs.length) { UI.modal({ title: 'Check these settings', width: 480, body: `<div class="checks">${errs.map((x) => `<div class="check-item error"><span class="ci">${UI.icon('x')}</span><div>${esc(x)}</div></div>`).join('')}</div>`, actions: [{ label: 'OK', kind: 'primary' }] }); return; }
      ['previewHours', 'seoTitleMin', 'seoTitleMax', 'metaMin', 'metaMax', 'maxImageMB', 'maxDocMB', 'bulkBatchSize', 'retentionYears'].forEach((k) => { d[k] = Math.round(n(k)); });
      const cur = S.state.settings;
      const changed = Object.keys(d).filter((k) => JSON.stringify(d[k]) !== JSON.stringify(cur[k]));
      if (!changed.length) { UI.toast('No changes to save', 'info'); return; }
      const labels = changed.map((k) => (k === 'disclaimers' ? 'disclaimers (compliance text)' : k));
      Object.assign(cur, U.clone(d));
      S.log('Changed settings', { kind: 'settings', id: '', title: 'Settings' }, labels.join(', '));
      S.save();
      dirty = false;
      UI.toast('Settings saved', 'ok');
      C.app.renderTop();
    };

    el.querySelector('#b-down').onclick = () => {
      S.state.settings.lastBackupAt = U.now();
      S.log('Downloaded backup', { kind: 'system', id: '', title: 'Backup' }, `${S.state.content.length} content items, ${S.state.authors.length} authors, ${S.state.activity.length} log entries`);
      S.save();
      U.download(`sccl-cms-backup-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, JSON.stringify({ ...S.state, exportedAt: U.now() }, null, 1), 'application/json');
      C.views.settings(el);
    };
    const file = el.querySelector('#b-file');
    el.querySelector('#b-rest').onclick = () => file.click();
    file.onchange = async () => {
      const f = file.files[0];
      if (!f) return;
      let data;
      try { data = JSON.parse(await f.text()); } catch (e) { UI.toast('This file is not valid JSON', 'err'); return; }
      if (!data || data.schema !== 1 || !Array.isArray(data.content)) { UI.toast('This is not a Shriram Credit CMS backup file', 'err'); return; }
      const ok = await UI.confirm('Restore this backup?', `Everything in the CMS will be replaced with the backup from <b>${esc(data.exportedAt ? U.fmtDateTime(data.exportedAt) : f.name)}</b>: ${data.content.length} content items and ${data.activity.length} log entries. Changes made since then will be lost.`, { ok: 'Restore', danger: true });
      if (!ok) return;
      const meId = S.me().id;
      const meName = S.me().name;
      try {
        S.replace(data);
        if (S.state.users.some((u) => u.id === meId && u.active)) S.state.currentUserId = meId;
        S.log('Restored from backup', { kind: 'system', id: '', title: 'Backup' }, `${f.name} · restored by ${meName}`);
        S.save();
        UI.toast('Backup restored', 'ok');
        C.app.boot();
      } catch (e) { UI.toast(e.message, 'err', 5000); }
    };
    el.querySelector('#b-reset').onclick = async () => {
      const ok = await UI.confirm('Reset all demo data?', 'Every article, page, author, upload, setting and log entry in this browser goes back to the starting demo data. Uploaded media files are deleted. You will be signed out.', { ok: 'Reset Everything', danger: true });
      if (!ok) return;
      dirty = false;
      await S.reset();
      location.hash = '#/dashboard';
      location.reload();
    };
  };
})(window.CMS);
