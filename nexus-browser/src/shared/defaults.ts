import type { Settings, ThemeDefinition } from './types';
import { DEFAULT_SHORTCUTS } from './shortcuts';

export const BUILTIN_THEMES: ThemeDefinition[] = [
  {
    id: 'nexus-dark',
    name: 'Nexus Noche',
    mode: 'dark',
    colors: {
      bg: '#0b0d12', surface: '#12151c', surface2: '#1a1e28', border: '#262b38',
      text: '#e8ebf2', textDim: '#8b93a7', accent: '#6c8cff', accent2: '#2fd4c4',
      danger: '#ff5d6c', success: '#3ddc97', warning: '#ffb547',
    },
  },
  {
    id: 'nexus-light',
    name: 'Nexus Día',
    mode: 'light',
    colors: {
      bg: '#eef0f5', surface: '#ffffff', surface2: '#f4f5f9', border: '#dde0e8',
      text: '#161a23', textDim: '#5d6577', accent: '#3d5afe', accent2: '#00a99a',
      danger: '#d92d3f', success: '#11935c', warning: '#b86e00',
    },
  },
  {
    id: 'aurora',
    name: 'Aurora',
    mode: 'dark',
    colors: {
      bg: '#071214', surface: '#0d1c1f', surface2: '#132a2e', border: '#1f3b40',
      text: '#e3f6f3', textDim: '#86aaa5', accent: '#34e2b0', accent2: '#a78bfa',
      danger: '#ff6b81', success: '#34e2b0', warning: '#f8c053',
    },
  },
  {
    id: 'ember',
    name: 'Ember',
    mode: 'dark',
    colors: {
      bg: '#120c0b', surface: '#1b1311', surface2: '#251a17', border: '#3a2924',
      text: '#f6e9e4', textDim: '#b0958c', accent: '#ff7a45', accent2: '#ffc857',
      danger: '#ff4d5e', success: '#5ad39a', warning: '#ffc857',
    },
  },
  {
    id: 'graphite',
    name: 'Grafito',
    mode: 'dark',
    colors: {
      bg: '#101010', surface: '#171717', surface2: '#1f1f1f', border: '#2c2c2c',
      text: '#ededed', textDim: '#9a9a9a', accent: '#e4e4e7', accent2: '#a1a1aa',
      danger: '#f87171', success: '#4ade80', warning: '#facc15',
    },
  },
  {
    id: 'paper',
    name: 'Papel',
    mode: 'light',
    colors: {
      bg: '#f3efe6', surface: '#fffdf8', surface2: '#f8f4ea', border: '#e3dccb',
      text: '#2a241a', textDim: '#6f6656', accent: '#b4532a', accent2: '#3f7d6b',
      danger: '#c0392b', success: '#2e7d4f', warning: '#a86b00',
    },
  },
];

export const DEFAULT_SETTINGS: Settings = {
  themeMode: 'dark',
  themeId: 'nexus-dark',
  accentColor: '',
  fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif',
  fontSize: 13,
  uiDensity: 'comfortable',
  tabLayout: 'vertical',
  sidebarPosition: 'left',
  sidebarWidth: 260,
  showBookmarksBar: false,
  transparency: true,
  animations: true,
  webglBackground: true,
  newTabBackground: '',
  customThemes: [],
  visibleTools: { ai: true, devtools: true, split: true, shield: true, downloads: true, translate: true },

  startup: 'restore',
  homepage: 'nexus://newtab',
  restoreLazy: true,
  confirmCloseMultipleTabs: true,

  searchEngine: 'duckduckgo',
  customEngines: [],
  searxngUrl: 'https://searx.be',
  searchSuggestions: true,

  adblock: true,
  trackerProtection: true,
  blockThirdPartyCookies: true,
  sendDoNotTrack: true,
  sendGPC: true,
  httpsUpgrade: true,
  maliciousSiteProtection: true,
  dangerousDownloadWarning: true,
  shieldExceptions: [],
  dohMode: 'automatic',
  dohProvider: 'cloudflare',
  dohCustomUrl: '',
  proxyMode: 'system',
  proxyRules: '',
  proxyBypass: '<local>',
  proxyPacUrl: '',
  clearOnExit: { history: false, cookies: false, cache: false, downloads: false, siteData: false },
  historyRetentionDays: 90,

  tabSuspension: true,
  suspendAfterMinutes: 30,
  hardwareAcceleration: true,
  memorySaverThresholdMB: 0,

  downloadDir: '',
  askWhereToSave: false,

  aiEnabled: true,
  aiProvider: 'anthropic',
  aiModel: 'claude-opus-5-5',
  aiBaseUrl: '',
  aiEffort: 'medium',
  aiConsent: 'ask',
  aiLanguage: 'es',

  techModeEnabled: true,
  terminalEnabled: false,

  shortcuts: { ...DEFAULT_SHORTCUTS },

  translateTarget: 'es',
};

export const DOH_PROVIDERS: Record<string, { name: string; url: string }> = {
  cloudflare: { name: 'Cloudflare (1.1.1.1)', url: 'https://cloudflare-dns.com/dns-query' },
  google: { name: 'Google Public DNS', url: 'https://dns.google/dns-query' },
  quad9: { name: 'Quad9', url: 'https://dns.quad9.net/dns-query' },
  mullvad: { name: 'Mullvad DNS', url: 'https://dns.mullvad.net/dns-query' },
};

export const AI_MODELS: Record<Settings['aiProvider'], string[]> = {
  anthropic: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'],
  openai: ['gpt-5', 'gpt-5-mini'],
  ollama: ['llama3.2', 'qwen2.5', 'mistral', 'gemma3'],
};

/** Mezcla profunda (un nivel de objetos anidados) de ajustes guardados con los valores por defecto. */
export function mergeSettings(saved: Partial<Settings> | null | undefined): Settings {
  const out: Settings = structuredClone(DEFAULT_SETTINGS);
  if (!saved || typeof saved !== 'object') return out;
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const value = (saved as Record<string, unknown>)[key];
    if (value === undefined) continue;
    const def = DEFAULT_SETTINGS[key];
    if (def && typeof def === 'object' && !Array.isArray(def) && value && typeof value === 'object') {
      (out as unknown as Record<string, unknown>)[key] = { ...(def as object), ...(value as object) };
    } else if (typeof value === typeof def || (Array.isArray(def) && Array.isArray(value))) {
      (out as unknown as Record<string, unknown>)[key] = value;
    }
  }
  return out;
}
