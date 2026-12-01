import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const electronBin = require(path.join(ROOT, 'node_modules', 'electron'));

export function tempUserData() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-e2e-'));
}

export async function launch(userData, extraArgs = []) {
  const env = { ...process.env, NEXUS_USER_DATA: userData, NEXUS_ALLOW_MULTI: '1', NO_PROXY: 'localhost,127.0.0.1,nexus-ai.example', no_proxy: 'localhost,127.0.0.1,nexus-ai.example' };
  delete env.NODE_OPTIONS;
  const args = [ROOT, ...extraArgs];
  if (process.getuid?.() === 0) args.push('--no-sandbox'); // Chromium no admite sandbox como root (solo CI/contenedores)
  const app = await _electron.launch({ executablePath: electronBin, args, env, cwd: ROOT, timeout: 60000 });
  const errors = [];
  const ui = await waitForPage(app, (u) => u.startsWith('nexus://chrome/'));
  ui.on('pageerror', (e) => errors.push(`[ui] ${e.message}`));
  ui.on('console', (m) => m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text()) && errors.push(`[ui console] ${m.text()}`));
  await ui.waitForFunction(() => Boolean(window.nexus), null, { timeout: 30000, polling: 50 });
  await ui.waitForSelector('.omnibox', { timeout: 30000 });
  return { app, ui, errors };
}

export async function waitForPage(app, pred, timeout = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const p = app.windows().find((w) => pred(w.url()));
    if (p) return p;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Página no encontrada. Abiertas: ${app.windows().map((w) => w.url()).join(', ')}`);
}

export const invoke = (ui, channel, ...args) => ui.evaluate(([c, a]) => window.nexus.invoke(c, ...a), [channel, args]);

export async function state(ui) {
  return invoke(ui, 'state:get');
}

export async function waitFor(fn, { timeout = 15000, interval = 150, message = 'condición' } = {}) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < timeout) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error(`Tiempo agotado esperando: ${message} (último valor: ${JSON.stringify(last)?.slice(0, 300)})`);
}

export async function activeTab(ui) {
  const s = await state(ui);
  return s.tabs.find((t) => t.id === s.activeTabId);
}

export async function waitTabLoaded(ui, pred, message) {
  return waitFor(async () => {
    const s = await state(ui);
    return s.tabs.find((t) => pred(t) && !t.loading);
  }, { message });
}

export async function close(app) {
  await Promise.race([app.close(), new Promise((r) => setTimeout(r, 8000))]);
  try {
    app.process().kill('SIGKILL');
  } catch {
    /* ya cerrado */
  }
}

export function screenshot(file) {
  if (!process.env.DISPLAY) return;
  try {
    execFileSync('import', ['-window', 'root', file], { stdio: 'ignore' });
  } catch {
    /* sin ImageMagick */
  }
}
