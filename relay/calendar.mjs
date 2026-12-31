// The calendar of an AI co-worker on a page of the board, in both directions.
//   The AI's own calendar (the command "emp calendar") is the truth. Its entries become rows of one database.
//   What a person changes in a row (day, time, Status "Cancelled"), and a new row with the name of the AI, goes into the AI's calendar.
// "node calendar.mjs" runs as the user of the AI and moves the changes. The relay runs plan() and writes the rows,
// so the AI cannot write into the calendar of another AI, and only people can give it an entry on this page.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

export const COLUMNS = ['Date', 'Until', 'Who', 'Kind', 'Status', 'Note', 'Key'];
const YEAR = 365;
const FIXED = ['plan', 'mail', 'routine'], OWN = ['work', 'initiative', 'plan', 'mail', 'reminder'];
const label = s => s[0].toUpperCase() + s.slice(1).replace('-', ' ');
const NOT = 'Not done: ';
const flat = s => String(s ?? '').replace(/[\p{Cc}\s]+/gu, ' ').trim(); // one line, without control characters
const UNTIL = /^((\d{4}-\d\d-\d\d )?\d\d:\d\d)?$/;

/** The text of "emp calendar list" as entries. An unknown form is an error and never an empty calendar: rows of missing entries go away. */
export function parseList(text) {
  const tz = /^.*, times in (\S+):$/m.exec(text)?.[1];
  if (!tz) throw new Error('The calendar has an unknown form: ' + text.slice(0, 200));
  const events = [];
  let day;
  for (const line of text.split('\n')) {
    const d = /^\w+ (\d{4}-\d\d-\d\d)$/.exec(line);
    if (d) { day = d[1]; continue; }
    const m = /^- (\d\d:\d\d) to (?:\w{3} (\d{4}-\d\d-\d\d) )?(\d\d:\d\d) (.*) \(([\w-]+), (\w+), event (\d+)\)$/.exec(line);
    if (m && day) events.push({ id: m[7], day, start: m[1], until: (m[2] ? m[2] + ' ' : '') + m[3], title: flat(m[4]).slice(0, 300), kind: m[5], status: m[6] });
  }
  return { tz, events };
}

export const wall = (ms, tz) => new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' }).format(ms);

/** A row of the board (compact form of read_database_cells) in the same words as an entry. */
export function readRow(r, tz) {
  const c = r.cells ?? {}, text = flat;
  const t = /^(\d{1,2}):(\d\d)[:,]?\s+(.*)$/.exec(text(r.title));
  const ms = c.Date == null || c.Date === '' ? NaN : typeof c.Date === 'number' ? c.Date : Date.parse(c.Date);
  // Claude writes midnight in UTC, the table editor writes midnight of the person. Both mean the same day
  const day = Number.isNaN(ms) ? '' : ms % 864e5 === 0 ? new Date(ms).toISOString().slice(0, 10) : wall(ms, tz).slice(0, 10);
  return { row: r.rowBlockId, title: (t ? t[3] : text(r.title)).slice(0, 300), start: t ? t[1].padStart(2, '0') + ':' + t[2] : '', day, until: text(c.Until).replace(/^(\d):/, '0$1:'), who: [c.Who ?? []].flat(), kind: text(c.Kind), status: text(c.Status), note: text(c.Note), key: text(c.Key) };
}

const sig = x => [x.day, x.start, x.until, x.title].join('|');
const cellsOf = (e, who, note) => ({ title: `${e.start} ${e.title}`, Date: e.day, Until: e.until, Who: [who], Kind: label(e.kind), Status: label(e.status), Key: `${who} ${e.id}`, ...(note === undefined ? {} : { Note: note }) });

/**
 * Compare the calendar, the rows and what both said the last time.
 * add, update, drop: what the relay writes. ask: what a person changed, for the AI's calendar. last: the memory for the next time.
 * With results (the answers to ask) nothing new is asked: the next run does it.
 */
export function plan({ events, rows, last = {}, results, who, now }) {
  const out = { add: [], update: [], drop: [], ask: [], last: {} };
  const answers = new Map((results ?? []).map(r => [r.row, r]));
  const own = k => (k.startsWith(who + ' ') ? k.slice(who.length + 1) : '');
  const byId = new Map(events.map(e => [e.id, e])), used = new Set(rows.map(r => own(r.key)).filter(Boolean)), seen = new Set();
  const far = new Date(Date.parse(now.slice(0, 10)) + YEAR * 864e5).toISOString().slice(0, 10);
  /** Why these words of a person cannot go into the calendar. */
  const wrong = r =>
    !r.day || !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.start) ? 'give a day, and write the time in front of the name, for example "10:00 Call with the bank".'
    : !r.title || r.title.startsWith('-') ? 'give a name that does not start with "-".'
    : !UNTIL.test(r.until) ? 'write only a time in Until, for example 11:30.'
    : `${r.day} ${r.start}` < now ? 'this time is over.' : r.day > far ? 'this day is more than one year away.' : undefined;
  const refuse = (r, text) => out.update.push({ row: r.row, cells: { Note: NOT + text } });

  for (const r of rows) {
    let before = last[r.row], key = own(r.key), note;
    if (!key && r.key && r.who.length > 1) continue; // the row of another co-worker
    // Only the answer to our own question counts, and only an entry that is in the calendar can be its result
    const a = before?.asked ? answers.get(r.row) : undefined, cur = sig(r);
    if (a) {
      const id = !key && byId.has(a.id) && !used.has(a.id) ? a.id : undefined;
      before = { id: id ?? before.id, sig: before.asked };
      if (id) { key = id; used.add(id); }
      note = a.ok ? (r.note.startsWith(NOT) ? '' : undefined) : NOT + a.text;
    }
    if (!key) {
      // A new row of a person. After a stop between the two steps, the entry is there already
      const same = r.who.length === 1 && events.find(e => !used.has(e.id) && e.day === r.day && e.start === r.start && e.title === r.title);
      if (same) { key = same.id; used.add(key); }
      else {
        out.last[r.row] = { sig: cur };
        if (a) { if (!a.ok) out.update.push({ row: r.row, cells: { Note: note } }); continue; }
        if (before?.sig === cur) continue; // refused before, and nothing changed since
        if (r.who.length > 1) refuse(r, 'choose one co-worker for each entry.');
        else if (wrong(r)) refuse(r, wrong(r));
        else if (results) delete out.last[r.row];
        else { out.last[r.row] = { asked: cur }; out.ask.push({ row: r.row, do: 'add', title: r.title, day: r.day, start: r.start, until: r.until, kind: OWN.includes(r.kind.toLowerCase()) ? r.kind.toLowerCase() : 'work', note: r.note.startsWith(NOT) ? '' : r.note }); }
        continue;
      }
    }
    const e = byId.get(key);
    if (!e || seen.has(key)) { out.drop.push(r.row); continue; }
    seen.add(key);
    if (!a && before?.sig !== undefined) {
      const wants = r.status === 'Cancelled' && e.status !== 'cancelled' ? 'cancel' : r.day !== e.day || r.start !== e.start || r.until !== e.until ? 'move' : undefined;
      const touched = wants === 'cancel' || (wants === 'move' && [r.day, r.start, r.until].join('|') !== before.sig.split('|').slice(0, 3).join('|'));
      if (touched) {
        if (results) { out.last[r.row] = before; continue; }
        if (wants === 'cancel') { out.last[r.row] = { ...before, id: key, asked: cur }; out.ask.push({ row: r.row, do: 'cancel', id: key }); continue; }
        const no = wrong({ ...r, title: e.title });
        if (no) note = NOT + no;
        else { out.last[r.row] = { ...before, id: key, asked: cur }; out.ask.push({ row: r.row, do: 'move', id: key, day: r.day, start: r.start, ...(r.until === e.until ? {} : { until: r.until }) }); continue; }
      } else if (r.title !== e.title && cur !== before.sig) note = NOT + 'the name cannot change here. Cancel this entry and add a new one.';
    }
    const want = cellsOf(e, who, note), have = { title: `${r.start} ${r.title}`, Date: r.day, Until: r.until, Who: r.who, Kind: r.kind, Status: r.status, Key: r.key, Note: r.note };
    const cells = Object.fromEntries(Object.entries(want).filter(([k, v]) => String(have[k]) !== String(v)));
    if (Object.keys(cells).length) out.update.push({ row: r.row, cells });
    out.last[r.row] = { id: key, sig: sig(e) };
  }

  // Entries without a row: new ones, and rows that a person took away. The second look in a row counts: a read can be too early
  const here = new Set(rows.map(r => r.row));
  const lost = new Map(Object.entries(last).filter(([row, l]) => l.id && !here.has(row)).map(([row, l]) => [l.id, [row, l]]));
  const free = events.filter(e => !seen.has(e.id)), away = free.filter(e => lost.has(e.id) && e.status === 'planned');
  for (const e of free) {
    const [row, l] = lost.get(e.id) ?? [], a = l?.gone ? answers.get(row) : undefined;
    if (row && away.includes(e) && away.length <= 5 && !a) { // more than five at once is a fault, not a wish: the rows come back
      out.last[row] = { ...l, gone: true };
      if (l.gone && !results) out.ask.push({ row, do: 'cancel', id: e.id });
    } else out.add.push({ id: e.id, sig: sig(e), cells: cellsOf(e, who, a && !a.ok ? NOT + a.text : undefined) });
  }
  return out;
}

/** The words for the command "emp" of one wish. */
export function words(a) {
  const end = u => (u.includes(' ') ? u : `${a.day} ${u}`);
  if (a.do === 'cancel') return ['calendar', 'cancel', a.id];
  if (a.do === 'move') return ['calendar', 'move', a.id, `${a.day} ${a.start}`, ...(a.until ? [end(a.until)] : [])];
  const [h, m] = a.start.split(':').map(Number), half = Math.min(h * 60 + m + 30, 1439);
  const until = a.until || `${String(Math.floor(half / 60)).padStart(2, '0')}:${String(half % 60).padStart(2, '0')}`;
  return ['calendar', 'add', a.title, `${a.day} ${a.start}`, end(until), '--kind', a.kind, '--intention', `A person of the company put this entry on the page Team calendar of the board.${a.note ? ` Their note: ${a.note}` : ''}`];
}

async function main() {
  const emp = argv => new Promise(done => execFile('emp', argv, { timeout: 60_000, maxBuffer: 4e6 }, (e, o, err) => done({ ok: !e, text: String(o || err || e?.message || '').trim() })));
  const relay = args => new Promise((done, fail) => {
    const q = http.request({ socketPath: process.env.BOARD_SOCKET ?? '/run/board/board.sock', method: 'POST' }, s => { let b = ''; s.on('data', d => (b += d)).on('end', () => { try { const o = JSON.parse(b); o.ok ? done(JSON.parse(o.text)) : fail(new Error(o.text)); } catch (e) { fail(e); } }); });
    q.on('error', fail);
    q.end(JSON.stringify({ tool: 'calendar', args }));
  });
  const read = async () => {
    const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    const r = await emp(['calendar', 'list', '--from', day(-7), '--to', day(YEAR + 5)]);
    if (!r.ok) throw new Error(r.text);
    const { tz, events } = parseList(r.text), today = wall(Date.now(), tz).slice(0, 10), week = day(7);
    // The fixed entries of each day (mail, day plan) only for the next days: else they hide the work
    return { tz, events: events.filter(e => !FIXED.includes(e.kind) || (e.day >= today && e.day <= week)) };
  };
  const { ask } = await relay(await read());
  if (!ask.length) return;
  const results = [];
  for (const a of ask) {
    const r = await emp(words(a));
    results.push({ row: a.row, ok: r.ok, text: r.text.slice(0, 500), ...(a.do === 'add' && r.ok ? { id: /^Added event (\d+)/.exec(r.text)?.[1] } : {}) });
    console.log(r.ok ? 'ok' : 'no', a.do, a.id ?? '');
  }
  await relay({ ...(await read()), results });
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
