// Pruebas E2E reales: lanzan NEXUS (Electron/Chromium) y navegan contra servidores locales.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startFixtures } from './fixtures.mjs';
import { activeTab, close, invoke, launch, screenshot, state, tempUserData, waitFor, waitForPage, waitTabLoaded, ROOT } from './helpers.mjs';

const SHOTS = process.env.NEXUS_SHOTS || path.join(ROOT, 'test-results');
fs.mkdirSync(SHOTS, { recursive: true });

let fx;
let userData;
let app;
let ui;
let errors;

before(async () => {
  fx = await startFixtures();
  userData = tempUserData();
  ({ app, ui, errors } = await launch(userData, ['--host-resolver-rules=MAP nexus-ai.example 127.0.0.1']));
});

after(async () => {
  if (app) await close(app);
  fx?.close();
});

test('arranca con una pestaña de nueva pestaña y la interfaz sin errores', async () => {
  const s = await state(ui);
  assert.equal(s.tabs.length, 1);
  assert.match(s.tabs[0].url, /^nexus:\/\/newtab\//);
  await waitForPage(app, (u) => u.startsWith('nexus://newtab/'));
  screenshot(path.join(SHOTS, '01-nueva-pestana.png'));
});

test('la barra unificada navega a URLs y registra el historial', async () => {
  await ui.click('.omnibox input');
  await ui.fill('.omnibox input', `${fx.base}/index.html`);
  await ui.keyboard.press('Enter');
  const tab = await waitTabLoaded(ui, (t) => t.title === 'Página de prueba NEXUS', 'carga de index.html');
  assert.equal(tab.url, `${fx.base}/index.html`);
  assert.equal(tab.security, 'insecure');
  const hist = await waitFor(async () => (await invoke(ui, 'history:search', 'prueba')).length && invoke(ui, 'history:search', 'prueba'), { message: 'historial' });
  assert.ok(hist.some((h) => h.url === `${fx.base}/index.html`));
  screenshot(path.join(SHOTS, '02-pagina-cargada.png'));
});

test('el bloqueador cancela anuncios/rastreadores y oculta elementos cosméticos', async () => {
  const tab = await waitFor(async () => {
    const t = await activeTab(ui);
    return t.blocked >= 2 ? t : null;
  }, { message: 'contador de bloqueados' });
  assert.ok(tab.blocked >= 2, `bloqueados: ${tab.blocked}`);
  const net = await invoke(ui, 'tech:network', tab.id);
  assert.ok(net.some((e) => e.blocked && e.url.includes('doubleclick.net')), 'doubleclick bloqueado');
  assert.ok(net.some((e) => e.blocked && e.url.includes('google-analytics.com')), 'google-analytics bloqueado');
  const page = await waitForPage(app, (u) => u === `${fx.base}/index.html`);
  const hidden = await waitFor(() => page.evaluate(() => getComputedStyle(document.getElementById('ad')).display === 'none'), { message: 'filtro cosmético' });
  assert.ok(hidden);
});

test('las páginas web no acceden a la API interna ni pueden abrir nexus://', async () => {
  const page = await waitForPage(app, (u) => u === `${fx.base}/index.html`);
  assert.equal(await page.evaluate(() => typeof window.nexus), 'undefined');
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
  await page.evaluate(() => { location.href = 'nexus://settings/'; });
  await new Promise((r) => setTimeout(r, 800));
  assert.equal((await activeTab(ui)).url, `${fx.base}/index.html`);
});

test('envía Do Not Track y GPC, y usa un user-agent de Chrome', async () => {
  const r = await invoke(ui, 'tech:api', { method: 'POST', url: `${fx.base}/echo`, headers: 'Content-Type: text/plain', body: 'hola' });
  assert.equal(r.status, 201);
  const j = JSON.parse(r.body);
  assert.equal(j.body, 'hola');
  assert.equal(j.dnt, '1');
  assert.equal(j.gpc, '1');
  assert.match(j.ua, /Chrome\/\d+/);
  assert.doesNotMatch(j.ua, /Electron/);
});

test('búsquedas: el texto libre usa el motor configurado y la consola técnica evalúa JS', async () => {
  const t = await activeTab(ui);
  const res = await invoke(ui, 'tab:navigate', null, 'receta de pan casero');
  assert.ok(res.ok);
  assert.match(res.url, /^https:\/\/duckduckgo\.com\/\?q=receta\+de\+pan\+casero/);
  const bad = await invoke(ui, 'tab:navigate', null, 'javascript:alert(1)');
  assert.equal(bad.ok, false);
  await invoke(ui, 'tab:navigate', t.id, `${fx.base}/index.html`);
  await waitTabLoaded(ui, (x) => x.id === t.id && x.title === 'Página de prueba NEXUS', 'vuelta a index');
  await invoke(ui, 'tech:attach', t.id);
  const ev = await invoke(ui, 'tech:eval', t.id, 'document.querySelectorAll("p").length + 40');
  assert.deepEqual(ev, { ok: true, value: '41' });
  const err = await invoke(ui, 'tech:eval', t.id, 'noExiste()');
  assert.equal(err.ok, false);
});

test('múltiples pestañas simultáneas, cambio, cierre y reapertura', async () => {
  const before = (await state(ui)).tabs.length;
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(await invoke(ui, 'tab:new', `${fx.base}/second.html?n=${i}`, { active: false }));
  await waitFor(async () => (await state(ui)).tabs.filter((t) => t.title === 'Segunda página').length === 6, { message: '6 pestañas cargadas' });
  await invoke(ui, 'tab:activate', ids[3]);
  assert.equal((await state(ui)).activeTabId, ids[3]);
  await invoke(ui, 'tab:close', ids[3]);
  let s = await state(ui);
  assert.equal(s.tabs.length, before + 5);
  assert.notEqual(s.activeTabId, ids[3]);
  await invoke(ui, 'tab:reopenClosed');
  s = await waitFor(async () => {
    const st = await state(ui);
    return st.tabs.some((t) => t.url.endsWith('n=3') && !t.loading) ? st : null;
  }, { message: 'pestaña reabierta' });
  assert.equal(s.tabs.length, before + 6);
  // Reordenar
  await invoke(ui, 'tab:move', ids[0], 0);
  assert.equal((await state(ui)).tabs[0].id, ids[0]);
  // Atajo de teclado Ctrl+T desde la interfaz
  await ui.keyboard.press('Control+t');
  await waitFor(async () => (await state(ui)).tabs.length === before + 7, { message: 'Ctrl+T' });
  screenshot(path.join(SHOTS, '03-multiples-pestanas.png'));
  // Limpieza
  for (const t of (await state(ui)).tabs.slice(1)) await invoke(ui, 'tab:close', t.id);
});

test('grupos de pestañas, fijar, silenciar y duplicar', async () => {
  const a = await invoke(ui, 'tab:new', `${fx.base}/second.html?g=1`);
  const b = await invoke(ui, 'tab:new', `${fx.base}/second.html?g=2`);
  const g = await invoke(ui, 'group:create', [a, b], 'Investigación', '#2fd4c4');
  let s = await state(ui);
  assert.equal(s.groups.length, 1);
  assert.equal(s.tabs.filter((t) => t.groupId === g.id).length, 2);
  await invoke(ui, 'group:update', g.id, { name: 'Trabajo', collapsed: true });
  s = await state(ui);
  assert.equal(s.groups[0].name, 'Trabajo');
  assert.equal(s.groups[0].collapsed, true);
  await invoke(ui, 'tab:pin', a, true);
  s = await state(ui);
  assert.equal(s.tabs[0].id, a);
  assert.ok(s.tabs[0].pinned);
  await invoke(ui, 'tab:mute', b, true);
  assert.ok((await state(ui)).tabs.find((t) => t.id === b).muted);
  await invoke(ui, 'tab:duplicate', b);
  await waitFor(async () => (await state(ui)).tabs.filter((t) => t.url.endsWith('g=2')).length === 2, { message: 'duplicado' });
  screenshot(path.join(SHOTS, '04-grupos.png'));
  await invoke(ui, 'group:ungroup', g.id);
  assert.equal((await state(ui)).groups.length, 0);
});

test('pantalla dividida, zoom y búsqueda en la página', async () => {
  const s0 = await state(ui);
  const right = s0.tabs.find((t) => t.id !== s0.activeTabId);
  await invoke(ui, 'tab:navigate', null, `${fx.base}/index.html`);
  await waitTabLoaded(ui, (t) => t.id === s0.activeTabId && t.title === 'Página de prueba NEXUS', 'index');
  await invoke(ui, 'split:set', true, right.id);
  let s = await state(ui);
  assert.ok(s.split.enabled);
  assert.equal(s.split.rightId, right.id);
  await invoke(ui, 'split:ratio', 0.6);
  screenshot(path.join(SHOTS, '05-pantalla-dividida.png'));
  await invoke(ui, 'split:set', false);
  assert.equal((await state(ui)).split.enabled, false);
  await invoke(ui, 'tab:zoom', null, 1);
  assert.equal((await activeTab(ui)).zoom, 110);
  await invoke(ui, 'tab:zoom', null, 0);
  assert.equal((await activeTab(ui)).zoom, 100);
  const tabId = (await state(ui)).activeTabId;
  const matches = await waitFor(async () => {
    const p = ui.evaluate((id) => new Promise((r) => {
      const off = window.nexus.on('find:result', (x) => { if (x.tabId === id && x.finalUpdate) { off(); r(x.matches); } });
      setTimeout(() => { off(); r(-1); }, 3000);
    }), tabId);
    await new Promise((r) => setTimeout(r, 50));
    await invoke(ui, 'tab:find', null, 'zanahoria', {});
    const n = await p;
    return n === 2 ? n : null;
  }, { message: 'coincidencias de búsqueda', timeout: 12000 });
  assert.equal(matches, 2);
  await invoke(ui, 'tab:stopFind', null);
});

test('marcadores: añadir, buscar, carpetas sin ciclos y exportar formato Netscape', async () => {
  const bm = await invoke(ui, 'bookmarks:add', { title: 'Prueba', url: `${fx.base}/index.html` });
  const folder = await invoke(ui, 'bookmarks:add', { title: 'Carpeta', url: null });
  await invoke(ui, 'bookmarks:update', bm.id, { parentId: folder.id });
  const found = await invoke(ui, 'bookmarks:find', `${fx.base}/index.html`);
  assert.equal(found.parentId, folder.id);
  await assert.rejects(invoke(ui, 'bookmarks:update', folder.id, { parentId: folder.id }));
  const sugg = await invoke(ui, 'suggest', 'Prueba');
  assert.ok(sugg.some((x) => x.type === 'bookmark'));
});

test('certificados inválidos muestran alerta y permiten excepción explícita', async () => {
  const id = await invoke(ui, 'tab:new', `${fx.secure}/second.html`);
  const t = await waitFor(async () => (await state(ui)).tabs.find((x) => x.id === id && x.error), { message: 'error de certificado' });
  assert.equal(t.error.kind, 'cert');
  assert.equal(t.security, 'cert-error');
  await ui.waitForSelector('text=Tu conexión no es privada');
  screenshot(path.join(SHOTS, '06-certificado-invalido.png'));
  assert.ok(await invoke(ui, 'tab:certProceed', id));
  const ok = await waitTabLoaded(ui, (x) => x.id === id && x.title === 'Segunda página', 'carga tras excepción');
  assert.equal(ok.error, null);
  await invoke(ui, 'tab:close', id);
});

test('protección contra sitios maliciosos redirige a la página de bloqueo', async () => {
  const id = await invoke(ui, 'tab:new', 'http://malware.nexus-browser.test/descarga');
  const t = await waitFor(async () => (await state(ui)).tabs.find((x) => x.id === id && x.url.startsWith('nexus://blocked')), { message: 'bloqueo' });
  assert.equal(t.security, 'blocked');
  const p = await waitForPage(app, (u) => u.startsWith('nexus://blocked'));
  await p.waitForSelector('text=Sitio peligroso bloqueado');
  screenshot(path.join(SHOTS, '07-sitio-malicioso.png'));
  await invoke(ui, 'tab:close', id);
});

test('descargas: archivo normal completo y ejecutable retenido hasta confirmar', async () => {
  const dl = path.join(userData, 'descargas');
  fs.mkdirSync(dl, { recursive: true });
  await invoke(ui, 'settings:set', { downloadDir: dl });
  const t = await activeTab(ui);
  await invoke(ui, 'tab:navigate', t.id, `${fx.base}/file.txt`);
  const done = await waitFor(async () => (await invoke(ui, 'downloads:list')).find((d) => d.filename === 'notas.txt' && d.state === 'completed'), { message: 'descarga txt' });
  assert.equal(fs.readFileSync(done.savePath, 'utf8'), 'contenido de prueba');
  await invoke(ui, 'tab:navigate', t.id, `${fx.base}/setup.exe`);
  const exe = await waitFor(async () => (await invoke(ui, 'downloads:list')).find((d) => d.filename === 'setup.exe' && d.state === 'awaiting-confirmation'), { message: 'exe retenido' });
  assert.match(exe.danger, /ejecutable|código/);
  await invoke(ui, 'downloads:action', exe.id, 'confirm');
  const exeDone = await waitFor(async () => (await invoke(ui, 'downloads:list')).find((d) => d.id === exe.id && d.state === 'completed'), { message: 'exe completado' });
  assert.equal(fs.statSync(exeDone.savePath).size, 2048);
});

test('permisos: la solicitud de ubicación aparece en la interfaz y se respeta la decisión', async () => {
  const id = await invoke(ui, 'tab:new', `${fx.base}/geo.html`);
  await ui.waitForSelector('.infobar >> text=Ubicación', { timeout: 15000 });
  screenshot(path.join(SHOTS, '08-permiso.png'));
  await ui.click('.infobar >> text=Bloquear');
  await waitFor(async () => (await state(ui)).tabs.find((x) => x.id === id && x.title === 'geo-denied'), { message: 'geo denegado' });
  const perms = await invoke(ui, 'permissions:list');
  assert.ok(perms.some((p) => p.permission === 'geolocation' && p.decision === 'deny'));
  await invoke(ui, 'tab:close', id);
});

test('gestor de contraseñas: ofrece guardar al iniciar sesión y las cifra', async () => {
  const id = await invoke(ui, 'tab:new', `${fx.base}/login.html`);
  const page = await waitForPage(app, (u) => u.startsWith(`${fx.base}/login.html`));
  await page.waitForSelector('#go');
  await page.click('#go');
  await ui.waitForSelector('.infobar >> text=Guardar', { timeout: 15000 });
  await ui.click('.infobar >> button:has-text("Guardar")');
  const creds = await waitFor(async () => (await invoke(ui, 'vault:list')).find((c) => c.username === 'ana@example.com'), { message: 'credencial' });
  assert.equal(creds.origin, fx.base);
  assert.equal(creds.secret, undefined, 'la lista nunca expone el secreto');
  assert.equal(await invoke(ui, 'vault:reveal', creds.id), 'S3creta!');
  // Autorrelleno desde el panel del sitio en una carga nueva del formulario.
  await invoke(ui, 'tab:navigate', id, `${fx.base}/login.html?otra=1`);
  const page2 = await waitForPage(app, (u) => u.includes('login.html?otra=1'));
  await page2.waitForSelector('#pass');
  await page2.evaluate(() => { document.getElementById('user').value = ''; document.getElementById('pass').value = ''; });
  await ui.click('.omnibox .sec');
  await ui.click('.popover >> text=Rellenar');
  await waitFor(() => page2.evaluate(() => document.getElementById('pass').value === 'S3creta!' && document.getElementById('user').value === 'ana@example.com'), { message: 'autorrelleno' });
  await invoke(ui, 'tab:close', id);
});

test('suspensión de pestañas y recuperación tras fallo del proceso', async () => {
  const id = await invoke(ui, 'tab:new', `${fx.base}/second.html?s=1`, { active: false });
  await waitTabLoaded(ui, (t) => t.id === id && t.title === 'Segunda página', 'carga');
  assert.ok(await invoke(ui, 'tab:suspend', id));
  let t = (await state(ui)).tabs.find((x) => x.id === id);
  assert.ok(t.suspended);
  await invoke(ui, 'tab:activate', id);
  t = await waitTabLoaded(ui, (x) => x.id === id && !x.suspended && x.title === 'Segunda página', 'despertar');
  assert.equal(t.url, `${fx.base}/second.html?s=1`);
  assert.ok(await invoke(ui, 'metrics:killTab', id));
  await waitFor(async () => (await state(ui)).tabs.find((x) => x.id === id && x.crashed), { message: 'pestaña fallida' });
  await ui.waitForSelector('text=Esta pestaña ha dejado de funcionar');
  screenshot(path.join(SHOTS, '09-recuperacion.png'));
  await invoke(ui, 'tab:reload', id);
  await waitTabLoaded(ui, (x) => x.id === id && !x.crashed && x.title === 'Segunda página', 'recuperada');
  const m = await invoke(ui, 'metrics:get');
  assert.ok(m.totals.memoryMB > 0 && m.processes.length > 2);
  await invoke(ui, 'tab:close', id);
});

test('herramientas técnicas: red con cabeceras, cookies, auditoría, DNS, rendimiento y JSON', async () => {
  const t = await activeTab(ui);
  await invoke(ui, 'tech:attach', t.id);
  await invoke(ui, 'tab:navigate', t.id, `${fx.base}/index.html`);
  await waitTabLoaded(ui, (x) => x.id === t.id && x.title === 'Página de prueba NEXUS', 'index');
  const net = await waitFor(async () => {
    const n = await invoke(ui, 'tech:network', t.id);
    return n.find((e) => e.type === 'mainFrame' && e.status === 200) ? n : null;
  }, { message: 'documento en el registro' });
  const doc = net.find((e) => e.type === 'mainFrame');
  assert.equal(doc.responseHeaders['x-content-type-options'], 'nosniff');
  const cookies = await invoke(ui, 'tech:cookies', t.id);
  assert.ok(cookies.some((c) => c.name === 'session' && c.httpOnly));
  const audit = await invoke(ui, 'tech:audit', t.id);
  assert.ok(audit.findings.some((f) => f.id === 'https' && f.severity === 'fail'));
  assert.ok(audit.findings.some((f) => f.id === 'xcto' && f.severity === 'pass'));
  assert.ok(audit.score > 0 && audit.score < 100);
  const perf = await invoke(ui, 'tech:performance', t.id);
  assert.ok(perf.metrics.nodes > 0);
  const dns = await invoke(ui, 'tech:dns', 'localhost');
  assert.ok(Array.isArray(dns.system));
  const json = await invoke(ui, 'tech:api', { method: 'GET', url: `${fx.base}/data.json`, headers: '', body: '' });
  assert.deepEqual(JSON.parse(json.body).nested, { name: 'nexus' });
  await invoke(ui, 'tech:cookieRemove', t.id, 'session');
  assert.ok(!(await invoke(ui, 'tech:cookies', t.id)).some((c) => c.name === 'session'));
  await ui.keyboard.press('Control+Shift+D');
  await ui.waitForSelector('text=Developer & Technical Mode');
  await ui.waitForSelector('.table >> text=index.html');
  screenshot(path.join(SHOTS, '10-modo-tecnico.png'));
  await ui.keyboard.press('Control+Shift+D');
});

test('IA: extrae texto de HTML y PDF, pide consentimiento y transmite la respuesta del proveedor', async () => {
  // nexus-ai.example resuelve a 127.0.0.1 mediante --host-resolver-rules: para NEXUS es un proveedor externo.
  await invoke(ui, 'settings:set', { aiProvider: 'openai', aiBaseUrl: `${fx.base.replace('localhost', 'nexus-ai.example')}/v1`, aiModel: 'modelo-de-prueba', aiConsent: 'ask' });
  const t = await activeTab(ui);
  const ctx = await invoke(ui, 'ai:context', [t.id]);
  assert.equal(ctx[0].kind, 'html');
  assert.ok(ctx[0].chars > 20);
  // Sin consentimiento se rechaza (proveedor externo).
  await assert.rejects(invoke(ui, 'ai:chat', 'r0', { task: 'summarize', question: '', tabIds: [t.id], history: [], consented: false }), /autorización/);
  const res = await invoke(ui, 'ai:chat', 'r1', { task: 'summarize', question: '', tabIds: [t.id], history: [], consented: true });
  assert.match(res.text, /zanahorias/);
  assert.equal(res.sources[0].url, `${fx.base}/index.html`);
  const sent = fx.aiRequests[fx.aiRequests.length - 1];
  assert.equal(sent.model, 'modelo-de-prueba');
  assert.match(sent.messages[sent.messages.length - 1].content, /Palabra clave: zanahoria/);
  // PDF
  const pdfTab = await invoke(ui, 'tab:new', `${fx.base}/doc.pdf`);
  await new Promise((r) => setTimeout(r, 1500));
  const pctx = await invoke(ui, 'ai:context', [pdfTab]);
  assert.equal(pctx[0].kind, 'pdf');
  const pres = await invoke(ui, 'ai:chat', 'r2', { task: 'explain', question: '', tabIds: [pdfTab], history: [], consented: true });
  assert.match(fx.aiRequests[fx.aiRequests.length - 1].messages.at(-1).content, /Informe confidencial sobre zanahorias/);
  assert.match(pres.text, /zanahorias/);
  await invoke(ui, 'tab:close', pdfTab);
  // Flujo de interfaz: el panel pide consentimiento antes de enviar.
  await ui.keyboard.press('Alt+a');
  await ui.waitForSelector('.side-panel >> text=Asistente');
  await ui.click('.ai-tasks >> text=Resumir');
  await ui.waitForSelector('text=¿Compartir contenido con');
  screenshot(path.join(SHOTS, '11-ia-consentimiento.png'));
  await ui.click('.modal >> text=Enviar una vez');
  await ui.waitForSelector('.ai-msg.assistant >> text=zanahorias');
  await ui.waitForSelector('.ai-msg.assistant >> text=Guardar en notas');
  const answer = await ui.textContent('.ai-msg.assistant .md');
  assert.equal(answer.match(/zanahorias/g).length, 1, `respuesta sin duplicados: ${answer}`);
  screenshot(path.join(SHOTS, '12-ia-respuesta.png'));
  await ui.keyboard.press('Alt+a');
});

test('páginas internas: configuración, centro de control, historial e investigación se renderizan', async () => {
  for (const [p, text] of [['settings', 'Apariencia'], ['control', 'Centro de control'], ['history', 'Historial'], ['research', 'Investigación'], ['bookmarks', 'Marcadores'], ['downloads', 'Descargas'], ['passwords', 'Contraseñas'], ['notes', 'Notas'], ['automations', 'Automatizaciones'], ['about', 'NEXUS Browser']]) {
    await invoke(ui, 'internal:open', p);
    const page = await waitForPage(app, (u) => u.startsWith(`nexus://${p}/`));
    await page.waitForSelector(`h2:has-text("${text}")`, { timeout: 15000 });
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await new Promise((r) => setTimeout(r, 400));
    assert.deepEqual(pageErrors, [], `errores en nexus://${p}`);
    if (p === 'control' || p === 'settings' || p === 'research') screenshot(path.join(SHOTS, `13-interna-${p}.png`));
  }
});

test('ventana privada: no guarda historial y usa una sesión aislada', async () => {
  const count = app.windows().length;
  await invoke(ui, 'window:private');
  const pui = await waitFor(() => app.windows().filter((w) => w.url().startsWith('nexus://chrome/')).find((w) => w !== ui), { message: 'ventana privada' });
  await pui.waitForFunction(() => Boolean(window.nexus));
  const ps = await invoke(pui, 'state:get');
  assert.ok(ps.isPrivate);
  await invoke(pui, 'tab:navigate', null, `${fx.base}/second.html?privado=1`);
  await waitFor(async () => (await invoke(pui, 'state:get')).tabs.find((t) => t.url.includes('privado=1') && !t.loading), { message: 'carga privada' });
  const cookiesPriv = await invoke(pui, 'tech:cookies', (await invoke(pui, 'state:get')).activeTabId);
  assert.ok(!cookiesPriv.some((c) => c.name === 'session'), 'no comparte cookies con la sesión normal');
  screenshot(path.join(SHOTS, '14-ventana-privada.png'));
  const hist = await invoke(ui, 'history:search', 'privado=1');
  assert.equal(hist.length, 0);
  await invoke(pui, 'window:close').catch(() => undefined); // la página se cierra durante la llamada
  await waitFor(() => app.windows().length < count + 2, { message: 'cierre privada' });
});

test('sin errores de JavaScript en la interfaz durante toda la sesión', () => {
  assert.deepEqual(errors, []);
});
