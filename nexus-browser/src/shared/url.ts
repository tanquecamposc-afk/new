// Análisis de la entrada de la barra unificada: ¿URL o búsqueda?

const ALLOWED_SCHEMES = ['http:', 'https:', 'file:', 'nexus:', 'about:', 'view-source:', 'chrome-extension:'];
const BLOCKED_TYPED_SCHEMES = ['javascript:', 'data:', 'vbscript:'];

// TLDs más frecuentes + cualquier TLD de 2 letras (códigos de país).
const COMMON_TLDS = new Set([
  'com', 'org', 'net', 'edu', 'gov', 'mil', 'int', 'io', 'dev', 'app', 'ai', 'co', 'me', 'info', 'biz',
  'xyz', 'tech', 'online', 'site', 'store', 'blog', 'cloud', 'page', 'wiki', 'news', 'design', 'art',
  'local', 'localhost', 'test', 'onion', 'gg', 'tv', 'fm', 'ly', 'sh', 'so', 'to', 'pro', 'name', 'mobi',
  'academy', 'agency', 'digital', 'network', 'systems', 'software', 'tools', 'world', 'zone', 'link', 'live',
  'media', 'social', 'studio', 'shop', 'space', 'website', 'email', 'run', 'codes', 'lol', 'eu', 'asia',
]);

export function isIPv4(host: string): boolean {
  const parts = host.split('.');
  return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255);
}

export function looksLikeHost(input: string): boolean {
  const s = input.trim();
  if (!s || /\s/.test(s)) return false;
  let hostPart = s.split(/[/?#]/)[0];
  // usuario@host
  if (hostPart.includes('@')) hostPart = hostPart.split('@').pop() ?? '';
  // [ipv6]:puerto
  if (/^\[[0-9a-f:]+\](:\d+)?$/i.test(hostPart)) return true;
  const portMatch = /^(.*?)(:\d{1,5})?$/.exec(hostPart);
  const host = (portMatch?.[1] ?? hostPart).toLowerCase();
  if (host === 'localhost') return true;
  if (isIPv4(host)) return true;
  if (!/^[a-z0-9.-]+$/i.test(host) && !/^xn--/.test(host)) {
    // Dominios internacionalizados
    if (!/^[\p{L}\p{N}.-]+$/u.test(host)) return false;
  }
  const labels = host.split('.');
  if (labels.length < 2 || labels.some((l) => l.length === 0 || l.length > 63)) return false;
  const tld = labels[labels.length - 1];
  if (/^\d+$/.test(tld)) return false;
  return COMMON_TLDS.has(tld) || /^[a-z]{2}$/.test(tld) || /^xn--/.test(tld) || (tld.length >= 2 && tld.length <= 24 && Boolean(portMatch?.[2]));
}

export function buildSearchUrl(template: string, query: string): string {
  return template.replace('%s', encodeURIComponent(query).replace(/%20/g, '+'));
}

export interface ResolvedInput {
  kind: 'url' | 'search' | 'blocked';
  url: string;
}

/**
 * Resuelve lo que el usuario escribe en la barra unificada.
 * - URLs con esquema permitido se cargan tal cual.
 * - Hosts sin esquema se completan con https:// (http:// para localhost/IP).
 * - javascript:/data: escritos a mano se bloquean (protección contra auto-XSS).
 * - El resto se trata como búsqueda.
 */
export function resolveInput(raw: string, searchTemplate: string): ResolvedInput {
  const input = raw.trim();
  if (!input) return { kind: 'search', url: buildSearchUrl(searchTemplate, '') };
  const lower = input.toLowerCase();

  if (BLOCKED_TYPED_SCHEMES.some((s) => lower.startsWith(s))) {
    return { kind: 'blocked', url: '' };
  }
  if (lower === 'about:blank') return { kind: 'url', url: 'about:blank' };
  if (lower.startsWith('?')) return { kind: 'search', url: buildSearchUrl(searchTemplate, input.slice(1).trim()) };

  const schemeMatch = /^([a-z][a-z0-9+.-]*:)/i.exec(input);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (ALLOWED_SCHEMES.includes(scheme)) {
      if (scheme === 'view-source:') return { kind: 'url', url: input };
      try {
        const u = new URL(input);
        return { kind: 'url', url: u.href };
      } catch {
        return { kind: 'search', url: buildSearchUrl(searchTemplate, input) };
      }
    }
    // "localhost:3000" o "ejemplo.com:8080" se interpretan como esquema por URL(); comprobar host.
    if (!looksLikeHost(input)) return { kind: 'search', url: buildSearchUrl(searchTemplate, input) };
  }

  if (looksLikeHost(input)) {
    const hostPart = input.split(/[/?#]/)[0].split('@').pop() ?? '';
    const host = hostPart.replace(/:\d+$/, '').toLowerCase();
    const plain = host === 'localhost' || isIPv4(host) || host.endsWith('.local') || host.endsWith('.test') || hostPart.startsWith('[');
    try {
      const u = new URL(`${plain ? 'http' : 'https'}://${input}`);
      return { kind: 'url', url: u.href };
    } catch {
      /* cae a búsqueda */
    }
  }
  return { kind: 'search', url: buildSearchUrl(searchTemplate, input) };
}

export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

export function originOf(url: string): string {
  try {
    const u = new URL(url);
    return u.origin === 'null' ? `${u.protocol}//${u.host}` : u.origin;
  } catch {
    return '';
  }
}

/** Texto amigable para mostrar en la barra (sin https:// ni barra final). */
export function displayUrl(url: string): string {
  if (!url || url.startsWith('nexus://newtab')) return '';
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      let s = u.host + (u.pathname === '/' ? '' : u.pathname) + u.search + u.hash;
      if (s.startsWith('www.')) s = s.slice(4);
      return s;
    }
  } catch {
    /* ignorar */
  }
  return url;
}

export function isInternalUrl(url: string): boolean {
  return url.startsWith('nexus://');
}
