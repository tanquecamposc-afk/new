import { useEffect, useState } from 'react';
import { Play, Plus, Trash2, Workflow } from 'lucide-react';
import { api } from '../api';
import { PageShell } from '../components/PageShell';
import { errMsg, toast } from '../components/common';

interface Automation { id: number; name: string; domains: string[]; steps: unknown[] }

const EXAMPLE = JSON.stringify([
  { type: 'navigate', url: 'https://news.ycombinator.com/' },
  { type: 'waitFor', selector: '.titleline' },
  { type: 'extract', selector: '.titleline > a', label: 'Titulares' },
], null, 2);

export default function Automations() {
  const [list, setList] = useState<Automation[]>([]);
  const [draft, setDraft] = useState({ name: 'Titulares de HN', domains: 'news.ycombinator.com', steps: EXAMPLE });
  const [result, setResult] = useState<{ log: string[]; extracted: { label: string; values: string[] }[] } | null>(null);
  const [running, setRunning] = useState<number | null>(null);
  const load = () => void api.invoke<Automation[]>('automations:list').then(setList);
  useEffect(load, []);
  const save = () => {
    let steps: unknown;
    try {
      steps = JSON.parse(draft.steps);
    } catch (e) {
      return toast(`JSON no válido: ${(e as Error).message}`, 'error');
    }
    void api.invoke('automations:save', { name: draft.name, domains: draft.domains.split(',').map((d) => d.trim()), steps })
      .then(() => { toast('Automatización guardada', 'ok'); load(); })
      .catch((e) => toast(errMsg(e), 'error'));
  };
  return (
    <PageShell>
      <h2 className="row"><Workflow size={22} />Automatizaciones</h2>
      <p className="lead">Secuencias repetibles (navegar, esperar, hacer clic, rellenar, extraer) que solo actúan en los dominios que autorizas y piden confirmación antes de ejecutarse. Si las lanzas desde esta página, se ejecutan en una pestaña nueva en segundo plano.</p>
      <div className="card">
        <h3><Plus size={16} />Nueva automatización</h3>
        <div className="row" style={{ marginBottom: 8 }}>
          <input className="input" style={{ width: 240 }} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Nombre" />
          <input className="input grow" value={draft.domains} onChange={(e) => setDraft({ ...draft, domains: e.target.value })} placeholder="Dominios autorizados (separados por comas)" />
        </div>
        <textarea className="input" style={{ width: '100%' }} rows={10} value={draft.steps} onChange={(e) => setDraft({ ...draft, steps: e.target.value })} spellCheck={false} aria-label="Pasos (JSON)" />
        <div className="muted small" style={{ margin: '6px 0 10px' }}>Tipos de paso: navigate(url) · wait(ms) · waitFor(selector) · click(selector) · fill(selector, value) · extract(selector, label) · scroll(to: top|bottom)</div>
        <button className="btn primary" onClick={save}>Guardar</button>
      </div>
      <div className="card">
        <h3>Guardadas</h3>
        {list.length === 0 && <div className="empty">Aún no hay automatizaciones</div>}
        {list.map((a) => (
          <div key={a.id} className="list-row">
            <div className="grow"><div>{a.name}</div><div className="muted small">{a.steps.length} pasos · {a.domains.join(', ')}</div></div>
            <button className="btn sm primary" disabled={running !== null} onClick={() => {
              setRunning(a.id);
              setResult(null);
              void api.invoke<typeof result>('automations:run', a.id).then(setResult).catch((e) => toast(errMsg(e), 'error')).finally(() => setRunning(null));
            }}><Play size={13} />{running === a.id ? 'Ejecutando…' : 'Ejecutar'}</button>
            <button className="icon-btn" aria-label="Eliminar" onClick={() => void api.invoke('automations:delete', a.id).then(load)}><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
      {result && (
        <div className="card">
          <h3>Resultado</h3>
          <pre className="mono small" style={{ whiteSpace: 'pre-wrap' }}>{result.log.join('\n')}</pre>
          {result.extracted.map((x) => (
            <div key={x.label}>
              <div className="menu-label">{x.label} ({x.values.length})</div>
              <ol className="small" style={{ userSelect: 'text' }}>{x.values.slice(0, 100).map((v, i) => <li key={i}>{v}</li>)}</ol>
              <button className="btn sm" onClick={() => void navigator.clipboard.writeText(x.values.join('\n')).then(() => toast('Copiado', 'ok'))}>Copiar</button>
            </div>
          ))}
        </div>
      )}
    </PageShell>
  );
}
