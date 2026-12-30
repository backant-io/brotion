import '../../brand/theme.css';
import '../style.css';
import { createRoot } from 'react-dom/client';
import { type Api, Dashboard } from '../dashboard';
import type { Db, Entry } from '../model';

const q = new URLSearchParams(location.search);
document.documentElement.dataset.theme = q.get('theme') ?? 'light';
document.body.style.cssText = 'margin:0;padding:' + (q.get('pad') ?? '28px 40px');
const own = await fetch('data.json');
const data = await (own.ok && !q.has('sample') ? own : await fetch('sample.json')).json();
const recipe = await (await fetch(`recipes/${q.get('r') ?? 'home'}.yaml`)).text();
let n = 0, text = recipe; const runs = new Set<() => void>(); const tell = () => { n++; runs.forEach(f => f()); };
const dbs = data.dbs as Db[];
const google: Entry[] = q.has('google') ? data.google ?? [] : [];
const api: Api = {
  me: q.get('me') ?? 'Ana', subscribe: f => (runs.add(f), () => runs.delete(f)), version: () => n, db: name => dbs.find(d => d.name === name || d.docId === name) ?? null,
  set: (db, row, col, v) => { const d = dbs.find(x => x.key === db.key)!; d.rows = d.rows.map(r => (r.id !== row ? r : col === 'Title' ? { ...r, title: String(v) } : { ...r, cells: { ...r.cells, [col]: v } })); dbs[dbs.indexOf(d)] = { ...d }; tell(); },
  add: (db, c) => { const { Title, ...cells } = c; const i = dbs.findIndex(x => x.key === db.key); dbs[i] = { ...dbs[i], rows: [...dbs[i].rows, { id: 'n' + n, title: String(Title), cells }] }; tell(); },
  pages: () => data.pages, open: t => console.log('open', JSON.stringify(t)), newPage: t => console.log('new page', t), google: () => (q.has('google') ? google : 'none'), connectGoogle: () => console.log('connect'), readonly: q.has('readonly'), code: () => console.log('code'), title: () => 'The page', rename: t => console.log('rename', t), save: r => { text = r; draw(); console.log('saved'); },
};
const root = createRoot(document.getElementById('app')!);
const draw = () => root.render(<Dashboard recipe={text} api={api} today={q.get('today') ?? undefined} />);
draw();
