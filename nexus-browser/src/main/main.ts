// Punto de entrada del proceso principal de NEXUS Browser.
import { app, crashReporter, dialog, protocol, session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { contentBlocker } from './adblock';
import { getContext, openWindow, listProfiles } from './main-actions';
import { registry } from './registry';
import { registerIpc } from './ipc';
import { applyGlobalDns } from './dns';
import { persistGpuFlag, startSuspensionLoop } from './performance';
import { findTabByWebContents } from './registry';
import { initUpdater } from './updater';

// Permite aislar los datos (pruebas automatizadas o instalaciones portables).
const userDataOverride = process.env.NEXUS_USER_DATA;
if (userDataOverride) app.setPath('userData', path.resolve(userDataOverride));
app.setName('NEXUS Browser');

// Aceleración por hardware: se lee de los ajustes del perfil principal antes de 'ready'.
try {
  const file = path.join(app.getPath('userData'), 'gpu.json');
  const conf = JSON.parse(fs.readFileSync(file, 'utf8')) as { hardwareAcceleration?: boolean };
  if (conf.hardwareAcceleration === false) app.disableHardwareAcceleration();
} catch {
  /* por defecto activada */
}

// Endurecimiento: sandbox en todos los renderizadores. El aislamiento de sitios de Chromium permanece activo.
// Solo se omite si se pide explícitamente --no-sandbox (p. ej. CI en contenedores como root).
if (process.argv.includes('--no-sandbox')) {
  app.commandLine.appendSwitch('no-sandbox');
  console.warn('[NEXUS] Sandbox de procesos DESACTIVADO por --no-sandbox. No uses este modo para navegar.');
} else {
  app.enableSandbox();
}
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService');
crashReporter.start({ uploadToServer: false });

protocol.registerSchemesAsPrivileged([
  { scheme: 'nexus', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: false, stream: true, codeCache: true } },
]);

// Una sola instancia: las URLs abiertas desde el sistema se dirigen a la ventana existente.
const gotLock = process.env.NEXUS_ALLOW_MULTI ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const url = argv.find((a) => /^https?:\/\//.test(a));
    const win = [...registry.windows].find((w) => !w.ctx.isPrivate);
    if (win) {
      if (url) win.createTab(url);
      if (win.win.isMinimized()) win.win.restore();
      win.win.focus();
    } else openWindow(null, { url });
  });

  app.whenReady().then(() => {
    contentBlocker.init();
    // El esquema nexus:// también en la sesión por defecto (ventanas auxiliares).
    session.defaultSession.protocol.handle('nexus', () => new Response('', { status: 404 }));
    registerIpc();
    const ctx = getContext(listProfiles()[0].id);
    applyGlobalDns(ctx.settings);
    persistGpuFlag(ctx.settings.hardwareAcceleration);
    startSuspensionLoop();
    initUpdater();
    const startUrl = process.argv.slice(1).find((a) => /^https?:\/\//.test(a));
    openWindow(ctx.id, { url: startUrl });
  }).catch((e) => {
    dialog.showErrorBox('NEXUS no pudo iniciarse', String(e?.stack ?? e));
    app.exit(1);
  });

  // Certificados inválidos: se rechazan salvo excepción explícita del usuario (por host + huella).
  app.on('certificate-error', (event, wc, url, error, certificate, callback) => {
    const found = findTabByWebContents(wc);
    let host = '';
    try {
      host = new URL(url).host;
    } catch {
      /* noop */
    }
    if (found) {
      const ctx = found.win.ctx;
      ctx.certs.set(new URL(url).hostname, {
        subject: certificate.subjectName,
        issuer: certificate.issuerName,
        validFrom: certificate.validStart,
        validTo: certificate.validExpiry,
        fingerprint: certificate.fingerprint,
        serialNumber: certificate.serialNumber,
        certificateTransparency: error,
      });
      if (ctx.certExceptions.has(`${host}|${certificate.fingerprint}`)) {
        event.preventDefault();
        callback(true);
        return;
      }
    }
    callback(false);
  });

  app.on('web-contents-created', (_e, wc) => {
    // Ninguna webContents puede adjuntar <webview> ni abrir ventanas fuera de nuestro control.
    wc.on('will-attach-webview', (e) => e.preventDefault());
  });

  app.on('before-quit', () => {
    registry.quitting = true;
    const done = new Set<string>();
    for (const w of registry.windows) {
      if (w.ctx.isPrivate || done.has(w.ctx.id)) continue;
      done.add(w.ctx.id);
      w.persistNow();
    }
  });

  let disposing = false;
  app.on('will-quit', (e) => {
    if (disposing) return;
    disposing = true;
    e.preventDefault();
    const all = [...registry.contexts.values()];
    Promise.allSettled(all.map((c) => c.dispose())).finally(() => app.exit(0));
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('activate', () => {
    if (!registry.windows.size) openWindow(null);
  });
}
