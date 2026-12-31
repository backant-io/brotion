// "Home" at the top of the sidebar: the page with this title. Brotion opens it first.
import { MenuItem, MenuLinkItem } from '@affine/core/modules/app-sidebar/views';
import { DesktopApiService } from '@affine/core/modules/desktop-api';
import { DocsService } from '@affine/core/modules/doc';
import { UrlService } from '@affine/core/modules/url';
import { WorkbenchService } from '@affine/core/modules/workbench';
import { CodeBlockIcon, CubePanelIcon, HomeIcon } from '@blocksuite/icons/rc';
import { LiveData, useLiveData, useService, useServiceOptional } from '@toeverything/infra';
import { combineLatest, map } from 'rxjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { hasTerminals, openTerminals } from './terminals';

export const HomeLink = () => {
  const docs = useService(DocsService), { workbench } = useService(WorkbenchService);
  const home = useLiveData(useMemo(() => LiveData.from(combineLatest([docs.allDocTitle$(), docs.allNonTrashDocIds$()]).pipe(map(([titles, live]) => titles.find(d => d.title === 'Home' && live.includes(d.id))?.id)), undefined), [docs]));
  const path = useLiveData(workbench.location$.selector(l => l.pathname));
  const start = useRef(/\/workspace\/[^/]+(\/all)?\/?$/.test(window.location.pathname)); // the address names no page
  useEffect(() => {
    if (!home || !start.current || path !== '/all') return;
    // Not at once: the parent copies the address of the browser into the workbench after this effect
    const t = setTimeout(() => {
      start.current = false;
      workbench.openDoc(home, { replaceHistory: true });
    });
    return () => clearTimeout(t);
  }, [home, path, workbench]);
  return home ? <MenuLinkItem icon={<HomeIcon />} active={path === `/${home}`} to={`/${home}`}>Home</MenuLinkItem> : null;
};

/** Opens the terminals of the Mac of this person: a window in the Mac app, a view over the board in a browser. Only for an account that has one. */
export const DevLink = () => {
  const ui = useServiceOptional(DesktopApiService)?.handler.ui as { hasDevView?: () => Promise<boolean>; openDevView?: () => Promise<void> } | undefined;
  const [here, setHere] = useState(false);
  useEffect(() => { (ui ? ui.hasDevView?.() : BUILD_CONFIG.isWeb ? hasTerminals() : undefined)?.then(setHere, () => {}); }, [ui]);
  // The phone app opens the view from its icon
  useEffect(() => { if (here && !ui) (window as unknown as { brotionTerminals?: () => void }).brotionTerminals = openTerminals; }, [here, ui]);
  return here ? <MenuItem icon={<CodeBlockIcon />} onClick={() => (ui ? void ui.openDevView?.() : openTerminals())}>Developer view</MenuItem> : null;
};

/** A second page on the same server, with the same sign-in (brand.json, "links"). It opens in the browser. */
export const SideLink = ({ name, to }: { name: string; to: string }) => {
  const urls = useService(UrlService);
  return <MenuItem icon={<CubePanelIcon />} onClick={() => urls.openPopupWindow(to)}>{name}</MenuItem>;
};

/** Mac app: a new version is loaded. Each window asks for it, because the app says it only one time. */
export const UpdateCard = () => {
  const app = useServiceOptional(DesktopApiService)?.handler.updater as { ready?: () => Promise<string | null>; quitAndInstall: () => Promise<void> } | undefined;
  const [version, setVersion] = useState<string | null>(null), [later, setLater] = useState<string>(), [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!app?.ready) return;
    const ask = () => void app.ready!().then(setVersion, () => {});
    ask();
    const t = setInterval(ask, 20_000);
    return () => clearInterval(t);
  }, [app]);
  if (!version || later === version) return null;
  return createPortal(
    <div className="bd brand-update" role="status">
      <p><b>A new Brotion is ready</b><span>Version {version}. The app closes and opens again. It takes some seconds.</span></p>
      <button type="button" className="bd-btn bd-go" disabled={busy} onClick={() => { setBusy(true); app!.quitAndInstall().catch(() => setBusy(false)); }}>{busy ? 'One moment' : 'Update now'}</button>
      <button type="button" className="bd-btn" onClick={() => setLater(version)}>Later</button>
    </div>,
    document.body
  );
};
