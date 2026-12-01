import { useEffect, useState, type ReactNode } from 'react';
import {
  Bot, Code2, Download, Gauge, Image, Keyboard, Lock, Palette, Puzzle, RefreshCw, RotateCcw, Search, Shield, Trash2, Upload, User, Zap, Rocket, Plus, X,
} from 'lucide-react';
import { api, useSettings } from '../api';
import type { Profile, SearchEngineDef, Settings, ThemeDefinition } from '../../shared/types';
import { AI_MODELS, BUILTIN_THEMES, DOH_PROVIDERS } from '../../shared/defaults';
import { SHORTCUT_LABELS, eventToAccelerator, findConflicts, canonicalAccelerator } from '../../shared/shortcuts';
import { PERMISSION_LABELS } from '../../shared/security';
import { PageShell } from '../components/PageShell';
import { Switch, errMsg, toast } from '../components/common';

const SECTIONS = [
  { id: 'appearance', label: 'Apariencia', icon: Palette },
  { id: 'startup', label: 'Inicio y sesiones', icon: Rocket },
  { id: 'search', label: 'Búsqueda', icon: Search },
  { id: 'privacy', label: 'Privacidad y seguridad', icon: Shield },
  { id: 'permissions', label: 'Permisos de sitios', icon: Lock },
  { id: 'performance', label: 'Rendimiento', icon: Zap },
  { id: 'downloads', label: 'Descargas', icon: Download },
  { id: 'ai', label: 'Inteligencia artificial', icon: Bot },
  { id: 'developer', label: 'Developer & Technical', icon: Code2 },
  { id: 'shortcuts', label: 'Atajos de teclado', icon: Keyboard },
  { id: 'profiles', label: 'Perfiles', icon: User },
  { id: 'extensions', label: 'Extensiones', icon: Puzzle },
  { id: 'updates', label: 'Actualizaciones', icon: RefreshCw },
];

function Row({ title, desc, children }: { title: string; desc?: ReactNode; children: ReactNode }) {
  return (
    <div className="setting">
      <div className="s-text"><div>{title}</div>{desc && <div className="s-desc">{desc}</div>}</div>
      {children}
    </div>
  );
}

export default function SettingsPage() {
  const [s, update] = useSettings();
  const [section, setSection] = useState(location.hostname === 'extensions' ? 'extensions' : location.hash.slice(1) || 'appearance');
  useEffect(() => {
    const h = () => location.hash && setSection(location.hash.slice(1));
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  if (!s) return null;
  const set = <K extends keyof Settings>(k: K) => (v: Settings[K]) => void update({ [k]: v } as Partial<Settings>).catch((e) => toast(errMsg(e), 'error'));
  const nav = SECTIONS.map((x) => (
    <button key={x.id} className={`menu-item${section === x.id ? ' sel' : ''}`} onClick={() => { setSection(x.id); history.replaceState(null, '', `#${x.id}`); }}>
      <x.icon size={15} />{x.label}
    </button>
  ));
  return (
    <PageShell nav={nav}>
      {section === 'appearance' && <Appearance s={s} set={set} update={update} />}
      {section === 'startup' && (
        <>
          <h2>Inicio y sesiones</h2><p className="lead">Qué ocurre al abrir NEXUS y cómo se gestionan las ventanas.</p>
          <div className="card">
            <Row title="Al iniciar">
              <select className="select" value={s.startup} onChange={(e) => set('startup')(e.target.value as Settings['startup'])}>
                <option value="restore">Restaurar la sesión anterior</option><option value="newtab">Abrir una nueva pestaña</option><option value="homepage">Abrir la página de inicio</option>
              </select>
            </Row>
            <Row title="Página de inicio" desc="Se usa cuando eliges «Abrir la página de inicio».">
              <input className="input" style={{ width: 300 }} defaultValue={s.homepage} onBlur={(e) => set('homepage')(e.target.value.trim() || 'nexus://newtab')} />
            </Row>
            <Row title="Restauración diferida" desc="Las pestañas restauradas no se cargan hasta que las abres (inicio más rápido, menos memoria)."><Switch checked={s.restoreLazy} onChange={set('restoreLazy')} /></Row>
            <Row title="Confirmar al cerrar varias pestañas"><Switch checked={s.confirmCloseMultipleTabs} onChange={set('confirmCloseMultipleTabs')} /></Row>
          </div>
        </>
      )}
      {section === 'search' && <SearchSettings s={s} set={set} update={update} />}
      {section === 'privacy' && <Privacy s={s} set={set} />}
      {section === 'permissions' && <Permissions />}
      {section === 'performance' && (
        <>
          <h2>Rendimiento</h2><p className="lead">Memoria, procesos y aceleración.</p>
          <div className="card">
            <Row title="Suspensión inteligente de pestañas" desc="Libera la memoria de las pestañas que no usas. Las pestañas con audio, fijadas o visibles nunca se suspenden."><Switch checked={s.tabSuspension} onChange={set('tabSuspension')} /></Row>
            <Row title="Suspender tras">
              <select className="select" value={s.suspendAfterMinutes} onChange={(e) => set('suspendAfterMinutes')(Number(e.target.value))}>
                {[5, 10, 15, 30, 60, 120, 240].map((m) => <option key={m} value={m}>{m} minutos</option>)}
              </select>
            </Row>
            <Row title="Ahorro de memoria por umbral" desc="Si el navegador supera este uso de memoria, suspende las pestañas más antiguas. 0 = desactivado.">
              <select className="select" value={s.memorySaverThresholdMB} onChange={(e) => set('memorySaverThresholdMB')(Number(e.target.value))}>
                {[0, 1024, 2048, 3072, 4096, 6144, 8192].map((m) => <option key={m} value={m}>{m ? `${m / 1024} GB` : 'Desactivado'}</option>)}
              </select>
            </Row>
            <Row title="Aceleración por hardware" desc="Usa la GPU cuando está disponible. Requiere reiniciar NEXUS."><Switch checked={s.hardwareAcceleration} onChange={set('hardwareAcceleration')} /></Row>
            <Row title="Fondo WebGL animado en nueva pestaña" desc="Se pausa automáticamente cuando la pestaña no está visible."><Switch checked={s.webglBackground} onChange={set('webglBackground')} /></Row>
          </div>
        </>
      )}
      {section === 'downloads' && (
        <>
          <h2>Descargas</h2><p className="lead">Ubicación y comportamiento de las descargas.</p>
          <div className="card">
            <Row title="Carpeta de descargas" desc={s.downloadDir || 'Carpeta de descargas del sistema'}>
              <div className="row">
                <button className="btn" onClick={() => void api.invoke<string | null>('dialog:pickFolder').then((d) => d && set('downloadDir')(d))}>Cambiar…</button>
                {s.downloadDir && <button className="btn ghost" onClick={() => set('downloadDir')('')}>Predeterminada</button>}
              </div>
            </Row>
            <Row title="Preguntar dónde guardar cada archivo"><Switch checked={s.askWhereToSave} onChange={set('askWhereToSave')} /></Row>
            <Row title="Avisar de descargas peligrosas" desc="Pausa ejecutables, archivos con doble extensión y descargas por HTTP hasta que confirmes."><Switch checked={s.dangerousDownloadWarning} onChange={set('dangerousDownloadWarning')} /></Row>
          </div>
        </>
      )}
      {section === 'ai' && <AISettings s={s} set={set} update={update} />}
      {section === 'developer' && (
        <>
          <h2>Developer &amp; Technical Mode</h2><p className="lead">Herramientas técnicas integradas.</p>
          <div className="card">
            <Row title="Activar Developer & Technical Mode" desc="Muestra el botón del panel técnico (Ctrl+Shift+D) y la opción «Inspeccionar»."><Switch checked={s.techModeEnabled} onChange={set('techModeEnabled')} /></Row>
            <Row title="Permitir la terminal integrada" desc="Ejecuta una shell con tus permisos de usuario. Se pide confirmación cada vez que se abre. Desactivada por defecto."><Switch checked={s.terminalEnabled} onChange={set('terminalEnabled')} /></Row>
          </div>
        </>
      )}
      {section === 'shortcuts' && <Shortcuts s={s} update={update} />}
      {section === 'profiles' && <Profiles />}
      {section === 'extensions' && <Extensions />}
      {section === 'updates' && <Updates />}
    </PageShell>
  );
}

type Setter = <K extends keyof Settings>(k: K) => (v: Settings[K]) => void;
type Updater = (patch: Partial<Settings>) => Promise<void>;

function Appearance({ s, set, update }: { s: Settings; set: Setter; update: Updater }) {
  const themes: ThemeDefinition[] = [...BUILTIN_THEMES, ...s.customThemes];
  const [themeUrl, setThemeUrl] = useState('');
  return (
    <>
      <h2>Apariencia</h2><p className="lead">Temas, colores, tipografía y distribución de la interfaz.</p>
      <div className="card">
        <h3><Palette size={16} />Tema</h3>
        <Row title="Modo">
          <select className="select" value={s.themeMode} onChange={(e) => set('themeMode')(e.target.value as Settings['themeMode'])}>
            <option value="dark">Oscuro</option><option value="light">Claro</option><option value="system">Según el sistema</option>
          </select>
        </Row>
        <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', marginTop: 10 }}>
          {themes.map((t) => (
            <div key={t.id} className={`theme-swatch${s.themeId === t.id ? ' sel' : ''}`} style={{ background: t.colors.bg, color: t.colors.text }} role="button" tabIndex={0}
              onClick={() => void update({ themeId: t.id, themeMode: s.themeMode === 'system' ? 'system' : t.mode })}>
              <div className="row" style={{ gap: 4 }}>
                {[t.colors.accent, t.colors.accent2, t.colors.surface2].map((c) => <span key={c} style={{ width: 16, height: 16, borderRadius: 5, background: c, border: `1px solid ${t.colors.border}` }} />)}
              </div>
              <div style={{ marginTop: 10, fontWeight: 600 }}>{t.name}</div>
              <div style={{ color: t.colors.textDim, fontSize: '.85em' }}>{t.mode === 'dark' ? 'Oscuro' : 'Claro'}{t.author ? ` · ${t.author}` : ''}</div>
              {t.id.startsWith('custom-') && (
                <button className="btn sm ghost" style={{ marginTop: 6, color: t.colors.text }} onClick={(e) => { e.stopPropagation(); void update({ customThemes: s.customThemes.filter((x) => x.id !== t.id), themeId: s.themeId === t.id ? 'nexus-dark' : s.themeId }); }}>Eliminar</button>
              )}
            </div>
          ))}
        </div>
        <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => void api.invoke('theme:import', 'file').then((t) => t && toast('Tema instalado', 'ok')).catch((e) => toast(errMsg(e), 'error'))}><Upload size={14} />Importar tema (.json)</button>
          <input className="input grow" placeholder="https://… URL de un tema descargable" value={themeUrl} onChange={(e) => setThemeUrl(e.target.value)} />
          <button className="btn" disabled={!themeUrl} onClick={() => void api.invoke('theme:import', 'url', themeUrl).then(() => { toast('Tema descargado e instalado', 'ok'); setThemeUrl(''); }).catch((e) => toast(errMsg(e), 'error'))}>Descargar</button>
          <button className="btn ghost" onClick={() => void api.invoke('theme:export', s.themeId)}>Exportar tema actual</button>
        </div>
        <Row title="Color de acento" desc="Sobrescribe el acento del tema.">
          <div className="row">
            <input type="color" value={s.accentColor || themes.find((t) => t.id === s.themeId)?.colors.accent || '#6c8cff'} onChange={(e) => set('accentColor')(e.target.value)} aria-label="Color de acento" style={{ width: 40, height: 30, border: 0, background: 'none' }} />
            {s.accentColor && <button className="btn sm ghost" onClick={() => set('accentColor')('')}>Usar el del tema</button>}
          </div>
        </Row>
      </div>
      <div className="card">
        <h3>Tipografía y densidad</h3>
        <Row title="Fuente de la interfaz">
          <select className="select" value={s.fontFamily} onChange={(e) => set('fontFamily')(e.target.value)}>
            <option value={'Inter, "Segoe UI", system-ui, sans-serif'}>Sistema (Inter / Segoe UI)</option>
            <option value={'"SF Pro Text", -apple-system, system-ui, sans-serif'}>SF / Apple</option>
            <option value={'Roboto, "Noto Sans", system-ui, sans-serif'}>Roboto / Noto</option>
            <option value={'"IBM Plex Sans", "Source Sans 3", system-ui, sans-serif'}>Plex / Source</option>
            <option value={'"JetBrains Mono", "Cascadia Code", monospace'}>Monoespaciada</option>
            <option value={'Georgia, "Times New Roman", serif'}>Serif</option>
          </select>
        </Row>
        <Row title="Tamaño de texto">
          <div className="row"><input type="range" min={11} max={17} value={s.fontSize} onChange={(e) => set('fontSize')(Number(e.target.value))} aria-label="Tamaño de texto" /><span className="mono">{s.fontSize}px</span></div>
        </Row>
        <Row title="Densidad"><select className="select" value={s.uiDensity} onChange={(e) => set('uiDensity')(e.target.value as Settings['uiDensity'])}><option value="comfortable">Cómoda</option><option value="compact">Compacta</option></select></Row>
      </div>
      <div className="card">
        <h3>Distribución</h3>
        <Row title="Pestañas"><select className="select" value={s.tabLayout} onChange={(e) => set('tabLayout')(e.target.value as Settings['tabLayout'])}><option value="vertical">Verticales (barra lateral)</option><option value="horizontal">Horizontales (superior)</option></select></Row>
        <Row title="Posición de la barra lateral"><select className="select" value={s.sidebarPosition} onChange={(e) => set('sidebarPosition')(e.target.value as Settings['sidebarPosition'])} disabled={s.tabLayout !== 'vertical'}><option value="left">Izquierda</option><option value="right">Derecha</option></select></Row>
        <Row title="Barra de marcadores"><Switch checked={s.showBookmarksBar} onChange={set('showBookmarksBar')} /></Row>
        <Row title="Efectos de transparencia" desc="Desenfoque sutil en menús y paneles."><Switch checked={s.transparency} onChange={set('transparency')} /></Row>
        <Row title="Animaciones" desc="Se desactivan también si el sistema pide reducir movimiento."><Switch checked={s.animations} onChange={set('animations')} /></Row>
        <div className="menu-label" style={{ marginTop: 10 }}>Herramientas visibles en la barra</div>
        {([['shield', 'Escudo de privacidad'], ['translate', 'Traducir'], ['split', 'Pantalla dividida'], ['downloads', 'Descargas'], ['ai', 'Asistente de IA'], ['devtools', 'Developer & Technical Mode']] as const).map(([k, label]) => (
          <Row key={k} title={label}><Switch checked={s.visibleTools[k]} onChange={(v) => set('visibleTools')({ ...s.visibleTools, [k]: v })} /></Row>
        ))}
      </div>
      <div className="card">
        <h3><Image size={16} />Fondo de nueva pestaña</h3>
        <Row title={s.newTabBackground ? 'Imagen personalizada' : 'Fondo animado del tema'}>
          <div className="row">
            <button className="btn" onClick={() => void api.invoke<string | null>('dialog:pickImage').then((d) => d && set('newTabBackground')(d)).catch((e) => toast(errMsg(e), 'error'))}>Elegir imagen…</button>
            {s.newTabBackground && <button className="btn ghost" onClick={() => set('newTabBackground')('')}>Quitar</button>}
          </div>
        </Row>
      </div>
    </>
  );
}

function SearchSettings({ s, set, update }: { s: Settings; set: Setter; update: Updater }) {
  const [engines, setEngines] = useState<SearchEngineDef[]>([]);
  const [draft, setDraft] = useState({ name: '', url: '' });
  useEffect(() => void api.invoke<SearchEngineDef[]>('engines:list').then(setEngines), [s.customEngines, s.searxngUrl]);
  return (
    <>
      <h2>Búsqueda</h2><p className="lead">Elige tu motor y añade los tuyos. Los operadores avanzados y verticales están en el modo investigación.</p>
      <div className="card">
        <Row title="Motor de búsqueda predeterminado">
          <select className="select" value={s.searchEngine} onChange={(e) => set('searchEngine')(e.target.value)}>
            {engines.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </Row>
        <Row title="Instancia de SearXNG" desc="Metabuscador libre. Puedes usar tu propia instancia.">
          <input className="input" style={{ width: 280 }} defaultValue={s.searxngUrl} onBlur={(e) => set('searxngUrl')(e.target.value.trim())} />
        </Row>
        <Row title="Sugerencias de búsqueda" desc="Envía lo que escribes en la barra al motor elegido para obtener sugerencias. Nunca en ventanas privadas."><Switch checked={s.searchSuggestions} onChange={set('searchSuggestions')} /></Row>
      </div>
      <div className="card">
        <h3>Motores personalizados</h3>
        {s.customEngines.map((e) => (
          <div key={e.id} className="list-row">
            <div className="grow"><div>{e.name}</div><div className="muted small mono">{e.url}</div></div>
            <button className="icon-btn" aria-label={`Eliminar ${e.name}`} onClick={() => void update({ customEngines: s.customEngines.filter((x) => x.id !== e.id), searchEngine: s.searchEngine === e.id ? 'duckduckgo' : s.searchEngine })}><Trash2 size={14} /></button>
          </div>
        ))}
        <div className="row" style={{ marginTop: 8 }}>
          <input className="input" placeholder="Nombre" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} style={{ width: 160 }} />
          <input className="input grow" placeholder="https://ejemplo.com/buscar?q=%s" value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} />
          <button className="btn" onClick={() => void update({ customEngines: [...s.customEngines, { id: `custom-${Date.now()}`, name: draft.name.trim(), url: draft.url.trim(), custom: true }] }).then(() => setDraft({ name: '', url: '' })).catch((e) => toast(errMsg(e), 'error'))}><Plus size={14} />Añadir</button>
        </div>
      </div>
    </>
  );
}

function Privacy({ s, set }: { s: Settings; set: Setter }) {
  const [status, setStatus] = useState<{ lastUpdated: number | null; rules: Record<string, number> } | null>(null);
  const [vault, setVault] = useState<{ backend: string; weak: boolean } | null>(null);
  const [clear, setClear] = useState({ history: true, cookies: false, cache: true, downloads: false, siteData: false, range: 3600000 });
  const [updating, setUpdating] = useState(false);
  useEffect(() => {
    void api.invoke<typeof status>('adblock:status').then(setStatus);
    void api.invoke<typeof vault>('vault:status').then(setVault);
  }, []);
  return (
    <>
      <h2>Privacidad y seguridad</h2>
      <p className="lead">Tú decides qué se comparte. Nota: la navegación privada no guarda historial ni cookies, pero no te hace anónimo frente a tu proveedor de Internet, tu empresa o los sitios que visitas.</p>
      <div className="card">
        <h3><Shield size={16} />Escudo</h3>
        <Row title="Bloquear anuncios" desc={`Reglas activas: ${status?.rules.ads ?? '…'}`}><Switch checked={s.adblock} onChange={set('adblock')} /></Row>
        <Row title="Protección contra rastreadores" desc={`Reglas activas: ${status?.rules.trackers ?? '…'}`}><Switch checked={s.trackerProtection} onChange={set('trackerProtection')} /></Row>
        <Row title="Bloquear cookies de terceros" desc="Elimina las cookies enviadas y recibidas por recursos de otros dominios."><Switch checked={s.blockThirdPartyCookies} onChange={set('blockThirdPartyCookies')} /></Row>
        <Row title="Listas de filtros" desc={status?.lastUpdated ? `Actualizadas ${new Date(status.lastUpdated).toLocaleString('es')}` : 'Usando la lista base incluida. Actualiza para descargar EasyList, EasyPrivacy y URLhaus.'}>
          <button className="btn" disabled={updating} onClick={() => {
            setUpdating(true);
            void api.invoke<{ ok: string[]; failed: string[] }>('adblock:update').then((r) => {
              if (r.ok.length) toast(`Actualizadas: ${r.ok.join(', ')}`, 'ok');
              if (r.failed.length) toast(`No se pudieron descargar: ${r.failed.join('; ')}`, 'error');
              return api.invoke<typeof status>('adblock:status').then(setStatus);
            }).finally(() => setUpdating(false));
          }}><RefreshCw size={14} />{updating ? 'Actualizando…' : 'Actualizar ahora'}</button>
        </Row>
        {s.shieldExceptions.length > 0 && (
          <Row title="Sitios con el escudo desactivado" desc={s.shieldExceptions.join(', ')}><button className="btn ghost" onClick={() => set('shieldExceptions')([])}>Reactivar en todos</button></Row>
        )}
      </div>
      <div className="card">
        <h3><Lock size={16} />Seguridad</h3>
        <Row title="Actualizar automáticamente a HTTPS" desc="Si el sitio no admite HTTPS, se te preguntará antes de usar HTTP."><Switch checked={s.httpsUpgrade} onChange={set('httpsUpgrade')} /></Row>
        <Row title="Protección contra sitios maliciosos" desc="Bloquea dominios de listas de malware y phishing (lista local; actualizable con URLhaus). No envía tus URLs a terceros."><Switch checked={s.maliciousSiteProtection} onChange={set('maliciousSiteProtection')} /></Row>
        <Row title="Enviar «Do Not Track»"><Switch checked={s.sendDoNotTrack} onChange={set('sendDoNotTrack')} /></Row>
        <Row title="Enviar Global Privacy Control (GPC)" desc="Señal con validez legal en algunas jurisdicciones para no vender tus datos."><Switch checked={s.sendGPC} onChange={set('sendGPC')} /></Row>
        <Row title="Almacén de contraseñas" desc={vault ? (vault.weak ? `Sin llavero del sistema (${vault.backend}): las contraseñas se cifran con una clave local fija. Instala/activa GNOME Keyring o KWallet para mayor protección.` : `Cifrado con ${vault.backend}`) : '…'}>
          <button className="btn" onClick={() => void api.invoke('tab:navigate', null, 'nexus://passwords/')}>Gestionar</button>
        </Row>
      </div>
      <div className="card">
        <h3>DNS seguro (DNS sobre HTTPS)</h3>
        <Row title="Modo" desc="«Automático» usa DoH cuando está disponible; «Seguro» lo exige (si falla, no se resuelve).">
          <select className="select" value={s.dohMode} onChange={(e) => set('dohMode')(e.target.value as Settings['dohMode'])}>
            <option value="off">Desactivado</option><option value="automatic">Automático</option><option value="secure">Seguro (estricto)</option>
          </select>
        </Row>
        <Row title="Proveedor">
          <select className="select" value={s.dohProvider} onChange={(e) => set('dohProvider')(e.target.value as Settings['dohProvider'])}>
            {Object.entries(DOH_PROVIDERS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
            <option value="custom">Personalizado</option>
          </select>
        </Row>
        {s.dohProvider === 'custom' && <Row title="URL DoH personalizada"><input className="input" style={{ width: 320 }} placeholder="https://dns.ejemplo/dns-query" defaultValue={s.dohCustomUrl} onBlur={(e) => set('dohCustomUrl')(e.target.value.trim())} /></Row>}
      </div>
      <div className="card">
        <h3>Proxy</h3>
        <Row title="Modo">
          <select className="select" value={s.proxyMode} onChange={(e) => set('proxyMode')(e.target.value as Settings['proxyMode'])}>
            <option value="system">Usar la configuración del sistema</option><option value="direct">Sin proxy</option><option value="fixed">Manual</option><option value="pac">Script PAC</option>
          </select>
        </Row>
        {s.proxyMode === 'fixed' && (
          <>
            <Row title="Servidores" desc="Ej.: http=proxy:8080;https=proxy:8443 o socks5://127.0.0.1:1080"><input className="input" style={{ width: 320 }} defaultValue={s.proxyRules} onBlur={(e) => set('proxyRules')(e.target.value)} /></Row>
            <Row title="Excepciones" desc="Hosts separados por comas. <local> excluye nombres sin punto."><input className="input" style={{ width: 320 }} defaultValue={s.proxyBypass} onBlur={(e) => set('proxyBypass')(e.target.value)} /></Row>
          </>
        )}
        {s.proxyMode === 'pac' && <Row title="URL del script PAC"><input className="input" style={{ width: 320 }} defaultValue={s.proxyPacUrl} onBlur={(e) => set('proxyPacUrl')(e.target.value)} /></Row>}
      </div>
      <div className="card">
        <h3><Trash2 size={16} />Borrar datos de navegación</h3>
        <div className="row" style={{ flexWrap: 'wrap', gap: 14, margin: '6px 0 12px' }}>
          {([['history', 'Historial'], ['cookies', 'Cookies'], ['cache', 'Caché'], ['siteData', 'Datos de sitios'], ['downloads', 'Lista de descargas']] as const).map(([k, l]) => (
            <label key={k} className="row"><input type="checkbox" checked={clear[k]} onChange={(e) => setClear({ ...clear, [k]: e.target.checked })} />{l}</label>
          ))}
          <select className="select" value={clear.range} onChange={(e) => setClear({ ...clear, range: Number(e.target.value) })}>
            <option value={3600000}>Última hora</option><option value={86400000}>Últimas 24 horas</option><option value={604800000}>Últimos 7 días</option><option value={0}>Desde siempre</option>
          </select>
          <button className="btn danger solid" onClick={() => void api.invoke('privacy:clear', { ...clear, since: clear.range ? Date.now() - clear.range : 0 }).then(() => toast('Datos borrados', 'ok'))}>Borrar ahora</button>
        </div>
        <div className="menu-label">Borrar automáticamente al cerrar NEXUS</div>
        {([['history', 'Historial'], ['cookies', 'Cookies'], ['cache', 'Caché'], ['siteData', 'Datos de sitios'], ['downloads', 'Lista de descargas']] as const).map(([k, l]) => (
          <Row key={k} title={l}><Switch checked={s.clearOnExit[k]} onChange={(v) => set('clearOnExit')({ ...s.clearOnExit, [k]: v })} /></Row>
        ))}
        <Row title="Conservar historial durante">
          <select className="select" value={s.historyRetentionDays} onChange={(e) => set('historyRetentionDays')(Number(e.target.value))}>
            {[7, 30, 90, 180, 365, 0].map((d) => <option key={d} value={d}>{d ? `${d} días` : 'Sin límite'}</option>)}
          </select>
        </Row>
      </div>
    </>
  );
}

function Permissions() {
  const [list, setList] = useState<{ origin: string; permission: string; decision: string; updatedAt: number }[]>([]);
  const load = () => void api.invoke<typeof list>('permissions:list').then(setList);
  useEffect(load, []);
  return (
    <>
      <h2>Permisos de sitios</h2><p className="lead">Cámara, micrófono, ubicación, notificaciones y más. Los sitios deben pedir permiso; aquí revocas o cambias lo decidido.</p>
      <div className="card">
        {list.length === 0 && <div className="empty">Ningún sitio tiene permisos guardados.</div>}
        {list.map((p) => (
          <div key={`${p.origin}${p.permission}`} className="list-row">
            <div className="grow"><div>{p.origin}</div><div className="muted small">{PERMISSION_LABELS[p.permission] ?? ({ camera: 'Cámara', microphone: 'Micrófono' } as Record<string, string>)[p.permission] ?? p.permission}</div></div>
            <span className={`chip ${p.decision === 'allow' ? 'ok' : 'bad'}`}>{p.decision === 'allow' ? 'Permitido' : 'Bloqueado'}</span>
            <button className="btn sm" onClick={() => void api.invoke('permissions:set', p.origin, p.permission, p.decision === 'allow' ? 'deny' : 'allow').then(load)}>{p.decision === 'allow' ? 'Bloquear' : 'Permitir'}</button>
            <button className="icon-btn" aria-label="Restablecer" onClick={() => void api.invoke('permissions:set', p.origin, p.permission, null).then(load)}><X size={14} /></button>
          </div>
        ))}
      </div>
    </>
  );
}

function AISettings({ s, set, update }: { s: Settings; set: Setter; update: Updater }) {
  const [key, setKey] = useState('');
  const [status, setStatus] = useState<{ hasKey: boolean; vault: { weak: boolean; backend: string } } | null>(null);
  const [ollama, setOllama] = useState<string[]>([]);
  const load = () => void api.invoke<typeof status>('ai:status').then(setStatus);
  useEffect(load, [s.aiProvider]);
  useEffect(() => {
    if (s.aiProvider === 'ollama') void api.invoke<string[]>('ai:ollamaModels').then(setOllama);
  }, [s.aiProvider, s.aiBaseUrl]);
  const models = s.aiProvider === 'ollama' && ollama.length ? ollama : AI_MODELS[s.aiProvider];
  return (
    <>
      <h2>Inteligencia artificial</h2>
      <p className="lead">Asistente opcional. Antes de enviar contenido de tus páginas a un proveedor externo se te pide autorización. Con Ollama, todo se procesa en tu equipo.</p>
      <div className="card">
        <Row title="Activar el asistente"><Switch checked={s.aiEnabled} onChange={set('aiEnabled')} /></Row>
        <Row title="Proveedor">
          <select className="select" value={s.aiProvider} onChange={(e) => {
            const p = e.target.value as Settings['aiProvider'];
            void update({ aiProvider: p, aiModel: AI_MODELS[p][0], aiBaseUrl: '' });
          }}>
            <option value="anthropic">Anthropic (Claude)</option><option value="openai">Compatible con OpenAI (OpenAI, OpenRouter, LM Studio…)</option><option value="ollama">Ollama (modelos locales)</option>
          </select>
        </Row>
        <Row title="Modelo">
          <div className="row">
            <select className="select" value={models.includes(s.aiModel) ? s.aiModel : '__custom'} onChange={(e) => e.target.value !== '__custom' && set('aiModel')(e.target.value)}>
              {models.map((m) => <option key={m} value={m}>{m}</option>)}
              <option value="__custom">Otro…</option>
            </select>
            <input className="input" style={{ width: 200 }} value={s.aiModel} onChange={(e) => set('aiModel')(e.target.value)} aria-label="Identificador del modelo" />
          </div>
        </Row>
        {s.aiProvider === 'anthropic' && (
          <Row title="Esfuerzo de razonamiento" desc="Más esfuerzo = respuestas más elaboradas, más lentas y con más coste.">
            <select className="select" value={s.aiEffort} onChange={(e) => set('aiEffort')(e.target.value as Settings['aiEffort'])}>
              <option value="low">Bajo</option><option value="medium">Medio</option><option value="high">Alto</option><option value="xhigh">Muy alto</option><option value="max">Máximo</option>
            </select>
          </Row>
        )}
        <Row title="URL base" desc={s.aiProvider === 'ollama' ? 'Por defecto http://127.0.0.1:11434' : s.aiProvider === 'openai' ? 'Por defecto https://api.openai.com/v1 (cambia para OpenRouter, LM Studio, vLLM…)' : 'Déjalo vacío para la API oficial.'}>
          <input className="input" style={{ width: 300 }} defaultValue={s.aiBaseUrl} onBlur={(e) => set('aiBaseUrl')(e.target.value.trim())} />
        </Row>
        {s.aiProvider !== 'ollama' && (
          <Row title="Clave de API" desc={status?.hasKey ? 'Guardada y cifrada con el llavero del sistema.' : 'No configurada.'}>
            <div className="row">
              <input className="input" type="password" placeholder={status?.hasKey ? '••••••••' : 'Pega tu clave'} value={key} onChange={(e) => setKey(e.target.value)} style={{ width: 220 }} autoComplete="off" />
              <button className="btn primary" disabled={!key.trim()} onClick={() => void api.invoke('ai:setKey', s.aiProvider, key).then(() => { setKey(''); load(); toast('Clave guardada', 'ok'); }).catch((e) => toast(errMsg(e), 'error'))}>Guardar</button>
              {status?.hasKey && <button className="btn ghost danger" onClick={() => void api.invoke('ai:setKey', s.aiProvider, null).then(load)}>Eliminar</button>}
            </div>
          </Row>
        )}
        <Row title="Autorización para compartir páginas">
          <select className="select" value={s.aiConsent} onChange={(e) => set('aiConsent')(e.target.value as Settings['aiConsent'])}>
            <option value="ask">Preguntar siempre</option><option value="session">Preguntar una vez por sesión</option><option value="always">No preguntar (no recomendado)</option>
          </select>
        </Row>
        <Row title="Idioma de las respuestas"><input className="input" style={{ width: 80 }} value={s.aiLanguage} onChange={(e) => set('aiLanguage')(e.target.value)} /></Row>
        <Row title="Idioma de destino para traducciones"><input className="input" style={{ width: 80 }} value={s.translateTarget} onChange={(e) => set('translateTarget')(e.target.value)} /></Row>
      </div>
      {status?.vault.weak && <div className="card small muted">Aviso: este sistema no tiene llavero activo ({status.vault.backend}); las claves se cifran con una clave local fija.</div>}
    </>
  );
}

function Shortcuts({ s, update }: { s: Settings; update: Updater }) {
  const [recording, setRecording] = useState<string | null>(null);
  const conflicts = findConflicts(s.shortcuts);
  const conflicted = new Set(conflicts.flat());
  return (
    <>
      <h2>Atajos de teclado</h2><p className="lead">Haz clic en un atajo y pulsa la nueva combinación. «Ctrl» equivale a «Cmd» en macOS.</p>
      {conflicts.length > 0 && <div className="card" style={{ borderColor: 'var(--warning)' }}>Atajos duplicados: {conflicts.map((c) => c.map((a) => SHORTCUT_LABELS[a]).join(' / ')).join('; ')}</div>}
      <div className="card">
        {Object.entries(SHORTCUT_LABELS).map(([action, label]) => (
          <Row key={action} title={label}>
            <div className="row">
              <button className={`btn sm mono${conflicted.has(action) ? ' danger' : ''}`} style={{ minWidth: 140 }}
                onClick={() => setRecording(action)}
                onKeyDown={(e) => {
                  if (recording !== action) return;
                  e.preventDefault();
                  if (e.key === 'Escape') return setRecording(null);
                  const acc = eventToAccelerator({ key: e.key, control: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey, alt: e.altKey }, navigator.platform.startsWith('Mac'));
                  if (!acc) return;
                  void update({ shortcuts: { ...s.shortcuts, [action]: canonicalAccelerator(acc) } });
                  setRecording(null);
                }}
                onBlur={() => setRecording(null)}>
                {recording === action ? 'Pulsa una combinación…' : s.shortcuts[action] || 'Sin asignar'}
              </button>
              <button className="icon-btn" aria-label="Quitar" onClick={() => void update({ shortcuts: { ...s.shortcuts, [action]: '' } })}><X size={13} /></button>
            </div>
          </Row>
        ))}
      </div>
      <button className="btn" style={{ marginTop: 14 }} onClick={() => void api.invoke('settings:reset').then(() => toast('Configuración restablecida', 'ok'))}><RotateCcw size={14} />Restablecer toda la configuración</button>
    </>
  );
}

function Profiles() {
  const [data, setData] = useState<{ profiles: Profile[]; current: string | null }>({ profiles: [], current: null });
  const [name, setName] = useState('');
  const load = () => void api.invoke<typeof data>('profiles:list').then(setData);
  useEffect(load, []);
  return (
    <>
      <h2>Perfiles</h2><p className="lead">Cada perfil tiene su propio historial, marcadores, contraseñas, cookies y extensiones, totalmente aislados.</p>
      <div className="card">
        {data.profiles.map((p) => (
          <div key={p.id} className="list-row">
            <span className="profile-dot" style={{ background: p.color, width: 14, height: 14 }} />
            <input className="input grow" defaultValue={p.name} onBlur={(e) => e.target.value !== p.name && void api.invoke('profiles:rename', p.id, e.target.value).then(load)} aria-label="Nombre del perfil" />
            {p.id === data.current ? <span className="chip accent">Actual</span> : <button className="btn sm" onClick={() => void api.invoke('profiles:open', p.id)}>Abrir</button>}
            {p.id !== 'default' && <button className="icon-btn" aria-label={`Eliminar ${p.name}`} onClick={() => void api.invoke('profiles:delete', p.id).then(load)}><Trash2 size={14} /></button>}
          </div>
        ))}
        <div className="row" style={{ marginTop: 10 }}>
          <input className="input grow" placeholder="Nombre del nuevo perfil (Trabajo, Estudios…)" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn primary" disabled={!name.trim()} onClick={() => void api.invoke('profiles:create', name).then(() => { setName(''); load(); })}><Plus size={14} />Crear y abrir</button>
        </div>
      </div>
    </>
  );
}

function Extensions() {
  const [list, setList] = useState<{ path: string; loaded: boolean; id: string | null; name: string; version: string }[]>([]);
  const load = () => void api.invoke<typeof list>('extensions:list').then(setList);
  useEffect(load, []);
  return (
    <>
      <h2>Extensiones</h2>
      <p className="lead">NEXUS carga extensiones de Chrome descomprimidas (carpeta con manifest.json). Electron implementa un subconjunto de las APIs de extensiones: las basadas en content scripts, devtools y almacenamiento funcionan; otras (p. ej. algunas de chrome.tabs o la Chrome Web Store) pueden no estar disponibles.</p>
      <div className="card">
        {list.length === 0 && <div className="empty">No hay extensiones instaladas.</div>}
        {list.map((e) => (
          <div key={e.path} className="list-row">
            <Puzzle size={18} className="muted" />
            <div className="grow"><div>{e.name} <span className="muted small">{e.version}</span></div><div className="muted small mono ellipsis">{e.path}</div></div>
            <span className={`chip ${e.loaded ? 'ok' : 'bad'}`}>{e.loaded ? 'Activa' : 'Error al cargar'}</span>
            <button className="icon-btn" aria-label="Eliminar" onClick={() => void api.invoke('extensions:remove', e.path).then(load)}><Trash2 size={14} /></button>
          </div>
        ))}
        <button className="btn primary" style={{ marginTop: 10 }} onClick={() => void api.invoke('extensions:load').then((r) => { if (r) toast('Extensión cargada', 'ok'); load(); }).catch((e) => toast(errMsg(e), 'error'))}><Plus size={14} />Cargar extensión descomprimida…</button>
      </div>
    </>
  );
}

function Updates() {
  const [st, setSt] = useState<{ state: string; version?: string; progress?: number; message?: string; current: string } | null>(null);
  useEffect(() => {
    void api.invoke<typeof st>('updates:status').then(setSt);
    return api.on<typeof st>('updates:status', (x) => setSt((p) => ({ ...(p ?? { current: '' }), ...x! })));
  }, []);
  const labels: Record<string, string> = {
    idle: 'Sin comprobar', checking: 'Comprobando…', available: `Nueva versión ${st?.version} disponible`, 'not-available': 'Tienes la última versión',
    downloading: `Descargando… ${st?.progress ?? 0}%`, downloaded: `Versión ${st?.version} lista para instalar`, error: `Error: ${st?.message}`, unsupported: st?.message ?? 'No disponible',
  };
  return (
    <>
      <h2>Actualizaciones</h2><p className="lead">NEXUS se actualiza desde las versiones publicadas en GitHub Releases (AppImage, instalador de Windows y DMG). Los paquetes .deb se actualizan con el gestor del sistema.</p>
      <div className="card">
        <Row title={`Versión instalada: ${st?.current ?? '…'}`} desc={st ? labels[st.state] : ''}>
          <div className="row">
            <button className="btn" disabled={st?.state === 'unsupported' || st?.state === 'checking'} onClick={() => void api.invoke('updates:action', 'check')}><RefreshCw size={14} />Buscar actualizaciones</button>
            {st?.state === 'available' && <button className="btn primary" onClick={() => void api.invoke('updates:action', 'download')}>Descargar</button>}
            {st?.state === 'downloaded' && <button className="btn primary" onClick={() => void api.invoke('updates:action', 'install')}>Reiniciar e instalar</button>}
          </div>
        </Row>
      </div>
      <div className="card"><Gauge size={14} /> <span className="muted small">Las actualizaciones nunca se instalan sin que lo confirmes.</span></div>
    </>
  );
}
