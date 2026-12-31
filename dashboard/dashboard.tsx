// The dashboard: draws a recipe. It knows only the Api below, not AFFiNE, so the test page can show it with sample data.
import {
  ArrowLeftSmallIcon, ArrowRightSmallIcon, CloseIcon, DatabaseKanbanViewIcon, DatabaseListViewIcon, DatabaseTableViewIcon,
  DeleteIcon, DoneIcon, DragCursorIcon, EditIcon, GoogleIcon, PageIcon, PlusIcon, SettingsIcon, TimelineIcon, TodayIcon, WarningIcon,
} from '@blocksuite/icons/rc';
import { createContext, Fragment, type ReactNode, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { parse as fromYaml, stringify as toYaml } from 'yaml';

import {
  at, between, COLORS, dateColumn, dayOf, type Db, dueText, type Entry, entriesOf, groupRows, iso, matches, monday, monthDays, moved, plus, points, readRecipe, resized,
  type Recipe, type Row, short, sortRows, toValue, type Value, type Where, type Widget, WIDGETS,
} from './model';
import { MapView, Step, Talks } from './map';
import { Mark, type SymbolName } from './symbols';

export type Page = { id: string; title: string; updated?: number };
export type Api = {
  me: string;
  subscribe(run: () => void): () => void;
  version(): number;
  /** undefined: still loading. null: there is no such database. */
  db(name: string): Db | undefined | null;
  set(db: Db, row: string, column: string, value: Value): void;
  add(db: Db, cells: Record<string, Value>): void;
  pages(): Page[];
  open(to: { page?: string; row?: string; url?: string }, event?: { metaKey?: boolean }): void;
  newPage(template?: string): void;
  /** 'off': the server has no Google key. 'none': nobody has connected a calendar. */
  google(from: string, to: string): Entry[] | 'off' | 'none' | undefined;
  connectGoogle(): void;
  readonly: boolean;
  save(recipe: string): void;
  /** Show the recipe as text. */
  code(): void;
  title(): string;
  rename(title: string): void;
  /** Only in the Mac app: a page can need a newer app than this one. */
  newer?(): void;
};

type Ctx = { api: Api; today: string; colors: Record<string, string>; edit: (db: Db, row: Row | null, cells?: Record<string, Value>) => void; change?: () => void };
const C = createContext<Ctx>(null as never);
export const useApi = () => {
  const c = useContext(C);
  useSyncExternalStore(c.api.subscribe, c.api.version);
  return c;
};
const list = <T,>(v: T | T[] | null | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);
export const tone = (c?: string) => (c && (COLORS as readonly string[]).includes(c) ? `bd-${c}` : 'bd-plain');
const long = (day: string, o: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) => at(day).toLocaleDateString('en-GB', o);
const inDays = (d: string, today: string) => (n => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`))(between(today, d));
const plural = (n: number, one: string, more = one + 's') => `${n} ${n === 1 ? one : more}`;

function useDb(name: unknown) {
  const { api } = useApi();
  return typeof name === 'string' ? api.db(name) : null;
}

function Need({ db, name, children }: { db: Db | undefined | null; name: unknown; children: (db: Db) => ReactNode }) {
  if (db) return children(db);
  if (db === undefined) return <div className="bd-load" aria-label="Loading" />;
  return <p className="bd-empty">There is no database on a page with the name “{String(name)}”. Correct the name in the recipe, or make this page.</p>;
}

function People({ names }: { names: string[] }) {
  return (
    <span className="bd-who">
      {names.map(n => <span key={n} className={`bd-person ${n === 'Open' ? 'bd-nobody' : tone(COLORS[[...n].reduce((s, c) => s + c.charCodeAt(0), 0) % 8])}`} title={n === 'Open' ? 'No owner yet' : n}>{n === 'Open' ? '?' : n[0]}</span>)}
    </span>
  );
}

function useColorOf(field?: string) {
  const { colors } = useContext(C);
  return (r: Row) => { const v = field ? list(r.cells[field] as string)[0] : undefined; return v ? colors[v] : undefined; };
}

/* ---------- hero ---------- */

/** The dot pattern of the brand book: dots get larger in soft waves and dissolve at the lower edge. */
function Dots() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, parent = c.parentElement!;
    const draw = () => {
      const w = parent.clientWidth, h = parent.clientHeight, k = devicePixelRatio || 1;
      if (!w || !h) return;
      c.width = w * k; c.height = h * k;
      const g = c.getContext('2d')!, s = getComputedStyle(parent);
      const tint = s.getPropertyValue('--tint').trim(), dot = s.getPropertyValue('--dot').trim();
      g.scale(k, k);
      const edge = h - 74;
      g.fillStyle = tint; g.fillRect(0, 0, w, edge);
      const p = 9;
      for (let j = 0; j * p * 0.87 < h + p; j++) {
        const y = j * p * 0.87;
        for (let i = 0; i * p < w + p; i++) {
          const x = i * p + (j % 2 ? p / 2 : 0);
          if (y < edge - 4) {
            const v = Math.sin((x + y * 1.7) / 190) * 0.6 + Math.sin((x * 0.6 - y * 2.1) / 150 + 2) * 0.4;
            const calm = Math.max(0, Math.min(1, (x / w - 0.45) * 2.2)) * Math.max(0, 1 - y / (edge * 0.62)); // strong only at the top right, away from the text
            const r = 0.5 + Math.max(0, v) ** 1.6 * (1 + 2.6 * calm);
            g.fillStyle = dot; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
          } else {
            const t = 1 - (y - edge + 4) / (70 + Math.sin(x / 130) * 16);
            if (t > 0.03) { g.fillStyle = tint; g.beginPath(); g.arc(x, y, Math.min(5.3, t * 6), 0, 7); g.fill(); }
          }
        }
      }
    };
    draw();
    const o = new ResizeObserver(draw); o.observe(parent);
    const m = new MutationObserver(draw); m.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { o.disconnect(); m.disconnect(); };
  }, []);
  return <canvas ref={ref} className="bd-dots" aria-hidden />;
}

function PageTitle() {
  const { api } = useContext(C);
  const [t, set] = useState(api.title());
  return <h1><textarea aria-label="Name of this page" placeholder="Name of this page" rows={1} value={t} onChange={e => set(e.target.value.replace(/\n/g, ''))} onBlur={() => t.trim() !== api.title() && api.rename(t.trim())} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} /></h1>;
}

function Hero({ w }: { w: Widget }) {
  const { api, today, edit, change } = useApi();
  const dates = useDb(w.dates), tasks = useDb(w.tasks), decisions = useDb(w.decisions);
  const next = dates ? entriesOf(dates, undefined, undefined, api.me).filter(e => e.day >= today).sort((a, b) => (a.day + (a.time ?? '99')).localeCompare(b.day + (b.time ?? '99'))).slice(0, 5) : [];
  const mine = tasks ? tasks.rows.filter(r => !isDone(r) && matches(r, tasks.columns.some(c => c.name === 'Owner') ? { Owner: 'me' } : {}, api.me)) : []; // a private list has no owners
  const due = tasks && dateColumn(tasks)?.name;
  const day = (r: Row) => (due ? dayOf(r.cells[due]) : undefined);
  const late = mine.filter(r => (day(r) ?? '9') < today).length, now = mine.filter(r => day(r) === today).length;
  const soon = mine.filter(r => { const d = day(r); return d && d > today && d <= plus(today, 7); }).length;
  const open = decisions ? decisions.rows.filter(r => r.cells.Status === 'Open').length : 0;
  const parts = tasks ? [late && `${plural(late, 'task')} late`, now && `${now} due today`, soon && `${soon} due in the next seven days`].filter(Boolean) : [];
  const say = parts.length ? `You have ${parts.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : tasks ? 'You have no task for this week.' : '';
  return (
    <header className={`bd-hero ${tone(w.color ?? 'sales')}`}>
      <Dots />
      <div className="bd-hero-in">
        <div>
          {w.title === 'page' && !api.readonly ? <PageTitle key={api.title()} /> : <h1>{w.title === 'page' ? api.title() : (w.title ?? long(today))}</h1>}
          <p>{w.text ?? [w.title ? long(today) + '.' : '', say, open ? `${plural(open, 'decision')} ${open === 1 ? 'waits' : 'wait'} for an answer.` : ''].filter(Boolean).join(' ')}</p>
        </div>
        <div className="bd-hero-do">
          {list(w.buttons).map((b: any, i) => (
            <button key={i} type="button" className={i ? 'bd-btn' : 'bd-btn bd-go'} onClick={() => (b.add ? (d => d && edit(d, null))(api.db(b.add)) : b.template !== undefined ? api.newPage(b.template) : api.open({ page: b.to, url: b.url }))}>
              {b.add || b.template !== undefined ? <PlusIcon /> : null}{b.label}
            </button>
          ))}
          {change && <button type="button" className="bd-btn" onClick={change}><EditIcon />Arrange</button>}
        </div>
      </div>
      {next.length > 0 && (
        <ol className="bd-next" aria-label="Next dates">
          {next.map(e => (
            <li key={e.id}>
              <button type="button" onClick={() => edit(e.db!, e.row!)}>
                <b>{at(e.day).getDate()}</b><span>{at(e.day).toLocaleDateString('en-GB', { month: 'long' })}<small>{long(e.day, { weekday: 'long' })}{e.time ? `, ${e.time}` : `, ${inDays(e.day, today)}`}</small></span>
                <em>{e.title}</em>
              </button>
            </li>
          ))}
        </ol>
      )}
    </header>
  );
}

/* ---------- views of a database ---------- */

const VIEWS: Record<string, [string, ReactNode]> = {
  list: ['List', <DatabaseListViewIcon key="l" />], board: ['Board', <DatabaseKanbanViewIcon key="b" />], month: ['Month', <TodayIcon key="m" />], week: ['Week', <TodayIcon key="w" />],
  agenda: ['Agenda', <DatabaseListViewIcon key="a" />], timeline: ['Timeline', <TimelineIcon key="t" />], table: ['Table', <DatabaseTableViewIcon key="x" />], gallery: ['Gallery', <DatabaseKanbanViewIcon key="g" />],
};

function Head({ title, views, view, setView, children }: { title?: string; views?: string[]; view?: string; setView?: (v: string) => void; children?: ReactNode }) {
  return (
    <div className="bd-head">
      {title ? <h2>{title}</h2> : <span />}
      <div className="bd-tools">
        {children}
        {views && views.length > 1 && (
          <div className="bd-tabs" role="tablist" aria-label="View">
            {views.map(v => <button key={v} type="button" role="tab" aria-selected={v === view} onClick={() => setView!(v)}>{VIEWS[v]?.[1]}{VIEWS[v]?.[0] ?? v}</button>)}
          </div>
        )}
      </div>
    </div>
  );
}

const keep = (k: string, d: string) => { try { return localStorage.getItem('bd:' + k) ?? d; } catch { return d; } };
function useKept(key: string, first: string, ok: (v: string) => boolean) {
  const [v, set] = useState(() => { const s = keep(key, first); return ok(s) ? s : first; });
  return [ok(v) ? v : first, (n: string) => { set(n); try { localStorage.setItem('bd:' + key, n); } catch { /* private window */ } }] as const;
}

export function isDone(r: Row) { return r.cells.Status === 'Done' || r.cells.Done === true; }
function toggle(api: Api, db: Db, r: Row) {
  if (db.columns.some(c => c.name === 'Done' && c.type === 'checkbox')) return api.set(db, r.id, 'Done', !r.cells.Done);
  const o = db.columns.find(c => c.name === 'Status')?.options.map(x => x.value) ?? [];
  if (o.includes('Done')) api.set(db, r.id, 'Status', isDone(r) ? (o.find(x => x !== 'Done') ?? 'Ready') : 'Done');
}

function ViewWidget({ w }: { w: Widget }) {
  const { api, edit } = useApi();
  const db = useDb(w.from);
  const views = list(w.views).length ? (list(w.views) as string[]) : ['list'];
  const key = `${w.from}/${w.title ?? ''}`;
  const [view, setView] = useKept('view:' + key, views[0], v => views.includes(v));
  const [who, setWho] = useKept('who:' + key, w.people === 'all' ? 'All' : 'Me', v => !!v);
  const color = useColorOf(w.color);
  return (
    <Need db={db} name={w.from}>
      {db => {
        const people = db.columns.find(c => c.name === 'Owner' || c.name === 'Who');
        const names = people && w.people !== false ? people.options.map(o => o.value).filter(n => n !== api.me && db.rows.some(r => !isDone(r) && list(r.cells[people.name] as string).includes(n))) : [];
        const chosen = who === 'Me' || who === 'All' || names.includes(who) ? who : 'All';
        const where: Where = { ...w.where, ...(people && w.people !== false && chosen !== 'All' ? { [people.name]: chosen === 'Me' ? 'me' : chosen } : {}) };
        const rows = sortRows(db, db.rows.filter(r => matches(r, where, api.me)), w.sort);
        return (
          <>
            <Head title={w.title ?? db.name} views={views} view={view} setView={setView}>
              {people && w.people !== false && (
                <select aria-label="Whose" value={chosen} onChange={e => setWho(e.target.value)}>
                  <option value="Me">Mine</option><option value="All">All people</option>{names.map(n => <option key={n} value={n}>{n === 'Open' ? 'Without owner' : n}</option>)}
                </select>
              )}
              {!api.readonly && <button type="button" className="bd-icon" title={`New in ${db.name}`} aria-label={`New in ${db.name}`} onClick={() => edit(db, null, chosen !== 'All' && people ? { [people.name]: [chosen === 'Me' ? api.me : chosen] } : {})}><PlusIcon /></button>}
            </Head>
            {view === 'board' ? <Board db={db} rows={rows} by={typeof w.group === 'string' && db.columns.find(c => c.name === w.group)?.type !== 'date' ? w.group : 'Status'} color={color} date={w.date} past={w.late === false} />
              : view === 'table' ? <Table db={db} rows={rows} fields={w.fields} />
              : view === 'gallery' ? <Gallery db={db} rows={rows} fields={w.fields} color={color} />
              : view === 'timeline' ? <Timeline db={db} rows={rows} lane={w.color} color={color} date={w.date} />
              : view === 'list' ? <List db={db} rows={rows} group={w.group === 'none' ? undefined : w.group ?? (w.late === false ? undefined : dateColumn(db, w.date)?.name)} limit={w.limit} color={color} date={w.date} past={w.late === false} />
              : <Calendar entries={entriesOf(db, w.date, where, api.me, color)} view={view} add={day => edit(db, null, { [dateColumn(db, w.date)!.name]: toValue(day) })} />}
            {rows.length === 0 && view !== 'month' && view !== 'week' && <p className="bd-empty">{db.rows.length ? 'Nothing here with this choice.' : 'Nothing here yet. Add the first one with the plus sign.'} </p>}
          </>
        );
      }}
    </Need>
  );
}

function Check({ db, row }: { db: Db; row: Row }) {
  const { api } = useContext(C);
  const done = isDone(row);
  return <button type="button" className="bd-check" role="checkbox" aria-checked={done} aria-label={done ? `Open “${row.title}” again` : `Finish “${row.title}”`} disabled={api.readonly} onClick={() => toggle(api, db, row)}><DoneIcon /></button>;
}

/** The date of a row: a deadline, or with "late: false" only the day when something happened. */
function When({ day, row, past }: { day: string; row: Row; past?: boolean }) {
  const { today } = useApi();
  return past ? <time dateTime={day}>{long(day, { day: 'numeric', month: 'short' })}</time> : <time dateTime={day} className={day < today && !isDone(row) ? 'bd-late' : ''}>{dueText(day, today)}</time>;
}

type Dated = { date?: string; past?: boolean };
export function List({ db, rows, group, limit = 6, color, date, past }: { db: Db; rows: Row[]; group?: string; limit?: number; color: (r: Row) => string | undefined } & Dated) {
  const { today, edit } = useApi();
  const [all, setAll] = useState<Record<string, boolean>>({});
  const due = dateColumn(db, date)?.name, canFinish = db.columns.some(c => (c.name === 'Status' && c.options.some(o => o.value === 'Done')) || c.name === 'Done');
  const people = db.columns.find(c => c.name === 'Owner' || c.name === 'Who')?.name;
  return (
    <div className="bd-list">
      {groupRows(db, rows, group, today).filter(g => g.rows.length).map((g, gi) => {
        const n = all[g.name] ? g.rows.length : g.name === 'Later' && gi > 0 ? 0 : gi === 0 || g.name === 'Today' ? limit : Math.min(limit, 4);
        return (
          <section key={g.name}>
            {g.name && <h3 className={g.name === 'Late' ? 'bd-late' : ''}>{g.name === 'Late' && <WarningIcon />}{g.name} <span>{g.rows.length}</span></h3>}
            <ul>
              {g.rows.slice(0, n).map(r => {
                const d = due ? dayOf(r.cells[due]) : undefined;
                return (
                  <li key={r.id} className={`${tone(color(r))} ${isDone(r) ? 'bd-done' : ''}`}>
                    {canFinish ? <Check db={db} row={r} /> : <i className="bd-bullet" />}
                    <button type="button" className="bd-title" onClick={() => edit(db, r)}>{r.title}{r.cells.Result ? <small className="bd-result">{String(r.cells.Result)}</small> : null}</button>
                    {people && <People names={list(r.cells[people] as string)} />}
                    {d && <When day={d} row={r} past={past} />}
                  </li>
                );
              })}
            </ul>
            {g.rows.length > n && <button type="button" className="bd-more" onClick={() => setAll({ ...all, [g.name]: true })}>{n ? `Show ${g.rows.length - n} more` : `Show all ${g.rows.length}`}</button>}
          </section>
        );
      })}
    </div>
  );
}

function Board({ db, rows, by, color, date, past }: { db: Db; rows: Row[]; by: string; color: (r: Row) => string | undefined } & Dated) {
  const { api, today, edit } = useApi();
  const [over, setOver] = useState('');
  const due = dateColumn(db, date)?.name, people = db.columns.find(c => c.name === 'Owner' || c.name === 'Who')?.name, multi = db.columns.find(c => c.name === by)?.type === 'multi-select';
  const [more, setMore] = useState<Record<string, number>>({});
  return (
    <div className="bd-board">
      {groupRows(db, rows, by, today).map(g => (
        <section key={g.name} className={over === g.name ? 'bd-over' : ''}
          onDragOver={e => { e.preventDefault(); if (over !== g.name) setOver(g.name); }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(''); }}
          onDrop={e => { e.preventDefault(); e.stopPropagation(); setOver(''); const id = e.dataTransfer.getData('text/bd-row'); if (id && g.name !== 'Empty') api.set(db, id, by, multi ? [g.name] : g.name); }}>
          <h3>{g.name} <span>{g.rows.length}</span></h3>
          <div>
            {g.rows.slice(0, more[g.name] ?? 8).map(r => {
              const d = due ? dayOf(r.cells[due]) : undefined;
              return (
                <article key={r.id} className={tone(color(r))} draggable={!api.readonly} onDragStart={e => { e.stopPropagation(); e.dataTransfer.setData('text/bd-row', r.id); e.dataTransfer.effectAllowed = 'move'; }}>
                  <button type="button" className="bd-title" onClick={() => edit(db, r)}>{r.title}</button>
                  <footer>{d && <When day={d} row={r} past={past} />}{people && <People names={list(r.cells[people] as string)} />}</footer>
                </article>
              );
            })}
            {g.rows.length > (more[g.name] ?? 8) && <button type="button" className="bd-more" onClick={() => setMore({ ...more, [g.name]: (more[g.name] ?? 8) + 20 })}>Show {g.rows.length - (more[g.name] ?? 8)} more</button>}
          </div>
        </section>
      ))}
    </div>
  );
}

const show = (v: Value, type: string) => (v == null || v === '' ? '' : type === 'date' ? long(dayOf(v)!, { day: 'numeric', month: 'short', year: 'numeric' }) : type === 'checkbox' ? (v ? 'Yes' : 'No') : typeof v === 'number' ? v.toLocaleString('en-GB') : list(v as string).join(', '));

function Table({ db, rows, fields }: { db: Db; rows: Row[]; fields?: string[] }) {
  const { edit } = useApi();
  const cols = fields ? fields.flatMap(f => db.columns.filter(c => c.name === f)) : db.columns.filter(c => c.type !== 'title').slice(0, 5);
  return (
    <div className="bd-scroll"><table>
      <thead><tr><th>Title</th>{cols.map(c => <th key={c.id}>{c.name}</th>)}</tr></thead>
      <tbody>{rows.slice(0, 200).map(r => <tr key={r.id}><th scope="row"><button type="button" className="bd-title" onClick={() => edit(db, r)}>{r.title}</button></th>{cols.map(c => <td key={c.id} className={c.type === 'number' ? 'bd-num' : ''}>{show(r.cells[c.name], c.type)}</td>)}</tr>)}</tbody>
    </table></div>
  );
}

function Gallery({ db, rows, fields, color }: { db: Db; rows: Row[]; fields?: string[]; color: (r: Row) => string | undefined }) {
  const { edit } = useApi();
  const cols = (fields ?? []).flatMap(f => db.columns.filter(c => c.name === f));
  return <div className="bd-gallery">{rows.slice(0, 60).map(r => <button key={r.id} type="button" className={tone(color(r))} onClick={() => edit(db, r)}><strong>{r.title}</strong>{cols.map(c => <span key={c.id}>{show(r.cells[c.name], c.type)}</span>)}</button>)}</div>;
}

/** Lanes by color field, one mark for each date. Marks that would touch go to the next line. */
function Timeline({ db, rows, lane, color, date }: { db: Db; rows: Row[]; lane?: string; color: (r: Row) => string | undefined; date?: string }) {
  const { today, edit } = useApi();
  const col = dateColumn(db, date)?.name;
  const from = monday(today), weeks = 18, px = 86;
  const box = useRef<HTMLDivElement>(null);
  const lanes = groupRows(db, rows.filter(r => { const d = col && dayOf(r.cells[col]); return d && d >= from && d < plus(from, weeks * 7); }), lane, today).filter(g => g.rows.length);
  return (
    <div className="bd-scroll bd-timeline" ref={box}>
      <div style={{ width: weeks * px + 230 }}>
        <div className="bd-weeks">{Array.from({ length: weeks }, (_, i) => { const d = plus(from, i * 7); return <span key={d} style={{ width: px }}>{at(d).getDate() <= 7 || i === 0 ? long(d, { day: 'numeric', month: 'short' }) : at(d).getDate()}</span>; })}</div>
        {lanes.map(g => {
          const ends: number[] = [];
          const marks = sortRows(db, g.rows, col).map(r => {
            const x = (between(from, dayOf(r.cells[col!])!) / 7) * px;
            let y = ends.findIndex(e => e < x);
            if (y < 0) y = ends.length;
            ends[y] = x + 212;
            return { r, x, y };
          });
          return (
            <section key={g.name}>
              {g.name && <h3>{g.name}</h3>}
              <div style={{ height: ends.length * 34 }}>
                <i className="bd-today" style={{ left: (between(from, today) / 7) * px }} />
                {marks.map(({ r, x, y }) => <button key={r.id} type="button" className={tone(color(r))} style={{ left: x, top: y * 34 }} title={r.title} onClick={() => edit(db, r)}><i /><b>{at(dayOf(r.cells[col!])!).getDate()}</b> {r.title}</button>)}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- calendar ---------- */

function Calendar({ entries, view, add, google, limit = 8 }: { entries: Entry[]; view: string; limit?: number; add?: (day: string) => void; google?: ReactNode }) {
  const { api, today, edit } = useApi();
  const [day, setDay] = useState(today);
  const [wide, setWide] = useState(true), [paged, setPaged] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const o = new ResizeObserver(([e]) => setWide(e.contentRect.width > 640)); o.observe(box.current!); return () => o.disconnect(); }, []);
  const by = useMemo(() => { const m = new Map<string, Entry[]>(); for (const e of entries) (m.get(e.day) ?? m.set(e.day, []).get(e.day)!).push(e); for (const l of m.values()) l.sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '')); return m; }, [entries]);
  const go = (n: number) => { if (view === 'week') return setDay(plus(day, 7 * n)); setPaged(true); const d = at(day.slice(0, 8) + '01'); if (paged || n < 0) d.setMonth(d.getMonth() + (paged ? n : 0)); else d.setMonth(d.getMonth() + 1); setDay(iso(d)); };
  const open = (e: Entry) => (e.row ? edit(e.db!, e.row) : undefined);
  const drop = (ev: React.DragEvent, d: string) => { ev.preventDefault(); ev.stopPropagation(); const e = entries.find(x => x.id === ev.dataTransfer.getData('text/bd-entry')); if (e?.row && e.day !== d) api.set(e.db!, e.row.id, e.date!, toValue(d)); };
  const Item = ({ e, full }: { e: Entry; full?: boolean }) => (
    <button type="button" className={`bd-item ${tone(e.color)} ${e.row ? '' : 'bd-outside'} ${e.done ? 'bd-done' : ''}`} title={`${e.time ? e.time + ' ' : ''}${e.title} (${e.source})`} draggable={!!e.row && !api.readonly}
      onDragStart={ev => { ev.stopPropagation(); ev.dataTransfer.setData('text/bd-entry', e.id); ev.dataTransfer.effectAllowed = 'move'; }} onClick={() => open(e)}>
      {e.time && <b>{e.time}</b>}<span>{e.title}</span>{full && <small>{e.source}</small>}
    </button>
  );
  // The day that you chose, and what comes after it
  const Day = ({ d }: { d: string }) => {
    let left = 7;
    const more = [...by.keys()].filter(x => x > d).sort().flatMap(x => { const l = left > 0 ? by.get(x)!.slice(0, left) : []; left -= l.length; return l.length ? [[x, l] as const] : []; });
    return (
      <div className="bd-day">
        <h3>{d === today ? 'Today' : long(d)}{add && !api.readonly && <button type="button" className="bd-more" onClick={() => add(d)}>Add</button>}</h3>
        {(by.get(d) ?? []).map(e => <Item key={e.id} e={e} full />)}{!by.get(d) && <p className="bd-empty">Nothing on this day.</p>}
        {!wide && more.map(([x, l]) => <Fragment key={x}><h3>{long(x)}</h3>{l.map(e => <Item key={e.id} e={e} />)}</Fragment>)}
      </div>
    );
  };
  const rolling = view === 'month' && day >= monday(today) && day <= plus(monday(today), 34) && !paged;
  const days = view === 'week' ? Array.from({ length: 7 }, (_, i) => plus(monday(day), i)) : rolling ? Array.from({ length: 35 }, (_, i) => plus(monday(today), i)) : monthDays(day);
  const month = day.slice(0, 7);
  if (view === 'agenda') {
    let left = limit; // always complete days
    const own = new Map([...by].map(([d, l]) => [d, l.filter(e => !e.many)] as const).filter(x => x[1].length)); // a holiday of some weeks is no next date
    const next = [...own.keys()].filter(d => d >= today).sort().filter(d => { const ok = left > 0; left -= own.get(d)!.length; return ok; });
    return <div ref={box} className="bd-agenda">{google}{next.length ? next.map(d => <section key={d}><h3><b>{at(d).getDate()}</b><span>{long(d, { weekday: 'long' })}<small>{long(d, { month: 'long' })}</small></span></h3><div>{own.get(d)!.map(e => <Item key={e.id} e={e} full />)}</div></section>) : <p className="bd-empty">No dates from today on.</p>}</div>;
  }
  return (
    <div ref={box} className={`bd-cal ${wide ? 'bd-wide' : ''} bd-${view}`}>
      <div className="bd-calnav">
        <strong>{view === 'week' ? `${long(days[0], { day: 'numeric', month: 'long' })} to ${long(days[6], { day: 'numeric', month: 'long' })}` : rolling ? 'The next five weeks' : long(day, { month: 'long', year: 'numeric' })}</strong>
        <button type="button" className="bd-icon" aria-label={view === 'week' ? 'Week before' : 'Month before'} onClick={() => go(-1)}><ArrowLeftSmallIcon /></button>
        <button type="button" className="bd-btn" onClick={() => { setDay(today); setPaged(false); }}>Today</button>
        <button type="button" className="bd-icon" aria-label={view === 'week' ? 'Next week' : 'Next month'} onClick={() => go(1)}><ArrowRightSmallIcon /></button>
        {google}
      </div>
      <div className="bd-grid" role="grid">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(n => <div key={n} className="bd-dow">{n}</div>)}
        {days.map(d => {
          const l = by.get(d) ?? [], max = view === 'week' ? 40 : 3;
          return (
            <div key={d} role="gridcell" className={`bd-cell ${d === today ? 'bd-now' : ''} ${view === 'month' && (rolling ? d < today : !d.startsWith(month)) ? 'bd-other' : ''} ${d === day && !wide ? 'bd-sel' : ''}`} onDragOver={e => e.preventDefault()} onDrop={e => drop(e, d)} onDoubleClick={() => add?.(d)}>
              <button type="button" className="bd-date" aria-label={`${long(d)}, ${plural(l.length, 'entry', 'entries')}`} onClick={() => setDay(d)}>{at(d).getDate() === 1 && wide ? long(d, { day: 'numeric', month: 'short' }) : at(d).getDate()}</button>
              {wide ? <>{l.slice(0, max).map(e => <Item key={e.id} e={e} />)}{l.length > max && <button type="button" className="bd-more" onClick={() => setDay(d)}>{l.length - max} more</button>}</> : <span className="bd-marks">{l.slice(0, 4).map(e => <i key={e.id} className={tone(e.color)} />)}</span>}
            </div>
          );
        })}
      </div>
      {(!wide || (by.get(day)?.length ?? 0) > 3) && view === 'month' && <Day d={day} />}
    </div>
  );
}

function CalendarWidget({ w }: { w: Widget }) {
  const { api, today, colors, edit } = useApi();
  const views = list(w.views).length ? (list(w.views) as string[]) : ['month', 'week', 'agenda'];
  const [view, setView] = useKept('cal:' + (w.title ?? ''), views[0], v => views.includes(v));
  const sources = list(w.from).map((s: any) => (typeof s === 'string' ? { db: s } : s));
  const dbs = sources.filter(s => s.db !== 'google').map(s => ({ s, db: api.db(s.db) }));
  const g = sources.some(s => s.db === 'google') ? api.google(plus(today, -62), plus(today, 190)) : [];
  const missing = dbs.filter(x => x.db === null);
  const entries = [...dbs.flatMap(({ s, db }) => (db ? entriesOf(db, s.date, s.where, api.me, r => s.color ?? colors[String(list(r.cells[w.color ?? 'Business'] as string)[0])]) : [])), ...(Array.isArray(g) ? g : [])];
  const first = dbs.find(x => x.db)?.db;
  return (
    <>
      <Head title={w.title ?? 'Calendar'} views={views} view={view} setView={setView} />
      {missing.map(x => <p key={x.s.db} className="bd-empty">There is no database on a page with the name “{x.s.db}”.</p>)}
      <Calendar entries={entries} view={view} limit={w.limit} add={first ? d => edit(first, null, { [dateColumn(first)!.name]: toValue(d) }) : undefined}
        google={g === 'none' ? <button type="button" className="bd-btn" onClick={() => api.connectGoogle()}><GoogleIcon />Connect Google Calendar</button> : null} />
    </>
  );
}

/* ---------- decisions ---------- */

function Decide({ w }: { w: Widget }) {
  const { api, today, colors, edit } = useApi();
  const db = useDb(w.from);
  const [own, setOwn] = useState<string>(), [text, setText] = useState(''), [all, setAll] = useState(false);
  return (
    <Need db={db} name={w.from}>
      {db => {
        const rows = sortRows(db, db.rows.filter(r => matches(r, w.where ?? { Status: 'Open' }, api.me)));
        const n = all ? rows.length : (w.limit ?? 3);
        const save = (r: Row, answer: string) => { api.set(db, r.id, 'Answer', answer); api.set(db, r.id, 'Status', 'Decided'); setOwn(undefined); setText(''); };
        return (
          <>
            <Head title={w.title ?? 'Decisions'}><span className="bd-count">{rows.length ? `${rows.length} open` : ''}</span></Head>
            {rows.length === 0 && <p className="bd-empty">No decision is open.</p>}
            <div className="bd-decide">
              {rows.slice(0, n).map(r => {
                const by = dayOf(r.cells[dateColumn(db)?.name ?? '']), advice = String(r.cells.Advice ?? '');
                return (
                  <article key={r.id} className={tone(colors[String(r.cells.Business)])}>
                    <header>{by && <time className={by < today ? 'bd-late' : ''}>{by < today ? dueText(by, today) : `Until ${dueText(by, today)}`}</time>}<span>{String(r.cells.Business ?? '')}</span></header>
                    <h3><button type="button" className="bd-title" onClick={() => edit(db, r)}>{r.title}</button></h3>
                    {advice && <p><b>Advice:</b> {advice}</p>}
                    {own === r.id ? (
                      <form onSubmit={e => { e.preventDefault(); if (text.trim()) save(r, text.trim()); }}>
                        <textarea autoFocus value={text} onChange={e => setText(e.target.value)} aria-label="Your decision" placeholder="Write your decision" />
                        <div><button className="bd-btn bd-go" disabled={!text.trim()}>Save decision</button><button type="button" className="bd-btn" onClick={() => setOwn(undefined)}>Cancel</button></div>
                      </form>
                    ) : !api.readonly && (
                      <div className="bd-row">{advice && <button type="button" className="bd-btn bd-go" onClick={() => save(r, advice)}>Take this advice</button>}<button type="button" className="bd-btn" onClick={() => { setOwn(r.id); setText(''); }}>{advice ? 'Decide differently' : 'Decide'}</button></div>
                    )}
                  </article>
                );
              })}
            </div>
            {rows.length > n && <button type="button" className="bd-more" onClick={() => setAll(true)}>Show {rows.length - n} more</button>}
          </>
        );
      }}
    </Need>
  );
}

/* ---------- numbers and chart ---------- */

/** "Weekly numbers.Offers": the last value until today. */
export function lastValue(db: Db, column: string, today: string) {
  const p = points(db, undefined, column).filter(x => x[0] <= today);
  return p.at(-1)?.[1];
}
export function goalValue(db: Db, column: string, today: string) {
  const p = points(db, undefined, column);
  return (p.find(x => x[0] >= today && x[1] > 0) ?? p.at(-1)) as [string, number] | undefined;
}
export const split = (s: unknown) => { const i = String(s).indexOf('.'); return [String(s).slice(0, i), String(s).slice(i + 1)]; };

function Numbers({ w }: { w: Widget }) {
  const { api, today } = useApi();
  return (
    <>
      {w.title && <Head title={w.title} />}
      <div className="bd-numbers">
        {list(w.items).map((x: any, i) => {
          const [dn, col] = split(x.now), [gn, gcol] = split(x.goal ?? '.');
          const db = api.db(dn), gdb = x.goal ? api.db(gn) : null;
          const now = db ? lastValue(db, col, today) : undefined, goal = gdb ? goalValue(gdb, gcol, today) : undefined;
          const share = goal && goal[1] > 0 ? Math.min(1, (now ?? 0) / goal[1]) : 0;
          return (
            <div key={i} className={tone(x.color)}>
              <span>{x.label}</span>
              <strong>{now === undefined ? (db === null ? '?' : '0') : short(now)}{x.unit && <small> {x.unit}</small>}</strong>
              {goal && <><i role="img" aria-label={`${Math.round(share * 100)} percent of the goal`}><b style={{ width: `${share * 100}%` }} /></i><em>{short(goal[1])}{x.unit ? ` ${x.unit}` : ''} until {long(goal[0], { day: 'numeric', month: 'short' })}</em></>}
            </div>
          );
        })}
      </div>
    </>
  );
}

function Chart({ w }: { w: Widget }) {
  const { api, today } = useApi();
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640), [hover, setHover] = useState<string>(), [table, setTable] = useState(false);
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width))); o.observe(box.current!); return () => o.disconnect(); }, []);
  const lines = list(w.lines).map((l: any) => { const [n, y] = split(l.value); const db = api.db(n); return { name: String(l.label), kind: String(l.as ?? (l.color ? 'plain' : 'goal')), tone: l.color ? tone(l.color) : '', db, p: db ? points(db, undefined, y).filter(x => ((l.as ? l.as !== 'real' : !l.color) || x[0] <= today) && (!w.until || x[0] <= w.until)) : [] }; });
  const days = [...new Set(lines.flatMap(l => l.p.map(p => p[0])))].sort(), H = 250, L = 46, R = 92, T = 14, B = 26;
  const body = () => {
    if (days.length < 2) return <p className="bd-empty">{lines.some(l => l.db === null) ? 'A database of this chart does not exist.' : 'The chart starts with two dates.'}</p>;
    const max = Math.max(...lines.flatMap(l => l.p.map(p => p[1])), 1), step = [1, 2, 2.5, 5, 10].map(k => k * 10 ** Math.floor(Math.log10(max / 3))).find(s => max / s <= 4)!, top = Math.ceil(max / step) * step;
    const span = between(days[0], days.at(-1)!), x = (d: string) => L + (between(days[0], d) / span) * (W - L - R), y = (v: number) => T + (1 - v / top) * (H - T - B);
    const near = (e: React.PointerEvent<SVGSVGElement>) => { const px = e.clientX - e.currentTarget.getBoundingClientRect().left; setHover(days.reduce((a, b) => (Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a))); };
    const valueAt = (p: [string, number][], d: string) => p.filter(q => q[0] <= d).at(-1)?.[1];
    // Names at the ends of the lines must not touch
    const ends = lines.filter(l => l.p.length).map(l => ({ l, y: y(l.p.at(-1)![1]), x: x(l.p.at(-1)![0]) })).sort((a, b) => a.y - b.y);
    for (const e of ends) if (e.l.kind === 'real') e.y -= 14; // the real line is short at the start: its name stands above
    ends.forEach((e, i) => { if (i && e.y < ends[i - 1].y + 16 && Math.abs(e.x - ends[i - 1].x) < 90) e.y = ends[i - 1].y + 16; });
    const months = days.filter((d, i) => i === 0 || d.slice(0, 7) !== days[i - 1].slice(0, 7)), skip = Math.ceil(months.length / ((W - L - R) / 46));
    return (
      <div className="bd-plot">
        <svg width={W} height={H} role="img" aria-label={`${w.title ?? 'Chart'}: ${lines.map(l => `${l.name} ${l.p.at(-1)?.[1] ?? 0}`).join(', ')}`} onPointerMove={near} onPointerLeave={() => setHover(undefined)}>
          {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map(v => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="bd-gridline" /><text x={L - 8} y={y(v) + 4} textAnchor="end">{short(v)}</text></g>)}
          {months.filter((_, i) => i % skip === 0).map(d => <text key={d} x={x(d)} y={H - 6} textAnchor="middle">{long(d, { month: 'short' })}</text>)}
          {today >= days[0] && today <= days.at(-1)! && <line x1={x(today)} x2={x(today)} y1={T} y2={H - B} className="bd-nowline" />}
          {lines.map(l => <g key={l.name} className={`bd-line-${l.kind} ${l.tone}`}><path d={l.p.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('')} />{l.kind === 'real' && l.p.length > 0 && <circle cx={x(l.p.at(-1)![0])} cy={y(l.p.at(-1)![1])} r={5} />}</g>)}
          {ends.map(e => <text key={e.l.name} x={e.x + 9} y={e.y + 4} className="bd-end">{e.l.name}</text>)}
          {hover && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="bd-hover" />}
        </svg>
        {hover && <div className="bd-tip" style={{ left: Math.min(x(hover) + 10, W - 190) }}><time>{long(hover, { day: 'numeric', month: 'long' })}</time>{lines.map(l => { const v = valueAt(l.p, hover); return v === undefined ? null : <div key={l.name} className={`bd-line-${l.kind} ${l.tone}`}><svg width="18" height="8"><path d="M0 4H18" /></svg><b>{v.toLocaleString('en-GB')}{w.unit ? ` ${w.unit}` : ''}</b> {l.name}</div>; })}</div>}
      </div>
    );
  };
  return (
    <>
      <Head title={w.title ?? 'Chart'}>{days.length > 1 && <button type="button" className="bd-icon" aria-pressed={table} title={table ? 'Show the lines' : 'Show the numbers'} aria-label={table ? 'Show the lines' : 'Show the numbers'} onClick={() => setTable(!table)}>{table ? <TimelineIcon /> : <DatabaseTableViewIcon />}</button>}</Head>
      <div ref={box}>{table ? <div className="bd-scroll"><table><thead><tr><th>Date</th>{lines.map(l => <th key={l.name} className="bd-num">{l.name}</th>)}</tr></thead><tbody>{days.map(d => <tr key={d}><th scope="row">{long(d, { day: 'numeric', month: 'short', year: 'numeric' })}</th>{lines.map(l => <td key={l.name} className="bd-num">{l.p.find(p => p[0] === d)?.[1].toLocaleString('en-GB') ?? ''}</td>)}</tr>)}</tbody></table></div> : body()}</div>
    </>
  );
}

/* ---------- links ---------- */

export const pageOf = (api: Api, to: unknown) => { const p = api.pages(); return p.find(x => x.id === to) ?? p.find(x => x.title === to); };

function Doors({ w }: { w: Widget }) {
  const { api, today } = useApi();
  return (
    <>
      {w.title && <Head title={w.title} />}
      <div className={`bd-doors ${w.style === 'small' ? 'bd-small' : ''}`}>
        {list(w.items).map((x: any, i) => {
          const tasks = x.tasks && api.db(x.tasks.from), dates = x.dates && api.db(x.dates.from);
          const open: Row[] = tasks ? tasks.rows.filter((r: Row) => matches(r, { Status: 'not Done', ...x.tasks.where }, api.me)) : [];
          const late = tasks ? open.filter(r => (dayOf(r.cells[dateColumn(tasks)?.name ?? '']) ?? '9') < today).length : 0;
          const next = dates ? entriesOf(dates, undefined, x.dates.where, api.me).filter(e => e.day >= today).sort((a, b) => a.day.localeCompare(b.day))[0] : undefined;
          return (
            <article key={i} className={tone(x.color)}>
              <button type="button" className="bd-door" onClick={e => api.open({ page: x.to, url: x.url }, e)}>
                {x.symbol && <Mark name={x.symbol as SymbolName} />}
                <strong>{x.title}</strong>
                {x.text && <span>{x.text}</span>}
              </button>
              {(tasks || next) && <p>{tasks && <span>{plural(open.length, 'open task')}{late > 0 && <b> {late} late</b>}</span>}{next && <span>{long(next.day, { day: 'numeric', month: 'short' })}: {next.title}</span>}</p>}
              {x.links && <ul>{list(x.links).map((l: any) => { const to = typeof l === 'string' ? l : l.to; return <li key={to}><button type="button" onClick={e => api.open({ page: to }, e)}>{typeof l === 'string' ? l : l.label}</button></li>; })}</ul>}
            </article>
          );
        })}
      </div>
    </>
  );
}

function Papers({ w }: { w: Widget }) {
  const { api } = useApi();
  return (
    <>
      <Head title={w.title ?? 'Important papers'} />
      <div className="bd-papers">
        {list(w.items).map((x: any) => {
          const it = typeof x === 'string' ? { to: x } : x, p = pageOf(api, it.to);
          return (
            <button key={it.to} type="button" className={tone(it.color)} disabled={!p} onClick={e => api.open({ page: p!.id }, e)}>
              <span className="bd-sheet"><b>{it.label ?? p?.title ?? it.to}</b>{it.text && <i>{it.text}</i>}</span>
              <small>{p ? (p.updated ? `Changed ${ago(p.updated)}` : '') : 'This page does not exist'}</small>
            </button>
          );
        })}
      </div>
    </>
  );
}

function ago(t: number) {
  const m = Math.round((Date.now() - t) / 6e4);
  return m < 2 ? 'now' : m < 60 ? `${m} minutes ago` : m < 1440 ? `${plural(Math.round(m / 60), 'hour')} ago` : m < 43200 ? `${plural(Math.round(m / 1440), 'day')} ago` : new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function Recent({ w }: { w: Widget }) {
  const { api } = useApi();
  const pages = api.pages().filter(p => p.title).sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0)).slice(0, w.limit ?? 8);
  return <><Head title={w.title ?? 'Changed last'} /><ul className="bd-recent">{pages.map(p => <li key={p.id}><button type="button" onClick={e => api.open({ page: p.id }, e)}><PageIcon /><span>{p.title}</span><small>{p.updated ? ago(p.updated) : ''}</small></button></li>)}</ul></>;
}

function Team({ w }: { w: Widget }) {
  const { api, today } = useApi();
  return (
    <>
      <Head title={w.title ?? 'Team'} />
      <ul className="bd-team">
        {list(w.items).map((x: any) => {
          const db = x.tasks ? api.db(x.tasks) : null, open = db ? db.rows.filter(r => matches(r, { Owner: x.name, Status: 'not Done' })) : [], due = db && dateColumn(db)?.name;
          const next = due ? sortRows(db!, open).find(r => (dayOf(r.cells[due]) ?? '') >= today) : undefined;
          return <li key={x.name} className={tone(x.color)}><button type="button" onClick={e => (x.to || x.url) && api.open({ page: x.to, url: x.url }, e)}><Mark name={(x.symbol ?? 'people') as SymbolName} /><span><strong>{x.name}</strong>{x.text}</span><small>{db ? plural(open.length, 'open task') : ''}{next ? <em>Next: {next.title}</em> : null}</small></button></li>;
        })}
      </ul>
    </>
  );
}

function TextWidget({ w }: { w: Widget }) {
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/).map((x, i) => (x.startsWith('**') ? <strong key={i}>{x.slice(2, -2)}</strong> : <Fragment key={i}>{x}</Fragment>));
  return <>{w.title && <Head title={w.title} />}<div className={`bd-text ${w.color ? tone(w.color) : ''}`}>{String(w.text).trim().split(/\n{2,}/).map((p, i) => (p.startsWith('- ') ? <ul key={i}>{p.split('\n').map((l, j) => <li key={j}>{inline(l.replace(/^- /, ''))}</li>)}</ul> : <p key={i}>{inline(p)}</p>))}</div></>;
}

export const DRAW: Record<string, (p: { w: Widget }) => ReactNode> = { hero: Hero, view: ViewWidget, calendar: CalendarWidget, decide: Decide, numbers: Numbers, chart: Chart, doors: Doors, papers: Papers, recent: Recent, team: Team, text: TextWidget, step: Step, talks: Talks };

/* ---------- one row in a side panel ---------- */

function Panel({ db, row, first, close }: { db: Db; row: Row | null; first?: Record<string, Value>; close: () => void }) {
  const { api } = useContext(C);
  const ref = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(row?.title ?? '');
  const [cells, setCells] = useState<Record<string, Value>>(() => ({ ...(row ? row.cells : {}), ...(!row && db.columns.some(c => c.name === 'Status') ? { Status: db.columns.find(c => c.name === 'Status')!.options[0]?.value } : {}), ...(!row && db.columns.find(c => c.name === 'Owner')?.options.some(o => o.value === api.me) ? { Owner: [api.me] } : {}), ...first }));
  useEffect(() => { ref.current!.showModal(); if (!row) ref.current!.querySelector('textarea')!.focus(); }, []);
  const change = (name: string, v: Value) => { setCells(c => ({ ...c, [name]: v })); if (row) api.set(db, row.id, name, v); };
  const done = () => { ref.current?.close(); };
  const cols = db.columns.filter(c => ['select', 'multi-select', 'date', 'number', 'checkbox', 'rich-text', 'link', 'progress'].includes(c.type));
  return (
    <dialog ref={ref} className="bd-panel" onClose={close} onClick={e => { if (e.target === ref.current) done(); }} onKeyDown={e => e.stopPropagation()}>
      <form onSubmit={e => { e.preventDefault(); if (!row && title.trim()) api.add(db, { ...cells, Title: title.trim() }); done(); }}>
        <header><span>{db.name}</span>{row && <button type="button" className="bd-btn" onClick={e => { done(); api.open({ page: db.docId, row: row.id }, e); }}>Open the page</button>}<button type="button" className="bd-icon" aria-label="Close" onClick={done}><CloseIcon /></button></header>
        <textarea className="bd-name" aria-label="Title" placeholder="What must be done?" rows={2} readOnly={api.readonly} value={title} onChange={e => setTitle(e.target.value)} onBlur={() => row && title.trim() && title !== row.title && api.set(db, row.id, 'Title', title.trim())} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form!.requestSubmit(); } }} />
        <fieldset disabled={api.readonly}>
          {cols.map(c => {
            const v = cells[c.name];
            return (
              <div key={c.id} className="bd-field">
                <label htmlFor={`bd-${c.id}`}>{c.name}</label>
                {c.type === 'select' ? <select id={`bd-${c.id}`} value={String(v ?? '')} onChange={e => change(c.name, e.target.value)}><option value="">Empty</option>{c.options.map(o => <option key={o.value}>{o.value}</option>)}</select>
                  : c.type === 'multi-select' ? <div className="bd-pick" id={`bd-${c.id}`}>{c.options.map(o => { const on = list(v as string).includes(o.value); return <button key={o.value} type="button" aria-pressed={on} onClick={() => change(c.name, on ? list(v as string).filter(x => x !== o.value) : [...list(v as string), o.value])}>{o.value}</button>; })}</div>
                  : c.type === 'date' ? <input id={`bd-${c.id}`} type="date" value={dayOf(v) ?? ''} onChange={e => change(c.name, e.target.value ? toValue(e.target.value) : null)} />
                  : c.type === 'number' || c.type === 'progress' ? <input id={`bd-${c.id}`} type="number" step="any" value={typeof v === 'number' ? v : ''} onChange={e => change(c.name, e.target.value === '' ? null : Number(e.target.value))} />
                  : c.type === 'checkbox' ? <input id={`bd-${c.id}`} type="checkbox" checked={!!v} onChange={e => change(c.name, e.target.checked)} />
                  : <textarea id={`bd-${c.id}`} rows={String(v ?? '').length > 90 ? 5 : 2} value={String(v ?? '')} onChange={e => setCells({ ...cells, [c.name]: e.target.value })} onBlur={e => row && e.target.value !== String(row.cells[c.name] ?? '') && api.set(db, row.id, c.name, e.target.value)} />}
              </div>
            );
          })}
        </fieldset>
        {!api.readonly && <footer>{row ? <button type="submit" className="bd-btn">Close</button> : <button type="submit" className="bd-btn bd-go" disabled={!title.trim()}>Add to {db.name}</button>}</footer>}
      </form>
    </dialog>
  );
}

/* ---------- change the page ---------- */

const START: Record<string, any> = {
  hero: { dates: 'Dates', tasks: 'Tasks' }, view: { title: 'Tasks', from: 'Tasks', views: ['list', 'board', 'month'], where: { Status: 'not Done' } }, calendar: { from: ['Tasks', 'google'] }, decide: { from: 'Decisions' },
  numbers: { items: [{ label: 'Offers', now: 'Weekly numbers.Offers' }] }, chart: { title: 'Chart', lines: [{ label: 'Real', as: 'real', value: 'Weekly numbers.Offers' }] }, doors: { items: [{ title: 'Area', to: 'Page title', color: 'sales', symbol: 'sales' }] },
  papers: { items: ['Page title'] }, recent: {}, team: { items: [{ name: 'Name', text: 'Role', tasks: 'Tasks' }] }, text: { title: 'Note', text: 'Write here.' },
};

function Editor({ w, i, all, save }: { w: Widget; i: number; all: Widget[]; save: (l: Widget[]) => void }) {
  const [open, setOpen] = useState(false), [text, setText] = useState(''), [bad, setBad] = useState('');
  const swap = (n: Widget) => save(all.map((x, j) => (j === i ? n : x)));
  return (
    <div className="bd-editbar" contentEditable={false}>
      <span draggable className="bd-grip" title="Drag to move" onDragStart={e => { e.stopPropagation(); e.dataTransfer.setData('text/bd-widget', String(i)); }}><DragCursorIcon /></span>
      <b>{w.title ?? w.type}</b>
      <button type="button" className="bd-icon" aria-label="Settings" title="Settings" aria-expanded={open} onClick={() => { setText(toYaml(w)); setBad(''); setOpen(!open); }}><SettingsIcon /></button>
      <button type="button" className="bd-icon" aria-label="Remove" title="Remove" onClick={() => save(all.filter((_, j) => j !== i))}><DeleteIcon /></button>
      {open && (
        <form onSubmit={e => { e.preventDefault(); let n; try { n = fromYaml(text); } catch { return setBad('This is not correct YAML.'); } const r = readRecipe(toYaml({ widgets: [n] })); if (r.problems.length) return setBad(r.problems.join(' ').replaceAll('Widget 1', 'This part')); swap(n); setOpen(false); }}>
          <p>{WIDGETS[w.type].help}. Fields: {[...WIDGETS[w.type].need, ...WIDGETS[w.type].can].join(', ')}.</p>
          <textarea value={text} onChange={e => setText(e.target.value)} rows={Math.min(18, text.split('\n').length + 1)} spellCheck={false} aria-label="Settings of this part" onKeyDown={e => e.stopPropagation()} />
          {bad && <p className="bd-late">{bad}</p>}
          <button className="bd-btn bd-go">Save settings</button>
        </form>
      )}
    </div>
  );
}

/** One part of the page. In the change mode people move it with the bar and pull its corner. */
function Part({ w, i, all, change, save }: { w: Widget; i: number; all: Widget[]; change: boolean; save: (l: Widget[]) => void }) {
  const me = useRef<HTMLElement>(null), body = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false), [pull, setPull] = useState<Widget>();
  const now = pull ?? w, Draw = DRAW[w.type];
  const size = (e: React.PointerEvent<HTMLButtonElement>) => {
    const box = me.current!.getBoundingClientRect(), grid = me.current!.parentElement!, x = e.clientX, y = e.clientY;
    const column = (grid.clientWidth + parseFloat(getComputedStyle(grid).columnGap)) / 12, start = { width: box.width, height: body.current!.offsetHeight }, content = body.current!.scrollHeight;
    const at = (m: PointerEvent) => resized(w, start, m.clientX - x, m.clientY - y, column, content);
    const handle = e.currentTarget;
    const move = (m: PointerEvent) => setPull(at(m));
    const end = (m: PointerEvent) => { stop(); const n = at(m); setPull(undefined); if (n.span !== w.span || n.height !== w.height) save(all.map((o, j) => (j === i ? n : o))); };
    const stop = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', end); handle.removeEventListener('pointercancel', cancel); };
    const cancel = () => { stop(); setPull(undefined); };
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', cancel);
  };
  const keys = (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!d) return;
    e.preventDefault();
    save(all.map((o, j) => (j === i ? { ...w, span: Math.min(12, Math.max(3, w.span! + d)) } : o)));
  };
  return (
    <section ref={me} className={`bd-w bd-w-${w.type} ${over ? 'bd-dropat' : ''}`} style={{ '--span': now.span } as React.CSSProperties}
      onDragOver={e => { if (change && e.dataTransfer.types.includes('text/bd-widget')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={e => { if (!me.current!.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={e => { const from = e.dataTransfer.getData('text/bd-widget'); setOver(false); if (from === '') return; e.preventDefault(); if (Number(from) !== i) save(moved(all, Number(from), i)); }}>
      {change && <Editor key={toYaml(w)} w={w} i={i} all={all} save={save} />}
      <div ref={body} className={now.height ? 'bd-high' : undefined} style={now.height ? { height: now.height } : undefined}><Draw w={w} /></div>
      {change && <button type="button" className="bd-corner" aria-label={`Size of ${w.title ?? w.type}: ${now.span} of 12 columns. Use the arrow keys`} title="Pull to change the size" onPointerDown={size} onKeyDown={keys} />}
    </section>
  );
}

export function Dashboard({ recipe, api, today = iso(new Date()) }: { recipe: string; api: Api; today?: string }) {
  const r: Recipe = useMemo(() => readRecipe(recipe), [recipe]);
  const [change, setChange] = useState(false), [tables, setTables] = useState(false);
  const [panel, setPanel] = useState<{ db: Db; row: Row | null; first?: Record<string, Value>; n: number }>();
  const save = (widgets: Widget[]) => api.save(toYaml({ ...(Object.keys(r.colors).length ? { colors: r.colors } : {}), ...(r.tables ? { tables: r.tables } : {}), widgets }, { lineWidth: 0 }));
  const ctx = useMemo<Ctx>(() => ({ api, today, colors: r.colors, edit: (db, row, first) => setPanel({ db, row, first, n: Math.random() }), change: api.readonly || change ? undefined : () => setChange(true) }), [api, today, r.colors, change]);
  return (
    <C.Provider value={ctx}>
      <div className={`bd ${change ? 'bd-changing' : ''} ${r.tables === 'hidden' && !tables ? 'bd-tables-off' : ''}`}>
        {r.problems.length > 0 && <div className="bd-problems" role="alert"><WarningIcon /><ul>{r.problems.map(p => <li key={p}>{p}</li>)}</ul>{api.newer && <button type="button" className="bd-btn" onClick={() => api.newer!()}>Look for a new version of the app</button>}</div>}
        {r.map && <MapView plan={r.map} recipe={recipe.replace(/^\s*# dashboard[^\n]*\n/, '')}>{panel && <Panel key={panel.n} db={panel.db} row={panel.row} first={panel.first} close={() => setPanel(undefined)} />}</MapView>}
        {!r.map && <div className="bd-main">
          {r.widgets.map((w, i) => <Part key={`${i}${w.type}`} w={w} i={i} all={r.widgets} change={change} save={save} />)}
        </div>}
        {!api.readonly && !r.map && (
          <div className={change ? 'bd-foot bd-foot-on' : 'bd-foot'}>
            {r.tables === 'hidden' && !change && <button type="button" className="bd-btn" aria-pressed={tables} onClick={() => setTables(!tables)}>{tables ? 'Hide the tables' : 'Show the tables'}</button>}
            {change && <select aria-label="Add a part" value="" onChange={e => { const t = e.target.value; if (t) save([...r.widgets, { type: t, ...START[t], span: WIDGETS[t].span }]); }}><option value="">Add a part</option>{Object.entries(WIDGETS).map(([k, d]) => <option key={k} value={k}>{k}: {d.help}</option>)}</select>}
            {change && <button type="button" className="bd-btn" onClick={() => api.code()}>All as text</button>}
            <button type="button" className={change ? 'bd-btn bd-go' : 'bd-btn'} onClick={() => setChange(!change)}>{change ? 'Finish' : <><EditIcon />Arrange this page</>}</button>
          </div>
        )}
        {panel && !r.map && <Panel key={panel.n} db={panel.db} row={panel.row} first={panel.first} close={() => setPanel(undefined)} />}
      </div>
    </C.Provider>
  );
}
