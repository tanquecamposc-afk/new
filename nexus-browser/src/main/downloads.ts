// Gestor de descargas: rutas seguras, confirmación de archivos peligrosos, progreso y persistencia.
import { app, shell, type DownloadItem, type WebContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { ProfileContext } from './profile';
import type { DownloadItemInfo } from '../shared/types';
import { assessDownload, sanitizeFilename } from '../shared/security';
import { contentBlocker } from './adblock';
import { broadcast } from './registry';

function uniquePath(dir: string, name: string): string {
  let candidate = path.join(dir, name);
  if (!fs.existsSync(candidate)) return candidate;
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  for (let i = 1; i < 1000; i++) {
    candidate = path.join(dir, `${base} (${i})${ext}`);
    if (!fs.existsSync(candidate)) return candidate;
  }
  return path.join(dir, `${base}-${Date.now()}${ext}`);
}

export class DownloadManager {
  private items = new Map<string, { item: DownloadItem; info: DownloadItemInfo; wc: WebContents | null; quarantine?: { finalDir: string; filename: string; confirmed: boolean; finished: boolean } }>();
  private lastEmit = 0;

  constructor(private ctx: ProfileContext) {}

  /** Carpeta de cuarentena: los archivos peligrosos se descargan aquí hasta que el usuario confirma. */
  private get quarantineDir() {
    return path.join(app.getPath('userData'), 'quarantine', this.ctx.isPrivate ? this.ctx.partition : this.ctx.id);
  }

  attach() {
    // Restos de una sesión anterior sin confirmar: se eliminan.
    fs.rmSync(this.quarantineDir, { recursive: true, force: true });
    this.ctx.session.on('will-download', (_event, item, wc) => this.onWillDownload(item, wc));
  }

  private release(entry: { info: DownloadItemInfo; quarantine?: { finalDir: string; filename: string; confirmed: boolean; finished: boolean } }) {
    const q = entry.quarantine;
    if (!q) return;
    const finalPath = uniquePath(q.finalDir, q.filename);
    try {
      fs.renameSync(entry.info.savePath, finalPath);
    } catch {
      fs.copyFileSync(entry.info.savePath, finalPath);
      fs.rmSync(entry.info.savePath, { force: true });
    }
    entry.info.savePath = finalPath;
    entry.info.filename = path.basename(finalPath);
    entry.info.state = 'completed';
    entry.quarantine = undefined;
  }

  private onWillDownload(item: DownloadItem, wc: WebContents | null) {
    const s = this.ctx.settings;
    const id = randomUUID();
    const url = item.getURL();
    const filename = sanitizeFilename(item.getFilename() || 'descarga');
    const dir = s.downloadDir && fs.existsSync(s.downloadDir) ? s.downloadDir : app.getPath('downloads');
    fs.mkdirSync(dir, { recursive: true });
    const risk = assessDownload(filename, url, item.getMimeType());
    const risky = s.dangerousDownloadWarning && risk.level !== 'safe';
    if (risky) {
      fs.mkdirSync(this.quarantineDir, { recursive: true });
      item.setSavePath(uniquePath(this.quarantineDir, `${filename}.cuarentena`));
    } else if (!s.askWhereToSave) item.setSavePath(uniquePath(dir, filename));
    else item.setSaveDialogOptions({ defaultPath: path.join(dir, filename), title: 'Guardar descarga' });

    let host = '';
    try {
      host = new URL(url).hostname;
    } catch {
      /* blob/data */
    }
    const info: DownloadItemInfo = {
      id, url, filename, savePath: item.getSavePath(), totalBytes: item.getTotalBytes(), receivedBytes: 0,
      state: risky ? 'awaiting-confirmation' : 'progressing', startedAt: Date.now(), danger: risk.reason, mime: item.getMimeType(),
    };
    const entry: { item: DownloadItem; info: DownloadItemInfo; wc: WebContents | null; quarantine?: { finalDir: string; filename: string; confirmed: boolean; finished: boolean } } = { item, info, wc };
    if (risky) entry.quarantine = { finalDir: dir, filename, confirmed: false, finished: false };
    this.items.set(id, entry);

    if (host && s.maliciousSiteProtection && contentBlocker.isMalicious(host)) {
      info.danger = 'Descarga bloqueada: el origen figura en la lista de sitios maliciosos.';
      item.cancel();
      info.state = 'cancelled';
      this.persist(info, true);
      return;
    }

    item.on('updated', (_e, state) => {
      info.receivedBytes = item.getReceivedBytes();
      info.totalBytes = item.getTotalBytes();
      info.savePath = item.getSavePath();
      if (!entry.quarantine || entry.quarantine.confirmed) info.state = state === 'interrupted' ? 'interrupted' : item.isPaused() ? 'paused' : 'progressing';
      this.emit();
    });
    item.once('done', (_e, state) => {
      info.receivedBytes = item.getReceivedBytes();
      info.savePath = item.getSavePath();
      const q = entry.quarantine;
      if (q && state === 'completed') {
        q.finished = true;
        if (q.confirmed) this.release(entry);
        else info.state = 'awaiting-confirmation';
      } else {
        if (q && state !== 'completed') fs.rmSync(info.savePath, { force: true });
        info.filename = path.basename(info.savePath || info.filename);
        info.state = state === 'completed' ? 'completed' : state === 'cancelled' ? 'cancelled' : 'interrupted';
      }
      this.persist(info, true);
    });
    this.persist(info, true);
  }

  private persist(info: DownloadItemInfo, force = false) {
    if (!this.ctx.isPrivate) this.ctx.store.saveDownload(info);
    this.emit(force);
  }

  private emit(force = false) {
    const now = Date.now();
    if (!force && now - this.lastEmit < 250) return;
    this.lastEmit = now;
    broadcast('downloads:update', this.list(), this.ctx);
  }

  list(): DownloadItemInfo[] {
    const live = [...this.items.values()].map((x) => ({ ...x.info }));
    const liveIds = new Set(live.map((l) => l.id));
    const stored = this.ctx.isPrivate ? [] : this.ctx.store.listDownloads().filter((d) => !liveIds.has(d.id));
    return [...live, ...stored]
      .map((d) => (d.state === 'progressing' && !liveIds.has(d.id) ? { ...d, state: 'interrupted' as const } : d))
      .sort((a, b) => b.startedAt - a.startedAt);
  }

  action(id: string, action: 'pause' | 'resume' | 'cancel' | 'open' | 'show' | 'remove' | 'confirm' | 'discard' | 'retry') {
    const live = this.items.get(id);
    const info = live?.info ?? this.list().find((d) => d.id === id);
    if (!info) return false;
    switch (action) {
      case 'pause':
        live?.item.pause();
        if (live) live.info.state = 'paused';
        break;
      case 'resume':
        if (live?.item.canResume()) live.item.resume();
        if (live) live.info.state = 'progressing';
        break;
      case 'confirm':
        if (live?.quarantine) {
          live.quarantine.confirmed = true;
          if (live.quarantine.finished) this.release(live);
          else live.info.state = 'progressing';
        }
        break;
      case 'discard':
      case 'cancel':
        if (live) {
          if (live.item.getState() === 'progressing') live.item.cancel();
          if (live.quarantine) fs.rmSync(live.info.savePath, { force: true });
          live.quarantine = undefined;
          live.info.state = 'cancelled';
        }
        break;
      case 'open':
        if (info.state === 'completed' && fs.existsSync(info.savePath)) void shell.openPath(info.savePath);
        break;
      case 'show':
        if (fs.existsSync(info.savePath)) shell.showItemInFolder(info.savePath);
        break;
      case 'remove':
        if (live && live.info.state !== 'completed' && live.info.state !== 'cancelled') live.item.cancel();
        this.items.delete(id);
        this.ctx.store.deleteDownload(id);
        break;
      case 'retry': {
        const anyWin = live?.wc && !live.wc.isDestroyed() ? live.wc : null;
        if (anyWin) anyWin.downloadURL(info.url);
        else this.ctx.session.downloadURL(info.url);
        break;
      }
    }
    if (live && action !== 'remove') this.persist(live.info, true);
    else this.emit(true);
    return true;
  }

  get activeCount() {
    return [...this.items.values()].filter((x) => x.info.state === 'progressing' || x.info.state === 'paused' || x.info.state === 'awaiting-confirmation').length;
  }
}
