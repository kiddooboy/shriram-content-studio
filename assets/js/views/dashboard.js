/* Dashboard (CMS-047): one person's view of the studio. Nothing on it is made up: every
   number, item and line comes from what people have really done, and what it shows
   follows the signed-in person's roles, their own work and their account. */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, R = C.rules, UI = C.ui;
  C.views = C.views || {};
  let feedMine = false; // Recent activity: everyone's, or only mine

  C.views.dashboard = (el) => {
    const me = S.me();
    const st = S.state;
    const all = st.content;
    const work = [...all, ...st.authors];
    const isAdmin = me.roles.includes('admin');
    const has = (r) => isAdmin || me.roles.includes(r);
    const viewOnly = !isAdmin && me.roles.every((r) => r === 'viewer');
    const isAuthor = (x) => x.fullName !== undefined;
    const nameOf = (x) => R.titleOf(x);
    const kindIcon = (x) => (isAuthor(x) ? 'person' : x.type === 'article' ? 'doc' : x.type === 'product' ? 'product' : 'pages');
    const tz = st.settings.timezone;
    const now = new Date();
    const hour = +new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).format(now);
    const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const firstName = String(me.name || '').trim().split(/\s+/)[0] || 'there';
    const today = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }).format(now);
    const envName = st.env === 'prod' ? 'Production' : 'UAT';

    /* ---- what is waiting, for this person ---- */
    const joiners = R.can('users.manage') ? st.users.filter((u) => u.pending && u.active) : [];
    const lastBy = (x) => (x.versions && x.versions.length ? x.versions[x.versions.length - 1].by : x.owner);
    const isMine = (x) => x.owner === me.id || lastBy(x) === me.id;
    const myOpen = has('writer') ? work.filter((x) => isMine(x) && ['draft', 'changes', 'rejected'].includes(x.status)) : [];
    const myChanges = myOpen.filter((x) => x.status === 'changes');
    const myInReview = work.filter((x) => x.status === 'review' && (x.submittedBy === me.id || x.owner === me.id));
    const canReview = has('reviewer') || has('approver');
    const toReview = canReview ? work.filter((x) => x.status === 'review' && (isAuthor(x) ? has('approver') : true) && (st.settings.allowSelfApproval || x.submittedBy !== me.id)) : [];
    const pendingVars = has('approver') ? st.variables.filter((v) => v.pending) : [];
    const ready = has('publisher') ? work.filter((x) => x.status === 'approved') : [];
    const failed = has('publisher') ? all.filter((x) => x.status === 'failed') : [];
    const live = all.filter((c) => c.live);
    const noMeta = has('seo') ? live.filter((c) => !String((c.seo || {}).description || '').trim()) : [];
    const scheduled = all.filter((c) => c.schedule).sort((a, b) => a.schedule.at.localeCompare(b.schedule.at));
    const weekAgo = Date.now() - 7 * 86400000;
    const myLog = st.activity.filter((e) => e.by === me.id);
    const myWeek = myLog.filter((e) => Date.parse(e.at) > weekAgo && e.action !== 'Signed in');

    /* ---- tiles: the ones this person's roles need, then the website ---- */
    const tile = (label, val, foot, href, alert = false) => ({ label, val, foot, href, alert });
    const core = [
      R.can('users.manage') && tile('Waiting to join', joiners.length, joiners.length ? 'Approve or decline on Team & Access' : 'No one is waiting', '#/access', joiners.length > 0),
      has('writer') && tile('Your drafts', myOpen.length, myChanges.length ? `${myChanges.length} with changes requested` : myOpen.length ? 'Not submitted yet' : 'You have none open', `#/content/article?owner=${encodeURIComponent(me.id)}`, myChanges.length > 0),
      canReview && tile('Waiting for your review', toReview.length + pendingVars.length, toReview.length + pendingVars.length ? `${U.plural(toReview.length, 'item')}${pendingVars.length ? ` · ${U.plural(pendingVars.length, 'variable change')}` : ''}` : 'Nothing submitted yet', '#/reviews?tab=review'),
      has('publisher') && tile('Ready to publish', ready.length, failed.length ? `${U.plural(failed.length, 'failed publish', 'failed publishes')} to retry` : ready.length ? 'Approved and waiting' : 'Nothing approved yet', failed.length ? '#/reviews?tab=failed' : '#/reviews?tab=approved', failed.length > 0),
      has('writer') && !isAdmin && tile('Yours in review', myInReview.length, myInReview.length ? 'With a reviewer now' : 'Nothing submitted', '#/reviews?tab=review&mine=1'),
      (has('publisher') || viewOnly) && tile('Scheduled', scheduled.length, scheduled.length ? `Next ${U.rel(scheduled[0].schedule.at)}` : 'Nothing scheduled', '#/reviews?tab=scheduled'),
      has('seo') && !isAdmin && tile('Missing meta descriptions', noMeta.length, noMeta.length ? 'On live pages and articles' : 'Every live item has one', '#/content/article?status=live', noMeta.length > 0),
      has('seo') && !isAdmin && tile('Redirects', st.redirects.length, st.redirects.length ? `${st.redirects.filter((r) => r.type === 301).length} permanent · ${st.redirects.filter((r) => r.type === 302).length} temporary` : 'None set up yet', '#/seo/redirects'),
      viewOnly && tile('In the works', all.filter((c) => ['draft', 'review', 'changes', 'approved'].includes(c.status)).length, 'Drafts, reviews and approvals', '#/content/article'),
    ].filter(Boolean);
    const livePages = live.filter((c) => c.type === 'page').length;
    const liveProducts = live.filter((c) => c.type === 'product').length;
    const liveArticles = live.filter((c) => c.type === 'article').length;
    const liveTile = tile('Live on the website', live.length, live.length ? [liveArticles && U.plural(liveArticles, 'article'), liveProducts && U.plural(liveProducts, 'product page'), livePages && U.plural(livePages, 'page')].filter(Boolean).join(' · ') : 'Nothing published yet', '#/content/article?status=live');
    const weekTile = tile('Your activity this week', myWeek.length, myWeek.length ? `Last: ${U.esc(myWeek[0].action.toLowerCase())}` : 'Nothing yet', '#/activity');
    const tiles = [...core.slice(0, 5), liveTile];
    if (tiles.length < 6) tiles.push(weekTile);

    /* ---- waiting for you ---- */
    const rows = [];
    const row = (href, icon, title, sub, chip, tone) => rows.push({ href, icon, title, sub, chip, tone });
    joiners.forEach((u) => row('#/access', 'person', `${u.name} asked to join`, `${C.auth.teamLabel(u.team) || 'No team given'} · ${U.rel(u.createdAt)}`, 'Approve', 'blue'));
    myOpen.filter((x) => x.status !== 'draft').forEach((x) => row(R.editHref(x), kindIcon(x), nameOf(x), `${x.id} · ${x.status === 'changes' ? 'sent back' : 'rejected'} ${U.rel(x.updatedAt)}`, x.status === 'changes' ? 'Changes requested' : 'Rejected', x.status === 'changes' ? 'orange' : 'red'));
    toReview.forEach((x) => row(R.editHref(x), kindIcon(x), nameOf(x), `${x.id} · submitted by ${S.userName(x.submittedBy || lastBy(x))} ${U.rel(x.updatedAt)}`, 'Review', 'blue'));
    pendingVars.forEach((v) => row('#/seo/variables', 'braces', `Variable change: {{${v.key}}}`, `${v.value} → ${v.pending.value} · proposed by ${S.userName(v.pending.by)} ${U.rel(v.pending.at)}`, 'Approve', 'blue'));
    failed.forEach((x) => row(R.editHref(x), kindIcon(x), nameOf(x), `${x.id} · ${U.truncate(x.lastError || 'The website did not confirm the update', 80)}`, 'Publishing failed', 'red'));
    ready.forEach((x) => row(R.editHref(x), kindIcon(x), nameOf(x), `${x.id} · approved ${U.rel((x.approval || {}).at || x.updatedAt)}${x.approval ? ` by ${S.userName(x.approval.by)}` : ''}`, 'Ready to publish', 'green'));
    myOpen.filter((x) => x.status === 'draft').forEach((x) => row(R.editHref(x), kindIcon(x), nameOf(x), `${x.id} · last saved ${U.rel(x.updatedAt)}`, 'Your draft', 'gray'));
    if (!has('writer')) noMeta.slice(0, 3).forEach((x) => row(R.editHref(x), kindIcon(x), nameOf(x), `${x.id} · live`, 'No meta description', 'orange'));
    const shownRows = rows.slice(0, 8);
    const quiet = [
      R.can('users.manage') && 'people asking to join',
      has('writer') && 'your drafts and anything sent back to you',
      canReview && 'work submitted for review',
      has('publisher') && 'approved work ready to publish',
    ].filter(Boolean);
    const quietText = quiet.length ? `${quiet.join(', ').replace(/, ([^,]*)$/, ' and $1').replace(/^./, (c) => c.toUpperCase())} will appear here.` : 'You have view-only access, so nothing waits on you.';

    /* ---- your work: what this person made or last changed ---- */
    const mine = work.filter(isMine).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 6);

    /* ---- recent activity: everyone's, or only mine ---- */
    const feed = (feedMine ? myLog : st.activity).slice(0, 8);
    const feedHtml = feed.length
      ? `<div>${feed.map((e) => `<div class="feed-item">${UI.avatar(S.user(e.by))}<div class="grow"><div><b>${U.esc(e.by === me.id ? 'You' : S.userName(e.by))}</b> ${U.esc(e.action.toLowerCase())} ${e.targetTitle && !(e.kind === 'user' && e.targetId === e.by) ? `<b>${U.esc(U.truncate(e.targetTitle, 60))}</b>` : ''}</div>${e.details ? `<div class="small muted">${U.esc(U.truncate(e.details, 140))}</div>` : ''}<div class="when">${U.rel(e.at)} · ${e.env === 'prod' ? 'Production' : 'UAT'}</div></div></div>`).join('')}</div>`
      : UI.empty('clock', 'Nothing yet', feedMine ? 'What you do in the studio is recorded here.' : 'Everything anyone does in the studio is recorded here.');

    /* ---- your account ---- */
    const signedIn = myLog.find((e) => e.action === 'Signed in') || null; // the newest: this session
    const envAccess = [me.access.uat && 'UAT', me.access.prod && 'Production'].filter(Boolean).join(' and ') || 'None';

    el.innerHTML = `
      <div class="page-head">
        <div><h1>${greeting}, ${U.esc(firstName)}</h1><div class="sub">${today} · ${U.esc(me.roles.map(R.roleLabel).join(', '))} · ${envName}</div></div>
        <div class="head-actions">
          ${R.can('bulk.upload') ? `<a class="btn" href="#/bulk">${UI.icon('tray', 'sm')}Bulk upload</a>` : ''}
          ${R.can('content.create') ? `<button class="btn" id="d-newpage">${UI.icon('pages', 'sm')}New page</button><a class="btn btn-primary" href="#/edit/article/new">${UI.icon('plus', 'sm')}New article</a>` : ''}
        </div>
      </div>
      ${me.requestedRole && !me.roles.includes(me.requestedRole) ? `<div class="banner info">${UI.icon('info')}<div><b>Your account is ready.</b> You have view-only access while an administrator confirms <b>${U.esc(R.roleLabel(me.requestedRole))}</b> access for ${U.esc(C.auth.teamLabel(me.team))}. You’ll get a notification when it’s done.</div></div>` : ''}
      <div class="stat-grid fluid">${tiles.map((s) => `<a class="stat ${s.alert ? 'alert' : ''}" href="${s.href}"><div class="lbl">${s.label}</div><div class="val">${s.val}</div><div class="foot">${s.foot}</div></a>`).join('')}</div>
      <div class="dash-grid">
        <div class="stack" style="gap:16px">
          ${UI.box({ title: `Waiting for you${rows.length ? ` <span class="role-chip">${rows.length}</span>` : ''}`, icon: 'star', flush: true, collapsible: false, tools: rows.length > shownRows.length ? '<a class="btn btn-plain btn-sm" href="#/reviews">View all</a>' : '', body: shownRows.length
            ? `<div class="list">${shownRows.map((a) => `<a class="list-item" href="${a.href}">${UI.icon(a.icon)}<div class="grow"><div class="t1">${U.esc(a.title || '(no title)')}</div><div class="t2">${U.esc(a.sub)}</div></div><span class="chip dot t-${a.tone}">${a.chip}</span></a>`).join('')}</div>`
            : UI.empty('check', 'You’re all caught up', U.esc(quietText)) })}
          ${UI.box({ title: 'Recent activity', icon: 'clock', flush: true, collapsible: false, tools: `<div class="seg" id="d-feed"><button class="${feedMine ? '' : 'on'}" data-f="0">Everyone</button><button class="${feedMine ? 'on' : ''}" data-f="1">You</button></div><a class="btn btn-plain btn-sm" href="#/activity">View all</a>`, body: feedHtml })}
        </div>
        <div class="stack" style="gap:16px">
          ${R.can('content.create') ? UI.box({ title: 'Quick draft', icon: 'edit', body: `
            <div class="field"><label for="qd-t">Title</label><input class="input" id="qd-t" placeholder="What’s the article about?"></div>
            <div class="field"><label for="qd-s">Summary</label><textarea class="textarea" id="qd-s" placeholder="A short summary or your notes…" style="min-height:72px"></textarea></div>
            <button class="btn btn-primary" id="qd-save">Save draft</button>` }) : ''}
          ${UI.box({ title: 'Your work', icon: 'doc', flush: true, body: mine.length
            ? `<div class="list">${mine.map((x) => `<a class="list-item" href="${R.editHref(x)}">${UI.icon(kindIcon(x))}<div class="grow"><div class="t1">${U.esc(U.truncate(nameOf(x), 54))}</div><div class="t2">${x.id} · ${U.rel(x.updatedAt)}</div></div>${UI.status(x.status)}</a>`).join('')}</div>`
            : UI.empty('doc', 'Nothing yet', R.can('content.create') ? 'Articles, pages and author profiles you create or edit appear here.' : 'Anything you create or edit appears here.') })}
          ${scheduled.length ? UI.box({ title: 'Scheduled', icon: 'calendar', flush: true, body: `<div class="list">${scheduled.map((c) => `<a class="list-item" href="${R.editHref(c)}"><div class="grow"><div class="t1">${U.esc(U.truncate(c.title, 54))}</div><div class="t2">${c.schedule.action === 'publish' ? 'Goes live' : 'Taken down'} ${U.fmtDateTime(c.schedule.at)} ${U.tzLabel()}</div></div><span class="chip dot t-purple">${U.rel(c.schedule.at)}</span></a>`).join('')}</div>` }) : ''}
          ${UI.box({ title: 'Your account', icon: 'person', body: `
            <div class="row" style="gap:10px;margin-bottom:14px">${UI.avatar(me, 'lg')}<div style="min-width:0"><div style="font-weight:600">${U.esc(me.name)}${me.owner ? ' <span class="chip t-purple" style="height:18px;font-size:11px">Primary administrator</span>' : ''}</div><div class="small muted" style="overflow-wrap:anywhere">${U.esc(me.email || '')}</div></div></div>
            <dl class="kv">
              <dt>${UI.icon('seal', 'sm')}Roles</dt><dd>${UI.roleChips(me.roles)}</dd>
              ${me.team ? `<dt>${UI.icon('people', 'sm')}Team</dt><dd>${U.esc(C.auth.teamLabel(me.team) || me.team)}</dd>` : ''}
              <dt>${UI.icon('globe', 'sm')}Access</dt><dd>${envAccess}</dd>
              ${me.createdAt ? `<dt>${UI.icon('calendar', 'sm')}Member since</dt><dd>${U.fmtDate(me.createdAt)}</dd>` : ''}
              <dt>${UI.icon('clock', 'sm')}Signed in</dt><dd>${signedIn ? `${U.rel(signedIn.at)}${signedIn.details ? ` · ${U.esc(signedIn.details)}` : ''}` : '—'}</dd>
            </dl>` })}
          ${UI.box({ title: 'At a glance', icon: 'grid', body: `<dl class="kv">
              <dt>${UI.icon('doc', 'sm')}Articles</dt><dd>${all.filter((c) => c.type === 'article').length}</dd>
              <dt>${UI.icon('product', 'sm')}Product pages</dt><dd>${all.filter((c) => c.type === 'product').length}</dd>
              <dt>${UI.icon('pages', 'sm')}Pages</dt><dd>${all.filter((c) => c.type === 'page').length}</dd>
              <dt>${UI.icon('photo', 'sm')}Media files</dt><dd>${st.media.length}</dd>
              <dt>${UI.icon('person', 'sm')}Author profiles</dt><dd>${st.authors.filter((a) => a.live).length} live of ${st.authors.length}</dd>
              <dt>${UI.icon('people', 'sm')}People</dt><dd>${st.users.filter((u) => u.active && !u.pending).length}</dd>
              <dt>${UI.icon('sitemap', 'sm')}In sitemap</dt><dd>${U.plural(R.sitemap().included.length, 'URL')}</dd>
            </dl>` })}
        </div>
      </div>`;

    const np = el.querySelector('#d-newpage');
    if (np) np.onclick = () => C.views.pickTemplate();
    el.querySelector('#d-feed').onclick = (e) => {
      const b = e.target.closest('[data-f]');
      if (!b || (b.dataset.f === '1') === feedMine) return;
      feedMine = b.dataset.f === '1';
      C.views.dashboard(el);
    };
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
