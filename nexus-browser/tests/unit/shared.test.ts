import { describe, expect, it } from 'vitest';
import { resolveInput, looksLikeHost, displayUrl, buildSearchUrl } from '../../src/shared/url';
import { buildAdvancedSearchUrl, buildQueryString, getEngine, parseSuggestions, validateCustomEngine, BUILTIN_ENGINES } from '../../src/shared/search';
import { canonicalAccelerator, eventToAccelerator, findConflicts, matchShortcut, DEFAULT_SHORTCUTS } from '../../src/shared/shortcuts';
import { assessDownload, hostInSet, parseHostsList, sanitizeFilename } from '../../src/shared/security';
import { buildHar } from '../../src/shared/har';
import { auditScore, auditSite } from '../../src/shared/audit';
import { clip, htmlToText, stripTags } from '../../src/shared/text';
import { exportNetscape, parseNetscape } from '../../src/shared/bookmarks-io';
import { DEFAULT_SETTINGS, mergeSettings } from '../../src/shared/defaults';
import type { NetworkEntry } from '../../src/shared/types';

const DDG = 'https://duckduckgo.com/?q=%s';

describe('barra unificada: resolveInput', () => {
  it.each([
    ['example.com', 'https://example.com/'],
    ['www.wikipedia.org/wiki/Chromium', 'https://www.wikipedia.org/wiki/Chromium'],
    ['localhost:3000', 'http://localhost:3000/'],
    ['192.168.1.10:8080/admin', 'http://192.168.1.10:8080/admin'],
    ['https://github.com', 'https://github.com/'],
    ['nexus://settings/', 'nexus://settings/'],
    ['mi-servidor.local', 'http://mi-servidor.local/'],
    ['ejemplo.es', 'https://ejemplo.es/'],
    ['about:blank', 'about:blank'],
  ])('%s → URL', (input, url) => {
    const r = resolveInput(input, DDG);
    expect(r.kind).toBe('url');
    expect(r.url).toBe(url);
  });

  it.each(['cómo hacer pan', 'node.js tutorial avanzado', 'clima', '3.14', 'site:nature.com grafeno', 'archivo.pdf descargar'])('"%s" → búsqueda', (input) => {
    expect(resolveInput(input, DDG).kind).toBe('search');
  });

  it('fuerza búsqueda con ? y codifica la consulta', () => {
    const r = resolveInput('?example.com', DDG);
    expect(r).toEqual({ kind: 'search', url: 'https://duckduckgo.com/?q=example.com' });
    expect(buildSearchUrl(DDG, 'a&b c')).toBe('https://duckduckgo.com/?q=a%26b+c');
  });

  it('bloquea javascript: y data: escritos (auto-XSS)', () => {
    expect(resolveInput('javascript:alert(1)', DDG).kind).toBe('blocked');
    expect(resolveInput('  JAVASCRIPT:alert(1)', DDG).kind).toBe('blocked');
    expect(resolveInput('data:text/html,<script>x</script>', DDG).kind).toBe('blocked');
  });

  it('detecta hosts', () => {
    expect(looksLikeHost('sub.dominio.co.uk')).toBe(true);
    expect(looksLikeHost('hola mundo.com')).toBe(false);
    expect(looksLikeHost('version1.2')).toBe(false);
  });

  it('muestra URLs limpias', () => {
    expect(displayUrl('https://www.example.com/')).toBe('example.com');
    expect(displayUrl('https://example.com/a?b=1')).toBe('example.com/a?b=1');
    expect(displayUrl('nexus://newtab/')).toBe('');
  });
});

describe('motores y búsqueda avanzada', () => {
  const settings = { customEngines: [], searxngUrl: 'https://searx.example/', searchEngine: 'google' };
  it('incluye los 6 proveedores y resuelve SearXNG', () => {
    expect(BUILTIN_ENGINES.map((e) => e.id)).toEqual(['google', 'bing', 'duckduckgo', 'brave', 'startpage', 'searxng']);
    expect(getEngine(settings, 'searxng').url).toBe('https://searx.example/search?q=%s');
  });
  it('construye operadores', () => {
    const q = buildQueryString({ allWords: 'energía solar', exactPhrase: 'eficiencia', excludeWords: 'venta', site: 'https://nature.com/x', filetype: '.pdf', anyWords: 'a b' });
    expect(q).toBe('energía solar "eficiencia" (a OR b) -venta site:nature.com filetype:pdf');
  });
  it('aplica filtros de fecha, idioma y vertical por motor', () => {
    const g = getEngine(settings, 'google');
    expect(buildAdvancedSearchUrl({ allWords: 'ia', date: 'week', language: 'es', vertical: 'news' }, g)).toBe('https://www.google.com/search?q=ia&tbs=qdr:w&lr=lang_es&hl=es&tbm=nws');
    const d = getEngine(settings, 'duckduckgo');
    expect(buildAdvancedSearchUrl({ allWords: 'ia', date: 'day', vertical: 'images' }, d)).toContain('&df=d');
    const b = getEngine(settings, 'bing');
    expect(buildAdvancedSearchUrl({ allWords: 'gatos', vertical: 'images' }, b)).toBe('https://www.bing.com/images/search?q=gatos');
    expect(buildAdvancedSearchUrl({ allWords: 'transformers', vertical: 'academic' }, g, 'arxiv')).toContain('arxiv.org/search/?query=transformers');
    expect(buildAdvancedSearchUrl({ allWords: 'electron', vertical: 'code' }, g)).toContain('github.com/search?q=electron');
  });
  it('valida motores personalizados', () => {
    expect(validateCustomEngine({ name: 'X', url: 'https://x.com/?q=%s' })).toBeNull();
    expect(validateCustomEngine({ name: 'X', url: 'https://x.com/' })).toMatch(/%s/);
    expect(validateCustomEngine({ name: 'X', url: 'javascript:%s' })).not.toBeNull();
  });
  it('interpreta sugerencias OpenSearch, DDG y listas', () => {
    expect(parseSuggestions(['q', ['uno', 'dos']])).toEqual(['uno', 'dos']);
    expect(parseSuggestions([{ phrase: 'a' }, { phrase: 'b' }])).toEqual(['a', 'b']);
    expect(parseSuggestions({})).toEqual([]);
  });
});

describe('atajos de teclado', () => {
  it('normaliza y compara aceleradores', () => {
    expect(canonicalAccelerator('ctrl+shift+t')).toBe('Ctrl+Shift+T');
    expect(canonicalAccelerator('CmdOrCtrl+Plus')).toBe('Ctrl+=');
    expect(eventToAccelerator({ key: 't', control: true, shift: true })).toBe('Ctrl+Shift+T');
    expect(eventToAccelerator({ key: 't', meta: true }, true)).toBe('Ctrl+T');
    expect(eventToAccelerator({ key: 'Shift', shift: true })).toBeNull();
  });
  it('resuelve acciones incluidas las alternativas', () => {
    expect(matchShortcut(DEFAULT_SHORTCUTS, { key: 't', control: true })).toBe('newTab');
    expect(matchShortcut(DEFAULT_SHORTCUTS, { key: 'F5' })).toBe('reload');
    expect(matchShortcut(DEFAULT_SHORTCUTS, { key: '3', control: true })).toBe('selectTab3');
    expect(matchShortcut(DEFAULT_SHORTCUTS, { key: 'ArrowLeft', alt: true })).toBe('back');
    expect(matchShortcut(DEFAULT_SHORTCUTS, { key: 'x' })).toBeNull();
  });
  it('los atajos por defecto no tienen conflictos y se detectan duplicados', () => {
    expect(findConflicts(DEFAULT_SHORTCUTS)).toEqual([]);
    expect(findConflicts({ a: 'Ctrl+T', b: 'ctrl+t' })).toEqual([['a', 'b']]);
  });
});

describe('seguridad', () => {
  it('evalúa descargas peligrosas', () => {
    expect(assessDownload('foto.png', 'https://a.com/foto.png').level).toBe('safe');
    expect(assessDownload('setup.exe', 'https://a.com/setup.exe').level).toBe('warn');
    expect(assessDownload('setup.exe', 'http://a.com/setup.exe').level).toBe('dangerous');
    expect(assessDownload('factura.pdf.exe', 'https://a.com/').level).toBe('dangerous');
    expect(assessDownload('doc‮exe.pdf', 'https://a.com/').level).toBe('dangerous');
    expect(assessDownload('datos.zip', 'http://a.com/').level).toBe('warn');
  });
  it('sanea nombres de archivo', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('_.._etc_passwd');
    expect(sanitizeFilename('CON')).toMatch(/^descarga_/);
    expect(sanitizeFilename('a:b*c?.txt')).toBe('a_b_c_.txt');
    expect(sanitizeFilename('...')).toMatch(/^descarga_/);
  });
  it('listas de hosts y coincidencia de subdominios', () => {
    const list = parseHostsList('# comentario\n127.0.0.1 malo.com\n0.0.0.0 phish.net # x\nlocalhost\notro.org');
    expect(list).toEqual(['malo.com', 'phish.net', 'otro.org']);
    const set = new Set(list);
    expect(hostInSet('a.b.malo.com', set)).toBe(true);
    expect(hostInSet('nomalo.com', set)).toBe(false);
  });
});

const entry = (p: Partial<NetworkEntry>): NetworkEntry => ({
  id: '1', tabId: 1, url: 'https://a.com/', method: 'GET', type: 'mainFrame', status: 200, statusText: 'OK', mimeType: 'text/html', remoteIp: '1.2.3.4',
  protocol: 'HTTP/1.1', fromCache: false, startedAt: 1700000000000, duration: 120, encodedSize: 1000, requestHeaders: {}, responseHeaders: {}, timing: null, ...p,
});

describe('HAR', () => {
  it('genera HAR 1.2 válido y ordenado', () => {
    const har = buildHar([entry({ id: '2', startedAt: 1700000000500, url: 'https://a.com/b.js?x=1', type: 'script' }), entry({ postData: 'a=1', method: 'POST', requestHeaders: { 'content-type': 'application/x-www-form-urlencoded' } })], 'https://a.com/', 'A', '0.1.0');
    expect(har.log.version).toBe('1.2');
    expect(har.log.entries).toHaveLength(2);
    expect(har.log.entries[0].request.method).toBe('POST');
    expect(har.log.entries[0].request.postData?.text).toBe('a=1');
    expect(har.log.entries[1].request.queryString).toEqual([{ name: 'x', value: '1' }]);
    expect(har.log.entries[0].serverIPAddress).toBe('1.2.3.4');
    expect(() => JSON.stringify(har)).not.toThrow();
  });
});

describe('auditoría pasiva', () => {
  it('detecta cabeceras ausentes, contenido mixto y certificado próximo a caducar', () => {
    const now = Date.UTC(2026, 0, 1);
    const f = auditSite({
      pageUrl: 'https://a.com/',
      document: entry({ responseHeaders: { 'content-security-policy': "default-src 'self'", 'x-content-type-options': 'nosniff' } }),
      entries: [entry({}), entry({ url: 'http://cdn.com/x.js', type: 'script' })],
      certificate: { subject: 'a.com', issuer: 'CA', validFrom: 0, validTo: now / 1000 + 5 * 86400, protocol: 'TLS 1.3' },
      cookies: [{ name: 'sid', secure: false, httpOnly: false, sameSite: 'lax' }],
      now,
    });
    const by = Object.fromEntries(f.map((x) => [x.id, x.severity]));
    expect(by.https).toBe('pass');
    expect(by.hsts).toBe('warn');
    expect(by.csp).toBe('pass');
    expect(by.mixed).toBe('fail');
    expect(by.cert).toBe('warn');
    expect(by.cookies).toBe('warn');
    expect(auditScore(f)).toBeGreaterThan(0);
    expect(auditScore(f)).toBeLessThan(100);
  });
});

describe('texto', () => {
  it('convierte HTML a texto legible sin scripts', () => {
    const r = htmlToText('<html><head><title>T &amp; Q</title><script>alert(1)</script></head><body><nav>menú</nav><article><h2>Hola</h2><p>Uno&nbsp;dos</p><ul><li>a</li><li>b</li></ul>' + 'x'.repeat(600) + '</article></body></html>');
    expect(r.title).toBe('T & Q');
    expect(r.text).toContain('## Hola');
    expect(r.text).toContain('• a');
    expect(r.text).not.toContain('alert');
    expect(r.text).not.toContain('menú');
    expect(stripTags('<b>a</b> &#65;&#x42;')).toBe('a AB');
  });
  it('recorta conservando inicio y final', () => {
    const c = clip('a'.repeat(100) + 'z'.repeat(100), 50);
    expect(c.startsWith('a'.repeat(40))).toBe(true);
    expect(c.endsWith('z'.repeat(10))).toBe(true);
    expect(c).toContain('omitidos');
  });
});

describe('marcadores Netscape', () => {
  it('exporta e importa conservando la jerarquía', () => {
    const html = exportNetscape([
      { id: 1, parentId: null, title: 'Carpeta <A>', url: null, position: 0, createdAt: 0 },
      { id: 2, parentId: 1, title: 'Wiki', url: 'https://es.wikipedia.org/', position: 0, createdAt: 0 },
      { id: 3, parentId: null, title: 'Raíz', url: 'https://example.com/?a=1&b=2', position: 1, createdAt: 0 },
    ]);
    const tree = parseNetscape(html);
    expect(tree).toHaveLength(2);
    expect(tree[0].title).toBe('Carpeta <A>');
    expect(tree[0].children?.[0]).toEqual({ title: 'Wiki', url: 'https://es.wikipedia.org/' });
    expect(tree[1].url).toBe('https://example.com/?a=1&b=2');
  });
  it('ignora URLs javascript: al importar', () => {
    const tree = parseNetscape('<DL><p><DT><A HREF="javascript:alert(1)">x</A><DT><A HREF="https://ok.com">ok</A></DL>');
    expect(tree).toEqual([{ title: 'ok', url: 'https://ok.com' }]);
  });
});

describe('ajustes', () => {
  it('mezcla valores guardados con los predeterminados y descarta tipos incorrectos', () => {
    const s = mergeSettings({ themeId: 'aurora', fontSize: 'grande' as unknown as number, clearOnExit: { history: true } as never });
    expect(s.themeId).toBe('aurora');
    expect(s.fontSize).toBe(DEFAULT_SETTINGS.fontSize);
    expect(s.clearOnExit.history).toBe(true);
    expect(s.clearOnExit.cookies).toBe(false);
  });
});
