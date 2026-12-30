// The only door between the page of the developer view and the app. window.ts checks each call again.
import { contextBridge, ipcRenderer } from 'electron';
const call = (name: string) => (...a: unknown[]) => ipcRenderer.invoke('dev-view', name, ...a);
contextBridge.exposeInMainWorld('rex', {
  ...Object.fromEntries(['list', 'layout', 'keep', 'open', 'close', 'screen', 'write', 'fit', 'release', 'create'].map(n => [n, call(n)])),
  on: (what: string, run: (...a: unknown[]) => void) => { if (['list', 'gone', 'size', 'data', 'closed'].includes(what)) ipcRenderer.on(`dev-view:${what}`, (_, ...a) => run(...a)); },
});
