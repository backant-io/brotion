// The board for an AI co-worker. The relay holds the sign-in, and the AI gets only the command "board".
// It runs as its own user: the AI cannot read the password, and it can call only the tools of the list below.
//   config (0600): {"server": "https://board.example.com", "email": "...", "password": "...", "workspace": "...", "edit": ["DOC_ID"]}
//   "edit" names the pages that it can change. It can also change the pages that it made. It can read and comment on all
//   other pages that its account can open. The server decides which pages these are.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const READ = ['list_docs', 'search_docs', 'search_workspace', 'read_doc', 'get_doc_revision', 'find_blocks', 'find_doc_by_title', 'export_doc_markdown', 'read_database_columns', 'read_database_cells', 'list_organize_nodes', 'list_children', 'list_comments', 'preview_doc_changes'];
const NEW = ['create_doc', 'create_doc_from_markdown', 'instantiate_template_native'];
const EDIT = ['append_block', 'append_markdown', 'edit_block_text', 'update_block', 'patch_doc_markdown', 'compose_database_from_intent', 'add_database_row', 'add_database_rows', 'update_database_row', 'update_database_rows', 'update_table_column_widths', 'update_table_cell'];
export const TOOLS = [...READ, 'create_comment', ...NEW, ...EDIT];

/** undefined: the call is permitted. Else: the sentence for the AI. */
export function refuse(tool, args, edit, own) {
  if (!TOOLS.includes(tool)) return `There is no tool "${tool}". Run: board tools`;
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return 'The arguments must be one JSON object.';
  if ('workspaceId' in args) return 'Leave workspaceId out: you have one workspace.';
  // affine-mcp-server 3.21.0 changes only the pages in these two arguments. Look again when you change its version
  const pages = [args.docId, args.parentDocId].filter(p => p !== undefined);
  if (EDIT.includes(tool) && !args.docId) return 'The argument docId is missing.';
  if ([...NEW, ...EDIT].includes(tool) && pages.some(p => !edit.includes(p) && !own.includes(p))) return 'You can read this page and comment on it, but not change it. Write a comment with create_comment, or make your own page. To put a new page into a folder, use folderId.';
}

async function main() {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js');
  const c = JSON.parse(fs.readFileSync(process.env.BOARD_CONFIG ?? '/etc/board/config.json', 'utf8'));
  const home = process.env.HOME, sock = process.env.BOARD_SOCKET ?? '/run/board/board.sock', file = path.join(home, 'own-pages.json');
  let own = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  let mcp, idle, queue = Promise.resolve();

  const start = async () => {
    if (mcp) return mcp;
    const transport = new StdioClientTransport({
      command: process.execPath, args: [path.join(path.dirname(fileURLToPath(import.meta.url)), 'node_modules/affine-mcp-server/bin/affine-mcp')], stderr: 'ignore',
      env: { PATH: process.env.PATH, HOME: home, AFFINE_BASE_URL: c.server, AFFINE_EMAIL: c.email, AFFINE_PASSWORD: c.password, AFFINE_WORKSPACE_ID: c.workspace, AFFINE_ALLOWED_WORKSPACES: c.workspace, AFFINE_ALLOWED_TOOLS: TOOLS.join(','), AFFINE_LOGIN_AT_START: 'sync' },
    });
    const client = new Client({ name: 'board-relay', version: '1' });
    client.onclose = () => (mcp = undefined);
    await client.connect(transport);
    return (mcp = client);
  };
  // The server process needs about 100 MB: it stops after 10 minutes without a call
  const rest = () => { clearTimeout(idle); idle = setTimeout(() => mcp?.close(), 600_000); };

  const run = async ({ tool, args = {} }) => {
    if (tool === 'tools') { const { tools } = await (await start()).listTools(); return { ok: true, text: tools.filter(t => TOOLS.includes(t.name)).map(t => `${t.name}: ${t.description.split('. ')[0]}`).join('\n') }; }
    if (tool === 'help') { const { tools } = await (await start()).listTools(); const t = tools.find(t => t.name === args.tool); return t ? { ok: true, text: `${t.description}\n${JSON.stringify(t.inputSchema.properties, null, 1)}` } : { ok: false, text: refuse(args.tool, {}, [], []) }; }
    const no = refuse(tool, args, c.edit, own);
    if (no) return { ok: false, text: no };
    const r = await (await start()).callTool({ name: tool, arguments: args }, undefined, { timeout: 90_000 });
    const text = r.content?.map(x => x.text ?? '').join('') || JSON.stringify(r.structuredContent ?? {});
    if (NEW.includes(tool) && !r.isError) {
      const id = r.structuredContent?.docId ?? (() => { try { return JSON.parse(text).docId; } catch { return undefined; } })();
      if (id) fs.writeFileSync(file, JSON.stringify((own = [...own, id])));
    }
    return { ok: !r.isError, text };
  };

  fs.rmSync(sock, { force: true });
  http.createServer((q, s) => {
    let b = '';
    q.on('data', d => { b += d; if (b.length > 2e6) q.destroy(); });
    q.on('end', () => {
      // One call after the other: two writes on one page at the same time can lose text
      queue = queue.then(async () => {
        let o, call = {};
        try { call = JSON.parse(b); o = await run(call); } catch (e) { o = { ok: false, text: String(e.message ?? e).slice(0, 500) }; }
        rest();
        console.log(o.ok ? 'ok' : 'no', call.tool, call.args?.docId ?? '');
        s.end(JSON.stringify(o));
      });
    });
  }).listen(sock, () => {
    const gid = Number(process.env.BOARD_GID);
    if (gid) fs.chownSync(sock, process.getuid(), gid);
    fs.chmodSync(sock, 0o660);
    console.log('ready');
  });
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
