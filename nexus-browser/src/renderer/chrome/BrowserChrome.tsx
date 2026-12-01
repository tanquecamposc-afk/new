import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, Bot, ChevronDown, ChevronUp, Code2, Columns2, Copy, Download, EyeOff, KeyRound,
  Languages, Maximize2, Menu, Minus, PanelLeft, RotateCw, Shield, ShieldOff, Square, X, AlertTriangle, ShieldAlert, WifiOff, Bug, Moon, MapPin, Camera, Mic, Bell,
} from 'lucide-react';
import { api, useEvent, useSettings, useWindowState } from '../api';
import type { Bookmark as BookmarkT, PermissionRequest, TabInfo } from '../../shared/types';
import { PERMISSION_LABELS } from '../../shared/security';
import { HorizontalTabs, VerticalTabs } from './Tabs';
import { Omnibox } from './Omnibox';
import { CommandPalette, DownloadsPopover, MainMenu, SitePanel } from './Popovers';
import { AIPanel } from './AIPanel';
import { TechPanel } from './TechPanel';
import { forceLayout, layoutRefs, onSnapshot, scheduleLayout } from './layout';
import { Favicon, errMsg, toast } from '../components/common';
import { matchShortcut } from '../../shared/shortcuts';

const UI_ACTIONS = new Set(['focusAddress', 'find', 'commandPalette', 'aiAssistant', 'techMode', 'toggleSidebar', 'bookmarkPage']);

type Popover = null | 'menu' | 'site' | 'downloads' | 'palette';
type TechSection = 'inspector' | 'network';

const NET_ERRORS: Record<number, string> = {
  [-105]: 'No se ha podido encontrar la dirección IP del servidor (DNS).',
  [-106]: 'Sin conexión a Internet.',
  [-102]: 'El servidor rechazó la conexión.',
  [-118]: 'Se agotó el tiempo de espera de la conexión.',
  [-101]: 'Se restableció la conexión.',
  [-100]: 'El servidor cerró la conexión inesperadamente.',
  [-109]: 'No se puede acceder a la dirección.',
  [-130]: 'Error de conexión con el proxy.',
  [-137]: 'Fallo de resolución de nombres.',
  [-20]: 'El navegador bloqueó esta solicitud.',
  [-21]: 'Cambió la red.',
  [-324]: 'El servidor no envió datos.',
};

function ErrorOverlay({ tab }: { tab: TabInfo }) {
  const e = tab.error!;
  const reload = () => void api.invoke('tab:reload', tab.id);
  const back = () => void api.invoke('tab:back', tab.id);
  if (e.kind === 'cert') {
    return (
      <div className="page-overlay">
        <div className="card glass" style={{ padding: 28 }}>
          <div className="big-icon bad"><ShieldAlert size={28} /></div>
          <h1>Tu conexión no es privada</h1>
          <p>Es posible que alguien esté intentando robar tu información de <strong>{new URL(e.url).hostname}</strong> (contraseñas, mensajes o tarjetas). El certificado del sitio no es de confianza.</p>
          <p className="mono small muted">{e.description} ({e.code})</p>
          <div className="row" style={{ marginTop: 18 }}>
            <button className="btn primary" onClick={tab.canGoBack ? back : () => void api.invoke('tab:navigate', tab.id, 'nexus://newtab/')}>Volver a un lugar seguro</button>
          </div>
          <details className="adv">
            <summary>Opciones avanzadas</summary>
            <p className="small">Continúa solo si administras este sitio o confías plenamente en la red (por ejemplo, un servidor de desarrollo con certificado autofirmado). La excepción dura hasta cerrar el navegador.</p>
            <button className="btn danger" onClick={() => void api.invoke('tab:certProceed', tab.id).then((ok) => !ok && toast('No se pudo crear la excepción', 'error'))}>Acceder a {new URL(e.url).hostname} (no seguro)</button>
          </details>
        </div>
      </div>
    );
  }
  if (e.kind === 'https-only') {
    return (
      <div className="page-overlay">
        <div className="card glass" style={{ padding: 28 }}>
          <div className="big-icon warn"><AlertTriangle size={28} /></div>
          <h1>Versión segura no disponible</h1>
          <p>NEXUS intentó cargar <strong>{new URL(e.url).hostname}</strong> mediante HTTPS, pero el sitio no lo admite. La versión HTTP no está cifrada.</p>
          <div className="row" style={{ marginTop: 18 }}>
            <button className="btn primary" onClick={back}>Volver</button>
            <button className="btn" onClick={() => void api.invoke('tab:httpProceed', tab.id)}>Continuar con HTTP</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="page-overlay">
      <div className="card glass" style={{ padding: 28 }}>
        <div className="big-icon info"><WifiOff size={28} /></div>
        <h1>No se puede acceder a este sitio</h1>
        <p>{NET_ERRORS[e.code] ?? e.description}</p>
        <p className="mono small muted">{e.url}<br />{e.description} ({e.code})</p>
        <div className="row" style={{ marginTop: 18 }}>
          <button className="btn primary" onClick={reload}><RotateCw size={14} />Reintentar</button>
          {tab.canGoBack && <button className="btn" onClick={back}>Volver</button>}
        </div>
      </div>
    </div>
  );
}

function CrashOverlay({ tab }: { tab: TabInfo }) {
  return (
    <div className="page-overlay">
      <div className="card glass" style={{ padding: 28 }}>
        <div className="big-icon bad"><Bug size={28} /></div>
        <h1>Esta pestaña ha dejado de funcionar</h1>
        <p>El proceso de la página se cerró (falta de memoria, un error o lo finalizaste desde el Centro de control). El resto del navegador sigue funcionando con normalidad.</p>
        <div className="row" style={{ marginTop: 18 }}>
          <button className="btn primary" onClick={() => void api.invoke('tab:reload', tab.id)}><RotateCw size={14} />Volver a cargar</button>
          <button className="btn" onClick={() => void api.invoke('tab:close', tab.id)}>Cerrar pestaña</button>
        </div>
      </div>
    </div>
  );
}

const PERM_ICONS: Record<string, React.ComponentType<{ size?: number }>> = { camera: Camera, microphone: Mic, media: Camera, geolocation: MapPin, notifications: Bell };
const EXTRA_LABELS: Record<string, string> = { camera: 'Usar la cámara', microphone: 'Usar el micrófono' };

export default function BrowserChrome() {
  const state = useWindowState();
  const [settings, updateSettings] = useSettings();
  const [popover, setPopover] = useState<Popover>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPending, setAiPending] = useState<{ prompt?: string; task?: 'summarize'; autoSend?: boolean } | null>(null);
  const [techOpen, setTechOpen] = useState<TechSection | false>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [hoverUrl, setHoverUrl] = useState('');
  const [perms, setPerms] = useState<PermissionRequest[]>([]);
  const [vaultOffer, setVaultOffer] = useState<{ id: string; origin: string; username: string; update: boolean } | null>(null);
  const [find, setFind] = useState<{ open: boolean; text: string; result: { active: number; total: number } | null }>({ open: false, text: '', result: null });
  const [bookmarked, setBookmarked] = useState<BookmarkT | null>(null);
  const [barBookmarks, setBarBookmarks] = useState<BookmarkT[]>([]);
  const [downloadsActive, setDownloadsActive] = useState(0);
  const [sidebarW, setSidebarW] = useState<number | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const findRef = useRef<HTMLInputElement>(null);

  const tab = state?.tabs.find((t) => t.id === state.activeTabId) ?? null;

  useEffect(() => onSnapshot(setSnapshot), []);

  // Geometría del área web
  useEffect(() => {
    layoutRefs.content = contentRef.current;
    const ro = new ResizeObserver(() => scheduleLayout());
    if (contentRef.current) ro.observe(contentRef.current);
    window.addEventListener('resize', scheduleLayout);
    forceLayout();
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', scheduleLayout);
    };
  }, [state !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => forceLayout(), [aiOpen, techOpen, settings?.tabLayout, settings?.showBookmarksBar, sidebarCollapsed, state?.htmlFullscreen]);

  // Acciones de UI disparadas por atajos (desde el proceso principal)
  const onAction = useCallback((action: string) => {
    switch (action) {
      case 'focusAddress':
        setFocusSignal((n) => n + 1);
        break;
      case 'find':
        setFind((f) => ({ ...f, open: true }));
        setTimeout(() => findRef.current?.select(), 30);
        break;
      case 'commandPalette':
        setPopover((p) => (p === 'palette' ? null : 'palette'));
        break;
      case 'aiAssistant':
        setAiOpen((o) => !o);
        break;
      case 'ai:summarize':
        setAiOpen(true);
        setAiPending({ task: 'summarize' });
        break;
      case 'techMode':
        setTechOpen((o) => (o ? false : 'network'));
        break;
      case 'toggleSidebar':
        setSidebarCollapsed((c) => !c);
        break;
      case 'bookmarkPage':
        void toggleBookmark();
        break;
    }
  }, [tab?.url, bookmarked]); // eslint-disable-line react-hooks/exhaustive-deps
  useEvent<string>('ui:action', onAction, [onAction]);
  // Atajos con el foco en la interfaz (la entrada nativa ya la intercepta el proceso principal;
  // esto cubre eventos que no pasan por before-input-event, p. ej. accesibilidad o automatización).
  useEffect(() => {
    if (!settings) return;
    const onKey = (e: KeyboardEvent) => {
      const action = matchShortcut(settings.shortcuts, { key: e.key, control: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey, alt: e.altKey }, api.platform === 'darwin');
      if (!action) return;
      e.preventDefault();
      e.stopPropagation();
      if (UI_ACTIONS.has(action)) onAction(action);
      else void api.invoke('tab:action', action);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [settings, onAction]);
  useEvent<{ section: TechSection }>('ui:openTech', (p) => setTechOpen(p.section));
  useEvent<{ prompt: string; autoSend?: boolean }>('ai:prefill', (p) => {
    setAiOpen(true);
    setAiPending(p);
  });
  useEvent<{ tabId: number; url: string }>('tab:hoverUrl', (p) => setHoverUrl(p.tabId === state?.activeTabId ? p.url : ''), [state?.activeTabId]);
  useEvent<PermissionRequest>('permission:request', (p) => setPerms((x) => [...x, p]));
  useEvent<string>('permission:dismiss', (id) => setPerms((x) => x.filter((p) => p.id !== id)));
  useEvent<{ id: string; origin: string; username: string; update: boolean }>('vault:offer', setVaultOffer);
  useEvent<{ tabId: number; activeMatchOrdinal: number; matches: number; finalUpdate: boolean }>('find:result', (r) => setFind((f) => ({ ...f, result: { active: r.activeMatchOrdinal, total: r.matches } })));
  useEvent<{ state: string }[]>('downloads:update', (list) => setDownloadsActive(list.filter((d) => d.state === 'progressing' || d.state === 'awaiting-confirmation').length));
  useEvent<{ id: string; origin: string; username: string; update: boolean }>('ui:tabActivated', () => setFind((f) => (f.open ? { ...f, result: null } : f)));

  // Marcadores
  const refreshBookmarks = useCallback(() => {
    if (tab && /^https?:/.test(tab.url)) void api.invoke<BookmarkT | null>('bookmarks:find', tab.url).then(setBookmarked);
    else setBookmarked(null);
    if (settings?.showBookmarksBar) void api.invoke<BookmarkT[]>('bookmarks:list').then((l) => setBarBookmarks(l.filter((b) => b.parentId === null && b.url)));
  }, [tab?.url, settings?.showBookmarksBar]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(refreshBookmarks, [refreshBookmarks]);
  useEvent('bookmarks:changed', refreshBookmarks, [refreshBookmarks]);

  const toggleBookmark = async () => {
    if (!tab || !/^https?:/.test(tab.url)) return;
    if (bookmarked) {
      await api.invoke('bookmarks:delete', bookmarked.id);
      toast('Eliminado de marcadores');
    } else {
      await api.invoke('bookmarks:add', { title: tab.title || tab.url, url: tab.url });
      toast('Añadido a marcadores', 'ok');
    }
    refreshBookmarks();
  };

  // Buscar en la página
  useEffect(() => {
    if (!find.open) {
      void api.invoke('tab:stopFind', null);
      return;
    }
    if (!find.text) {
      void api.invoke('tab:stopFind', null);
      setFind((f) => ({ ...f, result: null }));
      return;
    }
    const t = setTimeout(() => void api.invoke('tab:find', null, find.text, { findNext: false }), 120);
    return () => clearTimeout(t);
  }, [find.text, find.open, state?.activeTabId]);

  if (!state || !settings) return <div className="chrome" />;

  const vertical = settings.tabLayout === 'vertical';
  const isMac = state.platform === 'darwin';
  const shieldOn = tab && /^https?:/.test(tab.url) ? !settings.shieldExceptions.includes(new URL(tab.url).hostname) && (settings.adblock || settings.trackerProtection) : true;
  const showOverlay = tab && !state.htmlFullscreen && (tab.error || tab.crashed);
  const split = state.split.enabled && (state.activeTabId === state.split.leftId || state.activeTabId === state.split.rightId);

  const winControls = !isMac && (
    <div className="win-controls nodrag">
      <button className="icon-btn" aria-label="Minimizar" onClick={() => void api.invoke('window:minimize')}><Minus size={15} /></button>
      <button className="icon-btn" aria-label={state.maximized ? 'Restaurar' : 'Maximizar'} onClick={() => void api.invoke('window:maximize')}>{state.maximized ? <Copy size={13} /> : <Square size={13} />}</button>
      <button className="icon-btn close-win" aria-label="Cerrar ventana" onClick={() => void api.invoke('window:close')}><X size={16} /></button>
    </div>
  );

  const toolbar = (
    <div className={`toolbar${vertical ? ' drag' : ''}`} onDoubleClick={(e) => vertical && e.target === e.currentTarget && void api.invoke('window:maximize')}>
      {vertical && sidebarCollapsed && (
        <button className="icon-btn" aria-label="Mostrar barra lateral" onClick={() => setSidebarCollapsed(false)}><PanelLeft size={16} /></button>
      )}
      <button className="icon-btn" aria-label="Atrás" disabled={!tab?.canGoBack} onClick={() => void api.invoke('tab:back', null)}><ArrowLeft size={17} /></button>
      <button className="icon-btn" aria-label="Adelante" disabled={!tab?.canGoForward} onClick={() => void api.invoke('tab:forward', null)}><ArrowRight size={17} /></button>
      {tab?.loading ? (
        <button className="icon-btn" aria-label="Detener" onClick={() => void api.invoke('tab:stop', null)}><X size={17} /></button>
      ) : (
        <button className="icon-btn" aria-label="Recargar" onClick={(e) => void api.invoke('tab:reload', null, e.shiftKey)}><RotateCw size={16} /></button>
      )}
      <Omnibox tab={tab} focusSignal={focusSignal} onSiteInfo={() => setPopover('site')} />
      {tab && tab.zoom !== 100 && <button className="zoom-pill nodrag" onClick={() => void api.invoke('tab:zoom', null, 0)} title="Restablecer zoom">{tab.zoom}%</button>}
      {state.isPrivate && <span className="chip accent nodrag" title="Ventana privada: no se guarda historial ni cookies al cerrar. No te hace anónimo frente a tu proveedor, tu empresa ni los sitios web."><EyeOff size={12} />Privada</span>}
      {settings.visibleTools.shield && (
        <button className={`icon-btn${shieldOn ? ' active' : ''}`} aria-label="Escudo de privacidad" title={shieldOn ? `${tab?.blocked ?? 0} bloqueados en esta página` : 'Escudo desactivado en este sitio'} onClick={() => setPopover('site')}>
          {shieldOn ? <Shield size={16} /> : <ShieldOff size={16} />}
          {shieldOn && (tab?.blocked ?? 0) > 0 && <span className="badge">{Math.min(99, tab!.blocked)}</span>}
        </button>
      )}
      <button className="icon-btn" aria-label={bookmarked ? 'Quitar de marcadores' : 'Añadir a marcadores'} onClick={() => void toggleBookmark()} disabled={!tab || !/^https?:/.test(tab.url)}>
        {bookmarked ? <BookmarkCheck size={16} color="var(--accent)" /> : <Bookmark size={16} />}
      </button>
      {settings.visibleTools.translate && <button className="icon-btn" aria-label="Traducir página" onClick={() => void api.invoke('tab:translate', null)} disabled={!tab || !/^https?:/.test(tab.url)}><Languages size={16} /></button>}
      {settings.visibleTools.split && <button className={`icon-btn${split ? ' active' : ''}`} aria-label="Pantalla dividida" onClick={() => void api.invoke('split:set', !state.split.enabled)}><Columns2 size={16} /></button>}
      {settings.visibleTools.downloads && (
        <button className="icon-btn" aria-label="Descargas" onClick={() => setPopover('downloads')}>
          <Download size={16} />{downloadsActive > 0 && <span className="badge">{downloadsActive}</span>}
        </button>
      )}
      {settings.visibleTools.ai && settings.aiEnabled && <button className={`icon-btn${aiOpen ? ' active' : ''}`} aria-label="Asistente de IA" onClick={() => setAiOpen(!aiOpen)}><Bot size={17} /></button>}
      {settings.visibleTools.devtools && settings.techModeEnabled && <button className={`icon-btn${techOpen ? ' active' : ''}`} aria-label="Developer & Technical Mode" onClick={() => setTechOpen(techOpen ? false : 'network')}><Code2 size={17} /></button>}
      <button className="icon-btn" aria-label="Menú" onClick={() => setPopover('menu')}><Menu size={17} /></button>
      {vertical && winControls}
    </div>
  );

  const cls = ['chrome', vertical ? 'vertical' : 'horizontal', settings.sidebarPosition === 'right' && 'right', sidebarCollapsed && 'collapsed', state.htmlFullscreen && 'fullscreen-html', isMac && 'mac'].filter(Boolean).join(' ');
  const width = sidebarW ?? settings.sidebarWidth;

  return (
    <div className={cls} style={{ '--sidebar-w': `${width}px` } as CSSProperties}>
      {vertical && (
        <nav className="sidebar" aria-label="Pestañas">
          <div className="sidebar-top drag">
            <div className="brand"><span className="brand-mark" />NEXUS</div>
            <div className="grow" />
            {state.isPrivate ? <EyeOff size={14} color="var(--accent)" aria-label="Ventana privada" /> : <span className="profile-dot" title={`Perfil: ${state.profileName}`} style={{ background: 'var(--accent)' }} />}
            <button className="icon-btn" aria-label="Ocultar barra lateral" onClick={() => setSidebarCollapsed(true)}><PanelLeft size={15} /></button>
          </div>
          <VerticalTabs state={state} />
          <div className="sidebar-bottom">
            <button className="icon-btn" aria-label="Paleta de comandos (Ctrl+K)" title="Paleta de comandos (Ctrl+K)" onClick={() => setPopover('palette')}><Maximize2 size={15} /></button>
            <button className="icon-btn" aria-label="Suspender pestañas inactivas" title="Suspender pestañas inactivas" onClick={() => void api.invoke<number>('metrics:suspendIdle').then((n) => toast(`${n} pestaña(s) suspendidas`, 'ok'))}><Moon size={15} /></button>
            <button className="icon-btn" aria-label="Contraseñas" title="Contraseñas" onClick={() => void api.invoke('internal:open', 'passwords')}><KeyRound size={15} /></button>
            <div className="grow" />
            <span className="muted small">{state.tabs.length} pestañas</span>
          </div>
          <div className="resize-handle" onMouseDown={(e) => {
            const startX = e.clientX;
            const start = width;
            const right = settings.sidebarPosition === 'right';
            let w = start;
            const move = (ev: MouseEvent) => {
              w = Math.max(180, Math.min(480, start + (right ? startX - ev.clientX : ev.clientX - startX)));
              setSidebarW(w);
            };
            const up = () => {
              window.removeEventListener('mousemove', move);
              window.removeEventListener('mouseup', up);
              void updateSettings({ sidebarWidth: Math.round(w) }).then(() => setSidebarW(null));
            };
            window.addEventListener('mousemove', move);
            window.addEventListener('mouseup', up);
          }} />
        </nav>
      )}
      {!vertical && <HorizontalTabs state={state}>{winControls}</HorizontalTabs>}

      <div className="main-col">
        {toolbar}
        {tab?.loading && <div style={{ position: 'relative' }}><div className="progress-bar" key={`${tab.id}-${tab.url}`} /></div>}
        {settings.showBookmarksBar && barBookmarks.length > 0 && (
          <div className="bookmarks-bar">
            {barBookmarks.map((b) => (
              <button key={b.id} className="bm" title={b.url ?? ''} onClick={(e) => void (e.ctrlKey || e.metaKey ? api.invoke('tab:new', b.url, { active: false }) : api.invoke('tab:navigate', null, b.url))}>
                <Favicon url={b.url ?? ''} size={14} /><span className="ellipsis">{b.title}</span>
              </button>
            ))}
          </div>
        )}
        {perms.slice(0, 1).map((p) => {
          const Icon = PERM_ICONS[p.permission] ?? Shield;
          const respond = (allow: boolean, remember: boolean) => {
            void api.invoke('permissions:respond', p.id, allow, remember);
            setPerms((x) => x.filter((y) => y.id !== p.id));
          };
          return (
            <PermissionBar key={p.id}>
              <Icon size={20} />
              <div className="grow">
                <strong>{new URL(p.origin).host}</strong> quiere:
                <div>{EXTRA_LABELS[p.permission] ?? PERMISSION_LABELS[p.permission] ?? p.permission}</div>
              </div>
              <button className="btn sm" onClick={() => respond(false, true)}>Bloquear</button>
              <button className="btn sm" onClick={() => respond(true, false)}>Solo esta vez</button>
              <button className="btn sm primary" onClick={() => respond(true, true)}>Permitir</button>
            </PermissionBar>
          );
        })}
        {vaultOffer && perms.length === 0 && (
          <PermissionBar>
            <KeyRound size={20} />
            <div className="grow">
              {vaultOffer.update ? '¿Actualizar' : '¿Guardar'} la contraseña de <strong>{vaultOffer.username || 'este usuario'}</strong> para {new URL(vaultOffer.origin).host}?
              <div className="muted small">Se cifra con el llavero del sistema operativo.</div>
            </div>
            <button className="btn sm" onClick={() => { void api.invoke('vault:declineOffer', vaultOffer.id); setVaultOffer(null); }}>No</button>
            <button className="btn sm primary" onClick={() => void api.invoke<boolean>('vault:acceptOffer', vaultOffer.id).then(() => { toast('Contraseña guardada', 'ok'); setVaultOffer(null); }).catch((e) => toast(errMsg(e), 'error'))}>Guardar</button>
          </PermissionBar>
        )}
        {find.open && (
          <FindBar>
            <input ref={findRef} autoFocus placeholder="Buscar en la página" value={find.text} aria-label="Buscar en la página"
              onChange={(e) => setFind({ ...find, text: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void api.invoke('tab:find', null, find.text, { forward: !e.shiftKey, findNext: true });
                if (e.key === 'Escape') setFind({ open: false, text: find.text, result: null });
              }} />
            <span className="muted small" style={{ minWidth: 56, textAlign: 'center' }}>{find.result ? `${find.result.active}/${find.result.total}` : ''}</span>
            <button className="icon-btn" aria-label="Anterior" onClick={() => void api.invoke('tab:find', null, find.text, { forward: false, findNext: true })}><ChevronUp size={15} /></button>
            <button className="icon-btn" aria-label="Siguiente" onClick={() => void api.invoke('tab:find', null, find.text, { forward: true, findNext: true })}><ChevronDown size={15} /></button>
            <button className="icon-btn" aria-label="Cerrar búsqueda" onClick={() => setFind({ open: false, text: find.text, result: null })}><X size={15} /></button>
          </FindBar>
        )}
        <div className="workspace">
          <main className="content" ref={contentRef} aria-label="Contenido de la página">
            {snapshot && <div className="content-snapshot" style={{ backgroundImage: `url(${snapshot})` }} />}
            {showOverlay && (tab.crashed ? <CrashOverlay tab={tab} /> : <ErrorOverlay tab={tab} />)}
            {tab?.suspended && !showOverlay && <div className="page-overlay"><div className="spinner" /></div>}
            {split && (
              <div className="split-divider" style={{ left: `calc(${state.split.ratio * 100}% - 3px)` }}
                onMouseDown={(e) => {
                  const rect = contentRef.current!.getBoundingClientRect();
                  e.preventDefault();
                  const move = (ev: MouseEvent) => void api.invoke('split:ratio', (ev.clientX - rect.left) / rect.width);
                  const up = () => {
                    window.removeEventListener('mousemove', move);
                    window.removeEventListener('mouseup', up);
                  };
                  window.addEventListener('mousemove', move);
                  window.addEventListener('mouseup', up);
                }} />
            )}
            {hoverUrl && <div className="status-url glass">{hoverUrl}</div>}

          </main>
          {aiOpen && <AIPanel state={state} onClose={() => setAiOpen(false)} pending={aiPending} clearPending={() => setAiPending(null)} />}
          {techOpen && <TechPanel state={state} initial={techOpen} onClose={() => setTechOpen(false)} />}
        </div>
      </div>

      {popover === 'menu' && <MainMenu tab={tab} onClose={() => setPopover(null)} onAction={onAction} />}
      {popover === 'site' && tab && <SitePanel tab={tab} onClose={() => setPopover(null)} />}
      {popover === 'downloads' && <DownloadsPopover onClose={() => setPopover(null)} />}
      {popover === 'palette' && <CommandPalette state={state} onClose={() => setPopover(null)} onAction={onAction} />}
    </div>
  );
}

function PermissionBar({ children }: { children: React.ReactNode }) {
  return <div className="infobar" role="alertdialog">{children}</div>;
}
function FindBar({ children }: { children: React.ReactNode }) {
  return <div className="findbar" role="search">{children}</div>;
}
