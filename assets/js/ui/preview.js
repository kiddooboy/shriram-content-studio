/* Shriram Credit CMS: preview renderer (CMS-011, CMS-048, CMS-055)
   Builds a website-like page for drafts. Shown only inside the CMS, marked noindex,
   rendered in a sandboxed frame with scripts disabled. */
(function (C) {
  'use strict';
  const U = C.util, S = C.store, R = C.rules, Z = C.sanitize;
  const PV = (C.preview = {});

  const esc = U.esc;
  const v = (s) => esc(R.renderVars(s || ''));
  const vHtml = (html) => R.renderVars(Z.html(html || ''));
  const img = (id, alt, cls = '') => {
    const url = S.mediaUrl(id);
    const m = S.media(id);
    if (!url) return '';
    return `<img class="${cls}" src="${esc(url)}" alt="${esc(alt != null && alt !== '' ? alt : (m && m.alt) || '')}">`;
  };
  const withMedia = (html) => html.replace(/<img data-media="([A-Z0-9-]+)"([^>]*)>/g, (m, id, rest) => {
    const url = S.mediaUrl(id);
    const md = S.media(id);
    const hasAlt = /\salt=/.test(rest);
    return url ? `<img src="${esc(url)}"${rest}${hasAlt ? '' : ` alt="${esc((md && md.alt) || '')}"`}>` : '';
  });

  const fontUrl = (w) => new URL(`assets/fonts/outfit-latin-${w}.woff2`, location.href).href;
  const FONTS = [400, 500, 600].map((w) => `@font-face{font-family:Outfit;font-weight:${w};font-display:swap;src:url(${fontUrl(w)}) format("woff2")}`).join('');
  const LOGO_URL = new URL('assets/brand/shriram-credit-logo.png', location.href).href;
  const CSS = `
    *{box-sizing:border-box} body{margin:0;font:17px/1.65 Outfit,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#18181a;background:#fbfaf7}
    a{color:#0b57d0} .ribbon{position:sticky;top:0;z-index:9;background:#f8c018;color:#1d1d1f;font:500 12px/1 Outfit,-apple-system,Segoe UI,sans-serif;text-align:center;padding:7px 10px;letter-spacing:.02em}
    header.site{background:#fff;color:#18181a;display:flex;align-items:center;gap:28px;padding:12px 5vw;border-bottom:1px solid #ece9e1}
    .logo{display:flex;align-items:center}.logo img{display:block;height:40px;width:auto}
    nav{display:flex;gap:22px;font-size:14px;color:#3a3a3c;flex-wrap:wrap} nav span{white-space:nowrap} .login{margin-left:auto;background:#18181a;color:#fff;border-radius:999px;padding:7px 16px;font-size:13px;font-weight:600}
    main{max-width:1120px;margin:0 auto;padding:28px 5vw 40px} .crumbs{font-size:13px;color:#6e6e73;margin-bottom:14px} .crumbs a{color:#6e6e73;text-decoration:none}
    article{max-width:760px;margin:0 auto} .cat{display:inline-block;font-size:12px;font-weight:600;color:#8a6d00;background:#fff3c4;border-radius:999px;padding:3px 10px;margin-bottom:12px}
    h1{font-size:clamp(28px,4.2vw,44px);line-height:1.12;letter-spacing:-.02em;margin:0 0 14px} h2{font-size:26px;letter-spacing:-.01em;margin:30px 0 10px;line-height:1.25} h3{font-size:20px;margin:22px 0 8px} h4{font-size:17px;margin:18px 0 6px}
    .lead{font-size:19px;color:#3a3a3c;margin:0 0 20px} .byline{display:flex;align-items:center;gap:12px;font-size:14px;color:#6e6e73;margin-bottom:22px}
    .av{width:40px;height:40px;border-radius:50%;background:#2c2c2e;color:#f8c018;display:grid;place-items:center;font-weight:700}
    .feat{width:100%;border-radius:18px;margin:6px 0 24px;display:block;aspect-ratio:16/9;object-fit:cover}
    .body img{max-width:100%;border-radius:12px} .body table{border-collapse:collapse;width:100%;margin:16px 0;font-size:15px} .body th,.body td{border:1px solid #ddd;padding:8px 10px;text-align:left} .body th{background:#f4efe3}
    blockquote{border-left:4px solid #f8c018;margin:18px 0;padding:6px 18px;background:#fff;border-radius:0 10px 10px 0}
    .bio{display:flex;gap:16px;background:#fff;border:1px solid #ece6d8;border-radius:18px;padding:20px;margin:34px 0 8px} .bio .av{width:56px;height:56px;font-size:20px;flex:none} .bio h4{margin:0 0 2px} .bio .t{font-size:14px;color:#6e6e73;margin-bottom:8px} .bio p{margin:0;font-size:15px} .bio .links{margin-top:8px;font-size:14px;display:flex;gap:14px;flex-wrap:wrap}
    .note{font-size:13px;background:#fff4e5;border:1px dashed #ff9f0a;color:#8a4b00;border-radius:12px;padding:10px 14px;margin:24px 0}
    .disc{font-size:12.5px;color:#6e6e73;border-top:1px solid #e5dfd2;margin-top:34px;padding-top:16px}
    .related{margin-top:28px} .related a{display:block;padding:10px 0;border-bottom:1px solid #eee;text-decoration:none;font-weight:500}
    .hero{position:relative;border-radius:26px;overflow:hidden;background:#1d1d1f;color:#fff;min-height:340px;display:flex;align-items:flex-end;margin-bottom:26px}
    .hero img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.75} .hero .in{position:relative;padding:40px;max-width:640px;background:linear-gradient(90deg,rgba(0,0,0,.55),transparent)}
    .hero h1{color:#fff} .hero p{color:rgba(255,255,255,.85);font-size:17px} .btn{display:inline-block;background:#f8c018;color:#18181a;border-radius:999px;padding:11px 20px;font-weight:600;text-decoration:none;font-size:15px}
    .form{display:flex;gap:8px;background:#fff;border-radius:999px;padding:6px;max-width:440px;margin-top:16px} .form span{flex:1;color:#8e8e93;padding:8px 14px;font-size:15px} .form .btn{flex:none;color:#18181a;padding:11px 18px}
    .stats{display:flex;gap:16px;flex-wrap:wrap;margin:0 0 30px} .stat{flex:1;min-width:150px;background:#fff;border-radius:18px;padding:18px 20px;border:1px solid #ece6d8} .stat b{display:block;font-size:24px;letter-spacing:-.02em} .stat span{color:#6e6e73;font-size:14px}
    section.blk{margin:0 0 34px} .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px} .card{background:#fff;border:1px solid #ece6d8;border-radius:20px;padding:22px} .card h3{margin-top:0}
    .steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:16px;counter-reset:s} .step{border-top:3px solid #f8c018;padding-top:12px} .step b{display:block;margin-bottom:4px} .step b::before{counter-increment:s;content:"Step " counter(s) " · ";color:#8a6d00;font-weight:600}
    .cmp{display:grid;grid-template-columns:1fr 1fr;gap:16px} .cmp>div{border-radius:20px;padding:22px;background:#18181a;color:#fff} .cmp>div:last-child{background:#2b1717} .cmp li{margin-bottom:6px}
    details{background:#fff;border:1px solid #ece6d8;border-radius:14px;padding:14px 18px;margin-bottom:10px} summary{font-weight:600;cursor:pointer}
    .cta{background:#18181a;color:#fff;border-radius:22px;padding:30px;display:flex;align-items:center;gap:20px;justify-content:space-between;flex-wrap:wrap} .cta h2{color:#fff;margin:0 0 4px}
    .embed{border:2px dashed #c7c7cc;border-radius:20px;padding:30px;text-align:center;color:#6e6e73;background:#fff}
    footer.site{background:#18181a;color:#aeaeb2;font-size:13px;padding:26px 5vw;margin-top:30px} footer b{color:#fff}
    @media(max-width:640px){header.site nav,.login{display:none}.cmp{grid-template-columns:1fr}.hero .in{padding:24px}h2{font-size:22px}}`;

  const shell = (title, inner, { label, desc }) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="robots" content="noindex, nofollow"><title>${esc(title)}</title>${desc ? `<meta name="description" content="${esc(desc)}">` : ''}<style>${FONTS}${CSS}</style></head><body>
    <div class="ribbon">PREVIEW · ${esc(label)} · Not public · Hidden from search engines</div>
    <header class="site"><div class="logo"><img src="${LOGO_URL}" alt="Shriram Credit"></div><nav><span>Loan Against Securities ▾</span><span>Calculator ▾</span><span>Discover ▾</span><span>Become a Partner</span></nav><span class="login">Login</span></header>
    <main>${inner}</main>
    <footer class="site"><b>Shriram Credit Company Limited</b><br>Shriram House, No.4, Burkit Road, T.Nagar, Chennai-600017 · ${v('{{toll_free}}')} · lassupport@shriramcredit.in</footer></body></html>`;

  const crumbs = (it) => {
    const parts = R.pathOf(it).split('/').filter(Boolean);
    const names = parts.map((p) => p.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
    return `<div class="crumbs"><a href="#">Home</a>${names.map((n) => ` › ${esc(n)}`).join('')}</div>`;
  };
  const disclaimerText = (id) => (S.state.settings.disclaimers.find((d) => d.id === id) || {}).text || '';

  PV.authorBio = (a, { internal = true } = {}) => {
    if (!a) return internal ? '<div class="note">No author selected.</div>' : '';
    if (!a.live) return internal ? `<div class="note">Author bio hidden: ${esc(a.fullName || 'this')} profile is not approved and published, so it will not appear on the website.</div>` : '';
    const snap = R.versionSnap(a, a.live.v) || a;
    const links = (snap.links || []).filter((l) => Z.isHttpUrl(l.url));
    return `<div class="bio"><div class="av">${esc(U.initials(snap.fullName))}</div><div><h4>${esc(snap.fullName)}</h4><div class="t">${esc(snap.title || '')}${snap.credentials ? ' · ' + esc(snap.credentials) : ''}</div><p>${esc(snap.bio)}</p>${links.length ? `<div class="links">${links.map((l) => `<a href="${esc(l.url)}" rel="noopener noreferrer" target="_blank">${esc(l.label || l.url)}</a>`).join('')}</div>` : ''}</div></div>`;
  };

  PV.article = (it, label) => {
    const a = S.author(it.authorId);
    const aSnap = a && a.live ? R.versionSnap(a, a.live.v) || a : a;
    const inner = `<article>${crumbs(it)}<span class="cat">${esc(S.categoryName(it.category))}</span>
      <h1>${v(it.title || 'Untitled article')}</h1>${it.summary ? `<p class="lead">${v(it.summary)}</p>` : ''}
      <div class="byline">${aSnap && a.live ? `<div class="av">${esc(U.initials(aSnap.fullName))}</div><div><b style="color:#1c1c1e">${esc(aSnap.fullName)}</b><br>${esc(aSnap.title || '')}</div>` : '<div>Shriram Credit</div>'}<div style="margin-left:auto">${U.fmtDate(it.live ? it.live.at : U.now())} · ${Math.max(1, Math.round(U.words(it.body) / 200))} min read</div></div>
      ${it.imageId ? img(it.imageId, it.imageAlt, 'feat') : ''}
      <div class="body">${withMedia(vHtml(it.body))}</div>
      ${(it.related || []).filter((l) => l.url).length ? `<div class="related"><h3>Related</h3>${it.related.filter((l) => l.url).map((l) => `<a href="${esc(Z.safeHref(l.url) || '#')}">${v(l.label || l.url)} →</a>`).join('')}</div>` : ''}
      ${PV.authorBio(a)}
      ${(it.disclaimers || []).map((d) => `<div class="disc">${esc(disclaimerText(d))}</div>`).join('')}</article>`;
    return shell(R.renderVars(it.seo.title || it.title), inner, { label, desc: R.renderVars(it.seo.description) });
  };

  const block = (b, it) => {
    const d = b.data || {};
    switch (b.type) {
      case 'breadcrumbs': return crumbs(it);
      case 'hero': return `<section class="hero">${d.imageId ? img(d.imageId, '') : ''}<div class="in"><h1>${v(d.heading || it.title)}</h1>${d.subheading ? `<p>${v(d.subheading)}</p>` : ''}${d.showForm ? '<div class="form"><span>+91 Mobile Number</span><span class="btn">Check Eligibility →</span></div>' : d.ctaLabel ? `<a class="btn" href="#">${v(d.ctaLabel)}</a>` : ''}</div></section>`;
      case 'stats': return `<div class="stats">${(d.items || []).map((x) => `<div class="stat"><b>${v(x.value)}</b><span>${v(x.label)}</span></div>`).join('')}</div>`;
      case 'text': return `<section class="blk">${d.heading ? `<h2>${v(d.heading)}</h2>` : ''}<div class="body">${vHtml(d.body)}</div></section>`;
      case 'cards': return `<section class="blk">${d.heading ? `<h2>${v(d.heading)}</h2>` : ''}${d.intro ? `<p>${v(d.intro)}</p>` : ''}<div class="cards">${(d.items || []).map((x) => `<div class="card"><h3>${v(x.title)}</h3><p>${v(x.text)}</p>${x.linkLabel ? `<a href="#">${v(x.linkLabel)} →</a>` : ''}</div>`).join('')}</div></section>`;
      case 'steps': return `<section class="blk">${d.heading ? `<h2>${v(d.heading)}</h2>` : ''}<div class="steps">${(d.items || []).map((x) => `<div class="step"><b>${v(x.title)}</b>${v(x.text)}</div>`).join('')}</div></section>`;
      case 'compare': {
        const li = (s) => String(s || '').split('\n').filter((x) => x.trim()).map((x) => `<li>${v(x)}</li>`).join('');
        return `<section class="blk">${d.heading ? `<h2>${v(d.heading)}</h2>` : ''}<div class="cmp"><div><h3>${v(d.leftTitle)}</h3><ul>${li(d.leftPoints)}</ul></div><div><h3>${v(d.rightTitle)}</h3><ul>${li(d.rightPoints)}</ul></div></div></section>`;
      }
      case 'faq': return `<section class="blk">${d.heading ? `<h2>${v(d.heading)}</h2>` : ''}${(d.items || []).map((x, i) => `<details ${i === 0 ? 'open' : ''}><summary>${v(x.q)}</summary><p>${v(x.a)}</p></details>`).join('')}</section>`;
      case 'table': {
        const rows = String(d.csv || '').split('\n').filter((x) => x.trim()).map((r) => r.split('|').map((c) => c.trim()));
        return `<section class="blk">${d.heading ? `<h2>${v(d.heading)}</h2>` : ''}<div class="body"><table>${rows.map((r, i) => `<tr>${r.map((c) => (i === 0 ? `<th>${v(c)}</th>` : `<td>${v(c)}</td>`)).join('')}</tr>`).join('')}</table></div></section>`;
      }
      case 'cta': return `<section class="blk cta"><div><h2>${v(d.heading)}</h2><div>${v(d.text)}</div></div>${d.buttonLabel ? `<a class="btn" href="#">${v(d.buttonLabel)}</a>` : ''}</section>`;
      case 'links': return `<section class="blk related">${d.heading ? `<h2>${v(d.heading)}</h2>` : ''}${(d.items || []).map((x) => `<a href="#">${v(x.label || x.url)} →</a>`).join('')}</section>`;
      case 'embed': return `<section class="blk embed"><b>${esc(d.component || 'Component')}</b><br>Approved component. It is built and maintained by the development team and shown here as a placeholder.</section>`;
      case 'disclaimer': return `<div class="disc">${esc(disclaimerText(d.variant || 'standard'))}</div>`;
      default: return '';
    }
  };
  PV.page = (it, label) => shell(R.renderVars(it.seo.title || it.title), (it.blocks || []).map((b) => block(b, it)).join(''), { label, desc: R.renderVars(it.seo.description) });
  PV.render = (it, label) => (it.type === 'article' ? PV.article(it, label) : PV.page(it, label));

  /* Preview window with device switcher (desktop / tablet / mobile) */
  PV.open = (it, { device = 'desktop', label } = {}) => {
    const lbl = label || `${R.statusLabel(it.status)} · v${it.v || 0}`;
    const widths = { desktop: '100%', tablet: '820px', mobile: '390px' };
    const m = C.ui.modal({
      title: null, width: 1400, className: 'full',
      body: `<div class="preview-bar">
          <div class="seg" id="pv-dev">${[['desktop', 'monitor', 'Desktop'], ['tablet', 'tablet', 'Tablet'], ['mobile', 'phone', 'Mobile']].map(([k, i, l]) => `<button data-d="${k}" class="${k === device ? 'on' : ''}">${C.ui.icon(i, 'sm')}${l}</button>`).join('')}</div>
          <div class="small muted" style="margin-left:6px">${U.esc(R.pathOf(it))} · noindex · visible to signed-in CMS users only</div>
          <span class="grow"></span>
          <button class="btn btn-sm" id="pv-link">${C.ui.icon('link', 'sm')}Copy preview link</button>
          <button class="icon-btn" data-close aria-label="Close preview">${C.ui.icon('x')}</button>
        </div>
        <div class="preview-stage ${device}" id="pv-stage"><iframe title="Preview" sandbox="allow-same-origin" style="width:${widths[device]}"></iframe></div>`,
      onOpen: (el, close) => {
        const frame = el.querySelector('iframe');
        frame.srcdoc = PV.render(it, lbl);
        el.querySelector('[data-close]').onclick = close;
        el.querySelectorAll('#pv-dev button').forEach((b) => {
          b.onclick = () => {
            el.querySelectorAll('#pv-dev button').forEach((x) => x.classList.toggle('on', x === b));
            const st = el.querySelector('#pv-stage');
            st.className = 'preview-stage ' + b.dataset.d;
            frame.style.width = widths[b.dataset.d];
          };
        });
        el.querySelector('#pv-link').onclick = () => PV.copyLink(it);
      },
    });
    return m;
  };
  PV.copyLink = (it) => {
    const hrs = S.state.settings.previewHours;
    const exp = new Date(Date.now() + hrs * 3600000);
    const url = `${location.origin === 'null' ? '' : location.origin}/preview/${it.id || 'new'}?token=${U.rand(10).toLowerCase()}${U.rand(10).toLowerCase()}&expires=${exp.toISOString().slice(0, 16)}Z`;
    const done = () => C.ui.toast(`Preview link copied. Works for signed-in users and expires in ${hrs} hours.`, 'ok', 4200);
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(done, done);
    else done();
    S.log('Created preview link', R.target(it), `Expires ${U.fmtDateTime(exp.toISOString())}`);
    S.save();
  };
})(window.CMS);
