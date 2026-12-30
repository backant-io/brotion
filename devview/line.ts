// The developer view for a member who is signed in to the board, on each device. It runs beside the server of the board (deploy/line).
//   browser  --https-->  /workspace/-dev/ on the address of the board  -->  this program  --Tailscale-->  Rex on the Mac of the member
// A terminal is full access to a computer. So:
//   - Only the accounts in the config have it, each with its own Mac.
//   - A new device needs the sign-in to the board and one time a code from the email of the account.
//   - The page runs with an origin of its own (CSP sandbox). Its ticket works one time and is only in a page that the browser opens as a frame.
//     So a script in a page of the board, which has the same address, cannot get the ticket and cannot read or type in the terminals.
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import { join } from 'node:path';

import { desk } from './desk.ts';
import { wire } from './rex.ts';
import { wayTo } from './way.ts';

type Member = { host: string };
type Conf = { server: string; app: string; proxy: string; smtp: { host: string; port: number; user: string; pass: string; from: string }; members: Record<string, Member> };
type Device = { hash: string; member: string; name: string; since: string; last: string };
const HERE = import.meta.dirname, STATE = process.env.STATE ?? '/state', BASE = '/workspace/-dev/';
const conf: Conf = JSON.parse(readFileSync(process.env.CONFIG ?? '/line/config.json', 'utf8'));
const HOST = new URL(conf.server).host;
const FILES: Record<string, string> = { 'app.js': 'text/javascript', 'remote.js': 'text/javascript', 'app.css': 'text/css', 'Cabin.ttf': 'font/ttf', 'EBGaramond.ttf': 'font/ttf' };
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const secret = () => randomBytes(32).toString('base64url');
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

/* ---------- devices ---------- */
const FILE = join(STATE, 'devices.json');
// A phone or Cloudflare can keep an old file. So each version of the files has its own address
const VERSION = hash(['app.js', 'remote.js', 'app.css'].map(f => readFileSync(join(HERE, f), 'utf8')).join()).slice(0, 10);
const devices = (): Device[] => { try { return JSON.parse(readFileSync(FILE, 'utf8')); } catch { return []; } };
const keep = (l: Device[]) => { writeFileSync(FILE + '.new', JSON.stringify(l, null, 1), { mode: 0o600 }); renameSync(FILE + '.new', FILE); };
const DAYS = 180, fresh = (d: Device) => Date.now() - Date.parse(d.last) < DAYS * 864e5;
const deviceOf = (q: IncomingMessage, member: string) => {
  const v = /(?:^|; )__Secure-brotion-dev=([\w-]{43})(?:;|$)/.exec(q.headers.cookie ?? '')?.[1];
  return v ? devices().find(d => d.member === member && fresh(d) && same(d.hash, hash(v))) : undefined;
};
const nameOf = (ua = '') => `${/iPhone|iPad|Android|Macintosh|Windows|Linux/.exec(ua)?.[0].replace('Macintosh', 'Mac') ?? 'Device'}, ${/BrotionApp/.test(ua) ? 'Brotion app' : /Edg\//.test(ua) ? 'Edge' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : 'browser'}`;

/** Things that work one time and for a short time. */
class Once<T> {
  private readonly all = new Map<string, { v: T; until: number }>();
  private readonly ms: number;
  constructor(ms: number) { this.ms = ms; }
  give(v: T) { for (const [k, x] of this.all) if (x.until < Date.now()) this.all.delete(k); const k = secret(); this.all.set(k, { v, until: Date.now() + this.ms }); return k; }
  take(k: unknown) { const x = typeof k === 'string' ? this.all.get(k) : undefined; if (x) this.all.delete(k as string); return x && x.until > Date.now() ? x.v : undefined; }
}
/** `board` is the sign-in to the board of the browser that opened the page. `asked` names this browser until it has a device key. */
type Ticket = { member: string; mail: string; device?: string; name: string; board: string; asked: string };
const tickets = new Once<Ticket>(60_000), grants = new Once<{ member: string; name: string; asked: string }>(60_000);
const codes = new Map<string, { hash: string; until: number; left: number; sent: number }>(); // one for each browser that asks

/** What an account did wrong in the last 24 hours. It is on the disk, so a restart does not give new tries. */
const TRIES = join(STATE, 'tries.json'), MOST = { wrong: 10, sent: 12 };
const count = (member: string, what: keyof typeof MOST, add = 0) => {
  let all: Record<string, Record<string, number[]>> = {};
  try { all = JSON.parse(readFileSync(TRIES, 'utf8')); } catch { /* the first time */ }
  const l = (all[member]?.[what] ?? []).filter(t => Date.now() - t < 864e5);
  if (add) { l.push(Date.now()); all[member] = { ...all[member], [what]: l }; writeFileSync(TRIES + '.new', JSON.stringify(all), { mode: 0o600 }); renameSync(TRIES + '.new', TRIES); }
  return l.length;
};
const locked = (member: string) => count(member, 'wrong') >= MOST.wrong || count(member, 'sent') >= MOST.sent;

/** The account of the board that this browser is signed in to. The server of the board decides. */
async function memberOf(cookie = '', agent = '') {
  if (!cookie) return undefined;
  const r = await fetch(`${conf.app}/graphql`, { method: 'POST', headers: { 'content-type': 'application/json', cookie, 'user-agent': agent }, body: '{"query":"{currentUser{id email}}"}', signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`board ${r.status}`);
  const u = (await r.json())?.data?.currentUser;
  return typeof u?.id === 'string' && Object.hasOwn(conf.members, u.id) ? { id: u.id, mail: String(u.email) } : undefined;
}

async function sendCode({ member, mail, name, asked }: Ticket) {
  if (locked(member)) throw new Error('locked');
  for (const [k, c] of codes) if (c.until < Date.now()) codes.delete(k);
  const old = codes.get(asked);
  if (old && Date.now() - old.sent < 45_000) return; // the page was opened again: the first message is on its way
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  count(member, 'sent', 1);
  codes.set(asked, { hash: hash(asked + code), until: Date.now() + 10 * 60_000, left: 5, sent: Date.now() });
  const { createTransport } = await import('nodemailer');
  const { host, port, user, pass, from } = conf.smtp, style = "font:400 16px/24px Cabin,Helvetica,Arial,sans-serif;color:#19191B;margin:0 0 14px";
  await createTransport({ host, port, auth: { user, pass }, ignoreTLS: true }).sendMail({ from, to: mail, subject: `${code} is your code for the developer view`,
    html: `<p style="font:600 26px/31px 'EB Garamond',Georgia,serif;margin:0 0 14px">New device</p><p style="${style}"><b>${name}</b> wants to open the terminals of your Mac. Type this code there:</p><p style="font:600 34px/40px 'EB Garamond',Georgia,serif;letter-spacing:.12em;margin:0 0 14px">${code}</p><p style="${style}">It works for 10 minutes. Was this not you? Then do not give the code to anyone and change your password of the board.</p>` });
  log('code sent', name);
}
const checkCode = ({ member, asked }: Ticket, given: unknown) => {
  if (locked(member)) return 'Too many wrong codes today. Try again tomorrow, or use a device that you already have.';
  const c = codes.get(asked);
  if (!c || c.until < Date.now() || c.left < 1) return 'This code is not valid any more. Open the page again to get a new one.';
  c.left--;
  if (typeof given !== 'string' || !same(hash(asked + given.replace(/\D/g, '')), c.hash)) { count(member, 'wrong', 1); return c.left ? 'This code is not correct.' : 'Too many wrong codes. Open the page again in a minute.'; }
  codes.delete(asked);
  return undefined;
};

/* ---------- pages ---------- */
const index = readFileSync(join(HERE, 'index.html'), 'utf8').replace(/<meta http-equiv[^>]*>/, '').replace('<body>', '<body class="web remote">').replace('<script src="app.js">', '<script src="remote.js"></script>\n<script src="app.js">');
const codePage = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Developer view</title><link rel="stylesheet" href="app.css"></head><body class="plain"><main><button type="button" id="back">Back to Brotion</button><h1>New device</h1><p>We sent a code to the email of your account. Type it here one time.</p><form id="code"><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required aria-label="Code" placeholder="000000"><button class="go">Open my terminals</button></form><p class="bad" id="bad" role="alert"></p></main><script src="remote.js"></script></body></html>`;
const POLICY = `sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox; default-src 'none'; script-src ${conf.server}${BASE}; style-src ${conf.server}${BASE} 'unsafe-inline'; font-src ${conf.server}${BASE}; img-src data:; connect-src wss://${HOST}${BASE}live ws://${HOST}${BASE}live; form-action 'none'; base-uri 'none'; frame-ancestors ${conf.server}`;

const server = createServer((q, r) => {
  const url = new URL(q.url ?? '/', conf.server), name = url.pathname.slice(BASE.length);
  const send = (code: number, type: string, body: string | Buffer = '', more = {}) => { r.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...more }); r.end(body); };
  if (q.method !== 'GET' || !url.pathname.startsWith(BASE)) return send(404, 'text/plain');
  if (Object.hasOwn(FILES, name)) return send(200, FILES[name], readFileSync(join(HERE, name)), { 'access-control-allow-origin': '*', 'cache-control': 'no-cache' });
  (async () => {
    const who = await memberOf(q.headers.cookie, q.headers['user-agent']), member = who?.id;
    if (name === 'here') return send(member ? 204 : 404, 'text/plain');
    // The browser sets these two, a script cannot: so no script can load this page as text and read the ticket
    if (name !== '' || q.headers['sec-fetch-mode'] !== 'navigate' || q.headers['sec-fetch-dest'] !== 'iframe') return send(404, 'text/plain');
    if (!member) return send(404, 'text/plain');
    let device = deviceOf(q, member), cookie = {};
    // The code works only for this account and in the browser that asked for it. The same is true for the answer to a right code
    let asked = /(?:^|; )__Secure-brotion-ask=([\w-]{43})(?:;|$)/.exec(q.headers.cookie ?? '')?.[1];
    const bound = () => hash(`${member}:${asked}`), g = grants.take(url.searchParams.get('ok')), label = nameOf(q.headers['user-agent']);
    if (!device && asked && g?.member === member && g.asked === bound()) {
      const v = secret(), now = new Date().toISOString();
      device = { hash: hash(v), member, name: g.name, since: now, last: now };
      keep([...devices().filter(fresh).slice(-29), device]);
      cookie = { 'set-cookie': `__Secure-brotion-dev=${v}; Path=${BASE}; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax` };
      log('new device', device.name);
    } else if (device) keep(devices().map(d => (d.hash === device!.hash ? { ...d, last: new Date().toISOString() } : d)));
    if (!device && !asked) { asked = secret(); cookie = { 'set-cookie': `__Secure-brotion-ask=${asked}; Path=${BASE}; Max-Age=900; HttpOnly; Secure; SameSite=Lax` }; }
    const ticket = tickets.give({ member, mail: who!.mail, device: device?.hash, name: label, board: q.headers.cookie ?? '', asked: bound() });
    // no-transform and data-cfasync: Cloudflare must not put its own scripts into this page
    send(200, 'text/html; charset=utf-8', (device ? index : codePage).replace('<head>', `<head><meta name="ticket" content="${ticket}">`).replaceAll('<script src', '<script data-cfasync="false" src').replace(/(src|href)="(\w+\.(?:js|css))"/g, `$1="$2?v=${VERSION}"`), { 'content-security-policy': POLICY, 'cache-control': 'no-store, no-transform', ...cookie });
  })().catch(e => { log('error', String(e?.message).slice(0, 200)); if (!r.headersSent) send(502, 'text/plain', 'The board starts. Try again in a moment.'); });
});

let strangers = 0; // lines without a ticket yet
const CHECK = Number(process.env.CHECK ?? 25_000);
server.on('upgrade', (q, socket: Socket, first: Buffer) => {
  const key = q.headers['sec-websocket-key'];
  // The page has an origin of its own, so the browser sends "null". The ticket in the first message is the real check
  if (q.url !== BASE + 'live' || q.headers.origin !== 'null' || !key || strangers > 40) return void socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
  socket.setNoDelay(true);
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
  let t: Ticket | undefined, d: ReturnType<typeof desk> | undefined, silent = 0;
  strangers++;
  const late = setTimeout(() => line.close(), 8000);
  const say = (m: object) => line.send(JSON.stringify(m));
  const known = () => !!t?.device && devices().some(x => x.hash === t!.device);
  const line = wire(socket, first, false, {
    message: async (m, binary) => {
      if (binary) return;
      let j: any;
      try { j = JSON.parse(m.toString()); } catch { return line.close(); }
      if (!t) {
        t = tickets.take(j.ticket);
        clearTimeout(late);
        if (!t) return line.close();
        strangers--;
        if (!t.device) return sendCode(t).then(() => say({ what: 'sent', a: [] }), e => { log('mail', String(e.message).slice(0, 160)); say({ what: 'bad', a: [e.message === 'locked' ? 'Too many codes today. Try again tomorrow, or use a device that you already have.' : 'The email with the code did not go out. Try again in a minute.'] }); });
        d = desk(join(STATE, `boards-${t.member}.json`), (what, ...a) => {
          if (what !== 'data') return say({ what, a });
          const id = Buffer.from(a[0] as string);
          line.send(Buffer.concat([Buffer.from([id.length]), id, a[1] as Uint8Array]));
        }, wayTo(conf.members[t.member].host, conf.proxy));
        return say({ what: 'ready', a: [] });
      }
      if (!t.device) { const bad = checkCode(t, j.code); return say(bad ? { what: 'bad', a: [bad] } : { what: 'ok', a: [grants.give({ member: t.member, name: t.name, asked: t.asked })] }); }
      try {
        if (!known()) throw new Error('This device was removed');
        const a = Array.isArray(j.a) ? j.a : [], mine = devices().filter(x => x.member === t!.member);
        const ok = j.name === 'devices' ? mine.map(x => ({ id: x.hash.slice(0, 16), name: x.name, since: x.since, last: x.last, here: x.hash === t!.device }))
          : j.name === 'forget' ? (keep(devices().filter(x => !(x.member === t!.member && x.hash.startsWith(String(a[0])) && String(a[0]).length === 16))), log('device removed'), true)
          : await d!.call(j.name, ...a);
        say({ n: j.n, ok: ok ?? null });
      } catch (e) { say({ n: j.n, error: (e as Error).message }); }
    },
    close: () => { if (!t) strangers--; clearTimeout(late); clearInterval(alive); d?.stop().catch(() => {}); },
    // Before the ticket nobody can send much
  }, () => (t ? 2_500_000 : 1000));
  // The line ends when the device was removed, or when this browser is not signed in to the board any more
  const alive = setInterval(async () => {
    if (!t) return;
    if (t.device && !known()) return line.close();
    try { silent = (await memberOf(t.board))?.id === t.member ? 0 : 99; } catch { silent++; }
    if (silent > 3) return line.close();
    say({ what: 'alive', a: [] });
  }, CHECK);
});

for (const e of ['uncaughtException', 'unhandledRejection'] as const) process.on(e, x => log('error', String(x?.stack ?? x).slice(0, 400)));
server.listen(Number(process.env.PORT ?? 3012), () => log('ready'));
