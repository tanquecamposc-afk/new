// Atajos de teclado configurables. Formato: "Ctrl+Shift+T" (Ctrl = Cmd en macOS).

export const SHORTCUT_LABELS: Record<string, string> = {
  newTab: 'Nueva pestaña',
  closeTab: 'Cerrar pestaña',
  reopenClosedTab: 'Reabrir pestaña cerrada',
  nextTab: 'Pestaña siguiente',
  prevTab: 'Pestaña anterior',
  newWindow: 'Nueva ventana',
  privateWindow: 'Nueva ventana privada',
  focusAddress: 'Ir a la barra de direcciones',
  reload: 'Recargar',
  hardReload: 'Recargar sin caché',
  back: 'Atrás',
  forward: 'Adelante',
  find: 'Buscar en la página',
  zoomIn: 'Acercar',
  zoomOut: 'Alejar',
  zoomReset: 'Restablecer zoom',
  fullscreen: 'Pantalla completa',
  devtools: 'Herramientas de Chromium (DevTools)',
  techMode: 'Developer & Technical Mode',
  history: 'Historial',
  bookmarks: 'Marcadores',
  bookmarkPage: 'Añadir a marcadores',
  downloads: 'Descargas',
  settings: 'Configuración',
  controlCenter: 'Centro de control',
  aiAssistant: 'Asistente de IA',
  commandPalette: 'Paleta de comandos',
  splitView: 'Pantalla dividida',
  toggleSidebar: 'Mostrar/ocultar barra lateral',
  print: 'Imprimir',
  viewSource: 'Ver código fuente',
  research: 'Modo investigación',
  pinTab: 'Fijar/desfijar pestaña',
  duplicateTab: 'Duplicar pestaña',
  muteTab: 'Silenciar pestaña',
};

export const DEFAULT_SHORTCUTS: Record<string, string> = {
  newTab: 'Ctrl+T',
  closeTab: 'Ctrl+W',
  reopenClosedTab: 'Ctrl+Shift+T',
  nextTab: 'Ctrl+Tab',
  prevTab: 'Ctrl+Shift+Tab',
  newWindow: 'Ctrl+N',
  privateWindow: 'Ctrl+Shift+N',
  focusAddress: 'Ctrl+L',
  reload: 'Ctrl+R',
  hardReload: 'Ctrl+Shift+R',
  back: 'Alt+Left',
  forward: 'Alt+Right',
  find: 'Ctrl+F',
  zoomIn: 'Ctrl+=',
  zoomOut: 'Ctrl+-',
  zoomReset: 'Ctrl+0',
  fullscreen: 'F11',
  devtools: 'F12',
  techMode: 'Ctrl+Shift+D',
  history: 'Ctrl+H',
  bookmarks: 'Ctrl+Shift+O',
  bookmarkPage: 'Ctrl+D',
  downloads: 'Ctrl+J',
  settings: 'Ctrl+,',
  controlCenter: 'Shift+Escape',
  aiAssistant: 'Alt+A',
  commandPalette: 'Ctrl+K',
  splitView: 'Ctrl+Shift+Y',
  toggleSidebar: 'Ctrl+Shift+B',
  print: 'Ctrl+P',
  viewSource: 'Ctrl+U',
  research: 'Ctrl+Shift+E',
  pinTab: 'Ctrl+Shift+P',
  duplicateTab: 'Ctrl+Shift+K',
  muteTab: 'Ctrl+M',
};

export interface KeyLike {
  key: string;
  control?: boolean;
  meta?: boolean;
  shift?: boolean;
  alt?: boolean;
}

const KEY_ALIASES: Record<string, string> = {
  arrowleft: 'Left', arrowright: 'Right', arrowup: 'Up', arrowdown: 'Down',
  escape: 'Escape', esc: 'Escape', ' ': 'Space', '+': '=', plus: '=',
};

export function normalizeKey(key: string): string {
  const k = key.toLowerCase();
  if (KEY_ALIASES[k]) return KEY_ALIASES[k];
  if (/^f\d{1,2}$/.test(k)) return k.toUpperCase();
  if (k.length === 1) return k.toUpperCase();
  return k.charAt(0).toUpperCase() + k.slice(1);
}

/** Convierte un evento de teclado en el formato canónico "Ctrl+Shift+X". */
export function eventToAccelerator(e: KeyLike, isMac = false): string | null {
  const key = normalizeKey(e.key);
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(key)) return null;
  const parts: string[] = [];
  const ctrl = isMac ? e.meta : e.control;
  if (ctrl) parts.push('Ctrl');
  if (e.alt) parts.push('Alt');
  if (e.shift) parts.push('Shift');
  parts.push(key);
  return parts.join('+');
}

export function canonicalAccelerator(acc: string): string {
  const parts = acc.split('+').map((p) => p.trim()).filter(Boolean);
  let key = parts.pop() ?? '';
  if (key === '') key = '=';
  const mods = new Set(parts.map((p) => p.toLowerCase()));
  const out: string[] = [];
  if (mods.has('ctrl') || mods.has('control') || mods.has('cmd') || mods.has('cmdorctrl') || mods.has('commandorcontrol')) out.push('Ctrl');
  if (mods.has('alt') || mods.has('option')) out.push('Alt');
  if (mods.has('shift')) out.push('Shift');
  out.push(normalizeKey(key));
  return out.join('+');
}

/** Devuelve la acción asociada a una pulsación, o null. */
export function matchShortcut(map: Record<string, string>, e: KeyLike, isMac = false): string | null {
  const acc = eventToAccelerator(e, isMac);
  if (!acc) return null;
  for (const [action, binding] of Object.entries(map)) {
    if (binding && canonicalAccelerator(binding) === acc) return action;
  }
  // Teclas alternativas estándar
  if (acc === 'F5') return 'reload';
  if (acc === 'Ctrl+F5') return 'hardReload';
  if (acc === 'Ctrl+Shift+=') return 'zoomIn';
  if (acc === 'Ctrl+PageDown') return 'nextTab';
  if (acc === 'Ctrl+PageUp') return 'prevTab';
  const m = /^Ctrl\+([1-9])$/.exec(acc);
  if (m) return `selectTab${m[1]}`;
  return null;
}

/** Detecta atajos duplicados. */
export function findConflicts(map: Record<string, string>): string[][] {
  const seen = new Map<string, string[]>();
  for (const [action, binding] of Object.entries(map)) {
    if (!binding) continue;
    const c = canonicalAccelerator(binding);
    seen.set(c, [...(seen.get(c) ?? []), action]);
  }
  return [...seen.values()].filter((a) => a.length > 1);
}
