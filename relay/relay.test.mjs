// node --test relay.test.mjs
import assert from 'node:assert/strict'; import { test } from 'node:test'; import { badCalendar, refuse } from './relay.mjs';
test('an AI co-worker changes only the shared lists and its own pages', () => {
  assert.equal(refuse('update_database_row', { docId: 'tasks' }, ['tasks'], []), undefined);
  assert.equal(refuse('append_block', { docId: 'mine' }, ['tasks'], ['mine']), undefined);
  assert.match(refuse('append_block', { docId: 'plan' }, ['tasks'], ['mine']), /not change it/);
  assert.match(refuse('append_block', {}, ['tasks'], []), /docId is missing/);
  for (const t of ['create_doc', 'create_doc_from_markdown', 'instantiate_template_native']) { assert.match(refuse(t, { title: 'x', parentDocId: 'plan' }, ['tasks'], ['mine']), /not change it/); assert.equal(refuse(t, { title: 'x', folderId: 'f', parentDocId: 'mine' }, ['tasks'], ['mine']), undefined); }
  assert.equal(refuse('append_block', { docId: 'mine', type: 'embed_linked_doc', pageId: 'plan' }, [], ['mine']), undefined);
  assert.equal(refuse('instantiate_template_native', { templateDocId: 'plan', title: 'x' }, [], []), undefined);
  assert.equal(refuse('create_comment', { docId: 'plan' }, [], []), undefined);
});
test('the calendar takes only entries of the known form', () => {
  const e = { id: '1', day: '2027-01-02', start: '10:00', until: '10:30', title: 'x', kind: 'work', status: 'planned' }, tz = 'Europe/Berlin';
  assert.equal(badCalendar({ tz, events: [e], results: [{ row: 'r', ok: true, text: '', id: '2' }] }), undefined);
  for (const a of [undefined, { events: [e] }, { tz: 'x', events: [e] }, { tz }, { tz, events: [{ ...e, id: 1 }] }, { tz, events: [{ ...e, day: 'today' }] }, { tz, events: [null] }, { tz, events: [e], results: [{ row: 'r' }] }]) assert.match(String(badCalendar(a)), /time zone|unknown form/);
  assert.match(refuse('delete_database_row', { docId: 'calendar' }, ['calendar'], []), /no tool/);
});
test('no tool can delete, publish, read files or leave the workspace', () => {
  for (const t of ['trash_doc', 'delete_block', 'publish_doc', 'get_blob', 'upload_blob', 'delete_workspace', 'replace_doc_with_markdown', '__proto__']) assert.match(refuse(t, { docId: 'tasks' }, ['tasks'], []), /no tool/);
  assert.match(refuse('read_doc', { docId: 'a', workspaceId: 'other' }, [], []), /workspaceId/);
  assert.match(refuse('read_doc', null, [], []), /JSON object/);
});
