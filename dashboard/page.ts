// A designed page: a code block with HTML whose first line is "<!-- page -->" is drawn as a page in the brand style.
// The HTML runs in a frame with an origin of its own and without a network: it cannot read the board, the sign-in or other pages.
// patch/apply.py copies this file next to affine.tsx, which gives it the text and opens the links.

const FONTS = [
  { family: 'Cabin', weight: '400 700', style: 'normal', url: new URL('../../../../../component/src/fonts/brand/Cabin.woff2', import.meta.url).href },
  { family: 'Cabin', weight: '400 700', style: 'italic', url: new URL('../../../../../component/src/fonts/brand/Cabin-Italic.woff2', import.meta.url).href },
  { family: 'EB Garamond', weight: '400 800', style: 'normal', url: new URL('../../../../../component/src/fonts/brand/EBGaramond.woff2', import.meta.url).href },
  { family: 'EB Garamond', weight: '400 800', style: 'italic', url: new URL('../../../../../component/src/fonts/brand/EBGaramond-Italic.woff2', import.meta.url).href },
];
let fonts: Promise<{ family: string; weight: string; style: string; data: ArrayBuffer }[]> | undefined;
const loadFonts = () => (fonts ??= Promise.all(FONTS.map(async ({ url, ...f }) => ({ ...f, data: await (await fetch(url)).arrayBuffer() }))).catch(() => { fonts = undefined; return []; }));

const POLICY = "default-src 'none'; frame-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; form-action 'none'; base-uri 'none'";

// Names and values are the same as in style.css and brand/theme.css
const BASE = `
:root { color-scheme: light; --paper: #f6f5f1; --raised: #fbfaf7; --sunk: #e8e4db; --ink: #19191b; --soft: #5f5c55; --hair: #19191b1f; --link: #354e81; --late: #9c2f17;
  --serif: 'EB Garamond', Georgia, serif; --sans: 'Cabin', 'Helvetica Neue', Arial, sans-serif; --pale: #eeebe4; --mid: #a9a69d; --strong: #5f5c55; --deep: #19191b; }
:root[data-theme='dark'] { color-scheme: dark; --paper: #19191b; --raised: #29292c; --sunk: #232325; --ink: #f6f5f1; --soft: #bdb9af; --hair: #f6f5f126; --link: #8ea8da; --late: #ff9a80; --pale: #29292c; --mid: #7d7a71; --strong: #bdb9af; --deep: #f6f5f1; }
.sales { --pale: #e4eaf6; --mid: #8ea8da; --strong: #354e81; --deep: #12203e; }
.marketing { --pale: #f7e3e8; --mid: #de9aae; --strong: #79364d; --deep: #391220; }
.support { --pale: #fae6d6; --mid: #e8a46e; --strong: #774004; --deep: #361900; }
.finance { --pale: #e9e6f6; --mid: #a999d8; --strong: #554283; --deep: #25193e; }
.people { --pale: #e3f0df; --mid: #9cc98e; --strong: #2e5d1c; --deep: #0d2904; }
.dev { --pale: #dff0ec; --mid: #7dbfb2; --strong: #065d52; --deep: #002823; }
.ops { --pale: #f6efd0; --mid: #d9c36a; --strong: #5f4f00; --deep: #292101; }
.legal { --pale: #e6ecef; --mid: #9db3bf; --strong: #3d5360; --deep: #17242b; }
[data-theme='dark'] .sales { --pale: #26344f; --strong: #b4c6ea; --deep: #f6f5f1; }
[data-theme='dark'] .marketing { --pale: #4a2734; --strong: #efbccb; --deep: #f6f5f1; }
[data-theme='dark'] .support { --pale: #492c0e; --strong: #f3c49c; --deep: #f6f5f1; }
[data-theme='dark'] .finance { --pale: #392f53; --strong: #cfc3ee; --deep: #f6f5f1; }
[data-theme='dark'] .people { --pale: #243f1b; --strong: #bfe0b4; --deep: #f6f5f1; }
[data-theme='dark'] .dev { --pale: #0f403a; --strong: #a9dbd1; --deep: #f6f5f1; }
[data-theme='dark'] .ops { --pale: #40370b; --strong: #ead88f; --deep: #f6f5f1; }
[data-theme='dark'] .legal { --pale: #2c3b44; --strong: #c1d2db; --deep: #f6f5f1; }
*, ::before, ::after { box-sizing: border-box; }
html { background: var(--paper); overflow: hidden; -webkit-text-size-adjust: 100%; }
body { margin: 0; padding: 4px 2px 48px; display: flow-root; color: var(--ink); font: 400 17px/1.55 var(--sans); overflow-wrap: break-word; }
h1, h2, h3, h4, p, ul, ol, dl, figure, blockquote, pre, table { margin: 0; }
h1, h2 { font-family: var(--serif); font-weight: 600; letter-spacing: -.012em; text-wrap: balance; }
h1 { font-size: clamp(38px, 6vw, 60px); line-height: 1.04; max-width: 20ch; }
h2 { font-size: clamp(27px, 3.4vw, 34px); line-height: 1.12; max-width: 30ch; }
h3 { font-size: 18px; line-height: 1.35; }
h4 { font-size: 16px; line-height: 1.4; }
p, li, dd, blockquote { max-width: 68ch; }
:is(p, ul, ol, dl, pre, table, figure, blockquote, h3, h4, details, .scroll, .grid, .two, .side, .card) + :is(p, ul, ol, dl, pre, figure, blockquote, details) { margin-top: 12px; }
* + :is(h3, h4) { margin-top: 24px; }
* + :is(table, .scroll, .grid, .two, .side, .card, .band) { margin-top: 20px; }
:is(h1, h2, h3, h4) + p, h3 + :is(ul, ol) { margin-top: 8px; }
h1 + p { margin-top: 16px; }
:is(.grid, .two, .side, .card, .band, .scroll, table) + :is(p, ul, ol, dl, pre, figure, blockquote, details, h3) { margin-top: 26px; }
* + h2, * + section, section + * { margin-top: 56px; }
section > h2:first-child { margin-top: 0; }
ul, ol { padding-left: 1.25em; }
li + li { margin-top: 5px; }
li::marker { color: var(--soft); }
a { color: var(--link); text-underline-offset: 3px; text-decoration-thickness: 1px; }
a:hover { text-decoration-thickness: 2px; }
:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; border-radius: 3px; }
small, .soft, figcaption { color: var(--soft); font-size: 15px; }
hr { border: 0; border-top: 1px solid var(--hair); margin: 40px 0; }
blockquote { font: 500 25px/1.32 var(--serif); }
code, pre { font: 14px/1.5 ui-monospace, 'SF Mono', Menlo, monospace; }
code { background: var(--sunk); padding: 1px 5px; border-radius: 4px; }
pre { background: var(--sunk); padding: 14px 16px; border-radius: 8px; overflow-x: auto; }
pre code { background: none; padding: 0; }
table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
th { text-align: left; font-weight: 700; font-size: 15px; color: var(--soft); vertical-align: bottom; }
th, td { padding: 9px 20px 9px 0; border-bottom: 1px solid var(--hair); }
td { vertical-align: top; }
th:last-child, td:last-child { padding-right: 0; }
td.n, th.n { text-align: right; }
.scroll { overflow-x: auto; }
img, svg, video, canvas { max-width: 100%; height: auto; }
summary { cursor: pointer; font-weight: 700; padding: 8px 0; }
button, input, select, textarea { font: inherit; color: inherit; background: var(--raised); border: 1px solid var(--hair); border-radius: 6px; padding: 7px 12px; }
button { cursor: pointer; font-weight: 700; }
button:hover { border-color: var(--ink); }
.lead { font-size: 21px; line-height: 1.45; max-width: 56ch; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr)); gap: 16px; }
.two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr)); gap: 24px 48px; }
.side { display: grid; grid-template-columns: minmax(0, 1fr) minmax(220px, 320px); gap: 32px 56px; }
:is(.grid, .two, .side) > * { margin-top: 0; min-width: 0; }
.card { background: var(--pale); color: var(--deep); border-radius: 10px; padding: 18px 20px 20px; }
.card :is(.soft, small) { color: inherit; opacity: .78; }
.band { background: var(--pale); color: var(--deep); border-radius: 14px; padding: clamp(28px, 5vw, 60px) clamp(20px, 4.5vw, 56px); }
.band :is(.soft, small) { color: inherit; opacity: .8; }
.note { border-left: 3px solid var(--mid); padding: 2px 0 2px 16px; }
.num { font: 600 44px/1 var(--serif); font-variant-numeric: lining-nums tabular-nums; letter-spacing: -.02em; }
.tag { display: inline-block; background: var(--pale); color: var(--deep); border-radius: 5px; padding: 1px 9px; font-size: 15px; font-weight: 700; }
@media (max-width: 720px) { .side { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { *, ::before, ::after { animation: none !important; transition: none !important; } }
`;

const BOOT = `(() => {
  const root = document.documentElement, board = parent.parent, say = m => board.postMessage({ brandPage: m }, '*');
  const size = () => say({ height: Math.ceil(root.getBoundingClientRect().height) });
  addEventListener('message', async e => {
    if (e.source !== board) return;
    if (e.data.theme) root.dataset.theme = e.data.theme;
    if (!e.data.fonts) return;
    await Promise.all(e.data.fonts.map(f => new FontFace(f.family, f.data, { weight: f.weight, style: f.style }).load().then(x => document.fonts.add(x), () => {})));
    size(); say({ ready: true });
  });
  addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    e.preventDefault();
    const h = a.getAttribute('href'), t = h[0] === '#' && document.getElementById(h.slice(1));
    say(t ? { to: t.getBoundingClientRect().top } : { open: h });
  });
  addEventListener('DOMContentLoaded', () => { new ResizeObserver(size).observe(root); say({ loaded: true }); });
})()`;

export const frameHtml = (html: string, theme: string) =>
  `<!doctype html><html lang="en" data-theme="${theme === 'dark' ? 'dark' : 'light'}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><meta name="viewport" content="width=device-width"><style>${BASE}</style><script>${BOOT}</script></head><body>${html}</body></html>`;

/** A frame around the frame: a page can always go to another address, and only the policy of the frame around it can stop that. */
const guard = (page: string) =>
  `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><style>html, body, iframe { display: block; margin: 0; width: 100%; height: 100%; border: 0; overflow: hidden; }</style><iframe title="Page" sandbox="allow-scripts" srcdoc="${page.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"></iframe>`;
const inside = (f: HTMLIFrameElement) => f.contentWindow?.[0];

export type PageHost = {
  /** The text now, and a call for each change. Gives the function that stops it. */
  watch: (run: () => void) => () => void;
  text: () => string;
  open: (href: string) => void;
};

export class BrandPage extends HTMLElement {
  host?: PageHost;
  private frames: HTMLIFrameElement[] = []; // the last one is the newest. An old one stays until the new one is ready
  private ends: (() => void)[] = [];
  private timer?: ReturnType<typeof setTimeout>;

  private get theme() { return (this.closest('[data-theme]') ?? document.documentElement).getAttribute('data-theme') ?? 'light'; }

  connectedCallback() {
    const { host } = this;
    if (!host || this.ends.length) return;
    this.contentEditable = 'false';
    window.addEventListener('message', this.hear);
    const look = new MutationObserver(() => this.frames.forEach(f => inside(f)?.postMessage({ theme: this.theme }, '*')));
    look.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'], subtree: false });
    const stop = host.watch(() => { clearTimeout(this.timer); this.timer = setTimeout(() => this.draw(), 120); });
    this.ends = [stop, () => look.disconnect(), () => window.removeEventListener('message', this.hear), () => clearTimeout(this.timer)];
    this.draw();
  }

  disconnectedCallback() {
    this.ends.splice(0).forEach(end => end());
    this.frames.splice(0).forEach(f => f.remove());
  }

  private draw() {
    const html = this.host?.text() ?? '', f = document.createElement('iframe');
    this.toggleAttribute('titled', /<h1[\s>]/i.test(html));
    f.title = 'Page';
    f.sandbox.add('allow-scripts');
    f.srcdoc = guard(frameHtml(html, this.theme));
    f.className = 'wait';
    // Only the newest two: the one that people see, and the one that comes
    if (this.frames.length > 1) this.frames.pop()?.remove();
    this.frames.push(f);
    this.append(f);
  }

  private ask(href: string) {
    this.querySelector('form')?.remove();
    let to: URL;
    if (href.startsWith('page:')) return this.host?.open(href);
    try { to = new URL(href); } catch { return; }
    if (to.protocol !== 'https:' && to.protocol !== 'http:') return;
    const bar = document.createElement('form'), text = document.createElement('span'), yes = document.createElement('button'), no = document.createElement('button');
    text.append('Open the website ', Object.assign(document.createElement('b'), { textContent: to.host }), '? ', Object.assign(document.createElement('small'), { textContent: to.href.length > 90 ? to.href.slice(0, 90) + '…' : to.href }));
    yes.textContent = 'Open';
    // Not ready at once, and without the focus: a page must not catch a key or a click that the person made for something else
    yes.disabled = true;
    setTimeout(() => { yes.disabled = false; }, 700);
    Object.assign(no, { textContent: 'Stay here', type: 'button', onclick: () => bar.remove() });
    bar.onsubmit = e => { e.preventDefault(); if (yes.disabled || !e.isTrusted) return; bar.remove(); this.host?.open(to.href); };
    bar.append(text, yes, no);
    this.prepend(bar);
    no.focus();
  }

  private readonly hear = (e: MessageEvent) => {
    const f = this.frames.find(x => inside(x) === e.source), m = e.data?.brandPage;
    if (!f || !m) return;
    if (m.loaded) loadFonts().then(list => inside(f)?.postMessage({ theme: this.theme, fonts: list }, '*'), console.error);
    if (typeof m.height === 'number') f.style.height = `${Math.min(Math.max(m.height, 40), 40000)}px`;
    if (m.ready) {
      f.className = '';
      this.frames.splice(0, this.frames.indexOf(f)).forEach(x => x.remove());
    }
    // The scripts of the page can send this too. So: only after a click, only from the page that has the focus, and a website only after a question
    if (typeof m.open === 'string' && document.activeElement === f && navigator.userActivation?.isActive) this.ask(m.open);
    if (typeof m.to === 'number') {
      const mark = Object.assign(document.createElement('i'), { style: `position:absolute;top:${m.to - 16}px` });
      this.append(mark);
      mark.scrollIntoView({ block: 'start', behavior: 'smooth' });
      setTimeout(() => mark.remove(), 1000);
    }
  };
}
