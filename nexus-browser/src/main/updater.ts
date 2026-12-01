// Sistema de actualizaciones (electron-updater sobre GitHub Releases).
import { app } from 'electron';
import { broadcast } from './registry';

type Status = { state: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error' | 'unsupported'; version?: string; progress?: number; message?: string };

let status: Status = { state: 'idle' };
let updater: typeof import('electron-updater').autoUpdater | null = null;

function set(s: Status) {
  status = s;
  broadcast('updates:status', status);
}

export function initUpdater() {
  if (!app.isPackaged) {
    status = { state: 'unsupported', message: 'Las actualizaciones automáticas solo funcionan en compilaciones empaquetadas.' };
    return;
  }
  // AppImage, NSIS y DMG admiten actualización; deb/rpm se actualizan con el gestor del sistema.
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    updater = (require('electron-updater') as typeof import('electron-updater')).autoUpdater;
  } catch (e) {
    status = { state: 'unsupported', message: String(e) };
    return;
  }
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = true;
  updater.on('checking-for-update', () => set({ state: 'checking' }));
  updater.on('update-available', (i) => set({ state: 'available', version: i.version }));
  updater.on('update-not-available', () => set({ state: 'not-available', version: app.getVersion() }));
  updater.on('download-progress', (p) => set({ state: 'downloading', progress: Math.round(p.percent) }));
  updater.on('update-downloaded', (i) => set({ state: 'downloaded', version: i.version }));
  updater.on('error', (e) => {
    if (/No published versions/i.test(e.message)) set({ state: 'not-available', version: app.getVersion(), message: 'Aún no hay versiones publicadas' });
    else set({ state: 'error', message: e.message });
  });
  updater.logger = null;
  setTimeout(() => void updater?.checkForUpdates().catch(() => undefined), 15000);
}

export function updaterStatus() {
  return { ...status, current: app.getVersion() };
}

export async function updaterAction(action: 'check' | 'download' | 'install') {
  if (!updater) return updaterStatus();
  if (action === 'check') await updater.checkForUpdates().catch((e) => set({ state: 'error', message: String(e) }));
  if (action === 'download') await updater.downloadUpdate().catch((e) => set({ state: 'error', message: String(e) }));
  if (action === 'install') updater.quitAndInstall();
  return updaterStatus();
}
