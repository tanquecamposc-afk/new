import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, Braces, ClipboardCheck, Code2, Cookie, Cpu, Download, Globe, MonitorSmartphone, Network, Play, RefreshCw, Save, Send,
  ShieldCheck, SquareTerminal, Terminal, Trash2, X, FolderOpen, Eye, MousePointerClick,
} from 'lucide-react';
import { api, formatBytes, useEvent } from '../api';
import type { CertificateDetails, NetworkEntry, ProcessMetric, WindowState } from '../../shared/types';
import { errMsg, toast } from '../components/common';
import { forceLayout, layoutRefs, scheduleLayout } from './layout';

type Section = 'inspector' | 'console' | 'network' | 'security' | 'cookies' | 'performance' | 'resources' | 'dns' | 'device' | 'json' | 'api' | 'editor' | 'terminal' | 'audit';

const SECTIONS: { id: Section; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'inspector', label: 'Inspector', icon: MousePointerClick },
  { id: 'console', label: 'Consola', icon: Terminal },
  { id: 'network', label: 'Red', icon: Network },
  { id: 'security', label: 'Seguridad', icon: ShieldCheck },
  { id: 'cookies', label: 'Cookies', icon: Cookie },
  { id: 'performance', label: 'Rendimiento', icon: Activity },
  { id: 'resources', label: 'CPU/Memoria', icon: Cpu },
  { id: 'dns', label: 'DNS', icon: Globe },
  { id: 'device', label: 'Dispositivos', icon: MonitorSmartphone },
  { id: 'json', label: 'JSON', icon: Braces },
  { id: 'api', label: 'API', icon: Send },
  { id: 'editor', label: 'Editor', icon: Code2 },
  { id: 'terminal', label: 'Terminal', icon: SquareTerminal },
  { id: 'audit', label: 'Diagnóstico', icon: ClipboardCheck },
];

export function TechPanel({ state, onClose, initial }: { state: WindowState; onClose: () => void; initial?: Section }) {
  const [section, setSection] = useState<Section>(initial ?? 'network');
  const tabId = state.activeTabId;
  const tab = state.tabs.find((t) => t.id === tabId) ?? null;
  useEffect(() => {
    if (initial) setSection(initial);
  }, [initial]);

  // Adjunta CDP a la pestaña activa mientras el panel está abierto (tiempos, TLS, consola).
  useEffect(() => {
    if (tabId === null || tab?.suspended) return;
    void api.invoke('tech:attach', tabId);
  }, [tabId, tab?.suspended]);

  return (
    <aside className="side-panel" style={{ ['--panel-w' as string]: section === 'inspector' ? '560px' : '520px' }} aria-label="Developer & Technical Mode">
      <div className="panel-head">
        <h2><Code2 size={16} color="var(--accent)" />Developer &amp; Technical Mode</h2>
        <div className="grow" />
        <button className="icon-btn" aria-label="Cerrar" onClick={onClose}><X size={16} /></button>
      </div>
      <div className="tech-tabs" role="tablist">
        {SECTIONS.map((s) => (
          <button key={s.id} role="tab" aria-selected={section === s.id} className={section === s.id ? 'active' : ''} onClick={() => setSection(s.id)}>
            <s.icon size={13} />{s.label}
          </button>
        ))}
      </div>
      {tabId === null || !tab ? (
        <div className="empty">No hay pestaña activa</div>
      ) : tab.suspended ? (
        <div className="empty">La pestaña está suspendida. Actívala para inspeccionarla.</div>
      ) : (
        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column' }}>
          {section === 'inspector' && <Inspector tabId={tabId} />}
          {section === 'console' && <ConsoleView tabId={tabId} />}
          {section === 'network' && <NetworkView tabId={tabId} url={tab.url} />}
          {section === 'security' && <SecurityView tabId={tabId} />}
          {section === 'cookies' && <CookiesView tabId={tabId} url={tab.url} />}
          {section === 'performance' && <PerformanceView tabId={tabId} />}
          {section === 'resources' && <ResourcesView tabId={tabId} />}
          {section === 'dns' && <DnsView url={tab.url} />}
          {section === 'device' && <DeviceView tabId={tabId} />}
          {section === 'json' && <JsonView tabId={tabId} />}
          {section === 'api' && <ApiTester />}
          {section === 'editor' && <Editor />}
          {section === 'terminal' && <TerminalView />}
          {section === 'audit' && <AuditView tabId={tabId} url={tab.url} />}
        </div>
      )}
    </aside>
  );
}

// ---------------- Inspector (DevTools de Chromium incrustadas) ----------------
function Inspector({ tabId }: { tabId: number }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    void api.invoke('tech:devtools', tabId, true).then(() => {
      if (!alive) return;
      layoutRefs.devtools = host.current;
      layoutRefs.devtoolsTabId = tabId;
      forceLayout();
    });
    const ro = new ResizeObserver(() => scheduleLayout());
    if (host.current) ro.observe(host.current);
    return () => {
      alive = false;
      ro.disconnect();
      layoutRefs.devtools = null;
      layoutRefs.devtoolsTabId = null;
      forceLayout();
    };
  }, [tabId]);
  return (
    <>
      <div className="row small muted" style={{ padding: '6px 10px' }}>
        Elementos, estilos CSS, consola, red, rendimiento y memoria de Chromium.
        <div className="grow" />
        <button className="btn sm ghost" onClick={() => void api.invoke('tech:devtools', tabId, false).then(() => api.invoke('tab:action', 'devtools'))}>Abrir en ventana</button>
      </div>
      <div ref={host} className="devtools-host" />
    </>
  );
}

// ---------------- Consola ----------------
function ConsoleView({ tabId }: { tabId: number }) {
  const [lines, setLines] = useState<{ level: string; text: string; source: string; time: number }[]>([]);
  const [results, setResults] = useState<{ code: string; ok: boolean; value: string }[]>([]);
  const [code, setCode] = useState('');
  const [hist, setHist] = useState<string[]>([]);
  const [hIdx, setHIdx] = useState(-1);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const load = () => void api.invoke<typeof lines>('tech:console', tabId).then(setLines);
    load();
    const t = setInterval(load, 1000);
    return () => clearInterval(t);
  }, [tabId]);
  useEffect(() => end.current?.scrollIntoView(), [lines.length, results.length]);
  const run = async () => {
    if (!code.trim()) return;
    const r = await api.invoke<{ ok: boolean; value: string }>('tech:eval', tabId, code);
    setResults((x) => [...x, { code, ...r }]);
    setHist((h) => [code, ...h].slice(0, 50));
    setHIdx(-1);
    setCode('');
  };
  return (
    <div className="col" style={{ flex: 1, minHeight: 0, gap: 0 }}>
      <div className="row" style={{ padding: '6px 10px' }}>
        <span className="muted small grow">{lines.length} mensajes de la página</span>
        <button className="btn sm ghost" onClick={() => { void api.invoke('tech:consoleClear', tabId); setLines([]); setResults([]); }}><Trash2 size={13} />Limpiar</button>
      </div>
      <div className="console" style={{ flex: 1, overflow: 'auto' }}>
        {lines.map((l, i) => <div key={`l${i}`} className={`console-line ${l.level}`}>{l.text}</div>)}
        {results.map((r, i) => (
          <div key={`r${i}`}>
            <div className="console-line muted">› {r.code}</div>
            <div className={`console-line ${r.ok ? 'result' : 'error'}`}>{r.value}</div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="row" style={{ padding: 8, borderTop: '1px solid var(--border)' }}>
        <span className="mono muted">›</span>
        <textarea className="input grow" rows={2} placeholder="Expresión JavaScript (Enter para ejecutar, Shift+Enter para nueva línea)" value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void run(); }
            if (e.key === 'ArrowUp' && !code.includes('\n') && hist.length) { e.preventDefault(); const n = Math.min(hist.length - 1, hIdx + 1); setHIdx(n); setCode(hist[n]); }
            if (e.key === 'ArrowDown' && hIdx >= 0) { e.preventDefault(); const n = hIdx - 1; setHIdx(n); setCode(n >= 0 ? hist[n] : ''); }
          }} />
        <button className="icon-btn" aria-label="Ejecutar" onClick={() => void run()}><Play size={15} /></button>
      </div>
    </div>
  );
}

// ---------------- Red ----------------
function NetworkView({ tabId, url }: { tabId: number; url: string }) {
  const [entries, setEntries] = useState<NetworkEntry[]>([]);
  const [filter, setFilter] = useState('');
  const [type, setType] = useState('all');
  const [selected, setSelected] = useState<NetworkEntry | null>(null);
  const [preserve, setPreserve] = useState(false);
  useEffect(() => {
    const load = () => void api.invoke<NetworkEntry[]>('tech:network', tabId).then(setEntries);
    load();
    const t = setInterval(load, 1000);
    return () => clearInterval(t);
  }, [tabId]);
  const types: Record<string, string[]> = { all: [], doc: ['mainFrame', 'subFrame'], xhr: ['xhr'], js: ['script'], css: ['stylesheet'], img: ['image'], media: ['media', 'font'], ws: ['webSocket'], blocked: [] };
  const list = entries.filter((e) => (!filter || e.url.toLowerCase().includes(filter.toLowerCase())) && (type === 'all' || (type === 'blocked' ? e.blocked : types[type].includes(e.type))));
  const t0 = list[0]?.startedAt ?? 0;
  const span = Math.max(1, ...list.map((e) => e.startedAt + e.duration - t0));
  const total = list.reduce((s, e) => s + Math.max(0, e.encodedSize), 0);
  return (
    <div className="col" style={{ flex: 1, minHeight: 0, gap: 0 }}>
      <div className="row" style={{ padding: 8, flexWrap: 'wrap' }}>
        <input className="input grow" placeholder="Filtrar URL…" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ height: 28 }} />
        <select className="select" value={type} onChange={(e) => setType(e.target.value)} style={{ height: 28 }}>
          <option value="all">Todo</option><option value="doc">Documentos</option><option value="xhr">Fetch/XHR</option><option value="js">JS</option>
          <option value="css">CSS</option><option value="img">Imágenes</option><option value="media">Media/fuentes</option><option value="ws">WebSocket</option><option value="blocked">Bloqueadas</option>
        </select>
        <label className="row small muted" title="Mantener el registro al navegar"><input type="checkbox" checked={preserve} onChange={(e) => { setPreserve(e.target.checked); void api.invoke('tech:preserveLog', tabId, e.target.checked); }} />Conservar</label>
        <button className="icon-btn" aria-label="Limpiar" onClick={() => { void api.invoke('tech:networkClear', tabId); setEntries([]); }}><Trash2 size={14} /></button>
        <button className="icon-btn" aria-label="Recargar y capturar" onClick={() => void api.invoke('tab:reload', tabId)}><RefreshCw size={14} /></button>
        <button className="btn sm" onClick={() => void api.invoke<string | false>('tech:har', tabId).then((p) => p && toast(`HAR guardado en ${p}`, 'ok'))}><Download size={13} />HAR</button>
      </div>
      <div className="muted small" style={{ padding: '0 10px 6px' }}>{list.length} solicitudes · {formatBytes(total)} transferidos · {entries.filter((e) => e.blocked).length} bloqueadas</div>
      <div style={{ flex: selected ? '0 0 45%' : 1, overflow: 'auto', minHeight: 0 }}>
        <table className="table">
          <thead><tr><th>Nombre</th><th>Estado</th><th>Tipo</th><th>Tamaño</th><th>Tiempo</th><th>Cascada</th></tr></thead>
          <tbody>
            {list.map((e) => {
              let name = e.url;
              try {
                const u = new URL(e.url);
                name = u.pathname.split('/').pop() || u.host;
              } catch { /* noop */ }
              const st = e.blocked ? 'err' : e.error ? 'err' : String(e.status)[0];
              return (
                <tr key={e.id} className={`clickable${selected?.id === e.id ? ' sel' : ''}`} onClick={() => setSelected(e)} title={e.url}>
                  <td className="ellipsis" style={{ maxWidth: 160 }}>{name}</td>
                  <td className={`status-${st}`}>{e.blocked ? 'bloqueada' : e.error ? e.error.replace('net::', '') : e.status}</td>
                  <td className="muted">{e.type}</td>
                  <td className="muted">{e.fromCache ? 'caché' : e.encodedSize >= 0 ? formatBytes(e.encodedSize) : '—'}</td>
                  <td className="muted">{e.duration} ms</td>
                  <td><div className="waterfall"><span style={{ left: `${((e.startedAt - t0) / span) * 100}%`, width: `${Math.max(1, (e.duration / span) * 100)}%`, background: e.blocked || e.error ? 'var(--danger)' : undefined }} /></div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {list.length === 0 && <div className="empty small">Sin solicitudes. Recarga la página para capturarlas{url.startsWith('nexus://') ? ' (las páginas internas no generan tráfico de red)' : ''}.</div>}
      </div>
      {selected && (
        <div style={{ flex: 1, overflow: 'auto', borderTop: '1px solid var(--border)', padding: 10, minHeight: 0 }}>
          <div className="row"><strong className="grow ellipsis">{selected.method} {selected.url}</strong><button className="icon-btn" aria-label="Cerrar detalle" onClick={() => setSelected(null)}><X size={14} /></button></div>
          <dl className="kv" style={{ marginTop: 8 }}>
            <dt>Estado</dt><dd>{selected.status} {selected.statusText} {selected.error ?? ''}</dd>
            <dt>Protocolo</dt><dd>{selected.protocol || '—'}</dd>
            <dt>IP remota</dt><dd>{selected.remoteIp || '— (abre el panel antes de cargar para capturarla)'}</dd>
            <dt>Tipo MIME</dt><dd>{selected.mimeType || '—'}</dd>
            <dt>Inicio</dt><dd>{new Date(selected.startedAt).toLocaleTimeString('es')}</dd>
            <dt>Duración</dt><dd>{selected.duration} ms</dd>
          </dl>
          {selected.timing && (
            <>
              <h4 style={{ margin: '12px 0 6px' }}>Tiempos</h4>
              <dl className="kv">
                {Object.entries(selected.timing).map(([k, v]) => <Fragment key={`k${k}`}><dt>{({ blocked: 'En cola', dns: 'DNS', connect: 'Conexión', ssl: 'TLS', send: 'Envío', wait: 'Espera (TTFB)', receive: 'Descarga' } as Record<string, string>)[k]}</dt><dd>{v < 0 ? '—' : `${v.toFixed(1)} ms`}</dd></Fragment>)}
              </dl>
            </>
          )}
          <h4 style={{ margin: '12px 0 6px' }}>Cabeceras de respuesta</h4>
          <dl className="kv">{Object.entries(selected.responseHeaders).map(([k, v]) => <Fragment key={`rk${k}`}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
          <h4 style={{ margin: '12px 0 6px' }}>Cabeceras de solicitud</h4>
          <dl className="kv">{Object.entries(selected.requestHeaders).map(([k, v]) => <Fragment key={`qk${k}`}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
          {selected.postData && (<><h4 style={{ margin: '12px 0 6px' }}>Cuerpo enviado</h4><pre className="mono small" style={{ whiteSpace: 'pre-wrap', userSelect: 'text' }}>{selected.postData}</pre></>)}
        </div>
      )}
    </div>
  );
}

// ---------------- Seguridad ----------------
function SecurityView({ tabId }: { tabId: number }) {
  const [info, setInfo] = useState<{ security: string; certificate: CertificateDetails | null; url: string } | null>(null);
  useEffect(() => void api.invoke<typeof info>('tech:security', tabId).then(setInfo), [tabId]);
  if (!info) return null;
  const c = info.certificate;
  const days = c ? Math.floor((c.validTo * 1000 - Date.now()) / 86400000) : 0;
  return (
    <div className="tech-section">
      <div className="row">
        <span className={`chip ${info.security === 'secure' ? 'ok' : info.security === 'internal' ? 'accent' : 'bad'}`}>{({ secure: 'Conexión segura', insecure: 'No segura (HTTP)', 'cert-error': 'Certificado no válido', internal: 'Página interna', blocked: 'Bloqueada', unknown: 'Desconocido' } as Record<string, string>)[info.security]}</span>
        <button className="btn sm ghost" onClick={() => void api.invoke<typeof info>('tech:security', tabId).then(setInfo)}><RefreshCw size={13} />Actualizar</button>
      </div>
      {!c && <div className="muted">No hay certificado (página sin TLS o aún no capturado). Recarga con el panel abierto para obtener los detalles de TLS.</div>}
      {c && (
        <div className="card">
          <h3><ShieldCheck size={16} />Certificado TLS</h3>
          <dl className="kv">
            <dt>Sujeto</dt><dd>{c.subject}</dd>
            <dt>Emisor</dt><dd>{c.issuer}</dd>
            <dt>Válido desde</dt><dd>{new Date(c.validFrom * 1000).toLocaleString('es')}</dd>
            <dt>Válido hasta</dt><dd>{new Date(c.validTo * 1000).toLocaleString('es')} ({days} días)</dd>
            {c.protocol && <><dt>Protocolo</dt><dd>{c.protocol}</dd></>}
            {c.cipher && <><dt>Cifrado</dt><dd>{c.cipher}</dd></>}
            {c.keyExchange && <><dt>Intercambio de claves</dt><dd>{c.keyExchange}</dd></>}
            {c.sanList && <><dt>Nombres alternativos</dt><dd>{c.sanList.slice(0, 20).join(', ')}</dd></>}
            {c.certificateTransparency && <><dt>Transparencia / error</dt><dd>{c.certificateTransparency}</dd></>}
            {c.fingerprint && <><dt>Huella</dt><dd>{c.fingerprint}</dd></>}
            {c.serialNumber && <><dt>N.º de serie</dt><dd>{c.serialNumber}</dd></>}
          </dl>
        </div>
      )}
    </div>
  );
}

// ---------------- Cookies ----------------
interface CookieRow { name: string; value: string; domain?: string; path?: string; secure?: boolean; httpOnly?: boolean; sameSite: string; expirationDate?: number; session?: boolean }
function CookiesView({ tabId, url }: { tabId: number; url: string }) {
  const [cookies, setCookies] = useState<CookieRow[]>([]);
  const [edit, setEdit] = useState<{ name: string; value: string } | null>(null);
  const load = () => void api.invoke<CookieRow[]>('tech:cookies', tabId).then(setCookies);
  useEffect(load, [tabId, url]);
  if (!/^https?:/.test(url)) return <div className="empty">Las cookies solo aplican a páginas http(s)</div>;
  return (
    <div className="tech-section" style={{ flex: 1 }}>
      <div className="row">
        <span className="muted small grow">{cookies.length} cookies para {new URL(url).hostname}</span>
        <button className="btn sm" onClick={() => setEdit({ name: '', value: '' })}>Añadir</button>
        <button className="icon-btn" aria-label="Actualizar" onClick={load}><RefreshCw size={14} /></button>
      </div>
      {edit && (
        <div className="card row" style={{ padding: 8 }}>
          <input className="input" placeholder="Nombre" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} style={{ width: 120 }} />
          <input className="input grow" placeholder="Valor" value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} />
          <button className="btn sm primary" onClick={() => void api.invoke('tech:cookieSet', tabId, { name: edit.name, value: edit.value, path: '/' }).then(() => { setEdit(null); load(); }).catch((e) => toast(errMsg(e), 'error'))}>Guardar</button>
          <button className="icon-btn" aria-label="Cancelar" onClick={() => setEdit(null)}><X size={14} /></button>
        </div>
      )}
      <div style={{ overflow: 'auto' }}>
        <table className="table">
          <thead><tr><th>Nombre</th><th>Valor</th><th>Dominio</th><th>Flags</th><th>Caduca</th><th /></tr></thead>
          <tbody>
            {cookies.map((c) => (
              <tr key={`${c.domain}${c.path}${c.name}`}>
                <td className="mono">{c.name}</td>
                <td className="mono ellipsis" style={{ maxWidth: 140 }} title={c.value}>{c.value}</td>
                <td className="muted">{c.domain}{c.path}</td>
                <td className="small">{[c.secure && 'Secure', c.httpOnly && 'HttpOnly', c.sameSite !== 'unspecified' && `SameSite=${c.sameSite}`].filter(Boolean).join(' · ')}</td>
                <td className="muted small">{c.session ? 'Sesión' : c.expirationDate ? new Date(c.expirationDate * 1000).toLocaleDateString('es') : '—'}</td>
                <td><button className="icon-btn" aria-label={`Eliminar ${c.name}`} onClick={() => void api.invoke('tech:cookieRemove', tabId, c.name, c.domain, c.path).then(load)}><Trash2 size={13} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------- Rendimiento ----------------
function PerformanceView({ tabId }: { tabId: number }) {
  const [r, setR] = useState<{ page: Record<string, any>; metrics: Record<string, number> } | null>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const [err, setErr] = useState('');
  const load = () => void api.invoke<typeof r>('tech:performance', tabId).then((x) => { setR(x); setErr(''); }).catch((e) => setErr(errMsg(e)));
  useEffect(load, [tabId]);
  const n = r?.page?.navigation;
  const rating = (v: number | null | undefined, good: number, poor: number) => (v === null || v === undefined ? '' : v <= good ? 'ok' : v <= poor ? 'warn' : 'bad');
  return (
    <div className="tech-section">
      <div className="row"><span className="grow muted small">Métricas reales de la página (Navigation Timing + CDP)</span><button className="btn sm" onClick={load}><RefreshCw size={13} />Medir</button></div>
      {err && <div className="chip bad">{err}</div>}
      {r && (
        <>
          <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            <div className="stat"><div className="l">TTFB</div><div className="v">{n?.ttfb ?? '—'}<span className="small muted"> ms</span></div><span className={`chip ${rating(n?.ttfb, 800, 1800)}`}>{n?.protocol || ''}</span></div>
            <div className="stat"><div className="l">FCP</div><div className="v">{r.page.paints?.['first-contentful-paint'] ?? '—'}<span className="small muted"> ms</span></div><span className={`chip ${rating(r.page.paints?.['first-contentful-paint'], 1800, 3000)}`}>paint</span></div>
            <div className="stat"><div className="l">LCP</div><div className="v">{r.page.lcp ?? '—'}<span className="small muted"> ms</span></div><span className={`chip ${rating(r.page.lcp, 2500, 4000)}`}>contenido</span></div>
          </div>
          <div className="card">
            <h3>Carga</h3>
            <dl className="kv">
              <dt>DOM interactivo</dt><dd>{n?.domInteractive ?? '—'} ms</dd>
              <dt>DOMContentLoaded</dt><dd>{n?.domContentLoaded ?? '—'} ms</dd>
              <dt>Load</dt><dd>{n?.load ?? '—'} ms</dd>
              <dt>Recursos</dt><dd>{r.page.resources.count} · {formatBytes(r.page.resources.bytes)}</dd>
              <dt>Nodos DOM</dt><dd>{r.page.dom.nodes} ({r.page.dom.scripts} scripts, {r.page.dom.images} imágenes)</dd>
            </dl>
          </div>
          <div className="card">
            <h3>Motor (CDP)</h3>
            <dl className="kv">
              <dt>Heap JS usado</dt><dd>{r.metrics.jsHeapUsedMB} MB / {r.metrics.jsHeapTotalMB} MB</dd>
              <dt>Listeners JS</dt><dd>{r.metrics.listeners}</dd>
              <dt>Layouts</dt><dd>{r.metrics.layoutCount} ({r.metrics.layoutDurationMs} ms)</dd>
              <dt>Recalc. estilos</dt><dd>{r.metrics.recalcStyleCount}</dd>
              <dt>Tiempo de script</dt><dd>{r.metrics.scriptDurationMs} ms</dd>
              <dt>Tiempo de tareas</dt><dd>{r.metrics.taskDurationMs} ms</dd>
            </dl>
          </div>
          <div className="card">
            <h3>Recursos por tipo</h3>
            {Object.entries(r.page.resources.byType as Record<string, { count: number; bytes: number }>).map(([k, v]) => (
              <div key={k} className="row small" style={{ padding: '3px 0' }}><span style={{ width: 110 }}>{k}</span><div className="hbar grow"><span style={{ width: `${Math.min(100, (v.bytes / Math.max(1, r.page.resources.bytes)) * 100)}%` }} /></div><span className="muted" style={{ width: 120, textAlign: 'right' }}>{v.count} · {formatBytes(v.bytes)}</span></div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ---------------- CPU / memoria ----------------
function ResourcesView({ tabId }: { tabId: number }) {
  const [m, setM] = useState<{ processes: ProcessMetric[]; totals: { cpu: number; memoryMB: number; systemTotalMB: number } } | null>(null);
  useEffect(() => {
    const load = () => void api.invoke<typeof m>('metrics:get').then(setM);
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, []);
  const mine = m?.processes.find((p) => p.tabIds.includes(tabId));
  return (
    <div className="tech-section">
      {mine ? (
        <div className="grid-cards" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="stat"><div className="l"><Cpu size={14} />CPU de esta pestaña</div><div className="v">{mine.cpu}%</div><div className="meter"><span style={{ width: `${Math.min(100, mine.cpu)}%` }} /></div></div>
          <div className="stat"><div className="l">Memoria (proceso)</div><div className="v">{mine.memoryMB}<span className="small muted"> MB</span></div><div className="meter"><span style={{ width: `${Math.min(100, (mine.memoryMB / 1024) * 100)}%` }} /></div></div>
        </div>
      ) : <div className="muted">Midiendo…</div>}
      {mine && <div className="muted small">PID {mine.pid} · comparte proceso con: {mine.tabTitles.join(', ')}</div>}
      <div className="row">
        <button className="btn sm danger" onClick={() => void api.invoke('metrics:killTab', tabId).then(() => toast('Proceso finalizado; puedes recargar la pestaña', 'ok'))}>Finalizar proceso de la pestaña</button>
        <button className="btn sm" onClick={() => void api.invoke('internal:open', 'control')}>Centro de control</button>
      </div>
      {m && <div className="muted small">Total navegador: {m.totals.cpu}% CPU · {m.totals.memoryMB} MB de {m.totals.systemTotalMB} MB</div>}
    </div>
  );
}

// ---------------- DNS ----------------
function DnsView({ url }: { url: string }) {
  let initial = '';
  try { initial = new URL(url).hostname; } catch { /* noop */ }
  const [host, setHost] = useState(initial);
  const [r, setR] = useState<{ host: string; system: { type: string; records: string[]; error?: string; ms: number }[]; doh: { server: string; ms: number; answers: { type: string; data: string; ttl: number }[]; error?: string; dnssec?: boolean } | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = () => {
    setBusy(true);
    void api.invoke<typeof r>('tech:dns', host).then(setR).catch((e) => toast(errMsg(e), 'error')).finally(() => setBusy(false));
  };
  return (
    <div className="tech-section">
      <div className="row"><input className="input grow" value={host} onChange={(e) => setHost(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run()} placeholder="dominio.com" /><button className="btn sm primary" onClick={run} disabled={busy || !host}>{busy ? 'Consultando…' : 'Consultar'}</button></div>
      {r && (
        <>
          <div className="card">
            <h3>Resolvedor del sistema</h3>
            <table className="table"><tbody>
              {r.system.map((s) => (
                <tr key={s.type}><td style={{ width: 60 }}><strong>{s.type}</strong></td><td className="mono small">{s.records.length ? s.records.join('\n') : <span className="muted">{s.error ?? 'sin registros'}</span>}</td><td className="muted small" style={{ width: 60 }}>{s.ms} ms</td></tr>
              ))}
            </tbody></table>
          </div>
          {r.doh && (
            <div className="card">
              <h3>DNS sobre HTTPS {r.doh.dnssec && <span className="chip ok">DNSSEC validado</span>}</h3>
              <div className="muted small">{r.doh.server} · {r.doh.ms} ms</div>
              {r.doh.error ? <div className="chip bad" style={{ marginTop: 8 }}>{r.doh.error}</div> : (
                <table className="table" style={{ marginTop: 8 }}><tbody>{r.doh.answers.map((a, i) => <tr key={i}><td>{a.type}</td><td className="mono small">{a.data}</td><td className="muted small">TTL {a.ttl}</td></tr>)}</tbody></table>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---------------- Dispositivos ----------------
function DeviceView({ tabId }: { tabId: number }) {
  const [devices, setDevices] = useState<Record<string, { name: string; width: number; height: number; dpr: number; mobile: boolean }>>({});
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => void api.invoke<typeof devices>('tech:devices').then(setDevices), []);
  const set = (id: string | null) => {
    setCurrent(id);
    void api.invoke('tech:emulate', tabId, id);
  };
  return (
    <div className="tech-section">
      <div className="muted small">Emula pantalla, densidad de píxeles, táctil y user-agent. La pestaña se recarga al cambiar.</div>
      <div className="grid-cards" style={{ gridTemplateColumns: '1fr 1fr' }}>
        {Object.entries(devices).map(([id, d]) => (
          <button key={id} className={`theme-swatch${current === id ? ' sel' : ''}`} style={{ textAlign: 'left', background: 'var(--surface-2)' }} onClick={() => set(id)}>
            <div style={{ fontWeight: 600 }}>{d.name}</div>
            <div className="muted small">{d.width}×{d.height} · {d.dpr}x {d.mobile ? '· táctil' : ''}</div>
          </button>
        ))}
      </div>
      <button className="btn" onClick={() => set(null)} disabled={!current}>Desactivar emulación</button>
    </div>
  );
}

// ---------------- JSON ----------------
function JsonNode({ k, v, depth }: { k?: string; v: unknown; depth: number }) {
  const [open, setOpen] = useState(depth < 2);
  const key = k !== undefined ? <><span className="k">{JSON.stringify(k)}</span>: </> : null;
  if (v === null) return <div style={{ paddingLeft: depth ? 14 : 0 }}>{key}<span className="z">null</span></div>;
  if (typeof v === 'string') return <div style={{ paddingLeft: depth ? 14 : 0 }}>{key}<span className="s">{JSON.stringify(v)}</span></div>;
  if (typeof v === 'number') return <div style={{ paddingLeft: depth ? 14 : 0 }}>{key}<span className="n">{v}</span></div>;
  if (typeof v === 'boolean') return <div style={{ paddingLeft: depth ? 14 : 0 }}>{key}<span className="b">{String(v)}</span></div>;
  const isArr = Array.isArray(v);
  const entries = isArr ? (v as unknown[]).map((x, i) => [String(i), x] as const) : Object.entries(v as object);
  return (
    <div style={{ paddingLeft: depth ? 14 : 0 }}>
      <span className="toggle" onClick={() => setOpen(!open)}>{open ? '▾' : '▸'}</span>{key}{isArr ? '[' : '{'}
      {!open && <span className="z"> {entries.length} {isArr ? 'elementos' : 'claves'} </span>}
      {open && entries.slice(0, 2000).map(([ck, cv]) => <JsonNode key={ck} k={isArr ? undefined : ck} v={cv} depth={depth + 1} />)}
      {isArr ? ']' : '}'}
    </div>
  );
}

function JsonView({ tabId }: { tabId: number }) {
  const [text, setText] = useState('');
  const parsed = useMemo(() => {
    if (!text.trim()) return { ok: true, value: undefined as unknown, error: '' };
    try {
      return { ok: true, value: JSON.parse(text) as unknown, error: '' };
    } catch (e) {
      return { ok: false, value: undefined, error: (e as Error).message };
    }
  }, [text]);
  return (
    <div className="tech-section" style={{ flex: 1 }}>
      <div className="row">
        <button className="btn sm" onClick={() => void api.invoke<string>('tech:pageText', tabId).then(setText)}><Eye size={13} />Cargar de la página</button>
        <button className="btn sm" onClick={() => parsed.ok && parsed.value !== undefined && setText(JSON.stringify(parsed.value, null, 2))}>Formatear</button>
        <button className="btn sm" onClick={() => parsed.ok && parsed.value !== undefined && setText(JSON.stringify(parsed.value))}>Minificar</button>
        <div className="grow" />
        {!parsed.ok && <span className="chip bad">{parsed.error}</span>}
      </div>
      <textarea className="input" rows={7} placeholder="Pega JSON aquí…" value={text} onChange={(e) => setText(e.target.value)} />
      {parsed.ok && parsed.value !== undefined && <div className="card json-tree" style={{ overflow: 'auto' }}><JsonNode v={parsed.value} depth={0} /></div>}
    </div>
  );
}

// ---------------- Probador de APIs ----------------
interface ApiResp { status: number; statusText: string; headers: Record<string, string>; body: string; size: number; timeMs: number; ttfbMs: number; contentType: string }
function ApiTester() {
  const [method, setMethod] = useState('GET');
  const [url, setUrl] = useState('https://api.github.com/repos/electron/electron');
  const [headers, setHeaders] = useState('Accept: application/json');
  const [body, setBody] = useState('');
  const [resp, setResp] = useState<ApiResp | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saved, setSaved] = useState<{ id: number; name: string; method: string; url: string; headers: string; body: string }[]>([]);
  const loadSaved = () => void api.invoke<typeof saved>('tech:apiSaved').then(setSaved);
  useEffect(loadSaved, []);
  const send = async () => {
    setBusy(true);
    try {
      setResp(await api.invoke<ApiResp>('tech:api', { method, url, headers, body }));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  let pretty = resp?.body ?? '';
  if (resp && /json/.test(resp.contentType)) {
    try { pretty = JSON.stringify(JSON.parse(resp.body), null, 2); } catch { /* noop */ }
  }
  return (
    <div className="tech-section">
      <div className="row">
        <select className="select" value={method} onChange={(e) => setMethod(e.target.value)} style={{ width: 96 }}>
          {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].map((m) => <option key={m}>{m}</option>)}
        </select>
        <input className="input grow" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void send()} aria-label="URL" />
        <button className="btn primary sm" onClick={() => void send()} disabled={busy}><Send size={13} />{busy ? '…' : 'Enviar'}</button>
      </div>
      <textarea className="input" rows={3} value={headers} onChange={(e) => setHeaders(e.target.value)} placeholder="Cabecera: valor (una por línea)" aria-label="Cabeceras" />
      {!['GET', 'HEAD'].includes(method) && <textarea className="input" rows={4} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Cuerpo de la petición" aria-label="Cuerpo" />}
      <div className="row">
        <input className="input" style={{ width: 150, height: 26 }} placeholder="Nombre…" value={saveName} onChange={(e) => setSaveName(e.target.value)} aria-label="Nombre para guardar" />
        <button className="btn sm ghost" onClick={() => void api.invoke('tech:apiSave', { name: saveName.trim() || `${method} ${url}`, method, url, headers, body }).then(() => { setSaveName(''); loadSaved(); toast('Petición guardada', 'ok'); })}><Save size={13} />Guardar</button>
        {saved.length > 0 && (
          <select className="select grow" value="" onChange={(e) => { const r = saved.find((s) => String(s.id) === e.target.value); if (r) { setMethod(r.method); setUrl(r.url); setHeaders(r.headers); setBody(r.body); } }}>
            <option value="">Peticiones guardadas…</option>
            {saved.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
      </div>
      {resp && (
        <div className="card">
          <div className="row"><span className={`chip ${resp.status < 300 ? 'ok' : resp.status < 400 ? 'accent' : 'bad'}`}>{resp.status} {resp.statusText}</span><span className="muted small">{resp.timeMs} ms (TTFB {resp.ttfbMs} ms) · {formatBytes(resp.size)}</span></div>
          <details style={{ margin: '8px 0' }}><summary className="muted small">Cabeceras ({Object.keys(resp.headers).length})</summary><dl className="kv">{Object.entries(resp.headers).map(([k, v]) => <Fragment key={`k${k}`}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl></details>
          <pre className="mono small" style={{ maxHeight: 360, overflow: 'auto', whiteSpace: 'pre-wrap', userSelect: 'text', margin: 0 }}>{pretty}</pre>
        </div>
      )}
    </div>
  );
}

// ---------------- Editor local HTML/CSS/JS ----------------
function Editor() {
  const [html, setHtml] = useState('<h1>Hola NEXUS</h1>\n<p>Edita y observa la vista previa en vivo.</p>\n<button id="b">Púlsame</button>');
  const [css, setCss] = useState('body { font-family: system-ui; padding: 24px; }\nh1 { color: #6c8cff; }');
  const [js, setJs] = useState("document.getElementById('b').onclick = () => alert('¡Funciona!');");
  const [tab, setTab] = useState<'html' | 'css' | 'js'>('html');
  const doc = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${html}<script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
  const value = tab === 'html' ? html : tab === 'css' ? css : js;
  const setValue = tab === 'html' ? setHtml : tab === 'css' ? setCss : setJs;
  return (
    <div className="tech-section" style={{ flex: 1 }}>
      <div className="row">
        {(['html', 'css', 'js'] as const).map((t) => <button key={t} className={`btn sm${tab === t ? ' primary' : ''}`} onClick={() => setTab(t)}>{t.toUpperCase()}</button>)}
        <div className="grow" />
        <button className="btn sm ghost" onClick={() => void api.invoke<{ name: string; content: string } | null>('tech:openFile').then((f) => {
          if (!f) return;
          if (f.name.endsWith('.css')) { setCss(f.content); setTab('css'); } else if (f.name.endsWith('.js')) { setJs(f.content); setTab('js'); } else { setHtml(f.content); setTab('html'); }
        }).catch((e) => toast(errMsg(e), 'error'))}><FolderOpen size={13} />Abrir</button>
        <button className="btn sm ghost" onClick={() => void api.invoke('tech:saveFile', 'pagina.html', doc)}><Save size={13} />Guardar</button>
        <button className="btn sm" onClick={() => void api.invoke('tech:openEditorPreview', doc)}>Abrir en pestaña</button>
      </div>
      <textarea className="input" spellCheck={false} rows={10} value={value} onChange={(e) => setValue(e.target.value)} style={{ minHeight: 180 }} aria-label={`Código ${tab}`}
        onKeyDown={(e) => {
          if (e.key === 'Tab') {
            e.preventDefault();
            const t = e.currentTarget;
            const s = t.selectionStart;
            setValue(value.slice(0, s) + '  ' + value.slice(t.selectionEnd));
            requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = s + 2; });
          }
        }} />
      <div className="muted small">Vista previa aislada (sandbox sin acceso a NEXUS ni a cookies):</div>
      <iframe title="Vista previa" sandbox="allow-scripts allow-modals" srcDoc={doc} style={{ width: '100%', flex: 1, minHeight: 220, border: '1px solid var(--border)', borderRadius: 10, background: '#fff' }} />
    </div>
  );
}

// ---------------- Terminal ----------------
function TerminalView() {
  const [id, setId] = useState<string | null>(null);
  const [out, setOut] = useState('');
  const [line, setLine] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEvent<{ id: string; data: string }>('terminal:data', (d) => d.id === id && setOut((o) => (o + d.data.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '')).slice(-200000)), [id]);
  useEvent<{ id: string; code: number }>('terminal:exit', (d) => {
    if (d.id === id) {
      setOut((o) => `${o}\n[proceso finalizado con código ${d.code}]\n`);
      setId(null);
    }
  }, [id]);
  useEffect(() => ref.current?.scrollTo({ top: ref.current.scrollHeight }), [out]);
  useEffect(() => () => { if (id) void api.invoke('terminal:kill', id); }, [id]);
  if (!id) {
    return (
      <div className="tech-section">
        <div className="card">
          <h3><SquareTerminal size={16} />Terminal integrada</h3>
          <p className="muted small">Ejecuta comandos con los permisos de tu usuario. Está desactivada por defecto y requiere confirmación cada vez. Ninguna página web puede acceder a ella.</p>
          <button className="btn primary" onClick={() => void api.invoke<string>('terminal:start').then((x) => { setId(x); setOut(''); }).catch((e) => toast(errMsg(e), 'error'))}>Abrir terminal</button>
        </div>
        {out && <div className="terminal">{out}</div>}
      </div>
    );
  }
  return (
    <div className="tech-section" style={{ flex: 1 }}>
      <div ref={ref} className="terminal">{out}</div>
      <div className="row">
        <span className="mono muted">$</span>
        <input className="input grow mono" autoFocus value={line} onChange={(e) => setLine(e.target.value)} aria-label="Comando"
          onKeyDown={(e) => {
            if (e.key === 'Enter') { void api.invoke('terminal:input', id, `${line}\n`); setOut((o) => `${o}$ ${line}\n`); setLine(''); }
            if (e.key === 'c' && e.ctrlKey) { void api.invoke('terminal:input', id, '\x03'); }
          }} />
        <button className="btn sm danger" onClick={() => void api.invoke('terminal:kill', id)}>Cerrar</button>
      </div>
    </div>
  );
}

// ---------------- Diagnóstico ----------------
function AuditView({ tabId, url }: { tabId: number; url: string }) {
  const [r, setR] = useState<{ findings: { id: string; severity: string; title: string; detail: string }[]; score: number } | null>(null);
  const run = () => void api.invoke<typeof r>('tech:audit', tabId).then(setR).catch((e) => toast(errMsg(e), 'error'));
  useEffect(run, [tabId, url]);
  return (
    <div className="tech-section">
      <div className="muted small">Diagnóstico pasivo de seguridad y rendimiento basado en el tráfico ya observado. Úsalo en sitios propios o con autorización; no realiza ataques ni escaneos.</div>
      <div className="row"><button className="btn sm" onClick={run}><RefreshCw size={13} />Analizar</button><button className="btn sm ghost" onClick={() => void api.invoke('tab:reload', tabId).then(() => setTimeout(run, 2500))}>Recargar y analizar</button><div className="grow" />{r && <span className={`chip ${r.score >= 80 ? 'ok' : r.score >= 55 ? 'warn' : 'bad'}`} style={{ fontSize: '1em', height: 26 }}>Puntuación {r.score}/100</span>}</div>
      {r?.findings.map((f) => (
        <div key={f.id} className="finding"><span className={`dot ${f.severity}`} /><div className="grow"><div style={{ fontWeight: 600 }}>{f.title}</div><div className="muted small" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{f.detail}</div></div></div>
      ))}
    </div>
  );
}
