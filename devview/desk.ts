// What the page of the developer view can ask for. The Mac app (window.ts) and the test use the same code.
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';

import { LOCAL, Rex, type Term } from './rex.ts';

const text = (v: unknown, max: number) => { if (typeof v !== 'string' || v.length > max) throw new Error('Wrong value'); return v; };
const count = (v: unknown, max: number) => { if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > max) throw new Error('Wrong value'); return v as number; };

export function desk(file: string, say: (what: string, ...a: unknown[]) => void, way = LOCAL) {
  let last: Term[] | undefined, first: ((l: Term[]) => void)[] = [];
  const taken = new Set<string>(), full = new Map<string, Buffer[]>();
  const rex = new Rex({
    list: l => { last = l; first.splice(0).forEach(f => f(l)); say('list', l); },
    gone: why => say('gone', why),
    size: (...a) => say('size', ...a),
  }, way);
  const id = (v: unknown) => text(v, 80);
  const calls: Record<string, (...a: unknown[]) => unknown> = {
    list: () => last ?? new Promise<Term[]>((ok, no) => { first.push(ok); setTimeout(() => no(new Error('Rex does not answer. Is the Rex app open?')), 6000); }),
    layout: () => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } },
    keep: v => { const s = JSON.stringify(v); if (!s || s.length > 200_000) throw new Error('Wrong value'); writeFileSync(file + '.new', s, { mode: 0o600 }); renameSync(file + '.new', file); },
    // Many small pieces in one moment go to the page together
    open: v => { const t = id(v); return rex.open(t, d => { const l = full.get(t); if (l) return void l.push(d); full.set(t, [d]); setTimeout(() => { const all = full.get(t)!; full.delete(t); say('data', t, new Uint8Array(Buffer.concat(all))); }, 5); }, () => say('closed', t)); },
    close: v => rex.close(id(v)),
    screen: v => rex.screen(id(v)),
    write: (v, d) => rex.write(id(v), text(d, 2_000_000)),
    fit: (v, c, r) => { taken.add(id(v)); return rex.fit(id(v), count(c, 1000), count(r, 500)); },
    release: v => { taken.delete(id(v)); return rex.release(id(v)); },
    create: (folder, claude, name) => {
      const path = way === LOCAL ? text(folder, 1000).trim().replace(/^~(?=\/|$)/, homedir()) : text(folder, 1000).trim();
      if (!path.startsWith('/')) throw new Error('Write the complete path of the folder. It starts with /');
      if (way === LOCAL && (!existsSync(path) || !statSync(path).isDirectory())) throw new Error('This folder does not exist');
      return rex.create(path, claude === true ? ['claude'] : null, text(name, 80));
    },
  };
  return {
    call: (name: unknown, ...a: unknown[]) => { if (typeof name !== 'string' || !Object.hasOwn(calls, name)) throw new Error('No such call'); return calls[name](...a); },
    /** Give all terminals back to the Rex app. */
    async stop() { await Promise.all([...taken].map(t => rex.release(t))); rex.stop(); },
  };
}
