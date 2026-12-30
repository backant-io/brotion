// The connection to Rex on this computer, over its Unix socket. Nothing here uses the network.
// Needs only Node. window.ts (Mac app) and test.mjs use it.
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { request, type RequestOptions } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Socket } from 'node:net';

export const SOCKET = join(homedir(), 'Library/Application Support/rex/server.sock');
export const rexIsHere = () => process.platform === 'darwin' && existsSync(SOCKET);

export type Term = {
  id: string; session: string; sessionName: string; window: string; name: string; folder: string;
  /** asks: a program waits for the person. works, done, quiet: from Claude Code. shell: no such program. */
  state: 'asks' | 'works' | 'done' | 'quiet' | 'shell'; since?: string; note?: string;
};

export type Line = { send(data: string | Buffer): void; close(): void };
type Hear = { message(data: Buffer, binary: boolean): void; close(why: string): void };

/** WebSocket messages on an open socket: only what Rex and the page need (no compression, no fragments in the output). The client side masks. */
export function wire(socket: Socket, first: Buffer, client: boolean, on: Hear, most = () => 100_000_000): Line {
  let done = false, rest = first, parts: Buffer[] = [], kind = 0, held = 0;
  const end = (why: string) => { if (!done) { done = true; socket.destroy(); on.close(why); } };
  const frame = (op: number, data: Buffer) => {
    if (done) return;
    const n = data.length, bit = client ? 0x80 : 0;
    const head = n < 126 ? Buffer.from([0x80 | op, bit | n]) : n < 65536 ? Buffer.from([0x80 | op, bit | 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x80 | op, bit | 127]), (b => (b.writeBigUInt64BE(BigInt(n)), b))(Buffer.alloc(8))]);
    if (!client) return void socket.write(Buffer.concat([head, data]));
    const mask = randomBytes(4), body = Buffer.from(data);
    for (let i = 0; i < n; i++) body[i] ^= mask[i & 3];
    socket.write(Buffer.concat([head, mask, body]));
  };
  const read = () => {
    while (!done && rest.length >= 2) {
      let n = rest[1] & 127, at = 2;
      const masked = (rest[1] & 128) !== 0;
      if (n === 126) { if (rest.length < 4) return; n = rest.readUInt16BE(2); at = 4; }
      else if (n === 127) { if (rest.length < 10) return; n = Number(rest.readBigUInt64BE(2)); at = 10; }
      if (masked === client || held + n + 64 > most()) return end('wrong message');
      const key = masked ? rest.subarray(at, at + 4) : undefined;
      if (masked) at += 4;
      if (rest.length < at + n) return;
      const fin = rest[0] & 128, op = rest[0] & 15, data = Buffer.from(rest.subarray(at, at + n));
      if (key) for (let i = 0; i < n; i++) data[i] ^= key[i & 3];
      rest = rest.subarray(at + n);
      if (op === 8) return end('closed by the other side');
      if (op === 9) { frame(10, data); continue; }
      if (op === 10) continue;
      if (op) kind = op;
      parts.push(data);
      held += n + 64; // a small piece needs memory too
      if (fin) { const whole = parts.length > 1 ? Buffer.concat(parts) : parts[0]; parts = []; held = 0; on.message(whole, kind === 2); }
    }
  };
  socket.on('data', d => { rest = rest.length ? Buffer.concat([rest, d]) : d; read(); });
  socket.on('error', e => end(e.message));
  socket.on('close', () => end('closed'));
  queueMicrotask(read);
  return { send: d => (typeof d === 'string' ? frame(1, Buffer.from(d)) : frame(2, d)), close: () => { frame(8, Buffer.from([3, 232])); end('closed here'); } };
}

/** How to reach Rex: its Unix socket on this Mac, or (line.ts) the private network. */
export type Way = Pick<RequestOptions, 'socketPath' | 'createConnection'> & { host: string };
export const LOCAL: Way = { socketPath: SOCKET, host: 'rex' };

/** Open a WebSocket to Rex. */
export function connect(way: Way, path: string, protocol: string, on: Hear & { open(line: Line): void }) {
  let line: Line | undefined, done = false;
  const end = (why: string) => { if (!done) { done = true; on.close(why); } };
  const { host, ...how } = way;
  const req = request({ ...how, path, timeout: 15_000, headers: { Host: host, Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': randomBytes(16).toString('base64'), 'Sec-WebSocket-Protocol': protocol } });
  req.on('upgrade', (_, s: Socket, first: Buffer) => { line = wire(s, first, true, { message: on.message, close: end }); if (done) line.close(); else on.open(line); });
  req.on('response', r => { r.resume(); end(`Rex answered ${r.statusCode}`); });
  req.on('timeout', () => req.destroy(new Error('no answer')));
  req.on('error', e => end(e.message));
  req.end();
  return { close: () => { if (line) line.close(); else { req.destroy(); end('closed here'); } } };
}

const TAIL = 300_000; // characters of old output that a terminal shows at the start
const SPIN = /^[◐◓◑◒⠁-⣿]/u;

/** What Claude Code and other programs say about themselves. Without such a report the sign in the title decides. */
export function stateOf(records: { id?: string; state: string; kind?: string; msg?: string; app?: string; updated_at?: string }[], title: string): Pick<Term, 'state' | 'since' | 'note'> {
  const main = records.find(r => !r.id), sub = records.some(r => r.id && r.state === 'working');
  const say = (state: Term['state'], r = main): Pick<Term, 'state' | 'since' | 'note'> => ({ state, since: r?.updated_at, note: r?.msg });
  if (main?.state === 'blocked') return say('asks');
  if (SPIN.test(title) || main?.state === 'working') return say('works');
  if (sub) return say('works', records.find(r => r.id && r.state === 'working'));
  if (main?.state === 'done') return say('done');
  return main || title.startsWith('✳') ? say('quiet') : { state: 'shell' };
}

type On = { list(terms: Term[]): void; gone(why: string): void; size(id: string, columns: number, rows: number, mine: boolean): void };

export class Rex {
  private line?: Line;
  private n = 0;
  private readonly wait = new Map<string, [(v: any) => void, (e: Error) => void]>();
  private readonly attached = new Set<string>();
  private readonly streams = new Map<string, { close(): void }>();
  private terms = new Map<string, Term>();
  private stopped = false;
  private timer?: ReturnType<typeof setTimeout>;
  me = '';

  private readonly on: On;
  private readonly way: Way;

  constructor(on: On, way = LOCAL) {
    this.on = on;
    this.way = way;
    this.start();
  }

  private start() {
    connect(this.way, '/api/control', 'rex.control.v1', {
      open: line => { this.line = line; line.send(JSON.stringify({ type: 'hello', client: { kind: 'app', platform: 'macos', name: 'Brotion', version: '1.0.0' }, api_revision: 31 })); },
      message: d => this.hear(JSON.parse(d.toString())),
      close: why => {
        this.line = undefined;
        this.wait.forEach(([, no]) => no(new Error(why)));
        this.wait.clear();
        this.attached.clear();
        this.streams.forEach(s => s.close());
        this.streams.clear();
        if (this.stopped) return;
        this.on.gone(why);
        setTimeout(() => !this.stopped && this.start(), 2000);
      },
    });
  }

  stop() { this.stopped = true; this.streams.forEach(s => s.close()); this.line?.close(); }

  private hear(m: any) {
    if (m.type === 'welcome') { this.me = m.client.id; this.ask('session.attach_all', { event_scope: 'all' }).then(() => this.refresh(), () => {}); return; }
    if (m.type === 'response') {
      const w = this.wait.get(m.id);
      this.wait.delete(m.id);
      return m.error ? w?.[1](new Error(m.error.message)) : w?.[0](m.payload);
    }
    const e = m.payload?.type === 'session_event' ? m.payload.payload.event : m.payload, p = e?.payload ?? {};
    if (e?.type === 'block_event') {
      if (p.name === 'size_changed') this.size(p.block_id).catch(() => {});
      else if (/^(title|program_status|pwd|process)_/.test(p.name)) this.one(p.block_id).then(() => this.tell(), () => {});
    } else if (e?.type === 'block_owner_changed') { for (const id of p.block_ids ?? [p.block_id]) this.size(id).catch(() => {}); }
    else if (!/^client_/.test(e?.type ?? '')) this.later();
  }

  ask(method: string, payload: object): Promise<any> {
    return new Promise((ok, no) => {
      if (!this.line) return no(new Error('Rex is not connected'));
      const id = `b${++this.n}`;
      this.wait.set(id, [ok, no]);
      this.line.send(JSON.stringify({ type: 'request', id, method, payload }));
    });
  }
  private call(id: string, method: string, args: object = {}) {
    const t = this.terms.get(id);
    return t ? this.ask('block.method', { session_id: t.session, block_id: id, method, args }) : Promise.reject(new Error('This terminal is closed'));
  }

  private later() { clearTimeout(this.timer); this.timer = setTimeout(() => this.refresh().catch(() => {}), 250); }
  private tell() { this.on.list([...this.terms.values()]); }

  async refresh() {
    const next = new Map<string, Term>();
    for (const s of (await this.ask('session.list', {})).sessions ?? []) {
      const v = await this.ask('session.view', { session_id: s.session_id });
      for (const w of (v.view ?? v).windows ?? []) for (const l of w.layers) for (const b of l.blocks)
        if (b.creator_name === 'com.superlogical.terminal') next.set(b.block_id, { ...{ name: '', folder: '', state: 'shell' as const }, ...this.terms.get(b.block_id), id: b.block_id, session: s.session_id, sessionName: s.label, window: /^Window [0-9a-f]{8}$/.test(w.label) ? '' : w.label });
    }
    this.terms = next;
    await Promise.all([...next.keys()].map(id => this.one(id).catch(() => {})));
    this.tell();
  }

  private async one(id: string) {
    const [status, title, pwd] = await Promise.all([this.call(id, 'program_status'), this.call(id, 'title'), this.call(id, 'pwd').catch(() => ({}))]);
    const t = this.terms.get(id), name = String(title.title ?? '');
    if (t) this.terms.set(id, { ...t, note: undefined, since: undefined, ...stateOf(status.records ?? [], name), name: name.replace(/^[^\p{L}\p{N}~/]+/u, ''), folder: pwd.pwd ?? '' });
  }

  private async size(id: string) {
    if (!this.streams.has(id)) return;
    const s = await this.call(id, 'size');
    this.on.size(id, s.columns, s.rows, (s.owner?.client_id ?? s.owner_client_id ?? s.owner) === this.me);
  }

  /** Take the size of this terminal. Rex gives it back to its own app when we let it go or when the app takes it. */
  async fit(id: string, columns: number, rows: number, take = true) {
    const t = this.terms.get(id);
    if (!t) return;
    await this.attach(t.session);
    if (take) await this.ask('session.own_block', { session_id: t.session, block_ids: [id], mode: 'take' });
    await this.call(id, 'resize', { columns, rows });
  }
  async release(id: string) {
    const t = this.terms.get(id);
    if (t && this.attached.has(t.session)) await this.ask('session.disown_block', { session_id: t.session, block_ids: [id] }).catch(() => {});
  }
  private async attach(session: string) {
    if (this.attached.has(session)) return;
    await this.ask('session.attach', { session_id: session });
    this.attached.add(session);
  }

  /** The screen and the last part of the old output, as text with colors. */
  async screen(id: string): Promise<string> {
    const extra = Object.fromEntries(['cursor', 'modes', 'style', 'keyboard', 'kitty_keyboard', 'scrolling_region', 'charsets', 'tabstops', 'hyperlink'].map(k => [`extra_${k}`, true]));
    const r = await this.call(id, 'format', { format: 'vt', max_bytes: 2048, ...extra });
    if (!r.id) return r.content;
    let at = Math.max(0, r.total - TAIL), text = '';
    const cut = at > 0;
    for (let bad = 0; ; ) {
      const p = await this.call(id, 'blob_read', { id: r.id, offset: at, max_bytes: 900_000 }).catch(e => { if (text || ++bad > 4) throw e; at++; return null; }); // an offset inside a character
      if (!p) continue;
      text += p.data;
      at += Buffer.byteLength(p.data);
      if (p.eof || !p.data) return cut ? text.slice(text.indexOf('\n') + 1) : text;
    }
  }

  /** `data` gets the output as it comes. The first message of Rex is a picture in its own format, so the caller asks screen() for it. */
  async open(id: string, data: (bytes: Buffer) => void, closed: () => void) {
    const t = this.terms.get(id);
    if (!t) throw new Error('This terminal is closed');
    this.close(id);
    await this.attach(t.session);
    const { ticket } = await this.ask('data.connect', { session_id: t.session, block_id: id, data_ref_id: 'terminal', subprotocol: 'rex.data.terminal.v1' });
    await new Promise<void>((ok, no) => {
      let step = 0;
      const line = connect(this.way, '/api/data', 'rex.data.terminal.v1', {
        open: l => l.send(Buffer.concat([Buffer.from([1]), Buffer.from(ticket, 'base64url')])),
        // 0: the greeting. 1: the picture. Then the output
        message: d => { if (step === 0) { step = 1; if (d.length < 8) no(new Error('Rex refused the stream')); } else if (step === 1) { step = 2; ok(); } else data(d); },
        close: why => { no(new Error(why)); if (this.streams.get(id) === line) { this.streams.delete(id); closed(); } },
      });
      this.streams.set(id, line);
    });
  }
  close(id: string) { const s = this.streams.get(id); this.streams.delete(id); s?.close(); }

  /** Rex works on more requests at the same time, so two of them can change places. One at a time, and what comes meanwhile goes together. */
  private readonly typed = new Map<string, { text: string; run: Promise<void> }>();
  write(id: string, data: string): Promise<void> {
    const old = this.typed.get(id);
    if (old) { old.text += data; return old.run; }
    const now = { text: data, run: Promise.resolve() };
    this.typed.set(id, now);
    now.run = (async () => { try { while (now.text) { const t = now.text; now.text = ''; await this.call(id, 'write', { data: t }); } } finally { this.typed.delete(id); } })();
    return now.run;
  }

  /** A new window in Rex. It is there in the Rex app too. */
  async create(folder: string, command: string[] | null, name: string): Promise<string> {
    const session = [...this.terms.values()][0]?.session ?? (await this.ask('session.list', {})).sessions?.[0]?.session_id;
    if (!session) throw new Error('Open one window in Rex first');
    const options = { cwd: folder, ...(command ? { command, interactive: true } : {}) };
    const r = await this.ask('session.new_window', { session_id: session, focus: false, ...(name ? { window_label: name.slice(0, 120) } : {}), layout: { block: { flavor: 'com.superlogical.terminal.shell', options } } });
    await this.refresh();
    return r.block_ids[0];
  }
}
