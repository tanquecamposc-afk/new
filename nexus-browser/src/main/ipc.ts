// Canal IPC entre la interfaz y el proceso principal. Valida que el emisor sea la interfaz de una
// ventana o una página interna nexus:// antes de exponer cualquier capacidad privilegiada.
import { app, dialog, ipcMain, shell, type IpcMainInvokeEvent, type WebContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { findTabByWebContents, findWindowByUi, registry, windowsOf } from './registry';
import type { BrowserWindowController, Tab } from './window';
import type { ProfileContext } from './profile';
import { NEWTAB_URL } from './window';
import { createProfile, deleteProfile, listProfiles, openPrivateWindow, openWindow, renameProfile } from './main-actions';
import { allEngines, getEngine, parseSuggestions, validateCustomEngine } from '../shared/search';
import { resolveInput, hostnameOf } from '../shared/url';
import type { Settings, Suggestion, ThemeDefinition } from '../shared/types';
import { contentBlocker } from './adblock';
import { dnsLookup, dnsStatus } from './dns';
import { killTabProcess, persistGpuFlag, processMetrics, suspendIdleTabs } from './performance';
import * as vault from './vault';
import { chat, buildTaskPrompt, isExternalProvider, listOllamaModels, providerLabel, systemPrompt, type AITask } from './ai';
import { extractTab } from './pagetext';
import { readUrl, researchSources, runResearch } from './research';
import * as tech from './tech';
import { killTerminal, startTerminal, terminalInput } from './terminal';
import { updaterAction, updaterStatus } from './updater';
import { buildHar } from '../shared/har';
import { exportNetscape, parseNetscape, type ImportedNode } from '../shared/bookmarks-io';
import { runAutomation, validateSteps } from './automation';
import { AI_MODELS, BUILTIN_THEMES } from '../shared/defaults';

interface Caller {
  win: BrowserWindowController;
  ctx: ProfileContext;
  sender: WebContents;
  isUi: boolean;
  callerTab: Tab | null;
}

function caller(e: IpcMainInvokeEvent | Electron.IpcMainEvent): Caller {
  const sender = e.sender;
  const ui = findWindowByUi(sender);
  const frameUrl = e.senderFrame?.url ?? '';
  if (ui) {
    if (!frameUrl.startsWith('nexus://chrome/')) throw new Error('Origen no autorizado');
    return { win: ui, ctx: ui.ctx, sender, isUi: true, callerTab: null };
  }
  const found = findTabByWebContents(sender);
  if (found && frameUrl.startsWith('nexus://') && e.senderFrame === sender.mainFrame) {
    return { win: found.win, ctx: found.win.ctx, sender, isUi: false, callerTab: found.tab };
  }
  throw new Error('Origen no autorizado');
}

function handle(channel: string, fn: (c: Caller, ...args: any[]) => unknown) {
  ipcMain.handle(channel, async (e, ...args) => {
    const c = caller(e);
    return fn(c, ...args);
  });
}

function tabOf(c: Caller, id?: number | null): Tab {
  const t = (id !== undefined && id !== null ? c.win.getTab(id) : null) ?? c.callerTab ?? c.win.activeTab;
  if (!t) throw new Error('Pestaña no encontrada');
  return t;
}

/** Busca una pestaña por id en cualquier ventana del mismo perfil. */
function anyTab(c: Caller, id: number): Tab | null {
  for (const w of windowsOf(c.ctx)) {
    const t = w.getTab(id);
    if (t) return t;
  }
  return null;
}

const aiAborts = new Map<string, AbortController>();
const sessionConsent = new Set<string>();

export function registerIpc() {
  // ---------- Estado y diseño ----------
  handle('state:get', (c) => c.win.state());
  handle('layout:set', (c, content, devtools, devtoolsTabId) => c.win.setLayoutBounds(content, devtools ?? null, devtoolsTabId ?? null));
  handle('ui:overlay', (c, on: boolean) => c.win.setOverlay(Boolean(on)));
  handle('app:info', () => ({
    version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node,
    v8: process.versions.v8, platform: process.platform, arch: process.arch, userData: app.getPath('userData'), packaged: app.isPackaged,
  }));

  // ---------- Pestañas ----------
  handle('tab:new', (c, url?: string, opts?: { active?: boolean; groupId?: string }) => {
    const target = url ? resolveTarget(c, url) : NEWTAB_URL;
    return c.win.createTab(target ?? NEWTAB_URL, { active: opts?.active, groupId: opts?.groupId, openerId: c.callerTab?.id }).id;
  });
  handle('tab:close', (c, id: number) => c.win.closeTab(id));
  handle('tab:closeOthers', (c, id: number) => {
    for (const t of [...c.win.tabs]) if (t.id !== id && !t.pinned) c.win.closeTab(t.id);
  });
  handle('tab:activate', (c, id: number) => c.win.activate(id));
  handle('tab:navigate', (c, id: number | null, input: string) => {
    const tab = tabOf(c, id);
    const url = resolveTarget(c, input);
    if (!url) return { ok: false, error: 'Por seguridad no se pueden ejecutar URLs javascript: o data: desde la barra de direcciones.' };
    tab.load(url);
    tab.wc?.focus();
    return { ok: true, url };
  });
  handle('tab:back', (c, id) => {
    const wc = tabOf(c, id).wc;
    if (wc?.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  });
  handle('tab:forward', (c, id) => {
    const wc = tabOf(c, id).wc;
    if (wc?.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  });
  handle('tab:reload', (c, id, hard?: boolean) => {
    const tab = tabOf(c, id);
    if (tab.suspended) return tab.owner.activate(tab.id);
    if (tab.error || tab.crashed) {
      tab.error = null;
      tab.crashed = false;
      c.win.layout();
      void tab.wc?.loadURL(tab.url).catch(() => undefined);
      return;
    }
    if (hard) tab.wc?.reloadIgnoringCache();
    else tab.wc?.reload();
  });
  handle('tab:stop', (c, id) => tabOf(c, id).wc?.stop());
  handle('tab:move', (c, id: number, index: number) => c.win.moveTab(id, index));
  handle('tab:pin', (c, id: number, pinned: boolean) => c.win.setPinned(id, pinned));
  handle('tab:mute', (c, id: number, muted: boolean) => c.win.setMuted(id, muted));
  handle('tab:duplicate', (c, id: number) => c.win.duplicateTab(id));
  handle('tab:suspend', (c, id: number) => anyTab(c, id)?.suspend() ?? false);
  handle('tab:zoom', (c, id: number | null, dir: -1 | 0 | 1) => c.win.zoom(tabOf(c, id), dir));
  handle('tab:find', (c, id: number | null, text: string, opts?: { forward?: boolean; findNext?: boolean; matchCase?: boolean }) => {
    const wc = tabOf(c, id).wc;
    if (!wc || !text) return null;
    return wc.findInPage(text, { forward: opts?.forward ?? true, findNext: opts?.findNext ?? false, matchCase: opts?.matchCase ?? false });
  });
  handle('tab:stopFind', (c, id: number | null) => tabOf(c, id).wc?.stopFindInPage('clearSelection'));
  handle('tab:reopenClosed', (c) => c.win.reopenClosedTab());
  handle('tab:action', (c, action: string) => c.win.runAction(action));
  handle('tab:translate', (c, id: number | null) => c.win.translatePage(tabOf(c, id)));
  handle('tab:savePage', (c, id: number | null) => c.win.savePage(tabOf(c, id)));
  handle('tab:toNewWindow', (c, id: number) => {
    const tab = c.win.getTab(id);
    if (!tab) return;
    const url = tab.wc?.getURL() || tab.url;
    c.win.closeTab(id);
    if (c.ctx.isPrivate) openPrivateWindow(c.ctx, url);
    else openWindow(c.ctx.id, { url, restore: false });
  });
  handle('tab:certProceed', (c, id: number) => {
    const tab = tabOf(c, id);
    const host = new URL(tab.error?.url ?? tab.url).host;
    const cert = c.ctx.certs.get(new URL(tab.error?.url ?? tab.url).hostname);
    if (!cert?.fingerprint) return false;
    c.ctx.certExceptions.add(`${host}|${cert.fingerprint}`);
    const url = tab.error?.url ?? tab.url;
    tab.error = null;
    c.win.layout();
    tab.load(url);
    return true;
  });
  handle('tab:httpProceed', (c, id: number) => {
    const tab = tabOf(c, id);
    const url = tab.error?.url ?? tab.url;
    const httpUrl = url.replace(/^https:/, 'http:');
    c.ctx.httpExceptions.add(hostnameOf(httpUrl));
    tab.error = null;
    c.win.layout();
    tab.load(httpUrl);
  });
  handle('tab:maliciousProceed', (c, url: string) => {
    if (!/^https?:\/\//.test(url)) return;
    const r = dialog.showMessageBoxSync(c.win.win, {
      type: 'warning', buttons: ['Continuar igualmente', 'Cancelar'], defaultId: 1, cancelId: 1,
      message: 'Este sitio figura en una lista de sitios maliciosos.', detail: 'Puede intentar robar datos o instalar software dañino. Continúa solo si sabes lo que haces.',
    });
    if (r !== 0) return;
    c.ctx.maliciousBypass.add(hostnameOf(url));
    (c.callerTab ?? tabOf(c)).load(url);
  });
  handle('tab:toggleShield', (c, id: number | null) => {
    const tab = tabOf(c, id);
    const host = hostnameOf(tab.url);
    if (!host) return false;
    const list = c.ctx.settings.shieldExceptions;
    const enabled = list.includes(host);
    c.ctx.updateSettings({ shieldExceptions: enabled ? list.filter((h) => h !== host) : [...list, host] });
    tab.wc?.reload();
    return enabled;
  });
  handle('tab:list', (c) => windowsOf(c.ctx).flatMap((w) => w.tabs.map((t) => ({ ...t.info(), windowId: w.win.id }))));

  // ---------- Grupos y pantalla dividida ----------
  handle('group:create', (c, tabIds: number[], name?: string, color?: string) => c.win.createGroup(tabIds, name, color));
  handle('group:update', (c, id: string, patch) => c.win.updateGroup(id, patch));
  handle('group:setTab', (c, tabId: number, groupId: string | null) => c.win.setTabGroup(tabId, groupId));
  handle('group:ungroup', (c, id: string) => c.win.ungroup(id));
  handle('group:close', (c, id: string) => c.win.closeGroup(id));
  handle('split:set', (c, enabled: boolean, rightId?: number) => c.win.setSplit(enabled, rightId));
  handle('split:ratio', (c, ratio: number) => c.win.setSplitRatio(Number(ratio)));

  // ---------- Ventanas ----------
  handle('window:minimize', (c) => c.win.win.minimize());
  handle('window:maximize', (c) => (c.win.win.isMaximized() ? c.win.win.unmaximize() : c.win.win.maximize()));
  handle('window:close', (c) => c.win.win.close());
  handle('window:fullscreen', (c) => c.win.toggleFullscreen());
  handle('window:new', (c, profileId?: string) => void openWindow(profileId ?? (c.ctx.isPrivate ? null : c.ctx.id), { restore: false }));
  handle('window:private', (c) => void openPrivateWindow(c.ctx));
  handle('internal:open', (c, page: string, query?: string) => c.win.openInternal(page, query ?? ''));

  // ---------- Ajustes ----------
  handle('settings:get', (c) => c.ctx.settings);
  handle('settings:set', (c, patch: Partial<Settings>) => {
    if (patch.customEngines) {
      for (const e of patch.customEngines) {
        const err = validateCustomEngine(e);
        if (err) throw new Error(`${e.name || 'Motor'}: ${err}`);
      }
    }
    if (patch.hardwareAcceleration !== undefined) persistGpuFlag(patch.hardwareAcceleration);
    return c.ctx.updateSettings(patch);
  });
  handle('settings:reset', (c) => {
    const s = c.ctx.store.resetSettings();
    c.ctx.updateSettings({});
    return s;
  });
  handle('engines:list', (c) => allEngines(c.ctx.settings));
  handle('theme:import', async (c, source: 'file' | 'url', url?: string) => {
    let text = '';
    if (source === 'file') {
      const r = await dialog.showOpenDialog(c.win.win, { filters: [{ name: 'Tema NEXUS', extensions: ['json'] }], properties: ['openFile'] });
      if (r.canceled || !r.filePaths[0]) return null;
      text = fs.readFileSync(r.filePaths[0], 'utf8');
    } else {
      if (!url || !/^https:\/\//.test(url)) throw new Error('La URL del tema debe ser https://');
      const res = await c.ctx.session.fetch(url, { signal: AbortSignal.timeout(10000) });
      text = (await res.text()).slice(0, 200000);
    }
    const theme = validateTheme(JSON.parse(text));
    const list = c.ctx.settings.customThemes.filter((t) => t.id !== theme.id);
    c.ctx.updateSettings({ customThemes: [...list, theme], themeId: theme.id, themeMode: theme.mode });
    return theme;
  });
  handle('theme:export', async (c, id: string) => {
    const theme = [...BUILTIN_THEMES, ...c.ctx.settings.customThemes].find((t) => t.id === id);
    if (!theme) return false;
    const r = await dialog.showSaveDialog(c.win.win, { defaultPath: `${theme.id}.nexus-theme.json` });
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, JSON.stringify(theme, null, 2));
    return true;
  });
  handle('dialog:pickImage', async (c) => {
    const r = await dialog.showOpenDialog(c.win.win, { filters: [{ name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const buf = fs.readFileSync(r.filePaths[0]);
    if (buf.length > 6 * 1024 * 1024) throw new Error('La imagen supera 6 MB');
    const ext = path.extname(r.filePaths[0]).slice(1).replace('jpg', 'jpeg');
    return `data:image/${ext};base64,${buf.toString('base64')}`;
  });
  handle('dialog:pickFolder', async (c) => {
    const r = await dialog.showOpenDialog(c.win.win, { properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });

  // ---------- Autocompletado ----------
  handle('suggest', async (c, query: string) => suggest(c, String(query ?? '')));

  // ---------- Historial ----------
  handle('history:search', (c, q: string, limit = 100, offset = 0) => c.ctx.store.searchHistory(String(q ?? ''), Math.min(500, limit), offset));
  handle('history:delete', (c, ids: number[]) => c.ctx.store.deleteHistory(ids));
  handle('history:clear', (c, since = 0) => c.ctx.store.clearHistory(since));
  handle('history:stats', (c) => c.ctx.store.browsingStats());
  handle('history:topSites', (c, n = 8) => c.ctx.store.topSites(n));

  // ---------- Marcadores ----------
  handle('bookmarks:list', (c) => c.ctx.store.listBookmarks());
  handle('bookmarks:add', (c, b) => {
    const bm = c.ctx.store.addBookmark(b);
    notifyBookmarks(c);
    return bm;
  });
  handle('bookmarks:update', (c, id: number, patch) => {
    c.ctx.store.updateBookmark(id, patch);
    notifyBookmarks(c);
  });
  handle('bookmarks:delete', (c, id: number) => {
    c.ctx.store.deleteBookmark(id);
    notifyBookmarks(c);
  });
  handle('bookmarks:find', (c, url: string) => c.ctx.store.findBookmarkByUrl(url));
  handle('bookmarks:export', async (c) => {
    const r = await dialog.showSaveDialog(c.win.win, { defaultPath: 'marcadores-nexus.html', filters: [{ name: 'HTML', extensions: ['html'] }] });
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, exportNetscape(c.ctx.store.listBookmarks()));
    return true;
  });
  handle('bookmarks:import', async (c) => {
    const r = await dialog.showOpenDialog(c.win.win, { filters: [{ name: 'Marcadores HTML', extensions: ['html', 'htm'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return 0;
    const tree = parseNetscape(fs.readFileSync(r.filePaths[0], 'utf8'));
    let count = 0;
    const folder = c.ctx.store.addBookmark({ title: `Importados ${new Date().toLocaleDateString()}`, url: null });
    const add = (nodes: ImportedNode[], parent: number) => {
      for (const n of nodes) {
        const b = c.ctx.store.addBookmark({ title: n.title, url: n.url, parentId: parent });
        if (n.url) count++;
        if (n.children) add(n.children, b.id);
      }
    };
    add(tree, folder.id);
    notifyBookmarks(c);
    return count;
  });

  // ---------- Descargas ----------
  handle('downloads:list', (c) => c.ctx.downloads.list());
  handle('downloads:action', (c, id: string, action) => c.ctx.downloads.action(id, action));
  handle('downloads:clear', (c) => {
    c.ctx.store.clearDownloads();
    return c.ctx.downloads.list();
  });

  // ---------- Permisos e información del sitio ----------
  handle('permissions:respond', (c, id: string, allow: boolean, remember: boolean) => c.ctx.respondPermission(id, allow, remember));
  handle('permissions:list', (c) => c.ctx.store.listPermissions());
  handle('permissions:set', (c, origin: string, permission: string, decision: 'allow' | 'deny' | null) => c.ctx.store.setPermission(origin, permission, decision));
  handle('site:info', async (c, id: number | null) => {
    const tab = tabOf(c, id);
    let origin = '';
    try {
      origin = new URL(tab.url).origin;
    } catch {
      /* noop */
    }
    const cookies = /^https?:/.test(tab.url) ? await c.ctx.session.cookies.get({ url: tab.url }) : [];
    return {
      url: tab.url,
      origin,
      security: tab.security(),
      certificate: tech.documentSecurity(tab, c.ctx),
      permissions: c.ctx.store.listPermissions().filter((p) => p.origin === origin),
      cookies: cookies.length,
      blocked: tab.info().blocked,
      shieldEnabled: !c.ctx.settings.shieldExceptions.includes(hostnameOf(tab.url)),
      credentials: vault.listCredentials(c.ctx, origin).length,
    };
  });
  handle('site:clearData', async (c, id: number | null) => {
    const tab = tabOf(c, id);
    const origin = new URL(tab.url).origin;
    await c.ctx.session.clearStorageData({ origin });
    for (const p of c.ctx.store.listPermissions().filter((x) => x.origin === origin)) c.ctx.store.setPermission(origin, p.permission, null);
    tab.wc?.reload();
  });

  // ---------- Credenciales ----------
  handle('vault:status', () => vault.vaultStatus());
  handle('vault:list', (c) => vault.listCredentials(c.ctx));
  handle('vault:reveal', (c, id: number) => vault.revealCredential(c.ctx, id));
  handle('vault:add', (c, origin: string, username: string, password: string) => vault.saveCredential(c.ctx, origin, username, password));
  handle('vault:delete', (c, id: number) => c.ctx.store.deleteCredential(id));
  handle('vault:acceptOffer', (c, offerId: string) => {
    const o = c.ctx.takeCredentialOffer(offerId);
    if (!o) return false;
    vault.saveCredential(c.ctx, o.origin, o.username, o.password);
    return true;
  });
  handle('vault:declineOffer', (c, offerId: string) => void c.ctx.takeCredentialOffer(offerId));
  handle('vault:fill', (c, tabId: number | null, credId: number) => {
    const tab = tabOf(c, tabId);
    const cred = c.ctx.store.listCredentials().find((x) => x.id === credId);
    if (!cred || !tab.wc) return false;
    // Solo se rellena si el origen de la página coincide exactamente con el guardado.
    if (new URL(tab.wc.getURL()).origin !== cred.origin) return false;
    tab.wc.send('vault:fill', { username: cred.username, password: vault.decrypt(cred.secret) });
    return true;
  });
  ipcMain.on('web:credentials', (e, data: { username: string; password: string }) => {
    const found = findTabByWebContents(e.sender);
    if (!found || !e.senderFrame) return;
    const origin = new URL(e.senderFrame.url).origin;
    if (!/^https?:/.test(origin) || typeof data?.password !== 'string' || data.password.length > 1000) return;
    found.win.ctx.offerCredentialSave(e.sender, origin, String(data.username ?? '').slice(0, 300), data.password);
  });

  // ---------- Privacidad ----------
  handle('privacy:clear', async (c, what) => {
    await c.ctx.clearData(what);
    return true;
  });
  handle('adblock:update', () => contentBlocker.update());
  handle('adblock:status', () => ({ lastUpdated: contentBlocker.lastUpdated, rules: contentBlocker.ruleCounts }));

  // ---------- Perfiles ----------
  handle('profiles:list', (c) => ({ profiles: listProfiles(), current: c.ctx.isPrivate ? null : c.ctx.id }));
  handle('profiles:create', (c, name: string, color?: string) => {
    const p = createProfile(name, color);
    openWindow(p.id);
    return p;
  });
  handle('profiles:rename', (_c, id: string, name: string, color?: string) => renameProfile(id, name, color));
  handle('profiles:delete', async (c, id: string) => {
    const r = await dialog.showMessageBox(c.win.win, {
      type: 'warning', buttons: ['Eliminar perfil', 'Cancelar'], defaultId: 1, cancelId: 1,
      message: 'Se eliminarán el historial, marcadores, contraseñas y cookies de este perfil.',
    });
    if (r.response !== 0) return false;
    await deleteProfile(id);
    return true;
  });
  handle('profiles:open', (_c, id: string) => void openWindow(id));

  // ---------- Extensiones ----------
  handle('extensions:list', (c) => {
    const loaded = c.ctx.isPrivate ? [] : c.ctx.session.extensions.getAllExtensions();
    return c.ctx.store.listExtensionPaths().map((e) => {
      const ext = loaded.find((x) => path.resolve(x.path) === path.resolve(e.path));
      return { path: e.path, loaded: Boolean(ext), id: ext?.id ?? null, name: ext?.name ?? path.basename(e.path), version: ext?.version ?? '' };
    });
  });
  handle('extensions:load', async (c) => {
    if (c.ctx.isPrivate) throw new Error('Las extensiones no están disponibles en ventanas privadas');
    const r = await dialog.showOpenDialog(c.win.win, { title: 'Selecciona la carpeta de una extensión descomprimida (contiene manifest.json)', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const dir = r.filePaths[0];
    if (!fs.existsSync(path.join(dir, 'manifest.json'))) throw new Error('La carpeta no contiene manifest.json');
    const ext = await c.ctx.session.extensions.loadExtension(dir, { allowFileAccess: false });
    c.ctx.store.addExtensionPath(dir);
    return { id: ext.id, name: ext.name, version: ext.version };
  });
  handle('extensions:remove', (c, extPath: string) => {
    const ext = c.ctx.session.extensions.getAllExtensions().find((x) => path.resolve(x.path) === path.resolve(extPath));
    if (ext) c.ctx.session.extensions.removeExtension(ext.id);
    c.ctx.store.removeExtensionPath(extPath);
  });

  // ---------- IA ----------
  handle('ai:status', (c) => {
    const s = c.ctx.settings;
    return {
      enabled: s.aiEnabled, provider: s.aiProvider, model: s.aiModel, label: providerLabel(s), external: isExternalProvider(s),
      hasKey: Boolean(vault.getApiKey(c.ctx, s.aiProvider)), models: AI_MODELS[s.aiProvider], consent: s.aiConsent,
      sessionConsent: sessionConsent.has(c.ctx.partition), vault: vault.vaultStatus(),
    };
  });
  handle('ai:setKey', (c, provider: string, key: string | null) => vault.setApiKey(c.ctx, provider, key));
  handle('ai:ollamaModels', (c) => listOllamaModels(c.ctx).catch(() => []));
  handle('ai:context', async (c, tabIds: number[]) => {
    const out = [];
    for (const id of tabIds) {
      const t = anyTab(c, id);
      if (!t) continue;
      const p = await extractTab(t);
      out.push({ tabId: p.tabId, title: p.title, url: p.url, chars: p.text.length, kind: p.kind, description: p.description });
    }
    return out;
  });
  handle('ai:grantSession', (c) => sessionConsent.add(c.ctx.partition));
  handle('ai:chat', async (c, requestId: string, req: { task: AITask; question: string; tabIds: number[]; history: { role: 'user' | 'assistant'; content: string }[]; consented: boolean; pages?: { title: string; url: string; text: string }[] }) => {
    const s = c.ctx.settings;
    const needsConsent = isExternalProvider(s) && (req.tabIds.length > 0 || (req.pages?.length ?? 0) > 0) && s.aiConsent !== 'always' && !sessionConsent.has(c.ctx.partition);
    if (needsConsent && !req.consented) throw new Error('Se requiere tu autorización para enviar contenido de páginas al proveedor externo.');
    const pages = [];
    for (const id of req.tabIds) {
      const t = anyTab(c, id);
      if (!t) continue;
      const p = await extractTab(t);
      if (p.text) pages.push({ title: p.title, url: p.url, text: p.text, kind: p.kind });
    }
    for (const p of req.pages ?? []) pages.push({ ...p, kind: 'web' });
    const prompt = buildTaskPrompt(req.task, pages, req.question, s);
    const controller = new AbortController();
    aiAborts.set(requestId, controller);
    const sender = c.sender;
    try {
      const text = await chat(c.ctx, {
        system: systemPrompt(s),
        messages: [...req.history.slice(-20), { role: 'user', content: prompt }],
        signal: controller.signal,
        onDelta: (d) => !sender.isDestroyed() && sender.send('ai:delta', { requestId, text: d }),
      });
      return { text, sources: pages.map((p) => ({ title: p.title, url: p.url })) };
    } finally {
      aiAborts.delete(requestId);
    }
  });
  handle('ai:abort', (_c, requestId: string) => aiAborts.get(requestId)?.abort());

  // ---------- Notas ----------
  handle('notes:list', (c) => c.ctx.store.listNotes());
  handle('notes:save', (c, n) => c.ctx.store.saveNote(n));
  handle('notes:delete', (c, id: number) => c.ctx.store.deleteNote(id));
  handle('notes:export', async (c, id: number) => {
    const n = c.ctx.store.listNotes().find((x) => x.id === id);
    if (!n) return false;
    const r = await dialog.showSaveDialog(c.win.win, { defaultPath: `${(n.title || 'nota').replace(/[\\/:*?"<>|]/g, '_')}.md`, filters: [{ name: 'Markdown', extensions: ['md'] }] });
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, `# ${n.title}\n\n${n.content}\n`);
    return true;
  });

  // ---------- Investigación ----------
  handle('research:sources', () => researchSources());
  handle('research:run', (c, q: string, sources: string[]) => runResearch(c.ctx, q, sources));
  handle('research:read', (c, url: string) => readUrl(c.ctx, url));

  // ---------- Developer & Technical Mode ----------
  handle('tech:attach', async (c, id: number) => {
    const t = anyTab(c, id);
    return t ? tech.attachCdp(t, c.ctx) : false;
  });
  handle('tech:detach', (c, id: number) => {
    const t = anyTab(c, id);
    if (t) tech.detachCdp(t);
  });
  handle('tech:devtools', (c, id: number, open: boolean) => {
    const t = anyTab(c, id);
    if (!t) return false;
    if (open) return Boolean(t.ensureDevtools());
    t.closeDevtools();
    return true;
  });
  handle('tech:network', (c, id: number) => {
    const wc = anyTab(c, id)?.wc;
    return wc ? c.ctx.network.get(wc.id) ?? [] : [];
  });
  handle('tech:networkClear', (c, id: number) => {
    const wc = anyTab(c, id)?.wc;
    if (wc) c.ctx.network.set(wc.id, []);
  });
  handle('tech:preserveLog', (c, id: number, on: boolean) => {
    const wc = anyTab(c, id)?.wc;
    if (!wc) return;
    if (on) c.ctx.preserveLog.add(wc.id);
    else c.ctx.preserveLog.delete(wc.id);
  });
  handle('tech:har', async (c, id: number) => {
    const t = anyTab(c, id);
    if (!t?.wc) return false;
    const entries = c.ctx.network.get(t.wc.id) ?? [];
    const r = await dialog.showSaveDialog(c.win.win, { defaultPath: `${hostnameOf(t.url) || 'registro'}-${Date.now()}.har`, filters: [{ name: 'HAR', extensions: ['har'] }] });
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, JSON.stringify(buildHar(entries, t.url, t.title, app.getVersion()), null, 2));
    return r.filePath;
  });
  handle('tech:console', (c, id: number) => {
    const t = anyTab(c, id);
    return t ? tech.consoleLog(t) : [];
  });
  handle('tech:consoleClear', (c, id: number) => {
    const t = anyTab(c, id);
    if (t) tech.clearConsole(t);
  });
  handle('tech:eval', (c, id: number, code: string) => {
    const t = anyTab(c, id);
    return t ? tech.evaluate(t, String(code)) : { ok: false, value: 'Pestaña no encontrada' };
  });
  handle('tech:cookies', async (c, id: number) => {
    const t = anyTab(c, id);
    if (!t || !/^https?:/.test(t.url)) return [];
    return c.ctx.session.cookies.get({ url: t.url });
  });
  handle('tech:cookieSet', async (c, id: number, cookie: { name: string; value: string; path?: string; secure?: boolean; httpOnly?: boolean; sameSite?: 'lax' | 'strict' | 'no_restriction'; expirationDate?: number; domain?: string }) => {
    const t = anyTab(c, id);
    if (!t) return false;
    await c.ctx.session.cookies.set({ url: t.url, ...cookie });
    return true;
  });
  handle('tech:cookieRemove', async (c, id: number, name: string, domain?: string, cpath?: string) => {
    const t = anyTab(c, id);
    if (!t) return false;
    const u = new URL(t.url);
    const url = `${u.protocol}//${(domain ?? u.hostname).replace(/^\./, '')}${cpath ?? '/'}`;
    await c.ctx.session.cookies.remove(url, name);
    return true;
  });
  handle('tech:security', (c, id: number) => {
    const t = anyTab(c, id);
    return t ? { security: t.security(), certificate: tech.documentSecurity(t, c.ctx), url: t.url } : null;
  });
  handle('tech:performance', (c, id: number) => {
    const t = anyTab(c, id);
    if (!t) throw new Error('Pestaña no encontrada');
    return tech.performanceReport(t, c.ctx);
  });
  handle('tech:devices', () => tech.DEVICES);
  handle('tech:emulate', (c, id: number, device: string | null) => {
    const t = anyTab(c, id);
    return t ? tech.emulate(t, device) : false;
  });
  handle('tech:audit', (c, id: number) => {
    const t = anyTab(c, id);
    if (!t) throw new Error('Pestaña no encontrada');
    return tech.siteAudit(t, c.ctx);
  });
  handle('tech:dns', (c, host: string) => dnsLookup(host, c.ctx.settings));
  handle('tech:api', (c, req) => tech.apiRequest(c.ctx, req));
  handle('tech:apiSaved', (c) => c.ctx.store.listApiRequests());
  handle('tech:apiSave', (c, r) => c.ctx.store.saveApiRequest(r));
  handle('tech:apiDelete', (c, id: number) => c.ctx.store.deleteApiRequest(id));
  handle('tech:pageText', async (c, id: number) => {
    const t = anyTab(c, id);
    if (!t?.wc) return '';
    return t.wc.executeJavaScript('document.body ? document.body.innerText : ""', true);
  });
  handle('tech:openEditorPreview', (c, html: string) => {
    // Vista previa en una pestaña real (documento aislado por URL data:).
    const tab = c.win.createTab('about:blank');
    void tab.wc?.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(String(html).slice(0, 2_000_000))}`);
  });
  handle('tech:saveFile', async (c, name: string, content: string) => {
    const r = await dialog.showSaveDialog(c.win.win, { defaultPath: name });
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, content);
    return true;
  });
  handle('tech:openFile', async (c) => {
    const r = await dialog.showOpenDialog(c.win.win, { properties: ['openFile'], filters: [{ name: 'Web', extensions: ['html', 'htm', 'css', 'js', 'json', 'txt'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const st = fs.statSync(r.filePaths[0]);
    if (st.size > 5 * 1024 * 1024) throw new Error('Archivo demasiado grande (máx. 5 MB)');
    return { name: path.basename(r.filePaths[0]), content: fs.readFileSync(r.filePaths[0], 'utf8') };
  });

  // ---------- Terminal ----------
  handle('terminal:start', (c) => {
    if (!c.isUi) throw new Error('Solo disponible desde la interfaz del navegador');
    return startTerminal(c.win.win, (ch, p) => c.win.sendUi(ch, p), c.ctx.settings.terminalEnabled);
  });
  handle('terminal:input', (c, id: string, data: string) => c.isUi && terminalInput(id, String(data)));
  handle('terminal:kill', (c, id: string) => c.isUi && killTerminal(id));

  // ---------- Centro de control ----------
  handle('metrics:get', () => processMetrics());
  handle('metrics:killTab', (_c, tabId: number) => killTabProcess(tabId));
  handle('metrics:suspendIdle', () => suspendIdleTabs(Date.now() + 365 * 86400000));
  handle('control:summary', (c) => {
    const s = c.ctx.settings;
    const wins = windowsOf(c.ctx);
    const tabs = wins.flatMap((w) => w.tabs);
    return {
      profile: { id: c.ctx.id, name: c.ctx.name, isPrivate: c.ctx.isPrivate },
      tabs: { total: tabs.length, suspended: tabs.filter((t) => t.suspended).length, audible: tabs.filter((t) => t.audible).length, windows: wins.length, allWindows: registry.windows.size },
      blocked: { session: c.ctx.blockedTotalSession, ...(c.ctx.isPrivate ? { total: c.ctx.blockedTotalSession, top: [] } : c.ctx.store.blockedSummary()) },
      downloads: { active: c.ctx.downloads.activeCount },
      dns: { ...dnsStatus(), provider: s.dohProvider },
      privacy: {
        adblock: s.adblock, trackerProtection: s.trackerProtection, blockThirdPartyCookies: s.blockThirdPartyCookies, httpsUpgrade: s.httpsUpgrade,
        dnt: s.sendDoNotTrack, gpc: s.sendGPC, maliciousSiteProtection: s.maliciousSiteProtection, doh: s.dohMode, proxy: s.proxyMode,
        clearOnExit: s.clearOnExit, vault: vault.vaultStatus(),
      },
      adblockRules: contentBlocker.ruleCounts,
      stats: c.ctx.isPrivate ? null : c.ctx.store.browsingStats(),
      connections: tabs.reduce((sum, t) => sum + (t.wc ? (c.ctx.network.get(t.wc.id)?.length ?? 0) : 0), 0),
      hosts: topHosts(c),
    };
  });

  // ---------- Actualizaciones ----------
  handle('updates:status', () => updaterStatus());
  handle('updates:action', (_c, action: 'check' | 'download' | 'install') => updaterAction(action));

  // ---------- Automatizaciones ----------
  handle('automations:list', (c) => c.ctx.store.listAutomations());
  handle('automations:save', (c, a: { id?: number; name: string; domains: string[]; steps: unknown[] }) => {
    validateSteps(a.steps);
    const domains = a.domains.map((d) => d.trim().toLowerCase()).filter((d) => /^[a-z0-9.-]+$/.test(d));
    if (!domains.length) throw new Error('Indica al menos un dominio autorizado');
    return c.ctx.store.saveAutomation({ ...a, domains });
  });
  handle('automations:delete', (c, id: number) => c.ctx.store.deleteAutomation(id));
  handle('automations:run', (c, id: number) => {
    const a = c.ctx.store.listAutomations().find((x) => x.id === id);
    if (!a) throw new Error('Automatización no encontrada');
    const target = c.win.tabs.find((t) => t !== c.callerTab && t.id === c.win.activeId) ?? c.win.createTab('about:blank', { active: false });
    return runAutomation(target, a);
  });

  // ---------- Utilidades ----------
  handle('shell:openExternal', (_c, url: string) => {
    if (/^(https?|mailto):/.test(url)) void shell.openExternal(url);
  });
  handle('shell:openPath', (_c, p: string) => void shell.openPath(p));
}

function resolveTarget(c: Caller, input: string): string | null {
  const s = c.ctx.settings;
  const r = resolveInput(String(input), getEngine(s).url);
  if (r.kind === 'blocked') return null;
  // Las páginas internas solo pueden abrirse desde la interfaz o desde otra página interna.
  return r.url;
}

function notifyBookmarks(c: Caller) {
  for (const w of windowsOf(c.ctx)) w.sendUi('bookmarks:changed', null);
  for (const w of windowsOf(c.ctx)) for (const t of w.tabs) if (t.wc && t.url.startsWith('nexus://')) t.wc.send('bookmarks:changed', null);
}

function topHosts(c: Caller) {
  const counts = new Map<string, { count: number; bytes: number; ips: Set<string> }>();
  for (const w of windowsOf(c.ctx)) {
    for (const t of w.tabs) {
      if (!t.wc) continue;
      for (const e of c.ctx.network.get(t.wc.id) ?? []) {
        const h = hostnameOf(e.url);
        if (!h) continue;
        const cur = counts.get(h) ?? { count: 0, bytes: 0, ips: new Set<string>() };
        cur.count++;
        cur.bytes += Math.max(0, e.encodedSize);
        if (e.remoteIp) cur.ips.add(e.remoteIp);
        counts.set(h, cur);
      }
    }
  }
  return [...counts.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 15).map(([host, v]) => ({ host, count: v.count, bytes: v.bytes, ips: [...v.ips].slice(0, 3) }));
}

async function suggest(c: Caller, query: string): Promise<Suggestion[]> {
  const q = query.trim();
  if (!q) return [];
  const s = c.ctx.settings;
  const out: Suggestion[] = [];
  const seen = new Set<string>();
  const push = (x: Suggestion) => {
    const key = `${x.type === 'tab' ? 'tab:' : ''}${x.url}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(x);
  };
  const resolved = resolveInput(q, getEngine(s).url);
  if (resolved.kind === 'url') push({ type: 'url', title: resolved.url, url: resolved.url });
  const lower = q.toLowerCase();
  for (const w of windowsOf(c.ctx)) {
    for (const t of w.tabs) {
      if (t.title.toLowerCase().includes(lower) || t.url.toLowerCase().includes(lower)) {
        if (out.filter((o) => o.type === 'tab').length < 3) push({ type: 'tab', title: t.title, url: t.url, tabId: t.id, detail: 'Cambiar a esta pestaña' });
      }
    }
  }
  for (const b of c.ctx.store.suggestBookmarks(q, 3)) if (b.url) push({ type: 'bookmark', title: b.title, url: b.url });
  for (const h of c.ctx.store.suggestHistory(q, 6)) push({ type: 'history', title: h.title || h.url, url: h.url });
  const engine = getEngine(s);
  let remote: string[] = [];
  if (s.searchSuggestions && engine.suggest && !c.ctx.isPrivate) {
    try {
      const res = await c.ctx.session.fetch(engine.suggest.replace('%s', encodeURIComponent(q)), { signal: AbortSignal.timeout(900) });
      if (res.ok) remote = parseSuggestions(await res.json()).slice(0, 5);
    } catch {
      remote = [];
    }
  }
  const searchUrl = (term: string) => engine.url.replace('%s', encodeURIComponent(term).replace(/%20/g, '+'));
  if (resolved.kind !== 'url') out.splice(0, 0, { type: 'search', title: q, url: searchUrl(q), detail: `Buscar con ${engine.name}` });
  for (const r of remote) if (r.toLowerCase() !== lower) push({ type: 'search', title: r, url: searchUrl(r), detail: engine.name });
  if (resolved.kind === 'url') push({ type: 'search', title: q, url: searchUrl(q), detail: `Buscar con ${engine.name}` });
  return out.slice(0, 12);
}

function validateTheme(t: unknown): ThemeDefinition {
  const o = t as ThemeDefinition;
  const keys = ['bg', 'surface', 'surface2', 'border', 'text', 'textDim', 'accent', 'accent2', 'danger', 'success', 'warning'] as const;
  if (!o || typeof o !== 'object' || typeof o.name !== 'string' || !o.colors) throw new Error('Formato de tema no válido');
  const colors = {} as ThemeDefinition['colors'];
  for (const k of keys) {
    const v = o.colors[k];
    if (typeof v !== 'string' || !/^#[0-9a-f]{3,8}$/i.test(v)) throw new Error(`Color "${k}" no válido (usa formato #rrggbb)`);
    colors[k] = v;
  }
  const id = `custom-${String(o.id ?? o.name).toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 40)}`;
  return { id, name: o.name.slice(0, 60), author: typeof o.author === 'string' ? o.author.slice(0, 60) : undefined, mode: o.mode === 'light' ? 'light' : 'dark', colors };
}

