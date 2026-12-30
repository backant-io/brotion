// What a dashboard knows about data. No React and no AFFiNE here, so node can test it.
import { parse as yaml } from 'yaml';

export type Value = string | string[] | number | boolean | null | undefined;
export type Column = { id: string; name: string; type: string; options: { id?: string; value: string }[] };
export type Row = { id: string; title: string; cells: Record<string, Value> };
export type Db = { key: string; docId: string; name: string; columns: Column[]; rows: Row[] };
export type Where = Record<string, unknown>;
export type Widget = { type: string; title?: string; span?: number } & Record<string, any>;
export type Recipe = { colors: Record<string, string>; tables?: 'hidden'; widgets: Widget[]; problems: string[] };
export type Entry = { id: string; title: string; day: string; time?: string; end?: string; color?: string; source: string; db?: Db; row?: Row; date?: string; done?: boolean };

export const COLORS = ['sales', 'marketing', 'support', 'finance', 'people', 'dev', 'ops', 'legal'] as const;

/** Each widget: the fields that must be there, and the fields that can be there. */
export const WIDGETS: Record<string, { need: string[]; can: string[]; span: number; help: string }> = {
  hero: { need: [], can: ['title', 'text', 'color', 'dates', 'tasks', 'decisions', 'buttons'], span: 12, help: 'Date of today (or title: page for the name of the page), a sentence with the state, the next dates and buttons' },
  view: { need: ['from'], can: ['views', 'where', 'group', 'sort', 'date', 'fields', 'color', 'limit', 'people', 'late'], span: 12, help: 'Live view of a database: list, board, calendar, timeline, gallery, table' },
  calendar: { need: ['from'], can: ['views', 'color'], span: 6, help: 'One calendar from more databases, with Google Calendar' },
  decide: { need: ['from'], can: ['where', 'limit'], span: 12, help: 'Open decisions with the advice and one click to decide' },
  numbers: { need: ['items'], can: [], span: 12, help: 'Large numbers, each with its goal' },
  chart: { need: ['lines'], can: ['unit', 'until'], span: 6, help: 'Lines over time from databases' },
  doors: { need: ['items'], can: ['style'], span: 12, help: 'Large links to areas, with color, symbol and live count' },
  papers: { need: ['items'], can: [], span: 12, help: 'Important pages as covers' },
  recent: { need: [], can: ['limit'], span: 6, help: 'Pages that changed last' },
  team: { need: ['items'], can: [], span: 6, help: 'People and AI co-workers with their open tasks' },
  text: { need: ['text'], can: ['color'], span: 6, help: 'A short text' },
};

const list = <T,>(v: T | T[] | undefined | null): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** Move one part to the place of another one. */
export function moved<T>(all: T[], from: number, to: number): T[] {
  const l = [...all], [m] = l.splice(from, 1);
  l.splice(to, 0, m);
  return l;
}

/** The size of a part after a pull at its corner: the width in steps of the 12 columns, the height in steps of 20 (nothing: as high as the content). */
export function resized(w: Widget, start: { width: number; height: number }, dx: number, dy: number, column: number, content: number): Widget {
  const { height: _, ...rest } = w, tall = Math.round((start.height + dy) / 20) * 20;
  const span = Math.min(12, Math.max(3, Math.round((start.width + dx) / column)));
  return { ...rest, type: w.type, span, ...(Math.abs(dy) < 10 ? (w.height ? { height: w.height } : {}) : tall < content ? { height: Math.max(120, tall) } : {}) };
}

/** Read a recipe. A mistake never hides the rest of the page: it becomes a sentence in `problems`. */
export function readRecipe(text: string): Recipe {
  const problems: string[] = [];
  let raw: any;
  try {
    raw = yaml(text);
  } catch (e) {
    return { colors: {}, widgets: [], problems: [`The recipe is not correct YAML: ${String((e as Error).message).split('\n')[0]}`] };
  }
  const items = Array.isArray(raw) ? raw : raw?.widgets;
  if (!Array.isArray(items)) return { colors: {}, widgets: [], problems: ['The recipe has no list "widgets".'] };
  const widgets: Widget[] = [];
  items.forEach((w, i) => {
    const at = `Widget ${i + 1}`;
    const def = w && WIDGETS[w.type];
    if (!def) return void problems.push(`${at}: the type "${w?.type ?? ''}" does not exist. Use one of: ${Object.keys(WIDGETS).join(', ')}.`);
    for (const k of def.need) if (w[k] == null) problems.push(`${at} (${w.type}): the field "${k}" is missing.`);
    for (const k of Object.keys(w)) if (!['type', 'title', 'span', 'height', ...def.need, ...def.can].includes(k)) problems.push(`${at} (${w.type}): the field "${k}" is not known.`);
    if (def.need.every((k: string) => w[k] != null)) widgets.push({ ...w, span: Math.min(12, Math.max(3, Number(w.span) || def.span)) });
  });
  const colors = (Array.isArray(raw) ? {} : raw.colors) ?? {};
  for (const [k, v] of Object.entries(colors)) if (!COLORS.includes(v as any)) problems.push(`colors: "${v}" for "${k}" is not a color. Use one of: ${COLORS.join(', ')}.`);
  const tables = Array.isArray(raw) ? undefined : raw.tables;
  if (tables !== undefined && tables !== 'hidden') problems.push('tables: the only value is "hidden".');
  return { colors, ...(tables === 'hidden' ? { tables } : {}), widgets, problems };
}

/** where: {Status: not Done, Owner: me, Business: [A, B]}. All fields must be true. */
export function matches(row: Row, where: Where | undefined, me = ''): boolean {
  return Object.entries(where ?? {}).every(([name, want]) => {
    const have = name === 'Title' ? [row.title] : list(row.cells[name] as any).map(String);
    const one = (w: unknown): boolean => {
      const s = String(w);
      if (s.startsWith('not ')) return !one(s.slice(4));
      if (s === 'empty') return have.length === 0 || have.every(h => h === '');
      const x = s === 'me' ? me : s;
      if (typeof w === 'boolean') return (row.cells[name] ?? false) === w;
      return have.includes(x);
    };
    return list(want as any).some(one);
  });
}

const two = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const at = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
export const plus = (day: string, n: number) => { const d = at(day); d.setDate(d.getDate() + n); return iso(d); };
export const between = (a: string, b: string) => Math.round((at(b).getTime() - at(a).getTime()) / 864e5);
/** First and last day of a calendar event. An all-day event starts at midnight in the time zone of its calendar, so read its day there. */
export function eventDays(e: { allDay: boolean; startAtUtc: string; endAtUtc: string; originalTimezone?: string | null }): [string, string] {
  const a = new Date(e.startAtUtc), z = new Date(Math.max(a.getTime(), new Date(e.endAtUtc).getTime() - 1)); // the end is not part of the event
  if (!e.allDay) return [iso(a), iso(z)];
  const f = new Intl.DateTimeFormat('sv-SE', { timeZone: e.originalTimezone ?? 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' });
  return [f.format(a), f.format(z)];
}
export const monday = (day: string) => plus(day, -((at(day).getDay() + 6) % 7));

/** Claude writes midnight in UTC, the table editor writes midnight here. Both mean the same day. */
export function dayOf(v: Value): string | undefined {
  if (v == null || v === '' || typeof v === 'boolean' || Array.isArray(v)) return;
  if (typeof v === 'string' && /^\d{4}-\d\d-\d\d/.test(v)) return v.slice(0, 10);
  const n = Number(v);
  if (!Number.isFinite(n) || !n) return;
  return n % 864e5 === 0 ? new Date(n).toISOString().slice(0, 10) : iso(new Date(n));
}
export const toValue = (day: string) => Date.parse(day + 'T00:00:00Z');

export function dateColumn(db: Db, name?: string) {
  return (name ? db.columns.find(c => c.name === name) : undefined) ?? db.columns.find(c => c.type === 'date');
}

/** "In 6 days", "2 days late". */
export function dueText(day: string, today: string) {
  const n = between(today, day);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n < 0) return n === -1 ? '1 day late' : `${-n} days late`;
  if (n < 7) return at(day).toLocaleDateString('en-GB', { weekday: 'long' });
  return at(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(day.slice(0, 4) !== today.slice(0, 4) && n > 300 ? { year: 'numeric' } : {}) });
}

export const TIME_GROUPS = ['Late', 'Today', 'This week', 'Next week', 'Later', 'No date'] as const;
export function timeGroup(day: string | undefined, today: string): (typeof TIME_GROUPS)[number] {
  if (!day) return 'No date';
  if (day < today) return 'Late';
  if (day === today) return 'Today';
  const end = plus(monday(today), 6);
  if (day <= end) return 'This week';
  return day <= plus(end, 7) ? 'Next week' : 'Later';
}

/** Groups in a useful order: time groups by time, options in the order of the column. */
export function groupRows(db: Db, rows: Row[], by: string | undefined, today: string): { name: string; rows: Row[] }[] {
  const col = by ? db.columns.find(c => c.name === by) : undefined;
  if (!col) return [{ name: '', rows }];
  const out = new Map<string, Row[]>();
  const names = col.type === 'date' ? [...TIME_GROUPS] : [...col.options.map(o => o.value), 'Empty'];
  for (const n of names) out.set(n, []);
  for (const r of rows) {
    const keys = col.type === 'date' ? [timeGroup(dayOf(r.cells[col.name]), today)] : list(r.cells[col.name] as any).map(String);
    for (const k of keys.length ? keys : ['Empty']) (out.get(k) ?? out.set(k, []).get(k)!).push(r);
  }
  return [...out].map(([name, r]) => ({ name, rows: r })).filter(g => g.rows.length || (col.type !== 'date' && g.name !== 'Empty'));
}

export function sortRows(db: Db, rows: Row[], sort?: string): Row[] {
  const name = sort?.replace(/^-/, '') ?? dateColumn(db)?.name;
  if (!name) return rows;
  const sign = sort?.startsWith('-') ? -1 : 1;
  const type = db.columns.find(c => c.name === name)?.type;
  const val = (r: Row) => (name === 'Title' ? r.title : type === 'date' ? dayOf(r.cells[name]) : r.cells[name]) ?? '';
  return [...rows].sort((a, b) => {
    const x = val(a) as any, y = val(b) as any;
    if (x === '' || y === '') return x === y ? 0 : x === '' ? 1 : -1; // empty is always last
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * sign;
  });
}

export function entriesOf(db: Db, date: string | undefined, where: Where | undefined, me: string, color?: (r: Row) => string | undefined): Entry[] {
  const col = dateColumn(db, date);
  if (!col) return [];
  return db.rows.filter(r => matches(r, where, me)).flatMap(row => {
    const day = dayOf(row.cells[col.name]);
    if (!day) return [];
    const t = /^(\d{1,2}:\d\d)[:,]?\s+/.exec(row.title); // "10:00: talk" has its time in the title
    return [{ id: db.key + row.id, title: t ? row.title.slice(t[0].length).replace(/^\w/, c => c.toUpperCase()) : row.title, time: t?.[1], day, color: color?.(row), source: db.name, db, row, date: col.name, done: row.cells.Status === 'Done' || row.cells.Done === true }];
  });
}

/** Weeks of a month, Monday first. Always complete weeks. */
export function monthDays(month: string): string[] {
  const first = monday(month.slice(0, 7) + '-01');
  const next = at(month.slice(0, 7) + '-01');
  next.setMonth(next.getMonth() + 1);
  const n = Math.ceil(between(first, iso(next)) / 7) * 7;
  return Array.from({ length: n }, (_, i) => plus(first, i));
}

/** Points of one line: [day, number], in the order of time. */
export function points(db: Db, x: string | undefined, y: string): [string, number][] {
  const col = dateColumn(db, x);
  return db.rows
    .flatMap(r => { const d = col && dayOf(r.cells[col.name]); const v = r.cells[y]; return d && typeof v === 'number' ? [[d, v] as [string, number]] : []; })
    .sort((a, b) => a[0].localeCompare(b[0]));
}
export const short = (n: number) => (Math.abs(n) >= 10000 ? `${Math.round(n / 1000).toLocaleString('en-GB')}k` : n.toLocaleString('en-GB'));
