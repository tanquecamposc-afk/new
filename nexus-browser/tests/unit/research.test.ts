import { describe, expect, it } from 'vitest';
import { parseArxiv, parseCrossref, parseDuckDuckGoHtml, parseGithub, parseHackerNews, parseOpenAlex, parseStackExchange, parseWikipedia } from '../../src/main/research-parsers';
import { validateSteps } from '../../src/main/automation-validate';

describe('parsers de fuentes de investigación', () => {
  it('Wikipedia', () => {
    const r = parseWikipedia('es')(JSON.stringify({ query: { search: [{ title: 'Grafeno', snippet: 'El <span>grafeno</span> es…', timestamp: '2025-01-02T00:00:00Z' }] } }));
    expect(r[0]).toMatchObject({ title: 'Grafeno', url: 'https://es.wikipedia.org/wiki/Grafeno', snippet: 'El grafeno es…', date: '2025-01-02' });
  });
  it('arXiv (Atom)', () => {
    const xml = `<feed><entry><id>http://arxiv.org/abs/1234.5678v1</id><published>2024-05-01T00:00:00Z</published><title>Attention
      Is All</title><summary>Resumen &amp; más</summary><author><name>A. Uno</name></author><author><name>B. Dos</name></author></entry></feed>`;
    expect(parseArxiv(xml)[0]).toMatchObject({ title: 'Attention Is All', url: 'http://arxiv.org/abs/1234.5678v1', snippet: 'Resumen & más', authors: 'A. Uno, B. Dos', date: '2024-05-01' });
  });
  it('Crossref', () => {
    const r = parseCrossref(JSON.stringify({ message: { items: [{ DOI: '10.1/x', title: ['Paper'], author: [{ given: 'Ana', family: 'Pérez' }], issued: { 'date-parts': [[2023, 4]] }, 'container-title': ['Nature'] }] } }));
    expect(r[0]).toMatchObject({ url: 'https://doi.org/10.1/x', title: 'Paper', authors: 'Ana Pérez', date: '2023-4', snippet: 'Nature' });
  });
  it('OpenAlex', () => {
    const r = parseOpenAlex(JSON.stringify({ results: [{ id: 'https://openalex.org/W1', doi: 'https://doi.org/10.2/y', display_name: 'Obra', publication_date: '2022-01-01', cited_by_count: 42, authorships: [{ author: { display_name: 'X' } }], primary_location: { source: { display_name: 'Science' } } }] }));
    expect(r[0]).toMatchObject({ url: 'https://doi.org/10.2/y', snippet: 'Science · 42 citas', authors: 'X' });
  });
  it('GitHub, Hacker News y Stack Overflow', () => {
    expect(parseGithub(JSON.stringify({ items: [{ full_name: 'electron/electron', html_url: 'https://github.com/electron/electron', description: 'Apps', stargazers_count: 100, language: 'C++', pushed_at: '2025-01-01T00:00:00Z' }] }))[0].snippet).toBe('Apps · ★ 100 · C++');
    expect(parseHackerNews(JSON.stringify({ hits: [{ title: 'Show HN', url: null, objectID: '9', points: 5, num_comments: 2, created_at: '2025-01-01', author: 'u' }, { title: null, url: null, objectID: '1', points: 0, num_comments: 0, created_at: '', author: '' }] }))).toHaveLength(1);
    expect(parseStackExchange(JSON.stringify({ items: [{ title: 'How &amp; why', link: 'https://so/q/1', score: 3, answer_count: 1, is_answered: true, creation_date: 0, tags: ['js'] }] }))[0].title).toBe('How & why');
  });
  it('DuckDuckGo HTML: decodifica redirecciones y omite anuncios', () => {
    const html = `<div class="result results_links results_links_deep web-result"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fa&amp;rut=x">Ejemplo <b>A</b></a><a class="result__snippet" href="#">Texto del resultado</a></div>
      <div class="result results_links results_links_deep web-result"><a class="result__a" href="https://duckduckgo.com/y.js?ad=1">Anuncio</a></div>`;
    const r = parseDuckDuckGoHtml(html);
    expect(r).toEqual([{ source: 'Web (DuckDuckGo)', title: 'Ejemplo A', url: 'https://example.com/a', snippet: 'Texto del resultado' }]);
  });
});

describe('validación de automatizaciones', () => {
  it('acepta pasos válidos y normaliza límites', () => {
    const s = validateSteps([{ type: 'navigate', url: 'https://a.com' }, { type: 'wait', ms: 999999 }, { type: 'click', selector: '#b' }]);
    expect(s[1]).toEqual({ type: 'wait', ms: 60000 });
  });
  it('rechaza pasos peligrosos o incompletos', () => {
    expect(() => validateSteps([{ type: 'navigate', url: 'javascript:alert(1)' }])).toThrow(/URL/);
    expect(() => validateSteps([{ type: 'eval', code: 'x' }])).toThrow(/desconocido/);
    expect(() => validateSteps([])).toThrow();
  });
});
