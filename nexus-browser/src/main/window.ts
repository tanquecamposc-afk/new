// Ventana del navegador: interfaz (React) + una WebContentsView por pestaña.
import {
  BrowserWindow, Menu, WebContentsView, clipboard, dialog, nativeTheme, shell,
  type Input, type NavigationEntry, type Rectangle, type WebContents,
} from 'electron';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { ProfileContext } from './profile';
import { INTERNAL_PAGES } from './profile';
import { broadcast, registry, windowsOf } from './registry';
import { contentBlocker } from './adblock';
import type { SecurityState, TabGroup, TabInfo, WindowState } from '../shared/types';
import { matchShortcut } from '../shared/shortcuts';
import { buildSearchUrl, hostnameOf } from '../shared/url';
import { getEngine } from '../shared/search';
import { BUILTIN_THEMES } from '../shared/defaults';

export const NEWTAB_URL = 'nexus://newtab/';
const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
const UI_ACTIONS = new Set(['focusAddress', 'find', 'commandPalette', 'aiAssistant', 'techMode', 'toggleSidebar', 'bookmarkPage']);

let nextTabId = 1;

const COLLECT_DOM = `(() => {
  const classes = new Set(), ids = new Set(), hrefs = new Set();
  for (const el of document.querySelectorAll('[class],[id]')) {
    if (classes.size > 4000) break;
    if (el.classList) for (const c of el.classList) classes.add(c);
    if (el.id) ids.add(el.id);
  }
  for (const a of document.querySelectorAll('a[href]')) { if (hrefs.size > 800) break; hrefs.add(a.href); }
  return { classes: [...classes], ids: [...ids], hrefs: [...hrefs] };
})()`;

export interface SavedTab {
  url: string;
  title: string;
  favicon: string;
  pinned: boolean;
  groupId: string | null;
  history?: { entries: { url: string; title: string }[]; index: number };
}

export interface SavedWindow {
  bounds?: Rectangle;
  maximized?: boolean;
  tabs: SavedTab[];
  activeIndex: number;
  groups: TabGroup[];
}

function preloadPath(name: 'ui' | 'web') {
  return path.join(__dirname, '..', 'preload', `${name}.js`);
}

function themeBackground(ctx: ProfileContext): string {
  const s = ctx.settings;
  const all = [...BUILTIN_THEMES, ...s.customThemes];
  const theme = all.find((t) => t.id === s.themeId) ?? BUILTIN_THEMES[0];
  const dark = s.themeMode === 'system' ? nativeTheme.shouldUseDarkColors : s.themeMode === 'dark';
  if (s.themeMode !== 'system' || (dark ? theme.mode === 'dark' : theme.mode === 'light')) return theme.colors.bg;
  return dark ? BUILTIN_THEMES[0].colors.bg : BUILTIN_THEMES[1].colors.bg;
}

// ======================================================================
export class Tab {
  readonly id = nextTabId++;
  view: WebContentsView | null = null;
  url = NEWTAB_URL;
  title = 'Nueva pestaña';
  favicon = '';
  pinned = false;
  groupId: string | null = null;
  muted = false;
  audible = false;
  loading = false;
  crashed = false;
  unresponsive = false;
  suspended = false;
  error: TabInfo['error'] = null;
  lastActive = Date.now();
  openerId: number | null = null;
  private savedHistory: SavedTab['history'] | undefined;
  private devtoolsView: WebContentsView | null = null;

  constructor(readonly owner: BrowserWindowController) {}

  get wc(): WebContents | null {
    return this.view && !this.view.webContents.isDestroyed() ? this.view.webContents : null;
  }

  /** Crea la vista web (o adopta una creada por window.open). */
  createView(adopt?: { webContents?: WebContents; webPreferences?: Electron.WebPreferences }) {
    const ctx = this.owner.ctx;
    const view = new WebContentsView({
      ...(adopt?.webContents ? { webContents: adopt.webContents } : {}),
      webPreferences: {
        ...(adopt?.webPreferences ?? {}),
        partition: ctx.partition,
        preload: preloadPath('web'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
        safeDialogs: true,
        spellcheck: true,
        scrollBounce: true,
        navigateOnDragDrop: false,
        backgroundThrottling: true,
      },
    });
    view.setBackgroundColor(themeBackground(ctx));
    view.setVisible(false);
    this.view = view;
    this.owner.win.contentView.addChildView(view);
    this.hook(view.webContents);
    return view;
  }

  private hook(wc: WebContents) {
    const ctx = this.owner.ctx;
    const update = () => this.owner.scheduleState();

    wc.setWindowOpenHandler((details) => {
      const disposition = details.disposition;
      if (/^(javascript|data|file|vbscript):/i.test(details.url) && !details.url.startsWith('data:image')) {
        return { action: 'deny' };
      }
      if (details.url.startsWith('nexus://') && !wc.getURL().startsWith('nexus://')) return { action: 'deny' };
      const background = disposition === 'background-tab';
      return {
        action: 'allow',
        outlivesOpener: true,
        createWindow: (options) => {
          const tab = this.owner.createTab(undefined, {
            active: !background,
            openerId: this.id,
            adopt: { webContents: (options as { webContents?: WebContents }).webContents, webPreferences: options.webPreferences },
          });
          return tab.wc as WebContents;
        },
      };
    });

    wc.on('will-navigate', (e) => {
      // Una página web no puede navegar a páginas internas privilegiadas.
      if (e.url.startsWith('nexus://') && !wc.getURL().startsWith('nexus://') && wc.getURL() !== '') e.preventDefault();
    });
    wc.on('will-frame-navigate', (e) => {
      if (!e.isMainFrame && e.url.startsWith('nexus://')) e.preventDefault();
    });

    wc.on('did-start-loading', () => {
      this.loading = true;
      update();
    });
    wc.on('did-stop-loading', () => {
      this.loading = false;
      update();
      this.owner.persistSoon();
    });
    wc.on('did-start-navigation', (e) => {
      if (e.isMainFrame && !e.isSameDocument) {
        this.error = null;
        this.crashed = false;
        this.owner.layout();
      }
    });
    wc.on('did-navigate', (_e, url) => {
      this.url = url;
      // Las páginas web sin fondo propio se muestran en blanco (como Chromium); las internas usan el tema.
      this.view?.setBackgroundColor(url.startsWith('nexus://') ? themeBackground(ctx) : '#ffffff');
      this.favicon = url.startsWith('nexus://') ? '' : this.favicon;
      if (!ctx.isPrivate && /^https?:/.test(url)) ctx.store.addVisit(url, wc.getTitle());
      update();
    });
    wc.on('did-navigate-in-page', (_e, url, isMainFrame) => {
      if (!isMainFrame) return;
      this.url = url;
      if (!ctx.isPrivate && /^https?:/.test(url)) ctx.store.addVisit(url, wc.getTitle());
      update();
    });
    wc.on('page-title-updated', (_e, title) => {
      this.title = title || this.url;
      if (!ctx.isPrivate) ctx.store.updateHistoryTitle(wc.getURL(), title);
      update();
    });
    wc.on('page-favicon-updated', (_e, favicons) => {
      this.favicon = favicons.find((f) => /^(https?|data):/.test(f)) ?? '';
      update();
    });
    wc.on('audio-state-changed', (e) => {
      this.audible = e.audible;
      update();
    });
    wc.on('did-fail-load', (_e, code, description, validatedURL, isMainFrame) => {
      if (!isMainFrame || code === -3) return; // -3 = ERR_ABORTED (navegación cancelada)
      const upgradedFrom = ctx.upgraded.get(validatedURL);
      let kind: NonNullable<TabInfo['error']>['kind'] = 'network';
      if (code <= -200 && code > -300) kind = 'cert';
      if (code === -20) kind = 'blocked';
      if (upgradedFrom && (kind === 'cert' || code === -102 || code === -105 || code === -106 || code === -118 || code === -101 || code === -100 || code === -107)) kind = 'https-only';
      this.error = { code, description, url: upgradedFrom && kind === 'https-only' ? upgradedFrom : validatedURL, kind };
      this.url = validatedURL;
      this.loading = false;
      this.owner.layout();
      update();
    });
    wc.on('render-process-gone', (_e, details) => {
      if (details.reason === 'clean-exit') return;
      this.crashed = true;
      this.loading = false;
      this.owner.layout();
      update();
    });
    wc.on('unresponsive', () => {
      this.unresponsive = true;
      update();
    });
    wc.on('responsive', () => {
      this.unresponsive = false;
      update();
    });
    const cosmetic = async () => {
      const s = ctx.settings;
      const url = wc.getURL();
      if (!(s.adblock || s.trackerProtection) || !/^https?:/.test(url) || s.shieldExceptions.includes(hostnameOf(url))) return;
      // Las clases/ids se leen en un mundo aislado: la página no ve ni puede alterar este código.
      const dom = (await wc.executeJavaScriptInIsolatedWorld(1001, [{ code: COLLECT_DOM }]).catch(() => null)) as { classes: string[]; ids: string[]; hrefs: string[] } | null;
      const css = contentBlocker.cosmeticCss(url, { ads: s.adblock, trackers: s.trackerProtection }, dom ?? undefined);
      if (css && !wc.isDestroyed()) await wc.insertCSS(css, { cssOrigin: 'user' }).catch(() => undefined);
    };
    wc.on('dom-ready', () => void cosmetic());
    wc.on('did-finish-load', () => void cosmetic());
    wc.on('zoom-changed', (_e, dir) => this.owner.zoom(this, dir === 'in' ? 1 : -1));
    wc.on('update-target-url', (_e, url) => this.owner.sendUi('tab:hoverUrl', { tabId: this.id, url }));
    wc.on('found-in-page', (_e, result) => this.owner.sendUi('find:result', { tabId: this.id, ...result }));
    wc.on('enter-html-full-screen', () => this.owner.setHtmlFullscreen(true));
    wc.on('leave-html-full-screen', () => this.owner.setHtmlFullscreen(false));
    wc.on('before-input-event', (e, input) => this.owner.handleInput(e, input));
    wc.on('context-menu', (_e, params) => this.owner.showContextMenu(this, params));
    wc.on('focus', () => this.owner.sendUi('ui:pageFocused', this.id));
    wc.on('destroyed', () => {
      ctx.network.delete(wc.id);
      ctx.blockedByWc.delete(wc.id);
    });
  }

  load(url: string) {
    if (this.suspended) this.wake(false);
    if (!this.view) this.createView();
    this.error = null;
    this.url = url;
    void this.wc?.loadURL(url).catch(() => undefined);
    this.owner.scheduleState();
  }

  /** Libera el proceso de la pestaña conservando su historial de navegación. */
  suspend() {
    const wc = this.wc;
    if (!wc || this.suspended) return false;
    const nh = wc.navigationHistory;
    const entries = nh.getAllEntries().map((e: NavigationEntry) => ({ url: e.url, title: e.title }));
    this.savedHistory = { entries, index: nh.getActiveIndex() };
    this.url = wc.getURL() || this.url;
    this.title = wc.getTitle() || this.title;
    this.closeDevtools();
    this.owner.win.contentView.removeChildView(this.view!);
    wc.close();
    this.view = null;
    this.suspended = true;
    this.loading = false;
    this.audible = false;
    this.owner.scheduleState();
    return true;
  }

  wake(loadNow = true) {
    if (!this.suspended && this.view) return;
    this.suspended = false;
    this.createView();
    const wc = this.wc!;
    if (this.muted) wc.setAudioMuted(true);
    const h = this.savedHistory;
    this.savedHistory = undefined;
    if (loadNow) {
      if (h && h.entries.length > 0 && h.entries.every((e) => e.url)) {
        void wc.navigationHistory.restore({ entries: h.entries, index: h.index }).catch(() => wc.loadURL(this.url));
      } else {
        void wc.loadURL(this.url).catch(() => undefined);
      }
    }
  }

  setSavedHistory(h: SavedTab['history']) {
    this.savedHistory = h;
  }

  getSavedHistory(): SavedTab['history'] {
    const wc = this.wc;
    if (!wc) return this.savedHistory;
    const nh = wc.navigationHistory;
    return { entries: nh.getAllEntries().slice(-25).map((e) => ({ url: e.url, title: e.title })), index: Math.min(nh.getActiveIndex(), 24) };
  }

  security(): SecurityState {
    if (this.error?.kind === 'cert') return 'cert-error';
    if (this.error?.kind === 'blocked' || this.url.startsWith('nexus://blocked')) return 'blocked';
    if (this.url.startsWith('nexus://') || this.url === 'about:blank') return 'internal';
    if (this.url.startsWith('https://')) return 'secure';
    if (this.url.startsWith('http://')) return 'insecure';
    if (this.url.startsWith('file://')) return 'internal';
    return 'unknown';
  }

  info(): TabInfo {
    const wc = this.wc;
    return {
      id: this.id,
      url: this.url,
      title: this.title,
      favicon: this.favicon,
      loading: this.loading,
      canGoBack: wc ? wc.navigationHistory.canGoBack() : Boolean(this.savedHistory && this.savedHistory.index > 0),
      canGoForward: wc ? wc.navigationHistory.canGoForward() : false,
      pinned: this.pinned,
      muted: this.muted,
      audible: this.audible,
      groupId: this.groupId,
      suspended: this.suspended,
      crashed: this.crashed,
      unresponsive: this.unresponsive,
      zoom: wc ? Math.round(wc.getZoomFactor() * 100) : 100,
      security: this.security(),
      blocked: wc ? this.owner.ctx.blockedByWc.get(wc.id) ?? 0 : 0,
      error: this.error,
      lastActive: this.lastActive,
    };
  }

  // DevTools de Chromium incrustadas en el panel técnico.
  ensureDevtools(): WebContentsView | null {
    const wc = this.wc;
    if (!wc) return null;
    if (this.devtoolsView && !this.devtoolsView.webContents.isDestroyed()) return this.devtoolsView;
    if (wc.isDevToolsOpened()) wc.closeDevTools();
    const dv = new WebContentsView();
    dv.setVisible(false);
    this.owner.win.contentView.addChildView(dv);
    wc.setDevToolsWebContents(dv.webContents);
    wc.openDevTools({ mode: 'detach', activate: false });
    this.devtoolsView = dv;
    return dv;
  }

  get devtools() {
    return this.devtoolsView && !this.devtoolsView.webContents.isDestroyed() ? this.devtoolsView : null;
  }

  closeDevtools() {
    if (!this.devtoolsView) return;
    try {
      this.wc?.closeDevTools();
      this.owner.win.contentView.removeChildView(this.devtoolsView);
      this.devtoolsView.webContents.close();
    } catch {
      /* ya cerrada */
    }
    this.devtoolsView = null;
  }

  destroy() {
    this.closeDevtools();
    if (this.view) {
      try {
        this.owner.win.contentView.removeChildView(this.view);
      } catch {
        /* ventana destruida */
      }
      if (!this.view.webContents.isDestroyed()) this.view.webContents.close();
    }
    this.view = null;
  }
}

// ======================================================================
export class BrowserWindowController {
  readonly win: BrowserWindow;
  tabs: Tab[] = [];
  activeId: number | null = null;
  groups: TabGroup[] = [];
  split = { enabled: false, leftId: null as number | null, rightId: null as number | null, ratio: 0.5 };
  private contentBounds: Rectangle = { x: 0, y: 0, width: 0, height: 0 };
  private devtoolsBounds: Rectangle | null = null;
  private overlay = false;
  private htmlFullscreen = false;
  private closedTabs: SavedTab[] = [];
  private stateTimer: NodeJS.Timeout | null = null;
  private uiReady = false;
  private pendingUi: [string, unknown][] = [];
  private devtoolsTabId: number | null = null;

  constructor(readonly ctx: ProfileContext, opts: { restore?: SavedWindow | null; initialUrl?: string } = {}) {
    const isMac = process.platform === 'darwin';
    const b = opts.restore?.bounds;
    this.win = new BrowserWindow({
      width: b?.width ?? 1360,
      height: b?.height ?? 860,
      x: b?.x,
      y: b?.y,
      minWidth: 640,
      minHeight: 420,
      show: false,
      frame: isMac,
      titleBarStyle: isMac ? 'hiddenInset' : undefined,
      trafficLightPosition: isMac ? { x: 14, y: 14 } : undefined,
      backgroundColor: themeBackground(ctx),
      title: ctx.isPrivate ? 'NEXUS — Privada' : 'NEXUS Browser',
      icon: path.join(__dirname, '..', '..', 'resources', 'icon.png'),
      webPreferences: {
        preload: preloadPath('ui'),
        partition: ctx.partition,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        spellcheck: false,
      },
    });
    registry.windows.add(this);
    if (opts.restore?.maximized) this.win.maximize();

    const ui = this.win.webContents;
    ui.on('before-input-event', (e, input) => this.handleInput(e, input));
    ui.on('will-navigate', (e) => e.preventDefault());
    ui.setWindowOpenHandler(({ url }) => {
      if (/^https?:/.test(url)) this.createTab(url);
      return { action: 'deny' };
    });
    ui.on('render-process-gone', () => {
      // La interfaz se recupera recargándose; las pestañas siguen vivas.
      setTimeout(() => !this.win.isDestroyed() && ui.reload(), 300);
    });
    ui.on('did-finish-load', () => {
      this.uiReady = true;
      for (const [c, p] of this.pendingUi.splice(0)) this.sendUi(c, p);
      this.sendState();
    });
    void ui.loadURL('nexus://chrome/');

    this.win.once('ready-to-show', () => this.win.show());
    this.win.on('maximize', () => this.scheduleState());
    this.win.on('unmaximize', () => this.scheduleState());
    this.win.on('enter-full-screen', () => this.scheduleState());
    this.win.on('leave-full-screen', () => {
      if (this.htmlFullscreen) this.setHtmlFullscreen(false);
      this.scheduleState();
    });
    this.win.on('resize', () => this.layout());
    this.win.on('focus', () => this.scheduleState());
    this.win.on('close', (e) => {
      if (registry.quitting) return;
      const n = this.tabs.length;
      if (n > 1 && ctx.settings.confirmCloseMultipleTabs) {
        const r = dialog.showMessageBoxSync(this.win, {
          type: 'question',
          buttons: ['Cerrar', 'Cancelar'],
          defaultId: 0,
          cancelId: 1,
          message: `¿Cerrar ${n} pestañas?`,
          detail: ctx.settings.startup === 'restore' ? 'Se restaurarán la próxima vez que abras NEXUS.' : undefined,
        });
        if (r === 1) {
          e.preventDefault();
          return;
        }
      }
      this.persistNow();
    });
    this.win.on('closed', () => {
      for (const t of this.tabs) t.destroy();
      registry.windows.delete(this);
      if (ctx.isPrivate && windowsOf(ctx).length === 0) void ctx.dispose();
    });

    // Restauración / pestaña inicial
    const r = opts.restore;
    if (r && r.tabs.length) {
      this.groups = r.groups ?? [];
      const lazy = ctx.settings.restoreLazy;
      r.tabs.forEach((t, i) => {
        const active = i === r.activeIndex;
        const tab = new Tab(this);
        tab.url = t.url;
        tab.title = t.title;
        tab.favicon = t.favicon;
        tab.pinned = t.pinned;
        tab.groupId = t.groupId;
        tab.setSavedHistory(t.history);
        tab.suspended = true;
        this.tabs.push(tab);
        if (active || !lazy) tab.wake();
        if (active) this.activeId = tab.id;
      });
      if (this.activeId === null) this.activate(this.tabs[0].id);
    }
    if (opts.initialUrl || !this.tabs.length) this.createTab(opts.initialUrl ?? this.startUrl());
    this.layout();
  }

  private startUrl() {
    const s = this.ctx.settings;
    return s.startup === 'homepage' && s.homepage ? s.homepage : NEWTAB_URL;
  }

  sendUi(channel: string, payload: unknown) {
    if (this.win.isDestroyed()) return;
    if (!this.uiReady) {
      this.pendingUi.push([channel, payload]);
      return;
    }
    this.win.webContents.send(channel, payload);
  }

  get activeTab(): Tab | null {
    return this.tabs.find((t) => t.id === this.activeId) ?? null;
  }

  getTab(id: number | undefined | null): Tab | null {
    return id === undefined || id === null ? null : this.tabs.find((t) => t.id === id) ?? null;
  }

  // ---------------- Estado ----------------
  state(): WindowState {
    return {
      windowId: this.win.id,
      profileId: this.ctx.id,
      profileName: this.ctx.name,
      isPrivate: this.ctx.isPrivate,
      activeTabId: this.activeId,
      tabs: this.tabs.map((t) => t.info()),
      groups: this.groups,
      split: { ...this.split },
      fullscreen: this.win.isFullScreen(),
      htmlFullscreen: this.htmlFullscreen,
      maximized: this.win.isMaximized(),
      platform: process.platform,
    };
  }

  scheduleState() {
    if (this.stateTimer) return;
    this.stateTimer = setTimeout(() => {
      this.stateTimer = null;
      this.sendState();
    }, 50);
  }

  sendState() {
    if (this.win.isDestroyed()) return;
    this.sendUi('state', this.state());
  }

  // ---------------- Pestañas ----------------
  createTab(url?: string, opts: { active?: boolean; index?: number; openerId?: number | null; groupId?: string | null; adopt?: { webContents?: WebContents; webPreferences?: Electron.WebPreferences } } = {}): Tab {
    const tab = new Tab(this);
    tab.openerId = opts.openerId ?? null;
    const opener = this.getTab(opts.openerId);
    tab.groupId = opts.groupId !== undefined ? opts.groupId : opener?.groupId ?? null;
    let index = opts.index ?? this.tabs.length;
    if (opts.index === undefined && opener) {
      // Abre junto a la pestaña de origen, como los navegadores modernos.
      index = this.tabs.indexOf(opener) + 1;
      while (index < this.tabs.length && this.tabs[index].openerId === opener.id) index++;
    }
    this.tabs.splice(index, 0, tab);
    tab.createView(opts.adopt);
    if (!opts.adopt?.webContents) tab.load(url ?? NEWTAB_URL);
    else tab.url = url ?? '';
    if (opts.active !== false) this.activate(tab.id);
    else this.layout();
    this.scheduleState();
    this.persistSoon();
    return tab;
  }

  activate(id: number) {
    const tab = this.getTab(id);
    if (!tab) return;
    this.activeId = id;
    tab.lastActive = Date.now();
    if (tab.suspended) tab.wake();
    if (this.split.enabled && id !== this.split.leftId && id !== this.split.rightId) {
      this.split.enabled = false;
    }
    this.layout();
    if (!tab.url.startsWith('nexus://newtab')) tab.wc?.focus();
    this.scheduleState();
    this.sendUi('ui:tabActivated', id);
  }

  closeTab(id: number) {
    const idx = this.tabs.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const tab = this.tabs[idx];
    if (!this.ctx.isPrivate && !tab.url.startsWith('nexus://newtab')) {
      this.closedTabs.push({ url: tab.url, title: tab.title, favicon: tab.favicon, pinned: tab.pinned, groupId: tab.groupId, history: tab.getSavedHistory() });
      if (this.closedTabs.length > 25) this.closedTabs.shift();
    }
    tab.destroy();
    this.tabs.splice(idx, 1);
    if (this.split.leftId === id || this.split.rightId === id) this.split = { ...this.split, enabled: false, leftId: null, rightId: null };
    if (!this.tabs.length) {
      this.win.close();
      return;
    }
    if (this.activeId === id) {
      // Prioriza la pestaña de origen, luego la de la derecha.
      const opener = this.getTab(tab.openerId);
      const next = opener ?? this.tabs[Math.min(idx, this.tabs.length - 1)];
      this.activate(next.id);
    }
    this.groups = this.groups.filter((g) => this.tabs.some((t) => t.groupId === g.id));
    this.layout();
    this.scheduleState();
    this.persistSoon();
  }

  reopenClosedTab() {
    const t = this.closedTabs.pop();
    if (!t) return;
    const tab = this.createTab(undefined, { groupId: this.groups.some((g) => g.id === t.groupId) ? t.groupId : null });
    if (t.history?.entries.length) {
      void tab.wc?.navigationHistory.restore({ entries: t.history.entries, index: t.history.index }).catch(() => tab.load(t.url));
    } else tab.load(t.url);
    tab.pinned = t.pinned;
  }

  moveTab(id: number, toIndex: number) {
    const from = this.tabs.findIndex((t) => t.id === id);
    if (from < 0) return;
    const [tab] = this.tabs.splice(from, 1);
    this.tabs.splice(Math.max(0, Math.min(toIndex, this.tabs.length)), 0, tab);
    this.scheduleState();
    this.persistSoon();
  }

  /** Mueve una pestaña a otra ventana del mismo perfil (conserva el proceso). */
  moveTabToWindow(id: number, target: BrowserWindowController) {
    const tab = this.getTab(id);
    if (!tab || target.ctx !== this.ctx || target === this) return;
    const url = tab.wc?.getURL() || tab.url;
    this.closeTab(id);
    target.createTab(url);
    target.win.focus();
  }

  duplicateTab(id: number) {
    const tab = this.getTab(id);
    if (!tab) return;
    const dup = this.createTab(undefined, { index: this.tabs.indexOf(tab) + 1, groupId: tab.groupId });
    const h = tab.getSavedHistory();
    if (h?.entries.length) void dup.wc?.navigationHistory.restore({ entries: h.entries, index: h.index }).catch(() => dup.load(tab.url));
    else dup.load(tab.url);
  }

  setPinned(id: number, pinned: boolean) {
    const tab = this.getTab(id);
    if (!tab) return;
    tab.pinned = pinned;
    // Las fijadas se ordenan al principio.
    this.tabs.sort((a, b) => Number(b.pinned) - Number(a.pinned));
    this.scheduleState();
    this.persistSoon();
  }

  setMuted(id: number, muted: boolean) {
    const tab = this.getTab(id);
    if (!tab) return;
    tab.muted = muted;
    tab.wc?.setAudioMuted(muted);
    this.scheduleState();
  }

  // ---------------- Grupos ----------------
  createGroup(tabIds: number[], name = 'Grupo', color = '#6c8cff'): TabGroup {
    const g: TabGroup = { id: randomUUID(), name, color, collapsed: false };
    this.groups.push(g);
    for (const id of tabIds) {
      const t = this.getTab(id);
      if (t) t.groupId = g.id;
    }
    // Agrupa visualmente: mueve las pestañas del grupo juntas tras la primera.
    const members = this.tabs.filter((t) => t.groupId === g.id);
    if (members.length > 1) {
      const first = this.tabs.indexOf(members[0]);
      this.tabs = this.tabs.filter((t) => t.groupId !== g.id);
      this.tabs.splice(Math.min(first, this.tabs.length), 0, ...members);
    }
    this.scheduleState();
    this.persistSoon();
    return g;
  }

  updateGroup(id: string, patch: Partial<Omit<TabGroup, 'id'>>) {
    const g = this.groups.find((x) => x.id === id);
    if (!g) return;
    Object.assign(g, patch);
    if (patch.collapsed && this.activeTab?.groupId === id) {
      const outside = this.tabs.find((t) => t.groupId !== id);
      if (outside) this.activate(outside.id);
    }
    this.scheduleState();
    this.persistSoon();
  }

  setTabGroup(tabId: number, groupId: string | null) {
    const t = this.getTab(tabId);
    if (!t) return;
    t.groupId = groupId;
    if (groupId) {
      const last = [...this.tabs].reverse().find((x) => x.groupId === groupId && x !== t);
      if (last) this.moveTab(t.id, this.tabs.indexOf(last) + (this.tabs.indexOf(t) > this.tabs.indexOf(last) ? 1 : 0));
    }
    this.groups = this.groups.filter((g) => this.tabs.some((x) => x.groupId === g.id));
    this.scheduleState();
    this.persistSoon();
  }

  ungroup(id: string) {
    for (const t of this.tabs) if (t.groupId === id) t.groupId = null;
    this.groups = this.groups.filter((g) => g.id !== id);
    this.scheduleState();
    this.persistSoon();
  }

  closeGroup(id: string) {
    for (const t of this.tabs.filter((x) => x.groupId === id)) this.closeTab(t.id);
    this.groups = this.groups.filter((g) => g.id !== id);
    this.scheduleState();
  }

  // ---------------- Pantalla dividida ----------------
  setSplit(enabled: boolean, rightId?: number, ratio?: number) {
    const active = this.activeTab;
    if (!enabled || !active) {
      this.split = { enabled: false, leftId: null, rightId: null, ratio: this.split.ratio };
    } else {
      let right = this.getTab(rightId);
      if (!right || right === active) {
        right = this.tabs.find((t) => t !== active && !t.suspended) ?? this.tabs.find((t) => t !== active) ?? null;
      }
      if (!right) right = this.createTab(NEWTAB_URL, { active: false });
      if (right.suspended) right.wake();
      this.split = { enabled: true, leftId: active.id, rightId: right.id, ratio: ratio ?? this.split.ratio };
    }
    this.layout();
    this.scheduleState();
  }

  setSplitRatio(ratio: number) {
    this.split.ratio = Math.max(0.2, Math.min(0.8, ratio));
    this.layout();
  }

  // ---------------- Diseño ----------------
  setLayoutBounds(content: Rectangle, devtools: Rectangle | null, devtoolsTabId: number | null) {
    const r = (x: Rectangle) => ({ x: Math.round(x.x), y: Math.round(x.y), width: Math.max(0, Math.round(x.width)), height: Math.max(0, Math.round(x.height)) });
    this.contentBounds = r(content);
    this.devtoolsBounds = devtools ? r(devtools) : null;
    this.devtoolsTabId = devtoolsTabId;
    this.layout();
  }

  async setOverlay(on: boolean): Promise<string | null> {
    if (on === this.overlay) return null;
    let image: string | null = null;
    if (on) {
      const tab = this.activeTab;
      const wc = tab?.wc;
      if (wc && tab && !tab.error && !tab.crashed) {
        try {
          image = (await wc.capturePage()).toDataURL();
        } catch {
          image = null;
        }
      }
    }
    this.overlay = on;
    this.layout();
    return image;
  }

  layout() {
    if (this.win.isDestroyed()) return;
    const visible = new Set<number>();
    const active = this.activeTab;
    const full = this.htmlFullscreen;
    if (active && !this.overlay) {
      if (full) {
        const [w, h] = this.win.getContentSize();
        if (active.wc && !active.error && !active.crashed) {
          active.view!.setBounds({ x: 0, y: 0, width: w, height: h });
          visible.add(active.id);
        }
      } else if (this.split.enabled && (active.id === this.split.leftId || active.id === this.split.rightId)) {
        const left = this.getTab(this.split.leftId);
        const right = this.getTab(this.split.rightId);
        const c = this.contentBounds;
        const gap = 6;
        const lw = Math.round((c.width - gap) * this.split.ratio);
        if (left?.view && !left.error && !left.crashed) {
          left.view.setBounds({ x: c.x, y: c.y, width: lw, height: c.height });
          visible.add(left.id);
        }
        if (right?.view && !right.error && !right.crashed) {
          right.view.setBounds({ x: c.x + lw + gap, y: c.y, width: c.width - lw - gap, height: c.height });
          visible.add(right.id);
        }
      } else if (active.view && !active.error && !active.crashed) {
        active.view.setBounds(this.contentBounds);
        visible.add(active.id);
      }
    }
    for (const t of this.tabs) {
      if (!t.view) continue;
      const show = visible.has(t.id);
      t.view.setVisible(show);
      if (t.wc) t.wc.setBackgroundThrottling(!show);
      const dv = t.devtools;
      if (dv) {
        const showDev = !this.overlay && !full && this.devtoolsBounds !== null && this.devtoolsTabId === t.id;
        if (showDev) dv.setBounds(this.devtoolsBounds!);
        dv.setVisible(showDev);
      }
    }
  }

  setHtmlFullscreen(on: boolean) {
    this.htmlFullscreen = on;
    if (on && !this.win.isFullScreen()) this.win.setFullScreen(true);
    if (!on && this.win.isFullScreen()) this.win.setFullScreen(false);
    this.layout();
    this.scheduleState();
  }

  toggleFullscreen() {
    if (this.htmlFullscreen) {
      this.activeTab?.wc?.executeJavaScript('document.exitFullscreen && document.exitFullscreen()', true).catch(() => undefined);
      this.setHtmlFullscreen(false);
      return;
    }
    this.win.setFullScreen(!this.win.isFullScreen());
  }

  // ---------------- Zoom ----------------
  zoom(tab: Tab | null, dir: -1 | 0 | 1) {
    const wc = tab?.wc;
    if (!wc) return;
    if (dir === 0) wc.setZoomFactor(1);
    else {
      const cur = wc.getZoomFactor();
      const next = dir > 0 ? ZOOM_STEPS.find((z) => z > cur + 0.001) : [...ZOOM_STEPS].reverse().find((z) => z < cur - 0.001);
      if (next) wc.setZoomFactor(next);
    }
    this.scheduleState();
  }

  // ---------------- Atajos ----------------
  handleInput(e: Electron.Event, input: Input) {
    if (input.type !== 'keyDown') return;
    const action = matchShortcut(this.ctx.settings.shortcuts, input, process.platform === 'darwin');
    if (!action) {
      if (input.key === 'Escape' && this.htmlFullscreen) {
        this.toggleFullscreen();
        e.preventDefault();
      }
      return;
    }
    e.preventDefault();
    this.runAction(action);
  }

  runAction(action: string) {
    const tab = this.activeTab;
    const wc = tab?.wc;
    if (UI_ACTIONS.has(action)) {
      this.sendUi('ui:action', action);
      return;
    }
    const sel = /^selectTab(\d)$/.exec(action);
    if (sel) {
      const n = Number(sel[1]);
      const t = n === 9 ? this.tabs[this.tabs.length - 1] : this.tabs[n - 1];
      if (t) this.activate(t.id);
      return;
    }
    switch (action) {
      case 'newTab':
        this.createTab(NEWTAB_URL);
        this.sendUi('ui:action', 'focusAddress');
        break;
      case 'closeTab':
        if (tab) this.closeTab(tab.id);
        break;
      case 'reopenClosedTab':
        this.reopenClosedTab();
        break;
      case 'nextTab':
      case 'prevTab': {
        if (!tab || this.tabs.length < 2) break;
        const visibleTabs = this.tabs.filter((t) => !t.groupId || !this.groups.find((g) => g.id === t.groupId)?.collapsed || t === tab);
        const i = visibleTabs.indexOf(tab);
        const next = visibleTabs[(i + (action === 'nextTab' ? 1 : -1) + visibleTabs.length) % visibleTabs.length];
        this.activate(next.id);
        break;
      }
      case 'newWindow':
        void import('./main-actions').then((m) => m.openWindow(this.ctx.isPrivate ? null : this.ctx.id));
        break;
      case 'privateWindow':
        void import('./main-actions').then((m) => m.openPrivateWindow(this.ctx));
        break;
      case 'reload':
        if (tab?.error || tab?.crashed) {
          tab.error = null;
          tab.crashed = false;
          this.layout();
          if (tab.wc) void tab.wc.loadURL(tab.url).catch(() => undefined);
        } else wc?.reload();
        break;
      case 'hardReload':
        wc?.reloadIgnoringCache();
        break;
      case 'back':
        if (wc?.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
        break;
      case 'forward':
        if (wc?.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
        break;
      case 'zoomIn':
        this.zoom(tab, 1);
        break;
      case 'zoomOut':
        this.zoom(tab, -1);
        break;
      case 'zoomReset':
        this.zoom(tab, 0);
        break;
      case 'fullscreen':
        this.toggleFullscreen();
        break;
      case 'devtools':
        if (wc) wc.isDevToolsOpened() && !tab?.devtools ? wc.closeDevTools() : (tab?.closeDevtools(), wc.openDevTools({ mode: 'detach' }));
        break;
      case 'history':
        this.openInternal('history');
        break;
      case 'bookmarks':
        this.openInternal('bookmarks');
        break;
      case 'downloads':
        this.openInternal('downloads');
        break;
      case 'settings':
        this.openInternal('settings');
        break;
      case 'controlCenter':
        this.openInternal('control');
        break;
      case 'research':
        this.openInternal('research');
        break;
      case 'splitView':
        this.setSplit(!this.split.enabled);
        break;
      case 'print':
        wc?.print({}, () => undefined);
        break;
      case 'viewSource':
        if (tab && /^https?:/.test(tab.url)) this.createTab(`view-source:${tab.url}`, { openerId: tab.id });
        break;
      case 'pinTab':
        if (tab) this.setPinned(tab.id, !tab.pinned);
        break;
      case 'duplicateTab':
        if (tab) this.duplicateTab(tab.id);
        break;
      case 'muteTab':
        if (tab) this.setMuted(tab.id, !tab.muted);
        break;
    }
  }

  /** Abre (o enfoca si ya existe) una página interna. */
  openInternal(page: string, query = '') {
    if (!INTERNAL_PAGES.includes(page)) return;
    const url = `nexus://${page}/${query}`;
    const existing = this.tabs.find((t) => t.url.startsWith(`nexus://${page}/`));
    if (existing && !query) {
      this.activate(existing.id);
      return;
    }
    if (existing) {
      existing.load(url);
      this.activate(existing.id);
      return;
    }
    const tab = this.activeTab;
    if (tab && tab.url.startsWith('nexus://newtab') && !tab.loading) {
      tab.load(url);
      return;
    }
    this.createTab(url);
  }

  // ---------------- Menú contextual ----------------
  showContextMenu(tab: Tab, p: Electron.ContextMenuParams) {
    const wc = tab.wc;
    if (!wc) return;
    const s = this.ctx.settings;
    const engine = getEngine(s);
    const items: Electron.MenuItemConstructorOptions[] = [];
    const sel = p.selectionText.trim();
    if (p.linkURL) {
      items.push(
        { label: 'Abrir enlace en una pestaña nueva', click: () => this.createTab(p.linkURL, { active: false, openerId: tab.id }) },
        { label: 'Abrir enlace en pantalla dividida', click: () => {
          const t = this.createTab(p.linkURL, { active: false, openerId: tab.id });
          this.setSplit(true, t.id);
        } },
        { label: 'Abrir enlace en ventana privada', click: () => void import('./main-actions').then((m) => m.openPrivateWindow(this.ctx, p.linkURL)) },
        { label: 'Copiar dirección del enlace', click: () => clipboard.writeText(p.linkURL) },
        { label: 'Guardar enlace como…', click: () => wc.downloadURL(p.linkURL) },
        { type: 'separator' },
      );
    }
    if (p.mediaType === 'image' && p.srcURL) {
      items.push(
        { label: 'Abrir imagen en una pestaña nueva', click: () => this.createTab(p.srcURL, { active: false, openerId: tab.id }) },
        { label: 'Guardar imagen como…', click: () => wc.downloadURL(p.srcURL) },
        { label: 'Copiar imagen', click: () => wc.copyImageAt(p.x, p.y) },
        { label: 'Copiar dirección de la imagen', click: () => clipboard.writeText(p.srcURL) },
        { type: 'separator' },
      );
    }
    if (p.isEditable) {
      items.push(
        { label: 'Deshacer', role: 'undo', enabled: p.editFlags.canUndo },
        { label: 'Rehacer', role: 'redo', enabled: p.editFlags.canRedo },
        { type: 'separator' },
        { label: 'Cortar', role: 'cut', enabled: p.editFlags.canCut },
        { label: 'Copiar', role: 'copy', enabled: p.editFlags.canCopy },
        { label: 'Pegar', role: 'paste', enabled: p.editFlags.canPaste },
        { label: 'Seleccionar todo', role: 'selectAll' },
      );
      if (p.misspelledWord && p.dictionarySuggestions.length) {
        items.unshift(...p.dictionarySuggestions.slice(0, 5).map((w) => ({ label: w, click: () => wc.replaceMisspelling(w) })), { type: 'separator' });
      }
      items.push({ type: 'separator' });
    } else if (sel) {
      const short = sel.length > 30 ? `${sel.slice(0, 30)}…` : sel;
      items.push(
        { label: 'Copiar', role: 'copy' },
        { label: `Buscar «${short}» con ${engine.name}`, click: () => this.createTab(buildSearchUrl(engine.url, sel), { openerId: tab.id }) },
      );
      if (s.aiEnabled) {
        items.push(
          { label: 'Preguntar a la IA sobre la selección', click: () => this.sendUi('ai:prefill', { prompt: `Explica lo siguiente:\n\n"${sel.slice(0, 4000)}"`, autoSend: false }) },
          { label: 'Traducir selección con IA', click: () => this.sendUi('ai:prefill', { prompt: `Traduce al idioma ${s.translateTarget} el siguiente texto:\n\n"${sel.slice(0, 6000)}"`, autoSend: false }) },
        );
      }
      items.push({ type: 'separator' });
    }
    if (!p.linkURL && !sel && !p.isEditable && p.mediaType === 'none') {
      items.push(
        { label: 'Atrás', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
        { label: 'Adelante', enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() },
        { label: 'Recargar', click: () => wc.reload() },
        { type: 'separator' },
        { label: 'Guardar página como…', click: () => void this.savePage(tab) },
        { label: 'Imprimir…', click: () => wc.print({}, () => undefined) },
        { label: 'Traducir página', click: () => this.translatePage(tab) },
        { type: 'separator' },
        { label: 'Ver código fuente', enabled: /^https?:/.test(tab.url), click: () => this.createTab(`view-source:${tab.url}`, { openerId: tab.id }) },
      );
    }
    if (s.techModeEnabled) {
      items.push({ label: 'Inspeccionar', click: () => {
        this.sendUi('ui:openTech', { section: 'inspector' });
        setTimeout(() => wc.inspectElement(p.x, p.y), 250);
      } });
    }
    while (items.length && items[items.length - 1].type === 'separator') items.pop();
    if (items.length) Menu.buildFromTemplate(items).popup({ window: this.win });
  }

  async savePage(tab: Tab) {
    const wc = tab.wc;
    if (!wc) return;
    const name = (tab.title || 'pagina').replace(/[\\/:*?"<>|]/g, '_').slice(0, 100);
    const r = await dialog.showSaveDialog(this.win, {
      defaultPath: `${name}.html`,
      filters: [{ name: 'Página web completa', extensions: ['html'] }, { name: 'MHTML', extensions: ['mhtml'] }],
    });
    if (r.canceled || !r.filePath) return;
    await wc.savePage(r.filePath, r.filePath.endsWith('.mhtml') ? 'MHTML' : 'HTMLComplete').catch((e) => dialog.showErrorBox('Error al guardar', String(e)));
  }

  /** Traducción completa mediante el servicio web de Google Translate (envía la URL a Google). */
  translatePage(tab: Tab) {
    if (!/^https?:/.test(tab.url)) return;
    const target = this.ctx.settings.translateTarget || 'es';
    tab.load(`https://translate.google.com/translate?sl=auto&tl=${encodeURIComponent(target)}&u=${encodeURIComponent(tab.url)}`);
  }

  // ---------------- Sesión ----------------
  serialize(): SavedWindow {
    const isMax = this.win.isMaximized();
    return {
      bounds: isMax ? this.win.getNormalBounds() : this.win.getBounds(),
      maximized: isMax,
      activeIndex: Math.max(0, this.tabs.findIndex((t) => t.id === this.activeId)),
      groups: this.groups,
      tabs: this.tabs
        .filter((t) => !/^(view-source:|nexus:\/\/blocked)/.test(t.url))
        .map((t) => ({ url: t.wc?.getURL() || t.url, title: t.title, favicon: t.favicon, pinned: t.pinned, groupId: t.groupId, history: t.getSavedHistory() })),
    };
  }

  private persistTimer: NodeJS.Timeout | null = null;
  persistSoon() {
    if (this.ctx.isPrivate || this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persistNow();
    }, 1500);
  }

  persistNow() {
    if (this.ctx.isPrivate) return;
    const wins = windowsOf(this.ctx).filter((w) => !w.win.isDestroyed());
    if (!wins.length) return;
    try {
      this.ctx.store.saveSession({ windows: wins.map((w) => w.serialize()), savedAt: Date.now() });
    } catch (e) {
      console.error('[session]', e);
    }
  }
}

export function openExternal(url: string) {
  if (/^(https?|mailto):/.test(url)) void shell.openExternal(url);
}

export { broadcast };
