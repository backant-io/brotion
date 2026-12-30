// node --test dashboard/model.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayOf, dueText, entriesOf, groupRows, matches, monthDays, points, readRecipe, sortRows, timeGroup, toValue, type Db } from './model.ts';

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
