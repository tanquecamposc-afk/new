// Developer & Technical Mode: protocolo DevTools (CDP), emulación, consola, cookies, API tester y auditoría.
import type { WebContents } from 'electron';
import type { Tab } from './window';
import type { ProfileContext } from './profile';
import type { CertificateDetails, NetworkEntry } from '../shared/types';
import { auditScore, auditSite } from '../shared/audit';

export const DEVICES: Record<string, { name: string; width: number; height: number; dpr: number; mobile: boolean; ua: string }> = {
  'iphone-15': { name: 'iPhone 15 Pro', width: 393, height: 852, dpr: 3, mobile: true, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' },
  'iphone-se': { name: 'iPhone SE', width: 375, height: 667, dpr: 2, mobile: true, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  'pixel-8': { name: 'Google Pixel 8', width: 412, height: 915, dpr: 2.625, mobile: true, ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' },
  'galaxy-s24': { name: 'Samsung Galaxy S24', width: 384, height: 832, dpr: 3, mobile: true, ua: 'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' },
  'ipad-air': { name: 'iPad Air', width: 820, height: 1180, dpr: 2, mobile: true, ua: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' },
  'laptop': { name: 'Portátil 1366×768', width: 1366, height: 768, dpr: 1, mobile: false, ua: '' },
  'desktop-4k': { name: 'Escritorio 1920×1080', width: 1920, height: 1080, dpr: 1, mobile: false, ua: '' },
};

interface CdpState {
  requests: Map<string, { url: string; timing?: Record<string, number>; security?: CertificateDetails; ip?: string; protocol?: string; size?: number; wallTime?: number }>;
  console: { level: string; text: string; source: string; time: number }[];
  listener: (e: Electron.Event, method: string, params: Record<string, unknown>) => void;
}

const attached = new WeakMap<WebContents, CdpState>();

/** Adjunta el depurador CDP a la pestaña para obtener tiempos detallados, TLS y métricas. */
export async function attachCdp(tab: Tab, ctx: ProfileContext): Promise<boolean> {
  const wc = tab.wc;
  if (!wc) return false;
  if (attached.has(wc)) return true;
  try {
    if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
  } catch (e) {
    console.warn('[cdp] attach', (e as Error).message);
    return false;
  }
  const state: CdpState = {
    requests: new Map(),
    console: [],
    listener: (_e, method, params) => {
      if (method === 'Network.responseReceived') {
        const p = params as { requestId: string; response: { url: string; timing?: Record<string, number>; remoteIPAddress?: string; protocol?: string; securityDetails?: { protocol: string; cipher: string; keyExchange: string; subjectName: string; issuer: string; validFrom: number; validTo: number; sanList: string[]; certificateTransparencyCompliance: string } } };
        const sd = p.response.securityDetails;
        state.requests.set(p.requestId, {
          url: p.response.url,
          timing: p.response.timing,
          ip: p.response.remoteIPAddress,
          protocol: p.response.protocol,
          security: sd ? {
            subject: sd.subjectName, issuer: sd.issuer, validFrom: sd.validFrom, validTo: sd.validTo, protocol: sd.protocol,
            cipher: sd.cipher, keyExchange: sd.keyExchange, sanList: sd.sanList, certificateTransparency: sd.certificateTransparencyCompliance,
          } : undefined,
        });
        if (state.requests.size > 3000) state.requests.delete(state.requests.keys().next().value as string);
      } else if (method === 'Network.loadingFinished') {
        const p = params as { requestId: string; encodedDataLength: number };
        const r = state.requests.get(p.requestId);
        if (r) {
          r.size = p.encodedDataLength;
          mergeIntoNetwork(ctx, wc.id, r);
        }
      } else if (method === 'Runtime.consoleAPICalled') {
        const p = params as { type: string; args: { value?: unknown; description?: string; type: string }[] };
        pushConsole(state, p.type, p.args.map((a) => (a.value !== undefined ? (typeof a.value === 'string' ? a.value : JSON.stringify(a.value)) : a.description ?? a.type)).join(' '), 'console');
      } else if (method === 'Runtime.exceptionThrown') {
        const p = params as { exceptionDetails: { text: string; exception?: { description?: string }; url?: string; lineNumber?: number } };
        const d = p.exceptionDetails;
        pushConsole(state, 'error', `${d.exception?.description ?? d.text}${d.url ? `\n    at ${d.url}:${(d.lineNumber ?? 0) + 1}` : ''}`, 'exception');
      } else if (method === 'Log.entryAdded') {
        const p = params as { entry: { level: string; text: string; source: string; url?: string } };
        pushConsole(state, p.entry.level, `${p.entry.text}${p.entry.url ? ` (${p.entry.url})` : ''}`, p.entry.source);
      }
    },
  };
  wc.debugger.on('message', state.listener);
  wc.debugger.once('detach', () => attached.delete(wc));
  attached.set(wc, state);
  await Promise.all([
    wc.debugger.sendCommand('Network.enable', { maxTotalBufferSize: 20_000_000 }),
    wc.debugger.sendCommand('Performance.enable'),
    wc.debugger.sendCommand('Runtime.enable'),
    wc.debugger.sendCommand('Log.enable'),
  ]).catch(() => undefined);
  return true;
}

function pushConsole(state: CdpState, level: string, text: string, source: string) {
  state.console.push({ level, text: text.slice(0, 5000), source, time: Date.now() });
  if (state.console.length > 1000) state.console.splice(0, state.console.length - 1000);
}

function mergeIntoNetwork(ctx: ProfileContext, wcId: number, r: { url: string; timing?: Record<string, number>; security?: CertificateDetails; ip?: string; protocol?: string; size?: number }) {
  const list = ctx.network.get(wcId);
  if (!list) return;
  for (let i = list.length - 1; i >= 0; i--) {
    const e: NetworkEntry = list[i];
    if (e.url !== r.url || e.timing) continue;
    if (r.timing) {
      const t = r.timing;
      const span = (a: number, b: number) => (a >= 0 && b >= 0 ? Math.max(0, b - a) : -1);
      e.timing = {
        blocked: Math.max(0, t.dnsStart >= 0 ? t.dnsStart : t.connectStart >= 0 ? t.connectStart : t.sendStart),
        dns: span(t.dnsStart, t.dnsEnd),
        connect: span(t.connectStart, t.connectEnd),
        ssl: span(t.sslStart, t.sslEnd),
        send: span(t.sendStart, t.sendEnd),
        wait: span(t.sendEnd, t.receiveHeadersEnd ?? t.receiveHeadersStart),
        receive: Math.max(0, e.duration - (t.receiveHeadersEnd ?? 0)),
      };
    }
    if (r.size !== undefined) e.encodedSize = r.size;
    if (r.ip) e.remoteIp = r.ip;
    if (r.protocol) e.protocol = r.protocol.toUpperCase();
    if (r.security) e.securityDetails = r.security;
    break;
  }
}

export function detachCdp(tab: Tab) {
  const wc = tab.wc;
  if (!wc) return;
  const st = attached.get(wc);
  if (st) wc.debugger.removeListener('message', st.listener);
  attached.delete(wc);
  try {
    if (wc.debugger.isAttached()) wc.debugger.detach();
  } catch {
    /* noop */
  }
}

export function consoleLog(tab: Tab) {
  const wc = tab.wc;
  return wc ? attached.get(wc)?.console ?? [] : [];
}

export function clearConsole(tab: Tab) {
  const wc = tab.wc;
  const st = wc ? attached.get(wc) : undefined;
  if (st) st.console = [];
}

export function documentSecurity(tab: Tab, ctx: ProfileContext): CertificateDetails | null {
  const wc = tab.wc;
  let host = '';
  try {
    host = new URL(tab.url).hostname;
  } catch {
    return null;
  }
  const fromCdp = wc ? [...(attached.get(wc)?.requests.values() ?? [])].reverse().find((r) => r.security && hostOf(r.url) === host)?.security : undefined;
  const fromVerify = ctx.certs.get(host);
  if (!fromCdp && !fromVerify) return null;
  return { ...(fromVerify ?? {}), ...(fromCdp ?? {}), fingerprint: fromVerify?.fingerprint, serialNumber: fromVerify?.serialNumber } as CertificateDetails;
}

function hostOf(u: string) {
  try {
    return new URL(u).hostname;
  } catch {
    return '';
  }
}

/** Ejecuta JavaScript en la página (consola del panel técnico) con serialización segura del resultado. */
export async function evaluate(tab: Tab, code: string): Promise<{ ok: boolean; value: string }> {
  const wc = tab.wc;
  if (!wc) return { ok: false, value: 'La pestaña no está activa' };
  const wrapped = `(async () => { try { const __r = await (0, eval)(${JSON.stringify(code)});
    if (__r === undefined) return { ok: true, value: 'undefined' };
    if (typeof __r === 'function') return { ok: true, value: __r.toString() };
    if (__r instanceof Element) return { ok: true, value: __r.outerHTML.slice(0, 5000) };
    try { return { ok: true, value: JSON.stringify(__r, null, 2) ?? String(__r) }; } catch { return { ok: true, value: String(__r) }; }
  } catch (e) { return { ok: false, value: (e && e.stack) ? e.stack : String(e) }; } })()`;
  try {
    const r = (await wc.executeJavaScript(wrapped, true)) as { ok: boolean; value: string };
    return { ok: r.ok, value: String(r.value).slice(0, 100000) };
  } catch (e) {
    return { ok: false, value: String(e) };
  }
}

export async function performanceReport(tab: Tab, ctx: ProfileContext) {
  const wc = tab.wc;
  if (!wc) throw new Error('Pestaña suspendida');
  await attachCdp(tab, ctx);
  const metricsRaw = (await wc.debugger.sendCommand('Performance.getMetrics').catch(() => ({ metrics: [] }))) as { metrics: { name: string; value: number }[] };
  const metrics = Object.fromEntries(metricsRaw.metrics.map((m) => [m.name, m.value]));
  const page = (await wc.executeJavaScript(`(() => {
    const n = performance.getEntriesByType('navigation')[0];
    const paints = Object.fromEntries(performance.getEntriesByType('paint').map(p => [p.name, Math.round(p.startTime)]));
    const lcpEntries = performance.getEntriesByType('largest-contentful-paint');
    const res = performance.getEntriesByType('resource');
    const byType = {};
    for (const r of res) { const t = r.initiatorType || 'other'; byType[t] = byType[t] || { count: 0, bytes: 0 }; byType[t].count++; byType[t].bytes += r.transferSize || 0; }
    return {
      navigation: n ? { ttfb: Math.round(n.responseStart - n.requestStart), domInteractive: Math.round(n.domInteractive), domContentLoaded: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), transferSize: n.transferSize, protocol: n.nextHopProtocol, type: n.type } : null,
      paints, lcp: lcpEntries.length ? Math.round(lcpEntries[lcpEntries.length - 1].startTime) : null,
      resources: { count: res.length, bytes: res.reduce((s, r) => s + (r.transferSize || 0), 0), byType },
      dom: { nodes: document.getElementsByTagName('*').length, scripts: document.scripts.length, images: document.images.length },
      memory: performance.memory ? { usedMB: Math.round(performance.memory.usedJSHeapSize / 1048576), totalMB: Math.round(performance.memory.totalJSHeapSize / 1048576) } : null,
    };
  })()`, true)) as Record<string, unknown>;
  return {
    page,
    metrics: {
      jsHeapUsedMB: Math.round((metrics.JSHeapUsedSize ?? 0) / 1048576 * 10) / 10,
      jsHeapTotalMB: Math.round((metrics.JSHeapTotalSize ?? 0) / 1048576 * 10) / 10,
      nodes: metrics.Nodes ?? 0,
      documents: metrics.Documents ?? 0,
      listeners: metrics.JSEventListeners ?? 0,
      layoutCount: metrics.LayoutCount ?? 0,
      recalcStyleCount: metrics.RecalcStyleCount ?? 0,
      layoutDurationMs: Math.round((metrics.LayoutDuration ?? 0) * 1000),
      scriptDurationMs: Math.round((metrics.ScriptDuration ?? 0) * 1000),
      taskDurationMs: Math.round((metrics.TaskDuration ?? 0) * 1000),
    },
  };
}

export function emulate(tab: Tab, deviceId: string | null) {
  const wc = tab.wc;
  if (!wc) return false;
  const d = deviceId ? DEVICES[deviceId] : null;
  if (!d) {
    wc.disableDeviceEmulation();
    wc.setUserAgent(tab.owner.ctx.session.getUserAgent());
    if (wc.debugger.isAttached()) void wc.debugger.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: false }).catch(() => undefined);
  } else {
    wc.enableDeviceEmulation({
      screenPosition: d.mobile ? 'mobile' : 'desktop',
      screenSize: { width: d.width, height: d.height },
      viewSize: { width: d.width, height: d.height },
      viewPosition: { x: 0, y: 0 },
      deviceScaleFactor: d.dpr,
      scale: 1,
    });
    if (d.ua) wc.setUserAgent(d.ua);
    if (wc.debugger.isAttached()) void wc.debugger.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: d.mobile, maxTouchPoints: 5 }).catch(() => undefined);
  }
  wc.reload();
  return true;
}

export async function siteAudit(tab: Tab, ctx: ProfileContext) {
  const wc = tab.wc;
  const entries = wc ? ctx.network.get(wc.id) ?? [] : [];
  const doc = [...entries].reverse().find((e) => e.type === 'mainFrame' && e.url === tab.url) ?? [...entries].find((e) => e.type === 'mainFrame');
  let cookies: { name: string; secure: boolean; httpOnly: boolean; sameSite: string }[] = [];
  if (/^https?:/.test(tab.url)) {
    cookies = (await ctx.session.cookies.get({ url: tab.url })).map((c) => ({ name: c.name, secure: c.secure ?? false, httpOnly: c.httpOnly ?? false, sameSite: c.sameSite }));
  }
  const findings = auditSite({ pageUrl: tab.url, document: doc, entries, certificate: documentSecurity(tab, ctx), cookies });
  return { findings, score: auditScore(findings) };
}

/** Probador de APIs: ejecuta una petición HTTP desde la sesión del perfil y mide los tiempos. */
export async function apiRequest(ctx: ProfileContext, req: { method: string; url: string; headers: string; body: string; timeoutMs?: number }) {
  if (!/^https?:\/\//i.test(req.url)) throw new Error('La URL debe empezar por http:// o https://');
  const headers = new Headers();
  for (const line of req.headers.split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) headers.set(line.slice(0, i).trim(), line.slice(i + 1).trim());
  }
  const method = req.method.toUpperCase();
  const t0 = performance.now();
  const res = await ctx.session.fetch(req.url, {
    method,
    headers,
    body: ['GET', 'HEAD'].includes(method) || !req.body ? undefined : req.body,
    signal: AbortSignal.timeout(req.timeoutMs ?? 30000),
    redirect: 'manual',
  });
  const ttfb = performance.now() - t0;
  const buf = Buffer.from(await res.arrayBuffer());
  const total = performance.now() - t0;
  const type = res.headers.get('content-type') ?? '';
  const isText = /json|text|xml|javascript|html|csv|yaml/.test(type) || !type;
  return {
    status: res.status,
    statusText: res.statusText,
    headers: Object.fromEntries(res.headers.entries()),
    body: isText ? buf.toString('utf8').slice(0, 2_000_000) : `[${type}: ${buf.length} bytes binarios]`,
    size: buf.length,
    timeMs: Math.round(total),
    ttfbMs: Math.round(ttfb),
    contentType: type,
  };
}
