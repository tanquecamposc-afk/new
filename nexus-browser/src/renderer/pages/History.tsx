import { useEffect, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { HistoryEntry } from '../../shared/types';
import { PageShell } from '../components/PageShell';
import { Favicon, Modal, toast } from '../components/common';

export default function HistoryPage() {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<HistoryEntry[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [more, setMore] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const PAGE = 100;

  const load = (reset = true) => {
    const offset = reset ? 0 : items.length;
    void api.invoke<HistoryEntry[]>('history:search', q, PAGE, offset).then((r) => {
      setItems(reset ? r : [...items, ...r]);
      setMore(r.length === PAGE);
      if (reset) setSelected(new Set());
    });
  };
  useEffect(() => {
    const t = setTimeout(() => load(true), 150);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = new Map<string, HistoryEntry[]>();
  for (const h of items) {
    const d = new Date(h.visitedAt);
    const today = new Date();
    const yest = new Date(Date.now() - 86400000);
    const key = d.toDateString() === today.toDateString() ? 'Hoy' : d.toDateString() === yest.toDateString() ? 'Ayer' : d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    groups.set(key, [...(groups.get(key) ?? []), h]);
  }

  return (
    <PageShell>
      <h2>Historial</h2>
      <p className="lead">Se guarda solo en este equipo. Las ventanas privadas no dejan rastro aquí.</p>
      <div className="row" style={{ marginBottom: 16 }}>
        <div className="omnibox grow" style={{ borderRadius: 10 }}>
          <Search size={15} className="muted" />
          <input autoFocus placeholder="Buscar en el historial" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {selected.size > 0 && (
          <button className="btn danger" onClick={() => void api.invoke('history:delete', [...selected]).then(() => { toast(`${selected.size} entradas eliminadas`, 'ok'); load(true); })}>
            <Trash2 size={14} />Eliminar {selected.size}
          </button>
        )}
        <button className="btn" onClick={() => setConfirm(true)}>Borrar todo</button>
      </div>
      {items.length === 0 && <div className="empty card">{q ? 'Sin resultados' : 'El historial está vacío'}</div>}
      {[...groups.entries()].map(([day, list]) => (
        <div key={day} className="card">
          <h3 style={{ textTransform: 'capitalize' }}>{day}</h3>
          {list.map((h) => (
            <div key={h.id} className="list-row">
              <input type="checkbox" checked={selected.has(h.id)} aria-label="Seleccionar" onChange={(e) => {
                const n = new Set(selected);
                if (e.target.checked) n.add(h.id); else n.delete(h.id);
                setSelected(n);
              }} />
              <span className="muted small mono" style={{ width: 46 }}>{new Date(h.visitedAt).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}</span>
              <Favicon url={h.url} />
              <a className="grow ellipsis" href={h.url} onClick={(e) => { e.preventDefault(); void api.invoke('tab:navigate', null, h.url); }} style={{ color: 'var(--text)' }}>{h.title || h.url}</a>
              <span className="muted small ellipsis" style={{ maxWidth: 260 }}>{h.url}</span>
              {h.visitCount > 1 && <span className="chip">{h.visitCount}×</span>}
            </div>
          ))}
        </div>
      ))}
      {more && items.length > 0 && <button className="btn" style={{ marginTop: 12 }} onClick={() => load(false)}>Cargar más</button>}
      {confirm && (
        <Modal onClose={() => setConfirm(false)}>
          <h3>¿Borrar todo el historial?</h3>
          <p className="muted">Se eliminarán todas las entradas del historial de este perfil. Esta acción no se puede deshacer.</p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" onClick={() => setConfirm(false)}>Cancelar</button>
            <button className="btn danger solid" onClick={() => void api.invoke('history:clear', 0).then(() => { setConfirm(false); load(true); toast('Historial borrado', 'ok'); })}>Borrar</button>
          </div>
        </Modal>
      )}
    </PageShell>
  );
}
