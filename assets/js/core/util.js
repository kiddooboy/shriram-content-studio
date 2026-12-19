/* Shriram Credit CMS: shared helpers (no dependencies) */
window.CMS = window.CMS || {};
(function (C) {
  'use strict';
  const U = (C.util = {});

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  U.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
  U.$ = (sel, root = document) => root.querySelector(sel);
  U.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  U.now = () => new Date().toISOString();
  U.clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  U.rand = (n = 6) => Math.random().toString(36).slice(2, 2 + n).toUpperCase().padEnd(n, '0');
  U.pad = (n, w = 4) => String(n).padStart(w, '0');
  U.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  U.plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
  U.daysFromNow = (d, h = 0) => new Date(Date.now() + d * 86400000 + h * 3600000).toISOString();

  U.get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
  U.set = (obj, path, val) => {
    const keys = path.split('.');
    let o = obj;
    keys.slice(0, -1).forEach((k) => { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; });
    o[keys[keys.length - 1]] = val;
  };

  /* ---- dates (shown in the CMS timezone, IST by default) ---- */
  const TZ = () => (C.store && C.store.state && C.store.state.settings && C.store.state.settings.timezone) || 'Asia/Kolkata';
  const fmt = (iso, opts) => {
    if (!iso) return '—';
    try { return new Intl.DateTimeFormat('en-IN', { timeZone: TZ(), ...opts }).format(new Date(iso)); } catch (e) { return iso; }
  };
  U.fmtDate = (iso) => fmt(iso, { day: 'numeric', month: 'short', year: 'numeric' });
  U.fmtTime = (iso) => fmt(iso, { hour: 'numeric', minute: '2-digit', hour12: true });
  U.fmtDateTime = (iso) => (iso ? `${U.fmtDate(iso)}, ${U.fmtTime(iso)}` : '—');
  U.tzLabel = () => (TZ() === 'Asia/Kolkata' ? 'IST' : TZ());
  U.rel = (iso) => {
    if (!iso) return '—';
    const d = (Date.now() - new Date(iso).getTime()) / 1000;
    const fut = d < 0;
    const a = Math.abs(d);
    const f = (n, u) => (fut ? `in ${n} ${u}${n === 1 ? '' : 's'}` : `${n} ${u}${n === 1 ? '' : 's'} ago`);
    if (a < 45) return fut ? 'in a moment' : 'just now';
    if (a < 3600) return f(Math.round(a / 60), 'min');
    if (a < 86400) return f(Math.round(a / 3600), 'hour');
    if (a < 86400 * 7) return f(Math.round(a / 86400), 'day');
    return U.fmtDate(iso);
  };
  U.tzOffset = (date, tz) => {
    const p = {};
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(date).forEach((x) => { p[x.type] = x.value; });
    const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
    return Math.round((asUTC - date.getTime()) / 60000);
  };
  /* value for <input type="datetime-local"> in the CMS timezone */
  U.toLocalInput = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return new Date(d.getTime() + U.tzOffset(d, TZ()) * 60000).toISOString().slice(0, 16);
  };
  U.fromLocalInput = (val) => {
    if (!val) return null;
    const guess = new Date(val + ':00Z');
    if (isNaN(guess)) return null;
    return new Date(guess.getTime() - U.tzOffset(guess, TZ()) * 60000).toISOString();
  };

  /* ---- text ---- */
  U.slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
  U.plain = (html) => {
    const d = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html');
    return (d.body.textContent || '').replace(/\s+/g, ' ').trim();
  };
  U.words = (html) => { const t = U.plain(html); return t ? t.split(' ').length : 0; };
  U.truncate = (s, n) => (String(s || '').length > n ? String(s).slice(0, n - 1).trimEnd() + '…' : String(s || ''));
  U.initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  U.bytes = (n) => {
    if (!n && n !== 0) return '—';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
  };
  U.hue = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
  U.debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  /* ---- CSV ---- */
  U.csvParse = (text) => {
    text = String(text || '').replace(/^﻿/, '');
    const rows = [];
    let row = [], field = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  };
  /* Values that start with = + - @ are prefixed so Excel does not run them as formulas. */
  U.csvStringify = (rows) => '﻿' + rows.map((r) => r.map((v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',')).join('\r\n');
  U.download = (filename, content, mime = 'text/csv;charset=utf-8') => {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };

  /* ---- Excel (.xlsx) reader: reads the first worksheet using the browser's built-in unzip ---- */
  U.readXlsx = async (file) => {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot read .xlsx files. Save the sheet as CSV and upload that instead.');
    const buf = new Uint8Array(await file.arrayBuffer());
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('This file is not a valid .xlsx workbook.');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const entries = {};
    const dec = new TextDecoder();
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      const off = dv.getUint32(p + 42, true);
      entries[dec.decode(buf.subarray(p + 46, p + 46 + nlen))] = { method, csize, off };
      p += 46 + nlen + elen + clen;
    }
    const read = async (name) => {
      const e = entries[name];
      if (!e) return null;
      const start = e.off + 30 + dv.getUint16(e.off + 26, true) + dv.getUint16(e.off + 28, true);
      const data = buf.subarray(start, start + e.csize);
      if (e.method === 0) return dec.decode(data);
      if (e.method !== 8) throw new Error('Unsupported compression inside the .xlsx file.');
      return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    };
    const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
    const shared = [];
    const ss = await read('xl/sharedStrings.xml');
    if (ss) xml(ss).querySelectorAll('si').forEach((si) => {
      shared.push(Array.from(si.getElementsByTagName('t')).filter((t) => !t.closest('rPh')).map((t) => t.textContent).join(''));
    });
    const sheets = Object.keys(entries).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))
      .sort((a, b) => parseInt(a.match(/(\d+)\.xml$/)[1], 10) - parseInt(b.match(/(\d+)\.xml$/)[1], 10));
    if (!sheets.length) throw new Error('No worksheet found in the workbook.');
    const sheet = xml(await read(sheets[0]));
    const colIdx = (letters) => letters.split('').reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0) - 1;
    const rows = [];
    sheet.querySelectorAll('sheetData > row').forEach((r) => {
      const out = [];
      r.querySelectorAll('c').forEach((c, i) => {
        const ref = (c.getAttribute('r') || '').replace(/\d+/g, '');
        const col = ref ? colIdx(ref) : i;
        const t = c.getAttribute('t');
        const v = c.querySelector('v');
        let val = '';
        if (t === 's') val = shared[+(v ? v.textContent : 0)] ?? '';
        else if (t === 'inlineStr') val = Array.from(c.getElementsByTagName('t')).map((x) => x.textContent).join('');
        else if (t === 'b') val = v && v.textContent === '1' ? 'TRUE' : 'FALSE';
        else val = v ? v.textContent : '';
        out[col] = val;
      });
      const idx = (+r.getAttribute('r') || rows.length + 1) - 1;
      rows[idx] = Array.from(out, (x) => (x == null ? '' : String(x)));
    });
    return Array.from(rows, (x) => x || []);
  };

  /* ---- images ---- */
  U.imageSize = (url) => new Promise((res) => {
    const img = new Image();
    img.onload = () => res({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => res({ width: null, height: null });
    img.src = url;
  });
})(window.CMS);
