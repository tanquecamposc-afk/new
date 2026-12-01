import { ShieldAlert } from 'lucide-react';
import { api } from '../api';

export default function Blocked() {
  const params = new URLSearchParams(location.search);
  const url = params.get('url') ?? '';
  let host = url;
  try {
    host = new URL(url).hostname;
  } catch { /* noop */ }
  return (
    <div className="page-overlay" style={{ position: 'fixed' }}>
      <div className="card glass" style={{ padding: 28 }}>
        <div className="big-icon bad"><ShieldAlert size={28} /></div>
        <h1>Sitio peligroso bloqueado</h1>
        <p><strong>{host}</strong> figura en una lista de sitios que distribuyen malware o realizan phishing. Podría intentar robar tus contraseñas, datos bancarios o instalar software dañino.</p>
        <div className="row" style={{ marginTop: 18 }}>
          <button className="btn primary" onClick={() => void api.invoke('tab:navigate', null, 'nexus://newtab/')}>Volver a un lugar seguro</button>
        </div>
        <details className="adv">
          <summary>Detalles</summary>
          <p className="small mono" style={{ wordBreak: 'break-all' }}>{url}</p>
          <p className="small">Si crees que es un error, puedes continuar bajo tu responsabilidad.</p>
          <button className="btn danger" onClick={() => void api.invoke('tab:maliciousProceed', url)}>Continuar al sitio (no seguro)</button>
        </details>
      </div>
    </div>
  );
}
