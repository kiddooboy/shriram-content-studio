/* Dashboard: simple status counts (CMS-047), work waiting for me, activity, quick draft */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, R = C.rules, UI = C.ui;
  C.views = C.views || {};

  C.views.dashboard = (el) => {
    const me = S.me();
    const all = S.state.content;
    const n = (s) => all.filter((c) => c.status === s).length;
    const r301 = S.state.redirects.filter((r) => r.type === 301).length;
    const r302 = S.state.redirects.filter((r) => r.type === 302).length;
    const today = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: S.state.settings.timezone }).format(new Date());
    const has = (r) => me.roles.includes(r) || me.roles.includes('admin');

    const stats = [
      { label: 'Drafts', val: n('draft') + n('changes'), foot: `${n('changes')} with changes requested`, href: '#/content/article?status=draft' },
      { label: 'Awaiting approval', val: n('review'), foot: `${U.plural(S.state.variables.filter((v) => v.pending).length, 'variable change')} pending`, href: '#/reviews' },
      { label: 'Scheduled', val: n('scheduled'), foot: 'Going live or coming down later', href: '#/reviews?tab=scheduled' },
      { label: 'Live on the website', val: all.filter((c) => c.live).length, foot: `${all.filter((c) => c.live && c.type === 'page').length} pages · ${all.filter((c) => c.live && c.type === 'article').length} articles`, href: '#/content/article?status=live' },
      { label: 'Redirects', val: r301 + r302, foot: `${r301} permanent · ${r302} temporary`, href: '#/seo/redirects' },
      { label: 'Failed jobs', val: n('failed'), foot: n('failed') ? 'Needs a retry' : 'All clear', alert: n('failed') > 0, href: '#/reviews?tab=failed' },
    ];

    const attention = [];
    const push = (c, why, tone) => attention.push({ c, why, tone });
    if (has('writer')) all.filter((c) => c.owner === me.id && ['draft', 'changes', 'rejected'].includes(c.status)).forEach((c) => push(c, c.status === 'changes' ? 'Changes requested' : c.status === 'rejected' ? 'Rejected' : 'Your draft', c.status === 'changes' ? 'orange' : 'gray'));
    if (has('reviewer') || has('approver')) all.filter((c) => c.status === 'review' && (S.state.settings.allowSelfApproval || c.submittedBy !== me.id)).forEach((c) => push(c, 'Waiting for your review', 'blue'));
    if (has('publisher')) all.filter((c) => ['approved', 'failed'].includes(c.status)).forEach((c) => push(c, c.status === 'failed' ? 'Publishing failed' : 'Approved, ready to publish', c.status === 'failed' ? 'red' : 'green'));
    if (has('seo') && !has('writer')) all.filter((c) => c.live && !(c.seo || {}).description).slice(0, 3).forEach((c) => push(c, 'Missing meta description', 'orange'));
    const seen = new Set();
    const att = attention.filter((a) => (seen.has(a.c.id) ? false : seen.add(a.c.id))).slice(0, 7);
    const pendingVars = S.state.variables.filter((v) => v.pending);
    const authorsReview = S.state.authors.filter((a) => a.status === 'review');

    const scheduled = all.filter((c) => c.schedule).sort((a, b) => a.schedule.at.localeCompare(b.schedule.at));
    const recent = S.state.activity.slice(0, 8);

    el.innerHTML = `
      <div class="page-head">
        <div><h1>Dashboard</h1><div class="sub">${today} · ${att.length ? `${U.plural(att.length, 'item')} waiting for you` : 'Nothing is waiting for you'} · ${S.state.env === 'prod' ? 'Production' : 'UAT'}</div></div>
        <div class="head-actions">
          ${R.can('bulk.upload') ? `<a class="btn" href="#/bulk">${UI.icon('tray', 'sm')}Bulk upload</a>` : ''}
          ${R.can('content.create') ? `<button class="btn" id="d-newpage">${UI.icon('pages', 'sm')}New page</button><a class="btn btn-primary" href="#/edit/article/new">${UI.icon('plus', 'sm')}New article</a>` : ''}
        </div>
      </div>
      ${me.requestedRole && !me.roles.includes(me.requestedRole) ? `<div class="banner info">${UI.icon('info')}<div><b>Your account is ready.</b> You have view-only access while an administrator confirms <b>${U.esc(R.roleLabel(me.requestedRole))}</b> access for ${U.esc(C.auth.teamLabel(me.team))}. You’ll get a notification when it’s done.</div></div>` : ''}
      <div class="stat-grid">${stats.map((s) => `<a class="stat ${s.alert ? 'alert' : ''}" href="${s.href}"><div class="lbl">${s.label}</div><div class="val">${s.val}</div><div class="foot">${s.foot}</div></a>`).join('')}</div>
      <div class="dash-grid">
        <div class="stack" style="gap:16px">
          ${UI.box({ title: 'Waiting for you', icon: 'star', flush: true, body: att.length || pendingVars.length || authorsReview.length ? `<div class="list">
              ${att.map((a) => `<a class="list-item" href="${R.editHref(a.c)}">${UI.icon(a.c.type === 'article' ? 'doc' : 'pages')}<div class="grow"><div class="t1">${U.esc(a.c.title || '(no title)')}</div><div class="t2">${a.c.id} · updated ${U.rel(a.c.updatedAt)} by ${U.esc(S.userName((a.c.versions.slice(-1)[0] || {}).by || a.c.owner))}</div></div><span class="chip dot t-${a.tone}">${a.why}</span></a>`).join('')}
              ${(has('approver')) ? pendingVars.map((v) => `<a class="list-item" href="#/seo/variables">${UI.icon('braces')}<div class="grow"><div class="t1">Variable change: {{${v.key}}}</div><div class="t2">${U.esc(v.value)} → ${U.esc(v.pending.value)} · proposed ${U.rel(v.pending.at)}</div></div><span class="chip dot t-blue">Approve</span></a>`).join('') : ''}
              ${(has('approver') || has('reviewer')) ? authorsReview.map((a) => `<a class="list-item" href="#/authors/${a.id}">${UI.icon('person')}<div class="grow"><div class="t1">Author profile: ${U.esc(a.fullName)}</div><div class="t2">${a.id}</div></div><span class="chip dot t-blue">Review</span></a>`).join('') : ''}
            </div>` : UI.empty('check', 'All caught up', 'Nothing needs your attention.') })}
          ${UI.box({ title: 'Recent activity', icon: 'clock', flush: true, tools: '<a class="btn btn-plain btn-sm" href="#/activity">View all</a>', collapsible: false, body: `<div>${recent.map((e) => `<div class="feed-item">${UI.avatar(S.user(e.by))}<div class="grow"><div><b>${U.esc(S.userName(e.by))}</b> ${U.esc(e.action.toLowerCase())} ${e.targetTitle && !(e.kind === 'user' && e.targetId === e.by) ? `<b>${U.esc(U.truncate(e.targetTitle, 60))}</b>` : ''}</div>${e.details ? `<div class="small muted">${U.esc(U.truncate(e.details, 120))}</div>` : ''}<div class="when">${U.rel(e.at)} · ${e.env === 'prod' ? 'Production' : 'UAT'}</div></div></div>`).join('')}</div>` })}
        </div>
        <div class="stack" style="gap:16px">
          ${R.can('content.create') ? UI.box({ title: 'Quick draft', icon: 'edit', body: `
            <div class="field"><label for="qd-t">Title</label><input class="input" id="qd-t" placeholder="What’s the article about?"></div>
            <div class="field"><label for="qd-s">Summary</label><textarea class="textarea" id="qd-s" placeholder="A short summary or your notes…" style="min-height:72px"></textarea></div>
            <button class="btn btn-primary" id="qd-save">Save draft</button>` }) : ''}
          ${UI.box({ title: 'Scheduled', icon: 'calendar', flush: true, body: scheduled.length ? `<div class="list">${scheduled.map((c) => `<a class="list-item" href="${R.editHref(c)}"><div class="grow"><div class="t1">${U.esc(U.truncate(c.title, 54))}</div><div class="t2">${c.schedule.action === 'publish' ? 'Goes live' : 'Taken down'} ${U.fmtDateTime(c.schedule.at)} ${U.tzLabel()}</div></div><span class="chip dot t-purple">${U.rel(c.schedule.at)}</span></a>`).join('')}</div>` : UI.empty('calendar', 'Nothing scheduled') })}
          ${UI.box({ title: 'At a glance', icon: 'grid', body: `<dl class="kv">
              <dt>${UI.icon('doc', 'sm')}Articles</dt><dd>${all.filter((c) => c.type === 'article').length}</dd>
              <dt>${UI.icon('pages', 'sm')}Pages</dt><dd>${all.filter((c) => c.type === 'page').length}</dd>
              <dt>${UI.icon('photo', 'sm')}Media files</dt><dd>${S.state.media.length}</dd>
              <dt>${UI.icon('person', 'sm')}Approved authors</dt><dd>${S.state.authors.filter((a) => a.live).length} of ${S.state.authors.length}</dd>
              <dt>${UI.icon('braces', 'sm')}Variables</dt><dd>${S.state.variables.length}</dd>
              <dt>${UI.icon('sitemap', 'sm')}In sitemap</dt><dd>${R.sitemap().included.length} URLs</dd>
            </dl>` })}
        </div>
      </div>`;

    const np = el.querySelector('#d-newpage');
    if (np) np.onclick = () => C.views.pickTemplate();
    const qs = el.querySelector('#qd-save');
    if (qs) qs.onclick = () => {
      const t = el.querySelector('#qd-t').value.trim();
      if (!t) { UI.toast('Add a title first', 'warn'); el.querySelector('#qd-t').focus(); return; }
      const it = R.newContent('article');
      it.title = t;
      it.slug = U.slugify(t);
      it.summary = el.querySelector('#qd-s').value.trim();
      it.seo.description = it.summary;
      R.insertNew(it);
      R.saveItem(it, { note: 'Quick draft created' });
      UI.toast('Draft saved', 'ok');
      C.app.go(`#/edit/article/${it.id}`);
    };
  };
})(window.CMS);
