// The developer view in the web app: a frame over the board. The server gives it only to an account that has a Mac (devview/line.ts).
// The page in the frame has an origin of its own, so nothing here, and no page of the board, can read or type in it.
const BASE = '/workspace/-dev/';

export const hasTerminals = () => fetch(BASE + 'here').then(r => r.status === 204, () => false);

export function openTerminals() {
  if (document.querySelector('.brand-terminals')) return;
  const box = document.createElement('div'), view = window.visualViewport;
  box.className = 'brand-terminals';
  let frame: HTMLIFrameElement | undefined, timer: ReturnType<typeof setTimeout>, at = '', tries = 0;
  // Always a new frame: a new address in the old one would be a step for the back button
  const load = (query = '') => {
    const f = Object.assign(document.createElement('iframe'), { title: 'Developer view', src: `${BASE}${query}#${at}`, allow: 'clipboard-read; clipboard-write' });
    frame?.remove();
    frame = f;
    box.append(f);
    f.focus();
    clearTimeout(timer);
    timer = setTimeout(load, Math.min(8000 + tries++ * 4000, 30_000));
  };
  // The keyboard of a phone makes the visible part smaller, and a frame does not see that by itself
  const size = () => { if (view) { box.style.height = `${view.height}px`; box.style.top = `${view.offsetTop}px`; box.classList.toggle('keys', view.height < innerHeight - 100); } };
  const hear = (e: MessageEvent) => {
    const m = e.source === frame?.contentWindow ? e.data?.brotionDev : undefined;
    if (!m) return;
    if (m.here) { clearTimeout(timer); tries = 0; }
    if (typeof m.at === 'string') at = encodeURIComponent(m.at);
    if (typeof m.ok === 'string') load(`?ok=${encodeURIComponent(m.ok)}`);
    if (m.again) { clearTimeout(timer); timer = setTimeout(load, Math.min(1200 + tries++ * 1500, 15_000)); }
    if (m.close) history.back();
  };
  // The bar of a phone takes the color of the page
  const color = Object.assign(document.createElement('meta'), { name: 'theme-color', content: '#111113' });
  document.head.prepend(color);
  const end = () => {
    color.remove();
    clearTimeout(timer);
    window.removeEventListener('message', hear);
    window.removeEventListener('popstate', end);
    view?.removeEventListener('resize', size);
    view?.removeEventListener('scroll', size);
    box.remove();
  };
  history.pushState(history.state, '', location.href); // the back button closes the view
  window.addEventListener('popstate', end);
  window.addEventListener('message', hear);
  view?.addEventListener('resize', size);
  view?.addEventListener('scroll', size);
  document.body.append(box);
  size();
  load();
}
