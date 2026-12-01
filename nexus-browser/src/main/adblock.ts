// Motor de bloqueo de anuncios y rastreadores basado en @ghostery/adblocker (sintaxis ABP/uBO).
import { FiltersEngine, Request } from '@ghostery/adblocker';
import { getDomain } from 'tldts-experimental';
import { app, net } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { BUILTIN_MALICIOUS_HOSTS, hostInSet, parseHostsList } from '../shared/security';

export const REMOTE_LISTS = {
  ads: [{ name: 'EasyList', url: 'https://easylist.to/easylist/easylist.txt' }],
  trackers: [{ name: 'EasyPrivacy', url: 'https://easylist.to/easylist/easyprivacy.txt' }],
  malware: [{ name: 'URLhaus (abuse.ch)', url: 'https://urlhaus.abuse.ch/downloads/hostfile/' }],
} as const;

type Kind = 'ads' | 'trackers';

function bundledDir() {
  return path.join(app.getAppPath(), 'resources', 'filters');
}
function cacheDir() {
  const d = path.join(app.getPath('userData'), 'filters');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function readIf(file: string): string {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

export interface BlockResult {
  blocked: boolean;
  kind: Kind | null;
  filter?: string;
}

class ContentBlocker {
  private engines: Record<Kind, FiltersEngine | null> = { ads: null, trackers: null };
  private malicious = new Set<string>(BUILTIN_MALICIOUS_HOSTS);
  lastUpdated: number | null = null;
  ruleCounts: Record<string, number> = { ads: 0, trackers: 0, malware: 0 };

  init() {
    for (const kind of ['ads', 'trackers'] as Kind[]) this.build(kind);
    const mal = readIf(path.join(cacheDir(), 'malware.txt'));
    for (const h of parseHostsList(mal)) this.malicious.add(h);
    this.ruleCounts.malware = this.malicious.size;
    const stamp = readIf(path.join(cacheDir(), 'updated.txt'));
    this.lastUpdated = stamp ? Number(stamp) : null;
  }

  private build(kind: Kind) {
    const text = [readIf(path.join(bundledDir(), `${kind}.txt`)), readIf(path.join(cacheDir(), `${kind}.txt`))].join('\n');
    this.engines[kind] = FiltersEngine.parse(text, { loadCosmeticFilters: true, enableHtmlFiltering: false, loadNetworkFilters: true });
    this.ruleCounts[kind] = text.split('\n').filter((l) => l.trim() && !l.startsWith('!') && !l.startsWith('[')).length;
  }

  /** Descarga las listas completas (EasyList, EasyPrivacy, URLhaus). */
  async update(): Promise<{ ok: string[]; failed: string[] }> {
    const ok: string[] = [];
    const failed: string[] = [];
    for (const [kind, lists] of Object.entries(REMOTE_LISTS)) {
      const texts: string[] = [];
      for (const l of lists) {
        try {
          const res = await net.fetch(l.url, { signal: AbortSignal.timeout(30000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          texts.push(await res.text());
          ok.push(l.name);
        } catch (e) {
          failed.push(`${l.name}: ${(e as Error).message}`);
        }
      }
      if (texts.length) fs.writeFileSync(path.join(cacheDir(), `${kind}.txt`), texts.join('\n'));
    }
    if (ok.length) {
      this.lastUpdated = Date.now();
      fs.writeFileSync(path.join(cacheDir(), 'updated.txt'), String(this.lastUpdated));
      this.init();
    }
    return { ok, failed };
  }

  match(url: string, sourceUrl: string, type: string, kinds: { ads: boolean; trackers: boolean }): BlockResult {
    const req = Request.fromRawDetails({ url, sourceUrl, type: mapType(type) });
    for (const kind of ['trackers', 'ads'] as Kind[]) {
      if (!kinds[kind]) continue;
      const engine = this.engines[kind];
      if (!engine) continue;
      const res = engine.match(req);
      if (res.match && !res.exception) return { blocked: true, kind, filter: res.filter?.toString() };
    }
    return { blocked: false, kind: null };
  }

  cosmeticCss(url: string, kinds: { ads: boolean; trackers: boolean }, dom?: { classes: string[]; ids: string[]; hrefs: string[] }): string {
    let hostname = '';
    try {
      hostname = new URL(url).hostname;
    } catch {
      return '';
    }
    const domain = getDomain(hostname) ?? hostname;
    const css: string[] = [];
    for (const kind of ['ads', 'trackers'] as Kind[]) {
      if (!kinds[kind]) continue;
      const engine = this.engines[kind];
      if (!engine) continue;
      const { styles } = engine.getCosmeticsFilters({
        url, hostname, domain,
        classes: dom?.classes, ids: dom?.ids, hrefs: dom?.hrefs,
        getBaseRules: true, getInjectionRules: false, getExtendedRules: false, getRulesFromDOM: Boolean(dom), getRulesFromHostname: true,
      });
      if (styles) css.push(styles);
    }
    return css.join('\n');
  }

  isMalicious(host: string): boolean {
    return hostInSet(host, this.malicious);
  }
}

function mapType(t: string) {
  // Tipos de webRequest de Electron -> tipos del motor.
  const map: Record<string, string> = {
    mainFrame: 'main_frame', subFrame: 'sub_frame', stylesheet: 'stylesheet', script: 'script', image: 'image',
    font: 'font', object: 'object', xhr: 'xmlhttprequest', ping: 'ping', cspReport: 'csp_report', media: 'media',
    webSocket: 'websocket', webTransport: 'other', other: 'other',
  };
  return (map[t] ?? 'other') as Parameters<typeof Request.fromRawDetails>[0]['type'];
}

export function registrableDomain(host: string): string {
  return getDomain(host) ?? host;
}

export const contentBlocker = new ContentBlocker();
