// Tipos compartidos entre el proceso principal y la interfaz.

export type ThemeMode = 'dark' | 'light' | 'system';
export type TabLayout = 'vertical' | 'horizontal';

export interface ThemeDefinition {
  id: string;
  name: string;
  author?: string;
  mode: 'dark' | 'light';
  colors: {
    bg: string;
    surface: string;
    surface2: string;
    border: string;
    text: string;
    textDim: string;
    accent: string;
    accent2: string;
    danger: string;
    success: string;
    warning: string;
  };
}

export interface SearchEngineDef {
  id: string;
  name: string;
  /** Plantilla con %s para la consulta codificada. */
  url: string;
  /** Plantilla de sugerencias (JSON estilo OpenSearch). */
  suggest?: string;
  custom?: boolean;
}

export interface Settings {
  // Apariencia
  themeMode: ThemeMode;
  themeId: string;
  accentColor: string; // '' = usar el del tema
  fontFamily: string;
  fontSize: number;
  uiDensity: 'compact' | 'comfortable';
  tabLayout: TabLayout;
  sidebarPosition: 'left' | 'right';
  sidebarWidth: number;
  showBookmarksBar: boolean;
  transparency: boolean;
  animations: boolean;
  webglBackground: boolean;
  newTabBackground: string; // data URL o URL de imagen; '' = degradado/WebGL
  customThemes: ThemeDefinition[];
  visibleTools: { ai: boolean; devtools: boolean; split: boolean; shield: boolean; downloads: boolean; translate: boolean };

  // Inicio y sesiones
  startup: 'newtab' | 'restore' | 'homepage';
  homepage: string;
  restoreLazy: boolean;
  confirmCloseMultipleTabs: boolean;

  // Búsqueda
  searchEngine: string;
  customEngines: SearchEngineDef[];
  searxngUrl: string;
  searchSuggestions: boolean;

  // Privacidad y seguridad
  adblock: boolean;
  trackerProtection: boolean;
  blockThirdPartyCookies: boolean;
  sendDoNotTrack: boolean;
  sendGPC: boolean;
  httpsUpgrade: boolean;
  maliciousSiteProtection: boolean;
  dangerousDownloadWarning: boolean;
  shieldExceptions: string[]; // hosts donde el bloqueador está desactivado
  dohMode: 'off' | 'automatic' | 'secure';
  dohProvider: 'cloudflare' | 'google' | 'quad9' | 'mullvad' | 'custom';
  dohCustomUrl: string;
  proxyMode: 'system' | 'direct' | 'fixed' | 'pac';
  proxyRules: string;
  proxyBypass: string;
  proxyPacUrl: string;
  clearOnExit: { history: boolean; cookies: boolean; cache: boolean; downloads: boolean; siteData: boolean };
  historyRetentionDays: number; // 0 = sin límite

  // Rendimiento
  tabSuspension: boolean;
  suspendAfterMinutes: number;
  hardwareAcceleration: boolean;
  memorySaverThresholdMB: number;

  // Descargas
  downloadDir: string; // '' = carpeta del sistema
  askWhereToSave: boolean;

  // IA
  aiEnabled: boolean;
  aiProvider: 'anthropic' | 'openai' | 'ollama';
  aiModel: string;
  aiBaseUrl: string;
  aiEffort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  aiConsent: 'ask' | 'session' | 'always';
  aiLanguage: string;

  // Técnico
  techModeEnabled: boolean;
  terminalEnabled: boolean;

  // Atajos (acción -> acelerador)
  shortcuts: Record<string, string>;

  // Traducción
  translateTarget: string;
}

export type SecurityState = 'secure' | 'insecure' | 'internal' | 'cert-error' | 'blocked' | 'unknown';

export interface TabInfo {
  id: number;
  url: string;
  title: string;
  favicon: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  pinned: boolean;
  muted: boolean;
  audible: boolean;
  groupId: string | null;
  suspended: boolean;
  crashed: boolean;
  unresponsive: boolean;
  zoom: number;
  security: SecurityState;
  blocked: number;
  error: null | { code: number; description: string; url: string; kind: 'cert' | 'network' | 'blocked' | 'https-only' };
  lastActive: number;
}

export interface TabGroup {
  id: string;
  name: string;
  color: string;
  collapsed: boolean;
}

export interface WindowState {
  windowId: number;
  profileId: string;
  profileName: string;
  isPrivate: boolean;
  activeTabId: number | null;
  tabs: TabInfo[];
  groups: TabGroup[];
  split: { enabled: boolean; leftId: number | null; rightId: number | null; ratio: number };
  fullscreen: boolean;
  htmlFullscreen: boolean;
  maximized: boolean;
  platform: string;
}

export interface HistoryEntry {
  id: number;
  url: string;
  title: string;
  visitedAt: number;
  visitCount: number;
}

export interface Bookmark {
  id: number;
  parentId: number | null;
  title: string;
  url: string | null; // null = carpeta
  position: number;
  createdAt: number;
}

export interface DownloadItemInfo {
  id: string;
  url: string;
  filename: string;
  savePath: string;
  totalBytes: number;
  receivedBytes: number;
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted' | 'paused' | 'awaiting-confirmation';
  startedAt: number;
  danger: string | null;
  mime: string;
}

export interface Suggestion {
  type: 'history' | 'bookmark' | 'search' | 'url' | 'tab' | 'command';
  title: string;
  url: string;
  detail?: string;
  tabId?: number;
}

export interface NetworkEntry {
  id: string;
  tabId: number;
  url: string;
  method: string;
  type: string;
  status: number;
  statusText: string;
  mimeType: string;
  remoteIp: string;
  protocol: string;
  fromCache: boolean;
  startedAt: number; // epoch ms
  duration: number; // ms
  encodedSize: number;
  requestHeaders: Record<string, string>;
  responseHeaders: Record<string, string>;
  timing: null | { dns: number; connect: number; ssl: number; send: number; wait: number; receive: number; blocked: number };
  postData?: string;
  error?: string;
  blocked?: boolean;
  securityDetails?: CertificateDetails | null;
}

export interface CertificateDetails {
  subject: string;
  issuer: string;
  validFrom: number; // epoch s
  validTo: number;
  protocol?: string;
  cipher?: string;
  keyExchange?: string;
  sanList?: string[];
  fingerprint?: string;
  serialNumber?: string;
  certificateTransparency?: string;
}

export interface PermissionRequest {
  id: string;
  tabId: number;
  origin: string;
  permission: string;
}

export interface ProcessMetric {
  pid: number;
  type: string;
  name: string;
  cpu: number; // %
  memoryMB: number;
  tabIds: number[];
  tabTitles: string[];
}

export interface AIMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ResearchResult {
  source: string;
  title: string;
  url: string;
  snippet: string;
  date?: string;
  authors?: string;
}

export interface Profile {
  id: string;
  name: string;
  color: string;
  createdAt: number;
}
