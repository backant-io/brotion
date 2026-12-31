// What a dashboard knows about data. No React and no AFFiNE here, so node can test it.
import { parse as yaml, parseDocument, type YAMLMap, type YAMLSeq } from 'yaml';

export type Value = string | string[] | number | boolean | null | undefined;
export type Column = { id: string; name: string; type: string; options: { id?: string; value: string }[] };
export type Row = { id: string; title: string; cells: Record<string, Value> };
export type Db = { key: string; docId: string; name: string; columns: Column[]; rows: Row[] };
export type Where = Record<string, unknown>;
export type Widget = { type: string; title?: string; span?: number } & Record<string, any>;
/** x and y: how far people have moved it from its normal place on a wide screen, px and py: on a phone. */
export type Zone = { name: string; title: string; text?: string; color?: string; flow?: boolean; span: number; x?: number; y?: number; px?: number; py?: number; parts: Widget[] };
/** A map: zones on one surface. rows: the order on a wide screen. columns: the order on a phone. links: arrows between zones or parts. */
export type MapPlan = { zones: Zone[]; rows: string[][]; columns: string[][]; links: { from: string; to: string; text?: string }[] };
export type Recipe = { colors: Record<string, string>; tables?: 'hidden'; widgets: Widget[]; map?: MapPlan; problems: string[] };
export type Entry = { id: string; title: string; day: string; time?: string; end?: string; color?: string; source: string; db?: Db; row?: Row; date?: string; done?: boolean; many?: boolean };

export const COLORS = ['sales', 'marketing', 'support', 'finance', 'people', 'dev', 'ops', 'legal'] as const;

/** Each widget: the fields that must be there, and the fields that can be there. */
export const WIDGETS: Record<string, { need: string[]; can: string[]; span: number; help: string }> = {
  hero: { need: [], can: ['title', 'text', 'color', 'dates', 'tasks', 'decisions', 'buttons'], span: 12, help: 'Date of today (or title: page for the name of the page), a sentence with the state, the next dates and buttons' },
  view: { need: ['from'], can: ['views', 'where', 'group', 'sort', 'date', 'fields', 'color', 'limit', 'people', 'late', 'sum'], span: 12, help: 'Live view of a database: list, board, calendar, timeline, gallery, table' },
  calendar: { need: ['from'], can: ['views', 'color', 'limit'], span: 6, help: 'One calendar from more databases, with Google Calendar' },
  decide: { need: ['from'], can: ['where', 'limit'], span: 12, help: 'Open decisions with the advice and one click to decide' },
  numbers: { need: ['items'], can: [], span: 12, help: 'Large numbers, each with its goal' },
  chart: { need: ['lines'], can: ['unit', 'until'], span: 6, help: 'Lines over time from databases' },
  doors: { need: ['items'], can: ['style'], span: 12, help: 'Large links to areas, with color, symbol and live count' },
  papers: { need: ['items'], can: [], span: 12, help: 'Important pages as covers' },
  recent: { need: [], can: ['limit'], span: 6, help: 'Pages that changed last' },
  team: { need: ['items'], can: [], span: 6, help: 'People and AI co-workers with their open tasks' },
  text: { need: ['text'], can: ['color'], span: 6, help: 'A short text' },
  step: { need: ['title'], can: ['text', 'now', 'goal', 'unit', 'rate', 'tasks', 'beliefs', 'papers', 'url', 'color'], span: 3, help: 'One step of the business: the real number and the goal, what we believe, the next tasks and the papers. The databases for tasks and beliefs have a column Step with the title of this part' },
  talks: { need: ['from', 'into'], can: ['limit', 'color'], span: 5, help: 'Changes that Claude proposes after a recorded talk, with yes and no' },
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
  const onMap = raw?.layout === 'map';
  const items = Array.isArray(raw) ? raw : onMap ? raw.zones : raw?.widgets;
  if (!Array.isArray(items)) return { colors: {}, widgets: [], problems: [`The recipe has no list "${onMap ? 'zones' : 'widgets'}".`] };
  const widgets: Widget[] = [];
  const read = (w: any, at: string, widgets: Widget[]) => {
    const def = w && WIDGETS[w.type];
    if (!def) return void problems.push(`${at}: the type "${w?.type ?? ''}" does not exist. Use one of: ${Object.keys(WIDGETS).join(', ')}.`);
    for (const k of def.need) if (w[k] == null) problems.push(`${at} (${w.type}): the field "${k}" is missing.`);
    for (const k of Object.keys(w)) if (!['type', 'title', 'span', 'height', ...(onMap ? ['color', 'x', 'y', 'px', 'py'] : []), ...def.need, ...def.can].includes(k)) problems.push(`${at} (${w.type}): the field "${k}" is not known.`);
    if (def.need.every((k: string) => w[k] != null)) widgets.push({ ...w, span: Math.min(12, Math.max(3, Number(w.span) || def.span)) });
  };
  const map = onMap ? readMap(raw, items, read, problems) : undefined;
  if (map) widgets.push(...map.zones.flatMap(z => z.parts));
  else items.forEach((w, i) => read(w, `Widget ${i + 1}`, widgets));
  const colors = (Array.isArray(raw) ? {} : raw.colors) ?? {};
  for (const [k, v] of Object.entries(colors)) if (!COLORS.includes(v as any)) problems.push(`colors: "${v}" for "${k}" is not a color. Use one of: ${COLORS.join(', ')}.`);
  const tables = Array.isArray(raw) ? undefined : raw.tables;
  if (tables !== undefined && tables !== 'hidden') problems.push('tables: the only value is "hidden".');
  return { colors, ...(tables === 'hidden' ? { tables } : {}), widgets, ...(map ? { map } : {}), problems };
}

function readMap(raw: any, items: any[], read: (w: any, at: string, to: Widget[]) => void, problems: string[]): MapPlan {
  const zones: Zone[] = [];
  items.forEach((z, i) => {
    const at = `Zone ${i + 1}`;
    if (!z?.name) return void problems.push(`${at}: the field "name" is missing.`);
    for (const k of Object.keys(z)) if (!['name', 'title', 'text', 'color', 'flow', 'span', 'x', 'y', 'px', 'py', 'parts'].includes(k)) problems.push(`${at} (${z.name}): the field "${k}" is not known.`);
    if (!Array.isArray(z.parts)) return void problems.push(`${at} (${z.name}): the list "parts" is missing.`);
    const parts: Widget[] = [];
    z.parts.forEach((w: any, j: number) => read(w, `${at} (${z.name}), part ${j + 1}`, parts));
    zones.push({ ...z, name: String(z.name), title: String(z.title ?? z.name), flow: z.flow === true, span: Number(z.span) || 12, parts });
  });
  const names = zones.map(z => z.name), titles = zones.flatMap(z => z.parts.map(p => p.title));
  const order = (key: 'rows' | 'columns', other: string[][]) => {
    if (raw[key] === undefined) return other;
    const l: string[][] = list(raw[key] as any[]).map(r => list(r as any).map(String));
    for (const n of l.flat()) if (!names.includes(n)) problems.push(`${key}: there is no zone "${n}".`);
    for (const n of names) if (!l.flat().includes(n)) problems.push(`${key}: the zone "${n}" is missing.`);
    return l.map(r => r.filter(n => names.includes(n)));
  };
  const links = list(raw.links as any).filter((l: any) => {
    const bad = [l?.from, l?.to].filter(n => !names.includes(n) && !titles.includes(n));
    for (const n of bad) problems.push(`links: there is no zone and no part with the name "${n}".`);
    return !bad.length;
  }) as MapPlan['links'];
  const rows = order('rows', names.map(n => [n]));
  return { zones, rows, columns: order('columns', [rows.flat()]), links };
}

/** Cells that come as words (from a talk): only known columns, days as dates, one word as a list where the column takes more. */
export function fitCells(db: Db, cells: Record<string, unknown>): Record<string, Value> {
  const out: Record<string, Value> = {};
  for (const [k, v] of Object.entries(cells)) {
    const c = db.columns.find(x => x.name === k), has = (x: unknown) => c!.options.some(o => o.value === x);
    if (k === 'Title') { if (typeof v === 'string' && v.trim()) out.Title = v.trim(); continue; }
    if (!c || v == null) continue;
    if (c.type === 'date') { if (/^\d{4}-\d\d-\d\d$/.test(String(v))) out[k] = toValue(String(v)); }
    else if (c.type === 'multi-select') out[k] = list(v as any).map(String).filter(has);
    else if (c.type === 'select') { if (has(v)) out[k] = String(v); }
    else if (c.type === 'number') { if (Number.isFinite(Number(v))) out[k] = Number(v); }
    else if (c.type === 'checkbox') out[k] = v === true;
    else out[k] = String(v);
  }
  return out;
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

/** The recipe with a new place for one zone, or for one part of it. Only these numbers change: the words and the order of the writer stay. */
export function place(text: string, zone: string, part: number | undefined, to: { x: number; y: number }, phone = false): string {
  const doc = parseDocument(text), zones = doc.get('zones') as YAMLSeq | undefined;
  const i = zones?.items.findIndex(z => (z as YAMLMap).get('name') === zone) ?? -1;
  if (i < 0) return text;
  const at = ['zones', i, ...(part === undefined ? [] : ['parts', part])];
  for (const k of ['x', 'y'] as const) { const v = Math.round(to[k] / 10) * 10, name = (phone ? 'p' : '') + k; if (v) doc.setIn([...at, name], v); else doc.deleteIn([...at, name]); }
  return doc.toString({ lineWidth: 0, flowCollectionPadding: false });
}

/** Each zone and part at its normal place again, on a wide screen or on a phone. */
export function unplace(text: string, phone = false): string {
  const doc = parseDocument(text);
  (doc.get('zones') as YAMLSeq | undefined)?.items.forEach((z, i) => {
    const n = ((z as YAMLMap).get('parts') as YAMLSeq | undefined)?.items.length ?? 0;
    for (const at of [['zones', i], ...Array.from({ length: n }, (_, j) => ['zones', i, 'parts', j])]) for (const k of phone ? ['px', 'py'] : ['x', 'y']) doc.deleteIn([...at, k]);
  });
  return doc.toString({ lineWidth: 0, flowCollectionPadding: false });
}
