// "Home" at the top of the sidebar: the page with this title. Brotion opens it first.
import { MenuItem, MenuLinkItem } from '@affine/core/modules/app-sidebar/views';
import { DesktopApiService } from '@affine/core/modules/desktop-api';
import { DocsService } from '@affine/core/modules/doc';
import { WorkbenchService } from '@affine/core/modules/workbench';
import { CodeBlockIcon, HomeIcon } from '@blocksuite/icons/rc';
import { LiveData, useLiveData, useService, useServiceOptional } from '@toeverything/infra';
import { combineLatest, map } from 'rxjs';
import { useEffect, useMemo, useRef, useState } from 'react';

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
