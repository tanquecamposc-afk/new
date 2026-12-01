// Registro global de ventanas y perfiles (evita dependencias circulares entre módulos).
import type { WebContents } from 'electron';
import type { BrowserWindowController, Tab } from './window';
import type { ProfileContext } from './profile';

export const registry = {
  windows: new Set<BrowserWindowController>(),
  contexts: new Map<string, ProfileContext>(),
  quitting: false,
};

export function windowsOf(ctx: ProfileContext): BrowserWindowController[] {
  return [...registry.windows].filter((w) => w.ctx === ctx);
}

export function findTabByWebContents(wc: WebContents | null | undefined): { win: BrowserWindowController; tab: Tab } | null {
  if (!wc) return null;
  for (const win of registry.windows) {
    const tab = win.tabs.find((t) => t.wc?.id === wc.id);
    if (tab) return { win, tab };
  }
  return null;
}

export function findTabByWebContentsId(id: number | undefined): { win: BrowserWindowController; tab: Tab } | null {
  if (id === undefined) return null;
  for (const win of registry.windows) {
    const tab = win.tabs.find((t) => t.wc?.id === id);
    if (tab) return { win, tab };
  }
  return null;
}

export function findWindowByUi(wc: WebContents): BrowserWindowController | null {
  for (const win of registry.windows) if (win.win.webContents.id === wc.id) return win;
  return null;
}

/** Envía un evento a la interfaz de todas las ventanas (opcionalmente solo las de un perfil). */
export function broadcast(channel: string, payload: unknown, ctx?: ProfileContext) {
  for (const w of registry.windows) {
    if (ctx && w.ctx !== ctx) continue;
    w.sendUi(channel, payload);
    // Las páginas internas abiertas (nexus://) también escuchan algunos eventos.
    for (const t of w.tabs) {
      if (t.wc && !t.wc.isDestroyed() && t.wc.getURL().startsWith('nexus://')) t.wc.send(channel, payload);
    }
  }
}
