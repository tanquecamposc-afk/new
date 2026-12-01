import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Bookmark, Clock, Globe, Layers, Lock, LockOpen, Search, ShieldAlert, Sparkles } from 'lucide-react';
import { api } from '../api';
import { useOverlay } from './layout';
import type { Suggestion, TabInfo } from '../../shared/types';
import { displayUrl } from '../../shared/url';
import { toast, errMsg } from '../components/common';

interface Props {
  tab: TabInfo | null;
  focusSignal: number;
  onSiteInfo: () => void;
}

const ICONS = { history: Clock, bookmark: Bookmark, search: Search, url: Globe, tab: Layers, command: Sparkles } as const;

export function Omnibox({ tab, focusSignal, onSiteInfo }: Props) {
  const [focused, setFocused] = useState(false);
  const [value, setValue] = useState('');
  const [items, setItems] = useState<Suggestion[]>([]);
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const reqId = useRef(0);
  const userTyped = useRef(false);

  const url = tab?.url ?? '';
  const shown = useMemo(() => displayUrl(url), [url]);

  useEffect(() => {
    if (!focused) setValue(shown);
  }, [shown, focused]);

  useEffect(() => {
    if (focusSignal > 0) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [focusSignal]);

  const open = focused && items.length > 0;
  useOverlay(open);

  const query = async (v: string) => {
    const id = ++reqId.current;
    if (!v.trim()) {
      setItems([]);
      return;
    }
    const res = await api.invoke<Suggestion[]>('suggest', v).catch(() => []);
    if (id === reqId.current) {
      setItems(res);
      setSel(0);
    }
  };

  const go = async (s?: Suggestion) => {
    const target = s ?? items[sel];
    setItems([]);
    inputRef.current?.blur();
    if (target?.type === 'tab' && target.tabId !== undefined && target.tabId !== tab?.id) {
      await api.invoke('tab:activate', target.tabId);
      return;
    }
    const input = target && userTyped.current && items.length ? target.url : value;
    try {
      const r = await api.invoke<{ ok: boolean; error?: string }>('tab:navigate', tab?.id ?? null, input);
      if (!r.ok && r.error) toast(r.error, 'error');
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const SecIcon = !tab ? Globe : tab.security === 'secure' ? Lock : tab.security === 'insecure' || tab.security === 'cert-error' ? LockOpen : tab.security === 'blocked' ? ShieldAlert : Globe;
  const secLabel = !tab ? '' : { secure: 'Conexión segura (HTTPS)', insecure: 'Conexión no segura (HTTP)', 'cert-error': 'Certificado no válido', internal: 'Página interna de NEXUS', blocked: 'Sitio bloqueado', unknown: '' }[tab.security];

  return (
    <div className="omnibox-wrap nodrag">
      <div className={`omnibox${focused ? ' focused' : ''}`}>
        <button className={`sec ${tab?.security ?? ''}`} title={secLabel} aria-label={`Información del sitio: ${secLabel}`} onClick={onSiteInfo}>
          <SecIcon size={15} />
        </button>
        <input
          ref={inputRef}
          value={value}
          spellCheck={false}
          placeholder="Busca o escribe una dirección"
          aria-label="Barra de direcciones y búsqueda"
          aria-autocomplete="list"
          aria-expanded={open}
          onFocus={(e) => {
            setFocused(true);
            setItems([]);
            reqId.current++;
            userTyped.current = false;
            setValue(url.startsWith('nexus://newtab') ? '' : url);
            requestAnimationFrame(() => e.target.select());
          }}
          onBlur={() => {
            setTimeout(() => {
              setFocused(false);
              setItems([]);
            }, 120);
          }}
          onChange={(e) => {
            userTyped.current = true;
            setValue(e.target.value);
            void query(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setSel((s) => Math.min(items.length - 1, s + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setSel((s) => Math.max(0, s - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (e.altKey && value.trim()) {
                void api.invoke('tab:new', value);
                inputRef.current?.blur();
              } else void go(userTyped.current && items.length ? items[sel] : undefined);
            } else if (e.key === 'Escape') {
              setItems([]);
              setValue(shown);
              inputRef.current?.blur();
            }
          }}
        />
        {focused && value && (
          <button className="icon-btn" style={{ width: 26, height: 26 }} onMouseDown={(e) => { e.preventDefault(); void go(); }} aria-label="Ir">
            <ArrowRight size={15} />
          </button>
        )}
      </div>
      {open && (
        <div className="popover glass suggestions" role="listbox">
          {items.map((s, i) => {
            const Icon = ICONS[s.type];
            return (
              <div
                key={`${s.type}-${s.url}-${i}`}
                role="option"
                aria-selected={i === sel}
                className={`suggestion${i === sel ? ' sel' : ''}`}
                onMouseEnter={() => setSel(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  void go(s);
                }}
              >
                <Icon size={15} />
                <span className="s-title">{s.title}</span>
                <span className="s-url">{s.type === 'search' ? s.detail : s.type === 'tab' ? `${s.detail} · ${displayUrl(s.url)}` : displayUrl(s.url)}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
