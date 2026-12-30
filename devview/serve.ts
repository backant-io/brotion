// The developer view in a browser on the same Mac: http://brotion.localhost:8791. launchd starts it (install-web.sh).
// It gives a shell, so it is strict: only this computer can reach it, only its own page can speak with it, and only a browser
// that was paired with a one-time code from this computer. The name brotion.localhost keeps its cookie away from other local servers.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { desk } from './desk.ts';
import { wire } from './rex.ts';

const HERE = import.meta.dirname, PORT = Number(process.env.PORT ?? 8791), HOST = `brotion.localhost:${PORT}`, ORIGIN = `http://${HOST}`;
const BOARD = process.env.BOARD ?? 'https://brotion.backant.io';
const LAYOUT = process.env.LAYOUT ?? join(homedir(), 'Library/Application Support/Brotion/dev-view.json');
const CODE = join(HERE, 'code'), KNOWN = join(HERE, 'browsers.json'), MINUTES = 5;
const FILES: Record<string, string> = { 'app.js': 'text/javascript', 'web.js': 'text/javascript', 'app.css': 'text/css', 'Cabin.ttf': 'font/ttf', 'EBGaramond.ttf': 'font/ttf' };

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const known = (): string[] => { try { return JSON.parse(readFileSync(KNOWN, 'utf8')); } catch { return []; } };
const paired = (q: IncomingMessage) => { const v = /(?:^|; )brotion_dev=([\w-]{43})(?:;|$)/.exec(q.headers.cookie ?? '')?.[1]; return !!v && known().some(h => same(h, hash(v))); };
/** The code works one time and for some minutes. A wrong code ends it too, so nobody can try more. */
const useCode = (given: string) => {
  if (!existsSync(CODE)) return false;
  const good = Date.now() - statSync(CODE).mtimeMs < MINUTES * 60_000 && same(readFileSync(CODE, 'utf8').trim(), given);
  unlinkSync(CODE);
  return good;
};

const page = (title: string, text: string, script = '') => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Developer view</title><link rel="stylesheet" href="/app.css"><body class="plain"><main><h1>${title}</h1><p id="t">${text}</p></main>${script}</html>`;
const index = readFileSync(join(HERE, 'index.html'), 'utf8').replace(/<meta http-equiv[^>]*>/, '').replace('<body>', '<body class="web">').replace('<script src="app.js">', '<script src="web.js"></script>\n<script src="app.js">');

const server = createServer((q, r) => {
  const path = (q.url ?? '/').split('?')[0];
  const send = (code: number, type: string, body: string | Buffer, more = {}) => {
    r.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': 'same-origin',
      'content-security-policy': `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self' ws://${HOST}; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`, ...more });
    r.end(body);
  };
  // Another name for 127.0.0.1 is an attack from a website (DNS rebinding)
  if (q.headers.host !== HOST) return send(421, 'text/plain', 'Wrong address');
  if (q.method === 'POST' && path === '/pair') {
    if (q.headers.origin !== ORIGIN) return send(403, 'text/plain', 'Not permitted');
    let b = '';
    q.on('data', d => { b += d; if (b.length > 200) q.destroy(); });
    q.on('end', () => {
      if (!useCode(b.trim())) return send(403, 'text/plain', 'This link is not valid any more.');
      const token = randomBytes(32).toString('base64url');
      writeFileSync(KNOWN + '.new', JSON.stringify([...known().slice(-9), hash(token)]), { mode: 0o600 });
      renameSync(KNOWN + '.new', KNOWN);
      send(200, 'text/plain', BOARD, { 'set-cookie': `brotion_dev=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000` });
    });
    return;
  }
  if (q.method !== 'GET') return send(405, 'text/plain', 'Not permitted');
  if (path === '/pair') return send(200, 'text/html; charset=utf-8', page('One moment', 'This browser gets access to your terminals.', '<script src="/pair.js"></script>'));
  if (path === '/pair.js') return send(200, 'text/javascript', "const c = location.hash.slice(1); history.replaceState(null, '', '/pair'); fetch('/pair', { method: 'POST', body: c }).then(async r => { const t = await r.text(); if (r.ok) location.replace(t + '/#developer-view'); else document.getElementById('t').textContent = t + ' Run the command again.'; });");
  const name = path.slice(1);
  if (Object.hasOwn(FILES, name)) return send(200, FILES[name], readFileSync(join(HERE, name)));
  if (path !== '/') return send(404, 'text/plain', 'Not found');
  if (!paired(q)) return send(403, 'text/html; charset=utf-8', page('This browser is not paired', 'Run this command on your Mac. It opens the browser and pairs it:<br><code>~/.brotion-dev/open.sh</code>'));
  send(200, 'text/html; charset=utf-8', index);
});

server.on('upgrade', (q, socket: Socket, first: Buffer) => {
  const key = q.headers['sec-websocket-key'];
  if (q.headers.host !== HOST || q.headers.origin !== ORIGIN || q.url !== '/live' || !key || !paired(q)) return void socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
  const d = desk(LAYOUT, (what, ...a) => {
    if (what !== 'data') return line.send(JSON.stringify({ what, a }));
    const id = Buffer.from(a[0] as string);
    line.send(Buffer.concat([Buffer.from([id.length]), id, a[1] as Uint8Array]));
  });
  const line = wire(socket, first, false, {
    message: async (m, binary) => {
      if (binary) return;
      let n: unknown;
      try { const j = JSON.parse(m.toString()); n = j.n; line.send(JSON.stringify({ n, ok: (await d.call(j.name, ...(Array.isArray(j.a) ? j.a : []))) ?? null })); }
      catch (e) { line.send(JSON.stringify({ n, error: (e as Error).message })); }
    },
    close: () => { d.stop().catch(() => {}); },
  });
  const alive = setInterval(() => { if (socket.destroyed) clearInterval(alive); else line.send(JSON.stringify({ what: 'alive', a: [] })); }, 25_000);
});

for (const e of ['uncaughtException', 'unhandledRejection'] as const) process.on(e, x => console.error(new Date().toISOString(), String(x?.stack ?? x).slice(0, 500)));
server.listen(PORT, '127.0.0.1', () => console.log(new Date().toISOString(), `ready: ${ORIGIN}`));
