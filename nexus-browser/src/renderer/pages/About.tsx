import { useEffect, useState } from 'react';
import { api } from '../api';
import { PageShell } from '../components/PageShell';
import { SHORTCUT_LABELS } from '../../shared/shortcuts';
import type { Settings } from '../../shared/types';

export default function About() {
  const [info, setInfo] = useState<Record<string, string | boolean> | null>(null);
  const [s, setS] = useState<Settings | null>(null);
  useEffect(() => {
    void api.invoke<Record<string, string | boolean>>('app:info').then(setInfo);
    void api.invoke<Settings>('settings:get').then(setS);
  }, []);
  return (
    <PageShell>
      <div className="row" style={{ gap: 16, marginBottom: 20 }}>
        <span className="brand-mark" style={{ width: 54, height: 54, borderRadius: 16 }} />
        <div>
          <h2 style={{ margin: 0 }}>NEXUS Browser</h2>
          <div className="muted">Versión {String(info?.version ?? '…')} · Chromium {String(info?.chrome ?? '')} · Electron {String(info?.electron ?? '')}</div>
        </div>
      </div>
      <div className="card">
        <h3>Sistema</h3>
        <dl className="kv">
          <dt>Plataforma</dt><dd>{String(info?.platform)} ({String(info?.arch)})</dd>
          <dt>Node.js</dt><dd>{String(info?.node)}</dd>
          <dt>V8</dt><dd>{String(info?.v8)}</dd>
          <dt>Datos de usuario</dt><dd>{String(info?.userData)}</dd>
          <dt>Compilación</dt><dd>{info?.packaged ? 'Empaquetada' : 'Desarrollo'}</dd>
        </dl>
      </div>
      <div className="card">
        <h3>Guía rápida</h3>
        <ul style={{ lineHeight: 1.8, margin: 0, paddingLeft: 20 }}>
          <li><strong>Barra unificada:</strong> escribe una dirección o una búsqueda. <span className="kbd">Alt+Enter</span> abre el resultado en una pestaña nueva. Empieza con <span className="kbd">?</span> para forzar búsqueda.</li>
          <li><strong>Pestañas:</strong> arrastra para reordenar, clic derecho para fijar, agrupar, suspender o abrir en pantalla dividida. Clic central para cerrar.</li>
          <li><strong>Paleta de comandos:</strong> <span className="kbd">Ctrl+K</span> para buscar cualquier acción o pestaña.</li>
          <li><strong>Escudo:</strong> el icono del escudo muestra lo bloqueado y permite desactivarlo por sitio.</li>
          <li><strong>IA:</strong> <span className="kbd">Alt+A</span> abre el asistente. Siempre pide permiso antes de enviar páginas a servicios externos.</li>
          <li><strong>Developer &amp; Technical Mode:</strong> <span className="kbd">Ctrl+Shift+D</span> (red, consola, cookies, TLS, DNS, rendimiento, API, editor, terminal, HAR).</li>
          <li><strong>Centro de control:</strong> <span className="kbd">Shift+Esc</span> para ver CPU, memoria, procesos y privacidad.</li>
          <li><strong>Ventana privada:</strong> <span className="kbd">Ctrl+Shift+N</span>. No guarda historial ni cookies, pero no te hace anónimo.</li>
        </ul>
      </div>
      <div className="card">
        <h3>Atajos actuales</h3>
        <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 6 }}>
          {s && Object.entries(SHORTCUT_LABELS).map(([k, l]) => <div key={k} className="row small"><span className="grow">{l}</span><span className="kbd">{s.shortcuts[k] || '—'}</span></div>)}
        </div>
      </div>
      <div className="card small muted">
        NEXUS se construye sobre Chromium mediante Electron y conserva sus protecciones: aislamiento de sitios, sandbox de procesos y verificación de certificados. Software libre bajo licencia MIT.
      </div>
    </PageShell>
  );
}
