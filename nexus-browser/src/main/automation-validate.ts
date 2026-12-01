// Validación pura de los pasos de automatización (testeable sin Electron).

export type Step =
  | { type: 'navigate'; url: string }
  | { type: 'wait'; ms: number }
  | { type: 'waitFor'; selector: string; timeoutMs?: number }
  | { type: 'click'; selector: string }
  | { type: 'fill'; selector: string; value: string }
  | { type: 'extract'; selector: string; label?: string }
  | { type: 'scroll'; to: 'top' | 'bottom' };

export function validateSteps(steps: unknown): Step[] {
  if (!Array.isArray(steps) || steps.length === 0 || steps.length > 100) throw new Error('La automatización debe tener entre 1 y 100 pasos');
  return steps.map((s, i) => {
    const st = s as Record<string, unknown>;
    const fail = (m: string) => new Error(`Paso ${i + 1}: ${m}`);
    switch (st.type) {
      case 'navigate':
        if (typeof st.url !== 'string' || !/^https?:\/\//.test(st.url)) throw fail('URL http(s) obligatoria');
        return { type: 'navigate', url: st.url };
      case 'wait':
        return { type: 'wait', ms: Math.min(60000, Math.max(0, Number(st.ms) || 0)) };
      case 'waitFor':
      case 'click':
      case 'extract':
        if (typeof st.selector !== 'string' || !st.selector.trim()) throw fail('selector CSS obligatorio');
        return st.type === 'waitFor'
          ? { type: 'waitFor', selector: st.selector, timeoutMs: Math.min(60000, Number(st.timeoutMs) || 10000) }
          : st.type === 'click'
            ? { type: 'click', selector: st.selector }
            : { type: 'extract', selector: st.selector, label: typeof st.label === 'string' ? st.label : undefined };
      case 'fill':
        if (typeof st.selector !== 'string' || typeof st.value !== 'string') throw fail('selector y valor obligatorios');
        return { type: 'fill', selector: st.selector, value: st.value };
      case 'scroll':
        return { type: 'scroll', to: st.to === 'top' ? 'top' : 'bottom' };
      default:
        throw fail(`tipo desconocido "${String(st.type)}"`);
    }
  });
}

