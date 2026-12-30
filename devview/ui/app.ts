// The developer view: all terminals of Rex on this Mac, each in its own tile, on boards that the person arranges.
// It speaks only with the preload script (window.rex). There is no network here.
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal } from '@xterm/xterm';
import { GridStack } from 'gridstack';

import type { Term } from '../rex';

type Tile = { id: string; x?: number; y?: number; w: number; h: number };
type Board = { name: string; tiles: Tile[] };
type Bridge = {
  list(): Promise<Term[]>; layout(): Promise<{ boards: Board[]; active: number } | null>; keep(layout: { boards: Board[]; active: number }): Promise<void>;
  open(id: string): Promise<void>; close(id: string): Promise<void>; screen(id: string): Promise<string>; write(id: string, data: string): Promise<void>;
  fit(id: string, columns: number, rows: number): Promise<void>; release(id: string): Promise<void>; create(folder: string, claude: boolean, name: string): Promise<string>;
  on(what: 'list' | 'gone' | 'size' | 'data' | 'closed', run: (...a: any[]) => void): void;
};
const rex = (window as unknown as { rex: Bridge }).rex;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls = '', text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const WORDS: Record<Term['state'], string> = { asks: 'Waits for you', works: 'Works', done: 'Finished', quiet: 'Quiet', shell: 'Shell' };
const ORDER = Object.keys(WORDS) as Term['state'][];
const ROW = 36, COLUMNS = 24;
const THEME = {
  background: '#19191b', foreground: '#ebe8e0', cursor: '#ebe8e0', cursorAccent: '#19191b', selectionBackground: '#ffffff33',
  black: '#2c2c30', red: '#ec7a63', green: '#9cc98e', yellow: '#d9c36a', blue: '#8ea8da', magenta: '#de9aae', cyan: '#7dbfb2', white: '#d8d4c9',
  brightBlack: '#8b877e', brightRed: '#ff9a80', brightGreen: '#bfe0b4', brightYellow: '#ead88f', brightBlue: '#b4c6ea', brightMagenta: '#efbccb', brightCyan: '#a9dbd1', brightWhite: '#fbfaf7',
};

let terms = new Map<string, Term>(), boards: Board[] = [], active = 0, loading = false;
const shown = new Map<string, Window_>();
const grid = GridStack.init({ column: COLUMNS, cellHeight: ROW, margin: 5, float: true, animate: false, handle: '.head', resizable: { handles: 'e,se,s,sw,w' } }, $('grid'));

const short = (folder: string) => folder.replace(/^\/Users\/[^/]+/, '~').split('/').slice(-2).join('/');
// The title of a plain shell is only user@computer: then the folder says more
const nameOf = (t: Term) => t.window || (/^\S+@\S+:|^\/|^~/.test(t.name) ? '' : t.name) || t.folder.split('/').pop() || 'Terminal';
const keep = () => { if (!loading) rex.keep({ boards, active }).catch(console.error); };

class Window_ {
  readonly box = el('div', 'tile');
  private readonly head = el('div', 'head');
  private readonly body = el('div', 'body');
  private readonly term = new Terminal({ theme: THEME, fontFamily: "'SF Mono', Menlo, 'Symbols Nerd Font Mono', monospace", fontSize: 13, lineHeight: 1.18, scrollback: 20000, allowProposedApi: true, macOptionIsMeta: false, minimumContrastRatio: 1 });
  private readonly fitter = new FitAddon();
  private live = false; private mine = false; private kitty = 0; private wait: Uint8Array[] = [];
  private quiet?: ReturnType<typeof setTimeout>; private pull?: ReturnType<typeof setTimeout>; private again = false;
  private readonly look = new ResizeObserver(() => { clearTimeout(this.pull); this.pull = setTimeout(() => this.resize(), 140); });
  readonly id: string;

  constructor(id: string) {
    this.id = id;
    const title = el('div', 'title'), big = el('button', 'icon', '⤢'), off = el('button', 'icon', '×');
    big.title = 'Full size (Command Enter)'; big.setAttribute('aria-label', big.title); off.title = 'Remove from this board. The terminal goes on'; off.setAttribute('aria-label', off.title);
    big.onclick = () => this.full(); off.onclick = () => remove(id);
    this.head.append(el('i', 'dot'), title, big, off);
    this.head.ondblclick = () => this.full();
    const veil = el('button', 'veil', 'The Rex app shows this terminal now. Click to use it here');
    veil.onclick = () => this.take();
    this.box.append(this.head, this.body, veil);
    this.term.loadAddon(this.fitter);
    this.term.loadAddon(new WebLinksAddon((e, url) => { if (e.metaKey) window.open(url, '_blank', 'noopener'); }));
    this.keys();
    this.name();
  }

  /** Rex answers the questions of a program about the terminal. A second answer from here would be text in the program. */
  private keys() {
    const p = this.term.parser, eat = () => true, ask = (d: string) => d.includes('?');
    for (const id of [{ final: 'c' }, { prefix: '>', final: 'c' }, { prefix: '=', final: 'c' }, { final: 'n' }, { prefix: '?', final: 'n' }, { prefix: '>', final: 'q' }, { prefix: '?', final: 'u' }, { final: 't' }, { intermediates: '$', final: 'p' }, { prefix: '?', intermediates: '$', final: 'p' }]) p.registerCsiHandler(id, eat);
    for (const n of [4, 10, 11, 12]) p.registerOscHandler(n, ask);
    p.registerOscHandler(52, eat);
    p.registerDcsHandler({ intermediates: '$', final: 'q' }, eat);
    p.registerDcsHandler({ intermediates: '+', final: 'q' }, eat);
    p.registerCsiHandler({ prefix: '>', final: 'u' }, () => { this.kitty++; return true; });
    p.registerCsiHandler({ prefix: '=', final: 'u' }, a => { this.kitty = Number(a[0] ?? 0) ? 1 : 0; return true; });
    p.registerCsiHandler({ prefix: '<', final: 'u' }, a => { this.kitty = Math.max(0, this.kitty - (Number(a[0]) || 1)); return true; });
    const write = (d: string) => { rex.write(this.id, d).catch(console.error); };
    this.term.onData(write);
    this.term.onBinary(write);
    this.term.attachCustomKeyEventHandler(e => {
      if (e.key === 'Enter' && e.shiftKey && !e.metaKey && !e.ctrlKey) { if (e.type === 'keydown') write(this.kitty ? '\x1b[13;2u' : '\x1b\r'); return false; }
      if ((e.metaKey && e.key === 'Enter') || ((e.metaKey || e.ctrlKey) && /^[1-9]$/.test(e.key))) return false; // shortcuts of this window
      if (e.metaKey && e.key === 'Backspace') { if (e.type === 'keydown') write('\x15'); return false; }
      if (e.metaKey && e.key === 'k') return false;
      return true;
    });
  }

  name() {
    const t = terms.get(this.id);
    this.box.dataset.state = t?.state ?? 'shell';
    (this.head.children[1] as HTMLElement).replaceChildren(el('b', '', t ? nameOf(t) : 'Closed'), el('span', '', t ? [t.note && t.state === 'asks' ? `${WORDS.asks}: ${t.note}` : WORDS[t.state], short(t.folder)].filter(Boolean).join(', ') : ''));
  }

  private measure() { const d = this.fitter.proposeDimensions(); return d && d.cols > 9 && d.rows > 2 ? d : { cols: 80, rows: 24 }; }

  async start() {
    this.term.open(this.body);
    this.look.observe(this.body);
    await this.take();
  }

  async take() {
    this.mine = true; this.live = false;
    this.box.classList.remove('away');
    this.term.options.fontSize = 13;
    const { cols, rows } = this.measure();
    this.term.resize(cols, rows);
    try {
      await rex.fit(this.id, cols, rows);
      await rex.open(this.id);
      await sleep(70); // a program draws again after a new size
      await this.draw();
    } catch (e) { this.term.write(`\r\n${(e as Error).message.replace(/^Error invoking.*?: (Error: )?/, '')}\r\n`); }
  }

  /** The complete screen from Rex. What comes while we ask can be in it or not, so then we ask one more time when it is quiet. */
  private async draw() {
    this.live = false; this.wait = []; this.again = false;
    const text = await rex.screen(this.id);
    this.kitty = 0;
    this.term.write('\x1bc' + text);
    this.again = this.wait.length > 0;
    this.wait.forEach(d => this.term.write(d));
    this.wait = []; this.live = true;
    if (this.again) this.later();
  }
  private later() { clearTimeout(this.quiet); this.quiet = setTimeout(() => { if (this.box.isConnected) this.draw().catch(console.error); }, 350); }

  data(d: Uint8Array) {
    if (!this.live) { this.wait.push(d); return; }
    this.term.write(d);
    if (this.again) this.later();
  }

  private resize() {
    if (!this.box.isConnected) return;
    if (!this.mine) return this.small();
    const { cols, rows } = this.measure();
    if (cols === this.term.cols && rows === this.term.rows) return;
    this.term.resize(cols, rows);
    rex.fit(this.id, cols, rows).then(() => { this.again = true; this.later(); }, console.error);
  }

  /** The size that Rex has now. When another view owns the terminal, show its form in small letters. */
  sized(cols: number, rows: number, mine: boolean) {
    this.mine = mine;
    this.box.classList.toggle('away', !mine);
    if (mine) return;
    this.term.resize(cols, rows);
    this.small();
  }
  private small() {
    const w = this.body.clientWidth - 16, h = this.body.clientHeight - 8;
    this.term.options.fontSize = Math.max(3, Math.min(13, Math.floor(Math.min(w / this.term.cols / 0.605, h / this.term.rows / 1.42) * 4) / 4));
  }

  focus() { this.box.closest('.grid-stack-item')?.scrollIntoView({ block: 'nearest' }); this.term.focus(); }
  full() { const on = this.box.classList.toggle('full'); document.body.classList.toggle('one', on); this.term.focus(); }
  stop() {
    clearTimeout(this.quiet); clearTimeout(this.pull);
    this.look.disconnect();
    document.body.classList.remove('one');
    rex.close(this.id).then(() => rex.release(this.id), () => {});
    this.term.dispose();
  }
}

const board = () => boards[active];
function place(t: Tile) {
  const w = new Window_(t.id);
  shown.set(t.id, w);
  // The head must be there when the grid looks for the handle, or the complete tile is the handle
  const item = el('div', 'grid-stack-item'), inner = el('div', 'grid-stack-item-content');
  inner.append(w.box);
  item.append(inner);
  grid.el.append(item);
  grid.makeWidget(item, { id: t.id, w: t.w, h: t.h, minW: 5, minH: 5, ...(t.x === undefined ? { autoPosition: true } : { x: t.x, y: t.y }) });
  w.start().catch(console.error);
  return w;
}
function remove(id: string) {
  shown.get(id)?.stop();
  shown.delete(id);
  const item = grid.getGridItems().find(i => i.gridstackNode?.id === id);
  if (item) grid.removeWidget(item);
  read();
}
/** Copy the places from the grid into the board. */
function read() {
  if (loading) return;
  board().tiles = grid.engine.nodes.map(n => ({ id: String(n.id), x: n.x, y: n.y, w: n.w ?? 12, h: n.h ?? 14 })).filter(t => shown.has(t.id));
  document.body.classList.toggle('none', board().tiles.length === 0);
  keep();
  drawList();
}
function go(n: number) {
  loading = true;
  shown.forEach(w => w.stop());
  shown.clear();
  grid.removeAll();
  active = Math.max(0, Math.min(n, boards.length - 1));
  board().tiles = board().tiles.filter(t => terms.has(t.id));
  board().tiles.forEach(place);
  loading = false;
  document.body.classList.toggle('none', board().tiles.length === 0);
  drawBoards(); drawList(); keep();
}
function show(id: string) {
  const w = shown.get(id) ?? place({ id, w: 12, h: 14 });
  read();
  requestAnimationFrame(() => w.focus());
}
/** Equal tiles that fill the window. */
function tidy() {
  const n = shown.size;
  if (!n) return;
  const across = n < 2 ? 1 : n < 5 ? 2 : n < 10 ? 3 : 4, down = Math.ceil(n / across), w = COLUMNS / across, h = Math.max(7, Math.floor((document.querySelector('main')!.clientHeight - 6) / ROW / down));
  grid.batchUpdate();
  [...grid.engine.nodes].sort((a, b) => a.y! - b.y! || a.x! - b.x!).forEach((node, i) => grid.update(node.el!, { x: (i % across) * w, y: Math.floor(i / across) * h, w: i === n - 1 ? COLUMNS - (i % across) * w : w, h }));
  grid.batchUpdate(false);
  read();
}

function drawBoards() {
  const nav = $('boards');
  nav.replaceChildren(...boards.map((b, i) => {
    const tab = el('button', i === active ? 'on' : '', b.name);
    tab.setAttribute('aria-current', String(i === active));
    tab.title = i === active ? 'Double click to change the name' : `${document.body.classList.contains('web') ? 'Control' : 'Command'} ${i + 1}`;
    tab.onclick = () => i !== active && go(i);
    tab.ondblclick = () => {
      const f = Object.assign(el('input') as HTMLInputElement, { value: b.name, maxLength: 40 });
      const end = (ok: boolean) => { if (ok) { const v = f.value.trim(); if (v) b.name = v; else if (boards.length > 1) { boards.splice(i, 1); return go(0); } keep(); } drawBoards(); };
      f.onkeydown = e => { if (e.key === 'Enter') f.blur(); if (e.key === 'Escape') { f.onblur = null; end(false); } };
      f.onblur = () => end(true);
      tab.replaceWith(f); f.select();
    };
    return tab;
  }));
  const more = el('button', 'plus', '+');
  more.title = 'New board'; more.setAttribute('aria-label', 'New board');
  more.onclick = () => { boards.push({ name: `Board ${boards.length + 1}`, tiles: [] }); go(boards.length - 1); };
  nav.append(more);
}

function drawList() {
  const all = [...terms.values()], list = $('list');
  list.replaceChildren(...ORDER.flatMap(s => {
    const part = all.filter(t => t.state === s).sort((a, b) => (b.since ?? '').localeCompare(a.since ?? '') || nameOf(a).localeCompare(nameOf(b)));
    return part.length ? [el('h2', '', `${WORDS[s]} ${part.length}`), ...part.map(t => {
      const row = el('button', shown.has(t.id) ? 'row here' : 'row');
      row.dataset.state = t.state;
      row.append(el('i', 'dot'), el('b', '', nameOf(t)), el('span', '', t.note && s === 'asks' ? t.note : short(t.folder)));
      row.onclick = () => show(t.id);
      row.setAttribute('role', 'listitem');
      return row;
    })] : [];
  }));
  const asks = all.filter(t => t.state === 'asks').length;
  document.title = asks ? `(${asks}) Developer view` : 'Developer view';
}

function ask() {
  const d = $<HTMLDialogElement>('ask'), f = d.querySelector('form')!;
  $('folders').replaceChildren(...[...new Set([...terms.values()].map(t => t.folder).filter(Boolean))].sort().map(v => Object.assign(document.createElement('option'), { value: v })));
  $('bad').textContent = '';
  f.onsubmit = async e => {
    e.preventDefault();
    const v = new FormData(f);
    try { const id = await rex.create(String(v.get('folder')), v.get('kind') === 'claude', String(v.get('name')).trim()); d.close(); await sleep(150); show(id); }
    catch (x) { $('bad').textContent = (x as Error).message.replace(/^Error invoking.*?: (Error: )?/, ''); }
  };
  d.showModal();
}

grid.on('change', read);
$('tidy').onclick = tidy;
$('new').onclick = ask;
$('no').onclick = () => $<HTMLDialogElement>('ask').close();
addEventListener('keydown', e => {
  // A browser keeps Command 1 for its own tabs, so Control 1 works too
  if (!e.metaKey && !e.ctrlKey) return;
  if (/^[1-9]$/.test(e.key) && boards[Number(e.key) - 1]) { e.preventDefault(); go(Number(e.key) - 1); }
  if (e.metaKey && e.key === 'Enter') { e.preventDefault(); [...shown.values()].find(w => w.box.contains(document.activeElement))?.full(); }
}, true);
rex.on('data', (id: string, d: Uint8Array) => shown.get(id)?.data(d));
rex.on('size', (id: string, c: number, r: number, mine: boolean) => shown.get(id)?.sized(c, r, mine));
rex.on('closed', (id: string) => { if (terms.has(id)) return; remove(id); });
rex.on('gone', () => { document.body.classList.add('gone'); });
rex.on('list', (l: Term[]) => {
  const back = document.body.classList.contains('gone');
  document.body.classList.remove('gone');
  terms = new Map(l.map(t => [t.id, t]));
  if (back) return go(active);
  [...shown.keys()].filter(id => !terms.has(id)).forEach(remove);
  shown.forEach(w => w.name());
  drawList();
});

(async () => {
  const [first, saved] = await Promise.all([rex.list(), rex.layout()]);
  terms = new Map(first.map(t => [t.id, t]));
  boards = saved?.boards?.length ? saved.boards : [{ name: 'Now', tiles: first.filter(t => t.state === 'asks' || t.state === 'works').slice(0, 4).map(t => ({ id: t.id, w: 12, h: 14 })) }];
  go(saved?.active ?? 0);
  if (!saved) requestAnimationFrame(tidy);
})().catch(e => { $('empty').textContent = String(e.message ?? e); });
