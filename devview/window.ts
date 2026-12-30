// The window "Developer view" of the Mac app. Its page is a file of the app, never a page of the board:
// what people write on the board cannot reach a terminal. The terminals stay on this Mac, no server is in between.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { app, BrowserWindow, ipcMain } from 'electron';

import { resourcesPath } from '../../shared/utils';
import { desk } from './desk.ts';
import { rexIsHere } from './rex.ts';

export { rexIsHere };
const page = join(resourcesPath, 'dev-view/index.html'), address = pathToFileURL(page).href;
let win: BrowserWindow | undefined;

export async function openDevView() {
  if (!rexIsHere()) return;
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); return; }
  const w = (win = new BrowserWindow({
    width: 1560, height: 960, minWidth: 560, minHeight: 360, title: 'Developer view', backgroundColor: '#111113', titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 15 },
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, preload: join(resourcesPath, 'dev-view/preload.js') },
  }));
  const d = desk(join(app.getPath('userData'), 'dev-view.json'), (what, ...a) => { if (!w.isDestroyed()) w.webContents.send(`dev-view:${what}`, ...a); });
  ipcMain.handle('dev-view', (e, name, ...a) => {
    if (e.sender !== w.webContents || e.senderFrame !== w.webContents.mainFrame || e.senderFrame.url !== address) throw new Error('Not permitted');
    return d.call(name, ...a);
  });
  w.on('closed', () => { ipcMain.removeHandler('dev-view'); win = undefined; d.stop().catch(() => {}); });
  await w.loadFile(page);
}
