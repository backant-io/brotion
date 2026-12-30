// "Home" at the top of the sidebar: the page with this title. Brotion opens it first.
import { MenuLinkItem } from '@affine/core/modules/app-sidebar/views';
import { DocsService } from '@affine/core/modules/doc';
import { WorkbenchService } from '@affine/core/modules/workbench';
import { HomeIcon } from '@blocksuite/icons/rc';
import { LiveData, useLiveData, useService } from '@toeverything/infra';
import { combineLatest, map } from 'rxjs';
import { useEffect, useMemo, useRef } from 'react';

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
