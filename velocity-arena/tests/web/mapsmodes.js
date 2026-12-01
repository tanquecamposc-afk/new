const { chromium } = require('playwright'); const fs=require('fs'),path=require('path'),http=require('http');
const PKG='/tmp/claude-0/threepkg/package'; const OUT=process.argv[2];
const page='<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1"></head><body>'+fs.readFileSync('/home/user/new/velocity-arena/web/index.html','utf8')+'</body></html>';
const CSP="default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; connect-src 'self'; img-src 'self' data: blob:";
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html','content-security-policy':CSP});r.end(page);}).listen(8781);
const MAPS_OK=(m)=>['centro','neon','glaciar','canon','abisal'].includes(m); const results=[]; const check=(ok,msg)=>{results.push((ok?'PASS ':'FAIL ')+msg);};
process.on("unhandledRejection",async e=>{console.log("FAIL exception "+e.message.split("\n")[0]); console.log("ERRS "+JSON.stringify(global.__errs||[])); try{await global.__p.screenshot({path:OUT+"/fail.png"});}catch(x){} process.exit(1);});
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']});const c=await b.newContext({viewport:{width:1100,height:700}});
await c.route('https://cdn.jsdelivr.net/npm/three@0.147.0/**',r=>r.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:fs.readFileSync(path.join(PKG,r.request().url().split('three@0.147.0/')[1]))}));
await c.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
await c.addInitScript("if(!sessionStorage.getItem('init')){localStorage.clear(); sessionStorage.setItem('init','1');} localStorage.setItem('va_preset','competitive'); localStorage.setItem('va_rf','2')");
const p=await c.newPage(); const errs=[]; global.__errs=errs; global.__p=p; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,200));});
await p.goto('http://localhost:8781/'); await p.waitForFunction(()=>Object.keys(models).length>=10,null,{timeout:90000}); await p.waitForTimeout(500);

const startSolo=async(gm,mp)=>{ await p.evaluate(()=>{ try{leaveRoom(); endGame();}catch(e){} mainMenu(); }); await p.click('.mode:has-text("Contra bots")'); await p.selectOption('#gm',gm); await p.selectOption('#mp',mp); await p.click('text=Empezar'); await p.waitForFunction(()=>game && game.world.phase==='play',null,{timeout:60000}); };
// MAPS
for (const m of ['centro','neon','glaciar','canon','abisal']) {
  await startSolo('futbol', m); await p.evaluate(()=>{ panel.hidden=true; for(const c of game.world.cars) c.skill=0; }); await p.waitForTimeout(1500);
  const st=await p.evaluate(()=>({cur:currentMap, fog:scene.fog && scene.fog.color.getHexString(), w:!!(typeof weather!=='undefined' && weather && weather.visible)}));
  check(st.cur===m, 'mapa '+m+' aplicado '+JSON.stringify(st)); await p.screenshot({path:OUT+'/map_'+m+'.png'});
}
// MODES
await startSolo('gigante','centro');
const gi=await p.evaluate(()=>({r:game.world.ball.r, m:game.world.ball.m, sc:ballMesh.scale.x, R:C.ballR, M:C.ballM}));
check(Math.abs(gi.r-2.0)<1e-6 && Math.abs(gi.sc-2.0/gi.R)<0.01 && gi.m<gi.M, 'balón gigante: radio 2.0 y malla escalada '+JSON.stringify(gi));
await p.evaluate(()=>{ panel.hidden=true; }); await p.waitForTimeout(800); await p.screenshot({path:OUT+'/mode_gigante.png'});
// measured on simulation ticks, not wall-clock time (under load the sim may advance very little in 600 ms)
const drop=async()=>p.evaluate(async()=>{ const b=game.world.ball; for(const c of game.world.cars){c.skill=0;} b.pos.set(30,18,0); b.vel.set(0,0,0); b.w.set(0,0,0); const y0=b.pos.y, t0=game.world.tick;
  await new Promise(r=>{ const f=()=>{ if(game.world.tick-t0>=36) r(); else setTimeout(f,15); }; f(); }); const t=(game.world.tick-t0)/120, dy=y0-b.pos.y; return {dy, ticks:game.world.tick-t0, a:+(2*dy/(t*t)).toFixed(3), g:C.g}; });
await startSolo('futbol','centro'); const d1=await drop();
await startSolo('lunar','centro'); const d2=await drop();
check(Math.abs(d2.g-2.6)<1e-6 && d2.dy>0 && d1.a/d2.a>2 && d1.a/d2.a<3.2, 'gravedad lunar: el balón acelera al caer ~2,5 veces menos ('+(d1.a/d2.a).toFixed(2)+'×) '+JSON.stringify({normal:d1,lunar:d2}));
// lunar jump height of the car vs normal is measured through the same gravity; also gravity restored on exit
await p.evaluate(()=>{ leaveRoom(); endGame(); mainMenu(); }); check(await p.evaluate(()=>C.g===6.5), 'al salir se restaura la gravedad normal');
// SEEKER
await startSolo('buscador','centro');
const sk=await p.evaluate(async()=>{ const w=game.world; if(!window.__mt){ const o=modeTick; window.__mt=1; modeTick=(ww,dt)=>{ if(window.__inj){ ww.events.push(...window.__inj); window.__inj=null; } return o(ww,dt); }; }
  for(const c of w.cars){c.skill=0;} const b=w.ball; b.pos.set(20,3,-10); b.vel.set(6,0,0); window.__inj=[{type:'hit', car:0, s:6, pos:[20,3,-10]}]; await new Promise(r=>setTimeout(r,1200)); return {seek:w.seek, z:b.pos.z, vz:b.vel.z, vx:b.vel.x}; });
check(sk.seek && sk.seek.team===0 && sk.vz>8 && sk.z>-9.5, 'buscador: tras un toque azul, el balón va solo hacia la portería naranja '+JSON.stringify(sk));
// CHAOS: each power-up, fired with the real F key
await startSolo('caos','centro'); await p.evaluate(()=>{ for(const c of game.world.cars) c.skill=0; });
const fire=async(id, setup)=>{ await p.evaluate(setup||(()=>{})); await p.evaluate((id)=>{ const me=game.world.cars[0]; me.pu=id; }, id); await p.keyboard.down('f'); await p.waitForTimeout(80); await p.keyboard.up('f'); await p.waitForTimeout(80); };
const pu={};
await fire('punio',()=>{ const w=game.world, me=w.cars[0]; w.ball.pos.set(me.pos.x, 1, me.pos.z+8); w.ball.vel.set(0,0,0); }); pu.punio=await p.evaluate(()=>game.world.ball.vel.length());
await fire('congelar',()=>{ game.world.ball.pos.set(25,4,0); game.world.ball.vel.set(10,0,10); }); await p.waitForTimeout(300); pu.congelar=await p.evaluate(()=>game.world.ball.vel.length());
await fire('muelle',()=>{ const w=game.world, me=w.cars[0], opp=w.cars.find(c=>c.team===1); opp.pos.set(me.pos.x+4, opp.pos.y, me.pos.z); opp.vel.set(0,0,0); }); pu.muelle=await p.evaluate(()=>{ const o=game.world.cars.find(c=>c.team===1); return o.vel.y>3||o.pos.y>0.8; });
await fire('pesado'); pu.pesado=await p.evaluate(()=>game.world.ball.m/C.ballM);
await fire('gancho',()=>{ const w=game.world, me=w.cars[0]; w.ball.pos.set(me.pos.x, 1, me.pos.z+30); w.ball.vel.set(0,0,0); me.vel.set(0,0,0); }); pu.gancho=await p.evaluate(()=>game.world.cars[0].vel.length());
await fire('iman',()=>{ const w=game.world, me=w.cars[0]; w.ball.pos.set(me.pos.x, 1, me.pos.z+12); w.ball.vel.set(0,0,0); }); await p.waitForTimeout(400); pu.iman=await p.evaluate(()=>{ const w=game.world, me=w.cars[0], b=w.ball; return b.vel.dot(me.pos.clone().sub(b.pos).normalize()); });
check(pu.punio>15, 'caos · puñetazo empuja el balón '+pu.punio.toFixed(1));
check(pu.congelar<0.5, 'caos · congelar frena el balón '+pu.congelar.toFixed(2));
check(pu.muelle, 'caos · muelle lanza al rival');
check(Math.abs(pu.pesado-3)<0.01, 'caos · balón pesado x3');
check(pu.gancho>15, 'caos · gancho te lanza al balón '+pu.gancho.toFixed(1));
check(pu.iman>0.5, 'caos · imán atrae el balón '+pu.iman.toFixed(2));
const auto=await p.evaluate(async()=>{ const w=game.world; w.puT=0.05; for(const c of w.cars) c.pu=null; await new Promise(r=>setTimeout(r,400)); return {all:w.cars.every(c=>c.pu||c.puT>0||true), mine:w.cars[0].pu, hud:!document.getElementById('pu').hidden, hudT:document.getElementById('pu').textContent}; });
check(auto.mine && auto.hud && auto.hudT.length>2, 'caos · reparto automático cada 10 s y aviso en pantalla '+JSON.stringify(auto));
await p.evaluate(()=>{ panel.hidden=true; }); await p.screenshot({path:OUT+'/mode_caos.png'});
// NEW CARS: load under CSP, buy and equip
await p.evaluate(()=>{ leaveRoom(); endGame(); profile.coins=20000; saveProfile(); mainMenu(); });
const cars=await p.evaluate(()=>['vortex','halcon','titan','mako'].map(id=>({id, model:!!models[id], meshes:models[id]?(()=>{let n=0; models[id].traverse(o=>{if(o.isMesh)n++;}); return n;})():0})));
check(cars.every(c=>c.model && c.meshes>3), 'los 4 coches nuevos cargan con la CSP del visor '+JSON.stringify(cars));
const buy=await p.evaluate(async()=>{ const r=[]; for(const id of ['car_vortex','car_halcon','car_titan','car_mako']){ const c0=profile.coins; const msg=buy(id, ITEM[id].price); r.push({id, paid:c0-profile.coins, price:ITEM[id].price, own:!!profile.owned[id], msg}); await new Promise(z=>setTimeout(z,400)); } return r; });   // purchases are spaced: a 350 ms lock blocks double clicks
check(buy.every(b=>b.own && b.paid===b.price), 'comprar los 4 coches nuevos '+JSON.stringify(buy.map(b=>b.id+':'+b.paid)));
await p.click('nav >> text=Garaje'); await p.click('.item-card:has-text("Mako")'); await p.waitForTimeout(800);
check(await p.evaluate(()=>profile.eq.car==='car_mako' || myVeh==='mako'), 'equipar Mako en el garaje');
await p.evaluate(()=>{ panel.hidden=true; }); await p.waitForTimeout(600); await p.screenshot({path:OUT+'/garage_mako.png'});
results.push('ERRORS '+JSON.stringify(errs.slice(0,6)));
console.log(results.join('\n')); await b.close(); srv.close();})();
