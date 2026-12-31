// Our brand on what the AFFiNE server sends out. The server itself stays unchanged: its license is not the license of the app.
//   mail (port 2525): the server gives its messages to this program, it gives them our design and sends them on.
//                     It keeps no login: the server signs in here, and the same login goes to the real mail server.
//   web  (port 3011): the head of /workspace/ pages: name of the tab, preview in a chat.
//                     /workspace/-dev/ goes to the developer view (deploy/line), when LINE names it.
import fs from 'node:fs';
import http from 'node:http';
import { pathToFileURL } from 'node:url';

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const words = (s, b) => s.replace(/One hyper-fused platform for wildly creative minds/g, '').replace(/AFFiNE (Cloud|Self-?hosted)/gi, b.name).replace(/AFFiNE/g, b.name);

const LOOK = [
  [/font-family:Inter, Arial, Helvetica, sans-serif/g, 'font-family:Cabin,Helvetica,Arial,sans-serif'],
  [/font-size:20px;line-height:28px;font-weight:600;font-family:[^;]+;/g, "font-size:26px;line-height:31px;font-weight:600;font-family:'EB Garamond',Georgia,serif;"],
  [/#1E96EB/gi, '#19191B'], [/#067df7/gi, '#354E81'], [/#141414/g, '#19191B'], [/#8e8d91/g, '#5F5C55'], [/border-radius:8px;border:1px solid rgba\(0,0,0,\.1\)/g, 'border-radius:6px;border:0'],
];

/** The message of the server without its head and foot, in our own page. A new form of the message still gets the words. */
export function mailHtml(html, b) {
  const logo = /<a href="https:\/\/affine\.pro"[^>]*><img alt="AFFiNE logo"[^>]*\/?><\/a><\/td><\/tr><\/tbody><\/table>/.exec(html);
  const foot = html.search(/<table[^>]*background-color:#fafafa/);
  const known = logo && foot > logo.index;
  let body = known ? html.slice(logo.index + logo[0].length, foot).replace(/<\/td><\/tr><\/tbody><\/table>$/, '') : html;
  for (const [a, c] of LOOK) body = body.replace(a, c);
  body = words(body.replace(/<link rel="preload"[^>]*>/g, '').replace(/<img[^>]*(cdn|app)\.affine\.pro[^>]*>/g, '').replace(/https:\/\/(app\.)?affine\.pro/g, b.server), b);
  if (!known) return body;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"></head>
<body style="margin:0;background:#F6F5F1"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F5F1"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;text-align:left"><tr><td style="padding:0 0 22px;border-bottom:2px solid #19191B"><img src="cid:word" alt="${esc(b.company)}" width="210" style="display:block;width:210px;height:auto;border:0"></td></tr>
<tr><td style="padding:0 0 28px">${body}</td></tr>
<tr><td style="padding:16px 0 0;border-top:1px solid #A9A69D;font:400 13px/20px Cabin,Helvetica,Arial,sans-serif;color:#5F5C55"><a href="${b.server}" style="color:#5F5C55">${esc(b.name)}</a>, the board of ${esc(b.company)}. This message is automatic: nobody reads an answer to it.</td></tr></table></td></tr></table></body></html>`;
}

/** Only the head: the text of a page belongs to its writer. */
export function pageHead(html, b) {
  const i = html.indexOf('</head>');
  if (i < 0) return html;
  // The server writes its own head for the address of a page. It needs the same two rules as our start file (patch/apply.py):
  // the page goes to the edges of a phone, and no fixed light color of the bars in the dark mode
  return html.slice(0, i).replace(/(<meta\s+name="viewport"\s+content="(?:(?!viewport-fit)[^"])*)"/, '$1, viewport-fit=cover"').replace(/\s*<meta\s+name="theme-color"[^>]*>/g, '').replace(/ \| AFFiNE/g, ` | ${b.name}`).replace(/(<title>|content=")AFFiNE("|<)/g, `$1${b.name}$2`).replace(/@AffineOfficial/g, '').replace(/https:\/\/affine\.pro\/og\.jpeg/g, `${b.server}/favicon-192.png`) + html.slice(i);
}

async function main() {
  const { SMTPServer } = await import('smtp-server');
  const { simpleParser } = await import('mailparser');
  const { createTransport } = await import('nodemailer');
  const b = { ...JSON.parse(fs.readFileSync('/face/brand.json', 'utf8')), server: process.env.SERVER };
  const word = fs.readFileSync('/face/word.png');

  new SMTPServer({
    disabledCommands: ['STARTTLS'], allowInsecureAuth: true, size: 5e6,
    onAuth: (a, _s, done) => done(null, { user: { user: a.username, pass: a.password } }),
    onData: (stream, session, done) => {
      simpleParser(stream).then(async m => {
        const t = createTransport({ host: process.env.MAIL_HOST, port: Number(process.env.MAIL_PORT ?? 587), requireTLS: true, auth: session.user });
        const { address } = m.from.value[0], html = m.html ? mailHtml(m.html, b) : undefined;
        await t.sendMail({ envelope: { from: session.envelope.mailFrom.address, to: session.envelope.rcptTo.map(r => r.address) }, from: { name: b.name, address }, to: m.to.text, subject: words(m.subject ?? '', b), html, text: html ? undefined : words(m.text ?? '', b), messageId: m.messageId, attachments: html ? [{ filename: 'word.png', content: word, cid: 'word', contentDisposition: 'inline' }] : [] });
        console.log('mail sent');
        done();
      }).catch(e => {
        console.error('mail', e.responseCode ?? e.code ?? '', String(e.message).slice(0, 200));
        // The server tries again later when the number starts with 4
        done(Object.assign(new Error(String(e.message).slice(0, 200)), { responseCode: e.responseCode ?? 451 }));
      });
    },
  }).on('error', e => console.error('smtp', e.message)).listen(2525);

  // A bad request must not stop the program: it also carries the mails
  process.on('uncaughtException', e => console.error('error', e.code ?? '', String(e.message).slice(0, 200)));
  const LINE = process.env.LINE, isLine = q => LINE && q.url.startsWith('/workspace/-dev/');
  const toLine = (q, more) => {
    const headers = { host: q.headers.host };
    for (const k of ['cookie', 'user-agent', 'origin', 'sec-fetch-mode', 'sec-fetch-dest', 'sec-fetch-site', ...more]) if (q.headers[k]) headers[k] = q.headers[k];
    const [host, port] = LINE.split(':');
    return http.request({ host, port, path: q.url, method: 'GET', headers });
  };
  const web = http.createServer((q, s) => {
    const bad = code => { if (!s.headersSent) s.writeHead(code, { 'content-type': 'text/plain' }); s.end(code === 502 ? 'The board starts. Try again in a moment.' : ''); };
    if (q.method !== 'GET' && q.method !== 'HEAD') return bad(405);
    if (isLine(q)) {
      const up = toLine(q, []);
      up.setTimeout(20_000, () => up.destroy(new Error('timeout')));
      up.on('error', () => bad(502)).on('response', r => { s.writeHead(r.statusCode, r.headers); r.on('error', () => s.destroy()); r.pipe(s); });
      return void up.end();
    }
    const headers = {};
    for (const k of ['host', 'cookie', 'user-agent', 'accept', 'accept-language', 'x-forwarded-for', 'x-forwarded-proto', 'cf-connecting-ip', 'if-none-match']) if (q.headers[k]) headers[k] = q.headers[k];
    let up;
    try { up = http.request({ host: 'app', port: 3010, path: q.url, method: q.method, headers }); } catch { return bad(400); }
    up.setTimeout(30_000, () => up.destroy(new Error('timeout')));
    up.on('error', () => bad(502)).on('response', r => {
      r.on('error', () => bad(502));
      if (!String(r.headers['content-type']).startsWith('text/html')) { s.writeHead(r.statusCode, r.headers); return void r.pipe(s); }
      const parts = [];
      r.on('data', d => parts.push(d)).on('end', () => {
        const body = Buffer.from(pageHead(Buffer.concat(parts).toString('utf8'), b));
        const { etag, connection, 'keep-alive': _k, 'content-length': _l, 'transfer-encoding': _t, ...h } = r.headers;
        s.writeHead(r.statusCode, { ...h, 'content-length': body.length });
        s.end(q.method === 'HEAD' ? undefined : body);
      });
    });
    up.end();
  });
  web.on('upgrade', (q, s, first) => {
    s.on('error', () => s.destroy());
    if (!isLine(q)) return void s.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    const up = toLine(q, ['connection', 'upgrade', 'sec-websocket-key', 'sec-websocket-version']);
    up.setTimeout(20_000, () => up.destroy(new Error('timeout')));
    up.on('error', () => s.destroy()).on('response', r => { r.resume(); s.end(`HTTP/1.1 ${r.statusCode} Refused\r\nConnection: close\r\n\r\n`); });
    up.on('upgrade', (r, l, rest) => {
      up.setTimeout(0); l.setTimeout(0); s.setNoDelay(true); l.setNoDelay(true);
      l.on('error', () => s.destroy()).on('close', () => s.destroy()); s.on('close', () => l.destroy());
      s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${r.headers['sec-websocket-accept']}\r\n\r\n`);
      if (rest.length) s.write(rest);
      if (first.length) l.write(first);
      l.pipe(s); s.pipe(l);
    });
    up.end();
  });
  web.listen(3011);
  console.log('ready');
}
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) await main();
