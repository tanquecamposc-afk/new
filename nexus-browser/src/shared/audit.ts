// Auditoría pasiva de seguridad/rendimiento a partir de datos ya observados (no ataca ni sondea).
import type { CertificateDetails, NetworkEntry } from './types';

export interface AuditFinding {
  id: string;
  severity: 'pass' | 'info' | 'warn' | 'fail';
  title: string;
  detail: string;
}

function header(h: Record<string, string>, name: string): string | undefined {
  const k = Object.keys(h).find((x) => x.toLowerCase() === name.toLowerCase());
  return k ? h[k] : undefined;
}

export interface AuditInput {
  pageUrl: string;
  document?: NetworkEntry;
  entries: NetworkEntry[];
  certificate?: CertificateDetails | null;
  cookies?: { name: string; secure: boolean; httpOnly: boolean; sameSite: string }[];
  now?: number;
}

export function auditSite(input: AuditInput): AuditFinding[] {
  const out: AuditFinding[] = [];
  const now = input.now ?? Date.now();
  let url: URL | null = null;
  try {
    url = new URL(input.pageUrl);
  } catch {
    /* noop */
  }
  const https = url?.protocol === 'https:';
  out.push(
    https
      ? { id: 'https', severity: 'pass', title: 'Conexión cifrada (HTTPS)', detail: 'La página se sirve mediante HTTPS.' }
      : { id: 'https', severity: 'fail', title: 'Sin HTTPS', detail: 'La página se sirve sin cifrado; los datos pueden ser leídos o modificados en tránsito.' },
  );

  const h = input.document?.responseHeaders ?? {};
  const doc = input.document;
  if (!doc) {
    out.push({ id: 'doc', severity: 'info', title: 'Documento no capturado', detail: 'Recarga la página con el panel técnico abierto para analizar las cabeceras.' });
  } else {
    const hsts = header(h, 'strict-transport-security');
    if (https) {
      if (!hsts) out.push({ id: 'hsts', severity: 'warn', title: 'Falta HSTS', detail: 'Strict-Transport-Security obliga a usar HTTPS en visitas futuras.' });
      else {
        const maxAge = Number(/max-age=(\d+)/i.exec(hsts)?.[1] ?? 0);
        out.push({ id: 'hsts', severity: maxAge >= 15552000 ? 'pass' : 'warn', title: 'HSTS', detail: `${hsts}${maxAge < 15552000 ? ' (se recomienda max-age ≥ 6 meses)' : ''}` });
      }
    }
    const csp = header(h, 'content-security-policy');
    if (!csp) out.push({ id: 'csp', severity: 'warn', title: 'Sin Content-Security-Policy', detail: 'Una CSP reduce el impacto de ataques XSS e inyección de contenido.' });
    else {
      const unsafe = /'unsafe-inline'|'unsafe-eval'/.test(csp);
      out.push({ id: 'csp', severity: unsafe ? 'info' : 'pass', title: 'Content-Security-Policy presente', detail: unsafe ? "La CSP permite 'unsafe-inline' o 'unsafe-eval', lo que debilita su protección." : csp.slice(0, 200) });
    }
    const xcto = header(h, 'x-content-type-options');
    out.push(xcto?.toLowerCase() === 'nosniff'
      ? { id: 'xcto', severity: 'pass', title: 'X-Content-Type-Options: nosniff', detail: 'Evita la interpretación MIME incorrecta.' }
      : { id: 'xcto', severity: 'warn', title: 'Falta X-Content-Type-Options', detail: 'Añade "nosniff" para evitar el MIME sniffing.' });
    const xfo = header(h, 'x-frame-options');
    const frameAncestors = csp && /frame-ancestors/i.test(csp);
    out.push(xfo || frameAncestors
      ? { id: 'frame', severity: 'pass', title: 'Protección contra clickjacking', detail: xfo ? `X-Frame-Options: ${xfo}` : 'CSP frame-ancestors definido.' }
      : { id: 'frame', severity: 'warn', title: 'Sin protección contra clickjacking', detail: 'Define X-Frame-Options o CSP frame-ancestors.' });
    const rp = header(h, 'referrer-policy');
    out.push(rp
      ? { id: 'referrer', severity: 'pass', title: 'Referrer-Policy', detail: rp }
      : { id: 'referrer', severity: 'info', title: 'Sin Referrer-Policy', detail: 'El navegador usará strict-origin-when-cross-origin por defecto.' });
    const pp = header(h, 'permissions-policy');
    out.push(pp
      ? { id: 'permissions', severity: 'pass', title: 'Permissions-Policy', detail: pp.slice(0, 200) }
      : { id: 'permissions', severity: 'info', title: 'Sin Permissions-Policy', detail: 'Permite restringir APIs como cámara, micrófono o geolocalización.' });
    const server = header(h, 'server');
    const powered = header(h, 'x-powered-by');
    if (powered || (server && /\d/.test(server))) {
      out.push({ id: 'banner', severity: 'info', title: 'Divulgación de versión del servidor', detail: `${server ? `Server: ${server}. ` : ''}${powered ? `X-Powered-By: ${powered}` : ''}`.trim() });
    }
    const enc = header(h, 'content-encoding');
    out.push(enc
      ? { id: 'compression', severity: 'pass', title: 'Compresión activada', detail: `Content-Encoding: ${enc}` }
      : { id: 'compression', severity: 'info', title: 'Documento sin comprimir', detail: 'gzip/br reduciría el tamaño transferido.' });
    const ttfb = doc.timing ? doc.timing.wait : doc.duration;
    out.push({ id: 'ttfb', severity: ttfb < 600 ? 'pass' : ttfb < 1800 ? 'info' : 'warn', title: 'Tiempo hasta el primer byte', detail: `${Math.round(ttfb)} ms` });
  }

  if (input.certificate) {
    const days = Math.floor((input.certificate.validTo * 1000 - now) / 86400000);
    out.push({
      id: 'cert',
      severity: days < 0 ? 'fail' : days < 14 ? 'warn' : 'pass',
      title: 'Certificado TLS',
      detail: `${days < 0 ? 'CADUCADO' : `Caduca en ${days} días`} · Emisor: ${input.certificate.issuer}${input.certificate.protocol ? ` · ${input.certificate.protocol}` : ''}`,
    });
    if (input.certificate.protocol && /TLS 1\.[01]\b/.test(input.certificate.protocol)) {
      out.push({ id: 'tlsver', severity: 'fail', title: 'Versión de TLS obsoleta', detail: input.certificate.protocol });
    }
  }

  if (https) {
    const mixed = input.entries.filter((e) => e.url.startsWith('http://'));
    out.push(mixed.length
      ? { id: 'mixed', severity: 'fail', title: 'Contenido mixto', detail: `${mixed.length} recurso(s) por HTTP: ${mixed.slice(0, 3).map((m) => m.url).join(', ')}` }
      : { id: 'mixed', severity: 'pass', title: 'Sin contenido mixto', detail: 'Todos los recursos observados usan HTTPS.' });
  }

  if (input.cookies?.length) {
    const weak = input.cookies.filter((c) => (https && !c.secure) || c.sameSite === 'no_restriction' && !c.secure);
    const noHttpOnly = input.cookies.filter((c) => !c.httpOnly);
    out.push(weak.length
      ? { id: 'cookies', severity: 'warn', title: 'Cookies sin atributo Secure', detail: weak.map((c) => c.name).slice(0, 8).join(', ') }
      : { id: 'cookies', severity: 'pass', title: 'Cookies con Secure', detail: `${input.cookies.length} cookie(s) revisadas.` });
    if (noHttpOnly.length) out.push({ id: 'httponly', severity: 'info', title: 'Cookies accesibles desde JavaScript', detail: `${noHttpOnly.length} cookie(s) sin HttpOnly: ${noHttpOnly.map((c) => c.name).slice(0, 8).join(', ')}` });
  }

  const totalBytes = input.entries.reduce((s, e) => s + Math.max(0, e.encodedSize), 0);
  const failed = input.entries.filter((e) => e.status >= 400 || e.error);
  out.push({ id: 'weight', severity: totalBytes > 5e6 ? 'warn' : 'info', title: 'Peso de la página', detail: `${(totalBytes / 1024).toFixed(0)} KB transferidos en ${input.entries.length} solicitudes` });
  if (failed.length) out.push({ id: 'errors', severity: 'warn', title: 'Solicitudes fallidas', detail: failed.slice(0, 5).map((f) => `${f.status || f.error} ${f.url}`).join('\n') });
  return out;
}

export function auditScore(findings: AuditFinding[]): number {
  const weights = { pass: 1, info: 0.8, warn: 0.4, fail: 0 } as const;
  const scored = findings.filter((f) => f.id !== 'weight');
  if (!scored.length) return 0;
  return Math.round((scored.reduce((s, f) => s + weights[f.severity], 0) / scored.length) * 100);
}
