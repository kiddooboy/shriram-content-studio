/* Shriram Credit CMS: content safety (CMS-006, CMS-010, CMS-022, CMS-057)
   Everything pasted, typed in HTML mode or bulk-uploaded passes through here.
   Allow-list only: anything not listed is removed. */
(function (C) {
  'use strict';
  const S = (C.sanitize = {});

  const ALLOWED = {
    p: [], br: [], h2: [], h3: [], h4: [], strong: [], em: [], u: [], s: [], sub: [], sup: [],
    ul: [], ol: [], li: [], dl: [], dt: [], dd: [], blockquote: [], hr: [], code: [],
    a: ['href', 'title', 'target'],
    img: ['src', 'alt', 'width', 'height', 'data-media'],
    table: [], thead: [], tbody: [], tfoot: [], tr: [], caption: [],
    th: ['colspan', 'rowspan', 'scope'], td: ['colspan', 'rowspan'],
    span: ['data-var'], figure: [], figcaption: [],
  };
  /* H1 is reserved for the page title (CMS-030), so pasted H1s become H2. */
  const RENAME = { b: 'strong', i: 'em', h1: 'h2', h5: 'h4', h6: 'h4', div: 'p', section: 'p', article: 'p' };
  const DROP = new Set(['script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'link', 'meta', 'base', 'form', 'input',
    'button', 'select', 'textarea', 'option', 'svg', 'math', 'template', 'noscript', 'canvas', 'video', 'audio', 'source', 'track',
    'applet', 'title', 'head', 'xml', 'o:p']);

  S.safeHref = (v) => {
    const s = String(v || '').trim();
    if (!s) return null;
    if (/^(https?:|mailto:|tel:)/i.test(s)) return s;
    if (/^[/#]/.test(s) && !s.startsWith('//')) return s;
    return null;
  };
  S.safeSrc = (v) => (/^https?:\/\//i.test(String(v || '').trim()) ? String(v).trim() : null);

  S.html = (dirty) => {
    const doc = new DOMParser().parseFromString('<!doctype html><body>' + String(dirty || '') + '</body>', 'text/html');
    const clean = (node) => {
      Array.from(node.childNodes).forEach((child) => {
        if (child.nodeType === 3) return;
        if (child.nodeType !== 1) { child.remove(); return; }
        let tag = child.tagName.toLowerCase();
        if (DROP.has(tag)) { child.remove(); return; }
        if (RENAME[tag]) {
          const n = doc.createElement(RENAME[tag]);
          while (child.firstChild) n.appendChild(child.firstChild);
          child.replaceWith(n);
          child = n;
          tag = RENAME[tag];
        }
        if (!ALLOWED[tag] || (tag === 'span' && !child.hasAttribute('data-var'))) {
          clean(child);
          const frag = doc.createDocumentFragment();
          while (child.firstChild) frag.appendChild(child.firstChild);
          child.replaceWith(frag);
          return;
        }
        Array.from(child.attributes).forEach((a) => { if (!ALLOWED[tag].includes(a.name.toLowerCase())) child.removeAttribute(a.name); });
        if (tag === 'a') {
          const h = S.safeHref(child.getAttribute('href'));
          if (h) child.setAttribute('href', h); else child.removeAttribute('href');
          if (child.getAttribute('target') === '_blank') child.setAttribute('rel', 'noopener noreferrer');
          else child.removeAttribute('target');
        }
        if (tag === 'img') {
          if (child.hasAttribute('data-media')) {
            child.setAttribute('data-media', child.getAttribute('data-media').replace(/[^A-Z0-9-]/gi, ''));
            child.removeAttribute('src');
          } else if (!S.safeSrc(child.getAttribute('src'))) { child.remove(); return; }
        }
        if (tag === 'span') {
          const k = (child.getAttribute('data-var') || '').replace(/[^a-z0-9_]/gi, '').toLowerCase();
          child.setAttribute('data-var', k);
          child.textContent = '{{' + k + '}}';
          return;
        }
        clean(child);
      });
    };
    clean(doc.body);
    return doc.body.innerHTML
      .replace(/<p>(\s|&nbsp;|<br>)*<\/p>/g, '')
      .replace(/ /g, ' ')
      .trim();
  };

  /* Quick test used by bulk upload checks, before anything is created. */
  S.hasUnsafe = (s) => /<\s*\/?\s*(script|iframe|object|embed|style|link|meta|form|svg|base)\b|\son[a-z]+\s*=|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|expression\s*\(/i.test(String(s || ''));

  S.isHttpUrl = (u) => {
    try { const x = new URL(String(u).trim()); return (x.protocol === 'https:' || x.protocol === 'http:') && x.hostname.includes('.'); } catch (e) { return false; }
  };
  /* Test-site addresses must never reach the live site (CMS-031). */
  S.isTestUrl = (u) => /(^|\/\/|\.)(uat\w*|staging|stage|dev|test|qa|preprod)[.-]|localhost|127\.0\.0\.1/i.test(String(u || ''));
})(window.CMS);
