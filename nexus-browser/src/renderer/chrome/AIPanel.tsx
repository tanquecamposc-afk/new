import { useEffect, useRef, useState } from 'react';
import { Bot, BookOpen, Code2, FileText, GitCompare, Languages, ListTree, NotebookPen, Search, Send, ShieldAlert, Square, Trash2, X } from 'lucide-react';
import { api, useEvent } from '../api';
import type { WindowState } from '../../shared/types';
import { Markdown, Modal, errMsg, openUrl, toast } from '../components/common';
import { useOverlay } from './layout';

type Task = 'chat' | 'summarize' | 'explain' | 'translate' | 'compare' | 'qa' | 'code' | 'notes' | 'keyinfo' | 'organize';

interface Msg {
  role: 'user' | 'assistant';
  content: string;
  error?: boolean;
  sources?: { title: string; url: string }[];
  task?: Task;
}

interface AIStatus {
  enabled: boolean;
  provider: string;
  model: string;
  label: string;
  external: boolean;
  hasKey: boolean;
  consent: 'ask' | 'session' | 'always';
  sessionConsent: boolean;
}

const TASKS: { id: Task; label: string; icon: React.ComponentType<{ size?: number }>; needsPage: boolean; multi?: boolean }[] = [
  { id: 'summarize', label: 'Resumir', icon: FileText, needsPage: true },
  { id: 'explain', label: 'Explicar / PDF', icon: BookOpen, needsPage: true },
  { id: 'keyinfo', label: 'Info clave', icon: Search, needsPage: true },
  { id: 'translate', label: 'Traducir', icon: Languages, needsPage: true },
  { id: 'compare', label: 'Comparar pestañas', icon: GitCompare, needsPage: true, multi: true },
  { id: 'code', label: 'Analizar código', icon: Code2, needsPage: true },
  { id: 'notes', label: 'Generar notas', icon: NotebookPen, needsPage: true },
  { id: 'organize', label: 'Organizar', icon: ListTree, needsPage: true, multi: true },
];

const TASK_LABEL: Record<Task, string> = {
  chat: 'Pregunta', summarize: 'Resumir la página', explain: 'Explicar el documento', translate: 'Traducir la página', compare: 'Comparar pestañas',
  qa: 'Pregunta sobre pestañas', code: 'Analizar código', notes: 'Generar notas', keyinfo: 'Información relevante', organize: 'Organizar información',
};

export function AIPanel({ state, onClose, pending, clearPending }: { state: WindowState; onClose: () => void; pending: { prompt?: string; task?: Task; autoSend?: boolean } | null; clearPending: () => void }) {
  const [status, setStatus] = useState<AIStatus | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [useTabs, setUseTabs] = useState<number[]>([]);
  const [consent, setConsent] = useState<null | { pages: { title: string; url: string; chars: number; kind: string; description?: string }[]; resolve: (ok: boolean, always?: boolean) => void }>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const activeReq = useRef<string | null>(null);
  useOverlay(Boolean(consent));

  useEffect(() => void api.invoke<AIStatus>('ai:status').then(setStatus), []);
  useEvent('settings:changed', () => void api.invoke<AIStatus>('ai:status').then(setStatus));
  useEvent<{ requestId: string; text: string }>('ai:delta', ({ requestId, text }) => {
    // Los fragmentos que llegan tras la respuesta final se descartan (la final es la autoritativa).
    if (requestId !== activeReq.current) return;
    setMsgs((m) => {
      const copy = [...m];
      const last = copy[copy.length - 1];
      if (last?.role === 'assistant') copy[copy.length - 1] = { ...last, content: last.content + text };
      return copy;
    });
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [msgs]);

  // Por defecto usa la pestaña activa como contexto.
  useEffect(() => {
    if (state.activeTabId !== null && useTabs.length <= 1) setUseTabs(/^https?:|^file:/.test(state.tabs.find((t) => t.id === state.activeTabId)?.url ?? '') ? [state.activeTabId] : []);
  }, [state.activeTabId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!pending) return;
    if (pending.task) void run(pending.task, pending.prompt ?? '');
    else if (pending.prompt) {
      setInput(pending.prompt);
      if (pending.autoSend) void run('chat', pending.prompt);
    }
    clearPending();
  }, [pending]); // eslint-disable-line react-hooks/exhaustive-deps

  const askConsent = async (tabIds: number[]): Promise<boolean> => {
    if (!status?.external || tabIds.length === 0) return true;
    if (status.consent === 'always' || status.sessionConsent) return true;
    const pages = await api.invoke<{ title: string; url: string; chars: number; kind: string; description?: string }[]>('ai:context', tabIds);
    return new Promise((resolve) => {
      setConsent({
        pages,
        resolve: (ok, always) => {
          setConsent(null);
          if (ok && always) void api.invoke('ai:grantSession').then(() => api.invoke<AIStatus>('ai:status').then(setStatus));
          resolve(ok);
        },
      });
    });
  };

  const run = async (task: Task, question: string) => {
    if (busy) return;
    const def = TASKS.find((t) => t.id === task);
    let tabIds = task === 'chat' ? useTabs : useTabs.length ? useTabs : state.activeTabId !== null ? [state.activeTabId] : [];
    if (def?.multi && tabIds.length < 2) {
      tabIds = state.tabs.filter((t) => /^https?:/.test(t.url) && !t.suspended).map((t) => t.id).slice(0, 6);
      if (tabIds.length < 2) {
        toast('Abre al menos dos páginas para comparar u organizar', 'error');
        return;
      }
    }
    if (task === 'chat' && !question.trim()) return;
    const ok = await askConsent(tabIds);
    if (!ok) return;
    const requestId = crypto.randomUUID();
    const history = msgs.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content }));
    setMsgs((m) => [...m, { role: 'user', content: task === 'chat' ? question : `${TASK_LABEL[task]}${question ? `: ${question}` : ''}`, task }, { role: 'assistant', content: '' }]);
    setInput('');
    activeReq.current = requestId;
    setBusy(requestId);
    try {
      const res = await api.invoke<{ text: string; sources: { title: string; url: string }[] }>('ai:chat', requestId, {
        task: task === 'chat' && tabIds.length ? 'qa' : task, question, tabIds, history, consented: true,
      });
      activeReq.current = null;
      setMsgs((m) => {
        const copy = [...m];
        copy[copy.length - 1] = { role: 'assistant', content: res.text || copy[copy.length - 1].content, sources: res.sources };
        return copy;
      });
    } catch (e) {
      const msg = errMsg(e);
      setMsgs((m) => {
        const copy = [...m];
        const last = copy[copy.length - 1];
        copy[copy.length - 1] = last?.content && /abort/i.test(msg) ? { ...last, content: `${last.content}\n\n_(detenido)_` } : { role: 'assistant', content: msg, error: true };
        return copy;
      });
    } finally {
      activeReq.current = null;
      setBusy(null);
    }
  };

  const saveNote = async (m: Msg) => {
    const active = state.tabs.find((t) => t.id === state.activeTabId);
    const title = `${m.sources?.[0]?.title ?? active?.title ?? 'Nota'} — IA`;
    const sources = m.sources?.length ? `\n\n---\nFuentes:\n${m.sources.map((s, i) => `[${i + 1}] ${s.title} — ${s.url}`).join('\n')}` : '';
    await api.invoke('notes:save', { title, content: m.content + sources, sourceUrl: m.sources?.[0]?.url ?? '' });
    toast('Guardado en Notas', 'ok');
  };

  const webTabs = state.tabs.filter((t) => /^(https?|file):/.test(t.url));

  return (
    <aside className="side-panel" aria-label="Asistente de IA">
      <div className="panel-head">
        <h2><Bot size={16} color="var(--accent)" />Asistente</h2>
        <span className="chip" title={status?.label}>{status?.model ?? '…'}</span>
        <div className="grow" />
        <button className="icon-btn" aria-label="Vaciar conversación" onClick={() => setMsgs([])} disabled={Boolean(busy)}><Trash2 size={15} /></button>
        <button className="icon-btn" aria-label="Cerrar" onClick={onClose}><X size={16} /></button>
      </div>
      {status && !status.enabled && <div className="tech-section"><div className="card">El asistente está desactivado. Actívalo en Configuración → Inteligencia artificial.</div></div>}
      {status?.enabled && !status.hasKey && (status.provider === 'anthropic' || (status.provider === 'openai' && status.external)) && (
        <div className="tech-section">
          <div className="card small">
            <strong>Configura un proveedor</strong>
            <p className="muted">Añade tu clave de API ({status.label}) o usa un modelo local con Ollama. La clave se guarda cifrada con el llavero del sistema.</p>
            <button className="btn sm primary" onClick={() => void api.invoke('internal:open', 'settings', '#ai')}>Abrir configuración de IA</button>
          </div>
        </div>
      )}
      <div className="ai-tasks">
        {TASKS.map((t) => (
          <button key={t.id} className="btn sm" disabled={Boolean(busy)} onClick={() => void run(t.id, input.trim())} title={t.multi ? 'Usa varias pestañas abiertas' : 'Usa la pestaña seleccionada'}>
            <t.icon size={13} />{t.label}
          </button>
        ))}
      </div>
      <div className="panel-body" ref={scroller}>
        {msgs.length === 0 && (
          <div className="empty" style={{ paddingTop: 60 }}>
            <Bot size={30} color="var(--accent)" />
            <div style={{ color: 'var(--text)', fontWeight: 600 }}>Pregunta sobre lo que estás viendo</div>
            <div className="small">Resume, explica PDFs, compara fuentes o genera notas. Nada se envía sin tu autorización.</div>
          </div>
        )}
        <div className="ai-messages">
          {msgs.map((m, i) => (
            <div key={i} className={`ai-msg ${m.role}${m.error ? ' error' : ''}`}>
              {m.role === 'assistant' && !m.error ? <Markdown text={m.content} streaming={Boolean(busy) && i === msgs.length - 1} /> : m.content}
              {m.sources && m.sources.length > 0 && (
                <div className="col" style={{ gap: 4, marginTop: 8 }}>
                  {m.sources.map((s, j) => (
                    <a key={j} href={s.url} className="small ellipsis" onClick={(e) => { e.preventDefault(); openUrl(s.url); }}>[{j + 1}] {s.title}</a>
                  ))}
                </div>
              )}
              {m.role === 'assistant' && !m.error && m.content && !(busy && i === msgs.length - 1) && (
                <div className="row" style={{ marginTop: 6 }}>
                  <button className="btn sm ghost" onClick={() => void navigator.clipboard.writeText(m.content).then(() => toast('Copiado', 'ok'))}>Copiar</button>
                  <button className="btn sm ghost" onClick={() => void saveNote(m)}><NotebookPen size={13} />Guardar en notas</button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="ai-compose">
        <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
          <span className="muted small">Contexto:</span>
          {webTabs.length === 0 && <span className="muted small">ninguna página web abierta</span>}
          {webTabs.slice(0, 8).map((t) => (
            <button key={t.id} className={`chip${useTabs.includes(t.id) ? ' accent' : ''}`} style={{ cursor: 'pointer', maxWidth: 160 }} title={t.url}
              onClick={() => setUseTabs((u) => (u.includes(t.id) ? u.filter((x) => x !== t.id) : [...u, t.id]))}>
              <span className="ellipsis">{t.title || t.url}</span>
            </button>
          ))}
        </div>
        <textarea className="input" placeholder={useTabs.length ? 'Pregunta sobre las pestañas seleccionadas…' : 'Escribe tu pregunta…'} value={input} aria-label="Mensaje para la IA"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void run('chat', input);
            }
          }} />
        <div className="row">
          <span className="muted small grow">{status?.external ? `Se envía a ${status.label}` : 'Modelo local: los datos no salen del equipo'}</span>
          {busy ? (
            <button className="btn sm" onClick={() => void api.invoke('ai:abort', busy)}><Square size={13} />Detener</button>
          ) : (
            <button className="btn sm primary" onClick={() => void run('chat', input)} disabled={!input.trim()}><Send size={13} />Enviar</button>
          )}
        </div>
      </div>
      {consent && (
        <Modal onClose={() => consent.resolve(false)}>
          <h3 className="row"><ShieldAlert size={18} color="var(--warning)" />¿Compartir contenido con {status?.label}?</h3>
          <p className="muted">Para responder, NEXUS enviará el texto de estas páginas al proveedor externo. Puede contener información personal.</p>
          <div className="col" style={{ gap: 6, margin: '12px 0' }}>
            {consent.pages.map((p) => (
              <div key={p.url} className="card" style={{ padding: 10 }}>
                <div className="ellipsis" style={{ fontWeight: 600 }}>{p.title}</div>
                <div className="muted small ellipsis">{p.url}</div>
                <div className="muted small">{p.kind === 'pdf' ? 'PDF · ' : ''}{p.chars.toLocaleString('es')} caracteres{p.description ? ` · ${p.description}` : ''}</div>
              </div>
            ))}
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" onClick={() => consent.resolve(false)}>Cancelar</button>
            <button className="btn" onClick={() => consent.resolve(true, true)}>Permitir durante esta sesión</button>
            <button className="btn primary" onClick={() => consent.resolve(true)} autoFocus>Enviar una vez</button>
          </div>
        </Modal>
      )}
    </aside>
  );
}
