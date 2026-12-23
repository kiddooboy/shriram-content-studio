/* Admin: protected activity log (CMS-041), Team & Access (CMS-002/003), settings incl. backup & recovery (CMS-046). */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, R = C.rules, UI = C.ui;
  const esc = U.esc;
  C.views = C.views || {};

  /* ------------------------------------------------------------------ */
  /* Activity log                                                         */
  /* ------------------------------------------------------------------ */
  const af = { user: '', kind: '', env: '', from: '', to: '', q: '', page: 1 };
  const KIND_LABEL = { article: 'Articles', product: 'Product pages', page: 'Pages', author: 'Authors', category: 'Categories', media: 'Media', redirect: 'Redirects', variable: 'Variables', bulk: 'Bulk upload', user: 'Users & sign-in', system: 'System', settings: 'Settings' };
  const hrefFor = (e) => {
    if (!e.targetId && e.kind !== 'bulk') return '';
    return { article: `#/edit/article/${e.targetId}`, product: `#/edit/product/${e.targetId}`, page: `#/edit/page/${e.targetId}`, category: '#/categories', author: `#/authors/${e.targetId}`, media: `#/media?sel=${e.targetId}`, redirect: '#/seo/redirects', variable: '#/seo/variables', bulk: e.targetId && /^BUL-/.test(e.targetId) ? `#/bulk?batch=${e.targetId}` : '#/bulk?tab=history', user: R.can('users.manage') ? '#/access' : '' }[e.kind] || '';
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
          <div class="table-scroll"><table class="t"><thead><tr><th>When (${U.tzLabel()})</th><th>User</th><th>Action</th><th>Item</th><th>Details</th><th class="hide-md">Env</th></tr></thead>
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
  /* Team & Access (CMS-002/003): the administrator's own page            */
  /* Who may use Content Studio, what each person can do, and where.      */
  /* People who ask to join get nothing until they are approved here.     */
  /* ------------------------------------------------------------------ */
  // What a set of roles allows in any environment (the same rule R.can applies).
  const allows = (roles, p) => roles.includes('admin') || (!(roles.length === 1 && roles[0] === 'viewer') && roles.some((r) => (R.PERMS[p] || []).includes(r)));
  const isAdmin = (u) => u.roles.includes('admin');
  const live = () => !!(S.live && S.live.on);
  /* Shared studio: people change only through the server, which checks who is asking. */
  const liveAccess = async (action, payload) => {
    try {
      const r = await S.api('POST', 'api/access/' + action, { ...payload, env: S.state.env });
      await S.sync();
      return r;
    } catch (e) { UI.toast(e.message, 'err', 5000); return null; }
  };
  const roleNames = (rs) => rs.map(R.roleLabel).join(', ');
  const envNames = (a) => [a.uat && 'UAT', a.prod && 'Production'].filter(Boolean).join(' and ') || 'no environment';
  const canSummary = (rs) => {
    if (!rs.length) return 'Choose at least one role.';
    if (rs.includes('admin')) return '<b>Everything</b>: all content, publishing and settings, plus approving people who ask to join and changing anyone’s access.';
    const list = Object.keys(R.PERM_LABELS).filter((p) => allows(rs, p)).map((p) => esc(R.PERM_LABELS[p]));
    return list.length ? `<b>Can see everything, and:</b> ${list.join(' · ')}` : '<b>Read only.</b> They can see content and the activity log, but can’t change anything.';
  };

  C.views.access = (el) => {
    const me = S.me();
    const owner = S.owner();
    if (!R.can('users.manage')) {
      el.innerHTML = `<div class="page-head"><div><h1>Team & Access</h1></div></div>
        ${UI.empty('lock', 'Only the administrator can open this page', `${owner ? `<b>${esc(owner.name)}</b>` : 'The administrator'} decides who can use Content Studio and what each person can do. Ask them if you need different access.`)}`;
      return;
    }
    const redraw = () => { C.app.renderTop(); C.views.access(el); };
    const roles = Object.keys(R.ROLES);
    const lastSeen = (id) => (S.state.activity.find((e) => e.by === id) || {}).at;
    const requests = S.state.users.filter((u) => u.pending && u.active);
    const members = S.state.users.filter((u) => !u.pending);
    const former = (S.state.formerUsers || []).slice().reverse();
    const joinOn = S.state.settings.allowSignup !== false;
    // No one changes the primary administrator's roles, and only the primary administrator changes another administrator.
    const canChange = (u) => !u.owner && u.id !== me.id && (me.owner || !isAdmin(u));
    const envChips = (a) => `<span class="chip ${a.uat ? 't-green' : 't-gray'}">${a.uat ? UI.icon('check', 'xs') : UI.icon('x', 'xs')}UAT</span> <span class="chip ${a.prod ? 't-red' : 't-gray'}">${a.prod ? UI.icon('check', 'xs') : UI.icon('x', 'xs')}Production</span>`;
    const tag = (text, tone = '') => ` <span class="chip ${tone}" style="height:18px;font-size:11px">${text}</span>`;
    const stat = (label, val, foot) => `<div class="stat"><div class="lbl">${label}</div><div class="val">${val}</div><div class="foot">${foot}</div></div>`;

    el.innerHTML = `<div class="page-head"><div><h1>Team & Access <span class="req-tag">CMS-002/003</span></h1>
        <div class="sub">You decide who can use Content Studio, what each person can do, and whether they work in UAT (test), Production (live) or both. People who ask to join wait here, with no access, until you approve them.</div></div>
        <div class="head-actions"><button class="btn btn-primary" id="u-add">${UI.icon('plus', 'sm')}Add Person</button></div></div>
      <div class="stat-grid four">
        ${stat('Waiting for approval', requests.length, requests.length ? 'Review them below' : 'No one is waiting')}
        ${stat('Members', members.filter((u) => u.active).length, `${U.plural(members.filter((u) => !u.active).length, 'disabled account')}`)}
        ${stat('Administrators', members.filter((u) => u.active && isAdmin(u)).length, owner ? `Primary: ${esc(owner.name)}` : '')}
        ${stat('Production access', members.filter((u) => u.active && u.access.prod).length, 'Can publish to the live website')}
      </div>
      ${UI.box({
        title: `Requests to join${requests.length ? ` <span class="role-chip">${requests.length}</span>` : ''}`, icon: 'person', flush: true, collapsible: false, cls: 'req-box',
        tools: `<span class="row small" style="gap:8px"><span class="muted">Let people ask to join</span>${UI.toggle('id="join-on" aria-label="Let people ask to join"', joinOn)}</span>`,
        body: requests.length
          ? `<div class="list">${requests.map((u) => `<div class="list-item">${UI.avatar(u)}<div class="grow"><div class="t1">${esc(u.name)} <span class="muted" style="font-weight:400">· ${esc(C.auth.teamLabel(u.team) || 'No team')}</span></div><div class="t2">${esc(u.email)}${u.emailVerifiedAt ? ' verified' : ''}${u.mobile ? ` · ${esc(C.auth.fmtMobile(u.mobile))}${u.mobileVerifiedAt ? ' verified' : ''}` : ''} · asked ${U.rel(u.createdAt)}${u.requestedRole ? ` · team usually gets ${esc(R.roleLabel(u.requestedRole))}` : ''}</div></div><button class="btn btn-sm" data-decline="${u.id}">Decline</button><button class="btn btn-sm btn-primary" data-approve="${u.id}">Review & Approve</button></div>`).join('')}</div>`
          : `<div class="empty" style="padding:26px 20px">${UI.icon('check')}<h4>No one is waiting</h4><div class="small">${joinOn ? 'When someone asks to join from the sign-in page, they appear here and you get a notification. They can’t see or change anything until you approve them.' : 'Asking to join is turned off, so the sign-in page doesn’t offer it. Use Add Person to let someone in.'}</div></div>`,
      })}
      <div class="table-wrap"><div class="table-scroll"><table class="t">
        <thead><tr><th>Person</th><th class="hide-lg">Team</th><th>Roles</th><th>Environments</th><th>Status</th><th class="hide-lg">Last activity</th><th></th></tr></thead>
        <tbody>${members.map((u) => `<tr style="${u.active ? '' : 'opacity:.55'}"><td><div class="row" style="gap:10px">${UI.avatar(u)}<div style="min-width:0"><div class="row-title">${esc(u.name)}${u.id === me.id ? tag('You') : ''}${u.owner ? tag('Primary administrator', 't-purple') : ''}</div><div class="row-sub">${esc(u.email)}${u.mobile ? ` · ${esc(C.auth.fmtMobile(u.mobile))}` : ''}</div></div></div></td>
          <td class="small">${esc(C.auth.teamLabel(u.team)) || '<span class="muted">—</span>'}</td>
          <td>${UI.roleChips(u.roles)}</td>
          <td class="nowrap">${envChips(u.access)}</td>
          <td>${u.active ? '<span class="chip dot t-green">Active</span>' : '<span class="chip dot">Disabled</span>'}</td>
          <td class="small muted">${lastSeen(u.id) ? U.rel(lastSeen(u.id)) : '—'}</td>
          <td class="nowrap" style="text-align:right">${canChange(u) ? `<button class="btn btn-sm" data-edit="${u.id}">Edit Access</button> <button class="icon-btn sm" data-more="${u.id}" aria-label="More for ${esc(u.name)}">${UI.icon('more', 'sm')}</button>` : u.id === me.id ? `<button class="btn btn-sm" data-self="${u.id}">Edit Details</button>` : '<span class="small muted" title="Only the primary administrator can change another administrator">Administrator</span>'}</td></tr>`).join('')}</tbody>
      </table></div><div class="table-foot"><span>${U.plural(members.length, 'member')}</span><span>Every change here is recorded in the activity log.</span></div></div>
      ${former.length ? `<div style="margin-top:16px">${UI.box({
        title: `Removed accounts <span class="role-chip">${former.length}</span>`, icon: 'history', flush: true, cls: 'collapsed',
        body: `<div class="hint" style="padding:12px 16px 0">These people can’t sign in. Their names are kept only so the activity log and version history still show who did what.</div><div class="list">${former.map((f) => `<div class="list-item">${UI.avatar(f)}<div class="grow"><div class="t1">${esc(f.name)}</div><div class="t2">${esc(f.email || '')} · ${esc(f.reason || 'Removed')} · ${U.rel(f.removedAt)}${f.removedBy && f.removedBy !== 'system' ? ` by ${esc(S.userName(f.removedBy))}` : ''}</div></div></div>`).join('')}</div>`,
      })}</div>` : ''}
      <h2 style="font-size:20px;letter-spacing:-.02em;margin:28px 0 12px">What each role can do</h2>
      <div class="table-wrap"><div class="table-scroll"><table class="t matrix">
        <thead><tr><th>Permission</th>${roles.map((r) => `<th>${esc(R.ROLES[r].label)}</th>`).join('')}</tr></thead>
        <tbody>${Object.entries(R.PERM_LABELS).map(([p, label]) => `<tr><td class="small">${esc(label)}${['settings.manage', 'bulk.publish', 'users.manage'].includes(p) ? ' <span class="chip t-red" style="height:18px;font-size:10.5px">Prod: admin only</span>' : ''}</td>${roles.map((r) => { const yes = r === 'admin' || (r !== 'viewer' && (R.PERMS[p] || []).includes(r)); return `<td class="${yes ? 'yes' : 'no'}">${yes ? UI.icon('check', 'sm') : '<span class="muted">—</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody>
      </table></div><div class="table-foot"><span>Everyone who is approved can see all content. One person can have several roles. View-only people can also export the activity log for audit.</span></div></div>`;

    /* ---- the access editor: approve a request, add a person, change access, or edit your own details ---- */
    const editor = (mode, u) => {
      const self = mode === 'self';
      const fresh = mode === 'add';
      u = u || { name: '', email: '', mobile: '', team: '', roles: ['writer'], access: { uat: true, prod: false }, active: true };
      const start = mode === 'approve' ? [u.requestedRole || 'viewer'] : u.roles;
      const adminLocked = !me.owner;
      const who = `<div class="access-who">${UI.avatar(u, 'lg')}<div style="min-width:0"><div style="font-weight:600">${esc(u.name)}</div><div class="small muted">${esc(u.email)}${u.emailVerifiedAt && mode === 'approve' ? ' verified' : ''}${u.mobile ? ` · ${esc(C.auth.fmtMobile(u.mobile))}${mode === 'approve' && u.mobileVerifiedAt ? ' verified' : ''}` : ''}</div>${mode === 'approve' ? `<div class="small muted">${esc(C.auth.teamLabel(u.team) || 'No team')} · asked ${U.rel(u.createdAt)}</div>` : ''}</div></div>`;
      const details = `${fresh ? `<div class="grid-2"><div class="field"><label for="ax-n">Full name</label><input class="input" id="ax-n" autocomplete="off"></div><div class="field"><label for="ax-e">Work email</label><input class="input" id="ax-e" type="email" placeholder="name@shriramcredit.in" autocomplete="off"></div></div>` : ''}
        ${mode !== 'approve' ? `<div class="grid-2"><div class="field"><label for="ax-m">Mobile number <span class="muted" style="font-weight:400">(optional)</span></label><div class="input-group"><span class="addon">+91</span><input class="input" id="ax-m" type="tel" inputmode="numeric" maxlength="16" placeholder="98765 43210" value="${esc(C.auth.typeMobile(u.mobile || ''))}"></div></div><div class="field"><label for="ax-t">Team</label><select class="select" id="ax-t"><option value="">No team</option>${C.auth.TEAMS.map((t) => `<option value="${t.id}" ${u.team === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></div></div>
        <div class="hint" style="margin:-6px 0 14px">${live() ? 'Sign-in codes are emailed to the work email. People can type this mobile number instead of their email to sign in.' : 'Sign-in codes go to this mobile number. Without one, they go to the work email.'}</div>` : ''}`;
      const roleBox = self
        ? `<div class="field"><label>Roles</label><div>${UI.roleChips(u.roles)}</div><div class="hint">${u.owner ? 'You are the primary administrator. No one can change your roles, disable or remove your account.' : 'Ask the primary administrator to change your own roles.'}</div></div>`
        : `<div class="field"><label>What can they do?</label><div class="stack" style="gap:6px">${roles.map((r) => `<label class="check" style="align-items:flex-start"><input type="checkbox" data-role="${r}" ${start.includes(r) ? 'checked' : ''} ${r === 'admin' && adminLocked ? 'disabled' : ''}><div><b>${esc(R.ROLES[r].label)}</b>${r === 'admin' && adminLocked ? ' <span class="muted small">(only the primary administrator can give this)</span>' : ''}<div class="small muted">${esc(R.ROLES[r].desc)}</div></div></label>`).join('')}</div></div>
          <div class="access-sum" id="ax-sum" aria-live="polite">${canSummary(start)}</div>
          <div class="switch-row"><div><div class="t">UAT (test) access</div><div class="d">Where content is prepared and checked.</div></div>${UI.toggle('id="ax-uat"', u.access.uat)}</div>
          <div class="switch-row"><div><div class="t">Production (live) access</div><div class="d">Give only to people who need to publish to www.shriramcredit.in.</div></div>${UI.toggle('id="ax-prod"', u.access.prod)}</div>`;
      UI.modal({
        title: { add: 'Add a person', approve: `Approve ${esc(u.name)}`, edit: `Edit access · ${esc(u.name)}`, self: 'Your details' }[mode], width: 580,
        body: `${fresh ? '' : who}${details}${roleBox}`,
        onOpen: (m) => {
          const mob = m.querySelector('#ax-m');
          if (mob) mob.addEventListener('input', () => { mob.value = C.auth.typeMobile(mob.value); });
          const sum = m.querySelector('#ax-sum');
          if (sum) m.querySelectorAll('[data-role]').forEach((c) => c.addEventListener('change', () => {
            sum.innerHTML = canSummary([...m.querySelectorAll('[data-role]')].filter((x) => x.checked).map((x) => x.dataset.role));
          }));
        },
        actions: [{ label: 'Cancel' }, {
          label: { add: 'Add Person', approve: 'Approve and Give Access', edit: 'Save Access', self: 'Save' }[mode], kind: 'primary', onClick: async ({ el: m }) => {
            const val = (id) => (m.querySelector(id) || {}).value || '';
            const mobile = C.auth.normMobile(val('#ax-m'));
            if (mode !== 'approve') {
              if (mobile && !C.auth.validMobile(mobile)) { UI.toast('Enter a valid 10-digit mobile number, or leave it empty', 'warn'); return false; }
              if (mobile && S.state.users.some((x) => x !== u && x.mobile === mobile)) { UI.toast('This mobile number is already registered to someone else', 'err'); return false; }
            }
            if (fresh) {
              const name = val('#ax-n').trim().replace(/\s+/g, ' ');
              const email = val('#ax-e').trim().toLowerCase();
              if (!name) { UI.toast('Enter their full name', 'warn'); return false; }
              if (!/^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(email)) { UI.toast('Enter a valid work email', 'warn'); return false; }
              if (S.state.users.some((x) => (x.email || '').toLowerCase() === email)) { UI.toast('Someone with this email is already in Content Studio', 'err'); return false; }
              Object.assign(u, { name, email });
            }
            let next = u.roles, access = u.access;
            if (!self) {
              next = [...m.querySelectorAll('[data-role]')].filter((c) => c.checked).map((c) => c.dataset.role);
              access = { uat: m.querySelector('#ax-uat').checked, prod: m.querySelector('#ax-prod').checked };
              if (!next.length) { UI.toast('Choose at least one role', 'warn'); return false; }
              if (!access.uat && !access.prod) { UI.toast('Give access to UAT, Production or both', 'warn'); return false; }
              if (next.includes('admin') && !me.owner) { UI.toast('Only the primary administrator can make someone an administrator', 'err'); return false; }
              if (next.includes('admin') && !u.roles.includes('admin')) {
                const ok = await UI.confirm(`Make ${esc(u.name)} an administrator?`, 'Administrators can do everything, including approving people who ask to join and changing anyone’s access. Only you can take this away again.', { ok: 'Make Administrator' });
                if (!ok) return false;
              }
            }
            if (live()) {
              const team = val('#ax-t');
              const action = { add: 'add', approve: 'approve', edit: 'update', self: 'self' }[mode];
              const payload = mode === 'add' ? { name: u.name, email: u.email, mobile, team, roles: next, access }
                : mode === 'approve' ? { id: u.id, roles: next, access }
                  : mode === 'self' ? { mobile, team }
                    : { id: u.id, roles: next, access, mobile, team };
              const r = await liveAccess(action, payload);
              if (!r) return false;
              if (r.unchanged) { UI.toast('No changes to save', 'info'); return; }
              UI.toast({ add: `${u.name} added. We’ve emailed them.`, approve: `${u.name} can now sign in. We’ve emailed them.`, edit: 'Access saved', self: 'Details saved' }[mode], 'ok');
              redraw();
              return;
            }
            const before = { roles: [...(u.roles || [])], access: { ...(u.access || {}) }, mobile: u.mobile || '', team: u.team || '' };
            if (mode !== 'approve') { u.mobile = mobile; u.team = val('#ax-t'); }
            u.roles = next;
            u.access = access;
            if (fresh) {
              Object.assign(u, { id: S.nextUserId(), createdAt: U.now(), source: 'admin', addedBy: me.id });
              S.state.users.push(u);
              S.log('Added person', { kind: 'user', id: u.id, title: u.name }, `${roleNames(u.roles)}; ${envNames(u.access)}`);
              S.notify({ text: `Welcome to Content Studio. You have ${roleNames(u.roles)} access.`, link: '#/dashboard', kind: 'ok', users: [u.id] });
            } else if (mode === 'approve') {
              const asked = u.requestedRole;
              Object.assign(u, { pending: false, requestedRole: null, approvedAt: U.now(), approvedBy: me.id });
              delete u.pending;
              S.log('Approved request to join', { kind: 'user', id: u.id, title: u.name }, `${roleNames(u.roles)}; ${envNames(u.access)}${asked && !u.roles.includes(asked) ? `; team usually gets ${R.roleLabel(asked)}` : ''}`);
              S.notify({ text: `Welcome to Content Studio. ${me.name} gave you ${roleNames(u.roles)} access.`, link: '#/dashboard', kind: 'ok', users: [u.id] });
            } else {
              const diff = [];
              if (before.roles.join() !== u.roles.join()) diff.push(`roles ${roleNames(before.roles)} → ${roleNames(u.roles)}`);
              if (before.access.uat !== u.access.uat) diff.push(`UAT ${u.access.uat ? 'given' : 'taken away'}`);
              if (before.access.prod !== u.access.prod) diff.push(`Production ${u.access.prod ? 'given' : 'taken away'}`);
              if (before.mobile !== (u.mobile || '')) diff.push(u.mobile ? `mobile ${C.auth.fmtMobile(u.mobile)}` : 'mobile removed');
              if (before.team !== (u.team || '')) diff.push(`team ${C.auth.teamLabel(u.team) || 'none'}`);
              if (!diff.length) { UI.toast('No changes to save', 'info'); return; }
              S.log(self ? 'Changed own details' : 'Changed access', { kind: 'user', id: u.id, title: u.name }, diff.join('; '));
              if (!self && (diff.length > (before.mobile !== (u.mobile || '')) + (before.team !== (u.team || '')))) S.notify({ text: `Your Content Studio access changed: ${roleNames(u.roles)}; ${envNames(u.access)}`, link: '#/dashboard', kind: 'info', users: [u.id] });
            }
            S.save();
            UI.toast({ add: `${u.name} added`, approve: `${u.name} can now sign in`, edit: 'Access saved', self: 'Details saved' }[mode], 'ok');
            redraw();
          },
        }],
      });
    };

    const find = (id) => S.state.users.find((x) => x.id === id);
    el.querySelector('#u-add').onclick = () => editor('add', null);
    el.querySelectorAll('[data-approve]').forEach((b) => { b.onclick = () => editor('approve', find(b.dataset.approve)); });
    el.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => editor('edit', find(b.dataset.edit)); });
    el.querySelectorAll('[data-self]').forEach((b) => { b.onclick = () => editor('self', find(b.dataset.self)); });
    el.querySelectorAll('[data-decline]').forEach((b) => {
      b.onclick = async () => {
        const u = find(b.dataset.decline);
        if (!u) return;
        const ok = await UI.confirm(`Decline ${esc(u.name)}’s request?`, `They won’t be able to sign in. Their request stays in the activity log, and they can ask again later.${live() ? ' We’ll email them that it wasn’t approved.' : ''}`, { ok: 'Decline Request', danger: true });
        if (!ok) return;
        if (live()) {
          if (await liveAccess('decline', { id: u.id })) { UI.toast(`Declined ${u.name}’s request`, 'ok'); redraw(); }
          return;
        }
        S.retireUser(S.state, u, 'Request declined', me.id);
        S.log('Declined request to join', { kind: 'user', id: u.id, title: u.name }, u.email);
        S.save();
        UI.toast(`Declined ${u.name}’s request`, 'ok');
        redraw();
      };
    });
    el.querySelectorAll('[data-more]').forEach((b) => {
      b.onclick = () => {
        const u = find(b.dataset.more);
        if (!u || !canChange(u)) return;
        UI.menu(b, [
          { label: u.active ? 'Disable Account' : 'Enable Account', icon: u.active ? 'lock' : 'check', onClick: async () => {
            if (live()) {
              const on = !u.active;
              if (await liveAccess('active', { id: u.id, active: on })) { UI.toast(on ? `${u.name} can sign in again` : `${u.name} can no longer sign in`, 'ok'); redraw(); }
              return;
            }
            u.active = !u.active;
            S.log(u.active ? 'Enabled account' : 'Disabled account', { kind: 'user', id: u.id, title: u.name }, u.active ? 'Can sign in again' : 'Can’t sign in; history kept');
            S.save();
            UI.toast(u.active ? `${u.name} can sign in again` : `${u.name} can no longer sign in`, 'ok');
            redraw();
          } },
          { divider: true },
          { label: 'Remove from Content Studio…', icon: 'trash', danger: true, onClick: async () => {
            const ok = await UI.confirm(`Remove ${esc(u.name)}?`, 'They won’t be able to sign in, and their account is deleted. Their name stays in the activity log and version history. They can ask to join again later.', { ok: 'Remove', danger: true });
            if (!ok) return;
            if (live()) {
              if (await liveAccess('remove', { id: u.id })) { UI.toast(`${u.name} removed`, 'ok'); redraw(); }
              return;
            }
            S.retireUser(S.state, u, 'Removed by the administrator', me.id);
            S.log('Removed from Content Studio', { kind: 'user', id: u.id, title: u.name }, `${u.email}; had ${roleNames(u.roles)}`);
            S.save();
            UI.toast(`${u.name} removed`, 'ok');
            redraw();
          } },
        ], { align: 'right', width: 250 });
      };
    });
    el.querySelector('#join-on').onchange = (e) => {
      S.state.settings.allowSignup = e.target.checked;
      S.log('Changed settings', { kind: 'settings', id: '', title: 'Team & Access' }, e.target.checked ? 'People can ask to join' : 'Asking to join turned off');
      S.save();
      UI.toast(e.target.checked ? 'The sign-in page now offers Request access' : 'The sign-in page no longer offers Request access', 'ok');
      redraw();
    };
  };

  /* ------------------------------------------------------------------ */
  /* Settings                                                             */
  /* ------------------------------------------------------------------ */
  const MATERIAL = [['title', 'Title'], ['slug', 'Web address'], ['summary', 'Summary'], ['body', 'Body text'], ['blocks', 'Page blocks'], ['page', 'Product page content'], ['authorId', 'Author'], ['imageId', 'Main image'], ['category', 'Category / section'], ['seo.title', 'SEO title'], ['seo.description', 'Meta description'], ['seo.canonical', 'Canonical URL'], ['seo.index', 'Index setting']];
  const TYPES = [['image/jpeg', 'JPEG'], ['image/png', 'PNG'], ['image/webp', 'WebP'], ['image/gif', 'GIF'], ['application/pdf', 'PDF']];
  const DISC_FOR = [['article', 'Articles'], ['product', 'Product pages'], ['calculator', 'Calculator pages'], ['landing', 'Landing pages'], ['company', 'Company pages'], ['legal', 'Policy pages']];

  /* Settings → Website hand-off: what the website build gets from Content Studio */
  async function siteConn(el) {
    const host = el.querySelector('#site-conn');
    if (!host || !C.website) return;
    const W = C.website;
    const { data, errors, notes } = W.buildExport();
    const arts = data.blog.articles;
    const prods = (data.products && data.products.pages) || [];
    const srv = await W.status();
    if (!host.isConnected) return;
    const canSend = R.can('content.publish');
    const served = W.served() && !(srv && srv.noApi);
    const repo = srv && srv.website;
    const last = repo && repo.last;
    host.innerHTML = `
      <dl class="site-stat">
        <dt>Live articles</dt><dd>${arts.length} · featured on the homepage: ${arts.filter((a) => a.featured).map((a) => esc(U.truncate(a.title, 38))).join(', ') || 'none'}</dd>
        <dt>Live product pages</dt><dd>${prods.length}${prods.length ? ': ' + prods.map((p) => `<code>${esc(p.path)}</code>`).join(', ') : ''}</dd>
        <dt>Website check</dt><dd>${errors.length ? `<b style="color:var(--red)">${U.plural(errors.length, 'problem')}</b>: the website build would stop` : 'Passes: the website can show everything that is live'}</dd>
        <dt>Last hand-off</dt><dd>${!served ? (W.served() ? 'Not available on this host: it serves the CMS pages only, without the hand-off server. Run <code>node server.js</code> for the hand-off, or download the export below.' : 'Not available while the CMS is opened as a file. Start it with <code>node server.js</code>, or download the export below.') : srv && srv.exportId ? `Export <code>${esc(srv.exportId)}</code> · ${esc(U.fmtDateTime(srv.savedAt))}` : 'Nothing sent yet: publish an article, or send it now'}</dd>
        <dt>Website repository</dt><dd>${!served ? '—' : repo && repo.configured ? `Each publish is committed to <code>${esc(repo.repo)}</code> (${esc(repo.branch)}), which starts the website’s UAT build${last ? `<br>Last: ${esc(U.fmtDateTime(last.at))} · ${last.ok ? (last.unchanged ? 'no change to the content, nothing committed' : `committed ${last.url ? `<a href="${esc(last.url)}" target="_blank" rel="noopener">${esc(String(last.commit).slice(0, 7))}</a>` : esc(String(last.commit).slice(0, 7))}`) : `<b style="color:var(--red)">not committed</b>: ${esc(last.error || '')}`}` : ''}` : 'Not connected: start the server with <code>WEBSITE_REPO</code> and <code>WEBSITE_TOKEN</code>. Until then, the website gets nothing; download the export instead.'}</dd>
      </dl>
      ${errors.length ? `<div class="banner warn" style="margin-top:12px">${UI.icon('alert')}<div>${errors.map(esc).join('<br>')}</div></div>` : ''}
      ${notes.map((n) => `<div class="banner info" style="margin-top:12px">${UI.icon('info')}<div>${esc(n)}</div></div>`).join('')}
      ${repo && repo.configured ? '' : `<div class="hint" style="margin-top:12px">To put a downloaded export into the website by hand, in the website repository:</div>
      <code class="site-cmd">npm run cms:import -- content-studio-export.json</code>`}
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
      else if (r.ok) {
        const w = r.website || {};
        S.log('Sent the website export again', { kind: 'settings', id: '', title: 'Website hand-off' }, `${r.exportId}${w.commit ? ' · commit ' + String(w.commit).slice(0, 7) : w.unchanged ? ' · no change' : ''}`); S.save();
        UI.toast(!w.configured ? 'Saved. No website repository is connected.' : w.unchanged ? 'The website repository already has this content' : 'Committed to the website repository', w.configured ? 'ok' : 'info');
      }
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
          ${UI.box({ title: 'Sign-in & accounts', icon: 'lock', body: `<div class="small muted">People who ask to join get no access until the administrator approves them. Requests, roles, environments and the switch for asking to join are on ${R.can('users.manage') ? '<a href="#/access">Team &amp; Access</a>' : 'Team &amp; Access (administrator only)'}.</div>` })}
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
          ${UI.box({ title: 'Backup & recovery', icon: 'history', body: `<div class="hint" style="margin-bottom:10px"><span class="req-tag">CMS-046</span> Targets to be agreed with IT. ${live() ? 'The server keeps a copy of the whole studio every day for 14 days. A download here is a JSON file of all content, settings and the log; uploaded media files stay on the server. Restoring keeps the current team and access.' : 'In this prototype a backup is a JSON file of all content, settings and the log; uploaded media files stay in this browser.'}</div>
            <div class="grid-2"><div class="field"><label>Recovery point objective (RPO)</label><input class="input" data-v="rpo" value="${esc(d.rpo)}" ${dis}></div><div class="field"><label>Recovery time objective (RTO)</label><input class="input" data-v="rto" value="${esc(d.rto)}" ${dis}></div></div>
            ${num('retentionYears', 'Keep the activity log and versions for (years)', 1, 20)}
            <div class="small muted" style="margin-bottom:12px">Last backup: ${d.lastBackupAt ? `${U.fmtDateTime(d.lastBackupAt)} ${U.tzLabel()}` : 'never'}</div>
            <div class="row wrap"><button class="btn" id="b-down" ${dis}>${UI.icon('download', 'sm')}Download Backup</button><button class="btn" id="b-rest" ${dis}>${UI.icon('upload', 'sm')}Restore from Backup…</button><input type="file" id="b-file" accept=".json,application/json" hidden></div>` })}
          ${UI.box({ title: 'Prototype controls', icon: 'sparkle', body: `
            <div class="switch-row"><div><div class="t">Make the next publish fail</div><div class="d"><span class="req-tag">CMS-042</span> The next publish attempt fails once, so you can see the failure alert and retry. The previous live version stays.</div></div>${UI.toggle('data-v="simulateFailure"', d.simulateFailure, !can)}</div>
            ${live() ? '' : `<div class="row" style="margin-top:12px"><button class="btn btn-danger" id="b-reset" ${dis}>${UI.icon('refresh', 'sm')}Start Over…</button><span class="small muted" style="margin-left:10px">Back to the website’s live blog and nothing else</span></div>`}` })}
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
        if (S.state.users.some((u) => u.id === meId && u.active && !u.pending)) S.state.currentUserId = meId;
        S.log('Restored from backup', { kind: 'system', id: '', title: 'Backup' }, `${f.name} · restored by ${meName}`);
        S.save();
        UI.toast('Backup restored', 'ok');
        C.app.boot();
      } catch (e) { UI.toast(e.message, 'err', 5000); }
    };
    if (el.querySelector('#b-reset')) el.querySelector('#b-reset').onclick = async () => {
      const ok = await UI.confirm('Start over?', 'Everything made in this browser is deleted: articles, pages, author profiles, uploads, redirects, settings, people and the activity log. The studio goes back to the website’s eight live blog articles, its five product pages and the administrator account. Uploaded media files are deleted. You will be signed out.', { ok: 'Delete Everything and Start Over', danger: true });
      if (!ok) return;
      dirty = false;
      await S.reset();
      location.hash = '#/dashboard';
      location.reload();
    };
  };
})(window.CMS);
