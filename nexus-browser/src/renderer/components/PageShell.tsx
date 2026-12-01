import type { ReactNode } from 'react';
import { Bookmark, Clock, Download, Gauge, KeyRound, NotebookPen, Settings, Telescope, Workflow } from 'lucide-react';
import { api } from '../api';

const LINKS = [
  { page: 'settings', label: 'Configuración', icon: Settings },
  { page: 'history', label: 'Historial', icon: Clock },
  { page: 'bookmarks', label: 'Marcadores', icon: Bookmark },
  { page: 'downloads', label: 'Descargas', icon: Download },
  { page: 'passwords', label: 'Contraseñas', icon: KeyRound },
  { page: 'notes', label: 'Notas', icon: NotebookPen },
  { page: 'research', label: 'Investigación', icon: Telescope },
  { page: 'automations', label: 'Automatizaciones', icon: Workflow },
  { page: 'control', label: 'Centro de control', icon: Gauge },
];

export function PageShell({ children, nav }: { children: ReactNode; nav?: ReactNode }) {
  const current = location.hostname;
  return (
    <div className="page-shell">
      <aside className="page-nav">
        <h1><span className="brand-mark" />NEXUS</h1>
        {nav}
        {nav && <div className="sep" />}
        {LINKS.map((l) => (
          <button key={l.page} className={`menu-item${current === l.page ? ' sel' : ''}`} onClick={() => void api.invoke('tab:navigate', null, `nexus://${l.page}/`)}>
            <l.icon size={15} />{l.label}
          </button>
        ))}
      </aside>
      <main className="page-main">{children}</main>
    </div>
  );
}
