import { useEffect, useRef, useState } from 'react';
import { Activity, Cpu, Download, Globe, HardDrive, Layers, Moon, Network, Shield, ShieldCheck, Skull, X, CheckCircle2, XCircle } from 'lucide-react';
import { api, formatBytes } from '../api';
import type { ProcessMetric } from '../../shared/types';
import { PageShell } from '../components/PageShell';
import { toast } from '../components/common';

interface Summary {
  profile: { name: string; isPrivate: boolean };
  tabs: { total: number; suspended: number; audible: number; windows: number; allWindows: number };
  blocked: { session: number; total: number; top: { domain: string; count: number }[] };
  downloads: { active: number };
  dns: { mode: string; server: string; provider: string };
  privacy: Record<string, unknown> & { vault: { backend: string; weak: boolean }; clearOnExit: Record<string, boolean> };
  adblockRules: Record<string, number>;
  stats: { perDay: { day: string; count: number }[]; topDomains: { domain: string; count: number }[]; totalVisits: number; historyEntries: number } | null;
  connections: number;
  hosts: { host: string; count: number; bytes: number; ips: string[] }[];
}
interface Metrics { processes: ProcessMetric[]; totals: { cpu: number; memoryMB: number; systemTotalMB: number; systemFreeMB: number; cores: number; uptime: number } }

function Sparkline({ values, max }: { values: number[]; max: number }) {
  const w = 220;
  const h = 40;
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * w},${h - (Math.min(v, max) / Math.max(1, max)) * (h - 4) - 2}`).join(' ');
  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true" style={{ marginTop: 8 }}>
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function ControlCenter() {
  const [m, setM] = useState<Metrics | null>(null);
  const [s, setS] = useState<Summary | null>(null);
  const hist = useRef<{ cpu: number[]; mem: number[] }>({ cpu: [], mem: [] });
  const [, force] = useState(0);
  const load = () => {
    void api.invoke<Metrics>('metrics:get').then((x) => {
      hist.current.cpu = [...hist.current.cpu, x.totals.cpu].slice(-60);
      hist.current.mem = [...hist.current.mem, x.totals.memoryMB].slice(-60);
      setM(x);
      force((n) => n + 1);
    });
    void api.invoke<Summary>('control:summary').then(setS);
  };
  useEffect(() => {
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, []);

  const memPct = m ? (m.totals.memoryMB / m.totals.systemTotalMB) * 100 : 0;
  const maxDay = Math.max(1, ...(s?.stats?.perDay.map((d) => d.count) ?? [1]));
  const p = s?.privacy;
  const checks: [string, boolean][] = p ? [
    ['Bloqueo de anuncios', Boolean(p.adblock)], ['Protección contra rastreadores', Boolean(p.trackerProtection)], ['Cookies de terceros bloqueadas', Boolean(p.blockThirdPartyCookies)],
    ['Actualización a HTTPS', Boolean(p.httpsUpgrade)], ['Protección contra sitios maliciosos', Boolean(p.maliciousSiteProtection)], ['DNS cifrado (DoH)', p.doh !== 'off'],
    ['Global Privacy Control', Boolean(p.gpc)], ['Contraseñas en llavero del sistema', !p.vault.weak],
  ] : [];
  const score = checks.length ? Math.round((checks.filter((c) => c[1]).length / checks.length) * 100) : 0;

  return (
    <PageShell>
      <h2>Centro de control</h2>
      <p className="lead">Recursos, procesos, red y privacidad en tiempo real{s ? ` · Perfil ${s.profile.name}` : ''}.</p>
      <div className="grid-cards">
        <div className="stat"><div className="l"><Cpu size={14} />CPU del navegador</div><div className="v">{m?.totals.cpu ?? '—'}%</div><Sparkline values={hist.current.cpu} max={Math.max(100, ...hist.current.cpu)} /></div>
        <div className="stat"><div className="l"><HardDrive size={14} />Memoria</div><div className="v">{m ? formatBytes(m.totals.memoryMB * 1048576) : '—'}</div><div className="meter"><span style={{ width: `${Math.min(100, memPct)}%` }} /></div><div className="muted small" style={{ marginTop: 6 }}>{m ? `${memPct.toFixed(1)}% de ${formatBytes(m.totals.systemTotalMB * 1048576)} · ${m.totals.cores} núcleos` : ''}</div></div>
        <div className="stat"><div className="l"><Layers size={14} />Pestañas abiertas</div><div className="v">{s?.tabs.total ?? '—'}</div><div className="muted small">{s ? `${s.tabs.suspended} suspendidas · ${s.tabs.audible} con audio · ${s.tabs.allWindows} ventanas` : ''}</div></div>
        <div className="stat"><div className="l"><Shield size={14} />Rastreadores y anuncios bloqueados</div><div className="v">{s?.blocked.total.toLocaleString('es') ?? '—'}</div><div className="muted small">{s ? `${s.blocked.session} en esta sesión · últimos 30 días` : ''}</div></div>
        <div className="stat"><div className="l"><Network size={14} />Solicitudes registradas</div><div className="v">{s?.connections ?? '—'}</div><div className="muted small">{s?.hosts.length ?? 0} hosts distintos</div></div>
        <div className="stat"><div className="l"><Download size={14} />Descargas activas</div><div className="v">{s?.downloads.active ?? '—'}</div></div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <h3><Activity size={16} />Procesos</h3>
        <div className="row" style={{ marginBottom: 8 }}>
          <span className="muted small grow">Cada pestaña se ejecuta en un proceso aislado (sandbox de Chromium). Finalizar un proceso solo afecta a sus pestañas.</span>
          <button className="btn sm" onClick={() => void api.invoke<number>('metrics:suspendIdle').then((n) => toast(`${n} pestaña(s) suspendidas`, 'ok'))}><Moon size={13} />Suspender inactivas</button>
        </div>
        <div style={{ maxHeight: 380, overflow: 'auto' }}>
          <table className="table">
            <thead><tr><th>Proceso</th><th>Tipo</th><th>PID</th><th>CPU</th><th>Memoria</th><th /></tr></thead>
            <tbody>
              {m?.processes.map((pr) => (
                <tr key={pr.pid}>
                  <td className="ellipsis" style={{ maxWidth: 340 }} title={pr.name}>{pr.name}</td>
                  <td className="muted">{pr.type}</td>
                  <td className="mono muted">{pr.pid}</td>
                  <td style={{ color: pr.cpu > 50 ? 'var(--danger)' : pr.cpu > 15 ? 'var(--warning)' : undefined }}>{pr.cpu}%</td>
                  <td style={{ color: pr.memoryMB > 800 ? 'var(--warning)' : undefined }}>{pr.memoryMB} MB</td>
                  <td>
                    {pr.tabIds.length > 0 && (
                      <div className="row" style={{ gap: 2 }}>
                        {pr.tabIds.map((id) => <button key={id} className="icon-btn" title="Suspender pestaña" aria-label="Suspender pestaña" onClick={() => void api.invoke('tab:suspend', id).then((ok) => toast(ok ? 'Pestaña suspendida' : 'No se puede suspender la pestaña activa', ok ? 'ok' : 'error'))}><Moon size={13} /></button>)}
                        <button className="icon-btn" title="Finalizar proceso" aria-label="Finalizar proceso" onClick={() => void api.invoke('metrics:killTab', pr.tabIds[0]).then(() => toast('Proceso finalizado', 'ok'))}><Skull size={13} /></button>
                        <button className="icon-btn" title="Cerrar pestaña(s)" aria-label="Cerrar pestañas" onClick={() => pr.tabIds.forEach((id) => void api.invoke('tab:close', id))}><X size={13} /></button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid-cards" style={{ marginTop: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        <div className="card" style={{ margin: 0 }}>
          <h3><ShieldCheck size={16} />Estado de privacidad <span className={`chip ${score >= 80 ? 'ok' : score >= 50 ? 'warn' : 'bad'}`}>{score}%</span></h3>
          {checks.map(([l, ok]) => <div key={l} className="row" style={{ padding: '4px 0' }}>{ok ? <CheckCircle2 size={15} color="var(--success)" /> : <XCircle size={15} color="var(--danger)" />}<span>{l}</span></div>)}
          <div className="sep" />
          <div className="muted small">Reglas activas: {s?.adblockRules.ads ?? 0} anuncios · {s?.adblockRules.trackers ?? 0} rastreadores · {s?.adblockRules.malware ?? 0} hosts maliciosos</div>
          <button className="btn sm" style={{ marginTop: 10 }} onClick={() => void api.invoke('tab:navigate', null, 'nexus://settings/#privacy')}>Ajustar privacidad</button>
        </div>
        <div className="card" style={{ margin: 0 }}>
          <h3><Globe size={16} />DNS y red</h3>
          <dl className="kv">
            <dt>DNS sobre HTTPS</dt><dd>{s ? (s.dns.mode === 'off' ? 'Desactivado' : `${s.dns.mode === 'secure' ? 'Estricto' : 'Automático'}`) : '—'}</dd>
            <dt>Servidor DoH</dt><dd>{s?.dns.server || '—'}</dd>
            <dt>Proxy</dt><dd>{String(p?.proxy ?? '—')}</dd>
          </dl>
          <div className="menu-label" style={{ marginTop: 10 }}>Conexiones por host (pestañas abiertas)</div>
          {s?.hosts.slice(0, 8).map((h) => (
            <div key={h.host} className="row small" style={{ padding: '3px 0' }}>
              <span className="ellipsis grow">{h.host}</span><span className="muted mono">{h.ips.join(', ')}</span><span className="chip">{h.count}</span>
            </div>
          ))}
        </div>
        <div className="card" style={{ margin: 0 }}>
          <h3><Shield size={16} />Dominios más bloqueados</h3>
          {(s?.blocked.top.length ?? 0) === 0 && <div className="muted small">Aún no hay bloqueos registrados.</div>}
          {s?.blocked.top.map((b) => (
            <div key={b.domain} className="row small" style={{ padding: '3px 0' }}>
              <span className="ellipsis" style={{ width: 170 }}>{b.domain}</span>
              <div className="hbar grow"><span style={{ width: `${(b.count / s.blocked.top[0].count) * 100}%`, background: 'var(--danger)' }} /></div>
              <span className="muted" style={{ width: 50, textAlign: 'right' }}>{b.count}</span>
            </div>
          ))}
        </div>
        {s?.stats && (
          <div className="card" style={{ margin: 0 }}>
            <h3>Estadísticas de navegación (14 días)</h3>
            <div className="bars">
              {s.stats.perDay.map((d) => <div key={d.day} className="bar" data-tip={`${d.day}: ${d.count}`} style={{ height: `${(d.count / maxDay) * 100}%` }} />)}
            </div>
            <div className="muted small" style={{ marginTop: 8 }}>{s.stats.totalVisits.toLocaleString('es')} visitas · {s.stats.historyEntries.toLocaleString('es')} páginas en el historial</div>
            <div className="menu-label" style={{ marginTop: 8 }}>Sitios más visitados</div>
            {s.stats.topDomains.slice(0, 6).map((d) => <div key={d.domain} className="row small" style={{ padding: '2px 0' }}><span className="grow ellipsis">{d.domain}</span><span className="muted">{d.count}</span></div>)}
          </div>
        )}
      </div>
    </PageShell>
  );
}
