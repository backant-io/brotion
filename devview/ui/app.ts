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
  devices?(): Promise<{ id: string; name: string; since: string; last: string; here: boolean }[]>; forget?(id: string): Promise<void>; at?(id: string): void;
  on(what: 'list' | 'gone' | 'size' | 'data' | 'closed', run: (...a: any[]) => void): void;
};
const rex = (window as unknown as { rex: Bridge }).rex;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls = '', text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const WORDS: Record<Term['state'], string> = { asks: 'Waits for you', works: 'Works', done: 'Finished', quiet: 'Quiet', shell: 'Shell' };
const ORDER = Object.keys(WORDS) as Term['state'][];
const ROW = 36, COLUMNS = 24, SIZE = matchMedia('(max-width: 700px)').matches ? 12 : 13;
const THEME = {
  background: '#19191b', foreground: '#ebe8e0', cursor: '#ebe8e0', cursorAccent: '#19191b', selectionBackground: '#ffffff33',
  black: '#2c2c30', red: '#ec7a63', green: '#9cc98e', yellow: '#d9c36a', blue: '#8ea8da', magenta: '#de9aae', cyan: '#7dbfb2', white: '#d8d4c9',
  brightBlack: '#8b877e', brightRed: '#ff9a80', brightGreen: '#bfe0b4', brightYellow: '#ead88f', brightBlue: '#b4c6ea', brightMagenta: '#efbccb', brightCyan: '#a9dbd1', brightWhite: '#fbfaf7',
};

const phone = matchMedia('(max-width: 700px)');
/** Command, Control, Option and Shift of the bar on a phone: a tap holds one for the next key. */
const held = new Set<string>();
const hold = (k?: string) => {
  if (!k) held.clear(); else if (!held.delete(k)) held.add(k);
  document.querySelectorAll<HTMLElement>('[data-hold]').forEach(b => b.setAttribute('aria-pressed', String(held.has(b.dataset.hold!))));
};
// No control characters: they could end the pasted text and act as keys
const clean = (raw: string) => raw.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');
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
  private readonly term = new Terminal({ theme: THEME, fontFamily: "'SF Mono', Menlo, 'Symbols Nerd Font Mono', monospace", fontSize: SIZE, lineHeight: 1.18, scrollback: 20000, allowProposedApi: true, macOptionIsMeta: false, minimumContrastRatio: 1 });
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
    const write = (d: string) => { const k = this.held(d); if (k) rex.write(this.id, k).catch(console.error); };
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

  /** One key together with the held keys of the phone bar. */
  private held(d: string) {
    const arrow = /^\x1b[[O]([A-D])$/.exec(d)?.[1];
    if (!held.size || (d.length > 1 && !arrow)) return d;
    const [cmd, ctrl, alt, shift] = ['cmd', 'ctrl', 'alt', 'shift'].map(k => held.has(k));
    hold();
    if (cmd) {
      // As on the Mac. A finger cannot select here, so copy takes what is on the screen
      if (d === 'v') navigator.clipboard.readText().then(t => this.term.paste(clean(t))).catch(console.error);
      if (d === 'c') { const y = this.term.buffer.active.viewportY; if (!this.term.hasSelection()) this.term.selectLines(y, y + this.term.rows - 1); navigator.clipboard.writeText(this.term.getSelection().trim()).catch(console.error); this.term.clearSelection(); }
      if (arrow === 'A') this.term.scrollToTop();
      if (arrow === 'B') this.term.scrollToBottom();
      return ({ k: '\x0c', '\x7f': '\x15', C: '\x05', D: '\x01' } as Record<string, string>)[arrow ?? d] ?? '';
    }
    if (arrow) return `\x1b[1;${1 + Number(shift) + 2 * Number(alt) + 4 * Number(ctrl)}${arrow}`;
    if (d === '\t') return shift ? '\x1b[Z' : d;
    if (d === '\r') return shift && this.kitty ? '\x1b[13;2u' : shift || alt ? '\x1b\r' : d;
    if (d === '\x7f') return ctrl ? '\x17' : alt ? '\x1b\x7f' : d;
    let k = shift ? d.toUpperCase() : d;
    if (ctrl) k = k === ' ' ? '\0' : k === '/' ? '\x1f' : /^[a-z[\\\]^_@]$/i.test(k) ? String.fromCharCode(k.charCodeAt(0) & 31) : k;
    return alt ? '\x1b' + k : k;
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
    this.term.options.fontSize = SIZE;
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

  /** Text from the message field. A program that knows pasted text gets it in one piece, so a new line does not send it. */
  type(raw: string) {
    const text = clean(raw), paste = this.term.modes.bracketedPasteMode;
    rex.write(this.id, paste ? `\x1b[200~${text}\x1b[201~` : text).then(() => sleep(60)).then(() => rex.write(this.id, '\r')).catch(console.error);
  }
  press(key: string) {
    const arrow = this.term.modes.applicationCursorKeysMode ? '\x1bO' : '\x1b[', keys: Record<string, string> = { esc: '\x1b', tab: '\t', mode: '\x1b[Z', up: arrow + 'A', down: arrow + 'B', right: arrow + 'C', left: arrow + 'D', stop: '\x03', enter: '\r' };
    this.term.scrollToBottom();
    const k = this.held(keys[key] ?? key);
    if (k) rex.write(this.id, k).catch(console.error);
  }
  typing() { return this.box.contains(document.activeElement); }
  touch() { this.term.focus(); }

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

/* On a phone: the list, and one terminal at a time. The boards of the computer stay as they are. */
let single: Window_ | undefined;
function enter(id: string) {
  leave();
  single = new Window_(id);
  shown.set(id, single);
  $('screen').append(single.box);
  document.body.classList.add('inside');
  rex.at?.(id);
  head();
  single.start().catch(console.error);
}
function leave() {
  if (!single) return;
  hold();
  $('pad').hidden = true;
  single.stop();
  shown.delete(single.id);
  single.box.remove();
  single = undefined;
  document.body.classList.remove('inside');
  rex.at?.('');
  drawList();
}
function head() {
  const t = single && terms.get(single.id);
  if (!t) return;
  $('phone').dataset.state = t.state;
  $('name').textContent = nameOf(t);
  $('state').textContent = [t.note && t.state === 'asks' ? t.note : WORDS[t.state], short(t.folder)].filter(Boolean).join(', ');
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
  if (single?.id === id) return leave();
  shown.get(id)?.stop();
  shown.delete(id);
  const item = grid.getGridItems().find(i => i.gridstackNode?.id === id);
  if (item) grid.removeWidget(item);
  read();
}
/** Copy the places from the grid into the board. */
function read() {
  if (loading || phone.matches) return;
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
  if (!phone.matches) board().tiles = board().tiles.filter(t => terms.has(t.id));
  if (!phone.matches) board().tiles.forEach(place);
  loading = false;
  document.body.classList.toggle('none', board().tiles.length === 0);
  drawBoards(); drawList();
  if (!phone.matches) keep();
}
function show(id: string) {
  if (phone.matches) return enter(id);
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

$('leave').onclick = leave;
// The bar never takes the focus, or the keyboard goes away
$('phone').querySelectorAll<HTMLElement>('.more, .bar, #pad').forEach(b => { b.onmousedown = e => e.preventDefault(); });
$('phone').querySelectorAll<HTMLElement>('[data-key]').forEach(b => { b.onclick = () => single?.press(b.dataset.key!); });
$('phone').querySelectorAll<HTMLElement>('[data-hold]').forEach(b => { b.onclick = () => { hold(b.dataset.hold); if (held.size && b.dataset.hold !== 'shift') single?.touch(); }; });
$('add').onclick = () => { const t = single && terms.get(single.id); ask(); if (t) document.querySelector<HTMLInputElement>('#ask [name=folder]')!.value = t.folder; };
$('board').onclick = () => { const a = document.activeElement; if (a instanceof HTMLTextAreaElement) a.blur(); else single?.touch(); };
$('compose').onclick = () => { if (document.body.classList.toggle('direct')) single?.touch(); else document.querySelector<HTMLElement>('#message textarea')!.focus(); };
addEventListener('focusin', e => document.body.classList.toggle('typing', e.target instanceof HTMLTextAreaElement));
addEventListener('focusout', () => document.body.classList.remove('typing'));
{
  // Pull the round key in one direction: the arrow repeats until you let go. A tap shows four buttons.
  const s = $('stick');
  let at: [number, number] | undefined, dir = '', moved = false, timer: ReturnType<typeof setTimeout>;
  const again = () => { single?.press(dir); timer = setTimeout(again, 90); };
  s.onpointerdown = e => { s.setPointerCapture(e.pointerId); at = [e.clientX, e.clientY]; dir = ''; moved = false; };
  s.onpointermove = e => {
    if (!at) return;
    const x = e.clientX - at[0], y = e.clientY - at[1], now = Math.hypot(x, y) < 14 ? '' : Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up';
    if (now === dir) return;
    clearTimeout(timer);
    dir = now;
    if (dir) { moved = true; single?.press(dir); timer = setTimeout(again, 350); }
  };
  s.onpointerup = s.onpointercancel = () => { at = undefined; clearTimeout(timer); };
  s.onclick = () => { if (!moved) $('pad').hidden = !$('pad').hidden; moved = false; };
}
{
  const f = $<HTMLFormElement>('message'), t = f.querySelector('textarea')!;
  const grow = () => { t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight + 2, 140)}px`; };
  t.oninput = grow;
  t.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); f.requestSubmit(); } };
  f.onsubmit = e => { e.preventDefault(); if (t.value.trim()) single?.type(t.value); else single?.press('enter'); t.value = ''; grow(); };
}
$('seen').onclick = async () => {
  const d = $<HTMLDialogElement>('devices'), draw = async () => d.querySelector('ul')!.replaceChildren(...(await rex.devices!()).map(x => {
    const li = el('li'), off = el('button', '', 'Remove');
    li.append(el('b', '', x.name), el('span', '', x.here ? 'This device' : `Last time ${new Date(x.last).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`));
    off.onclick = async () => { await rex.forget!(x.id); draw().catch(() => {}); };
    li.append(off);
    return li;
  }));
  d.querySelector<HTMLElement>('footer button')!.onclick = () => d.close();
  d.showModal();
  await draw();
};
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
rex.on('gone', (why: string) => { document.body.classList.add('gone'); $('lost').textContent = why || 'Rex does not answer'; });
rex.on('list', (l: Term[]) => {
  const back = document.body.classList.contains('gone');
  document.body.classList.remove('gone');
  terms = new Map(l.map(t => [t.id, t]));
  if (back) { const again = single?.id; leave(); go(active); if (again && terms.has(again)) enter(again); return; }
  [...shown.keys()].filter(id => !terms.has(id)).forEach(remove);
  shown.forEach(w => w.name());
  head();
  drawList();
});

(async () => {
  const [first, saved] = await Promise.all([rex.list(), rex.layout()]);
  terms = new Map(first.map(t => [t.id, t]));
  boards = saved?.boards?.length ? saved.boards : [{ name: 'Now', tiles: first.filter(t => t.state === 'asks' || t.state === 'works').slice(0, 4).map(t => ({ id: t.id, w: 12, h: 14 })) }];
  go(saved?.active ?? 0);
  if (!saved && !phone.matches) requestAnimationFrame(tidy);
  // The connection of a phone ends when it sleeps: then the same terminal opens again
  const last = decodeURIComponent(location.hash.slice(1));
  if (phone.matches && terms.has(last)) enter(last);
})().catch(e => { $('empty').textContent = String(e.message ?? e); });
