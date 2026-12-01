import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, Bookmark, BookOpen, Bot, Clock, Code2, Columns2, Cookie, Download, EyeOff, FileDown, FolderOpen, Gauge, History,
  Info, KeyRound, Languages, Lock, LockOpen, Maximize, Minus, NotebookPen, Pause, Play, Plus, Printer, Puzzle, Search, Settings,
  Shield, ShieldCheck, ShieldOff, Telescope, Trash2, User, Workflow, X, ZoomIn, ZoomOut, AlertTriangle,
} from 'lucide-react';
import { api, formatBytes, useEvent } from '../api';
import type { DownloadItemInfo, Profile, TabInfo, WindowState } from '../../shared/types';
import { useOverlay } from './layout';
import { toast, errMsg, Switch } from '../components/common';
import { PERMISSION_LABELS } from '../../shared/security';
import { SHORTCUT_LABELS } from '../../shared/shortcuts';

function Backdrop({ onClose }: { onClose: () => void }) {
  return <div style={{ position: 'fixed', inset: 0, zIndex: 49 }} onMouseDown={onClose} />;
}

export function MainMenu({ tab, onClose, onAction }: { tab: TabInfo | null; onClose: () => void; onAction: (a: string) => void }) {
  useOverlay(true);
  const [profiles, setProfiles] = useState<{ profiles: Profile[]; current: string | null }>({ profiles: [], current: null });
  useEffect(() => void api.invoke<typeof profiles>('profiles:list').then(setProfiles), []);
  const run = (fn: () => unknown) => () => {
    void fn();
    onClose();
  };
  const internal = (p: string) => run(() => api.invoke('internal:open', p));
  return (
    <>
      <Backdrop onClose={onClose} />
      <div className="popover glass" style={{ right: 8, top: 44, width: 300, position: 'fixed', maxHeight: 'calc(100vh - 60px)', overflow: 'auto' }} role="menu">
        <button className="menu-item" onClick={run(() => api.invoke('tab:action', 'newTab'))}><Plus size={15} />Nueva pestaña<span className="hint">Ctrl+T</span></button>
        <button className="menu-item" onClick={run(() => api.invoke('window:new'))}><Maximize size={15} />Nueva ventana<span className="hint">Ctrl+N</span></button>
        <button className="menu-item" onClick={run(() => api.invoke('window:private'))}><EyeOff size={15} />Nueva ventana privada<span className="hint">Ctrl+Shift+N</span></button>
        <div className="sep" />
        <div className="row" style={{ padding: '2px 10px', height: 34 }}>
          <span className="grow">Zoom</span>
          <button className="icon-btn" onClick={() => void api.invoke('tab:zoom', null, -1)} aria-label="Alejar"><ZoomOut size={15} /></button>
          <span className="mono" style={{ width: 46, textAlign: 'center' }}>{tab?.zoom ?? 100}%</span>
          <button className="icon-btn" onClick={() => void api.invoke('tab:zoom', null, 1)} aria-label="Acercar"><ZoomIn size={15} /></button>
          <button className="icon-btn" onClick={run(() => api.invoke('window:fullscreen'))} aria-label="Pantalla completa"><Maximize size={15} /></button>
        </div>
        <div className="sep" />
        <button className="menu-item" onClick={internal('history')}><History size={15} />Historial<span className="hint">Ctrl+H</span></button>
        <button className="menu-item" onClick={internal('bookmarks')}><Bookmark size={15} />Marcadores<span className="hint">Ctrl+Shift+O</span></button>
        <button className="menu-item" onClick={internal('downloads')}><Download size={15} />Descargas<span className="hint">Ctrl+J</span></button>
        <button className="menu-item" onClick={internal('passwords')}><KeyRound size={15} />Contraseñas</button>
        <button className="menu-item" onClick={internal('notes')}><NotebookPen size={15} />Notas</button>
        <button className="menu-item" onClick={internal('research')}><Telescope size={15} />Modo investigación<span className="hint">Ctrl+Shift+E</span></button>
        <button className="menu-item" onClick={internal('automations')}><Workflow size={15} />Automatizaciones</button>
        <button className="menu-item" onClick={internal('control')}><Gauge size={15} />Centro de control<span className="hint">Shift+Esc</span></button>
        <div className="sep" />
        <button className="menu-item" onClick={run(() => onAction('find'))}><Search size={15} />Buscar en la página<span className="hint">Ctrl+F</span></button>
        <button className="menu-item" onClick={run(() => api.invoke('tab:translate', null))}><Languages size={15} />Traducir página</button>
        <button className="menu-item" onClick={run(() => api.invoke('tab:action', 'print'))}><Printer size={15} />Imprimir…<span className="hint">Ctrl+P</span></button>
        <button className="menu-item" onClick={run(() => api.invoke('tab:savePage', null))}><FileDown size={15} />Guardar página como…</button>
        <button className="menu-item" onClick={run(() => api.invoke('split:set', true))}><Columns2 size={15} />Pantalla dividida<span className="hint">Ctrl+Shift+Y</span></button>
        <div className="sep" />
        <div className="menu-label">Perfiles</div>
        {profiles.profiles.map((p) => (
          <button key={p.id} className="menu-item" onClick={run(() => api.invoke('profiles:open', p.id))}>
            <span className="profile-dot" style={{ background: p.color }} />{p.name}{p.id === profiles.current && <span className="hint">actual</span>}
          </button>
        ))}
        <button className="menu-item" onClick={internal('settings')}><User size={15} />Gestionar perfiles</button>
        <div className="sep" />
        <button className="menu-item" onClick={internal('extensions')}><Puzzle size={15} />Extensiones</button>
        <button className="menu-item" onClick={internal('settings')}><Settings size={15} />Configuración<span className="hint">Ctrl+,</span></button>
        <button className="menu-item" onClick={internal('about')}><Info size={15} />Acerca de NEXUS</button>
      </div>
    </>
  );
}

interface SiteInfo {
  url: string;
  origin: string;
  security: TabInfo['security'];
  certificate: { subject: string; issuer: string; validFrom: number; validTo: number; protocol?: string; cipher?: string; fingerprint?: string } | null;
  permissions: { origin: string; permission: string; decision: string }[];
  cookies: number;
  blocked: number;
  shieldEnabled: boolean;
  credentials: number;
}

export function SitePanel({ tab, onClose }: { tab: TabInfo; onClose: () => void }) {
  useOverlay(true);
  const [info, setInfo] = useState<SiteInfo | null>(null);
  const [creds, setCreds] = useState<{ id: number; origin: string; username: string }[]>([]);
  const load = () => {
    void api.invoke<SiteInfo>('site:info', tab.id).then((i) => {
      setInfo(i);
      if (i.credentials > 0) void api.invoke<typeof creds>('vault:list').then((l) => setCreds(l.filter((c) => c.origin === i.origin)));
    }).catch(() => undefined);
  };
  useEffect(load, [tab.id]);
  const isWeb = /^https?:/.test(tab.url);
  const sec = tab.security;
  const anchor = document.querySelector('.omnibox')?.getBoundingClientRect() ?? { left: 12, bottom: 44 };
  return (
    <>
      <Backdrop onClose={onClose} />
      <div className="popover glass" style={{ left: anchor.left, top: anchor.bottom + 6, width: 360, position: 'fixed', padding: 14 }}>
        <div className="row" style={{ marginBottom: 10 }}>
          {sec === 'secure' ? <Lock size={18} color="var(--success)" /> : sec === 'internal' ? <Info size={18} color="var(--accent)" /> : <LockOpen size={18} color="var(--danger)" />}
          <div className="grow">
            <div style={{ fontWeight: 650 }} className="ellipsis">{info?.origin || tab.url}</div>
            <div className="muted small">
              {sec === 'secure' && 'La conexión es segura. La información que envíes está cifrada.'}
              {sec === 'insecure' && 'La conexión no es segura. No introduzcas contraseñas ni datos sensibles.'}
              {sec === 'cert-error' && 'El certificado de este sitio no es válido.'}
              {sec === 'internal' && 'Página interna de NEXUS.'}
            </div>
          </div>
        </div>
        {isWeb && info && (
          <>
            <div className="card" style={{ padding: 10 }}>
              <div className="row">
                {info.shieldEnabled ? <ShieldCheck size={16} color="var(--success)" /> : <ShieldOff size={16} color="var(--warning)" />}
                <div className="grow">
                  <div>Escudo {info.shieldEnabled ? 'activado' : 'desactivado'} en este sitio</div>
                  <div className="muted small">{info.blocked} anuncios y rastreadores bloqueados en esta página</div>
                </div>
                <Switch checked={info.shieldEnabled} label="Escudo del sitio" onChange={() => void api.invoke('tab:toggleShield', tab.id).then(load)} />
              </div>
            </div>
            {info.certificate && (
              <details style={{ marginTop: 10 }}>
                <summary className="muted" style={{ cursor: 'pointer' }}>Certificado</summary>
                <dl className="kv" style={{ marginTop: 8 }}>
                  <dt>Emitido para</dt><dd>{info.certificate.subject}</dd>
                  <dt>Emisor</dt><dd>{info.certificate.issuer}</dd>
                  <dt>Válido hasta</dt><dd>{new Date(info.certificate.validTo * 1000).toLocaleString('es')}</dd>
                  {info.certificate.protocol && (<><dt>Protocolo</dt><dd>{info.certificate.protocol} {info.certificate.cipher}</dd></>)}
                  {info.certificate.fingerprint && (<><dt>Huella</dt><dd>{info.certificate.fingerprint}</dd></>)}
                </dl>
              </details>
            )}
            <div className="menu-label" style={{ marginTop: 8 }}>Permisos</div>
            {info.permissions.length === 0 && <div className="muted small" style={{ padding: '0 10px' }}>Este sitio no tiene permisos guardados.</div>}
            {info.permissions.map((p) => (
              <div key={p.permission} className="row" style={{ padding: '4px 10px' }}>
                <span className="grow">{PERMISSION_LABELS[p.permission] ?? p.permission}</span>
                <select className="select" value={p.decision} onChange={(e) => void api.invoke('permissions:set', p.origin, p.permission, e.target.value === 'reset' ? null : e.target.value).then(load)}>
                  <option value="allow">Permitir</option><option value="deny">Bloquear</option><option value="reset">Preguntar</option>
                </select>
              </div>
            ))}
            {creds.length > 0 && (
              <>
                <div className="menu-label" style={{ marginTop: 8 }}>Contraseñas guardadas</div>
                {creds.map((c) => (
                  <div key={c.id} className="row" style={{ padding: '4px 10px' }}>
                    <KeyRound size={14} className="muted" /><span className="grow ellipsis">{c.username || '(sin usuario)'}</span>
                    <button className="btn sm primary" onClick={() => void api.invoke<boolean>('vault:fill', tab.id, c.id).then((ok) => { toast(ok ? 'Credenciales rellenadas' : 'No hay un formulario de acceso en esta página', ok ? 'ok' : 'error'); if (ok) onClose(); })}>Rellenar</button>
                  </div>
                ))}
              </>
            )}
            <div className="sep" />
            <div className="row" style={{ padding: '4px 10px' }}>
              <Cookie size={15} className="muted" /><span className="grow">{info.cookies} cookies de este sitio</span>
              <button className="btn sm danger" onClick={() => void api.invoke('site:clearData', tab.id).then(() => { toast('Datos del sitio eliminados', 'ok'); load(); })}><Trash2 size={13} />Borrar datos</button>
            </div>
          </>
        )}
      </div>
    </>
  );
}

export function DownloadsPopover({ onClose }: { onClose: () => void }) {
  useOverlay(true);
  const [items, setItems] = useState<DownloadItemInfo[]>([]);
  useEffect(() => void api.invoke<DownloadItemInfo[]>('downloads:list').then(setItems), []);
  useEvent<DownloadItemInfo[]>('downloads:update', setItems);
  return (
    <>
      <Backdrop onClose={onClose} />
      <div className="popover glass" style={{ right: 8, top: 44, width: 380, position: 'fixed', maxHeight: 460, overflow: 'auto' }}>
        <div className="row" style={{ padding: '4px 8px 8px' }}>
          <strong className="grow">Descargas</strong>
          <button className="btn sm ghost" onClick={() => { void api.invoke('internal:open', 'downloads'); onClose(); }}>Ver todas</button>
        </div>
        {items.length === 0 && <div className="empty">No hay descargas recientes</div>}
        {items.slice(0, 8).map((d) => <DownloadRow key={d.id} d={d} />)}
      </div>
    </>
  );
}

export function DownloadRow({ d }: { d: DownloadItemInfo }) {
  const pct = d.totalBytes > 0 ? Math.round((d.receivedBytes / d.totalBytes) * 100) : 0;
  const act = (a: string) => void api.invoke('downloads:action', d.id, a).catch((e) => toast(errMsg(e), 'error'));
  return (
    <div className="list-row" style={{ alignItems: 'flex-start' }}>
      <FileDown size={18} className="muted" style={{ marginTop: 2 }} />
      <div className="grow">
        <div className="ellipsis" style={{ fontWeight: 550 }}>{d.filename}</div>
        <div className="muted small">
          {d.state === 'completed' && formatBytes(d.totalBytes || d.receivedBytes)}
          {d.state === 'progressing' && `${formatBytes(d.receivedBytes)} de ${d.totalBytes > 0 ? formatBytes(d.totalBytes) : '?'} · ${pct}%`}
          {d.state === 'paused' && `En pausa · ${pct}%`}
          {d.state === 'cancelled' && 'Cancelada'}
          {d.state === 'interrupted' && 'Interrumpida'}
          {d.state === 'awaiting-confirmation' && 'Esperando tu confirmación'}
        </div>
        {(d.state === 'progressing' || d.state === 'paused') && (
          <div className="hbar" style={{ marginTop: 6 }}><span style={{ width: `${pct}%` }} /></div>
        )}
        {d.danger && (
          <div className="small" style={{ color: d.state === 'awaiting-confirmation' ? 'var(--warning)' : 'var(--text-dim)', marginTop: 4, display: 'flex', gap: 6 }}>
            <AlertTriangle size={14} style={{ flex: 'none', marginTop: 1 }} />{d.danger}
          </div>
        )}
        {d.state === 'awaiting-confirmation' && (
          <div className="row" style={{ marginTop: 6 }}>
            <button className="btn sm danger" onClick={() => act('discard')}>Descartar</button>
            <button className="btn sm" onClick={() => act('confirm')}>Conservar</button>
          </div>
        )}
      </div>
      <div className="row" style={{ gap: 0 }}>
        {d.state === 'progressing' && <button className="icon-btn" aria-label="Pausar" onClick={() => act('pause')}><Pause size={14} /></button>}
        {d.state === 'paused' && <button className="icon-btn" aria-label="Reanudar" onClick={() => act('resume')}><Play size={14} /></button>}
        {(d.state === 'progressing' || d.state === 'paused') && <button className="icon-btn" aria-label="Cancelar" onClick={() => act('cancel')}><X size={14} /></button>}
        {d.state === 'completed' && <button className="icon-btn" aria-label="Mostrar en carpeta" onClick={() => act('show')}><FolderOpen size={14} /></button>}
        {(d.state === 'interrupted' || d.state === 'cancelled') && <button className="icon-btn" aria-label="Reintentar" onClick={() => act('retry')}><Play size={14} /></button>}
      </div>
    </div>
  );
}

interface Command {
  id: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ size?: number }>;
  run: () => unknown;
}

export function CommandPalette({ state, onClose, onAction }: { state: WindowState; onClose: () => void; onAction: (a: string) => void }) {
  useOverlay(true);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.focus(), []);
  const commands: Command[] = useMemo(() => {
    const ui = (a: string) => () => onAction(a);
    const main = (a: string) => () => api.invoke('tab:action', a);
    const page = (p: string) => () => api.invoke('internal:open', p);
    const base: Command[] = [
      { id: 'newTab', label: 'Nueva pestaña', icon: Plus, run: main('newTab') },
      { id: 'private', label: 'Nueva ventana privada', icon: EyeOff, run: () => api.invoke('window:private') },
      { id: 'ai', label: 'Abrir asistente de IA', icon: Bot, run: ui('aiAssistant') },
      { id: 'summarize', label: 'IA: resumir esta página', icon: Bot, run: ui('ai:summarize') },
      { id: 'tech', label: 'Developer & Technical Mode', icon: Code2, run: ui('techMode') },
      { id: 'research', label: 'Modo investigación profunda', icon: Telescope, run: page('research') },
      { id: 'control', label: 'Centro de control (RAM, CPU, procesos)', icon: Activity, run: page('control') },
      { id: 'split', label: 'Alternar pantalla dividida', icon: Columns2, run: main('splitView') },
      { id: 'translate', label: 'Traducir página', icon: Languages, run: () => api.invoke('tab:translate', null) },
      { id: 'bookmark', label: 'Añadir página a marcadores', icon: Bookmark, run: ui('bookmarkPage') },
      { id: 'history', label: 'Historial', icon: Clock, run: page('history') },
      { id: 'downloads', label: 'Descargas', icon: Download, run: page('downloads') },
      { id: 'passwords', label: 'Contraseñas', icon: KeyRound, run: page('passwords') },
      { id: 'notes', label: 'Notas', icon: NotebookPen, run: page('notes') },
      { id: 'settings', label: 'Configuración', icon: Settings, run: page('settings') },
      { id: 'shield', label: 'Alternar escudo en este sitio', icon: Shield, run: () => api.invoke('tab:toggleShield', null) },
      { id: 'suspend', label: 'Suspender pestañas inactivas', icon: Minus, run: () => api.invoke('metrics:suspendIdle').then((n) => toast(`${n} pestaña(s) suspendidas`, 'ok')) },
      { id: 'reopen', label: 'Reabrir pestaña cerrada', icon: History, run: main('reopenClosedTab') },
      { id: 'clear', label: 'Borrar datos de navegación (última hora)', icon: Trash2, run: () => api.invoke('privacy:clear', { history: true, cache: true, since: Date.now() - 3600000 }).then(() => toast('Datos de la última hora borrados', 'ok')) },
      { id: 'print', label: 'Imprimir', icon: Printer, run: main('print') },
      { id: 'guide', label: 'Manual de usuario', icon: BookOpen, run: page('about') },
    ];
    for (const [k, label] of Object.entries(SHORTCUT_LABELS)) if (!base.some((b) => b.id === k)) base.push({ id: `sc-${k}`, label, icon: Workflow, run: main(k) });
    const tabs: Command[] = state.tabs.map((t) => ({ id: `tab-${t.id}`, label: t.title || t.url, hint: 'pestaña', icon: Columns2, run: () => api.invoke('tab:activate', t.id) }));
    return [...base, ...tabs];
  }, [state.tabs, onAction]);
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const filtered = commands.filter((c) => norm(c.label).includes(norm(q))).slice(0, 14);
  const exec = (c?: Command) => {
    if (!c) return;
    onClose();
    Promise.resolve(c.run()).catch((e) => toast(errMsg(e), 'error'));
  };
  return (
    <div className="modal-backdrop" style={{ alignItems: 'start', paddingTop: '12vh' }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="glass" style={{ width: 'min(620px, calc(100vw - 40px))', borderRadius: 16, padding: 8 }} role="dialog" aria-label="Paleta de comandos">
        <input ref={inputRef} className="input" style={{ width: '100%', height: 42, fontSize: '1.08em', border: 0, background: 'transparent', boxShadow: 'none' }}
          placeholder="Escribe un comando o el nombre de una pestaña…" value={q}
          onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(filtered.length - 1, s + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
            if (e.key === 'Enter') exec(filtered[sel]);
          }} />
        <div className="sep" />
        <div style={{ maxHeight: 420, overflow: 'auto' }}>
          {filtered.map((c, i) => (
            <button key={c.id} className={`menu-item${i === sel ? ' sel' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => exec(c)}>
              <c.icon size={15} /><span className="ellipsis">{c.label}</span>{c.hint && <span className="hint">{c.hint}</span>}
            </button>
          ))}
          {filtered.length === 0 && <div className="empty">Sin resultados</div>}
        </div>
      </div>
    </div>
  );
}
