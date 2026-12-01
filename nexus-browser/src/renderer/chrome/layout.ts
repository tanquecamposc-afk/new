// Coordina la geometría del área web y el modo superposición (menús por encima de las páginas).
import { useEffect } from 'react';
import { api } from '../api';

export const layoutRefs: { content: HTMLElement | null; devtools: HTMLElement | null; devtoolsTabId: number | null } = {
  content: null,
  devtools: null,
  devtoolsTabId: null,
};

let raf = 0;
let last = '';
export function scheduleLayout() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    const c = layoutRefs.content?.getBoundingClientRect();
    if (!c) return;
    const d = layoutRefs.devtools?.getBoundingClientRect();
    const rect = (r: DOMRect) => ({ x: r.left, y: r.top, width: r.width, height: r.height });
    const payload = [rect(c), d && d.width > 0 && d.height > 0 ? rect(d) : null, layoutRefs.devtoolsTabId] as const;
    const key = JSON.stringify(payload);
    if (key === last) return;
    last = key;
    void api.invoke('layout:set', ...payload);
  });
}

export function forceLayout() {
  last = '';
  scheduleLayout();
}

// ---------- Superposición ----------
// Las WebContentsView se dibujan por encima de la interfaz: mientras un menú solapa el área web,
// se oculta la vista y se muestra una captura estática para que la transición sea imperceptible.
let openCount = 0;
let snapshotListener: ((img: string | null) => void) | null = null;
let pending: Promise<unknown> = Promise.resolve();

export function onSnapshot(cb: (img: string | null) => void) {
  snapshotListener = cb;
}

function update(delta: number) {
  const before = openCount;
  openCount = Math.max(0, openCount + delta);
  if (before === 0 && openCount > 0) {
    pending = pending.then(async () => {
      const img = await api.invoke<string | null>('ui:overlay', true).catch(() => null);
      snapshotListener?.(img);
    });
  } else if (before > 0 && openCount === 0) {
    pending = pending.then(async () => {
      await api.invoke('ui:overlay', false).catch(() => undefined);
      snapshotListener?.(null);
    });
  }
}

export function useOverlay(open: boolean) {
  useEffect(() => {
    if (!open) return;
    update(1);
    return () => update(-1);
  }, [open]);
}
