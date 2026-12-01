// Persistencia entre reinicios: sesión, ajustes, marcadores y perfiles aislados.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startFixtures } from './fixtures.mjs';
import { close, invoke, launch, state, tempUserData, waitFor, waitForPage } from './helpers.mjs';

let fx;
before(async () => {
  fx = await startFixtures();
});
after(() => fx?.close());

test('restaura la sesión (pestañas, grupos, fijadas), ajustes y marcadores tras reiniciar', async () => {
  const ud = tempUserData();
  let { app, ui } = await launch(ud);
  await invoke(ui, 'tab:navigate', null, `${fx.base}/index.html`);
  const a = await invoke(ui, 'tab:new', `${fx.base}/second.html?r=1`);
  const b = await invoke(ui, 'tab:new', `${fx.base}/second.html?r=2`);
  await invoke(ui, 'group:create', [a, b], 'Persistente', '#ff7a45');
  await invoke(ui, 'tab:pin', a, true);
  await waitFor(async () => (await state(ui)).tabs.every((t) => !t.loading), { message: 'cargas' });
  await invoke(ui, 'settings:set', { themeId: 'aurora', tabLayout: 'horizontal', searchEngine: 'brave' });
  await invoke(ui, 'bookmarks:add', { title: 'Persistido', url: `${fx.base}/index.html` });
  await new Promise((r) => setTimeout(r, 2000)); // guardado diferido de la sesión
  await close(app);

  ({ app, ui } = await launch(ud));
  const s = await waitFor(async () => {
    const st = await state(ui);
    return st.tabs.length === 3 ? st : null;
  }, { message: 'sesión restaurada' });
  assert.ok(s.tabs.some((t) => t.url === `${fx.base}/index.html`));
  assert.equal(s.groups.length, 1);
  assert.equal(s.groups[0].name, 'Persistente');
  assert.ok(s.tabs[0].pinned);
  // Carga diferida: las pestañas no activas se restauran suspendidas.
  assert.ok(s.tabs.filter((t) => t.id !== s.activeTabId).every((t) => t.suspended));
  const settings = await invoke(ui, 'settings:get');
  assert.equal(settings.themeId, 'aurora');
  assert.equal(settings.tabLayout, 'horizontal');
  assert.equal(settings.searchEngine, 'brave');
  assert.ok(await invoke(ui, 'bookmarks:find', `${fx.base}/index.html`));
  await ui.waitForSelector('.htabs');
  await close(app);
});

test('los perfiles están aislados (cookies e historial separados)', async () => {
  const ud = tempUserData();
  const { app, ui } = await launch(ud);
  await invoke(ui, 'tab:navigate', null, `${fx.base}/index.html`);
  await waitFor(async () => (await state(ui)).tabs.find((t) => t.title === 'Página de prueba NEXUS' && !t.loading), { message: 'carga perfil 1' });
  const profile = await invoke(ui, 'profiles:create', 'Trabajo');
  const ui2 = await waitFor(() => app.windows().filter((w) => w.url().startsWith('nexus://chrome/')).find((w) => w !== ui), { message: 'ventana perfil 2' });
  await ui2.waitForFunction(() => Boolean(window.nexus));
  const st2 = await invoke(ui2, 'state:get');
  assert.equal(st2.profileId, profile.id);
  await invoke(ui2, 'tab:navigate', null, `${fx.base}/second.html?perfil=2`);
  await waitFor(async () => (await invoke(ui2, 'state:get')).tabs.find((t) => t.title === 'Segunda página' && !t.loading), { message: 'carga perfil 2' });
  const tabId2 = (await invoke(ui2, 'state:get')).activeTabId;
  const cookies2 = await invoke(ui2, 'tech:cookies', tabId2);
  assert.ok(!cookies2.some((c) => c.name === 'session'), 'el perfil 2 no ve la cookie del perfil 1');
  assert.equal((await invoke(ui2, 'history:search', 'prueba')).length, 0);
  assert.ok((await invoke(ui, 'history:search', 'prueba')).length > 0);
  await waitForPage(app, (u) => u.includes('perfil=2'));
  await close(app);
});
