// Modo investigación profunda: consulta paralela de fuentes abiertas, lectura y síntesis con referencias.
import type { ProfileContext } from './profile';
import { SOURCES } from './research-parsers';
import type { ResearchResult } from '../shared/types';
import { htmlToText } from '../shared/text';

export interface SourceReport {
  id: string;
  name: string;
  category: string;
  ok: boolean;
  ms: number;
  error?: string;
  results: ResearchResult[];
}

export function researchSources() {
  return SOURCES.map(({ id, name, category }) => ({ id, name, category }));
}

export async function runResearch(ctx: ProfileContext, query: string, sourceIds: string[], lang = 'es'): Promise<SourceReport[]> {
  const q = query.trim().slice(0, 300);
  if (!q) return [];
  const chosen = SOURCES.filter((s) => sourceIds.includes(s.id));
  return Promise.all(
    chosen.map(async (src): Promise<SourceReport> => {
      const t0 = Date.now();
      try {
        const res = await ctx.session.fetch(src.url(q, lang), {
          headers: { 'user-agent': 'NEXUS-Browser-Research/0.1', ...(src.headers ?? {}) },
          signal: AbortSignal.timeout(12000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = await res.text();
        return { id: src.id, name: src.name, category: src.category, ok: true, ms: Date.now() - t0, results: src.parse(body).filter((r) => r.url && r.title) };
      } catch (e) {
        const err = e as Error;
        return { id: src.id, name: src.name, category: src.category, ok: false, ms: Date.now() - t0, error: err.name === 'TimeoutError' ? 'Tiempo de espera agotado' : err.message, results: [] };
      }
    }),
  );
}

/** Descarga una página y devuelve su texto legible (para lectura profunda y síntesis). */
export async function readUrl(ctx: ProfileContext, url: string): Promise<{ title: string; text: string; url: string }> {
  if (!/^https?:\/\//.test(url)) throw new Error('Solo se admiten URLs http(s)');
  const res = await ctx.session.fetch(url, { signal: AbortSignal.timeout(15000), headers: { accept: 'text/html,application/xhtml+xml,text/plain;q=0.9' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get('content-type') ?? '';
  const raw = await res.text();
  if (type.includes('text/plain') || type.includes('json')) return { title: url, text: raw.slice(0, 200000), url };
  const { title, text } = htmlToText(raw);
  return { title: title || url, text: text.slice(0, 200000), url };
}
