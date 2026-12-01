import { useEffect, useState } from 'react';
import { Copy, Eye, EyeOff, KeyRound, Plus, Search, Trash2, Wand2 } from 'lucide-react';
import { api } from '../api';
import { PageShell } from '../components/PageShell';
import { errMsg, toast } from '../components/common';

interface Cred { id: number; origin: string; username: string; updatedAt: number }

function generatePassword(len = 20) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+?';
  const arr = new Uint32Array(len);
  crypto.getRandomValues(arr);
  return [...arr].map((n) => chars[n % chars.length]).join('');
}

export default function Passwords() {
  const [list, setList] = useState<Cred[]>([]);
  const [shown, setShown] = useState<Record<number, string>>({});
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<{ available: boolean; backend: string; weak: boolean } | null>(null);
  const [draft, setDraft] = useState({ origin: '', username: '', password: '' });
  const load = () => void api.invoke<Cred[]>('vault:list').then(setList);
  useEffect(() => {
    load();
    void api.invoke<typeof status>('vault:status').then(setStatus);
  }, []);
  const filtered = list.filter((c) => !q || c.origin.includes(q) || c.username.includes(q));
  return (
    <PageShell>
      <h2 className="row"><KeyRound size={22} />Contraseñas</h2>
      <p className="lead">Cifradas con {status?.backend ?? '…'}. NEXUS ofrece guardarlas cuando inicias sesión y solo las rellena en el mismo origen exacto en que se guardaron.</p>
      {status?.weak && <div className="card" style={{ borderColor: 'var(--warning)', marginBottom: 14 }}>Este sistema no tiene un llavero activo: las contraseñas se cifran con una clave local fija y no están protegidas frente a alguien con acceso a tus archivos. Activa GNOME Keyring o KWallet.</div>}
      {!status?.available && status && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: 14 }}>El cifrado del sistema no está disponible; no se pueden guardar contraseñas.</div>}
      <div className="card">
        <h3><Plus size={16} />Añadir manualmente</h3>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <input className="input" placeholder="https://sitio.com" value={draft.origin} onChange={(e) => setDraft({ ...draft, origin: e.target.value })} style={{ width: 220 }} />
          <input className="input" placeholder="Usuario" value={draft.username} onChange={(e) => setDraft({ ...draft, username: e.target.value })} style={{ width: 180 }} autoComplete="off" />
          <input className="input grow" placeholder="Contraseña" value={draft.password} onChange={(e) => setDraft({ ...draft, password: e.target.value })} autoComplete="off" />
          <button className="btn" title="Generar contraseña segura" onClick={() => setDraft({ ...draft, password: generatePassword() })}><Wand2 size={14} />Generar</button>
          <button className="btn primary" disabled={!draft.origin || !draft.password} onClick={() => void api.invoke('vault:add', draft.origin, draft.username, draft.password).then(() => { setDraft({ origin: '', username: '', password: '' }); load(); toast('Guardada', 'ok'); }).catch((e) => toast(errMsg(e), 'error'))}>Guardar</button>
        </div>
      </div>
      <div className="card">
        <div className="omnibox" style={{ borderRadius: 10, marginBottom: 10 }}><Search size={15} className="muted" /><input placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {filtered.length === 0 && <div className="empty">No hay contraseñas guardadas</div>}
        {filtered.map((c) => (
          <div key={c.id} className="list-row">
            <div className="grow"><div>{c.origin}</div><div className="muted small">{c.username || '(sin usuario)'}</div></div>
            <span className="mono" style={{ minWidth: 140 }}>{shown[c.id] ?? '••••••••••'}</span>
            <button className="icon-btn" aria-label="Mostrar" onClick={() => {
              if (shown[c.id]) { const n = { ...shown }; delete n[c.id]; setShown(n); return; }
              void api.invoke<string | null>('vault:reveal', c.id).then((p) => p && setShown({ ...shown, [c.id]: p }));
            }}>{shown[c.id] ? <EyeOff size={14} /> : <Eye size={14} />}</button>
            <button className="icon-btn" aria-label="Copiar" onClick={() => void api.invoke<string | null>('vault:reveal', c.id)
              .then(async (p) => { if (p) await navigator.clipboard.writeText(p); }).then(() => toast('Copiada (se recomienda limpiar el portapapeles después)', 'ok'))}><Copy size={14} /></button>
            <button className="icon-btn" aria-label="Eliminar" onClick={() => void api.invoke('vault:delete', c.id).then(load)}><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
    </PageShell>
  );
}
