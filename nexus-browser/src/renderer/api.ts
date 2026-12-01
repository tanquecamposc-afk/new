// Acceso tipado a la API del proceso principal expuesta por el preload.
import { useEffect, useState } from 'react';
import type { Settings, WindowState } from '../shared/types';

interface NexusBridge {
  invoke: <T = unknown>(channel: string, ...args: unknown[]) => Promise<T>;
  on: (channel: string, cb: (payload: unknown) => void) => () => void;
  platform: string;
}

declare global {
  interface Window {
    nexus: NexusBridge;
  }
}

const bridge: NexusBridge = window.nexus ?? {
  invoke: async () => {
    throw new Error('API de NEXUS no disponible');
  },
  on: () => () => undefined,
  platform: 'unknown',
};

export const api = {
  invoke: <T = unknown>(channel: string, ...args: unknown[]) => bridge.invoke(channel, ...args) as Promise<T>,
  on: <T = unknown>(channel: string, cb: (payload: T) => void) => bridge.on(channel, cb as (p: unknown) => void),
  platform: bridge.platform,
};

/** Suscripción a un evento del proceso principal durante la vida del componente. */
export function useEvent<T>(channel: string, cb: (payload: T) => void, deps: unknown[] = []) {
  useEffect(() => api.on<T>(channel, cb), deps); // eslint-disable-line react-hooks/exhaustive-deps
}

export function useSettings(): [Settings | null, (patch: Partial<Settings>) => Promise<void>] {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    void api.invoke<Settings>('settings:get').then(setSettings);
    return api.on<Settings>('settings:changed', setSettings);
  }, []);
  const update = async (patch: Partial<Settings>) => {
    const next = await api.invoke<Settings>('settings:set', patch);
    setSettings(next);
  };
  return [settings, update];
}

export function useWindowState(): WindowState | null {
  const [state, setState] = useState<WindowState | null>(null);
  useEffect(() => {
    void api.invoke<WindowState>('state:get').then(setState);
    return api.on<WindowState>('state', setState);
  }, []);
  return state;
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
  return `${(n / 1073741824).toFixed(2)} GB`;
}

export function timeAgo(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'hace un momento';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return new Date(ts).toLocaleDateString('es');
}

export function faviconFor(url: string, favicon?: string): string {
  if (favicon) return favicon;
  return '';
}
