// Parsers puros de las fuentes del modo investigación (sin dependencias de Electron, testeables).
import type { ResearchResult } from '../shared/types';
import { decodeEntities, stripTags } from '../shared/text';

export interface SourceDef {
  id: string;
  name: string;
  category: 'web' | 'enciclopedia' | 'académico' | 'código' | 'comunidad';
  url: (q: string, lang: string) => string;
  parse: (body: string) => ResearchResult[];
  headers?: Record<string, string>;
}

const enc = encodeURIComponent;

export function parseWikipedia(lang: string) {
  return (body: string): ResearchResult[] => {
    const j = JSON.parse(body) as { query?: { search?: { title: string; snippet: string; timestamp: string }[] } };
    return (j.query?.search ?? []).map((r) => ({
      source: `Wikipedia (${lang})`,
      title: r.title,
      url: `https://${lang}.wikipedia.org/wiki/${enc(r.title.replace(/ /g, '_'))}`,
      snippet: stripTags(r.snippet),
      date: r.timestamp?.slice(0, 10),
    }));
  };
}

export function parseArxiv(body: string): ResearchResult[] {
  const entries = body.split('<entry>').slice(1);
  return entries.map((e) => {
    const tag = (t: string) => decodeEntities((new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`).exec(e)?.[1] ?? '').replace(/\s+/g, ' ').trim());
    const authors = [...e.matchAll(/<name>([\s\S]*?)<\/name>/g)].map((m) => m[1].trim());
    return {
      source: 'arXiv',
      title: tag('title'),
      url: tag('id'),
      snippet: tag('summary').slice(0, 400),
      date: tag('published').slice(0, 10),
      authors: authors.slice(0, 4).join(', ') + (authors.length > 4 ? ' et al.' : ''),
    };
  });
}

export function parseCrossref(body: string): ResearchResult[] {
  const j = JSON.parse(body) as { message?: { items?: { DOI: string; title?: string[]; author?: { given?: string; family?: string }[]; issued?: { 'date-parts'?: number[][] }; 'container-title'?: string[]; abstract?: string }[] } };
  return (j.message?.items ?? []).map((it) => ({
    source: 'Crossref',
    title: it.title?.[0] ?? it.DOI,
    url: `https://doi.org/${it.DOI}`,
    snippet: it.abstract ? stripTags(it.abstract).slice(0, 400) : it['container-title']?.[0] ?? '',
    date: it.issued?.['date-parts']?.[0]?.join('-'),
    authors: (it.author ?? []).slice(0, 4).map((a) => [a.given, a.family].filter(Boolean).join(' ')).join(', '),
  }));
}

export function parseOpenAlex(body: string): ResearchResult[] {
  const j = JSON.parse(body) as { results?: { id: string; doi?: string; display_name: string; publication_date?: string; cited_by_count?: number; authorships?: { author: { display_name: string } }[]; primary_location?: { landing_page_url?: string; source?: { display_name?: string } } }[] };
  return (j.results ?? []).map((r) => ({
    source: 'OpenAlex',
    title: r.display_name,
    url: r.doi ?? r.primary_location?.landing_page_url ?? r.id,
    snippet: `${r.primary_location?.source?.display_name ?? ''}${r.cited_by_count !== undefined ? ` · ${r.cited_by_count} citas` : ''}`.replace(/^ · /, ''),
    date: r.publication_date,
    authors: (r.authorships ?? []).slice(0, 4).map((a) => a.author.display_name).join(', '),
  }));
}

export function parseGithub(body: string): ResearchResult[] {
  const j = JSON.parse(body) as { items?: { full_name: string; html_url: string; description: string | null; stargazers_count: number; language: string | null; pushed_at: string }[] };
  return (j.items ?? []).map((r) => ({
    source: 'GitHub',
    title: r.full_name,
    url: r.html_url,
    snippet: `${r.description ?? ''} · ★ ${r.stargazers_count}${r.language ? ` · ${r.language}` : ''}`.replace(/^ · /, ''),
    date: r.pushed_at?.slice(0, 10),
  }));
}

export function parseHackerNews(body: string): ResearchResult[] {
  const j = JSON.parse(body) as { hits?: { title: string | null; url: string | null; objectID: string; points: number; num_comments: number; created_at: string; author: string }[] };
  return (j.hits ?? []).filter((h) => h.title).map((h) => ({
    source: 'Hacker News',
    title: h.title ?? '',
    url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
    snippet: `${h.points} puntos · ${h.num_comments} comentarios · por ${h.author}`,
    date: h.created_at?.slice(0, 10),
  }));
}

export function parseStackExchange(body: string): ResearchResult[] {
  const j = JSON.parse(body) as { items?: { title: string; link: string; score: number; answer_count: number; is_answered: boolean; creation_date: number; tags: string[] }[] };
  return (j.items ?? []).map((q) => ({
    source: 'Stack Overflow',
    title: decodeEntities(q.title),
    url: q.link,
    snippet: `${q.score} votos · ${q.answer_count} respuestas${q.is_answered ? ' · resuelta' : ''} · ${q.tags.slice(0, 4).join(', ')}`,
    date: new Date(q.creation_date * 1000).toISOString().slice(0, 10),
  }));
}

/** Resultados web desde la versión HTML de DuckDuckGo (sin JavaScript). */
export function parseDuckDuckGoHtml(body: string): ResearchResult[] {
  const out: ResearchResult[] = [];
  const blocks = body.split(/class="result results_links/).slice(1);
  for (const b of blocks) {
    const a = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(b);
    if (!a) continue;
    let href = decodeEntities(a[1]);
    const uddg = /[?&]uddg=([^&]+)/.exec(href);
    if (uddg) href = decodeURIComponent(uddg[1]);
    if (href.startsWith('//')) href = `https:${href}`;
    if (/duckduckgo\.com\/y\.js/.test(href)) continue; // anuncios
    const snippet = /class="result__snippet"[^>]*>([\s\S]*?)<\/(a|div)>/.exec(b)?.[1] ?? '';
    out.push({ source: 'Web (DuckDuckGo)', title: stripTags(a[2]), url: href, snippet: stripTags(snippet) });
    if (out.length >= 8) break;
  }
  return out;
}

export const SOURCES: SourceDef[] = [
  { id: 'web', name: 'Web (DuckDuckGo)', category: 'web', url: (q) => `https://html.duckduckgo.com/html/?q=${enc(q)}`, parse: parseDuckDuckGoHtml },
  { id: 'wikipedia', name: 'Wikipedia (ES)', category: 'enciclopedia', url: (q) => `https://es.wikipedia.org/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=6&srsearch=${enc(q)}`, parse: parseWikipedia('es') },
  { id: 'wikipedia-en', name: 'Wikipedia (EN)', category: 'enciclopedia', url: (q) => `https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=6&srsearch=${enc(q)}`, parse: parseWikipedia('en') },
  { id: 'openalex', name: 'OpenAlex', category: 'académico', url: (q) => `https://api.openalex.org/works?per-page=6&search=${enc(q)}`, parse: parseOpenAlex },
  { id: 'arxiv', name: 'arXiv', category: 'académico', url: (q) => `https://export.arxiv.org/api/query?max_results=6&search_query=all:${enc(q)}`, parse: parseArxiv },
  { id: 'crossref', name: 'Crossref', category: 'académico', url: (q) => `https://api.crossref.org/works?rows=6&query=${enc(q)}`, parse: parseCrossref },
  { id: 'github', name: 'GitHub', category: 'código', url: (q) => `https://api.github.com/search/repositories?per_page=6&q=${enc(q)}`, parse: parseGithub, headers: { accept: 'application/vnd.github+json' } },
  { id: 'stackoverflow', name: 'Stack Overflow', category: 'código', url: (q) => `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&pagesize=6&site=stackoverflow&q=${enc(q)}`, parse: parseStackExchange },
  { id: 'hackernews', name: 'Hacker News', category: 'comunidad', url: (q) => `https://hn.algolia.com/api/v1/search?hitsPerPage=6&query=${enc(q)}`, parse: parseHackerNews },
];
