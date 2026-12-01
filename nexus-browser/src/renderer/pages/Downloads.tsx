import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api, useEvent } from '../api';
import type { DownloadItemInfo } from '../../shared/types';
import { PageShell } from '../components/PageShell';
import { DownloadRow } from '../chrome/Popovers';

export default function DownloadsPage() {
  const [items, setItems] = useState<DownloadItemInfo[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => void api.invoke<DownloadItemInfo[]>('downloads:list').then(setItems), []);
  useEvent<DownloadItemInfo[]>('downloads:update', setItems);
  const list = items.filter((d) => !q || d.filename.toLowerCase().includes(q.toLowerCase()) || d.url.toLowerCase().includes(q.toLowerCase()));
  return (
    <PageShell>
      <h2>Descargas</h2>
      <p className="lead">Los ejecutables y archivos sospechosos quedan en pausa hasta que confirmes que quieres conservarlos.</p>
      <div className="row" style={{ marginBottom: 14 }}>
        <div className="omnibox grow" style={{ borderRadius: 10 }}><Search size={15} className="muted" /><input placeholder="Buscar descargas" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <button className="btn" onClick={() => void api.invoke<DownloadItemInfo[]>('downloads:clear').then(setItems)}>Limpiar lista</button>
      </div>
      <div className="card">
        {list.length === 0 && <div className="empty">No hay descargas</div>}
        {list.map((d) => (
          <div key={d.id}>
            <DownloadRow d={d} />
            <div className="row small muted" style={{ padding: '0 10px 8px 40px' }}>
              <span className="ellipsis grow">{d.url}</span>
              <span>{new Date(d.startedAt).toLocaleString('es')}</span>
              <button className="btn sm ghost" onClick={() => void api.invoke('downloads:action', d.id, 'remove')}>Quitar de la lista</button>
            </div>
          </div>
        ))}
      </div>
    </PageShell>
  );
}
