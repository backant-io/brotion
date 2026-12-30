#!/usr/bin/env node
// The command of the AI co-worker. It talks only to the relay on this machine.
import fs from 'node:fs';
import http from 'node:http';

const [tool, ...rest] = process.argv.slice(2);
if (!tool || tool === '--help') {
  console.log(`board: the company board (Brotion)

  board tools                      all tools, one line each
  board help TOOL                  the arguments of one tool
  board TOOL '{"key": "value"}'    call a tool; "-" reads the JSON from standard input

Example: board search_docs '{"query": "brand"}'`);
  process.exit(tool ? 0 : 1);
}
let args;
try {
  const text = rest[0] === '-' ? fs.readFileSync(0, 'utf8') : rest.join(' ');
  args = tool === 'help' ? { tool: rest[0] } : JSON.parse(text || '{}');
} catch (e) {
  console.error(`This is not correct JSON: ${e.message}. For a long text, write the JSON to a file and run: board ${tool} - < FILE`);
  process.exit(1);
}
const q = http.request({ socketPath: process.env.BOARD_SOCKET ?? '/run/board/board.sock', method: 'POST' }, s => {
  let b = '';
  s.on('data', d => (b += d)).on('end', () => { const o = JSON.parse(b); console.log(o.text); process.exitCode = o.ok ? 0 : 1; });
});
q.on('error', e => { console.error(`The board does not answer (${e.code}). Try again in one minute. If it stays so, tell your manager.`); process.exitCode = 1; });
q.end(JSON.stringify({ tool, args }));
