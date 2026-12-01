// API expuesta a la interfaz (y solo a páginas nexus://) mediante contextBridge.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

const EVENTS = new Set([
  'state', 'settings:changed', 'downloads:update', 'bookmarks:changed', 'permission:request', 'permission:dismiss',
  'tab:hoverUrl', 'find:result', 'ui:action', 'ui:tabActivated', 'ui:pageFocused', 'ui:openTech', 'ai:delta', 'ai:prefill',
  'vault:offer', 'terminal:data', 'terminal:exit', 'updates:status',
]);

export function exposeApi() {
  contextBridge.exposeInMainWorld('nexus', {
    invoke: (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
    on: (channel: string, cb: (payload: unknown) => void) => {
      if (!EVENTS.has(channel)) throw new Error(`Evento no permitido: ${channel}`);
      const listener = (_e: IpcRendererEvent, payload: unknown) => cb(payload);
      ipcRenderer.on(channel, listener);
      return () => ipcRenderer.removeListener(channel, listener);
    },
    platform: process.platform,
  });
}
