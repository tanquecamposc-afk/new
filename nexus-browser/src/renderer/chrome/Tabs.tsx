import { useState, type CSSProperties } from 'react';
import { ChevronDown, ChevronRight, Columns2, Copy, ExternalLink, FolderPlus, Moon, Pin, PinOff, Plus, Volume2, VolumeX, X, XSquare } from 'lucide-react';
import { api } from '../api';
import type { TabGroup, TabInfo, WindowState } from '../../shared/types';
import { Favicon } from '../components/common';
import { useOverlay } from './layout';

export const GROUP_COLORS = ['#6c8cff', '#2fd4c4', '#ff7a45', '#a78bfa', '#3ddc97', '#ff5d6c', '#ffc857', '#94a3b8'];

interface MenuState {
  tab: TabInfo;
  x: number;
  y: number;
}

function TabItem({ tab, active, onMenu, drag }: { tab: TabInfo; active: boolean; onMenu: (m: MenuState) => void; drag: DragApi }) {
  const cls = ['tab', active && 'active', tab.suspended && 'suspended', drag.dragging === tab.id && 'dragging', drag.over?.id === tab.id && `drop-${drag.over.pos}`].filter(Boolean).join(' ');
  return (
    <div
      className={cls}
      role="tab"
      aria-selected={active}
      title={`${tab.title}\n${tab.url}${tab.suspended ? '\n(suspendida para ahorrar memoria)' : ''}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/nexus-tab', String(tab.id));
        e.dataTransfer.effectAllowed = 'move';
        drag.setDragging(tab.id);
      }}
      onDragEnd={() => drag.reset()}
      onDragOver={(e) => {
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        const vertical = r.height < r.width;
        const pos = vertical ? (e.clientY < r.top + r.height / 2 ? 'before' : 'after') : e.clientX < r.left + r.width / 2 ? 'before' : 'after';
        drag.setOver({ id: tab.id, pos });
      }}
      onDrop={(e) => {
        e.preventDefault();
        drag.drop(tab);
      }}
      onMouseDown={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          void api.invoke('tab:close', tab.id);
        }
      }}
      onClick={() => void api.invoke('tab:activate', tab.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu({ tab, x: e.clientX, y: e.clientY });
      }}
    >
      {tab.loading ? <span className="spinner" /> : <Favicon url={tab.url} src={tab.favicon} />}
      <span className="tab-title">{tab.title || tab.url || 'Nueva pestaña'}</span>
      {(tab.audible || tab.muted) && (
        <button className="icon-btn" style={{ width: 22, height: 22 }} aria-label={tab.muted ? 'Activar sonido' : 'Silenciar'} onClick={(e) => { e.stopPropagation(); void api.invoke('tab:mute', tab.id, !tab.muted); }}>
          {tab.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
        </button>
      )}
      {tab.suspended && <Moon size={12} className="muted" aria-label="Suspendida" />}
      <button className="icon-btn close" aria-label="Cerrar pestaña" onClick={(e) => { e.stopPropagation(); void api.invoke('tab:close', tab.id); }}>
        <X size={13} />
      </button>
    </div>
  );
}

interface DragApi {
  dragging: number | null;
  over: { id: number; pos: 'before' | 'after' } | null;
  setDragging: (id: number | null) => void;
  setOver: (o: { id: number; pos: 'before' | 'after' } | null) => void;
  drop: (target: TabInfo) => void;
  reset: () => void;
}

function useDrag(state: WindowState): DragApi {
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<{ id: number; pos: 'before' | 'after' } | null>(null);
  const reset = () => {
    setDragging(null);
    setOver(null);
  };
  return {
    dragging, over, setDragging, setOver, reset,
    drop: (target) => {
      if (dragging === null || dragging === target.id) return reset();
      const from = state.tabs.findIndex((t) => t.id === dragging);
      let to = state.tabs.findIndex((t) => t.id === target.id);
      if (over?.pos === 'after') to += 1;
      if (from < to) to -= 1;
      void api.invoke('tab:move', dragging, to);
      if (target.groupId !== state.tabs[from]?.groupId) void api.invoke('group:setTab', dragging, target.groupId);
      reset();
    },
  };
}

export function TabContextMenu({ menu, state, onClose }: { menu: MenuState; state: WindowState; onClose: () => void }) {
  useOverlay(true);
  const t = menu.tab;
  const act = (fn: () => unknown) => () => {
    void fn();
    onClose();
  };
  const left = Math.min(menu.x, window.innerWidth - 270);
  const top = Math.min(menu.y, window.innerHeight - 420);
  return (
    <>
      <div style={{ position: 'fixed', inset: 0, zIndex: 49 }} onMouseDown={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }} />
      <div className="popover glass" style={{ left, top, width: 260, position: 'fixed' }} role="menu">
        <button className="menu-item" onClick={act(() => api.invoke('tab:new', undefined, { groupId: t.groupId ?? undefined }))}><Plus size={15} />Nueva pestaña debajo</button>
        <button className="menu-item" onClick={act(() => api.invoke('tab:duplicate', t.id))}><Copy size={15} />Duplicar</button>
        <button className="menu-item" onClick={act(() => api.invoke('tab:pin', t.id, !t.pinned))}>{t.pinned ? <PinOff size={15} /> : <Pin size={15} />}{t.pinned ? 'Desfijar' : 'Fijar'}</button>
        <button className="menu-item" onClick={act(() => api.invoke('tab:mute', t.id, !t.muted))}>{t.muted ? <Volume2 size={15} /> : <VolumeX size={15} />}{t.muted ? 'Activar sonido' : 'Silenciar sitio'}</button>
        <button className="menu-item" onClick={act(() => api.invoke('split:set', true, t.id))} disabled={t.id === state.activeTabId}><Columns2 size={15} />Abrir en pantalla dividida</button>
        <div className="sep" />
        <div className="menu-label">Grupo</div>
        <button className="menu-item" onClick={act(() => api.invoke('group:create', [t.id], 'Nuevo grupo', GROUP_COLORS[state.groups.length % GROUP_COLORS.length]))}><FolderPlus size={15} />Añadir a un grupo nuevo</button>
        {state.groups.filter((g) => g.id !== t.groupId).map((g) => (
          <button key={g.id} className="menu-item" onClick={act(() => api.invoke('group:setTab', t.id, g.id))}><span className="group-dot" style={{ background: g.color }} />Mover a «{g.name}»</button>
        ))}
        {t.groupId && <button className="menu-item" onClick={act(() => api.invoke('group:setTab', t.id, null))}><X size={15} />Quitar del grupo</button>}
        <div className="sep" />
        <button className="menu-item" onClick={act(() => api.invoke('tab:suspend', t.id))} disabled={t.suspended || t.id === state.activeTabId}><Moon size={15} />Suspender (liberar memoria)</button>
        <button className="menu-item" onClick={act(() => api.invoke('tab:toNewWindow', t.id))}><ExternalLink size={15} />Mover a una ventana nueva</button>
        <button className="menu-item" onClick={act(() => api.invoke('tab:closeOthers', t.id))}><XSquare size={15} />Cerrar las demás</button>
        <button className="menu-item" onClick={act(() => api.invoke('tab:close', t.id))}><X size={15} />Cerrar<span className="hint">Ctrl+W</span></button>
      </div>
    </>
  );
}

export function GroupEditor({ group, x, y, onClose }: { group: TabGroup; x: number; y: number; onClose: () => void }) {
  useOverlay(true);
  const [name, setName] = useState(group.name);
  const save = (patch: Partial<TabGroup>) => void api.invoke('group:update', group.id, patch);
  return (
    <>
      <div style={{ position: 'fixed', inset: 0, zIndex: 49 }} onMouseDown={() => { save({ name: name.trim() || group.name }); onClose(); }} />
      <div className="popover glass" style={{ position: 'fixed', left: Math.min(x, window.innerWidth - 270), top: y, width: 260, padding: 10 }}>
        <input className="input" style={{ width: '100%' }} value={name} autoFocus aria-label="Nombre del grupo"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { save({ name: name.trim() || group.name }); onClose(); } }} />
        <div className="row" style={{ margin: '10px 0', flexWrap: 'wrap' }}>
          {GROUP_COLORS.map((c) => (
            <button key={c} aria-label={`Color ${c}`} onClick={() => save({ color: c })} style={{ width: 22, height: 22, borderRadius: 7, background: c, border: c === group.color ? '2px solid var(--text)' : '2px solid transparent', cursor: 'pointer' }} />
          ))}
        </div>
        <button className="menu-item" onClick={() => { void api.invoke('group:ungroup', group.id); onClose(); }}>Desagrupar</button>
        <button className="menu-item" onClick={() => { void api.invoke('group:close', group.id); onClose(); }} style={{ color: 'var(--danger)' }}>Cerrar grupo</button>
      </div>
    </>
  );
}

export function VerticalTabs({ state }: { state: WindowState }) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [editGroup, setEditGroup] = useState<{ g: TabGroup; x: number; y: number } | null>(null);
  const drag = useDrag(state);
  const pinned = state.tabs.filter((t) => t.pinned);
  const rest = state.tabs.filter((t) => !t.pinned);

  // Agrupa respetando el orden.
  const blocks: ({ kind: 'tab'; tab: TabInfo } | { kind: 'group'; group: TabGroup; tabs: TabInfo[] })[] = [];
  for (const t of rest) {
    const g = t.groupId ? state.groups.find((x) => x.id === t.groupId) : null;
    if (g) {
      const lastBlock = blocks[blocks.length - 1];
      if (lastBlock?.kind === 'group' && lastBlock.group.id === g.id) lastBlock.tabs.push(t);
      else blocks.push({ kind: 'group', group: g, tabs: [t] });
    } else blocks.push({ kind: 'tab', tab: t });
  }

  return (
    <>
      {pinned.length > 0 && (
        <div className="pinned-grid">
          {pinned.map((t) => (
            <div key={t.id} className={`pinned-tab${t.id === state.activeTabId ? ' active' : ''}`} title={t.title} onClick={() => void api.invoke('tab:activate', t.id)}
              onContextMenu={(e) => { e.preventDefault(); setMenu({ tab: t, x: e.clientX, y: e.clientY }); }}>
              {t.loading ? <span className="spinner" /> : <Favicon url={t.url} src={t.favicon} size={18} />}
              {t.audible && <Volume2 size={10} className="audio" />}
            </div>
          ))}
        </div>
      )}
      <div className="tab-list" role="tablist" aria-orientation="vertical" onDragOver={(e) => e.preventDefault()}>
        {blocks.map((b) =>
          b.kind === 'tab' ? (
            <TabItem key={b.tab.id} tab={b.tab} active={b.tab.id === state.activeTabId} onMenu={setMenu} drag={drag} />
          ) : (
            <div key={b.group.id} className="group" style={{ '--gc': b.group.color } as CSSProperties}>
              <div className="group-head" onClick={() => void api.invoke('group:update', b.group.id, { collapsed: !b.group.collapsed })}
                onContextMenu={(e) => { e.preventDefault(); setEditGroup({ g: b.group, x: e.clientX, y: e.clientY }); }}
                onDoubleClick={(e) => setEditGroup({ g: b.group, x: e.clientX, y: e.clientY })}>
                {b.group.collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                <span className="group-dot" style={{ background: b.group.color }} />
                <span className="grow ellipsis">{b.group.name}</span>
                <span className="muted small">{b.tabs.length}</span>
              </div>
              {!b.group.collapsed && (
                <div className="group-body">
                  {b.tabs.map((t) => <TabItem key={t.id} tab={t} active={t.id === state.activeTabId} onMenu={setMenu} drag={drag} />)}
                </div>
              )}
            </div>
          ),
        )}
        <button className="new-tab-btn" onClick={() => void api.invoke('tab:action', 'newTab')}><Plus size={15} />Nueva pestaña</button>
      </div>
      {menu && <TabContextMenu menu={menu} state={state} onClose={() => setMenu(null)} />}
      {editGroup && <GroupEditor group={editGroup.g} x={editGroup.x} y={editGroup.y} onClose={() => setEditGroup(null)} />}
    </>
  );
}

export function HorizontalTabs({ state, children }: { state: WindowState; children?: React.ReactNode }) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [editGroup, setEditGroup] = useState<{ g: TabGroup; x: number; y: number } | null>(null);
  const drag = useDrag(state);
  let lastGroup: string | null = null;
  return (
    <div className="htabs drag" role="tablist" onDoubleClick={(e) => e.target === e.currentTarget && void api.invoke('window:maximize')}>
      {state.tabs.map((t) => {
        const g = t.groupId ? state.groups.find((x) => x.id === t.groupId) : null;
        const chip = g && g.id !== lastGroup ? (
          <span key={`g-${g.id}`} className="group-chip" style={{ background: g.color }} onClick={() => void api.invoke('group:update', g.id, { collapsed: !g.collapsed })}
            onContextMenu={(e) => { e.preventDefault(); setEditGroup({ g, x: e.clientX, y: e.clientY }); }}>{g.name}</span>
        ) : null;
        lastGroup = g?.id ?? null;
        if (g?.collapsed) return chip;
        return (
          <span key={t.id} style={{ display: 'contents' }}>
            {chip}
            <div style={{ flex: t.pinned ? '0 0 46px' : '0 1 210px', minWidth: t.pinned ? 46 : 52, display: 'flex', borderBottom: g ? `2px solid ${g.color}` : undefined }}>
              <TabItem tab={t.pinned ? { ...t, title: '' } : t} active={t.id === state.activeTabId} onMenu={setMenu} drag={drag} />
            </div>
          </span>
        );
      })}
      <button className="icon-btn nodrag" aria-label="Nueva pestaña" onClick={() => void api.invoke('tab:action', 'newTab')} style={{ alignSelf: 'center' }}><Plus size={16} /></button>
      <div className="grow" />
      {children}
      {menu && <TabContextMenu menu={menu} state={state} onClose={() => setMenu(null)} />}
      {editGroup && <GroupEditor group={editGroup.g} x={editGroup.x} y={editGroup.y} onClose={() => setEditGroup(null)} />}
    </div>
  );
}
