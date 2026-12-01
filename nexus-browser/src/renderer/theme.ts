// Aplica el tema y las preferencias de apariencia como variables CSS.
import type { Settings, ThemeDefinition } from '../shared/types';
import { BUILTIN_THEMES } from '../shared/defaults';

function prefersDark() {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
}

export function resolveTheme(s: Settings): ThemeDefinition {
  const all = [...BUILTIN_THEMES, ...s.customThemes];
  const chosen = all.find((t) => t.id === s.themeId) ?? BUILTIN_THEMES[0];
  if (s.themeMode === 'system') {
    const dark = prefersDark();
    if (chosen.mode === (dark ? 'dark' : 'light')) return chosen;
    return dark ? BUILTIN_THEMES[0] : BUILTIN_THEMES[1];
  }
  if (chosen.mode === s.themeMode) return chosen;
  return s.themeMode === 'dark' ? BUILTIN_THEMES[0] : BUILTIN_THEMES[1];
}

function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function applyTheme(s: Settings) {
  const t = resolveTheme(s);
  const root = document.documentElement;
  const c = { ...t.colors, accent: s.accentColor || t.colors.accent };
  const vars: Record<string, string> = {
    '--bg': c.bg, '--surface': c.surface, '--surface-2': c.surface2, '--border': c.border,
    '--text': c.text, '--text-dim': c.textDim, '--accent': c.accent, '--accent-2': c.accent2,
    '--danger': c.danger, '--success': c.success, '--warning': c.warning,
    '--accent-rgb': hexToRgb(c.accent).join(','), '--bg-rgb': hexToRgb(c.bg).join(','), '--surface-rgb': hexToRgb(c.surface).join(','),
    '--font': s.fontFamily, '--font-size': `${s.fontSize}px`,
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.dataset.mode = t.mode;
  root.dataset.density = s.uiDensity;
  root.dataset.anim = s.animations && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'on' : 'off';
  root.dataset.glass = s.transparency ? 'on' : 'off';
  root.style.colorScheme = t.mode;
}
