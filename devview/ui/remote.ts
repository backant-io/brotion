// The way of the page to the terminals when it comes from the server of the board (line.ts). It runs in a frame of the web app.
// The ticket in the head works one time. For a new one the frame must be opened again, and only the page around it can do this.
const BASE = '/workspace/-dev/', $ = (id: string) => document.getElementById(id);
const up = (m: object) => parent.postMessage({ brotionDev: m }, location.origin);
const runs: Record<string, ((...a: unknown[]) => void)[]> = {}, wait = new Map<number, [(v: unknown) => void, (e: Error) => void]>();
const tell = (what: string, ...a: unknown[]) => runs[what]?.forEach(f => f(...a));
const w = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${BASE}live`);
let n = 0, ready: () => void;
const open = new Promise<void>(ok => { ready = ok; });
const say = (text: string) => { const b = $('bad'); if (b) b.textContent = text; };
w.binaryType = 'arraybuffer';
w.onopen = () => { up({ here: true }); w.send(JSON.stringify({ ticket: document.querySelector<HTMLMetaElement>('meta[name=ticket]')?.content })); };
w.onmessage = e => {
  if (typeof e.data !== 'string') { const b = new Uint8Array(e.data), l = b[0]; return tell('data', new TextDecoder().decode(b.subarray(1, 1 + l)), b.subarray(1 + l)); }
  const m = JSON.parse(e.data);
  if (m.what === 'ready') return ready();
  if (m.what === 'bad') return say(m.a[0]);
  if (m.what === 'ok') return up({ ok: m.a[0] });
  if (m.what) return tell(m.what, ...m.a);
  const p = wait.get(m.n);
  wait.delete(m.n);
  if (m.error) p?.[1](new Error(m.error)); else p?.[0](m.ok);
};
w.onclose = () => { wait.forEach(([, no]) => no(new Error('The connection ended'))); wait.clear(); tell('gone', 'The connection ended. It comes back by itself'); up({ again: true }); };
const call = (name: string) => async (...a: unknown[]) => { await open; return new Promise((ok, no) => { const id = ++n; wait.set(id, [ok, no]); w.send(JSON.stringify({ n: id, name, a })); }); };
Object.assign(window, { rex: { ...Object.fromEntries(['list', 'layout', 'keep', 'open', 'close', 'screen', 'write', 'fit', 'release', 'create', 'devices', 'forget'].map(x => [x, call(x)])), on: (what: string, run: (...a: unknown[]) => void) => { (runs[what] ??= []).push(run); }, at: (id: string) => up({ at: id }) } });
$('back')?.addEventListener('click', () => up({ close: true }));
$('code')?.addEventListener('submit', e => { e.preventDefault(); say(''); w.send(JSON.stringify({ code: new FormData(e.target as HTMLFormElement).get('code') })); });
