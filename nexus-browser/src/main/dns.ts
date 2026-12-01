// DNS seguro (DoH) para el resolvedor de Chromium y herramientas de consulta DNS.
import { app, net } from 'electron';
import { promises as dns } from 'node:dns';
import type { Settings } from '../shared/types';
import { DOH_PROVIDERS } from '../shared/defaults';

let currentDns = { mode: 'off', server: '' };

export function dohUrl(s: Pick<Settings, 'dohProvider' | 'dohCustomUrl'>): string {
  if (s.dohProvider === 'custom') return s.dohCustomUrl.trim();
  return DOH_PROVIDERS[s.dohProvider]?.url ?? DOH_PROVIDERS.cloudflare.url;
}

/** Configura DNS-over-HTTPS en el resolvedor de red de Chromium (afecta a todo el navegador). */
export function applyGlobalDns(s: Settings) {
  const server = dohUrl(s);
  const valid = /^https:\/\/[^\s]+$/.test(server);
  try {
    if (s.dohMode === 'off' || !valid) {
      app.configureHostResolver({ secureDnsMode: 'off' });
      currentDns = { mode: 'off', server: '' };
    } else {
      app.configureHostResolver({
        enableBuiltInResolver: true,
        secureDnsMode: s.dohMode,
        secureDnsServers: [server],
        enableAdditionalDnsQueryTypes: true,
      });
      currentDns = { mode: s.dohMode, server };
    }
  } catch (e) {
    console.error('[dns] configureHostResolver', e);
  }
}

export function dnsStatus() {
  return { ...currentDns };
}

const TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'CAA'] as const;
const TYPE_CODES: Record<number, string> = { 1: 'A', 28: 'AAAA', 5: 'CNAME', 15: 'MX', 16: 'TXT', 2: 'NS', 257: 'CAA', 6: 'SOA' };

export interface DnsReport {
  host: string;
  system: { type: string; records: string[]; error?: string; ms: number }[];
  doh: { server: string; ms: number; answers: { type: string; data: string; ttl: number }[]; error?: string; dnssec?: boolean } | null;
}

/** Consulta registros DNS con el resolvedor del sistema y con DoH (JSON API, RFC 8484 compatible). */
export async function dnsLookup(host: string, s: Settings): Promise<DnsReport> {
  const clean = host.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/:].*$/, '');
  if (!/^[a-z0-9.-]+$/.test(clean)) throw new Error('Nombre de host no válido');
  const system = await Promise.all(
    TYPES.map(async (type) => {
      const t0 = performance.now();
      try {
        const res = await dns.resolve(clean, type as never);
        const records = (res as unknown[]).map((r) => (typeof r === 'string' ? r : Array.isArray(r) ? r.join('') : JSON.stringify(r)));
        return { type, records, ms: Math.round(performance.now() - t0) };
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code ?? '';
        return { type, records: [], error: code === 'ENODATA' || code === 'ENOTFOUND' ? undefined : code || String(e), ms: Math.round(performance.now() - t0) };
      }
    }),
  );
  let doh: DnsReport['doh'] = null;
  const server = dohUrl(s);
  if (/^https:\/\//.test(server)) {
    const t0 = performance.now();
    try {
      const answers: { type: string; data: string; ttl: number }[] = [];
      let dnssec = false;
      for (const type of ['A', 'AAAA']) {
        const res = await net.fetch(`${server}?name=${encodeURIComponent(clean)}&type=${type}&do=1`, {
          headers: { accept: 'application/dns-json' },
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { Answer?: { type: number; data: string; TTL: number }[]; AD?: boolean };
        dnssec = dnssec || Boolean(json.AD);
        for (const a of json.Answer ?? []) answers.push({ type: TYPE_CODES[a.type] ?? String(a.type), data: a.data, ttl: a.TTL });
      }
      doh = { server, ms: Math.round(performance.now() - t0), answers, dnssec };
    } catch (e) {
      doh = { server, ms: Math.round(performance.now() - t0), answers: [], error: (e as Error).message };
    }
  }
  return { host: clean, system, doh };
}
