/* Content Studio: sends email (sign-in codes, requests to join, decisions) through an SMTP
   account. No packages: a small SMTP client on Node's own tls/net.

   Set up with environment variables:
     SMTP_USER   the account that sends, e.g. a Gmail address
     SMTP_PASS   its password; for Gmail an App Password (Google account → Security → App passwords)
     SMTP_HOST   default smtp.gmail.com
     SMTP_PORT   default 465 (TLS from the start); 587 uses STARTTLS
     MAIL_FROM_NAME  default "Shriram Credit Content Studio"
   Gmail sends only as the signed-in account, so the From address is SMTP_USER. */
'use strict';
const tls = require('node:tls');
const net = require('node:net');
const os = require('node:os');
const crypto = require('node:crypto');

const EMAIL_RE = /^[^@\s<>"(),;:\\[\]]+@[^@\s<>"(),;:\\[\]]+\.[a-z]{2,}$/i;
const oneLine = (s) => String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').trim();

function config(env = process.env) {
  const c = {
    host: env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(env.SMTP_PORT || 465),
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    fromName: env.MAIL_FROM_NAME || 'Shriram Credit Content Studio',
    from: env.MAIL_FROM || env.SMTP_USER || '',
  };
  c.secure = env.SMTP_SECURE ? env.SMTP_SECURE !== '0' : c.port === 465;
  // a server on this computer may skip the password (tests use one)
  const local = /^(127\.0\.0\.1|localhost)$/.test(c.host);
  c.configured = EMAIL_RE.test(c.from) && (local || (!!c.user && !!c.pass));
  return c;
}

/* RFC 2047 for a header that isn't plain ASCII */
const encWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);
const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n');

function build({ from, fromName, to, subject, text, html, replyTo }) {
  const boundary = 'cs-' + crypto.randomBytes(12).toString('hex');
  const domain = from.split('@')[1];
  const lines = [
    `From: ${encWord(`"${oneLine(fromName).replace(/"/g, '')}"`)} <${from}>`,
    `To: ${to.join(', ')}`,
    ...(replyTo ? [`Reply-To: ${replyTo}`] : []),
    `Subject: ${encWord(oneLine(subject))}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomBytes(12).toString('hex')}@${domain}>`,
    'MIME-Version: 1.0',
    'Auto-Submitted: auto-generated',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(text),
    `--${boundary}`,
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(html),
    `--${boundary}--`,
    '',
  ];
  return lines.join('\r\n');
}

/* Talks to the SMTP server: one reply per command, replies may span lines ("250-..." then "250 ..."). */
function session(socket, timeoutMs) {
  let buf = '';
  let waiting = null;
  let failed = null;
  const lines = [];
  const flush = () => {
    if (!waiting) return;
    if (failed) { const w = waiting; waiting = null; w.reject(failed); return; }
    const i = lines.findIndex((l) => /^\d{3}(?: |$)/.test(l));
    if (i < 0) return;
    const reply = lines.splice(0, i + 1);
    const w = waiting; waiting = null;
    w.resolve({ code: Number(reply[i].slice(0, 3)), text: reply.join('\n') });
  };
  const onData = (d) => {
    buf += d.toString('utf8');
    let n;
    while ((n = buf.indexOf('\n')) >= 0) { lines.push(buf.slice(0, n).replace(/\r$/, '')); buf = buf.slice(n + 1); }
    flush();
  };
  const onError = (e) => { failed = failed || e; flush(); };
  const onClose = () => { failed = failed || new Error('the mail server closed the connection'); flush(); };
  const attach = (s) => { s.on('data', onData); s.on('error', onError); s.on('close', onClose); s.setTimeout(timeoutMs, () => { onError(new Error('the mail server did not answer in time')); s.destroy(); }); };
  const detach = (s) => { s.off('data', onData); s.off('error', onError); s.off('close', onClose); s.setTimeout(0); };
  attach(socket);
  const api = {
    socket,
    read: () => new Promise((resolve, reject) => { waiting = { resolve, reject }; flush(); }),
    async cmd(line, ok, label) {
      api.socket.write(line + '\r\n');
      const r = await api.read();
      if (!ok.includes(r.code)) throw new Error(`${label || line.split(' ')[0]} refused: ${r.text.split('\n').pop()}`);
      return r;
    },
    /* STARTTLS: carry on over an encrypted connection */
    upgrade(host) {
      detach(api.socket);
      return new Promise((resolve, reject) => {
        const s = tls.connect({ socket: api.socket, servername: host }, () => { attach(s); api.socket = s; resolve(); });
        s.once('error', reject);
      });
    },
  };
  return api;
}

async function send(cfg, msg) {
  const to = [].concat(msg.to).map((x) => String(x).trim()).filter(Boolean);
  if (!cfg.configured) throw new Error('email is not set up on the server');
  if (!to.length || !to.every((x) => EMAIL_RE.test(x))) throw new Error('not a valid email address');
  const timeoutMs = cfg.timeoutMs || 20000;
  const socket = await new Promise((resolve, reject) => {
    const s = cfg.secure
      ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host }, () => resolve(s))
      : net.connect({ host: cfg.host, port: cfg.port }, () => resolve(s));
    s.once('error', reject);
    s.setTimeout(timeoutMs, () => { s.destroy(); reject(new Error('could not reach the mail server')); });
  });
  const smtp = session(socket, timeoutMs);
  const name = (os.hostname() || 'content-studio').replace(/[^A-Za-z0-9.-]/g, '') || 'content-studio';
  try {
    const hello = await smtp.read();
    if (hello.code !== 220) throw new Error(`the mail server is not ready: ${hello.text}`);
    let ehlo = await smtp.cmd(`EHLO ${name}`, [250]);
    const local = /^(127\.0\.0\.1|localhost)$/.test(cfg.host);
    if (!cfg.secure && /STARTTLS/i.test(ehlo.text)) {
      await smtp.cmd('STARTTLS', [220]);
      await smtp.upgrade(cfg.host);
      ehlo = await smtp.cmd(`EHLO ${name}`, [250]);
    } else if (!cfg.secure && !local) throw new Error('the mail server does not offer an encrypted connection');
    if (cfg.user) await smtp.cmd(`AUTH PLAIN ${Buffer.from(`\0${cfg.user}\0${cfg.pass}`, 'utf8').toString('base64')}`, [235], 'Sign-in to the mail account');
    await smtp.cmd(`MAIL FROM:<${cfg.from}>`, [250]);
    for (const r of to) await smtp.cmd(`RCPT TO:<${r}>`, [250, 251]);
    await smtp.cmd('DATA', [354]);
    const body = build({ ...msg, to, from: cfg.from, fromName: cfg.fromName })
      .replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..'); // dot-stuffing
    await smtp.cmd(`${body}\r\n.`, [250], 'Sending the message');
    smtp.socket.write('QUIT\r\n');
  } finally {
    setTimeout(() => smtp.socket.destroy(), 200);
  }
}

/* ---- the emails Content Studio sends ---- */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function layout(title, paras, { code, button, after } = {}) {
  const para = (t) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.5;color:#1d1d1f">${t}</p>`;
  const p = paras.map(para).join('');
  const box = code ? `<div style="margin:6px 0 18px;font:600 30px/1.2 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:6px;color:#1d1d1f">${esc(code)}</div>` : '';
  const btn = button ? `<p style="margin:6px 0 18px"><a href="${esc(button.href)}" style="display:inline-block;background:#1d1d1f;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:11px 18px;border-radius:10px">${esc(button.label)}</a></p>` : '';
  return `<!doctype html><html><body style="margin:0;background:#f5f5f7;padding:24px 12px;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:28px 26px">
<div style="font-size:13px;color:#6e6e73;margin-bottom:18px">Shriram Credit · Content Studio</div>
<h1 style="margin:0 0 14px;font-size:22px;line-height:1.25;color:#1d1d1f">${esc(title)}</h1>${p}${box}${btn}${after ? para(esc(after)) : ''}
<p style="margin:18px 0 0;font-size:12px;line-height:1.5;color:#86868b">For authorised Shriram Credit staff only. This is an automatic email; replies are not read.</p>
</div></body></html>`;
}

const templates = {
  code({ code, purpose, name, minutes }) {
    const join = purpose === 'join';
    const what = join ? 'confirm your work email for your request to join Content Studio' : 'sign in to Content Studio';
    return {
      subject: `${code} is your Content Studio code`,
      text: `${name ? `Hello ${name},\n\n` : ''}Use this code to ${what}:\n\n${code}\n\nIt expires in ${minutes} minutes. If you didn't ask for it, you can ignore this email: no one can sign in without the code.\n\nShriram Credit Content Studio`,
      html: layout(join ? 'Confirm your work email' : 'Your sign-in code', [
        `${name ? `Hello ${esc(name)}, use` : 'Use'} this code to ${esc(what)}. It expires in ${minutes} minutes.`,
      ], { code, after: 'If you didn’t ask for it, you can ignore this email: no one can sign in without the code.' }),
    };
  },
  joinRequest({ name, email, team, url }) {
    return {
      subject: `${name} asked to join Content Studio`,
      text: `${name} (${email}${team ? `, ${team}` : ''}) asked to join Content Studio and confirmed their work email.\n\nThey can't see or change anything until you approve them. Review the request on Team & Access:\n${url}\n\nShriram Credit Content Studio`,
      html: layout(`${name} asked to join`, [
        `<b>${esc(name)}</b> (${esc(email)}${team ? `, ${esc(team)}` : ''}) asked to join Content Studio and confirmed their work email.`,
        'They can’t see or change anything until you approve them. You choose their roles, and whether they work in UAT, Production or both.',
      ], { button: { href: url, label: 'Review the request' } }),
    };
  },
  approved({ name, by, roles, url }) {
    return {
      subject: 'You can now sign in to Content Studio',
      text: `Hello ${name},\n\n${by} approved your request to join Content Studio. You have ${roles} access.\n\nSign in with your work email: ${url}\n\nShriram Credit Content Studio`,
      html: layout('Your request was approved', [
        `Hello ${esc(name)}, ${esc(by)} approved your request to join Content Studio. You have <b>${esc(roles)}</b> access.`,
        'Sign in with your work email. We’ll email you a one-time code each time.',
      ], { button: { href: url, label: 'Sign in to Content Studio' } }),
    };
  },
  added({ name, by, roles, url }) {
    return {
      subject: 'You have been added to Content Studio',
      text: `Hello ${name},\n\n${by} added you to Content Studio with ${roles} access.\n\nSign in with your work email: ${url}\n\nShriram Credit Content Studio`,
      html: layout('You have been added to Content Studio', [
        `Hello ${esc(name)}, ${esc(by)} added you to Content Studio with <b>${esc(roles)}</b> access.`,
        'Sign in with your work email. We’ll email you a one-time code each time.',
      ], { button: { href: url, label: 'Sign in to Content Studio' } }),
    };
  },
  declined({ name }) {
    return {
      subject: 'Your request to join Content Studio',
      text: `Hello ${name},\n\nYour request to join Content Studio was not approved. If you think you need access, speak to the Content Studio administrator.\n\nShriram Credit Content Studio`,
      html: layout('Your request was not approved', [
        `Hello ${esc(name)}, your request to join Content Studio was not approved.`,
        'If you think you need access, speak to the Content Studio administrator.',
      ]),
    };
  },
};

module.exports = { config, send, build, templates, EMAIL_RE };
