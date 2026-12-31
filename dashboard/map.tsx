// The map: the parts of a dashboard on one surface without an end. Far away each part says its name and its number, near it is complete.
import { DragCursorIcon, MinusIcon, PlusIcon } from '@blocksuite/icons/rc';
import { createContext, type ReactNode, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { type Api, DRAW, goalValue, isDone, lastValue, List, pageOf, split, tone, useApi } from './dashboard';
import { at, dateColumn, dayOf, type Db, entriesOf, fitCells, type MapPlan, matches, place as placed, plus, type Row, short, sortRows, unplace, type Value, type Widget, type Zone } from './model';

const list = <T,>(v: T | T[] | null | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);
const day = (d: string) => at(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/* ---------- one step of the business ---------- */

const ofStep = (db: Db | null | undefined, title: unknown) => (db ? db.rows.filter(r => list(r.cells.Step as string).includes(String(title))) : []);
const open = (r: Row) => !isDone(r) && r.cells.Status !== 'Later';
/** The real number of a step and its next goal. */
function reach(api: Api, w: Widget, today: string) {
  const [dn, col] = split(w.now ?? '.'), [gn, gcol] = split(w.goal ?? '.');
  const db = w.now ? api.db(dn) : null, gdb = w.goal ? api.db(gn) : null, goal = gdb ? goalValue(gdb, gcol, today) : undefined;
  return { now: db ? (lastValue(db, col, today) ?? 0) : undefined, goal };
}
/** The title of the first step that is below its goal. */
const Here = createContext('');

export function Step({ w }: { w: Widget }) {
  const { api, today, edit } = useApi(), [all, setAll] = useState(false);
  const { now, goal } = reach(api, w, today), tasksDb = w.tasks ? api.db(w.tasks) : null, beliefDb = w.beliefs ? api.db(w.beliefs) : null;
  const tasks = tasksDb ? sortRows(tasksDb, ofStep(tasksDb, w.title).filter(open)) : [];
  const order = ['Wrong', 'Guess', 'Checked'], beliefs = ofStep(beliefDb, w.title).sort((a, b) => order.indexOf(String(a.cells.State)) - order.indexOf(String(b.cells.State)));
  const share = goal && goal[1] > 0 ? Math.min(1, (now ?? 0) / goal[1]) : 0;
  return (
    <div className="bm-step">
      {useContext(Here) === w.title && <span className="bm-here">We are here</span>}
      <h2>{w.title}</h2>
      {w.text && <p>{w.text}</p>}
      {now !== undefined && <div className="bm-number"><strong>{short(now)}{w.unit && <small> {w.unit}</small>}</strong>{goal && <em>of {short(goal[1])} until {day(goal[0])}</em>}{goal && <i><b style={{ width: `${share * 100}%` }} /></i>}</div>}
      {beliefs.length > 0 && <><h3>What we believe</h3><ul className="bm-beliefs">{beliefs.slice(0, all ? 99 : 1).map(r => <li key={r.id}><button type="button" onClick={() => edit(beliefDb!, r)}><span>{r.title}{r.cells.Number ? <b> {String(r.cells.Number)}</b> : null}</span><State s={String(r.cells.State ?? 'Guess')} /></button></li>)}</ul>{beliefs.length > 1 && !all && <button type="button" className="bd-more" onClick={() => setAll(true)}>{beliefs.length - 1} more</button>}</>}
      {tasks.length > 0 && <><h3>What to do next</h3><List db={tasksDb!} rows={tasks} limit={1} color={() => undefined} /></>}
      {tasksDb && !api.readonly && <button type="button" className="bd-more" onClick={() => edit(tasksDb, null, { Step: String(w.title) })}>Add a task here</button>}
      {list(w.papers).length > 0 && <div className="bm-papers">{list<any>(w.papers).map(x => { const it = typeof x === 'string' ? { to: x } : x, p = pageOf(api, it.to); return <button key={it.to} type="button" disabled={!p} onClick={e => api.open({ page: p!.id }, e)}>{it.label ?? p?.title ?? it.to}</button>; })}</div>}
    </div>
  );
}
const State = ({ s }: { s: string }) => <small className={`bm-state bm-${s.toLowerCase()}`}>{s === 'Guess' ? 'a guess' : s.toLowerCase()}</small>;

/* ---------- proposals after a talk ---------- */

type Change = { db?: string; row?: string; set?: Record<string, unknown>; add?: Record<string, unknown>; paper?: string; old?: string; new?: string; talk?: string };
type Plan = { what: string; lines: { name: string; old: string; now: string }[]; run?: () => void; why?: string };
/** What a yes really does, from the change itself and not from the words of the proposal. Without a plan there is no yes. */
function planOf(api: Api, text: string, into: string[]): Plan {
  const no = (why: string): Plan => ({ what: '', lines: [], why });
  let c: Change;
  try { c = JSON.parse(text || '{}'); } catch { return no('This proposal cannot be read.'); }
  if (c.talk) return { what: 'Claude reads this talk and proposes changes', lines: [] };
  if (c.paper) {
    const p = pageOf(api, c.paper);
    if (!p || typeof c.old !== 'string' || typeof c.new !== 'string') return no('The paper is not there.');
    return { what: `Paper: ${p.title}`, lines: [{ name: '', old: c.old, now: c.new }] }; // the job talks.mjs writes it
  }
  const db = c.db && into.includes(c.db) ? api.db(c.db) : null;
  if (!db) return no(`The table “${c.db ?? ''}” is not there.`);
  const word = (k: string, v: unknown) => (v == null || v === '' ? '' : db.columns.find(x => x.name === k)?.type === 'date' ? day(dayOf(v as Value) ?? '') : list(v as string).join(', '));
  const cells = fitCells(db, c.add ?? c.set ?? {}), row = c.add ? undefined : db.rows.find(r => r.title === c.row);
  if (c.add && !cells.Title) return no('The new row has no name.');
  if (!c.add && !row) return no(`“${c.row ?? ''}” is not in ${c.db} any more.`);
  const lines = Object.entries(cells).filter(([k]) => !(c.add && k === 'Title')).map(([k, v]) => ({ name: k, old: row ? (k === 'Title' ? row.title : word(k, row.cells[k])) : '', now: word(k, v) })).filter(l => l.old !== l.now);
  return {
    what: c.add ? `New in ${c.db}: ${cells.Title}` : `${c.db}: ${row!.title}`, lines,
    run: () => { if (c.add) api.add(db, cells); else for (const [k, v] of Object.entries(cells)) api.set(db, row!.id, k, v); },
  };
}

export function Talks({ w }: { w: Widget }) {
  const { api } = useApi();
  const db = api.db(w.from), [all, setAll] = useState(false);
  if (!db) return <div className="bm-step"><h2>{w.title ?? 'From your talks'}</h2><p>{db === null ? `There is no page “${w.from}”.` : 'Loading'}</p></div>;
  const wait = db.rows.filter(r => r.cells.State === 'Open'), talks = [...new Set(wait.map(r => String(r.cells.Talk ?? '')))], n = all ? wait.length : (w.limit ?? 5);
  const yes = (r: Row, p: Plan) => { p.run?.(); api.set(db, r.id, 'State', p.run ? 'Done' : 'Yes'); };
  let left = n;
  return (
    <div className="bm-talks">
      <h2>{w.title ?? 'From your talks'}</h2>
      {!wait.length && <p>No open proposals. After your next recorded talk, the changes stand here.</p>}
      {talks.map(t => {
        const rows = wait.filter(r => String(r.cells.Talk ?? '') === t).slice(0, Math.max(0, left)); left -= rows.length;
        return rows.length > 0 && (
          <section key={t}><h3>{t}</h3>
            {rows.map(r => {
              const p = planOf(api, String(r.cells.Change ?? ''), list<string>(w.into));
              return (
                <article key={r.id}>
                  <b>{r.title}</b>
                  {p.what && <p className="bm-what">{p.what}</p>}
                  {p.lines.map(l => <p key={l.name} className="bm-change">{l.name && <em>{l.name}</em>}{l.old && <s>{l.old}</s>}<span>{l.now || 'empty'}</span></p>)}
                  {r.cells.Quote ? <q>{String(r.cells.Quote)}</q> : null}
                  {(p.why || r.cells.Note) && <p className="bd-late">{p.why ?? String(r.cells.Note)}</p>}
                  {!api.readonly && <div>{!p.why && <button type="button" className="bd-btn bd-go" onClick={() => yes(r, p)}>Yes</button>}<button type="button" className="bd-btn" onClick={() => api.set(db, r.id, 'State', 'No')}>No</button></div>}
                </article>
              );
            })}
          </section>
        );
      })}
      {wait.length > n && <button type="button" className="bd-more" onClick={() => setAll(true)}>Show {wait.length - n} more</button>}
    </div>
  );
}

/* ---------- what a part says from far away ---------- */

function useGlance(w: Widget): { big?: string; small?: string } {
  const { api, today } = useApi();
  const count = (n: number, one: string, more = one + 's') => ({ big: String(n), small: n === 1 ? one : more });
  if (w.type === 'step') { const { now, goal } = reach(api, w, today); if (now !== undefined) return { big: short(now), small: goal ? `of ${short(goal[1])}${w.unit ? ' ' + w.unit : ''}` : w.unit }; const t = w.tasks ? ofStep(api.db(w.tasks), w.title).filter(open).length : 0; return t ? count(t, 'task') : { small: w.text }; }
  if (w.type === 'talks') { const db = api.db(w.from); return count(db ? db.rows.filter(r => r.cells.State === 'Open').length : 0, 'proposal'); }
  if (w.type === 'decide') { const db = api.db(w.from); return db ? count(db.rows.filter(r => matches(r, w.where ?? { Status: 'Open' }, api.me)).length, 'open decision') : {}; }
  if (w.type === 'view') {
    const db = api.db(w.from); if (!db) return {};
    const rows = db.rows.filter(r => matches(r, w.where, api.me));
    if (w.sum) return { big: short(rows.reduce((n, r) => n + (Number(r.cells[w.sum]) || 0), 0)), small: String(w.sum).toLowerCase() };
    const due = w.late === false ? undefined : dateColumn(db, w.date)?.name, late = due ? rows.filter(r => !isDone(r) && (dayOf(r.cells[due]) ?? '9') < today).length : 0;
    return { big: String(rows.length), small: late ? `${late} late` : due ? sortRows(db, rows)[0]?.title : '' };
  }
  if (w.type === 'calendar') {
    const all = list<any>(w.from).map(s => (typeof s === 'string' ? { db: s } : s)), g = all.some(s => s.db === 'google') ? api.google(plus(today, -62), plus(today, 190)) : [];
    const soon = [...all.flatMap(s => { const db = s.db === 'google' ? null : api.db(s.db); return db ? entriesOf(db, s.date, s.where, api.me) : []; }), ...(Array.isArray(g) ? g : [])].filter(e => e.day >= today && !e.done && (e.row || e.time)).sort((a, b) => (a.day + (a.time ?? '')).localeCompare(b.day + (b.time ?? ''))), next = soon.find(e => e.row) ?? soon[0]; // first our own dates
    return next ? { big: day(next.day), small: next.title } : {};
  }
  if (w.type === 'numbers') { const x = list<any>(w.items)[0], r = reach(api, x ?? {}, today); return r.now === undefined ? {} : { big: short(r.now), small: `${x.label}${r.goal ? `, goal ${short(r.goal[1])}` : ''}` }; }
  if (w.type === 'chart') { const real = list<any>(w.lines).find(l => l.as === 'real'), rdb = real && api.db(split(real.value)[0]), r = rdb ? (lastValue(rdb, split(real.value)[1], today) ?? 0) : 0, g = list<any>(w.lines).find(l => l.as === 'likely') ?? list<any>(w.lines).find(l => l.as === 'goal'), db = g && api.db(split(g.value)[0]), p = db && db.rows.length ? goalValue(db, split(g.value)[1], '9999') : undefined; return p ? { big: `${short(r)}${w.unit === 'euro' ? ' €' : ''}`, small: `of ${short(p[1])} until ${day(p[0])} ${p[0].slice(0, 4)}` } : {}; }
  if (w.type === 'team') return { small: list<any>(w.items).map(x => x.name).join(', ') };
  if (w.type === 'papers') return count(list(w.items).length, 'paper');
  return {};
}

/* ---------- the surface ---------- */

const FAR = 0.52;
const width = (span: number) => span * 106 - 18;

/** Where people have put it. */
const put = (p: Partial<Record<'x' | 'y' | 'px' | 'py', number>> & Record<string, any>, phone: boolean) => ({ left: (phone ? p.px : p.x) ?? 0, top: (phone ? p.py : p.y) ?? 0 });

function Card({ w, i, phone }: { w: Widget; i: number; phone: boolean }) {
  const Draw = DRAW[w.type], g = useGlance(w), now = useContext(Here) === w.title;
  return (
    <article className={`bm-card bm-is-${w.type} ${tone(w.color)} ${now ? 'bm-now' : ''}`} data-card={w.title ?? w.type} data-part={i} style={{ width: width(w.span ?? 3), ...put(w, phone) }}>
      <div className="bm-full"><Draw w={w} /></div>
      <div className="bm-far" aria-hidden>{now && <em>We are here</em>}<b>{w.title ?? ''}</b>{g.big && <strong>{g.big}</strong>}{g.small && <small>{g.small}</small>}</div>
    </article>
  );
}

function ZoneView({ z, phone }: { z: Zone; phone: boolean }) {
  return (
    <section className={`bm-zone ${z.flow ? 'bm-flow' : ''} ${tone(z.color)}`} data-zone={z.name} aria-label={z.title} style={put(z, phone)}>
      {/* Two sizes in one place: so the page does not jump between far and near */}
      <header><div><h1>{z.title}</h1>{z.text && <p>{z.text}</p>}</div><div className="bm-farhead" aria-hidden><b>{z.title}</b>{z.text && <p>{z.text}</p>}</div></header>
      <div className="bm-parts" style={{ '--wide': `${width(z.span)}px` } as React.CSSProperties}>{z.parts.map((p, i) => <Card key={`${i}${p.title}`} i={i} phone={phone} w={{ ...p, color: p.color ?? z.color }} />)}</div>
    </section>
  );
}

/** The place of an element in the measures of the surface. */
function spot(e: HTMLElement) {
  let l = 0, t = 0;
  for (let n: HTMLElement | null = e; n && !n.classList.contains('bm-world'); n = n.offsetParent as HTMLElement | null) { l += n.offsetLeft; t += n.offsetTop; }
  return { l, t, w: e.offsetWidth, h: e.offsetHeight, x: l + e.offsetWidth / 2, y: t + e.offsetHeight / 2 };
}
/** The part of the surface that has something on it. */
function bounds(world: HTMLElement) {
  const all = [...world.querySelectorAll<HTMLElement>('[data-card],[data-zone] > header')].map(spot);
  const l = Math.min(...all.map(a => a.l)) - 20, t = Math.min(...all.map(a => a.t)) - 20;
  return { l, t, w: Math.max(...all.map(a => a.l + a.w)) + 20 - l, h: Math.max(...all.map(a => a.t + a.h)) + 20 - t };
}

type Line = { d: string; tone: string; text?: string; x: number; y: number; river: boolean; side: boolean };
type View = { x: number; y: number; k: number };

/** Lines in the measures of the surface: the river through the steps of a flow, and the links between parts. */
function measure(world: HTMLElement, plan: MapPlan): Line[] {
  const box = spot;
  const find = (n: string) => [...world.querySelectorAll<HTMLElement>('[data-card],[data-zone]')].filter(e => e.dataset.card === n || e.dataset.zone === n).at(-1);
  const out: Line[] = [];
  const wire = (a: ReturnType<typeof box>, b: ReturnType<typeof box>, river: boolean, c: string, text?: string) => {
    const dx = Math.max(0, b.l - (a.l + a.w), a.l - (b.l + b.w)), dy = Math.max(0, b.t - (a.t + a.h), a.t - (b.t + b.h));
    const side = dx >= dy && dx > 0; // beside each other, else above each other
    const y = river && side ? Math.max(a.t, b.t) + 120 : 0;
    const p = side ? [b.x > a.x ? a.l + a.w : a.l, y || a.y] : [a.x, b.y > a.y ? a.t + a.h : a.t], q = side ? [b.x > a.x ? b.l : b.l + b.w, y || b.y] : [b.x, b.y > a.y ? b.t : b.t + b.h];
    const m = side ? (q[0] - p[0]) / 2 : (q[1] - p[1]) / 2, gap = Math.sign(m) * (river ? 14 : 10);
    if (side) q[0] -= gap; else q[1] -= gap;
    out.push({ d: side ? `M${p} C${p[0] + m} ${p[1]} ${q[0] - m} ${q[1]} ${q}` : `M${p} C${p[0]} ${p[1] + m} ${q[0]} ${q[1] - m} ${q}`, tone: c, text, x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, river, side });
  };
  for (const z of plan.zones.filter(z => z.flow)) z.parts.slice(1).forEach((p, i) => { const a = find(z.parts[i].title!), b = find(p.title!); if (a && b) wire(box(a), box(b), true, tone(p.color ?? z.color), p.rate); });
  for (const l of plan.links) { const a = find(l.from), b = find(l.to), z = plan.zones.find(z => z.name === l.from || z.parts.some(p => p.title === l.from)); if (a && b) wire(box(a), box(b), false, tone(z?.parts.find(p => p.title === l.from)?.color ?? z?.color), l.text); }
  return out;
}

function Surface({ plan, recipe }: { plan: MapPlan; recipe: string }) {
  const { api, today } = useApi();
  const [arrange, setArrange] = useState(false), [undo, setUndo] = useState<string[]>([]), view = useRef<View & { auto: boolean }>(undefined);
  const now = useRef({ recipe, arrange, phone: false }); now.current.recipe = recipe; now.current.arrange = arrange;
  const write = (next: string, keep = true) => { if (next === recipeOf()) return; if (keep) setUndo(u => [...u.slice(-19), recipeOf()]); api.save(next); };
  const recipeOf = () => now.current.recipe;
  const box = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null), go = useRef<(to: string) => void>(() => {});
  const [narrow, setNarrow] = useState(() => innerWidth < 700); now.current.phone = narrow;
  const [lines, setLines] = useState<Line[]>([]), [place_, setPlace] = useState('');
  // There the business waits
  const stuck = plan.zones.filter(z => z.flow).flatMap(z => z.parts).find(p => { if (p.type !== 'step') return false; const { now, goal } = reach(api, p, today); return now !== undefined && !!goal && now < goal[1]; })?.title ?? '';

  useEffect(() => {
    const el = box.current!, w = world.current!, key = 'bd:map:' + api.title();
    // The view stays when the recipe changes
    const v = (view.current ??= { x: 0, y: 0, k: 1, auto: true });
    let anim = 0, moved = false, slow = 0, area = bounds(w);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const show = () => {
      const W = el.clientWidth, H = el.clientHeight;
      v.x = Math.min(W - 80 - area.l * v.k, Math.max(80 - (area.l + area.w) * v.k, v.x)); v.y = Math.min(H - 80 - area.t * v.k, Math.max(80 - (area.t + area.h) * v.k, v.y));
      w.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.k})`;
      el.classList.toggle('bm-isfar', v.k < FAR); el.classList.toggle('bm-isvery', v.k < 0.34);
      el.style.setProperty('--k', String(v.k));
      el.style.backgroundPosition = `${v.x}px ${v.y}px`;
      clearTimeout(slow);
      slow = window.setTimeout(() => {
        const cx = (W / 2 - v.x) / v.k, cy = (H / 2 - v.y) / v.k;
        const z = [...w.querySelectorAll<HTMLElement>('[data-zone]')].find(z => [z, ...z.querySelectorAll<HTMLElement>('[data-card]')].some(e => { const r = spot(e); return cx >= r.l - 60 && cx <= r.l + r.w + 60 && cy >= r.t - 60 && cy <= r.t + r.h + 60; }));
        setPlace(v.auto ? '' : (z?.dataset.zone ?? ''));
        try { if (!v.auto) localStorage.setItem(key, JSON.stringify({ x: v.x, y: v.y, k: v.k })); else localStorage.removeItem(key); } catch { /* private window */ }
      }, 160);
    };
    const fly = (to: View) => {
      cancelAnimationFrame(anim);
      if (calm) { Object.assign(v, to); return show(); }
      const from = { ...v }, t0 = performance.now(), W = el.clientWidth / 2, H = el.clientHeight / 2;
      // The middle of the picture goes on a straight line while the size changes: no swing to the side
      const mid = (q: View) => [(W - q.x) / q.k, (H - q.y) / q.k], [ax, ay] = mid(from), [bx, by] = mid(to);
      const run = (t: number) => {
        const p = Math.min(1, (t - t0) / 420), e = 1 - (1 - p) ** 3, k = from.k * (to.k / from.k) ** e, s = to.k === from.k ? e : (1 / from.k - 1 / k) / (1 / from.k - 1 / to.k);
        v.k = k; v.x = W - (ax + (bx - ax) * s) * k; v.y = H - (ay + (by - ay) * s) * k; show();
        if (p < 1) anim = requestAnimationFrame(run);
      };
      anim = requestAnimationFrame(run);
    };
    const place = (e: HTMLElement | null, jump = false) => {
      const W = el.clientWidth, H = el.clientHeight, foot = 76, pad = W < 700 ? 14 : 40, t = e ? spot(e) : bounds(w);
      const fw = (W - 2 * pad) / t.w, fh = (H - pad - foot) / t.h, k = e ? Math.min(1.1, fw) : W < 700 ? Math.min(FAR - 0.01, fw) : Math.min(1, fw, fh); // a tall part starts at its top. On a phone "All" has the full width, and people pull it up
      const to = { k, x: (W - t.w * k) / 2 - t.l * k, y: t.h * k > H - pad - foot ? pad - t.t * k : pad + (H - pad - foot - t.h * k) / 2 - t.t * k };
      v.auto = !e;
      if (jump) { Object.assign(v, to); show(); } else fly(to);
    };
    const zoom = (f: number, px: number, py: number) => { const k = Math.min(2.2, Math.max(0.08, v.k * f)); v.x = px - (px - v.x) * (k / v.k); v.y = py - (py - v.y) * (k / v.k); v.k = k; v.auto = false; show(); };
    go.current = to => { if (to === '+' || to === '-') return zoom(to === '+' ? 1.35 : 1 / 1.35, el.clientWidth / 2, el.clientHeight / 2); place(to ? w.querySelector<HTMLElement>(`[data-zone="${CSS.escape(to)}"]`) : null); };

    const size = new ResizeObserver(() => { setNarrow(el.clientWidth < 700); setLines(measure(w, plan)); area = bounds(w); if (v.auto) place(null, true); });
    if (v.auto && !w.style.transform) try { const s = JSON.parse(localStorage.getItem(key) ?? 'null'); if (s && [s.x, s.y, s.k].every(Number.isFinite)) { Object.assign(v, s); v.auto = false; show(); } } catch { /* start with all */ }
    size.observe(el); size.observe(w);

    const local = (e: { clientX: number; clientY: number }) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
    const wheel = (e: WheelEvent) => {
      if ((e.target as Element).closest('.bm-nav')) return;
      e.preventDefault(); cancelAnimationFrame(anim);
      const [x, y] = local(e), unit = e.deltaMode ? 16 : 1;
      if (e.ctrlKey || e.metaKey) return zoom(Math.exp(-e.deltaY * unit * 0.01), x, y);
      v.x -= (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit; v.y -= (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * unit; v.auto = false; show();
    };
    let g0 = 1;
    const pinch = (e: Event) => { const g = e as Event & { scale: number; clientX: number; clientY: number }; e.preventDefault(); if (e.type === 'gesturestart') g0 = 1; else if (!fingers.size) { const [x, y] = local(g); zoom(g.scale / g0, x, y); g0 = g.scale; } };
    const fingers = new Map<number, { x: number; y: number }>();
    let last = { x: 0, y: 0, t: 0, vx: 0, vy: 0 }, start = { x: 0, y: 0 };
    // A card, or the title of a zone with all its cards: at once in the mode "Move cards", else after a hold
    let lift: { e: HTMLElement; zone: string; part?: number; dx: number; dy: number; id: number } | undefined, hold = 0;
    const take = (t: Element, id: number) => {
      const card = t.closest<HTMLElement>('[data-card]'), e = card ?? t.closest('[data-zone] > header')?.closest<HTMLElement>('[data-zone]') ?? undefined;
      if (!e || api.readonly) return;
      lift = { e, zone: e.closest<HTMLElement>('[data-zone]')!.dataset.zone!, part: card ? Number(card.dataset.part) : undefined, dx: parseFloat(e.style.left) || 0, dy: parseFloat(e.style.top) || 0, id };
      e.classList.add('bm-lift'); el.classList.add('bm-drag');
      try { el.setPointerCapture(id); } catch { /* the finger is away */ }
    };
    const drop = (keep: boolean) => {
      const l = lift; lift = undefined; clearTimeout(hold);
      if (!l) return;
      l.e.classList.remove('bm-lift'); el.classList.remove('bm-drag');
      const to = { x: Math.round((parseFloat(l.e.style.left) || 0) / 10) * 10, y: Math.round((parseFloat(l.e.style.top) || 0) / 10) * 10 };
      if (!keep || (to.x === l.dx && to.y === l.dy)) { l.e.style.left = `${l.dx}px`; l.e.style.top = `${l.dy}px`; return setLines(measure(w, plan)); }
      l.e.style.left = `${to.x}px`; l.e.style.top = `${to.y}px`; area = bounds(w); setLines(measure(w, plan)); v.auto = false; show();
      write(placed(recipeOf(), l.zone, l.part, to, now.current.phone));
    };
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      moved = false;
      if (lift) return;
      if (e.button || t.closest('.bm-nav') || (!now.current.arrange && t.closest('input, textarea, select')) || (e.pointerType === 'mouse' && t.closest('[draggable=true]') && !el.classList.contains('bm-isfar') && !now.current.arrange)) return;
      cancelAnimationFrame(anim);
      const [x, y] = local(e); fingers.set(e.pointerId, { x, y });
      clearTimeout(hold);
      if (fingers.size > 1) return;
      start = { x, y }; last = { x, y, t: e.timeStamp, vx: 0, vy: 0 };
      if (now.current.arrange) take(t, e.pointerId); else hold = window.setTimeout(() => { if (!moved && fingers.size === 1) { take(t, e.pointerId); navigator.vibrate?.(8); } }, 450);
    };
    const move = (e: PointerEvent) => {
      const f = fingers.get(e.pointerId); if (!f) return;
      const [x, y] = local(e);
      if (!moved && fingers.size === 1 && Math.hypot(x - start.x, y - start.y) < 6) return;
      clearTimeout(hold);
      if (lift) {
        if (e.pointerId !== lift.id) return;
        moved = true;
        lift.e.style.left = `${lift.dx + (x - start.x) / v.k}px`; lift.e.style.top = `${lift.dy + (y - start.y) / v.k}px`;
        return setLines(measure(w, plan));
      }
      if (!moved) { moved = true; try { el.setPointerCapture(e.pointerId); } catch { /* the finger is away */ } el.classList.add('bm-drag'); }
      if (fingers.size === 1) {
        v.x += x - last.x; v.y += y - last.y;
        const dt = Math.max(1, e.timeStamp - last.t); last = { x, y, t: e.timeStamp, vx: 0.7 * ((x - last.x) / dt) + 0.3 * last.vx, vy: 0.7 * ((y - last.y) / dt) + 0.3 * last.vy };
        fingers.set(e.pointerId, { x, y }); v.auto = false; show();
      } else {
        const other = [...fingers].find(([id]) => id !== e.pointerId)![1], d0 = Math.hypot(f.x - other.x, f.y - other.y), d1 = Math.hypot(x - other.x, y - other.y);
        v.x += (x - f.x) / 2; v.y += (y - f.y) / 2;
        fingers.set(e.pointerId, { x, y });
        if (d0 > 0) zoom(d1 / d0, (x + other.x) / 2, (y + other.y) / 2);
      }
    };
    const up = (e: PointerEvent) => {
      if (!fingers.delete(e.pointerId)) return;
      clearTimeout(hold);
      if (lift) { if (e.pointerId === lift.id) { const was = moved; drop(moved && e.type === 'pointerup'); moved = true; if (!was) window.setTimeout(() => (moved = false), 60); } return; }
      if (fingers.size === 1) { const [f] = fingers.values(); last = { ...last, x: f.x, y: f.y, t: e.timeStamp, vx: 0, vy: 0 }; return; }
      el.classList.remove('bm-drag');
      if (!moved || calm || e.pointerType === 'mouse' || e.timeStamp - last.t > 60) return;
      let { vx, vy } = last, t = performance.now(); // the surface goes on a little, as a list on a phone does
      const run = (n: number) => { const dt = Math.min(40, n - t); t = n; v.x += vx * dt; v.y += vy * dt; vx *= 0.995 ** dt; vy *= 0.995 ** dt; show(); if (Math.hypot(vx, vy) > 0.02) anim = requestAnimationFrame(run); };
      anim = requestAnimationFrame(run);
    };
    /** After a pull a click is no click. Far away a click goes nearer. */
    const click = (e: MouseEvent) => {
      const t = e.target as Element;
      if (t.closest('.bm-nav')) return;
      if (moved && e.detail) { e.preventDefault(); e.stopPropagation(); moved = false; return; }
      if (now.current.arrange && e.detail) { e.preventDefault(); e.stopPropagation(); return; }
      if (!el.classList.contains('bm-isfar') || !e.detail) return;
      e.preventDefault(); e.stopPropagation();
      const to = t.closest<HTMLElement>('[data-card]') ?? t.closest<HTMLElement>('[data-zone]');
      if (to) place(to);
    };
    const key_ = (e: KeyboardEvent) => {
      // After a click that removed its button, the page has the keys and not the map
      const t = e.target as Element, ours = el.contains(t) || (t === document.body && el.offsetParent !== null);
      if (!ours || t.closest('input, textarea, select') || document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey) return;
      const step = { ArrowLeft: [90, 0], ArrowRight: [-90, 0], ArrowUp: [0, 90], ArrowDown: [0, -90] }[e.key];
      if (step && (t === el || t === document.body)) { v.x += step[0]; v.y += step[1]; v.auto = false; show(); } else if (e.key === '+' || e.key === '=') go.current('+'); else if (e.key === '-') go.current('-'); else if (e.key === 'Escape' && (lift || now.current.arrange)) { if (lift) { drop(false); fingers.clear(); } else setArrange(false); } else if (e.key === '0' || e.key === 'Escape') go.current(''); else return;
      e.preventDefault();
    };
    const menu = (e: Event) => { if (lift || fingers.size) e.preventDefault(); }; // a long touch is a hold and no menu
    const focus = (e: FocusEvent) => { el.scrollTop = el.scrollLeft = 0; const t = e.target as HTMLElement; if (!t.matches(':focus-visible') || t.closest('.bm-nav')) return; const c = t.closest<HTMLElement>('[data-card]'), r = t.getBoundingClientRect(), b = el.getBoundingClientRect(); if (c && (v.k < FAR || r.left < b.left || r.right > b.right || r.top < b.top || r.bottom > b.bottom - 60)) place(c); };
    const on: [string, EventListener, AddEventListenerOptions?][] = [['wheel', wheel as EventListener, { passive: false }], ['gesturestart', pinch], ['gesturechange', pinch], ['pointerdown', down as EventListener], ['pointermove', move as EventListener], ['pointerup', up as EventListener], ['pointercancel', up as EventListener], ['click', click as EventListener, { capture: true }], ['focusin', focus as EventListener], ['contextmenu', menu]];
    on.forEach(([t, f, o]) => el.addEventListener(t, f, o));
    window.addEventListener('keydown', key_, true);
    return () => { clearTimeout(hold); window.removeEventListener('keydown', key_, true); on.forEach(([t, f, o]) => el.removeEventListener(t, f, o)); size.disconnect(); cancelAnimationFrame(anim); clearTimeout(slow); };
  }, [plan]); // eslint-disable-line react-hooks/exhaustive-deps

  const order = narrow ? plan.columns : plan.rows, zone = (n: string) => plan.zones.find(z => z.name === n)!;
  useLayoutEffect(() => setLines(measure(world.current!, plan)), [plan, narrow]);
  return (
    <div ref={box} className={`bm-box ${narrow ? 'bm-narrow' : ''} ${arrange ? 'bm-arrange' : ''}`} tabIndex={0} aria-label="Map. Pull to move, pinch to go nearer">
      <div ref={world} className="bm-world">
        <svg className="bm-lines" aria-hidden>
          <defs><marker id="bm-arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M1 1 7 5 1 9" fill="none" stroke="context-stroke" strokeWidth="2" /></marker></defs>
          {lines.map((l, i) => <path key={i} d={l.d} className={`${l.tone} ${l.river ? 'bm-river' : 'bm-link'}`} markerEnd="url(#bm-arrow)" />)}
        </svg>
        <Here.Provider value={stuck}>{order.map((r, i) => <div key={i} className="bm-order">{r.map(n => <ZoneView key={n} z={zone(n)} phone={narrow} />)}</div>)}</Here.Provider>
        {lines.map((l, i) => l.text && <span key={i} className={`bm-label ${l.tone} ${l.river ? 'bm-rate' : ''} ${l.side ? 'bm-side' : ''}`} style={{ left: l.x, top: l.y }}>{l.text}</span>)}
      </div>
      {arrange ? (
        <nav className="bm-nav bm-moving" aria-label="Move cards">
          <b>Pull a card, or the title of a group</b>
          <button type="button" disabled={!undo.length} onClick={() => { const last = undo.at(-1)!; setUndo(undo.slice(0, -1)); write(last, false); }}>Undo</button>
          <button type="button" onClick={() => write(unplace(recipe, narrow))}>All back</button>
          <button type="button" className="bd-go" onClick={() => setArrange(false)}>Finish</button>
        </nav>
      ) : (
        <nav className="bm-nav" aria-label="Places on the map">
          <button type="button" aria-current={place_ === ''} onClick={() => go.current('')}>All</button>
          {plan.zones.map(z => <button key={z.name} type="button" className={tone(z.color)} aria-current={place_ === z.name} onClick={() => go.current(z.name)}>{z.name}</button>)}
          <span>
            {!api.readonly && <button type="button" aria-label="Move cards" title="Move cards" onClick={() => setArrange(true)}><DragCursorIcon /></button>}
            <button type="button" className="bm-zoom" aria-label="Farther" onClick={() => go.current('-')}><MinusIcon /></button><button type="button" className="bm-zoom" aria-label="Nearer" onClick={() => go.current('+')}><PlusIcon /></button>
          </span>
        </nav>
      )}
    </div>
  );
}

const OURS = ['keydown', 'keyup', 'keypress', 'beforeinput', 'input', 'copy', 'cut', 'paste', 'pointerdown', 'pointermove', 'pointerup', 'mousedown', 'click', 'dblclick', 'contextmenu', 'focusin', 'wheel', 'dragstart', 'dragover', 'drop', 'touchstart', 'touchmove'];

/** The map fills the place of the page, also in the edgeless mode of AFFiNE. */
export function MapView({ plan, recipe, children }: { plan: MapPlan; recipe: string; children?: ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null), [layer, setLayer] = useState<HTMLElement>();
  const p = useMemo(() => plan, [JSON.stringify(plan)]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const view = anchor.current!.closest('.affine-page-viewport, .affine-edgeless-viewport'), d = document.createElement('div');
    let host = view?.parentElement ?? document.body;
    while (view && host.clientHeight < 200 && host.parentElement) host = host.parentElement; // the canvas mode and the phone have boxes without a height here
    d.className = `bd bm ${view ? '' : 'bm-alone'}`;
    OURS.forEach(t => d.addEventListener(t, e => e.stopPropagation()));
    if (view && getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.append(d); setLayer(d);
    return () => d.remove();
  }, []);
  return <><span ref={anchor} hidden />{layer && createPortal(<><Surface plan={p} recipe={recipe} />{children}</>, layer)}</>;
}
