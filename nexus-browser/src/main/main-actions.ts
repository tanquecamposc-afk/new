// Perfiles de usuario y apertura de ventanas.
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ProfileContext } from './profile';
import { BrowserWindowController, type SavedWindow } from './window';
import { registry, windowsOf } from './registry';
import type { Profile } from '../shared/types';

const PROFILE_COLORS = ['#6c8cff', '#2fd4c4', '#ff7a45', '#a78bfa', '#3ddc97', '#ff5d6c', '#ffc857'];

function profilesFile() {
  return path.join(app.getPath('userData'), 'profiles.json');
}

export function listProfiles(): Profile[] {
  try {
    const list = JSON.parse(fs.readFileSync(profilesFile(), 'utf8')) as Profile[];
    if (Array.isArray(list) && list.length) return list;
  } catch {
    /* primera ejecución */
  }
  const def: Profile[] = [{ id: 'default', name: 'Personal', color: PROFILE_COLORS[0], createdAt: Date.now() }];
  saveProfiles(def);
  return def;
}

function saveProfiles(list: Profile[]) {
  fs.mkdirSync(path.dirname(profilesFile()), { recursive: true });
  fs.writeFileSync(profilesFile(), JSON.stringify(list, null, 2));
}

export function createProfile(name: string, color?: string): Profile {
  const list = listProfiles();
  const clean = name.trim().slice(0, 40) || `Perfil ${list.length + 1}`;
  const p: Profile = { id: randomUUID().slice(0, 8), name: clean, color: color || PROFILE_COLORS[list.length % PROFILE_COLORS.length], createdAt: Date.now() };
  saveProfiles([...list, p]);
  return p;
}

export function renameProfile(id: string, name: string, color?: string) {
  const list = listProfiles().map((p) => (p.id === id ? { ...p, name: name.trim().slice(0, 40) || p.name, color: color ?? p.color } : p));
  saveProfiles(list);
}

export async function deleteProfile(id: string) {
  if (id === 'default') throw new Error('El perfil principal no se puede eliminar');
  const ctx = registry.contexts.get(id);
  if (ctx) {
    for (const w of windowsOf(ctx)) w.win.destroy();
    await ctx.session.clearStorageData().catch(() => undefined);
    await ctx.dispose();
  }
  saveProfiles(listProfiles().filter((p) => p.id !== id));
  fs.rmSync(path.join(app.getPath('userData'), 'profiles', id), { recursive: true, force: true });
}

export function getContext(profileId: string): ProfileContext {
  const existing = registry.contexts.get(profileId);
  if (existing) return existing;
  const profile = listProfiles().find((p) => p.id === profileId) ?? listProfiles()[0];
  const ctx = new ProfileContext(profile);
  registry.contexts.set(profile.id, ctx);
  return ctx;
}

/** Abre una ventana del perfil indicado (restaurando su sesión si procede y es la primera). */
export function openWindow(profileId: string | null, opts: { url?: string; restore?: boolean } = {}): BrowserWindowController {
  const ctx = getContext(profileId ?? 'default');
  let restore: SavedWindow | null = null;
  const first = windowsOf(ctx).length === 0;
  if (first && opts.restore !== false && ctx.settings.startup === 'restore') {
    const saved = ctx.store.loadSession<{ windows: SavedWindow[] }>();
    if (saved?.windows?.length) {
      // Restaura todas las ventanas guardadas; devuelve la primera.
      const [head, ...rest] = saved.windows;
      for (const w of rest) new BrowserWindowController(ctx, { restore: w });
      restore = head;
    }
  }
  return new BrowserWindowController(ctx, { restore, initialUrl: opts.url });
}

let privateCounter = 0;
export function openPrivateWindow(base: ProfileContext | null, url?: string): BrowserWindowController {
  const baseCtx = base && !base.isPrivate ? base : getContext('default');
  const ctx = new ProfileContext(
    { id: `private-${++privateCounter}`, name: 'Privada', color: '#a78bfa', createdAt: Date.now() },
    { isPrivate: true, baseStore: baseCtx.store },
  );
  registry.contexts.set(ctx.partition, ctx);
  return new BrowserWindowController(ctx, { initialUrl: url });
}
