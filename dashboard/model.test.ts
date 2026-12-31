// node --test dashboard/model.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayOf, dueText, entriesOf, eventDays, fitCells, groupRows, matches, monthDays, moved, place, points, readRecipe, resized, sortRows, timeGroup, toValue, type Db, unplace } from './model.ts';

const db: Db = { key: 'k', docId: 'd', name: 'Tasks', columns: [
  { id: '1', name: 'Status', type: 'select', options: [{ value: 'Ready' }, { value: 'Done' }] },
  { id: '2', name: 'Due', type: 'date', options: [] },
  { id: '3', name: 'Owner', type: 'multi-select', options: [{ value: 'Ana' }, { value: 'Ben' }] } ],
  rows: [
    { id: 'a', title: '10:00: bank, the talk', cells: { Status: 'Ready', Due: toValue('2027-01-05'), Owner: ['Ana'] } },
    { id: 'b', title: 'Old', cells: { Status: 'Done', Due: toValue('2026-12-01'), Owner: ['Ana', 'Ben'] } },
    { id: 'c', title: 'No date', cells: { Status: 'Ready', Owner: [] } } ] };

test('a wrong widget is named, and the good widgets stay', () => {
  const r = readRecipe('widgets:\n  - type: view\n    from: Tasks\n  - type: veiw\n  - type: chart\n  - type: recent\n    lmit: 3');
  assert.deepEqual(r.widgets.map(w => w.type), ['view', 'recent']);
  assert.equal(r.problems.length, 3);
  assert.match(readRecipe('a: [').problems[0], /not correct YAML/);
});
test('where: me, not, list and empty', () => {
  const f = (w: any) => db.rows.filter(r => matches(r, w, 'Ben')).map(r => r.id).join('');
  assert.equal(f({ Owner: 'me' }), 'b');
  assert.equal(f({ Status: 'not Done' }), 'ac');
  assert.equal(f({ Status: ['Ready', 'Done'], Owner: 'Ana' }), 'ab');
  assert.equal(f({ Owner: 'empty' }), 'c');
});
test('a date means the same day in UTC and in local time', () => {
  assert.equal(dayOf(Date.parse('2027-01-05T00:00:00Z')), '2027-01-05');
  assert.equal(dayOf(new Date(2027, 0, 5).getTime()), '2027-01-05');
  assert.equal(dayOf(''), undefined);
});
test('time groups: the week ends on Sunday', () => {
  const t = '2026-12-30'; // Wednesday
  assert.deepEqual(['2026-12-29', t, '2027-01-03', '2027-01-04', '2027-01-11', undefined].map(d => timeGroup(d, t)), ['Late', 'Today', 'This week', 'Next week', 'Later', 'No date']);
  assert.equal(dueText('2026-12-28', t), '2 days late');
  assert.equal(dueText('2027-01-05', t), 'Tuesday');
});
test('groups follow the order of the options, empty dates sort last', () => {
  assert.deepEqual(groupRows(db, db.rows, 'Status', '2026-12-30').map(g => g.name), ['Ready', 'Done']);
  assert.deepEqual(sortRows(db, db.rows).map(r => r.id), ['b', 'a', 'c']);
  assert.deepEqual(sortRows(db, db.rows, '-Due').map(r => r.id), ['a', 'b', 'c']);
});
test('the time in a title goes to the time field', () => {
  const e = entriesOf(db, 'Due', undefined, '');
  assert.equal(e.length, 2);
  assert.deepEqual([e[0].time, e[0].title, e[0].day], ['10:00', 'Bank, the talk', '2027-01-05']);
});
test('a month has complete weeks from Monday', () => {
  const d = monthDays('2027-01-15');
  assert.equal(d[0], '2026-12-28'); assert.equal(d.length % 7, 0); assert.ok(d.includes('2027-01-31'));
});
test('points skip rows without a number', () => {
  assert.deepEqual(points({ ...db, rows: [{ id: 'x', title: '', cells: { Due: toValue('2027-02-01'), V: 3 } }, { id: 'y', title: '', cells: { Due: toValue('2027-01-01'), V: 1 } }, { id: 'z', title: '', cells: { V: 9 } }] }, 'Due', 'V'), [['2027-01-01', 1], ['2027-02-01', 3]]);
});

test('an all-day event is on its own day in each time zone of the reader', () => {
  const silvester = { allDay: true, startAtUtc: '2026-12-30T23:00:00.000Z', endAtUtc: '2026-12-31T23:00:00.000Z', originalTimezone: 'Europe/Berlin' };
  const tz = process.env.TZ;
  for (const zone of ['Europe/Berlin', 'UTC', 'America/New_York', 'Asia/Tokyo']) { process.env.TZ = zone; assert.deepEqual(eventDays(silvester), ['2026-12-31', '2026-12-31'], zone); }
  if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
  assert.deepEqual(eventDays({ ...silvester, endAtUtc: '2027-01-02T23:00:00.000Z' }), ['2026-12-31', '2027-01-02']);
  assert.deepEqual(eventDays({ allDay: true, startAtUtc: '2027-01-05T00:00:00.000Z', endAtUtc: '2027-01-06T00:00:00.000Z', originalTimezone: null }), ['2027-01-05', '2027-01-05']);
});

test('a part keeps the height of its content until someone makes it smaller', () => {
  const w = { type: 'view', from: 'Tasks', span: 6 }, start = { width: 600, height: 400 };
  assert.deepEqual(resized(w, start, 205, 3, 100, 400), { type: 'view', from: 'Tasks', span: 8 });
  assert.equal(resized(w, start, 0, -110, 100, 400).height, 300); // 290 goes to the next step of 20
  assert.equal(resized({ ...w, height: 300 }, { width: 600, height: 300 }, 0, 200, 100, 400).height, undefined);
  assert.equal(resized(w, start, -900, 0, 100, 400).span, 3);
  assert.deepEqual(moved(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
});

test('the choice for the raw tables stays, and a wrong value is named', () => {
  assert.equal(readRecipe('tables: hidden\nwidgets: [{type: recent}]').tables, 'hidden');
  assert.match(readRecipe('tables: none\nwidgets: [{type: recent}]').problems[0], /only value/);
});

test('a map: zones, their order on a wide screen and on a phone, and arrows; each mistake is a sentence', () => {
  const zones = `[{name: Now, parts: [{type: view, from: Tasks}]}, {name: Earn, flow: true, parts: [{type: step, title: Contact}, {type: step, title: Order, rate: 1 of 5}]}]`;
  const r = readRecipe(`layout: map\nrows: [[Now], [Earn]]\nlinks: [{from: Now, to: Order}]\nzones: ${zones}`);
  assert.deepEqual(r.problems, []); assert.equal(r.widgets.length, 3);
  assert.deepEqual(r.map!.columns, [['Now', 'Earn']]); assert.equal(r.map!.zones[1].flow, true); assert.equal(r.map!.zones[1].parts[1].span, 3);
  const bad = readRecipe(`layout: map\nrows: [[Now, Nowhere]]\nlinks: [{from: Now, to: Moon}]\nzones: ${zones.replace('type: view', 'type: vew')}`);
  assert.equal(bad.map!.zones.length, 2); assert.equal(bad.map!.links.length, 0);
  for (const s of ['"vew" does not exist', 'no zone "Nowhere"', 'zone "Earn" is missing', 'with the name "Moon"']) assert.ok(bad.problems.some(p => p.includes(s)), s);
});

test('a proposal from a talk writes only words that the table knows', () => {
  const db: Db = { key: 'a/b', docId: 'a', name: 'Tasks', rows: [], columns: [['Due', 'date'], ['Owner', 'multi-select', 'Ana', 'Ben'], ['Status', 'select', 'Ready'], ['Note', 'rich-text'], ['Hours', 'number']].map(([name, type, ...o]) => ({ id: name, name, type, options: o.map(value => ({ value })) })) };
  assert.deepEqual(fitCells(db, { Title: ' Call ', Due: '2027-01-15', Owner: 'Ana', Status: 'Ready', Note: 5, Hours: '3' }), { Title: 'Call', Due: toValue('2027-01-15'), Owner: ['Ana'], Status: 'Ready', Note: '5', Hours: 3 });
  assert.deepEqual(fitCells(db, { Title: 7, Due: 'soon', Owner: ['Eve'], Status: 'Boss', Hours: 'many', Salary: 1 }), { Owner: [] });
});

test('a moved card changes only its place: the words, the order and the notes of the writer stay', () => {
  const t = `# a note\nlayout: map\nzones:\n  - name: Now # first\n    parts:\n      - {type: view, title: "What: to do", from: Tasks, where: {Status: [Ready, not Done]}}\n      - {type: step, title: Offer}\n  - {name: Earn, parts: [{type: step, title: Order}]}\n`;
  const a = place(t, 'Now', 1, { x: 123, y: -48 }), b = place(a, 'Earn', undefined, { x: 0, y: 300 });
  assert.equal(a, t.replace('title: Offer}', 'title: Offer, x: 120, y: -50}'));
  assert.deepEqual([readRecipe(b).problems, readRecipe(b).map!.zones[0].parts[1].x, readRecipe(b).map!.zones[1].y], [[], 120, 300]);
  const phone = place(b, 'Now', 0, { x: 10, y: 20 }, true); assert.equal(readRecipe(phone).map!.zones[0].parts[0].px, 10);
  assert.equal(unplace(unplace(phone), true), t); assert.equal(place(a, 'Now', 1, { x: 2, y: 0 }), t); assert.equal(place(t, 'Moon', 0, { x: 50, y: 0 }), t);
});
