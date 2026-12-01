import { StrictMode, lazy, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { api } from './api';
import { applyTheme } from './theme';
import type { Settings } from '../shared/types';
import { Toasts } from './components/common';

const BrowserChrome = lazy(() => import('./chrome/BrowserChrome'));
const NewTab = lazy(() => import('./pages/NewTab'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const HistoryPage = lazy(() => import('./pages/History'));
const BookmarksPage = lazy(() => import('./pages/Bookmarks'));
const DownloadsPage = lazy(() => import('./pages/Downloads'));
const ControlCenter = lazy(() => import('./pages/ControlCenter'));
const Research = lazy(() => import('./pages/Research'));
const Notes = lazy(() => import('./pages/Notes'));
const Passwords = lazy(() => import('./pages/Passwords'));
const Blocked = lazy(() => import('./pages/Blocked'));
const About = lazy(() => import('./pages/About'));
const Automations = lazy(() => import('./pages/Automations'));

const PAGES: Record<string, { title: string; C: React.ComponentType }> = {
  chrome: { title: 'NEXUS', C: BrowserChrome },
  newtab: { title: 'Nueva pestaña', C: NewTab },
  settings: { title: 'Configuración', C: SettingsPage },
  extensions: { title: 'Extensiones', C: SettingsPage },
  history: { title: 'Historial', C: HistoryPage },
  bookmarks: { title: 'Marcadores', C: BookmarksPage },
  downloads: { title: 'Descargas', C: DownloadsPage },
  control: { title: 'Centro de control', C: ControlCenter },
  research: { title: 'Investigación', C: Research },
  notes: { title: 'Notas', C: Notes },
  passwords: { title: 'Contraseñas', C: Passwords },
  blocked: { title: 'Sitio bloqueado', C: Blocked },
  about: { title: 'Acerca de NEXUS', C: About },
  automations: { title: 'Automatizaciones', C: Automations },
};

function Root() {
  const page = PAGES[location.hostname] ?? PAGES.newtab;
  useEffect(() => {
    document.title = page.title;
    if (location.hostname !== 'chrome') document.body.classList.add('page');
    void api.invoke<Settings>('settings:get').then(applyTheme).catch(() => undefined);
    const off = api.on<Settings>('settings:changed', applyTheme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMq = () => void api.invoke<Settings>('settings:get').then(applyTheme);
    mq.addEventListener('change', onMq);
    return () => {
      off();
      mq.removeEventListener('change', onMq);
    };
  }, [page.title]);
  const C = page.C;
  return (
    <>
      <Suspense fallback={null}>
        <C />
      </Suspense>
      <Toasts />
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
