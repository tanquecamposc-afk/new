import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Download, Folder, FolderPlus, Pencil, Search, Trash2, Upload } from 'lucide-react';
import { api, useEvent } from '../api';
import type { Bookmark } from '../../shared/types';
import { PageShell } from '../components/PageShell';
import { Favicon, errMsg, toast } from '../components/common';

export default function BookmarksPage() {
  const [all, setAll] = useState<Bookmark[]>([]);
  const [folder, setFolder] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<{ id: number; title: string; url: string } | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const load = () => void api.invoke<Bookmark[]>('bookmarks:list').then(setAll);
  useEffect(load, []);
  useEvent('bookmarks:changed', load);

  const path = useMemo(() => {
    const out: Bookmark[] = [];
    let cur = all.find((b) => b.id === folder);
    while (cur) {
      out.unshift(cur);
      cur = all.find((b) => b.id === cur!.parentId);
    }
    return out;
  }, [all, folder]);

  const list = q
    ? all.filter((b) => b.url && (b.title.toLowerCase().includes(q.toLowerCase()) || b.url.toLowerCase().includes(q.toLowerCase())))
    : all.filter((b) => b.parentId === folder).sort((a, b) => Number(a.url !== null) - Number(b.url !== null) || a.position - b.position);

  const folders = all.filter((b) => b.url === null);
  return (
    <PageShell>
      <h2>Marcadores</h2>
      <p className="lead">Organiza tus sitios en carpetas. Arrastra un marcador sobre una carpeta para moverlo. Importa y exporta en el formato HTML estándar de los navegadores.</p>
      <div className="row" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
        <div className="omnibox grow" style={{ borderRadius: 10 }}><Search size={15} className="muted" /><input placeholder="Buscar marcadores" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <button className="btn" onClick={() => void api.invoke('bookmarks:add', { title: 'Nueva carpeta', url: null, parentId: folder }).then(load)}><FolderPlus size={14} />Carpeta</button>
        <button className="btn" onClick={() => void api.invoke<number>('bookmarks:import').then((n) => n && toast(`${n} marcadores importados`, 'ok')).catch((e) => toast(errMsg(e), 'error'))}><Upload size={14} />Importar</button>
        <button className="btn" onClick={() => void api.invoke('bookmarks:export').then((ok) => ok && toast('Marcadores exportados', 'ok'))}><Download size={14} />Exportar</button>
      </div>
      {!q && (
        <div className="row small" style={{ marginBottom: 10 }}>
          <button className="btn sm ghost" onClick={() => setFolder(null)} onDragOver={(e) => e.preventDefault()} onDrop={() => dragId && void api.invoke('bookmarks:update', dragId, { parentId: null }).then(load)}>Todos</button>
          {path.map((p) => (<span key={p.id} className="row"><ChevronRight size={13} className="muted" /><button className="btn sm ghost" onClick={() => setFolder(p.id)}>{p.title}</button></span>))}
        </div>
      )}
      <div className="card">
        {list.length === 0 && <div className="empty">{q ? 'Sin resultados' : 'Carpeta vacía. Usa la estrella de la barra de direcciones o Ctrl+D para añadir la página actual.'}</div>}
        {list.map((b) => (
          <div key={b.id} className="list-row" draggable onDragStart={() => setDragId(b.id)} onDragEnd={() => setDragId(null)}
            onDragOver={(e) => b.url === null && e.preventDefault()}
            onDrop={() => {
              if (b.url !== null || !dragId || dragId === b.id) return;
              void api.invoke('bookmarks:update', dragId, { parentId: b.id }).then(load).catch((e) => toast(errMsg(e), 'error'));
            }}>
            {b.url === null ? <Folder size={16} color="var(--accent)" /> : <Favicon url={b.url} />}
            {editing?.id === b.id ? (
              <>
                <input className="input grow" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} autoFocus />
                {b.url !== null && <input className="input grow" value={editing.url} onChange={(e) => setEditing({ ...editing, url: e.target.value })} />}
                <button className="btn sm primary" onClick={() => void api.invoke('bookmarks:update', b.id, { title: editing.title, ...(b.url !== null ? { url: editing.url } : {}) }).then(() => { setEditing(null); load(); })}>Guardar</button>
              </>
            ) : (
              <>
                {b.url === null ? (
                  <button className="grow ellipsis" style={{ textAlign: 'left', background: 'none', border: 0, cursor: 'pointer', fontWeight: 600 }} onClick={() => { setFolder(b.id); setQ(''); }}>{b.title}<span className="muted small"> · {all.filter((x) => x.parentId === b.id).length}</span></button>
                ) : (
                  <a className="grow ellipsis" href={b.url} style={{ color: 'var(--text)' }} onClick={(e) => { e.preventDefault(); void api.invoke(e.ctrlKey ? 'tab:new' : 'tab:navigate', ...(e.ctrlKey ? [b.url] : [null, b.url])); }}>{b.title}</a>
                )}
                {b.url && <span className="muted small ellipsis" style={{ maxWidth: 280 }}>{b.url}</span>}
                {b.url && folders.length > 0 && (
                  <select className="select" style={{ height: 26, width: 130 }} value={b.parentId ?? ''} onChange={(e) => void api.invoke('bookmarks:update', b.id, { parentId: e.target.value ? Number(e.target.value) : null }).then(load)} aria-label="Mover a carpeta">
                    <option value="">(raíz)</option>
                    {folders.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}
                  </select>
                )}
                <button className="icon-btn" aria-label="Editar" onClick={() => setEditing({ id: b.id, title: b.title, url: b.url ?? '' })}><Pencil size={14} /></button>
                <button className="icon-btn" aria-label="Eliminar" onClick={() => void api.invoke('bookmarks:delete', b.id).then(load)}><Trash2 size={14} /></button>
              </>
            )}
          </div>
        ))}
      </div>
    </PageShell>
  );
}
