// Connects the dashboard to AFFiNE: a code block with the first line "# dashboard" is drawn as a dashboard.
// patch/apply.py copies this folder to packages/frontend/core/src/blocksuite/view-extensions/dashboard.
import './style.css';

import { CALENDAR_INTEGRATION_SCROLL_ANCHOR } from '@affine/core/desktop/dialogs/setting/navigation-constants';
import { AuthService, WorkspaceServerService } from '@affine/core/modules/cloud';
import { DesktopApiService } from '@affine/core/modules/desktop-api';
import { WorkspaceDialogService } from '@affine/core/modules/dialogs';
import { type Doc, DocsService } from '@affine/core/modules/doc';
import { IntegrationService } from '@affine/core/modules/integration';
import { UrlService } from '@affine/core/modules/url';
import { WorkbenchService } from '@affine/core/modules/workbench';
import { calendarProvidersQuery } from '@affine/graphql';
import { CodeBlockPreviewExtension } from '@blocksuite/affine/blocks/code';
import type { CodeBlockModel, DatabaseBlockModel } from '@blocksuite/affine/model';
import { type Store, Text } from '@blocksuite/affine/store';
import type { FrameworkProvider } from '@toeverything/infra';
import dayjs from 'dayjs';
import { html } from 'lit';
import { Component, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { type Api, Dashboard, type Page } from './dashboard';
import { type Db, type Entry, eventDays, plus, type Row, type Value } from './model';
import { BrandPage } from './page';

type Open = { doc: Doc; release: () => void; ready: boolean };

class Board implements Api {
  private n = 0;
  private wait = false;
  private readonly runs = new Set<() => void>();
  private readonly open_ = new Map<string, Open>();
  private readonly cache = new Map<string, Db>();
  private readonly ends: (() => void)[] = [];
  private titles: Page[] = [];
  private events: Entry[] | 'off' | 'none' | undefined;
  private asked = '';

  constructor(
    private readonly f: FrameworkProvider,
    private readonly model: CodeBlockModel
  ) {
    const docs = f.get(DocsService);
    let title = new Map<string, string>(), time = new Map<string, number | undefined>(), live = new Set<string>();
    const pages = () => {
      this.titles = [...title].filter(([id]) => live.has(id)).map(([id, t]) => ({ id, title: t, updated: time.get(id) }));
      this.tell();
    };
    const subs = [
      docs.allDocTitle$().subscribe(l => { title = new Map(l.map(d => [d.id, d.title])); pages(); }),
      docs.allDocsUpdatedDate$().subscribe(l => { time = new Map(l.map(d => [d.id, d.updatedDate])); pages(); }),
      docs.allNonTrashDocIds$().subscribe(l => { live = new Set(l); pages(); }),
    ];
    this.ends.push(...subs.map(s => () => s.unsubscribe()), this.watch(model.store));
  }

  dispose() {
    this.ends.forEach(end => end());
    this.open_.forEach(o => o.release());
    this.runs.clear();
  }

  subscribe = (run: () => void) => { this.runs.add(run); return () => void this.runs.delete(run); };
  version = () => this.n;
  /** Many changes in one moment draw the page one time. */
  private tell() {
    if (this.wait) return;
    this.wait = true;
    setTimeout(() => { this.wait = false; this.n++; this.runs.forEach(r => r()); });
  }
  private watch(store: Store) {
    const run = () => { this.cache.clear(); this.tell(); };
    store.spaceDoc.on('update', run);
    return () => store.spaceDoc.off('update', run);
  }

  get me() {
    const auth = this.f.get(WorkspaceServerService).server?.scope.get(AuthService);
    return auth?.session.account$.value?.label.split(' ')[0] ?? '';
  }
  get readonly() { return this.model.store.readonly; }

  private find(store: Store, title?: string) {
    const all = store.getBlocksByFlavour('affine:database').map(b => b.model as DatabaseBlockModel);
    return title === undefined ? all[0] : all.find(m => m.props.title.toString().trim() === title);
  }

  private model_(name: string): { store: Store; model: DatabaseBlockModel } | undefined | null {
    // First a database on this page: so a copy of a project page works with its own tasks
    const own = this.find(this.model.store, name);
    if (own) return { store: this.model.store, model: own };
    const [page, title] = name.split(' / ');
    const p = this.titles.find(x => x.id === page) ?? this.titles.find(x => x.title === page);
    if (!p) return this.titles.length ? null : undefined;
    let o = this.open_.get(p.id);
    if (!o) {
      const { doc, release } = this.f.get(DocsService).open(p.id);
      const end = doc.addPriorityLoad(10), entry: Open = { doc, release, ready: false };
      o = entry;
      this.open_.set(p.id, entry);
      this.ends.push(this.watch(doc.blockSuiteDoc));
      doc.waitForSyncReady().then(() => { entry.ready = true; this.tell(); }, console.error).finally(end);
    }
    const store = o.doc.blockSuiteDoc, model = this.find(store, title);
    return model ? { store, model } : o.ready ? null : undefined;
  }

  db = (name: string): Db | undefined | null => {
    const hit = this.cache.get(name);
    if (hit) return hit;
    const m = this.model_(name);
    if (!m) return m;
    const columns = m.model.props.columns.map(c => ({ id: c.id, name: c.name, type: c.type, options: ((c.data as { options?: { id: string; value: string }[] }).options ?? []).map(o => ({ id: o.id, value: o.value })) }));
    const rows = m.model.children.map((r): Row => {
      const cells: Record<string, Value> = {};
      for (const c of columns) {
        const v = m.model.props.cells[r.id]?.[c.id]?.value;
        const word = (id: unknown) => c.options.find(o => o.id === id)?.value;
        if (v == null) continue;
        cells[c.name] = c.type === 'select' ? word(v) : c.type === 'multi-select' ? (v as string[]).map(word).filter(x => x !== undefined) : typeof v === 'object' ? String(v) : (v as Value);
      }
      return { id: r.id, title: this.text(r.text), cells };
    });
    const db: Db = { key: `${m.store.id}/${m.model.id}`, docId: m.store.id, name: m.model.props.title.toString().trim() || name, columns, rows };
    this.cache.set(name, db);
    return db;
  };

  /** A title can have links to pages: these have no text of their own. */
  private text(t?: Text) {
    return (t?.toDelta() ?? []).map(d => { const id = (d.attributes as { reference?: { pageId?: string } } | undefined)?.reference?.pageId; return id ? (this.titles.find(p => p.id === id)?.title ?? '') : d.insert; }).join('').trim();
  }

  private write(db: Db, run: (store: Store, model: DatabaseBlockModel) => void) {
    const [docId, id] = db.key.split('/');
    const store = docId === this.model.store.id ? this.model.store : this.open_.get(docId)?.doc.blockSuiteDoc;
    const model = store?.getBlock(id)?.model as DatabaseBlockModel | undefined;
    if (!store || !model) return;
    store.captureSync();
    store.transact(() => run(store, model));
  }

  private cell(db: Db, model: DatabaseBlockModel, row: string, name: string, v: Value) {
    const c = db.columns.find(x => x.name === name);
    if (!c) return;
    const id = (word: unknown) => c.options.find(o => o.value === word)?.id;
    let value: unknown = v;
    if (c.type === 'select') value = id(v) ?? null;
    else if (c.type === 'multi-select') value = (v as string[]).map(id).filter(Boolean);
    else if (c.type === 'rich-text') value = new Text(String(v ?? ''));
    const cells = model.props.cells;
    cells[row] ??= {};
    cells[row][c.id] = { columnId: c.id, value };
  }

  set = (db: Db, row: string, name: string, v: Value) =>
    this.write(db, (store, model) => {
      if (name !== 'Title') return this.cell(db, model, row, name, v);
      const t = store.getBlock(row)?.model.text;
      if (t) t.replace(0, t.length, String(v));
    });

  add = (db: Db, { Title, ...cells }: Record<string, Value>) =>
    this.write(db, (store, model) => {
      const row = store.addBlock('affine:paragraph', { text: new Text(String(Title)) }, model.id);
      for (const [name, v] of Object.entries(cells)) if (v != null && v !== '') this.cell(db, model, row, name, v);
    });

  pages = () => this.titles;

  open = (to: { page?: string; row?: string; url?: string }, event?: { metaKey?: boolean }) => {
    if (to.url) return this.f.get(UrlService).openExternal(to.url);
    const p = this.titles.find(x => x.id === to.page) ?? this.titles.find(x => x.title === to.page);
    if (p) this.f.get(WorkbenchService).workbench.openDoc(to.row ? { docId: p.id, mode: 'page', blockIds: [to.row] } : p.id, { at: event?.metaKey ? 'new-tab' : 'active' });
  };

  /** A copy of the page with this title. Each page can be a template, so Claude can write one too. */
  newPage = (template?: string) => {
    const t = template && this.titles.find(p => p.title === template), docs = this.f.get(DocsService);
    const show = (id: string) => this.f.get(WorkbenchService).workbench.openDoc(id);
    if (t) docs.duplicateFromTemplate(t.id).then(show, console.error);
    else show(docs.createDoc().id);
  };

  google = (from: string, to: string) => {
    if (this.asked !== from + to) {
      this.asked = from + to;
      this.load(from, to).then(e => { this.events = e; this.tell(); }, console.error);
    }
    return this.events;
  };

  private async load(from: string, to: string): Promise<Entry[] | 'off' | 'none'> {
    const gql = this.f.get(WorkspaceServerService).server?.gql;
    if (!gql) return 'off';
    const { serverConfig: s } = await gql({ query: calendarProvidersQuery });
    if (!s.calendarProviders.length) return 'off';
    const c = this.f.get(IntegrationService).calendar;
    const [spaces] = await Promise.all([c.revalidateWorkspaceCalendars(), c.loadAccountCalendars()]);
    const on = (spaces[0]?.items ?? []).filter(i => i.enabled).map(i => i.subscriptionId);
    if (!on.length) return 'none';
    const names = new Map([...c.accountCalendars$.value.values()].flat().map(x => [x.id, x.displayName ?? 'Google Calendar']));
    const colors = ['people', 'marketing', 'finance', 'support'];
    return (await c.revalidateEventsRange(dayjs(from), dayjs(to))).filter(e => on.includes(e.subscriptionId)).flatMap(e => {
      const [first, last] = eventDays(e);
      const out: Entry[] = [];
      for (let day = first; day === first || (day <= last && out.length < 62); day = plus(day, 1))
        out.push({ id: e.id + day, title: e.title || 'Busy', day, time: e.allDay || day !== first ? undefined : dayjs(e.startAtUtc).format('HH:mm'), many: first !== last, source: names.get(e.subscriptionId) ?? 'Google Calendar', color: colors[on.indexOf(e.subscriptionId) % colors.length] });
      return out;
    });
  }

  connectGoogle = () => void this.f.get(WorkspaceDialogService).open('setting', { activeTab: 'workspace:integrations', scrollAnchor: CALENDAR_INTEGRATION_SCROLL_ANCHOR });

  code = () => this.model.store.updateBlock(this.model, { preview: false });
  newer = BUILD_CONFIG.isElectron ? () => void this.f.getOptional(DesktopApiService)?.handler.updater.checkForUpdates().catch(console.error) : undefined;
  title = () => this.titles.find(p => p.id === this.model.store.id)?.title ?? '';
  rename = (title: string) => void this.f.get(DocsService).changeDocTitle(this.model.store.id, title).catch(console.error);

  save = (recipe: string) => {
    const { store, props } = this.model;
    store.captureSync();
    store.transact(() => props.text.replace(0, props.text.length, `# dashboard\n${recipe.trimEnd()}`));
  };
}

class Catch extends Component<{ children: ReactNode; recipe: string }, { bad?: string }> {
  override state: { bad?: string } = {};
  /** A new recipe gets a new try. The page is not built again for it, so the map keeps its view. */
  override componentDidUpdate(old: { recipe: string }) { if (old.recipe !== this.props.recipe && this.state.bad) this.setState({ bad: undefined }); }
  static getDerivedStateFromError = (e: Error) => ({ bad: e.message });
  override render() {
    return this.state.bad ? <div className="bd"><p className="bd-problems">The dashboard cannot be drawn: {this.state.bad}. Change to the code view to correct the recipe.</p></div> : this.props.children;
  }
}

/** The editor must not see what a person does in the dashboard, or a Backspace in a field deletes the block. */
const OURS = ['keydown', 'keyup', 'keypress', 'beforeinput', 'input', 'copy', 'cut', 'paste', 'compositionstart', 'compositionupdate', 'compositionend', 'pointerdown', 'mousedown', 'click', 'dblclick', 'contextmenu', 'focusin', 'dragstart', 'dragenter', 'dragover', 'dragleave', 'drop', 'dragend'];

class DashboardPreview extends HTMLElement {
  framework?: FrameworkProvider;
  model?: CodeBlockModel;
  private root?: Root;
  private board?: Board;
  private off?: () => void;

  constructor() {
    super();
    OURS.forEach(t => this.addEventListener(t, e => e.stopPropagation()));
  }

  connectedCallback() {
    const { framework, model } = this;
    if (this.root || !framework || !model) return;
    this.contentEditable = 'false';
    const board = (this.board = new Board(framework, model));
    const root = (this.root = createRoot(this.appendChild(document.createElement('div'))));
    const draw = () => { const recipe = model.props.text.toString(); root.render(<Catch recipe={recipe}><Dashboard recipe={recipe} api={board} /></Catch>); };
    draw();
    const text = model.props.text.yText;
    text.observe(draw);
    this.off = () => text.unobserve(draw);
  }

  disconnectedCallback() {
    this.off?.();
    const { root, board } = this, old = this.firstElementChild; // the editor can put this element back at once
    this.root = this.board = undefined;
    // React does not permit an unmount while it draws
    setTimeout(() => { root?.unmount(); board?.dispose(); old?.remove(); });
  }
}

export const dashboardEffects = () => {
  if (!customElements.get('brand-dashboard')) customElements.define('brand-dashboard', DashboardPreview);
  if (!customElements.get('brand-page')) customElements.define('brand-page', BrandPage);
};

/** "page" is a designed page (first line "<!-- page -->"). "html" is a small piece of HTML in a text: the same frame, but it looks like a code block. */
export const pagePreview = (lang: 'page' | 'html', framework?: FrameworkProvider) =>
  CodeBlockPreviewExtension(lang, model => {
    const text = model.props.text.yText;
    const host = {
      text: () => text.toString(),
      watch: (run: () => void) => { text.observe(run); return () => text.unobserve(run); },
      open: (href: string) => {
        if (/^https?:/.test(href)) return framework?.get(UrlService).openPopupWindow(href);
        const name = decodeURIComponent(href.replace(/^page:/, '')), docs = framework?.get(DocsService).list.docs$.value ?? [];
        const doc = docs.find(d => d.id === name) ?? docs.find(d => d.title$.value === name && !d.trash$.value);
        if (href.startsWith('page:') && doc) framework?.get(WorkbenchService).workbench.openDoc(doc.id);
      },
    };
    return html`<brand-page ?wide=${lang === 'page'} .host=${host}></brand-page>`;
  });

export const dashboardPreview = (framework?: FrameworkProvider) =>
  CodeBlockPreviewExtension('dashboard', model => (framework ? html`<brand-dashboard .framework=${framework} .model=${model}></brand-dashboard>` : null));
