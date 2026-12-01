const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const WEB = '/home/user/new/velocity-arena/web/index.html', GLB = '/home/user/new/velocity-arena/assets/vehicles/velocity_x.glb';
const PKG = '/tmp/claude-0/threepkg/package';
const OUT = process.argv[2];
const page0 = 0; const page = '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>body{margin:0}</style></head><body>' + fs.readFileSync(WEB, 'utf8') + '</body></html>';
const srv = http.createServer((req, res) => {
  if (req.url.endsWith('.json')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(fs.readFileSync('/home/user/new/velocity-arena/web/' + path.basename(req.url.split('?')[0]))); }
  res.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; connect-src 'self'; img-src 'self' data: blob:" }); res.end(page);
}).listen(8765);
// Mock of claude.use("room") (test only): presence per named room over BroadcastChannel.
const MOCK = `
window.claude = { use: async (name) => {
  if (name !== 'room') return null;
  const me = Math.random().toString(36).slice(2, 10);
  const mk = (rn) => {
    const ch = new BroadcastChannel('room-' + rn); const peers = {}; const hs = [];
    peers[me] = { peer: me, by: null, isMe: true, sameTab: true, kind: 'viewer', guest: false, presence: {}, updatedAt: Date.now() };
    const snap = () => Object.values(peers);
    const fire = (joined = [], left = [], updated = []) => { const ps = snap(); for (const h of hs) h({ peers: ps, joined, left, updated }); };
    ch.onmessage = (e) => { const m = e.data;
      if (m.t === 'p') { const isNew = !peers[m.peer]; peers[m.peer] = { peer: m.peer, by: null, isMe: false, sameTab: false, kind: 'viewer', guest: false, presence: Object.freeze(m.presence), updatedAt: Date.now() }; fire(isNew ? [peers[m.peer]] : [], [], isNew ? [] : [peers[m.peer]]); if (m.hello) ch.postMessage({ t: 'p', peer: me, presence: peers[me].presence }); }
      if (m.t === 'bye') { const p = peers[m.peer]; delete peers[m.peer]; if (p) fire([], [p]); } };
    let pend = null, timer = null;
    const api = { name: rn,
      presence: async (patch) => { const cur = { ...peers[me].presence }; for (const [k, v] of Object.entries(patch)) { if (v === null) delete cur[k]; else cur[k] = v; } peers[me] = { ...peers[me], presence: Object.freeze(cur) }; pend = cur; if (!timer) timer = setTimeout(() => { timer = null; ch.postMessage({ t: 'p', peer: me, presence: pend }); }, 33); },
      peers: () => snap(), onPeers: (h) => { hs.push(h); setTimeout(() => h({ peers: snap(), joined: snap(), left: [], updated: [] }), 0); return () => {}; },
      connected: () => true, onConnection: (h) => { setTimeout(() => h(true)); return () => {}; },
      emit: async () => {}, on: () => () => {}, leave: async () => { ch.postMessage({ t: 'bye', peer: me }); ch.close(); } };
    ch.postMessage({ t: 'p', peer: me, presence: {}, hello: true });
    return api;
  };
  const lobby = mk('lobby'); lobby.join = async (n) => mk(n); return lobby;
} };`;
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 800, height: 450 } });
  await ctx.route('https://cdn.jsdelivr.net/npm/three@0.147.0/**', (r) => { const rel = r.request().url().split('three@0.147.0/')[1]; r.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(PKG, rel)) }); });
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await ctx.addInitScript(MOCK); await ctx.addInitScript("localStorage.setItem('va_preset','competitive')");
  const errs = [];
  const A = await ctx.newPage(); A.on('pageerror', (e) => errs.push('A ' + e.message)); A.on('console', (m) => { if (m.type() === 'error') errs.push('A console ' + m.text()); });
  await A.goto('http://localhost:8765/'); await A.waitForTimeout(2500);
  await A.screenshot({ path: OUT + '/w_menu.png' });
  // Solo vs bots sanity
  await A.click('.mode:has-text("Contra bots")'); await A.click('text=Empezar');
  const fps0 = await A.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(n / 2); }; requestAnimationFrame(f); })); console.log('FPS', fps0);
  await A.waitForFunction(() => game.world.phase === 'play', null, { timeout: 60000 }); await A.keyboard.down('KeyW'); await A.waitForTimeout(3000); await A.keyboard.down('Space'); await A.waitForTimeout(1500);
  const solo = await A.evaluate(() => ({ phase: game.world.phase, speed: game.world.cars[game.myCar].vel.length(), ball: game.world.ball.pos.toArray(), models: Object.keys(models), meshes: (() => { let n = 0; carVis[0].root.traverse((o) => { if (o.isMesh) n++; }); return n; })(), vehs: game.world.cars.map((c) => c.veh) }));
  await A.screenshot({ path: OUT + '/w_solo.png' }); await A.keyboard.up('KeyW'); await A.keyboard.up('Space');
  console.log('SOLO', JSON.stringify(solo));
  // Multiplayer: A hosts, B joins
  await A.evaluate(() => { leaveRoom(); endGame(); mainMenu(); });
  await A.evaluate(() => { profile.owned.dec_flames = 1; profile.eq.decal = 'dec_flames'; profile.eq.sec = 2; saveProfile(); }); await A.click('.mode:has-text("Con amigos")'); await A.click('button:has-text("Crear sala")'); await A.selectOption('#ts', '1'); await A.selectOption('#gm', 'gigante'); await A.selectOption('#mp', 'abisal'); await A.click('text=Crear y entrar'); await A.waitForTimeout(800);
  const code = await A.textContent('.code'); console.log('CODE', code);
  const B = await ctx.newPage(); B.on('pageerror', (e) => errs.push('B ' + e.message)); B.on('console', (m) => { if (m.type() === 'error') errs.push('B console ' + m.text()); });
  await B.goto('http://localhost:8765/', { timeout: 120000 }); await B.waitForTimeout(2500); await B.evaluate(()=>friendsMenu()); await B.waitForTimeout(500);
  const listed = await B.textContent('#openRooms'); console.log('LISTED', listed.includes(code));
  await B.evaluate(()=>{ profile.owned.car_striker=1; profile.owned.trail_rainbow=1; profile.eq.car='car_striker'; profile.eq.trail='trail_rainbow'; profile.owned.dec_holo=1; profile.owned.tt_fire=1; profile.eq.decal='dec_holo'; profile.eq.ttrail='tt_fire'; profile.eq.prim=3; profile.eq.sec=4; saveProfile(); }); await B.click('button:has-text("Unirse con código")'); await B.fill('#code', code); await B.click('text=Entrar'); await B.waitForTimeout(4000);
  const b1 = await B.evaluate(() => ({ myCar: game.myCar, names: game.names, phase: game.world.phase, start: game.myCar >= 0 ? game.world.cars[game.myCar].pos.toArray() : null }));
  console.log('B AFTER JOIN', JSON.stringify(b1));
  const sync = await B.evaluate(() => ({ mode: game.world.mode, map: currentMap, r: game.world.ball.r, scale: ballMesh.scale.x.toFixed(2) })); const hostM = await A.evaluate(() => ({ mode: game.world.mode, map: currentMap }));
  console.log('MODE SYNC', JSON.stringify(sync), JSON.stringify(hostM), sync.mode === 'gigante' && sync.map === 'abisal' && sync.r === 2 && hostM.mode === 'gigante' ? 'PASS' : 'FAIL');
  await A.evaluate(() => hidePanel());
  await B.bringToFront(); await B.keyboard.down('KeyW'); await B.waitForTimeout(4000);
  const hostView = await A.evaluate(() => { const r = Object.values(game.roster)[0]; return r ? { car: r.car, pos: game.world.cars[r.car].pos.toArray(), names: game.names, veh: game.world.cars[r.car].veh, trail: (game.world.cars[r.car].cos||{}).trail, visTrailRainbow: !!(carVis[r.car] && carVis[r.car].trail.rainbow), cos: game.world.cars[r.car].cos, visDecal: (()=>{ let d=false; carVis[r.car].root.traverse(m=>{ if(m.isMesh&&m.material&&m.material.customProgramCacheKey&&m.material.customProgramCacheKey()==='decal-v1') d=true; }); return d; })(), visTT: carVis[r.car].tt && carVis[r.car].tt.id } : null; });
  const b2 = await B.evaluate(() => ({ pos: game.world.cars[game.myCar].pos.toArray(), hostPos: game.lastState.c[game.myCar].slice(0, 3), offset: game.offsets[game.myCar].length() }));
  await B.keyboard.up('KeyW');
  console.log('HOST SEES B CAR', JSON.stringify(hostView));
  const cv = hostView && hostView.cos; console.log('COS SYNC guest->host', cv && cv.decal === 'dec_holo' && cv.ttrail === 'tt_fire' && cv.prim === 3 && cv.sec === 4 && hostView.visDecal && hostView.visTT === 'tt_fire' ? 'PASS' : 'FAIL');
  const bSeesHost = await B.evaluate(() => { const hc = game.world.cars.findIndex((c, i) => i !== game.myCar && c.cos && c.cos.decal === 'dec_flames'); return { hc, sec: hc >= 0 ? game.world.cars[hc].cos.sec : null }; });
  console.log('COS SYNC host->guest', bSeesHost.hc >= 0 && bSeesHost.sec === 2 ? 'PASS' : 'FAIL', JSON.stringify(bSeesHost)); console.log('B PRED VS HOST', JSON.stringify(b2));
  // Force a goal on the host and check B's scoreboard.
  const s0 = await A.evaluate(() => game.world.score.slice()); console.log('SCORE BEFORE', JSON.stringify(s0));
  await A.waitForFunction(() => game.world.phase === 'play', null, { timeout: 60000 });
  await A.evaluate(() => { game.world.ball.pos.set(0, 2, 51); game.world.ball.vel.set(0, 0, 10); game.world.lastTouch = game.myCar; });
  await A.waitForFunction((t) => game.world.score[0] === t, s0[0] + 1, { timeout: 60000 }).catch(() => console.log('host never scored'));
  await B.waitForFunction((t) => game.world.score[0] === t, s0[0] + 1, { timeout: 30000 }).catch(() => console.log('client score not synced'));
  const sc = await B.evaluate(() => game.world.score.slice()); const sa = await A.evaluate(() => game.world.score.slice()); console.log('A SCORE', JSON.stringify(sa), 'B SCORE', JSON.stringify(sc));
  await B.screenshot({ path: OUT + '/w_client.png' }); await A.screenshot({ path: OUT + '/w_host.png' });
  console.log('ERRORS', JSON.stringify(errs.slice(0, 10)));
  await browser.close(); srv.close();
})();
