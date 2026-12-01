import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Bot, ExternalLink, FileSearch, Filter, NotebookPen, Search, Telescope } from 'lucide-react';
import { api, useEvent } from '../api';
import type { ResearchResult, SearchEngineDef, Settings } from '../../shared/types';
import { buildAdvancedSearchUrl, buildQueryString, SPECIALIZED_SOURCES, type AdvancedQuery, type DateFilter, type Vertical } from '../../shared/search';
import { PageShell } from '../components/PageShell';
import { Markdown, Modal, errMsg, openUrl, toast } from '../components/common';

interface SourceReport { id: string; name: string; category: string; ok: boolean; ms: number; error?: string; results: ResearchResult[] }

export default function Research() {
  const initial = new URLSearchParams(location.search).get('q') ?? '';
  const [mode, setMode] = useState<'deep' | 'advanced'>('deep');
  return (
    <PageShell>
      <h2 className="row"><Telescope size={22} color="var(--accent)" />Investigación</h2>
      <p className="lead">Consulta varias fuentes abiertas a la vez, compara resultados y genera síntesis con referencias verificables. O construye búsquedas avanzadas con operadores y filtros.</p>
      <div className="row" style={{ marginBottom: 16 }}>
        <button className={`btn${mode === 'deep' ? ' primary' : ''}`} onClick={() => setMode('deep')}><FileSearch size={14} />Investigación profunda</button>
        <button className={`btn${mode === 'advanced' ? ' primary' : ''}`} onClick={() => setMode('advanced')}><Filter size={14} />Búsqueda avanzada</button>
      </div>
      {mode === 'deep' ? <Deep initial={initial} /> : <Advanced initial={initial} />}
    </PageShell>
  );
}

function Deep({ initial }: { initial: string }) {
  const [q, setQ] = useState(initial);
  const [sources, setSources] = useState<{ id: string; name: string; category: string }[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set(['web', 'wikipedia', 'wikipedia-en', 'openalex', 'arxiv', 'github', 'hackernews']));
  const [reports, setReports] = useState<SourceReport[]>([]);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [reading, setReading] = useState<{ title: string; text: string; url: string } | null>(null);
  const [synth, setSynth] = useState<{ text: string; streaming: boolean; refs: ResearchResult[] } | null>(null);
  const reqId = useRef<string | null>(null);
  const [consent, setConsent] = useState<null | (() => void)>(null);

  useEffect(() => void api.invoke<typeof sources>('research:sources').then(setSources), []);
  useEffect(() => {
    if (initial) void run();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEvent<{ requestId: string; text: string }>('ai:delta', (d) => {
    if (d.requestId === reqId.current) setSynth((s) => (s ? { ...s, text: s.text + d.text } : s));
  }, []);

  const run = async () => {
    if (!q.trim()) return;
    setBusy(true);
    setSynth(null);
    setPicked(new Set());
    try {
      const r = await api.invoke<SourceReport[]>('research:run', q, [...chosen]);
      setReports(r);
      // Preselecciona los 2 primeros resultados de cada fuente para la síntesis.
      setPicked(new Set(r.flatMap((x) => x.results.slice(0, 2).map((y) => y.url))));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const all = useMemo(() => reports.flatMap((r) => r.results), [reports]);
  // Dominios que aparecen en varias fuentes: señal de corroboración.
  const corroboration = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const r of all) {
      try {
        const host = new URL(r.url).hostname.replace(/^www\./, '');
        m.set(host, new Set([...(m.get(host) ?? []), r.source]));
      } catch { /* noop */ }
    }
    return m;
  }, [all]);

  const synthesize = async (readPages: boolean) => {
    const refs = all.filter((r) => picked.has(r.url)).slice(0, 12);
    if (!refs.length) return toast('Selecciona al menos una fuente', 'error');
    const status = await api.invoke<{ external: boolean; consent: string; sessionConsent: boolean; enabled: boolean }>('ai:status');
    if (!status.enabled) return toast('Activa el asistente de IA en Configuración', 'error');
    const go = async () => {
      const id = crypto.randomUUID();
      reqId.current = id;
      setSynth({ text: '', streaming: true, refs });
      let pages = refs.map((r) => ({ title: `${r.title} (${r.source})`, url: r.url, text: [r.authors && `Autores: ${r.authors}`, r.date && `Fecha: ${r.date}`, r.snippet].filter(Boolean).join('\n') }));
      if (readPages) {
        const read = await Promise.all(refs.map((r) => api.invoke<{ title: string; text: string }>('research:read', r.url).then((x) => x.text.slice(0, 30000)).catch(() => '')));
        pages = pages.map((p, i) => ({ ...p, text: read[i] ? `${p.text}\n\n${read[i]}` : p.text }));
      }
      try {
        const res = await api.invoke<{ text: string }>('ai:chat', id, {
          task: 'chat', tabIds: [], history: [], consented: true, pages,
          question: `Investiga: "${q}". Sintetiza lo que dicen las fuentes, señala coincidencias y contradicciones, indica el nivel de evidencia y cita cada afirmación con [n] según el índice del documento. Termina con una lista "Referencias" con los enlaces.`,
        });
        reqId.current = null;
        setSynth({ text: res.text, streaming: false, refs });
      } catch (e) {
        setSynth({ text: `**Error:** ${errMsg(e)}`, streaming: false, refs });
      } finally {
        reqId.current = null;
      }
    };
    if (status.external && status.consent !== 'always' && !status.sessionConsent) setConsent(() => go);
    else void go();
  };

  const saveNote = async () => {
    if (!synth) return;
    const refs = synth.refs.map((r, i) => `[${i + 1}] ${r.title} — ${r.url}`).join('\n');
    await api.invoke('notes:save', { title: `Investigación: ${q}`, content: `${synth.text}\n\n---\nFuentes consultadas:\n${refs}` });
    toast('Guardado en Notas', 'ok');
  };

  return (
    <>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void run(); }}>
        <div className="omnibox grow" style={{ height: 42 }}><Search size={16} className="muted" /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="¿Qué quieres investigar?" /></div>
        <button className="btn primary" style={{ height: 42 }} disabled={busy}>{busy ? 'Consultando…' : 'Investigar'}</button>
      </form>
      <div className="row" style={{ flexWrap: 'wrap', margin: '12px 0', gap: 6 }}>
        {sources.map((s) => (
          <button key={s.id} className={`chip${chosen.has(s.id) ? ' accent' : ''}`} style={{ cursor: 'pointer' }} onClick={() => {
            const n = new Set(chosen);
            if (n.has(s.id)) n.delete(s.id); else n.add(s.id);
            setChosen(n);
          }}>{s.name} <span className="muted">· {s.category}</span></button>
        ))}
      </div>
      {reports.length > 0 && (
        <div className="card row" style={{ flexWrap: 'wrap', gap: 8 }}>
          {reports.map((r) => <span key={r.id} className={`chip ${r.ok ? 'ok' : 'bad'}`} title={r.error}>{r.name}: {r.ok ? `${r.results.length} · ${r.ms} ms` : r.error}</span>)}
          <div className="grow" />
          <span className="muted small">{picked.size} seleccionadas</span>
          <button className="btn sm" onClick={() => void synthesize(false)}><Bot size={13} />Sintetizar con IA</button>
          <button className="btn sm primary" onClick={() => void synthesize(true)} title="Descarga y lee el texto completo de las fuentes seleccionadas"><BookOpen size={13} />Leer fuentes y sintetizar</button>
        </div>
      )}
      {synth && (
        <div className="card">
          <h3><Bot size={16} />Síntesis {synth.streaming && <span className="spinner" />}</h3>
          <Markdown text={synth.text || '…'} streaming={synth.streaming} />
          <div className="sep" />
          <div className="menu-label">Referencias verificables</div>
          {synth.refs.map((r, i) => <div key={r.url} className="small"><a href={r.url} onClick={(e) => { e.preventDefault(); openUrl(r.url); }}>[{i + 1}] {r.title}</a> <span className="muted">· {r.source}</span></div>)}
          {!synth.streaming && <button className="btn sm" style={{ marginTop: 10 }} onClick={() => void saveNote()}><NotebookPen size={13} />Guardar en notas</button>}
        </div>
      )}
      <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))', marginTop: 14 }}>
        {reports.filter((r) => r.results.length).map((r) => (
          <div key={r.id} className="card" style={{ margin: 0 }}>
            <h3>{r.name} <span className="chip">{r.category}</span></h3>
            {r.results.map((x) => {
              let host = '';
              try { host = new URL(x.url).hostname.replace(/^www\./, ''); } catch { /* noop */ }
              const corr = corroboration.get(host)?.size ?? 0;
              return (
                <div key={x.url} className="list-row" style={{ alignItems: 'flex-start', padding: '8px 4px' }}>
                  <input type="checkbox" checked={picked.has(x.url)} aria-label="Usar en la síntesis" onChange={(e) => {
                    const n = new Set(picked);
                    if (e.target.checked) n.add(x.url); else n.delete(x.url);
                    setPicked(n);
                  }} style={{ marginTop: 4 }} />
                  <div className="grow">
                    <a href={x.url} onClick={(e) => { e.preventDefault(); openUrl(x.url, e.ctrlKey); }} style={{ fontWeight: 600 }}>{x.title}</a>
                    <div className="muted small ellipsis">{host}{x.date ? ` · ${x.date}` : ''}{x.authors ? ` · ${x.authors}` : ''}</div>
                    {x.snippet && <div className="small" style={{ marginTop: 3, lineHeight: 1.45 }}>{x.snippet.slice(0, 260)}</div>}
                    {corr > 1 && <span className="chip ok" style={{ marginTop: 4 }}>citado en {corr} fuentes</span>}
                  </div>
                  <div className="col" style={{ gap: 2 }}>
                    <button className="icon-btn" title="Leer aquí (texto)" aria-label="Leer" onClick={() => void api.invoke<typeof reading>('research:read', x.url).then(setReading).catch((e) => toast(errMsg(e), 'error'))}><BookOpen size={14} /></button>
                    <button className="icon-btn" title="Abrir en pestaña" aria-label="Abrir" onClick={() => openUrl(x.url, true)}><ExternalLink size={14} /></button>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {reading && (
        <Modal onClose={() => setReading(null)}>
          <h3 className="ellipsis">{reading.title}</h3>
          <div className="muted small ellipsis">{reading.url}</div>
          <div style={{ maxHeight: '60vh', overflow: 'auto', whiteSpace: 'pre-wrap', lineHeight: 1.6, marginTop: 10, userSelect: 'text' }}>{reading.text.slice(0, 60000)}</div>
        </Modal>
      )}
      {consent && (
        <Modal onClose={() => setConsent(null)}>
          <h3>¿Enviar las fuentes al proveedor de IA?</h3>
          <p className="muted">Se enviarán los títulos, resúmenes{' '}y, si elegiste leerlas, el texto de las páginas seleccionadas al proveedor externo configurado.</p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" onClick={() => setConsent(null)}>Cancelar</button>
            <button className="btn primary" autoFocus onClick={() => { const f = consent; setConsent(null); f(); }}>Enviar</button>
          </div>
        </Modal>
      )}
    </>
  );
}

function Advanced({ initial }: { initial: string }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [engines, setEngines] = useState<SearchEngineDef[]>([]);
  const [aq, setAq] = useState<AdvancedQuery>({ allWords: initial, date: 'any', vertical: 'web' });
  const [source, setSource] = useState('');
  useEffect(() => {
    void api.invoke<Settings>('settings:get').then((s) => { setSettings(s); setAq((a) => ({ ...a, engine: s.searchEngine })); });
    void api.invoke<SearchEngineDef[]>('engines:list').then(setEngines);
  }, []);
  const engine = engines.find((e) => e.id === (aq.engine ?? settings?.searchEngine)) ?? engines[0];
  const url = engine ? buildAdvancedSearchUrl(aq, engine, source) : '';
  const field = (k: keyof AdvancedQuery, label: string, ph: string) => (
    <label className="col" style={{ gap: 4 }}><span className="muted small">{label}</span><input className="input" placeholder={ph} value={(aq[k] as string) ?? ''} onChange={(e) => setAq({ ...aq, [k]: e.target.value })} /></label>
  );
  const special = aq.vertical === 'academic' || aq.vertical === 'code' ? SPECIALIZED_SOURCES[aq.vertical] : null;
  return (
    <div className="card">
      <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
        {field('allWords', 'Todas estas palabras', 'energía solar')}
        {field('exactPhrase', 'Frase exacta', 'eficiencia de paneles')}
        {field('anyWords', 'Cualquiera de estas palabras', 'perovskita silicio')}
        {field('excludeWords', 'Excluir palabras', 'venta oferta')}
        {field('site', 'Sitio o dominio', 'nature.com / .edu')}
        {field('filetype', 'Tipo de archivo', 'pdf, docx, pptx, xlsx')}
        {field('inTitle', 'En el título', '')}
        {field('inUrl', 'En la URL', '')}
        <label className="col" style={{ gap: 4 }}><span className="muted small">Idioma</span>
          <select className="select" value={aq.language ?? ''} onChange={(e) => setAq({ ...aq, language: e.target.value || undefined })}>
            <option value="">Cualquiera</option>{['es', 'en', 'pt', 'fr', 'de', 'it', 'ja', 'zh', 'ru', 'ar'].map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </label>
        <label className="col" style={{ gap: 4 }}><span className="muted small">Fecha</span>
          <select className="select" value={aq.date} onChange={(e) => setAq({ ...aq, date: e.target.value as DateFilter })}>
            <option value="any">Cualquier fecha</option><option value="day">Último día</option><option value="week">Última semana</option><option value="month">Último mes</option><option value="year">Último año</option>
          </select>
        </label>
        <label className="col" style={{ gap: 4 }}><span className="muted small">Tipo de contenido</span>
          <select className="select" value={aq.vertical} onChange={(e) => { setAq({ ...aq, vertical: e.target.value as Vertical }); setSource(''); }}>
            <option value="web">Páginas web</option><option value="images">Imágenes</option><option value="videos">Vídeos</option><option value="news">Noticias / artículos</option>
            <option value="documents">Documentos</option><option value="academic">Investigación académica</option><option value="code">Repositorios de código</option>
          </select>
        </label>
        {special ? (
          <label className="col" style={{ gap: 4 }}><span className="muted small">Fuente</span>
            <select className="select" value={source} onChange={(e) => setSource(e.target.value)}>{special.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </label>
        ) : (
          <label className="col" style={{ gap: 4 }}><span className="muted small">Motor</span>
            <select className="select" value={engine?.id ?? ''} onChange={(e) => setAq({ ...aq, engine: e.target.value })}>{engines.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
          </label>
        )}
      </div>
      <div className="sep" style={{ margin: '14px 0' }} />
      <div className="muted small">Consulta generada:</div>
      <code style={{ display: 'block', margin: '6px 0 12px', padding: 10, borderRadius: 8, background: 'var(--bg)', userSelect: 'text', wordBreak: 'break-all' }}>{buildQueryString(aq) || '—'}</code>
      <div className="row">
        <button className="btn primary" disabled={!buildQueryString(aq)} onClick={() => void api.invoke('tab:navigate', null, url)}><Search size={14} />Buscar</button>
        <button className="btn" disabled={!buildQueryString(aq)} onClick={() => openUrl(url)}>Abrir en pestaña nueva</button>
        <span className="muted small ellipsis grow">{url}</span>
      </div>
    </div>
  );
}
