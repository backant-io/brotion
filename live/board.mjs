// The connection to the board for the jobs in this folder: its own process with only the tools that a job needs.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** From the environment, else from the keychain of the Mac. */
export const secret = (name, service, account) => {
  if (process.env[name]) return process.env[name];
  try { return execFileSync('security', ['find-generic-password', '-s', service, '-a', account, '-w'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; }
};

export async function board(c, tools) {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js');
  const mcp = new Client({ name: 'live', version: '1' });
  // Its own folder, that no other user of this computer can write: the program reads settings from its home
  const home = path.join(os.homedir(), '.config/brotion-live/home');
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  await mcp.connect(new StdioClientTransport({
    command: process.execPath, args: [path.join(path.dirname(fileURLToPath(import.meta.url)), 'node_modules/affine-mcp-server/bin/affine-mcp')], stderr: 'ignore',
    env: { PATH: '/usr/bin:/bin', HOME: home, MCP_TRANSPORT: 'stdio', AFFINE_ALLOWED_WORKSPACES: c.workspace, AFFINE_ALLOWED_TOOLS: tools.join(','), AFFINE_BASE_URL: c.server, AFFINE_EMAIL: c.email, AFFINE_PASSWORD: secret('BOARD_PASSWORD', c.keychain ?? 'brotion', c.email), AFFINE_WORKSPACE_ID: c.workspace, AFFINE_LOGIN_AT_START: 'sync' },
  }));
  const call = async (name, args) => { const r = await mcp.callTool({ name, arguments: { workspaceId: c.workspace, ...args } }, undefined, { timeout: 60000 }), t = r.content?.[0]?.text ?? ''; if (r.isError) throw new Error(`${name}: ${t.slice(0, 300)}`); return r.structuredContent ?? JSON.parse(t); };
  return { call, close: () => mcp.close() };
}
