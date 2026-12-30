// The same calls as the preload script of the Mac app, but over a WebSocket to serve.ts on this computer.
const runs: Record<string, ((...a: unknown[]) => void)[]> = {}, wait = new Map<number, [(v: unknown) => void, (e: Error) => void]>();
let n = 0, line: Promise<WebSocket>, first = true;
const tell = (what: string, ...a: unknown[]) => runs[what]?.forEach(f => f(...a));
const start = () => {
  line = new Promise(ok => {
    const w = new WebSocket(`ws://${location.host}/live`);
    w.binaryType = 'arraybuffer';
    w.onopen = () => { ok(w); if (!first) location.reload(); first = false; };
    w.onmessage = e => {
      if (typeof e.data !== 'string') { const b = new Uint8Array(e.data), l = b[0]; return tell('data', new TextDecoder().decode(b.subarray(1, 1 + l)), b.subarray(1 + l)); }
      const m = JSON.parse(e.data);
      if (m.what) return tell(m.what, ...m.a);
      const p = wait.get(m.n);
      wait.delete(m.n);
      if (m.error) p?.[1](new Error(m.error)); else p?.[0](m.ok);
    };
    w.onclose = () => { wait.forEach(([, no]) => no(new Error('The connection to this Mac ended'))); wait.clear(); tell('gone'); setTimeout(start, 1500); };
  });
};
start();
const call = (name: string) => async (...a: unknown[]) => { const w = await line; return new Promise((ok, no) => { const id = ++n; wait.set(id, [ok, no]); w.send(JSON.stringify({ n: id, name, a })); }); };
Object.assign(window, { rex: { ...Object.fromEntries(['list', 'layout', 'keep', 'open', 'close', 'screen', 'write', 'fit', 'release', 'create'].map(x => [x, call(x)])), on: (what: string, run: (...a: unknown[]) => void) => { (runs[what] ??= []).push(run); } } });
