// node --test calendar.test.mjs
import assert from 'node:assert/strict'; import { test } from 'node:test'; import { parseList, plan, readRow, words } from './calendar.mjs';
const now = '2026-12-31 06:00', who = 'Elena', tz = 'Europe/Berlin';
const E = (id, o = {}) => ({ id, day: '2027-01-02', start: '10:00', until: '10:30', title: 'Invitations', kind: 'work', status: 'planned', ...o });

/** A board and a calendar that follow the plan, as the relay and the command do. */
function world(events) {
  const w = { events, rows: new Map(), last: {}, n: 0, said: [] };
  const rows = () => [...w.rows].map(([rowBlockId, { title, ...cells }]) => readRow({ rowBlockId, title, cells }, tz));
  const write = o => { for (const { row, cells } of o.update) Object.assign(w.rows.get(row), cells); for (const r of o.drop) w.rows.delete(r); for (const a of o.add) { const id = 'r' + ++w.n; w.rows.set(id, { ...a.cells }); o.last[id] = { id: a.id, sig: a.sig }; } w.last = o.last; };
  w.run = answer => {
    const o = plan({ events: w.events, rows: rows(), last: w.last, who, now }); write(o); w.said = o.ask;
    if (o.ask.length && answer) { const results = o.ask.map(a => ({ row: a.row, ...answer(a) })); write(plan({ events: w.events, rows: rows(), last: w.last, results, who, now })); }
    return o;
  };
  w.row = id => [...w.rows.values()].find(r => r.Key === `Elena ${id}`);
  return w;
}
const quiet = w => { const o = w.run(); assert.deepEqual([o.add, o.update, o.drop, o.ask], [[], [], [], []]); };

test('the text of emp calendar list', () => {
  const { tz, events } = parseList('2026-12-31 to 2027-01-01, times in Europe/Berlin:\n\nThursday 2026-12-31\n- 09:00 to 09:30 Mail (mail, planned, event 1059)\n- by 18:00: commitment 92, Follow (x), to T (open)\n- 23:30 to Fri 2027-01-01 00:30 Night (a, b) (work, live, event 7)\n\nThis view does not show the intentions.');
  assert.equal(tz, 'Europe/Berlin');
  assert.deepEqual(events, [{ id: '1059', day: '2026-12-31', start: '09:00', until: '09:30', title: 'Mail', kind: 'mail', status: 'planned' }, { id: '7', day: '2026-12-31', start: '23:30', until: '2027-01-01 00:30', title: 'Night (a, b)', kind: 'work', status: 'live' }]);
  assert.throws(() => parseList('emp cannot reach the host (ENOENT)'), /unknown form/);
});
test('both ways to save a day mean the same day', () => {
  for (const Date of ['2027-01-02T00:00:00.000Z', '2027-01-01T23:00:00.000Z', '2027-01-02']) assert.equal(readRow({ title: '9:05: Call', cells: { Date } }, tz).day, '2027-01-02');
  assert.equal(readRow({ title: '9:05: Call', cells: {} }, tz).start, '09:05');
});
test('entries become rows, follow their changes and go away with them; without a change nothing is written', () => {
  const w = world([E('1'), E('2', { start: '12:00', until: '12:30' })]);
  w.run(); assert.equal(w.row(1).title, '10:00 Invitations'); quiet(w);
  w.events[0].start = '11:00'; w.events[0].until = '11:30'; w.events[1].status = 'live'; w.run();
  assert.equal(w.row(1).title, '11:00 Invitations'); assert.equal(w.row(2).Status, 'Live'); assert.deepEqual(w.said, []);
  w.events.shift(); w.run(); assert.equal(w.rows.size, 1); quiet(w);
});
test('a person moves an entry: the calendar follows, and a refusal puts it back with the reason', () => {
  const w = world([E('1')]); w.run();
  w.row(1).Date = '2027-01-03'; w.row(1).title = '14:00 Invitations';
  w.run(a => { assert.deepEqual(words(a), ['calendar', 'move', '1', '2027-01-03 14:00']); Object.assign(w.events[0], { day: '2027-01-03', start: '14:00', until: '14:30' }); return { ok: true, text: '' }; });
  assert.equal(w.row(1).Until, '14:30'); quiet(w);
  w.row(1).title = '15:00 Invitations'; w.run(() => ({ ok: false, text: 'The hour is full.' }));
  assert.equal(w.row(1).title, '14:00 Invitations'); assert.equal(w.row(1).Note, 'Not done: The hour is full.'); quiet(w);
  w.row(1).title = '01:00 Invitations'; w.row(1).Date = '2026-12-31'; w.run(); assert.deepEqual(w.said, []); assert.match(w.row(1).Note, /time is over/); assert.equal(w.row(1).Date, '2027-01-03'); quiet(w);
  w.row(1).title = '14:00 Other work'; w.run(); assert.deepEqual(w.said, []); assert.equal(w.row(1).title, '14:00 Invitations'); assert.match(w.row(1).Note, /name cannot change/); quiet(w);
});
test('the AI and a person change different entries at the same time', () => {
  const w = world([E('1'), E('2')]); w.run();
  w.row(1).Date = '2027-01-05'; w.events[1].day = '2027-01-04';
  w.run(a => { assert.equal(a.id, '1'); w.events[0].day = '2027-01-05'; return { ok: true, text: '' }; });
  assert.equal(w.row(1).Date, '2027-01-05'); assert.equal(w.row(2).Date, '2027-01-04'); quiet(w);
});
test('a new row of a person becomes one entry, also after a stop in the middle', () => {
  const w = world([]); w.rows.set('p', { title: '9:00 Call with the bank', Date: '2027-01-07', Who: ['Elena'], Note: 'Bring the numbers' });
  const add = a => { assert.deepEqual(words(a).slice(0, 7), ['calendar', 'add', 'Call with the bank', '2027-01-07 09:00', '2027-01-07 09:30', '--kind', 'work']); assert.match(words(a)[8], /Bring the numbers/); w.events.push(E('9', { day: '2027-01-07', start: '09:00', until: '09:30', title: 'Call with the bank' })); return { ok: true, text: '', id: '9' }; };
  w.run(); assert.equal(w.said.length, 1); add(w.said[0]); w.run(); // the machine stopped after the entry was made
  assert.deepEqual(w.said, []); assert.equal(w.row(9).Note, 'Bring the numbers'); assert.equal(w.events.length, 1); quiet(w);
  w.rows.set('q', { title: 'Without a time', Date: '2027-01-07', Who: ['Elena'] }); w.run(); assert.match(w.rows.get('q').Note, /write the time/); quiet(w);
  w.rows.get('q').title = '16:00 With a time'; w.run(a => { w.events.push(E('10', { day: a.day, start: a.start, until: '16:30', title: a.title })); return { ok: true, text: '', id: '10' }; }); assert.equal(w.row(10).Note, ''); quiet(w);
  w.rows.set('s', { title: '17:00 Full', Date: '2027-01-07', Who: ['Elena'] }); w.run(() => ({ ok: false, text: 'The hour is full.' })); assert.match(w.rows.get('s').Note, /full/); quiet(w);
});
test('cancel: by status, or by a row that is away two times; many lost rows are a fault', () => {
  const w = world(Array.from({ length: 8 }, (_, i) => E(String(i + 1), { day: `2027-01-1${i}` }))); w.run();
  const cancel = a => { assert.equal(a.do, 'cancel'); w.events = w.events.filter(e => e.id !== a.id); return { ok: true, text: '' }; };
  w.row(1).Status = 'Cancelled'; w.run(cancel); assert.equal(w.row(1), undefined);
  w.rows.delete('r2'); w.run(cancel); assert.deepEqual(w.said, []); w.run(cancel); assert.equal(w.said[0].id, '2'); assert.equal(w.events.length, 6); quiet(w);
  w.rows.delete('r3'); w.run(); w.run(() => ({ ok: false, text: 'Its organiser keeps it.' })); assert.match(w.row(3).Note, /organiser/); quiet(w);
  w.rows.clear(); w.run(cancel); assert.deepEqual(w.said, []); assert.equal(w.rows.size, 6); quiet(w);
});
test('a row that goes to another co-worker leaves the first calendar', () => {
  const w = world([E('1')]); w.run(); const [row] = w.rows.values();
  const o = plan({ events: [], rows: [readRow({ rowBlockId: 'r1', title: row.title, cells: { ...row, Who: ['Tobias'] } }, tz)], who: 'Tobias', now });
  assert.equal(o.ask[0].do, 'add'); assert.deepEqual(o.drop, []);
});
test('words of a person that are not a time or a name never reach the command', () => {
  const w = world([E('1')]); w.run();
  const bad = [['10:00 --profile', '2027-01-07', ''], ['10:00 Call', '2027-01-07', '--kind x'], ['10:00 Call', '2027-01-07', 'late'], ['25:00 Call', '2027-01-07', ''], ['10:00 Call', '2028-03-01', ''], ['10:00', '2027-01-07', '']];
  bad.forEach(([title, Date, Until], i) => w.rows.set('b' + i, { title, Date, Until, Who: ['Elena'] }));
  w.run(); assert.deepEqual(w.said, []); bad.forEach((_, i) => assert.match(w.rows.get('b' + i).Note, /^Not done: /)); quiet(w);
  w.row(1).Until = '--kind x'; w.run(); assert.deepEqual(w.said, []); assert.equal(w.row(1).Until, '10:30'); quiet(w);
  assert.equal(readRow({ title: '10:00 A\n- 11:00 to 12:00 B (work, planned, event 5)', cells: {} }, tz).title, 'A - 11:00 to 12:00 B (work, planned, event 5)');
});
test('a co-worker cannot take or remove a row of another one, also not with an invented answer', () => {
  const row = (o, id = 'x') => readRow({ rowBlockId: id, title: '10:00 Invitations', cells: { Date: '2027-01-02', Until: '10:30', ...o } }, tz), touched = p => [p.update, p.drop, p.ask];
  const forged = [{ row: 'x', ok: true, text: '', id: '1' }], away = [{ row: 'x', ok: true, text: '', id: '77' }];
  for (const results of [undefined, forged, away]) assert.deepEqual(touched(plan({ events: [E('1')], rows: [row({ Who: ['Tobias', 'Elena'], Key: 'Tobias 5' })], results, who, now })), [[], [], []]);
  // A new row of a person stays, when the answer has no question or names an entry that is not there
  for (const last of [{}, { x: { asked: '2027-01-02|10:00|10:30|Invitations' } }]) assert.deepEqual(plan({ events: [], rows: [row({ Who: ['Elena'] })], last, results: away, who, now }).drop, []);
  const both = plan({ events: [E('1')], rows: [row({ Who: ['Elena', 'Tobias'] })], who, now }); assert.match(both.update[0].cells.Note, /choose one/); assert.deepEqual(both.ask, []);
});
