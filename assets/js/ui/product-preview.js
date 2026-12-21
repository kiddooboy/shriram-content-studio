/* Shriram Credit CMS: product page preview (Product Pages)
   Draws a product page the way the website lays it out: the hero, then each section as a
   light or dark band with its heading and blocks, then the closing band with its form.
   It is a close likeness for checking words, order and structure, not the website itself:
   the website's own components draw the final page (interactive tabs, the calculator,
   animations and photos stay with the website). Everything here is escaped text; the frame
   it is shown in runs no scripts.

   Every part carries data-pb, its place in the page (sections.2.blocks.0), so the live
   preview beside the builder can follow the part being edited and open the part clicked. */
(function (C) {
  'use strict';
  const U = C.util, R = C.rules;
  const PV = (C.preview = C.preview || {});
  const PP = (PV.productParts = {});
  const esc = U.esc;
  const P = () => C.products;

  /* text: variables filled in, escaped; a line break where the page has one */
  const t = (s) => esc(R.renderVars(String(s ?? '')));
  const br = (s) => t(s).replace(/\n/g, '<br>');
  const paras = (s, cls = '') => String(s || '').split('\n').filter((x) => x.trim()).map((p) => `<p class="${cls}">${t(p)}</p>`).join('');
  /* a phrase set apart inside a text: <mark>, <b> */
  const marks = (text, pairs) => pairs.reduce((acc, [ph, tag]) => {
    const p = t(ph);
    return p && acc.includes(p) ? acc.replace(p, `<${tag}>${p}</${tag}>`) : acc;
  }, t(text));
  const hl = (text, phrase, tag = 'mark') => marks(text, (Array.isArray(phrase) ? phrase : [phrase]).filter(Boolean).map((p) => [p, tag]));
  const link = (l, cls = 'lnk') => (l && l.label ? `<a class="${cls}" href="#" title="${esc(l.href || '')}">${t(l.label)}</a>` : '');
  const ico = (name) => (name ? `<span class="ic" title="${esc(name)}" aria-hidden="true"></span>` : '');
  const photo = (p, cls = 'ph') => (p && p.name ? `<div class="${cls} ${esc(p.shape || '')}" title="${esc(p.alt || '')}"><span>Photo: ${esc(p.name)}</span></div>` : '');
  const at = (path) => `data-pb="${esc(path)}"`;

  /* ---------------- blocks ---------------- */
  const blocks = (list, path) => (Array.isArray(list) ? list.map((b, i) => block(b, `${path}.${i}`)).join('') : '');
  const wrap = (b, path, inner, cls = '') => `<div class="blk b-${esc(b.type)} ${cls}" ${at(path)}>${inner}</div>`;
  const items = (list, fn) => (Array.isArray(list) ? list.map(fn).join('') : '');

  function block(b, path) {
    if (!b || typeof b !== 'object') return '';
    const f = BLOCK[b.type];
    if (!f) return wrap(b, path, `<div class="unknown">Unknown block “${esc(b.type)}”: the website cannot show it.</div>`);
    try { return wrap(b, path, f(b, path)); } catch (e) { return wrap(b, path, `<div class="unknown">This ${esc(P().blockLabel(b))} block is not complete yet.</div>`); }
  }
  const ticks = (list, cls = 'tick') => `<ul class="${cls}">${items(list, (x) => `<li>${t(x)}</li>`)}</ul>`;
  const titled = (x) => `<div class="tb"><b>${t(x.title)}</b><span>${br(x.body)}</span></div>`;

  const BLOCK = {
    prose: (b) => {
      const list = b.text || [];
      const ps = list.map((p, i) => {
        let h = br(p);
        if (i === 0 && b.opener && String(p).startsWith(b.opener)) h = `<span class="opener">${t(b.opener)}</span>${br(String(p).slice(b.opener.length))}`;
        return `<p class="${b.foot && i === list.length - 1 && list.length > 1 ? 'foot' : ''}">${h}</p>`;
      }).join('');
      return `<div class="prose ${b.panel ? 'panel' : ''} ${b.columns ? 'cols' : ''} ${b.narrow ? 'narrow' : ''} ${b.caution ? 'caution' : ''}">${b.head ? `<h4>${t(b.head)}</h4>` : ''}${ps}</div>`;
    },
    note: (b) => `<p class="note ${b.callout ? 'callout' : ''}"><b>${t(b.label)}</b> ${hl(b.text, b.mark)}</p>`,
    summary: (b) => `<p class="summary"><span class="star">★</span>${b.label ? `<b>${t(b.label)}</b> ` : ''}${marks(b.text, [[b.mark, 'mark'], [b.bold, 'b']].filter((x) => x[0]))}</p>`,
    statement: (b) => `<p class="statement">${br(b.text)}</p>`,
    intro: (b, path) => `<div class="intro">${blocks(b.blocks, `${path}.blocks`)}</div>`,
    formula: (b) => `<div class="formula">${items(b.lines, (l) => `<div>${t(l)}</div>`)}</div>`,
    list: (b) => `${b.title ? `<h4>${t(b.title)}</h4>` : ''}${b.lead ? paras(b.lead) : ''}${b.variant === 'chips' ? `<div class="chips">${items(b.items, (x) => `<span class="chip">✓ ${t(x)}</span>`)}</div>` : ticks(b.items, b.variant || 'tick')}`,
    table: (b) => {
      const mark = Number.isInteger(b.mark) ? b.mark : -1;
      return `<div class="tablewrap"><table class="${b.detail ? 'detail' : ''}"><caption>${t(b.caption)}</caption><thead><tr>${items(b.head, (h, i) => `<th class="${i === mark ? 'ours' : ''}">${t(h)}</th>`)}</tr></thead><tbody>${items(b.rows, (r) => `<tr>${items(r, (c, i) => (i === 0 ? `<th scope="row">${br(c)}</th>` : `<td class="${i === mark ? 'ours' : ''}">${br(c)}</td>`))}</tr>`)}</tbody></table></div>`;
    },
    ledger: (b) => `<div class="ledger ${b.grid ? 'grid' : ''} ${b.look === 'charcoal' ? 'charcoal' : ''} ${b.figures ? 'figs' : ''}">${b.head ? `<div class="lr head"><span>${t(b.head[0])}</span><span>${t(b.head[1])}</span></div>` : ''}${items(b.rows, (r, i) => `<div class="lr">${(b.icons || [])[i] ? ico(b.icons[i]) : ''}<span class="term">${hl(r[0], b.mark)}</span><span class="det">${br(r[1])}</span></div>`)}</div>`,
    figures: (b) => `<div class="figures">${items(b.items, (x) => `<div class="fig"><b>${t(x.v)}</b><span>${t(x.l)}</span></div>`)}</div>`,
    columns: (b) => `<div class="columns">${items(b.items, (c) => `<div><h4>${t(c.title)}</h4>${ticks(c.items)}</div>`)}</div>`,
    rows: (b) => `<div class="rowsb">${items(b.items, (x) => `<div class="rw">${x.icon ? ico(x.icon) : ''}<b>${t(x.title)}</b><span>${br(x.body)}</span></div>`)}</div>`,
    pills: (b) => `<h4>${t(b.title)}</h4><div class="chips">${items(b.items, (x) => `<span class="chip q">${t(x)}</span>`)}</div>${b.more ? `<p class="small">${t(b.more)}</p>` : ''}`,
    ticker: (b) => `${paras(b.lead)}<div class="ticker">${items(b.items, (x) => `<span>${t(x)}</span>`)}</div>`,
    chain: (b) => `${b.lead ? paras(b.lead) : ''}<div class="chain">${(b.items || []).map((x) => `<span>${t(x)}</span>`).join('<i>→</i>')}</div>`,
    duel: (b) => {
      const cols = [['a', b.a], ['b', b.b], ...(b.c ? [['c', b.c]] : [])];
      const cell = (v) => (Array.isArray(v) ? `${t(v[0])}${v[1] ? `<small>${t(v[1])}</small>` : ''}` : '');
      return `<div class="tablewrap"><table class="duel"><caption>${t(b.caption)}</caption><thead><tr><th></th>${cols.map(([k, n], i) => `<th class="${i === 0 ? 'ours' : ''}">${t(n)}</th>`).join('')}</tr></thead><tbody>${items(b.rows, (r) => `<tr><th scope="row">${t(r.metric)}</th>${cols.map(([k], i) => `<td class="${i === 0 ? 'ours' : ''}">${cell(r[k])}</td>`).join('')}</tr>`)}</tbody></table></div>`;
    },
    cards: (b) => `${b.title ? `<h4>${t(b.title)}</h4>` : ''}<div class="cards ${esc(b.variant || 'grid')}">${items(b.items, (x) => `<div class="card">${x.icon ? ico(x.icon) : ''}<h5>${t(x.title)}</h5><p>${br(x.body)}</p>${link(x.link)}</div>`)}</div>`,
    offer: (b) => `<div class="offer">${items(b.items, (x, i) => `<div class="card ${i === 0 ? 'dark' : ''}">${x.icon ? ico(x.icon) : ''}<h5>${t(x.title)}</h5><p>${br(x.body)}</p>${link(x.link)}</div>`)}</div>`,
    pair: (b) => `<div class="pair">${items(b.panels, (p) => `<div class="panel">${p.title ? `<h4>${p.icon ? ico(p.icon) : ''}${t(p.title)}</h4>` : ''}${p.lead ? paras(p.lead) : ''}${items(p.paras, (x) => `<p>${br(x)}</p>`)}${(p.items || []).length ? `<ul class="${(p.items || []).some((x) => x.bullet) ? 'bullet' : 'tick'}">${items(p.items, (x) => `<li><b>${t(x.title)}</b>${x.text ? `<span>${br(x.text)}</span>` : ''}</li>`)}</ul>` : ''}${p.note ? `<p class="small">${br(p.note)}</p>` : ''}${link(p.foot)}</div>`)}</div>`,
    dodont: (b) => `<div class="dodont">${items(b.sides, (s) => `<div class="side ${esc(s.kind)}"><h4>${s.kind === 'dont' ? '✕' : '✓'} ${t(s.title)}</h4>${items(s.points, (x) => `<div class="pt">${x.title ? `<b>${t(x.title)}</b>` : ''}<span>${br(x.body)}</span></div>`)}</div>`)}</div>`,
    panels: (b, path) => `<div class="panels">${items(b.items, (x, i) => `<div class="panel ${x.wide ? 'wide' : ''}" ${at(`${path}.items.${i}`)}>${blocks(x.blocks, `${path}.items.${i}.blocks`)}</div>`)}</div>`,
    switch: (b, path) => `<div class="switch"><div class="tabs">${items(b.views, (v, i) => `<span class="${i === 0 ? 'on' : ''}">${t(v.label)}</span>`)}</div>${items(b.views, (v, i) => (i === 0 ? `<div class="view" ${at(`${path}.views.${i}`)}>${blocks(v.blocks, `${path}.views.${i}.blocks`)}</div>` : `<details class="view" ${at(`${path}.views.${i}`)}><summary>Tab: ${t(v.label)}</summary>${blocks(v.blocks, `${path}.views.${i}.blocks`)}</details>`))}</div>`,
    steps: (b) => `<div class="steps ${b.large ? 'large' : ''}"><ol>${items(b.items, (x, i) => `<li>${(b.connect || [])[i] ? ico(b.connect[i]) : '<span class="dot"></span>'}${typeof x === 'string' ? `<span>${br(x)}</span>` : `<b>${t(x.title)}</b><span>${br(x.text)}</span>`}</li>`)}</ol>${photo(b.photo)}</div>`,
    stepper: (b) => `<div class="stepper"><div class="names">${items(b.items, (x, i) => `<span class="${i === 0 ? 'on' : ''}">${i + 1}. ${t(x.title)}</span>`)}</div><div class="pane">${(b.items || [])[0] ? br(b.items[0].text) : ''}</div>${items((b.items || []).slice(1), (x, i) => `<details><summary>${i + 2}. ${t(x.title)}</summary><p>${br(x.text)}</p></details>`)}</div>`,
    path: (b) => `<div class="pathb">${items(b.items, (x, i) => `<div><small>Step ${i + 1}</small><span class="tk">✓</span><b>${t(x.title)}</b><span>${br(x.text)}</span></div>`)}</div>${b.art ? photo(b.art) : ''}`,
    timeline: (b) => `<div class="timeline">${items(b.items, (x) => `<div class="stop">${x.title ? `<b>${t(x.title)}</b>` : ''}<p>${br(x.text)}</p></div>`)}</div>`,
    sums: (b) => `<div class="sums">${items(b.items, (x) => `<div class="card">${x.icon ? ico(x.icon) : ''}<h5>${t(x.title)}</h5><div class="sum">${items(x.sum, (l) => `<div>${t(l)}</div>`)}</div><p>${br(x.note)}</p></div>`)}</div>`,
    meter: (b) => `<div class="meter"><div class="whole">${t(b.whole)}</div>${items(b.items, (x) => `<div class="bar"><div class="lbl"><b>${t(x.label)}</b> <span>${t(x.value)}</span> <small>${t(x.aside)}</small></div><div class="track"><i style="width:${Math.max(0, Math.min(100, +x.pct || 0))}%"></i></div><p class="small">${br(x.example)}</p></div>`)}</div>`,
    stack: (b) => `<div class="stackb"><div class="track">${items(b.parts, (x) => `<i class="${esc(x.kind)}" style="width:${Math.max(0, Math.min(100, +x.share || 0))}%"></i>`)}</div><div class="keys">${items(b.parts, (x) => `<span class="${esc(x.kind)}"><b>${t(x.amount)}</b> ${t(x.label)}</span>`)}</div></div>`,
    verdicts: (b) => `<div class="verdicts">${items(b.items, (x) => `<div class="vd ${x.ok ? 'ok' : 'no'}"><b>${x.ok ? '✓' : '✕'} ${t(x.name)}</b><small>${t(x.ok ? b.yes : b.no)}</small><span>${br(x.note)}</span></div>`)}</div>`,
    risks: (b) => `${b.risksTitle ? `<h4>${t(b.risksTitle)}</h4>` : ''}<div class="risks">${items(b.risks, (x, i) => `<div class="risk">${x.icon ? ico(x.icon) : ''}${titled(x)}${(b.tips || [])[i] ? `<div class="tip">${b.tipsTitle ? `<small>${t(b.tipsTitle)}</small>` : ''}${titled(b.tips[i])}</div>` : ''}</div>`)}</div>${(b.practices || []).length ? `${b.practicesTitle ? `<h4>${t(b.practicesTitle)}</h4>` : ''}<div class="risks">${items(b.practices, (x) => `<div class="risk good">${titled(x)}</div>`)}</div>` : ''}`,
    'risks-index': (b) => `<div class="risks">${items(b.items, (x) => `<div class="risk">${titled(x)}</div>`)}</div>`,
    'calc-sentence': (b) => `<div class="calc"><b>Loan calculator</b><span>The website’s own calculator${b.holding ? ` for ${esc({ funds: 'mutual funds', shares: 'shares', securities: 'securities' }[b.holding] || b.holding)}` : ''}${b.value ? `, starting at ₹${Number(b.value).toLocaleString('en-IN')}` : ''}${b.ltv ? ` at ${esc(b.ltv)}% loan-to-value` : ''}. It works on the website; this preview shows where it sits.</span>${b.cta ? link(b.cta, 'btn') : ''}</div>`,
    faq: (b) => `<div class="faq">${items(b.items, (x, i) => `<details class="${i >= 6 ? 'over' : ''}" ${i === 0 ? 'open' : ''}><summary>${t(x.q)}${i >= 6 ? ' <small>(not shown: the website shows six)</small>' : ''}</summary><p>${br(x.a)}</p></details>`)}</div>`,
    contact: (b) => `<div class="contact">${items(b.items, (x) => `<div><small>${t(x.l)}</small>${x.href ? `<a href="#" title="${esc(x.href)}">${t(x.v)}</a>` : `<b>${t(x.v)}</b>`}</div>`)}</div>`,
    cta: (b) => `<div class="ctarow ${b.start ? 'start' : ''}"><a class="btn ${b.primary ? '' : 'ghost'}" href="#" title="${esc(b.href || '')}">${t(b.label)}</a></div>`,
    photo: (b) => photo(b.photo),
  };
  /* review layouts: the page shows the current layout's blocks */
  ['how-options', 'charges-options', 'ltv-options', 'benefits-options', 'apply-options', 'elig-options'].forEach((k) => {
    BLOCK[k] = (b, path) => `<div class="review"><small class="rv">${esc(P().BLOCKS[k].label)}: the layout the page shows</small>${blocks(b.current, `${path}.current`)}</div>`;
  });

  /* ---------------- parts of the page ---------------- */
  const part = (p, path, h = 'h3') => `<div class="part" ${at(path)}>${p.label ? `<small class="tab">${t(p.label)}</small>` : ''}${p.fold ? `<details><summary>${t(p.fold)}</summary>` : ''}<${h} class="${p.hideTitle ? 'sr' : ''}">${br(p.title)}</${h}>${p.lead ? paras(p.lead, 'lead') : ''}${blocks(p.blocks, `${path}.blocks`)}${p.more ? `<details class="more"><summary>${t(p.more.label)}</summary>${blocks(p.more.blocks, `${path}.more.blocks`)}</details>` : ''}${p.fold ? '</details>' : ''}</div>`;

  /* The hero, as the template chooses it: the Horizon hero when the page offers its hero layouts
     (hero.options), the hub's products beside its copy (hub with tabCards), otherwise the shared
     centred hero, with the lead form beside it when there is one. All three are dark. */
  PP.hero = (page) => {
    const h = page.hero || {};
    const key = page.slug || 'page';
    const crumbs = [...(page.crumbs || [{ label: 'Home', href: '/' }]), { label: page.crumbName || page.name || '' }];
    const crumbsHtml = `<nav class="crumbs" ${at('crumbs')}>${crumbs.map((c, i) => (i < crumbs.length - 1 ? `<a href="#" title="${esc(c.href || '')}">${t(c.label)}</a> <i>›</i> ` : `<span>${t(c.label)}</span>`)).join('')}</nav>`;
    const form = (button) => `<div class="mform"><span>+91 Mobile number</span><a class="btn" href="#">${t(button || 'Check Eligibility')}</a></div>`;
    if (h.options) {
      const title = (h.layoutTitles && h.layoutTitles.horizon) || h.title;
      const lead = (h.layoutLeads && h.layoutLeads.horizon) || h.lead;
      return `<section class="hero horizon" id="${esc(key)}-top" ${at('hero')}><div class="hero-in">${crumbsHtml}<h1>${br(title)}</h1>${paras(lead, 'lead')}<div class="acts">${form()}</div><div class="small hz">The Horizon hero: a dusk photo behind the words.</div></div></section>`;
    }
    const sides = h.hub && h.tabCards && Array.isArray(h.tabCards.sides) ? h.tabCards.sides : null;
    const copy = `${crumbsHtml}<h1>${br(h.title)}</h1>
          ${h.sub ? `<p class="sub">${t(h.sub)}</p>` : ''}
          ${paras(h.lead, 'lead')}
          ${(h.claims || []).length && !h.hideClaims ? `<ul class="claims">${items(h.claims, (c) => `<li>${t(c)}</li>`)}</ul>` : ''}
          ${(h.stats || []).length ? `<div class="stats">${items(h.stats, (x) => `<div class="${x.mark ? 'ours' : ''}"><b>${t(x.v)}</b><span>${t(x.l)}</span></div>`)}</div>` : ''}
          ${h.status ? `<p><span class="status">${t(h.status)}</span></p>` : ''}
          ${h.form ? form(h.formButton) : ''}
          ${h.cta || h.secondary ? `<div class="acts">${h.cta ? link(h.cta, 'btn') : ''}${h.secondary ? link(h.secondary, 'btn ghost') : ''}</div>` : ''}`;
    if (sides) {
      return `<section class="hero split" id="${esc(key)}-top" ${at('hero')}><div class="hero-in"><div class="copy">${copy}</div>
        <div class="hubcards">${h.tabCards.title ? `<div class="small">${t(h.tabCards.title)}</div>` : ''}${sides.map((x) => `<div class="side ${esc(x.kind)}"><h4>${t(x.title)}${x.tag ? ` <small class="tag">${t(x.tag)}</small>` : ''}</h4>${items(x.points, (p) => `<p>${p.title ? `<b>${t(p.title)}</b> ` : ''}${t(p.body)}</p>`)}${link(x.link)}</div>`).join('')}</div></div></section>`;
    }
    return `<section class="hero ${h.leadForm ? 'split' : ''}" id="${esc(key)}-top" ${at('hero')}><div class="hero-in"><div class="copy">${copy}</div>
      ${h.leadForm ? '<div class="leadform"><b>Let’s Get You Started</b><span>Full name</span><span>+91 Mobile number</span><span>Email</span><span>Loan amount</span><a class="btn" href="#">Get Started</a></div>' : ''}</div></section>`;
  };
  PP.rail = (page) => {
    const navs = [];
    (page.sections || []).forEach((s, i) => { if (s && s.nav) navs.push([`sections.${i}`, s.nav]); (s && s.subs || []).forEach((u, j) => { if (u.nav) navs.push([`sections.${i}.subs.${j}`, u.nav]); }); });
    return navs.length ? `<nav class="rail">${navs.map(([p, n]) => `<a href="#" data-goto="${esc(p)}">${t(n)}</a>`).join('')}</nav>` : '';
  };
  PP.section = (s, i, page) => {
    const path = `sections.${i}`;
    const key = page.slug || 'page';
    const lead = s.lead ? String(s.lead).split('\n').filter((x) => x.trim()).map((p) => `<p class="lead">${hl(p, s.leadMark)}</p>`).join('') : '';
    const head = `<div class="head"><h2 class="${s.hideTitle ? 'sr' : ''}">${br(s.title)}${s.spark ? ' <span class="spark">✦</span>' : ''}</h2>${lead}${(s.aside || []).length ? `<div class="aside">${blocks(s.aside, `${path}.aside`)}</div>` : ''}</div>`;
    const panels = (s.panels || []).length ? `<div class="switch"><div class="tabs">${items(s.panels, (p, j) => `<span class="${j === 0 ? 'on' : ''}">${t(p.label || p.title)}</span>`)}</div>${items(s.panels, (p, j) => part(p, `${path}.panels.${j}`))}</div>` : '';
    const parts = items(s.parts, (p, j) => part(p, `${path}.parts.${j}`));
    const subs = items(s.subs, (u, j) => `<div class="sub" id="${esc(key)}-${esc(u.id)}" ${at(`${path}.subs.${j}`)}><h3>${br(u.title)}</h3>${u.lead ? paras(u.lead, 'lead') : ''}${(u.aside || []).length ? `<div class="aside">${blocks(u.aside, `${path}.subs.${j}.aside`)}</div>` : ''}${blocks(u.blocks, `${path}.subs.${j}.blocks`)}</div>`);
    const see = s.seeAlso ? `<p class="see">${t(s.seeAlso.text)} <a href="#" title="${esc(s.seeAlso.href)}">${t(s.seeAlso.label)}</a></p>` : '';
    const body = `<div class="body">${blocks(s.blocks, `${path}.blocks`)}${panels}${parts}${subs}${blocks(s.after, `${path}.after`)}${see}</div>`;
    return `<section class="band ${s.tone === 'dark' ? 'dark' : 'light'} ${s.split === 'start' ? 'split' : ''} ${s.text ? 'textonly' : ''}" id="${esc(key)}-${esc(s.id)}" ${at(path)}><div class="in">${head}${body}</div></section>`;
  };
  PP.apply = (page) => {
    const a = page.apply;
    if (!a || page.noClose) return '';
    return `<section class="band ${a.tone === 'light' ? 'light' : 'dark'} apply" id="${esc(page.slug || 'page')}-${esc(a.id || 'start')}" ${at('apply')}><div class="in"><div class="head"><h2>${br(a.title)}</h2>${paras(a.lead, 'lead')}</div>
      <div class="body">${page.soon ? '<p class="status">Not open for applications yet.</p>' : `<div class="applyform">${a.name ? '<span>Full name</span>' : ''}<span>+91 Mobile number</span><a class="btn" href="#">${t(a.button || 'Check Eligibility')}</a></div>${a.agree ? `<p class="small">${t(a.agree)}</p>` : ''}`}</div></div></section>`;
  };
  PP.body = (page) => {
    page = page || {};
    return `${PP.hero(page)}${PP.rail(page)}${items(page.sections, (s, i) => (s && typeof s === 'object' ? PP.section(s, i, page) : ''))}${PP.apply(page)}${page.footnote ? `<div class="footnote" ${at('footnote')}>${paras(page.footnote)}</div>` : ''}`;
  };

  /* ---------------- the frame ---------------- */
  const fontUrl = (w) => new URL(`assets/fonts/outfit-latin-${w}.woff2`, location.href).href;
  const FONTS = [400, 500, 600].map((w) => `@font-face{font-family:Outfit;font-weight:${w};font-display:swap;src:url(${fontUrl(w)}) format("woff2")}`).join('');
  const LOGO = () => new URL('assets/brand/shriram-credit-logo.png', location.href).href;
  PP.CSS = `
    *{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;font:16.5px/1.6 Outfit,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#18181a;background:#fbfaf7}
    a{color:#1d5bd6}.ribbon{position:sticky;top:0;z-index:9;background:#f8c018;color:#18181a;font:500 12px/1 Outfit,sans-serif;text-align:center;padding:7px 10px;letter-spacing:.02em}
    header.site{background:#fff;display:flex;align-items:center;gap:26px;padding:12px 5vw;border-bottom:1px solid #ece9e1}.logo img{display:block;height:38px}
    header.site nav{display:flex;gap:20px;font-size:14px;color:#3a3a3c;flex-wrap:wrap}.login{margin-left:auto;background:#18181a;color:#fff;border-radius:999px;padding:7px 16px;font-size:13px;font-weight:600}
    .wrap{max-width:1200px;margin:0 auto;padding:0 5vw}
    h1,h2,h3,h4,h5{letter-spacing:-.015em;line-height:1.18;margin:0 0 10px}h1{font-size:clamp(30px,4.4vw,52px);font-weight:600}h2{font-size:clamp(24px,3vw,36px);font-weight:600}h3{font-size:22px;font-weight:600;margin-top:22px}h4{font-size:18px;font-weight:600}h5{font-size:16.5px;font-weight:600;margin:0 0 4px}
    p{margin:0 0 12px}.lead{font-size:18px;color:#4a4a4f}.small,small{font-size:13.5px;color:#69624f}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
    mark{background:none;color:#b28400;font-weight:600}.dark mark{color:#f8c018}
    .btn{display:inline-block;background:#f8c018;color:#18181a;border-radius:999px;padding:11px 22px;font-weight:600;text-decoration:none;font-size:15px;margin:4px 8px 4px 0}.btn.ghost{background:transparent;border:1.5px solid currentColor;color:inherit}
    .lnk{font-weight:600;text-decoration:none}.lnk::after{content:" →"}
    .hero{background:#18181a radial-gradient(rgba(255,255,255,.07) 1px,transparent 1.2px) 0 0/18px 18px;color:#fbfaf7;padding:30px 5vw 64px;text-align:center}.hero .lead,.hero .sub{color:#d6d0c0}.hero a.lnk{color:#8db8e8}
    .hubcards{display:grid;gap:12px}.hubcards>.small{color:#a39c8b}.hubcards .side{color:#18181a}.hubcards .side a.lnk{color:#1d5fa8}
    .hero.horizon{background:linear-gradient(180deg,#1d1b2e 0%,#3b2f4a 45%,#b8645a 82%,#e8a55e 100%);min-height:520px;display:flex;align-items:center}.hz{margin-top:18px;color:rgba(255,255,255,.75)}
    .crumbs{font-size:13px;color:#a39c8b;margin:0 0 22px}.crumbs a{color:#a39c8b;text-decoration:none}.crumbs i{font-style:normal;opacity:.6;margin:0 2px}
    .hero-in{max-width:980px;margin:0 auto;display:grid;gap:34px;width:100%}.hero.split .hero-in{max-width:1200px;grid-template-columns:1.15fr .85fr;align-items:center;text-align:left}
    .sub{font-size:20px;font-weight:500}.claims{list-style:none;padding:0;margin:10px auto 16px;max-width:620px;border-top:1px solid #3f3f45;text-align:left}.claims li{padding:9px 0;border-bottom:1px solid #3f3f45;font-size:15px}.claims li::before{content:"✓ ";color:#f8c018;font-weight:700}
    .stats{display:flex;gap:12px;flex-wrap:wrap;margin:6px 0 18px;justify-content:center}.hero.split .stats{justify-content:flex-start}.stats>div{flex:1;min-width:120px;max-width:220px;background:rgba(255,255,255,.06);border:1px solid #3f3f45;border-radius:16px;padding:12px 16px}.stats b{display:block;font-size:24px}.stats span{font-size:13.5px;color:#d6d0c0}.stats .ours{border-color:#f8c018;box-shadow:inset 0 0 0 1px #f8c018}
    .acts{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:10px}.hero.split .acts{justify-content:flex-start}.hero .mform{margin:10px auto 0}.hero.split .mform{margin-left:0}.hero .btn.ghost{color:#fbfaf7}
    .mform,.applyform{display:flex;gap:8px;background:#fff;border-radius:999px;padding:6px;max-width:460px;border:1px solid #ece6d8;flex-wrap:wrap;text-align:left}.mform span,.applyform span{flex:1;color:#8e8e93;padding:9px 14px;font-size:15px;min-width:140px}.mform .btn,.applyform .btn{margin:0}
    .status{display:inline-block;background:#18181a;color:#f8c018;border-radius:999px;padding:8px 16px;font-weight:600}
    .ph{border-radius:28px;background:repeating-linear-gradient(45deg,#efe9da 0 12px,#f6f1e4 12px 24px);min-height:220px;display:grid;place-items:center;color:#69624f;font-size:13px;text-align:center;padding:16px}.ph.circle{border-radius:50%;aspect-ratio:1}.ph.arch{border-radius:200px 200px 24px 24px}.hero-ph{min-height:340px}
    .leadform{background:#fff;color:#18181a;border:1px solid #ece6d8;border-radius:24px;padding:22px;display:grid;gap:10px;text-align:left}.leadform span{border:1px solid #e6e6e6;border-radius:12px;padding:10px 12px;color:#8e8e93}
    .hubcards{display:grid;gap:12px}.side{border-radius:22px;padding:20px;background:#e3efe5}.side.dont{background:#f8f2f1}.side h4{margin-bottom:8px}.side p{font-size:15px}.tag{background:#18181a;color:#f8c018;border-radius:999px;padding:2px 8px;font-size:11.5px;vertical-align:middle}
    .rail{position:sticky;top:27px;z-index:5;display:flex;gap:6px;overflow:auto;padding:10px 5vw;background:rgba(251,250,247,.92);backdrop-filter:blur(8px);border-bottom:1px solid #ece9e1}.rail a{white-space:nowrap;font-size:13px;color:#3a3a3c;text-decoration:none;border:1px solid #e9e5da;border-radius:999px;padding:5px 12px;background:#fff}
    .band{padding:56px 5vw}.band .in{max-width:1200px;margin:0 auto}.band.light+.band.light{border-top:1px solid #ece9e1}.band.dark{background:#18181a;color:#fbfaf7}.band.dark .lead,.band.dark .small,.band.dark small{color:#d6d0c0}.band.dark a{color:#8db8e8}
    .band.split .in{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:44px}.band.textonly .in{max-width:780px;text-align:center}
    .head{margin-bottom:22px}.head .aside{margin-top:16px}.spark{color:#f8c018}
    .blk{margin:0 0 18px}.blk:last-child{margin-bottom:0}.part{margin:26px 0 0}.part .tab{display:inline-block;background:#fff0c2;color:#8a6d00;border-radius:999px;padding:2px 10px;font-weight:600;margin-bottom:6px}.dark .part .tab{background:#3f3f45;color:#f8c018}
    .prose.panel,.panel{background:rgba(255,255,255,.72);border:1px solid #ece6d8;border-radius:22px;padding:20px 22px}.dark .prose.panel,.dark .panel{background:#232327;border-color:#3f3f45}.prose.cols{columns:2;column-gap:36px}.prose.narrow{max-width:720px}.prose.caution{background:#f8f2f1;border-left:4px solid #b9433a;border-radius:12px;padding:14px 18px}.dark .prose.caution{background:#2b1d1b}.prose .foot{font-size:13.5px;color:#69624f}.opener{font-weight:500}
    .note{background:#fff;border:1px solid #ece6d8;border-radius:16px;padding:12px 16px;font-size:15px}.note.callout{border-color:#f8c018;background:#fff8e0}.dark .note{background:#232327;border-color:#3f3f45}
    .summary{font-size:17px}.star{color:#f8c018;margin-right:8px}.statement{font-size:clamp(20px,2.4vw,28px);font-weight:500;border-top:3px solid #f8c018;padding-top:14px;max-width:900px}
    .formula{background:#f4f2ec;border-radius:14px;padding:12px 16px;font-variant-numeric:tabular-nums}.dark .formula{background:#232327}
    ul.tick,ul.bullet,ul.rule{list-style:none;padding:0;margin:0 0 12px}ul.tick li,ul.bullet li{padding:4px 0 4px 26px;position:relative}ul.tick li::before{content:"✓";position:absolute;left:0;color:#2b7a52;font-weight:700}.dark ul.tick li::before{color:#6cc496}ul.bullet li::before{content:"•";position:absolute;left:6px;color:#b28400}ul.rule li{padding:10px 0;border-bottom:1px solid #e9e5da}ul.tick li b,ul.bullet li b{display:block}ul.tick li span,ul.bullet li span{display:block;font-size:15px;opacity:.85}
    .chips{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 10px}.chip{border:1px solid #e9e5da;background:#fff;border-radius:999px;padding:5px 12px;font-size:14px}.dark .chip{background:#232327;border-color:#3f3f45}
    .tablewrap{overflow:auto;border-radius:16px;border:1px solid #ece6d8;background:#fff}.dark .tablewrap{background:#232327;border-color:#3f3f45}table{border-collapse:collapse;width:100%;font-size:15px}caption{text-align:left;font-size:12.5px;color:#69624f;padding:8px 14px}th,td{text-align:left;padding:10px 14px;border-top:1px solid #ece9e1;vertical-align:top}.dark th,.dark td{border-color:#3f3f45}thead th{background:#f4f2ec;font-weight:600}.dark thead th{background:#2e2e33}td.ours,th.ours{background:#fff8e0}.dark td.ours,.dark th.ours{background:#3a3214}td small{display:block;color:#69624f}
    .ledger{border-top:1px solid #e9e5da}.lr{display:grid;grid-template-columns:auto minmax(140px,.7fr) 1.3fr;gap:14px;padding:11px 0;border-bottom:1px solid #e9e5da;align-items:baseline}.lr.head{font-size:12.5px;color:#69624f;text-transform:uppercase;letter-spacing:.04em}.lr.head span:first-child{grid-column:2}.term{font-weight:600}.ledger.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;border:0}.ledger.grid .lr{display:block;border:1px solid #ece6d8;border-radius:16px;padding:14px;background:#fff}.ledger.figs .term{font-size:24px}.ledger.charcoal{background:#18181a;color:#fbfaf7;border-radius:20px;padding:6px 18px}.dark .lr{border-color:#3f3f45}
    .ic{display:inline-block;width:18px;height:18px;border-radius:6px;background:#f8c018;opacity:.75;margin-right:8px;vertical-align:-3px}
    .figures{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}.fig b{display:block;font-size:30px;font-weight:600}.fig span{font-size:14px;color:#69624f}.dark .fig span{color:#d6d0c0}
    .columns{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:22px}
    .rowsb .rw{display:grid;grid-template-columns:auto minmax(140px,.6fr) 1.4fr;gap:12px;padding:12px 0;border-bottom:1px solid #e9e5da}.dark .rowsb .rw{border-color:#3f3f45}
    .ticker{display:flex;gap:10px;overflow:hidden;white-space:nowrap;mask-image:linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent)}.ticker span{border:1px solid #e9e5da;border-radius:999px;padding:6px 14px;background:#fff;font-size:14px}
    .chain{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.chain span{background:#fff;border:1px solid #ece6d8;border-radius:999px;padding:6px 14px}.chain i{font-style:normal;color:#b28400}
    .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px}.cards .card,.offer .card,.sums .card{background:rgba(255,255,255,.8);border:1px solid #ece6d8;border-radius:20px;padding:18px}.dark .cards .card,.dark .sums .card{background:#232327;border-color:#3f3f45}.cards.rows{grid-template-columns:1fr 1fr;gap:0 28px}.cards.rows .card{background:none;border:0;border-bottom:1px solid #e9e5da;border-radius:0;padding:14px 0}.cards.open .card{background:none;border:0;padding:6px 0}
    .offer{display:grid;grid-template-columns:1.2fr 1fr 1fr;gap:14px}.offer .card.dark{background:#18181a;color:#fbfaf7;grid-row:span 2}
    .pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}
    .dodont{display:grid;grid-template-columns:1fr 1fr;gap:16px}.dodont .side{color:#18181a}.pt{padding:8px 0;border-top:1px solid rgba(0,0,0,.08)}.pt b{display:block}
    .panels{display:grid;grid-template-columns:1fr 1fr;gap:16px}.panels .wide{grid-column:1/-1}
    .switch .tabs{display:inline-flex;gap:4px;background:#f4f2ec;border-radius:999px;padding:4px;margin-bottom:14px;flex-wrap:wrap}.switch .tabs span{padding:6px 14px;border-radius:999px;font-size:14px}.switch .tabs .on{background:#fff;font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.08)}.dark .switch .tabs{background:#2e2e33}.dark .switch .tabs .on{background:#3f3f45}
    details{background:#fff;border:1px solid #ece6d8;border-radius:14px;padding:12px 16px;margin:0 0 8px}.dark details{background:#232327;border-color:#3f3f45}summary{font-weight:600;cursor:pointer}details>p,details>div{margin-top:8px}
    .steps ol{list-style:none;padding:0;margin:0;display:grid;gap:12px;counter-reset:s}.steps li{position:relative;padding-left:34px}.steps li .dot{position:absolute;left:6px;top:7px;width:12px;height:12px;border-radius:50%;background:#f8c018}.steps.large li .dot{width:16px;height:16px}.steps li .ic{position:absolute;left:0;top:3px}.steps li b{display:block}.steps li span{display:block}
    .stepper .names{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}.stepper .names span{border:1px solid #e9e5da;border-radius:999px;padding:5px 12px;font-size:14px}.stepper .names .on{background:#18181a;color:#fff}.stepper .pane{background:#fff;border:1px solid #ece6d8;border-radius:20px;padding:22px;font-size:18px;margin-bottom:10px}
    .pathb{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:18px}.pathb small{display:block;color:#b28400;font-weight:600}.pathb .tk{color:#b28400;font-weight:700}.pathb b{display:block}
    .timeline{border-left:2px solid #f8c018;padding-left:20px;display:grid;gap:14px}.stop{position:relative}.stop::before{content:"";position:absolute;left:-27px;top:7px;width:12px;height:12px;border-radius:50%;background:#f8c018}
    .sums{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}.sum{background:#f4f2ec;border-radius:12px;padding:10px 12px;margin:8px 0;font-variant-numeric:tabular-nums}.dark .sum{background:#2e2e33}
    .meter .whole{font-weight:600;margin-bottom:10px}.bar{margin-bottom:14px}.track{height:12px;border-radius:999px;background:#e9e5da;overflow:hidden;display:flex}.track i{display:block;height:100%;background:#f8c018}.stackb .track{height:22px}.track i.free{background:#6cc496}.track i.rest{background:#d6d0c0}.keys{display:flex;gap:14px;flex-wrap:wrap;font-size:14px;margin-top:8px}
    .verdicts{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}.vd{border-radius:16px;padding:14px;background:#e3efe5}.vd.no{background:#f8f2f1}.vd b,.vd small{display:block}.vd{color:#18181a}
    .risks{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px;margin-bottom:14px}.risk{background:rgba(255,255,255,.8);border:1px solid #ece6d8;border-radius:18px;padding:16px}.dark .risk{background:#232327;border-color:#3f3f45}.risk.good{border-color:#6cc496}.tb b{display:block;margin-bottom:4px}.tip{margin-top:10px;padding-top:10px;border-top:1px dashed #d6d0c0}
    .calc{border:2px dashed #d6d0c0;border-radius:22px;padding:22px;display:grid;gap:8px;background:rgba(255,255,255,.6)}.dark .calc{background:#232327;border-color:#3f3f45}
    .faq details.over{opacity:.55}.contact{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}.contact small{display:block}
    .ctarow{text-align:center;margin-top:8px}.ctarow.start{text-align:left}
    .review .rv{display:block;margin-bottom:8px;color:#8a6d00}.unknown{border:1px dashed #b9433a;color:#b9433a;border-radius:12px;padding:10px 14px}
    .see{margin-top:18px}.sub{margin-top:26px}.footnote{max-width:1200px;margin:0 auto;padding:22px 5vw;font-size:13px;color:#69624f}
    footer.site{background:#18181a;color:#a39c8b;font-size:13px;padding:24px 5vw}footer b{color:#fff}
    [data-pb].pb-sel{outline:2px solid #1d5bd6;outline-offset:4px;border-radius:10px}.live [data-pb]{cursor:pointer}.live [data-pb]:hover{outline:1px dashed rgba(29,91,214,.55);outline-offset:3px}
    @media(max-width:820px){.hero.split .hero-in,.band.split .in,.dodont,.panels,.offer,.cards.rows{grid-template-columns:1fr}.lr{grid-template-columns:auto 1fr}.lr .det{grid-column:2}.prose.cols{columns:1}header.site nav,.login{display:none}.band{padding:40px 5vw}}`;

  /* the whole preview document */
  PV.product = (it, label, { live = false } = {}) => {
    const page = it.page ? (P() ? P().compose(it) : it.page) : {};
    const title = (page.meta && page.meta.title) || page.name || 'Product page';
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <meta name="robots" content="noindex, nofollow"><title>${esc(title)}</title><style>${FONTS}${PP.CSS}</style></head><body class="${live ? 'live' : ''}">
      <div class="ribbon">PREVIEW · ${esc(label || '')} · Not public · A likeness of the website’s layout</div>
      <header class="site"><div class="logo"><img src="${LOGO()}" alt="Shriram Credit"></div><nav><span>Loan Against Securities ▾</span><span>Calculator ▾</span><span>Discover ▾</span><span>Become a Partner</span></nav><span class="login">Login</span></header>
      <main id="pp-main">${PP.body(page)}</main>
      <footer class="site"><b>Shriram Credit Company Limited</b><br>Shriram House, No.4, Burkit Road, T.Nagar, Chennai-600017</footer></body></html>`;
  };
  /* the page's main content only, for updating the live preview in place */
  PV.productMain = (it) => PP.body(it.page ? (P() ? P().compose(it) : it.page) : {});

  /* products in the shared preview window */
  const before = PV.render;
  PV.render = (it, label) => (it && it.type === 'product' ? PV.product(it, label) : before(it, label));
})(window.CMS);
