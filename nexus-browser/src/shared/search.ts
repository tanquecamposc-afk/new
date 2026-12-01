// Proveedores de búsqueda y constructor de búsquedas avanzadas.
import type { SearchEngineDef, Settings } from './types';
import { buildSearchUrl } from './url';

export const BUILTIN_ENGINES: SearchEngineDef[] = [
  { id: 'google', name: 'Google', url: 'https://www.google.com/search?q=%s', suggest: 'https://suggestqueries.google.com/complete/search?client=firefox&q=%s' },
  { id: 'bing', name: 'Bing', url: 'https://www.bing.com/search?q=%s', suggest: 'https://api.bing.com/osjson.aspx?query=%s' },
  { id: 'duckduckgo', name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s', suggest: 'https://duckduckgo.com/ac/?type=list&q=%s' },
  { id: 'brave', name: 'Brave Search', url: 'https://search.brave.com/search?q=%s', suggest: 'https://search.brave.com/api/suggest?q=%s' },
  { id: 'startpage', name: 'Startpage', url: 'https://www.startpage.com/sp/search?query=%s' },
  { id: 'searxng', name: 'SearXNG', url: '{searx}/search?q=%s', suggest: '{searx}/autocompleter?q=%s' },
];

export function allEngines(settings: Pick<Settings, 'customEngines' | 'searxngUrl'>): SearchEngineDef[] {
  const searx = (settings.searxngUrl || 'https://searx.be').replace(/\/+$/, '');
  return [...BUILTIN_ENGINES, ...settings.customEngines].map((e) => ({
    ...e,
    url: e.url.replace('{searx}', searx),
    suggest: e.suggest?.replace('{searx}', searx),
  }));
}

export function getEngine(settings: Pick<Settings, 'customEngines' | 'searxngUrl' | 'searchEngine'>, id?: string): SearchEngineDef {
  const engines = allEngines(settings);
  return engines.find((e) => e.id === (id ?? settings.searchEngine)) ?? engines[2];
}

export function validateCustomEngine(e: Partial<SearchEngineDef>): string | null {
  if (!e.name || !e.name.trim()) return 'El nombre es obligatorio';
  if (!e.url || !e.url.includes('%s')) return 'La URL debe contener %s en el lugar de la consulta';
  try {
    const u = new URL(e.url.replace('%s', 'test'));
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return 'Solo se admiten URLs http(s)';
  } catch {
    return 'URL no válida';
  }
  return null;
}

export type Vertical = 'web' | 'images' | 'videos' | 'news' | 'academic' | 'code' | 'documents';
export type DateFilter = 'any' | 'day' | 'week' | 'month' | 'year';

export interface AdvancedQuery {
  allWords: string;
  exactPhrase?: string;
  anyWords?: string;
  excludeWords?: string;
  site?: string;
  filetype?: string;
  inTitle?: string;
  inUrl?: string;
  language?: string; // código ISO 639-1
  date?: DateFilter;
  vertical?: Vertical;
  engine?: string;
}

/** Construye la cadena con operadores estándar (compatibles con Google, Bing, DDG, Brave). */
export function buildQueryString(q: AdvancedQuery): string {
  const parts: string[] = [];
  if (q.allWords?.trim()) parts.push(q.allWords.trim());
  if (q.exactPhrase?.trim()) parts.push(`"${q.exactPhrase.trim().replace(/"/g, '')}"`);
  if (q.anyWords?.trim()) parts.push(`(${q.anyWords.trim().split(/\s+/).join(' OR ')})`);
  if (q.excludeWords?.trim()) parts.push(...q.excludeWords.trim().split(/\s+/).map((w) => `-${w.replace(/^-/, '')}`));
  if (q.site?.trim()) parts.push(`site:${q.site.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '')}`);
  if (q.filetype?.trim()) parts.push(`filetype:${q.filetype.trim().replace(/^\./, '')}`);
  if (q.inTitle?.trim()) parts.push(`intitle:${q.inTitle.trim()}`);
  if (q.inUrl?.trim()) parts.push(`inurl:${q.inUrl.trim()}`);
  if (q.vertical === 'documents' && !q.filetype) parts.push('(filetype:pdf OR filetype:doc OR filetype:docx OR filetype:ppt OR filetype:xlsx)');
  return parts.join(' ');
}

const DATE_PARAMS: Record<string, Record<Exclude<DateFilter, 'any'>, string>> = {
  google: { day: '&tbs=qdr:d', week: '&tbs=qdr:w', month: '&tbs=qdr:m', year: '&tbs=qdr:y' },
  bing: { day: '&filters=ex1%3a%22ez1%22', week: '&filters=ex1%3a%22ez2%22', month: '&filters=ex1%3a%22ez3%22', year: '&filters=ex1%3a%22ez5%22' },
  duckduckgo: { day: '&df=d', week: '&df=w', month: '&df=m', year: '&df=y' },
  brave: { day: '&tf=pd', week: '&tf=pw', month: '&tf=pm', year: '&tf=py' },
  startpage: { day: '&with_date=d', week: '&with_date=w', month: '&with_date=m', year: '&with_date=y' },
  searxng: { day: '&time_range=day', week: '&time_range=week', month: '&time_range=month', year: '&time_range=year' },
};

const VERTICAL_PARAMS: Record<string, Partial<Record<Vertical, string>>> = {
  google: { images: '&tbm=isch', videos: '&tbm=vid', news: '&tbm=nws' },
  bing: { images: '#images', videos: '#videos', news: '#news' },
  duckduckgo: { images: '&ia=images&iax=images', videos: '&ia=videos&iax=videos', news: '&ia=news&iar=news' },
  brave: { images: '#images', videos: '#videos', news: '#news' },
  startpage: { images: '&cat=images', videos: '&cat=video', news: '&cat=news' },
  searxng: { images: '&categories=images', videos: '&categories=videos', news: '&categories=news' },
};

const VERTICAL_PATHS: Record<string, Partial<Record<Vertical, (q: string) => string>>> = {
  bing: {
    images: (q) => `https://www.bing.com/images/search?q=${q}`,
    videos: (q) => `https://www.bing.com/videos/search?q=${q}`,
    news: (q) => `https://www.bing.com/news/search?q=${q}`,
  },
  brave: {
    images: (q) => `https://search.brave.com/images?q=${q}`,
    videos: (q) => `https://search.brave.com/videos?q=${q}`,
    news: (q) => `https://search.brave.com/news?q=${q}`,
  },
};

const LANG_PARAMS: Record<string, (l: string) => string> = {
  google: (l) => `&lr=lang_${l}&hl=${l}`,
  bing: (l) => `&setlang=${l}`,
  duckduckgo: (l) => `&kl=${l === 'en' ? 'us-en' : `${l}-${l}`}`,
  brave: (l) => `&lang=${l}`,
  startpage: (l) => `&language=${l}`,
  searxng: (l) => `&language=${l}`,
};

export const SPECIALIZED_SOURCES: Record<'academic' | 'code', { id: string; name: string; url: string }[]> = {
  academic: [
    { id: 'scholar', name: 'Google Scholar', url: 'https://scholar.google.com/scholar?q=%s' },
    { id: 'semantic', name: 'Semantic Scholar', url: 'https://www.semanticscholar.org/search?q=%s' },
    { id: 'arxiv', name: 'arXiv', url: 'https://arxiv.org/search/?query=%s&searchtype=all' },
    { id: 'pubmed', name: 'PubMed', url: 'https://pubmed.ncbi.nlm.nih.gov/?term=%s' },
    { id: 'base', name: 'BASE', url: 'https://www.base-search.net/Search/Results?lookfor=%s' },
  ],
  code: [
    { id: 'github', name: 'GitHub', url: 'https://github.com/search?q=%s&type=repositories' },
    { id: 'github-code', name: 'GitHub (código)', url: 'https://github.com/search?q=%s&type=code' },
    { id: 'gitlab', name: 'GitLab', url: 'https://gitlab.com/search?search=%s' },
    { id: 'sourcegraph', name: 'Sourcegraph', url: 'https://sourcegraph.com/search?q=%s' },
    { id: 'stackoverflow', name: 'Stack Overflow', url: 'https://stackoverflow.com/search?q=%s' },
  ],
};

/** Construye la URL final de una búsqueda avanzada para el motor indicado. */
export function buildAdvancedSearchUrl(q: AdvancedQuery, engine: SearchEngineDef, sourceId?: string): string {
  const text = buildQueryString(q);
  const vertical = q.vertical ?? 'web';
  if (vertical === 'academic' || vertical === 'code') {
    const list = SPECIALIZED_SOURCES[vertical];
    const src = list.find((s) => s.id === sourceId) ?? list[0];
    return buildSearchUrl(src.url, text);
  }
  const encoded = encodeURIComponent(text).replace(/%20/g, '+');
  const special = VERTICAL_PATHS[engine.id]?.[vertical];
  let url = special ? special(encoded) : buildSearchUrl(engine.url, text);
  if (q.date && q.date !== 'any') url += DATE_PARAMS[engine.id]?.[q.date] ?? '';
  if (q.language) url += LANG_PARAMS[engine.id]?.(q.language) ?? '';
  if (!special && vertical !== 'web' && vertical !== 'documents') {
    // Los parámetros de vertical que empiezan por '#' son fragmentos y deben ir al final.
    url += VERTICAL_PARAMS[engine.id]?.[vertical] ?? '';
  }
  return url;
}

/** Interpreta la respuesta de un endpoint de sugerencias (formatos OpenSearch, DDG y SearXNG). */
export function parseSuggestions(body: unknown): string[] {
  if (Array.isArray(body)) {
    if (body.length >= 2 && Array.isArray(body[1])) return (body[1] as unknown[]).filter((s): s is string => typeof s === 'string');
    return body
      .map((x) => (typeof x === 'string' ? x : x && typeof x === 'object' && 'phrase' in x ? String((x as { phrase: unknown }).phrase) : null))
      .filter((s): s is string => Boolean(s));
  }
  return [];
}
