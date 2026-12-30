// node --test devview/rex.test.ts. The second test needs Rex on this Mac: it makes a session of its own and closes it.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { Rex, rexIsHere, stateOf } from './rex.ts';

test('a question of Claude is more important than all other signs', () => {
  assert.equal(stateOf([{ state: 'blocked', kind: 'question', msg: 'Which way?' }, { id: 'x', state: 'working' }], '✳ Plan').state, 'asks');
  assert.equal(stateOf([], '◐ Plan').state, 'works');
  assert.equal(stateOf([{ state: 'done' }, { id: 'x', state: 'working' }], 'Plan').state, 'works'); // a job in the background still runs
  assert.equal(stateOf([{ state: 'done' }], 'Plan').state, 'done');
  assert.equal(stateOf([], '✳ Plan').state, 'quiet');
  assert.equal(stateOf([], 'me@mac:~').state, 'shell');
});

const rex = (...a: string[]) => execFileSync('rex', a, { encoding: 'utf8' });
test('a terminal streams, takes text and a size, and shows old output', { skip: !rexIsHere(), timeout: 20000 }, async () => {
  const made = JSON.parse(rex('new', 'brotion-test', '--json', '--', '/bin/sh', '-c', 'seq 1 30000; exec /bin/sh')), id = made.initial_windows[0].block_ids[0];
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  let known: string[] = [], size = '';
  const r = new Rex({ list: l => { known = l.map(t => t.id); }, gone: () => {}, size: (i, c, w, mine) => { if (i === id) size = `${c}x${w} ${mine}`; } });
  try {
    for (let i = 0; i < 50 && !known.includes(id); i++) await wait(100);
    await wait(500);
    await r.fit(id, 90, 20);
    let out = '';
    await r.open(id, b => { out += b.toString(); }, () => {});
    const before = await r.screen(id);
    assert.match(before, /29999\r?\n30000/);
    assert.ok(before.length > 100000 && before.length <= 300000, `old output: ${before.length}`);
    await r.write(id, 'echo a$((40+2))b; stty size\r');
    await wait(500);
    assert.match(out, /a42b/);
    assert.match(out, /20 90/);
    await r.fit(id, 70, 15);
    await wait(300);
    assert.equal(size, '70x15 true');
  } finally { r.stop(); rex('kill', 'brotion-test'); }
});
