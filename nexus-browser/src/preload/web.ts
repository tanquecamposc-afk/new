// Preload de las pestañas. En páginas internas (nexus://) expone la API; en páginas web solo
// observa envíos de formularios de inicio de sesión para ofrecer guardar la contraseña.
// Se ejecuta en un mundo aislado: la página no puede acceder a este código ni a ipcRenderer.
import { ipcRenderer } from 'electron';
import { exposeApi } from './api';

if (location.protocol === 'nexus:') {
  exposeApi();
} else if (location.protocol === 'https:' || location.protocol === 'http:') {
  const capture = (form: HTMLFormElement | null, root: ParentNode) => {
    const scope: ParentNode = form ?? root;
    const pwd = [...scope.querySelectorAll<HTMLInputElement>('input[type="password"]')].find((i) => i.value);
    if (!pwd) return;
    // Formularios de registro/cambio con varias contraseñas: se toma la última (nueva).
    const inputs = [...scope.querySelectorAll<HTMLInputElement>('input')];
    const idx = inputs.indexOf(pwd);
    const user = inputs
      .slice(0, idx)
      .reverse()
      .find((i) => ['text', 'email', 'tel', ''].includes(i.type) && i.value && !/search|captcha|otp|code/i.test(i.name + i.id));
    ipcRenderer.send('web:credentials', { username: user?.value ?? '', password: pwd.value });
  };
  let lastSent = 0;
  const once = (form: HTMLFormElement | null, root: ParentNode) => {
    if (Date.now() - lastSent < 2000) return;
    lastSent = Date.now();
    capture(form, root);
  };
  window.addEventListener('submit', (e) => once(e.target as HTMLFormElement, document), true);
  window.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.key === 'Enter' && t instanceof HTMLInputElement && t.type === 'password') once(t.form, document);
  }, true);
  window.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest?.('button, input[type="submit"]') as HTMLButtonElement | null;
    if (!btn) return;
    const form = btn.closest('form');
    if (form?.querySelector('input[type="password"]')) once(form, document);
  }, true);

  ipcRenderer.on('vault:fill', (_e, data: { username: string; password: string }) => {
    const pwd = document.querySelector<HTMLInputElement>('input[type="password"]');
    if (!pwd) return;
    const setValue = (el: HTMLInputElement, v: string) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const inputs = [...(pwd.form ?? document).querySelectorAll<HTMLInputElement>('input')];
    const user = inputs.slice(0, inputs.indexOf(pwd)).reverse().find((i) => ['text', 'email', 'tel', ''].includes(i.type));
    if (user && data.username) setValue(user, data.username);
    setValue(pwd, data.password);
  });
}
