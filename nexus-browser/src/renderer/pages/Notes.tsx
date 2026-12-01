import { useEffect, useState } from 'react';
import { Download, Eye, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../api';
import { PageShell } from '../components/PageShell';
import { Markdown, openUrl, toast } from '../components/common';

interface Note { id: number; title: string; content: string; sourceUrl: string; createdAt: number; updatedAt: number }

export default function Notes() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [current, setCurrent] = useState<Note | null>(null);
  const [edit, setEdit] = useState(false);
  const load = (selectId?: number) => void api.invoke<Note[]>('notes:list').then((n) => {
    setNotes(n);
    if (selectId) setCurrent(n.find((x) => x.id === selectId) ?? null);
  });
  useEffect(() => load(), []);
  const save = async (n: Note) => {
    const id = await api.invoke<number>('notes:save', { id: n.id || undefined, title: n.title, content: n.content, sourceUrl: n.sourceUrl });
    load(id);
    toast('Nota guardada', 'ok');
  };
  return (
    <PageShell>
      <h2>Notas</h2>
      <p className="lead">Notas propias y generadas por la IA o el modo investigación. Exportables a Markdown.</p>
      <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', gap: 14 }}>
        <div className="card" style={{ padding: 8 }}>
          <button className="btn primary" style={{ width: '100%', marginBottom: 8 }} onClick={() => { setCurrent({ id: 0, title: 'Nueva nota', content: '', sourceUrl: '', createdAt: Date.now(), updatedAt: Date.now() }); setEdit(true); }}><Plus size={14} />Nueva nota</button>
          {notes.length === 0 && <div className="empty small">Sin notas todavía</div>}
          {notes.map((n) => (
            <button key={n.id} className={`menu-item${current?.id === n.id ? ' sel' : ''}`} style={{ height: 'auto', padding: 8, flexDirection: 'column', alignItems: 'flex-start' }} onClick={() => { setCurrent(n); setEdit(false); }}>
              <span className="ellipsis" style={{ maxWidth: '100%', fontWeight: 600 }}>{n.title || 'Sin título'}</span>
              <span className="muted small">{new Date(n.updatedAt).toLocaleString('es')}</span>
            </button>
          ))}
        </div>
        <div className="card">
          {!current ? <div className="empty">Selecciona o crea una nota</div> : (
            <>
              <div className="row" style={{ marginBottom: 10 }}>
                {edit ? <input className="input grow" value={current.title} onChange={(e) => setCurrent({ ...current, title: e.target.value })} aria-label="Título" /> : <h3 className="grow" style={{ margin: 0 }}>{current.title}</h3>}
                <button className="btn sm" onClick={() => setEdit(!edit)}>{edit ? <><Eye size={13} />Vista</> : <><Pencil size={13} />Editar</>}</button>
                {edit && <button className="btn sm primary" onClick={() => void save(current).then(() => setEdit(false))}>Guardar</button>}
                {current.id > 0 && <button className="btn sm" onClick={() => void api.invoke('notes:export', current.id)}><Download size={13} />.md</button>}
                {current.id > 0 && <button className="icon-btn" aria-label="Eliminar nota" onClick={() => void api.invoke('notes:delete', current.id).then(() => { setCurrent(null); load(); })}><Trash2 size={14} /></button>}
              </div>
              {current.sourceUrl && <div className="small muted" style={{ marginBottom: 8 }}>Fuente: <a href={current.sourceUrl} onClick={(e) => { e.preventDefault(); openUrl(current.sourceUrl); }}>{current.sourceUrl}</a></div>}
              {edit ? (
                <textarea className="input" style={{ width: '100%', minHeight: 420, fontFamily: 'var(--font)' }} value={current.content} onChange={(e) => setCurrent({ ...current, content: e.target.value })} placeholder="Escribe en Markdown…" />
              ) : <Markdown text={current.content || '_Nota vacía_'} />}
            </>
          )}
        </div>
      </div>
    </PageShell>
  );
}
