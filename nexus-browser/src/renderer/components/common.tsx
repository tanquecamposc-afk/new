import { useEffect, useState, type ReactNode } from 'react';
import { Globe } from 'lucide-react';
import { api } from '../api';

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label className="switch" aria-label={label}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span />
    </label>
  );
}

const PALETTE = ['#6c8cff', '#2fd4c4', '#ff7a45', '#a78bfa', '#3ddc97', '#ff5d6c', '#ffc857', '#38bdf8'];
export function colorFor(text: string) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function hostLabel(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function Favicon({ url, src, size = 16 }: { url: string; src?: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (src && !failed) {
    return (
      <span className="favicon" style={{ width: size, height: size }}>
        <img src={src} alt="" style={{ width: size, height: size }} onError={() => setFailed(true)} draggable={false} />
      </span>
    );
  }
  if (url.startsWith('nexus://')) {
    return <span className="favicon"><span className="brand-mark" style={{ width: size - 2, height: size - 2, borderRadius: 5 }} /></span>;
  }
  const host = hostLabel(url);
  if (!host || !/^https?:/.test(url)) return <span className="favicon"><Globe size={size - 2} /></span>;
  return (
    <span className="favicon-fallback" style={{ background: colorFor(host), width: size, height: size }}>
      {host[0]?.toUpperCase()}
    </span>
  );
}

export function openUrl(url: string, background = false) {
  if (!/^(https?|nexus):/.test(url)) return;
  void api.invoke('tab:new', url, { active: !background });
}

// ---------------- Markdown seguro (sin innerHTML) ----------------
function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(\[[^\]]+\]\((https?:\/\/[^)\s]+)\))|(https?:\/\/[^\s)<>\]]+)|(\[\d+\])/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${keyBase}-${i++}`;
    if (m[1]) out.push(<code key={k}>{m[1].slice(1, -1)}</code>);
    else if (m[2]) out.push(<strong key={k}>{m[2].slice(2, -2)}</strong>);
    else if (m[3]) out.push(<em key={k}>{m[3].slice(1, -1)}</em>);
    else if (m[4]) {
      const label = /^\[([^\]]+)\]/.exec(m[4])![1];
      const href = m[5];
      out.push(<a key={k} href={href} onClick={(e) => { e.preventDefault(); openUrl(href); }}>{label}</a>);
    } else if (m[6]) {
      const href = m[6];
      out.push(<a key={k} href={href} onClick={(e) => { e.preventDefault(); openUrl(href); }}>{href}</a>);
    } else if (m[7]) out.push(<sup key={k} className="chip accent" style={{ height: 16, padding: '0 5px', fontSize: 10 }}>{m[7].slice(1, -1)}</sup>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text, streaming }: { text: string; streaming?: boolean }) {
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      blocks.push(<pre key={key++}><code>{buf.join('\n')}</code></pre>);
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      const Tag = (`h${Math.min(3, h[1].length)}`) as 'h1' | 'h2' | 'h3';
      blocks.push(<Tag key={key++}>{inline(h[2], `h${key}`)}</Tag>);
      i++;
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const row = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = row(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(row(lines[i++]));
      blocks.push(
        <table key={key++}>
          <thead><tr>{head.map((c, j) => <th key={j}>{inline(c, `th${key}${j}`)}</th>)}</tr></thead>
          <tbody>{rows.map((r, ri) => <tr key={ri}>{r.map((c, j) => <td key={j}>{inline(c, `td${key}${ri}${j}`)}</td>)}</tr>)}</tbody>
        </table>,
      );
      continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]/.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, ''));
      const List = ordered ? 'ol' : 'ul';
      blocks.push(<List key={key++}>{items.map((it, j) => <li key={j}>{inline(it, `li${key}${j}`)}</li>)}</List>);
      continue;
    }
    if (/^>\s?/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      blocks.push(<blockquote key={key++}>{inline(buf.join(' '), `bq${key}`)}</blockquote>);
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const buf: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|\s*([-*•]|\d+[.)])\s+|>)/.test(lines[i])) buf.push(lines[i++]);
    blocks.push(<p key={key++}>{inline(buf.join(' '), `p${key}`)}</p>);
  }
  return <div className={`md${streaming ? ' cursor-blink' : ''}`}>{blocks}</div>;
}

// ---------------- Toasts ----------------
type ToastMsg = { id: number; text: string; kind: 'info' | 'error' | 'ok' };
let pushToast: ((t: Omit<ToastMsg, 'id'>) => void) | null = null;
export function toast(text: string, kind: ToastMsg['kind'] = 'info') {
  pushToast?.({ text, kind });
}
export function Toasts() {
  const [items, setItems] = useState<ToastMsg[]>([]);
  useEffect(() => {
    let n = 0;
    pushToast = (t) => {
      const id = ++n;
      setItems((x) => [...x, { ...t, id }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), t.kind === 'error' ? 7000 : 3500);
    };
    return () => {
      pushToast = null;
    };
  }, []);
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="toast glass" style={{ borderColor: t.kind === 'error' ? 'var(--danger)' : t.kind === 'ok' ? 'var(--success)' : undefined }}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function errMsg(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

export function Modal({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal glass" role="dialog" aria-modal="true">{children}</div>
    </div>
  );
}
