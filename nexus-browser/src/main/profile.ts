// Contexto de perfil: sesión de Chromium aislada + almacenamiento + políticas de privacidad.
import { app, net, session as electronSession, type Session, type WebContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { ProfileStore } from './db';
import { contentBlocker, registrableDomain } from './adblock';
import { DownloadManager } from './downloads';
import { broadcast, findTabByWebContents, findTabByWebContentsId, registry, windowsOf } from './registry';
import type { CertificateDetails, NetworkEntry, Profile, Settings } from '../shared/types';
import { AUTO_GRANTED_PERMISSIONS } from '../shared/security';
import { applyGlobalDns } from './dns';

export const CHROME_UA = `Mozilla/5.0 (${process.platform === 'win32' ? 'Windows NT 10.0; Win64; x64' : process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7' : 'X11; Linux x86_64'}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome.split('.')[0]}.0.0.0 Safari/537.36`;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.map': 'application/json', '.webp': 'image/webp',
};

export const INTERNAL_PAGES = ['chrome', 'newtab', 'settings', 'history', 'bookmarks', 'downloads', 'control', 'research', 'notes', 'passwords', 'blocked', 'about', 'extensions', 'automations'];

function rendererDir() {
  return path.join(app.getAppPath(), 'dist', 'renderer');
}

/** Manejador del esquema nexus:// que sirve la interfaz compilada con protección contra path traversal. */
async function serveInternal(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (!INTERNAL_PAGES.includes(url.hostname)) return new Response('Página interna desconocida', { status: 404 });
  const root = rendererDir();
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '' || !path.extname(rel)) rel = '/index.html';
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root + path.sep)) return new Response('Prohibido', { status: 403 });
  if (!fs.existsSync(file)) return new Response('No encontrado', { status: 404 });
  const res = await net.fetch(pathToFileURL(file).toString());
  const headers = new Headers({ 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
  if (file.endsWith('.html')) {
    headers.set('Content-Security-Policy', [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "img-src 'self' data: blob: https: http:",
      "connect-src 'self'",
      "frame-src 'self' blob: data:",
      "media-src 'self' blob: data:",
      "object-src 'none'",
      "base-uri 'none'",
    ].join('; '));
  }
  return new Response(res.body, { status: 200, headers });
}

const NETWORK_LIMIT = 1500;

export class ProfileContext {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly isPrivate: boolean;
  readonly partition: string;
  readonly session: Session;
  readonly store: ProfileStore;
  readonly downloads: DownloadManager;
  /** Registro de red por webContents. */
  readonly network = new Map<number, NetworkEntry[]>();
  private pending = new Map<number, NetworkEntry>();
  readonly preserveLog = new Set<number>();
  readonly blockedByWc = new Map<number, number>();
  private blockedFlush = new Map<string, number>();
  blockedTotalSession = 0;
  readonly certs = new Map<string, CertificateDetails>();
  readonly certExceptions = new Set<string>();
  readonly httpExceptions = new Set<string>();
  readonly upgraded = new Map<string, string>();
  readonly maliciousBypass = new Set<string>();
  readonly pendingPermissions = new Map<string, { resolve: (ok: boolean) => void; origin: string; permission: string; remember: boolean }>();
  private flushTimer: NodeJS.Timeout;
  private savedCredentialPrompt = new Map<string, { origin: string; username: string; password: string }>();

  constructor(profile: Profile, opts: { isPrivate?: boolean; baseStore?: ProfileStore } = {}) {
    this.id = profile.id;
    this.name = profile.name;
    this.color = profile.color;
    this.isPrivate = Boolean(opts.isPrivate);
    if (this.isPrivate) {
      // Sesión en memoria: nada se escribe en disco y se descarta al cerrar.
      this.partition = `nexus-private-${randomUUID()}`;
      this.store = new ProfileStore(':memory:');
      if (opts.baseStore) this.store.updateSettings(opts.baseStore.getSettings());
    } else {
      this.partition = `persist:profile-${profile.id}`;
      const dir = path.join(app.getPath('userData'), 'profiles', profile.id);
      fs.mkdirSync(dir, { recursive: true });
      this.store = new ProfileStore(path.join(dir, 'nexus.db'));
    }
    this.session = electronSession.fromPartition(this.partition, { cache: !this.isPrivate });
    this.downloads = new DownloadManager(this);
    this.setupSession();
    this.flushTimer = setInterval(() => this.flushBlocked(), 10000);
    if (!this.isPrivate) this.store.pruneHistory(this.settings.historyRetentionDays);
  }

  get settings(): Settings {
    return this.store.getSettings();
  }

  updateSettings(patch: Partial<Settings>): Settings {
    const before = this.settings;
    const after = this.store.updateSettings(patch);
    if (patch.proxyMode !== undefined || patch.proxyRules !== undefined || patch.proxyBypass !== undefined || patch.proxyPacUrl !== undefined) {
      void this.applyProxy();
    }
    if (patch.dohMode !== undefined || patch.dohProvider !== undefined || patch.dohCustomUrl !== undefined) applyGlobalDns(after);
    if (patch.adblock !== undefined || patch.trackerProtection !== undefined || patch.shieldExceptions !== undefined) {
      for (const w of windowsOf(this)) w.sendState();
    }
    void before;
    broadcast('settings:changed', after, this);
    return after;
  }

  // ------------------------------------------------------------------
  private setupSession() {
    const ses = this.session;
    ses.setUserAgent(CHROME_UA);
    ses.protocol.handle('nexus', serveInternal);

    // Captura los detalles del certificado y mantiene la verificación de Chromium (-3).
    ses.setCertificateVerifyProc((req, callback) => {
      const c = req.certificate;
      this.certs.set(req.hostname, {
        subject: c.subjectName,
        issuer: c.issuerName,
        validFrom: c.validStart,
        validTo: c.validExpiry,
        fingerprint: c.fingerprint,
        serialNumber: c.serialNumber,
      });
      callback(-3);
    });

    this.setupPermissions();
    this.setupWebRequest();
    void this.applyProxy();
    this.downloads.attach();
    if (!this.isPrivate) void this.loadExtensions();
    ses.setSpellCheckerLanguages(['es', 'en-US']);
  }

  private setupPermissions() {
    const ses = this.session;
    ses.setPermissionCheckHandler((_wc, permission, requestingOrigin) => {
      if (requestingOrigin.startsWith('nexus://')) return permission === 'clipboard-sanitized-write' || permission === 'clipboard-read';
      if (AUTO_GRANTED_PERMISSIONS.has(permission)) return true;
      const origin = normalizeOrigin(requestingOrigin);
      return this.store.getPermission(origin, permission) === 'allow';
    });
    ses.setPermissionRequestHandler((wc, permission, callback, details) => {
      const requestingUrl = details.requestingUrl || wc.getURL();
      if (requestingUrl.startsWith('nexus://')) return callback(permission === 'clipboard-sanitized-write' || permission === 'clipboard-read');
      if (AUTO_GRANTED_PERMISSIONS.has(permission)) return callback(true);
      const origin = normalizeOrigin(requestingUrl);
      // Divide 'media' en cámara/micrófono para que el usuario vea qué se pide.
      let perm: string = permission;
      if (permission === 'media') {
        const types = (details as { mediaTypes?: string[] }).mediaTypes ?? [];
        perm = types.includes('video') && types.includes('audio') ? 'media' : types.includes('video') ? 'camera' : types.includes('audio') ? 'microphone' : 'media';
      }
      const stored = this.store.getPermission(origin, perm);
      if (stored) return callback(stored === 'allow');
      const found = findTabByWebContents(wc);
      if (!found) return callback(false);
      const id = randomUUID();
      const timeout = setTimeout(() => {
        if (this.pendingPermissions.has(id)) {
          this.pendingPermissions.delete(id);
          callback(false);
          found.win.sendUi('permission:dismiss', id);
        }
      }, 120000);
      this.pendingPermissions.set(id, {
        origin,
        permission: perm,
        remember: true,
        resolve: (ok) => {
          clearTimeout(timeout);
          callback(ok);
        },
      });
      found.win.sendUi('permission:request', { id, tabId: found.tab.id, origin, permission: perm });
    });
  }

  respondPermission(id: string, allow: boolean, remember: boolean) {
    const p = this.pendingPermissions.get(id);
    if (!p) return;
    this.pendingPermissions.delete(id);
    if (remember && !this.isPrivate) this.store.setPermission(p.origin, p.permission, allow ? 'allow' : 'deny');
    p.resolve(allow);
  }

  private setupWebRequest() {
    const wr = this.session.webRequest;
    const filter = { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] };

    wr.onBeforeRequest(filter, (details, callback) => {
      const s = this.settings;
      const isMain = details.resourceType === 'mainFrame';
      let url: URL;
      try {
        url = new URL(details.url);
      } catch {
        return callback({});
      }
      const wcId = details.webContentsId;
      const found = findTabByWebContentsId(wcId);
      // Página principal del tab (para decidir primera/tercera parte y excepciones).
      const topUrl = isMain ? details.url : found?.tab.wc?.getURL() || details.referrer || '';
      let topHost = '';
      try {
        topHost = new URL(topUrl).hostname;
      } catch {
        /* noop */
      }

      if (isMain) {
        // Protección contra sitios maliciosos
        if (s.maliciousSiteProtection && contentBlocker.isMalicious(url.hostname) && !this.maliciousBypass.has(url.hostname)) {
          return callback({ redirectURL: `nexus://blocked/?reason=malicious&url=${encodeURIComponent(details.url)}` });
        }
        // Actualización a HTTPS (excepto hosts locales y excepciones del usuario)
        if (s.httpsUpgrade && url.protocol === 'http:' && !isLocalHost(url.hostname) && !this.httpExceptions.has(url.hostname)) {
          const https = `https://${details.url.slice('http://'.length)}`;
          this.upgraded.set(https, details.url);
          return callback({ redirectURL: https });
        }
      }

      this.startEntry(details);

      if (!isMain && (s.adblock || s.trackerProtection) && !s.shieldExceptions.includes(topHost)) {
        const firstParty = topHost && registrableDomain(topHost) === registrableDomain(url.hostname);
        if (!firstParty) {
          const res = contentBlocker.match(details.url, topUrl, details.resourceType, { ads: s.adblock, trackers: s.trackerProtection });
          if (res.blocked) {
            this.markBlocked(details.id, wcId, url.hostname);
            return callback({ cancel: true });
          }
        }
      }
      callback({});
    });

    wr.onBeforeSendHeaders(filter, (details, callback) => {
      const s = this.settings;
      const headers = { ...details.requestHeaders };
      if (s.sendDoNotTrack) headers['DNT'] = '1';
      if (s.sendGPC) headers['Sec-GPC'] = '1';
      if (s.blockThirdPartyCookies && headers['Cookie'] && this.isThirdParty(details)) delete headers['Cookie'];
      const e = this.pending.get(details.id);
      if (e) e.requestHeaders = headers;
      callback({ requestHeaders: headers });
    });

    wr.onHeadersReceived(filter, (details, callback) => {
      const s = this.settings;
      const e = this.pending.get(details.id);
      const rh = details.responseHeaders ?? {};
      if (e) {
        e.status = details.statusCode;
        e.statusText = details.statusLine.replace(/^HTTP\/[\d.]+\s+\d+\s*/, '');
        e.protocol = /^(HTTP\/[\d.]+)/.exec(details.statusLine)?.[1] ?? '';
        e.responseHeaders = flattenHeaders(rh);
        e.mimeType = (e.responseHeaders['content-type'] ?? e.responseHeaders['Content-Type'] ?? '').split(';')[0];
      }
      if (s.blockThirdPartyCookies && this.isThirdParty(details)) {
        const filtered: Record<string, string[]> = {};
        let changed = false;
        for (const [k, v] of Object.entries(rh)) {
          if (k.toLowerCase() === 'set-cookie') changed = true;
          else filtered[k] = v;
        }
        if (changed) return callback({ responseHeaders: filtered });
      }
      callback({});
    });

    wr.onCompleted(filter, (details) => {
      const e = this.pending.get(details.id);
      if (!e) return;
      this.pending.delete(details.id);
      e.duration = Date.now() - e.startedAt;
      e.fromCache = details.fromCache;
      e.status = details.statusCode;
      const len = Number(e.responseHeaders['content-length'] ?? e.responseHeaders['Content-Length'] ?? -1);
      if (len >= 0) e.encodedSize = len;
      this.pushEntry(e);
    });

    wr.onErrorOccurred(filter, (details) => {
      const e = this.pending.get(details.id);
      if (!e) return;
      this.pending.delete(details.id);
      e.duration = Date.now() - e.startedAt;
      e.error = details.error;
      this.pushEntry(e);
    });
  }

  private isThirdParty(details: { url: string; webContentsId?: number; resourceType: string; referrer?: string }): boolean {
    if (details.resourceType === 'mainFrame') return false;
    const found = findTabByWebContentsId(details.webContentsId);
    const top = found?.tab.wc?.getURL() || details.referrer || '';
    try {
      const a = registrableDomain(new URL(details.url).hostname);
      const b = registrableDomain(new URL(top).hostname);
      return Boolean(a && b && a !== b);
    } catch {
      return false;
    }
  }

  private startEntry(details: Electron.OnBeforeRequestListenerDetails) {
    if (details.webContentsId === undefined) return;
    if (details.resourceType === 'mainFrame' && !this.preserveLog.has(details.webContentsId)) {
      this.network.set(details.webContentsId, []);
      this.blockedByWc.set(details.webContentsId, 0);
    }
    let postData: string | undefined;
    const up = details.uploadData?.[0];
    if (up?.bytes) postData = Buffer.from(up.bytes).toString('utf8').slice(0, 20000);
    this.pending.set(details.id, {
      id: String(details.id),
      tabId: details.webContentsId,
      url: details.url,
      method: details.method,
      type: details.resourceType,
      status: 0,
      statusText: '',
      mimeType: '',
      remoteIp: '',
      protocol: '',
      fromCache: false,
      startedAt: Date.now(),
      duration: 0,
      encodedSize: -1,
      requestHeaders: {},
      responseHeaders: {},
      timing: null,
      postData,
    });
  }

  private pushEntry(e: NetworkEntry) {
    const list = this.network.get(e.tabId) ?? [];
    list.push(e);
    if (list.length > NETWORK_LIMIT) list.splice(0, list.length - NETWORK_LIMIT);
    this.network.set(e.tabId, list);
  }

  private markBlocked(requestId: number, wcId: number | undefined, host: string) {
    const e = this.pending.get(requestId);
    if (e) {
      this.pending.delete(requestId);
      e.blocked = true;
      e.error = 'net::ERR_BLOCKED_BY_CLIENT';
      this.pushEntry(e);
    }
    this.blockedTotalSession++;
    if (wcId !== undefined) {
      this.blockedByWc.set(wcId, (this.blockedByWc.get(wcId) ?? 0) + 1);
      const found = findTabByWebContentsId(wcId);
      found?.win.scheduleState();
    }
    const domain = registrableDomain(host);
    this.blockedFlush.set(domain, (this.blockedFlush.get(domain) ?? 0) + 1);
  }

  private flushBlocked() {
    if (!this.blockedFlush.size) return;
    if (!this.isPrivate) this.store.recordBlocked(this.blockedFlush);
    this.blockedFlush = new Map();
  }

  async applyProxy() {
    const s = this.settings;
    try {
      if (s.proxyMode === 'direct') await this.session.setProxy({ mode: 'direct' });
      else if (s.proxyMode === 'fixed' && s.proxyRules.trim()) await this.session.setProxy({ mode: 'fixed_servers', proxyRules: s.proxyRules.trim(), proxyBypassRules: s.proxyBypass });
      else if (s.proxyMode === 'pac' && s.proxyPacUrl.trim()) await this.session.setProxy({ mode: 'pac_script', pacScript: s.proxyPacUrl.trim() });
      else await this.session.setProxy({ mode: 'system' });
      await this.session.closeAllConnections();
    } catch (e) {
      console.error('[proxy]', e);
    }
  }

  // ---------- Extensiones ----------
  async loadExtensions() {
    for (const e of this.store.listExtensionPaths()) {
      if (!e.enabled) continue;
      try {
        await this.session.extensions.loadExtension(e.path, { allowFileAccess: false });
      } catch (err) {
        console.warn('[extensions] no se pudo cargar', e.path, (err as Error).message);
      }
    }
  }

  // ---------- Credenciales (formularios detectados por el preload web) ----------
  offerCredentialSave(wc: WebContents, origin: string, username: string, password: string) {
    if (this.isPrivate || !password) return;
    const existing = this.store.listCredentials(origin).find((c) => c.username === username);
    const found = findTabByWebContents(wc);
    if (!found) return;
    const id = randomUUID();
    this.savedCredentialPrompt.set(id, { origin, username, password });
    found.win.sendUi('vault:offer', { id, origin, username, update: Boolean(existing) });
    setTimeout(() => this.savedCredentialPrompt.delete(id), 300000);
  }

  takeCredentialOffer(id: string) {
    const v = this.savedCredentialPrompt.get(id);
    this.savedCredentialPrompt.delete(id);
    return v ?? null;
  }

  // ---------- Limpieza ----------
  async clearData(what: { history?: boolean; cookies?: boolean; cache?: boolean; downloads?: boolean; siteData?: boolean; since?: number }) {
    if (what.history) this.store.clearHistory(what.since ?? 0);
    if (what.downloads) this.store.clearDownloads();
    if (what.cache) await this.session.clearCache();
    const storages: string[] = [];
    if (what.cookies) storages.push('cookies');
    if (what.siteData) storages.push('filesystem', 'indexdb', 'localstorage', 'shadercache', 'websql', 'serviceworkers', 'cachestorage');
    if (storages.length) await this.session.clearStorageData({ storages: storages as never });
    if (what.cookies) {
      this.certExceptions.clear();
      this.httpExceptions.clear();
    }
  }

  async dispose() {
    clearInterval(this.flushTimer);
    this.flushBlocked();
    const c = this.settings.clearOnExit;
    if (!this.isPrivate && (c.history || c.cookies || c.cache || c.downloads || c.siteData)) {
      await this.clearData(c).catch(() => undefined);
    }
    if (this.isPrivate) {
      await this.session.clearStorageData().catch(() => undefined);
      await this.session.clearCache().catch(() => undefined);
    }
    this.store.close();
    registry.contexts.delete(this.isPrivate ? this.partition : this.id);
  }
}

export function normalizeOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

export function isLocalHost(host: string): boolean {
  return host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.test') ||
    /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host === '[::1]' || host === '::1';
}

function flattenHeaders(h: Record<string, string[] | string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) out[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v);
  return out;
}
