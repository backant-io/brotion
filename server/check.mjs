// node server/check.mjs [write]     Signs in, reads limits, pages and a database. With "write": also a new page and a change. The page goes to the trash.
// Address, workspace and account: ~/.config/brotion-live/config.json. TRY="HOST AREA PORT" goes through ssh to a server that try.sh started.
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { board, secret } from '../live/board.mjs';
const c = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.config/brotion-live/config.json'), 'utf8')), write = process.argv.includes('write'), t0 = Date.now(); let relay, stop;
if (process.env.TRY) {
  const [host, area, port] = process.env.TRY.split(' '); if (!/^[\w.-]+$/.test(area) || !/^\d+$/.test(port)) throw new Error('TRY="HOST AREA PORT"');
  // A folder that only this user can open: who reaches the socket of ssh reaches the server
  const sock = path.join(fs.mkdtempSync(path.join(os.homedir(), '.config/brotion-live/chk-')), 's'); stop = () => { spawnSync('ssh', ['-o', `ControlPath=${sock}`, '-O', 'exit', host], { stdio: 'ignore' }); fs.rmSync(path.dirname(sock), { recursive: true, force: true }); };
  relay = net.createServer(s => { const p = spawn('ssh', ['-o', 'ControlMaster=auto', '-o', `ControlPath=${sock}`, '-o', 'ControlPersist=20', host, `incus exec ${area} -- nc 127.0.0.1 ${port}`], { stdio: ['pipe', 'pipe', 'ignore'] }); s.pipe(p.stdin); p.stdout.pipe(s); const end = () => { s.destroy(); p.kill(); }; s.on('error', end).on('close', end); p.on('close', end); p.stdin.on('error', end); });
  await new Promise(r => relay.listen(0, '127.0.0.1', r)); c.server = `http://127.0.0.1:${relay.address().port}`;
}
const ok = (name, good, more = '') => { console.log(good ? 'ok ' : 'BAD', name, more); if (!good) process.exitCode = 1; };
try {
  const info = await (await fetch(c.server + '/info')).json(); ok('server answers', !!info.compatibility, `${info.compatibility} ${info.type}`);
  const r = await fetch(c.server + '/api/auth/sign-in', { method: 'POST', headers: { 'content-type': 'application/json', 'x-affine-version': info.compatibility }, body: JSON.stringify({ email: c.email, password: secret('BOARD_PASSWORD', c.keychain ?? 'brotion', c.email) }) }), cookie = r.headers.getSetCookie().map(x => x.split(';')[0]).join('; '); ok('sign-in', r.ok, String(r.status));
  const q = async (query, variables) => { const a = await (await fetch(c.server + '/graphql', { method: 'POST', headers: { 'content-type': 'application/json', cookie, 'x-affine-version': info.compatibility }, body: JSON.stringify({ query, variables }) })).json(); if (a.errors) throw new Error(a.errors[0].message); return a.data; };
  const w = (await q('query($id:String!){workspace(id:$id){role quota{name memberLimit memberCount storageQuota usedStorageQuota blobLimit}}}', { id: c.workspace })).workspace, u = w.quota;
  ok('limits', u.memberLimit >= u.memberCount && u.storageQuota > u.usedStorageQuota && u.blobLimit > 0, `${u.name}: ${u.memberCount} of ${u.memberLimit} members, ${(u.usedStorageQuota / 1e6).toFixed(0)} MB of ${(u.storageQuota / 1e9).toFixed(0)} GB`);
  const b = await board(c, ['list_docs', 'read_doc', 'create_doc', 'append_markdown', 'search_docs', 'trash_doc']);
  try {
    const l = await b.call('list_docs', { first: 5 }), some = l.edges ?? l.docs ?? l.items ?? []; ok('pages', some.length > 0, `${l.totalCount ?? some.length}`);
    const id = some[0]?.node?.id ?? some[0]?.id ?? some[0]?.docId; ok('read a page', (await b.call('read_doc', { docId: id, view: 'outline' })).exists !== false);
    if (write) { const d = await b.call('create_doc', { title: 'Check ' + t0, content: 'one' }); await b.call('append_markdown', { docId: d.docId, markdown: 'two **' + t0 + '**' }); ok('write and read back', JSON.stringify(await b.call('read_doc', { docId: d.docId })).includes(String(t0))); await b.call('trash_doc', { docId: d.docId }); }
  } finally { await b.close(); }
} finally { relay?.close(); stop?.(); console.log(((Date.now() - t0) / 1000).toFixed(1) + ' s'); }
process.exit();
