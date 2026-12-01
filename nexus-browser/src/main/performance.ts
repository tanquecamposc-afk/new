// Rendimiento: suspensión inteligente de pestañas, métricas de procesos y control de recursos.
import { app } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registry } from './registry';
import type { ProcessMetric } from '../shared/types';

export function persistGpuFlag(enabled: boolean) {
  try {
    fs.writeFileSync(path.join(app.getPath('userData'), 'gpu.json'), JSON.stringify({ hardwareAcceleration: enabled }));
  } catch {
    /* noop */
  }
}

/**
 * Suspende pestañas inactivas (no visibles, sin audio, no fijadas) tras N minutos.
 * Si se define un umbral de memoria, suspende las más antiguas cuando se supera.
 */
export function suspendIdleTabs(now = Date.now()) {
  let suspended = 0;
  for (const w of registry.windows) {
    const s = w.ctx.settings;
    if (!s.tabSuspension) continue;
    const limit = s.suspendAfterMinutes * 60000;
    for (const t of w.tabs) {
      if (t.suspended || !t.wc) continue;
      if (t.id === w.activeId || t.id === w.split.leftId || t.id === w.split.rightId) continue;
      if (t.audible || t.pinned || t.url.startsWith('nexus://')) continue;
      if (now - t.lastActive > limit && t.suspend()) suspended++;
    }
  }
  // Ahorro de memoria por umbral
  const threshold = [...registry.windows][0]?.ctx.settings.memorySaverThresholdMB ?? 0;
  if (threshold > 0) {
    const totalMB = app.getAppMetrics().reduce((sum, m) => sum + m.memory.workingSetSize / 1024, 0);
    if (totalMB > threshold) {
      const candidates = [...registry.windows].flatMap((w) =>
        w.tabs.filter((t) => !t.suspended && t.wc && t.id !== w.activeId && !t.audible && !t.pinned).map((t) => t),
      ).sort((a, b) => a.lastActive - b.lastActive);
      for (const t of candidates.slice(0, 3)) if (t.suspend()) suspended++;
    }
  }
  return suspended;
}

export function startSuspensionLoop() {
  setInterval(() => {
    try {
      suspendIdleTabs();
    } catch (e) {
      console.error('[suspension]', e);
    }
  }, 60000).unref();
}

export function processMetrics(): { processes: ProcessMetric[]; totals: { cpu: number; memoryMB: number; systemTotalMB: number; systemFreeMB: number; cores: number; uptime: number } } {
  const byPid = new Map<number, { ids: number[]; titles: string[] }>();
  for (const w of registry.windows) {
    for (const t of w.tabs) {
      const wc = t.wc;
      if (!wc) continue;
      const pid = wc.getOSProcessId();
      const cur = byPid.get(pid) ?? { ids: [], titles: [] };
      cur.ids.push(t.id);
      cur.titles.push(t.title || t.url);
      byPid.set(pid, cur);
    }
    const uiPid = w.win.webContents.getOSProcessId();
    const ui = byPid.get(uiPid) ?? { ids: [], titles: [] };
    ui.titles.push(`Interfaz${w.ctx.isPrivate ? ' (privada)' : ''}`);
    byPid.set(uiPid, ui);
  }
  const metrics = app.getAppMetrics();
  const processes: ProcessMetric[] = metrics.map((m) => {
    const link = byPid.get(m.pid);
    const typeName: Record<string, string> = { Browser: 'Navegador', Tab: 'Pestaña', GPU: 'GPU', Utility: 'Utilidad', Zygote: 'Zygote', 'Sandbox helper': 'Sandbox', 'Pepper Plugin': 'Plugin' };
    return {
      pid: m.pid,
      type: link && link.ids.length === 0 && link.titles.some((t) => t.startsWith('Interfaz')) ? 'Interfaz' : typeName[m.type] ?? m.type,
      name: link?.titles.join(' · ') || m.name || m.serviceName || m.type,
      cpu: Math.round(m.cpu.percentCPUUsage * 10) / 10,
      memoryMB: Math.round(m.memory.workingSetSize / 1024),
      tabIds: link?.ids ?? [],
      tabTitles: link?.titles ?? [],
    };
  });
  return {
    processes: processes.sort((a, b) => b.memoryMB - a.memoryMB),
    totals: {
      cpu: Math.round(processes.reduce((s, p) => s + p.cpu, 0) * 10) / 10,
      memoryMB: processes.reduce((s, p) => s + p.memoryMB, 0),
      systemTotalMB: Math.round(os.totalmem() / 1048576),
      systemFreeMB: Math.round(os.freemem() / 1048576),
      cores: os.cpus().length,
      uptime: Math.round(process.uptime()),
    },
  };
}

/** Finaliza el proceso de renderizado de una pestaña (la pestaña muestra la pantalla de recuperación). */
export function killTabProcess(tabId: number): boolean {
  for (const w of registry.windows) {
    const t = w.tabs.find((x) => x.id === tabId);
    if (t?.wc) {
      t.wc.forcefullyCrashRenderer();
      return true;
    }
  }
  return false;
}
