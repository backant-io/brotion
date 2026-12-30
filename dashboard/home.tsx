// "Home" at the top of the sidebar: the page with this title. Brotion opens it first.
import { MenuItem, MenuLinkItem } from '@affine/core/modules/app-sidebar/views';
import { DesktopApiService } from '@affine/core/modules/desktop-api';
import { DocsService } from '@affine/core/modules/doc';
import { WorkbenchService } from '@affine/core/modules/workbench';
import { CodeBlockIcon, HomeIcon } from '@blocksuite/icons/rc';
import { LiveData, useLiveData, useService, useServiceOptional } from '@toeverything/infra';
import { combineLatest, map } from 'rxjs';
import { useEffect, useMemo, useRef, useState } from 'react';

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

/**
 * Opens the terminals of this computer (devview). In the Mac app it is a window. In a browser it is a page of the local service,
 * and the link is only in a browser that the service has paired: apps/web/src/index.tsx keeps the mark.
 */
export const DevLink = () => {
  const ui = useServiceOptional(DesktopApiService)?.handler.ui as { hasDevView?: () => Promise<boolean>; openDevView?: () => Promise<void> } | undefined;
  const [here, setHere] = useState(() => BUILD_CONFIG.isWeb && localStorage.getItem('brotion-dev') === '1');
  useEffect(() => { ui?.hasDevView?.().then(setHere, () => {}); }, [ui]);
  const open = () => { if (ui) void ui.openDevView?.(); else window.open('http://brotion.localhost:8791/', 'brotion-dev'); };
  return here ? <MenuItem icon={<CodeBlockIcon />} onClick={open}>Developer view</MenuItem> : null;
};
