// Automatizaciones autorizadas: secuencias de pasos que el usuario define y aprueba antes de ejecutar.
import { dialog } from 'electron';
import type { Tab } from './window';

import { validateSteps } from './automation-validate';

export { validateSteps };

function hostAllowed(url: string, domains: string[]): boolean {
  try {
    const h = new URL(url).hostname;
    return domains.some((d) => h === d || h.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

async function waitLoad(tab: Tab) {
  const wc = tab.wc!;
  if (!wc.isLoading()) return;
  await new Promise<void>((resolve) => {
    const t = setTimeout(resolve, 30000);
    wc.once('did-stop-loading', () => {
      clearTimeout(t);
      resolve();
    });
  });
}

export async function runAutomation(tab: Tab, a: { name: string; domains: string[]; steps: unknown[] }) {
  const steps = validateSteps(a.steps);
  const r = await dialog.showMessageBox(tab.owner.win, {
    type: 'question',
    buttons: ['Ejecutar', 'Cancelar'],
    defaultId: 0,
    cancelId: 1,
    message: `¿Ejecutar la automatización «${a.name}»?`,
    detail: `Dominios autorizados: ${a.domains.join(', ')}\nPasos: ${steps.length}\n\nLa automatización solo actuará en esos dominios y se detendrá si la página sale de ellos.`,
  });
  if (r.response !== 0) throw new Error('Ejecución cancelada');
  const log: string[] = [];
  const extracted: { label: string; values: string[] }[] = [];
  for (const [i, step] of steps.entries()) {
    const wc = tab.wc;
    if (!wc) throw new Error('La pestaña se cerró');
    if (step.type === 'navigate') {
      if (!hostAllowed(step.url, a.domains)) throw new Error(`Paso ${i + 1}: ${step.url} no está en los dominios autorizados`);
      tab.load(step.url);
      await new Promise((res) => setTimeout(res, 100));
      await waitLoad(tab);
      log.push(`✓ Navegar a ${step.url}`);
      continue;
    }
    if (!hostAllowed(wc.getURL(), a.domains)) throw new Error(`Paso ${i + 1}: la página actual (${wc.getURL()}) no está autorizada`);
    const sel = 'selector' in step ? JSON.stringify(step.selector) : '""';
    switch (step.type) {
      case 'wait':
        await new Promise((res) => setTimeout(res, step.ms));
        log.push(`✓ Esperar ${step.ms} ms`);
        break;
      case 'waitFor': {
        const ok = await wc.executeJavaScript(`new Promise(r => { const t0 = Date.now(); const f = () => document.querySelector(${sel}) ? r(true) : Date.now() - t0 > ${step.timeoutMs} ? r(false) : setTimeout(f, 100); f(); })`, true);
        if (!ok) throw new Error(`Paso ${i + 1}: no apareció ${step.selector}`);
        log.push(`✓ Elemento ${step.selector} disponible`);
        break;
      }
      case 'click': {
        const ok = await wc.executeJavaScript(`(() => { const el = document.querySelector(${sel}); if (!el) return false; el.scrollIntoView({block:'center'}); el.click(); return true; })()`, true);
        if (!ok) throw new Error(`Paso ${i + 1}: no se encontró ${step.selector}`);
        await new Promise((res) => setTimeout(res, 150));
        await waitLoad(tab);
        log.push(`✓ Clic en ${step.selector}`);
        break;
      }
      case 'fill': {
        const ok = await wc.executeJavaScript(`(() => { const el = document.querySelector(${sel}); if (!el) return false; el.focus();
          const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set; setter ? setter.call(el, ${JSON.stringify(step.value)}) : (el.value = ${JSON.stringify(step.value)});
          el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`, true);
        if (!ok) throw new Error(`Paso ${i + 1}: no se encontró ${step.selector}`);
        log.push(`✓ Rellenar ${step.selector}`);
        break;
      }
      case 'extract': {
        const values = (await wc.executeJavaScript(`[...document.querySelectorAll(${sel})].slice(0, 500).map(e => (e.innerText || e.textContent || '').trim())`, true)) as string[];
        extracted.push({ label: step.label || step.selector, values });
        log.push(`✓ Extraer ${values.length} elemento(s) de ${step.selector}`);
        break;
      }
      case 'scroll':
        await wc.executeJavaScript(`window.scrollTo({ top: ${step.to === 'top' ? 0 : 'document.body.scrollHeight'}, behavior: 'smooth' })`, true);
        log.push(`✓ Desplazar al ${step.to === 'top' ? 'inicio' : 'final'}`);
        break;
    }
  }
  return { log, extracted };
}
