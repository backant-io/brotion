// node --test live/live.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromGithub, fromPosthog, online } from './live.mjs';

test('a pull request with a failed check is never "Ready to merge"', () => {
  const p = (number, x = {}, state = 'SUCCESS') => ({ number, title: 't', url: 'u', isDraft: false, createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-02T10:00:00Z', reviewDecision: null, commits: { nodes: [{ commit: { statusCheckRollup: state && { state } } }] }, ...x });
  const { pulls, list } = fromGithub({ r0: { url: 'x', issues: { totalCount: 4 }, releases: { nodes: [] }, defaultBranchRef: null, pullRequests: { totalCount: 5, nodes: [p(1), p(2, {}, 'FAILURE'), p(3, { isDraft: true }, 'FAILURE'), p(4, {}, 'PENDING'), p(5, {}, null)] } }, r1: null }, [{ name: 'app', product: 'A' }, { name: 'gone', product: 'B' }]);
  assert.deepEqual(pulls.map(x => x.State), ['Ready to merge', 'Checks failed', 'Draft', 'Checks run', 'Ready to merge']);
  assert.equal(pulls[1].Key, 'app 2');
  assert.equal(list.length, 1); // a repo that we cannot read makes no row
});

test('today, this week and the week before do not overlap', () => {
  const rows = [['a.com', '2026-12-30', 5], ['a.com', '2026-12-24', 1], ['a.com', '2026-12-23', 10], ['a.com', '2026-12-16', 100], ['b.com', '2026-12-30', 7]];
  const { numbers, days } = fromPosthog(rows, ['a.com', 'b.com'], '2026-12-30');
  assert.deepEqual(numbers['a.com'], { 'Visitors today': 5, 'Visitors, 7 days': 6, 'The 7 days before': 10 });
  assert.deepEqual(days.at(-1), { Title: '2026-12-30', Date: '2026-12-30', 'a.com': 5, 'b.com': 7 });
  assert.equal(days[0]['b.com'], 0); // a day without visitors is 0 and not empty, or the line in the chart is wrong
});

test('a page that answers is not enough when a site has a health page', async () => {
  const says = (text, status = 200) => async () => ({ status, text: async () => text });
  assert.equal(await online({ domain: 'a.com' }, says('', 404)), 'Online');
  assert.equal(await online({ domain: 'a.com', health: 'health' }, says('<html>')), 'Error'); // the start page of the board, because a tunnel rule is gone
  assert.equal(await online({ domain: 'a.com', health: 'health' }, says('not good: the last backup is older than 26 hours', 500)), 'Error');
  assert.equal(await online({ domain: 'a.com', health: 'health' }, says('ok\n')), 'Online');
});
