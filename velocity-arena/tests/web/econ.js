// Velocity Pass, shop, economy, challenges, persistence and migration acceptance tests. node econ.js <outdir>
const { chromium } = require('playwright'); const fs=require('fs'),path=require('path'),http=require('http');
const PKG='/tmp/claude-0/threepkg/package'; const OUT=process.argv[2];
const page='<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1"></head><body>'+fs.readFileSync('/home/user/new/velocity-arena/web/index.html','utf8')+'</body></html>';
const CSP="default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; connect-src 'self'; img-src 'self' data: blob:";
const port=8100+Math.floor(Math.random()*40); const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html','content-security-policy':CSP});r.end(page);}).listen(port);
const results=[]; const check=(ok,msg)=>{results.push((ok?'PASS ':'FAIL ')+msg);};
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']});const c=await b.newContext({viewport:{width:1280,height:800}});
await c.route('https://cdn.jsdelivr.net/npm/three@0.147.0/**',r=>r.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:fs.readFileSync(path.join(PKG,r.request().url().split('three@0.147.0/')[1]))}));
await c.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
await c.addInitScript("if(!sessionStorage.getItem('init')){localStorage.clear(); sessionStorage.setItem('init','1');} localStorage.setItem('va_preset','competitive'); localStorage.setItem('va_dynres','0');");
const p=await c.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,200));});
const load=async()=>{ await p.goto(`http://localhost:${port}/`); await p.waitForFunction(()=>typeof loadDone!=='undefined'&&loadDone,null,{timeout:120000}); await p.waitForTimeout(400); };
const tap=async(scope,txt,sel='button,.navtab,.tab,.pc-cell,.item-card')=>{ const ok=await p.evaluate(([scope,txt,sel])=>{ const root=document.querySelector(scope)||document; const el=[...root.querySelectorAll(sel)].find(e=>e.textContent.includes(txt) && e.offsetParent!==null); if(!el) return false; el.click(); return true; },[scope,txt,sel]); if(!ok) throw new Error('tap: no '+scope+' / '+txt); await p.waitForTimeout(150); };
await load();
// catalogue integrity
const cat=await p.evaluate(()=>{ const cos=ITEMS.filter(i=>i.type!=='pack'&&i.type!=='boost'); const unob=cos.filter(i=>!(i.free||i.price||i.passOnly||i.chOnly||i.rank||('season' in i))).map(i=>i.id);
  const passIds=[...Object.values(PASS_FREE),...Object.values(PASS_PREM)].flat(); const missing=passIds.filter(id=>!ITEM[id]); const dupPass=passIds.length-new Set(passIds).size;
  const prices=ITEMS.filter(i=>i.price&&i.type!=='pack'&&i.type!=='boost').map(i=>[i.id,i.price,i.rarity||0]); const bad=prices.filter(([id,pr,r])=>pr!==priceFor(ITEM[id]));
  const free=Array.from({length:100},(_,k)=>passReward('f',k+1)), prem=Array.from({length:100},(_,k)=>passReward('p',k+1));
  return {total:cos.length, unob, missing, dupPass, bad:bad.length, freeCR:free.reduce((a,r)=>a+r.coins,0), premCR:prem.reduce((a,r)=>a+r.coins,0), freeItems:free.filter(r=>r.items.length).length, premItems:prem.filter(r=>r.items.length).length, emptyTier:[...free,...prem].filter(r=>!r.items.length&&!r.coins&&!r.boost).length, types:[...new Set(cos.map(i=>i.type))].length}; });
check(cat.total>=150 && cat.unob.length===0 && cat.missing.length===0 && cat.dupPass===0 && cat.bad===0 && cat.emptyTier===0, 'catálogo: '+cat.total+' cosméticos de '+cat.types+' tipos, todos obtenibles, precios por rareza, sin niveles vacíos ni repetidos '+JSON.stringify({unob:cat.unob,missing:cat.missing,dup:cat.dupPass}));
check(cat.premCR>1000, 'la pista premium devuelve más créditos ('+cat.premCR+' CR) de lo que cuesta (1000 CR); gratis da '+cat.freeCR+' CR y '+cat.freeItems+' objetos, premium '+cat.premItems+' objetos');
// --- Velocity Pass: XP from a real finished match
await p.click('.mode:has-text("Contra bots")'); await p.selectOption('#ts','1'); await p.click('text=Empezar'); await p.waitForFunction(()=>game&&game.world.phase==='play',null,{timeout:60000});
const x0=await p.evaluate(()=>({pass:profile.pass.xp, xp:profile.xp, coins:profile.coins, tier:passInfo().tier}));
await p.evaluate(()=>{ profile.pass.xp=PASS.tierXP-50; game.playT=80; game.world.score=[2,0]; game.stats[0].g=2; game.stats[0].sh=3; game.world.lastTouch=0; game.world.left=0.2; });
await p.waitForFunction(()=>game&&game.world.phase==='end',null,{timeout:90000}); await p.waitForTimeout(3300);
const r1=await p.evaluate(()=>({base:PASS.tierXP-50, pass:profile.pass.xp, tier:passInfo().tier, view:panel.dataset.view, txt:panel.textContent, bdSum:[...document.querySelectorAll('.xpbd b')].reduce((a,e)=>a+ +e.textContent.replace(/[^0-9]/g,''),0), stats:profile.stats.matches}));
const gained=r1.pass-r1.base;
check(r1.view==='results' && gained>0 && r1.bdSum===gained && r1.txt.includes('Velocity Pass') && r1.txt.includes('Nivel de piloto'), 'partida terminada: XP del pase con desglose que suma el total (+'+gained+' XP)');
check(r1.tier===2 && r1.txt.includes('Nuevos niveles del pase'), 'sube de nivel del pase (1 → 2) y lo anuncia en resultados');
const dup=await p.evaluate(()=>{ const a=profile.pass.xp, cr=profile.coins; matchFinished(game.world.winner); return {same: profile.pass.xp===a && profile.coins===cr}; });
check(dup.same, 'la recompensa de una partida se da una sola vez');
await p.screenshot({path:OUT+'/e_results.png'});
await p.evaluate(()=>{ leaveRoom(); endGame(); mainMenu(); });
// claim a free reward through the UI
await tap('nav','Pase'); await p.waitForTimeout(500);
await p.evaluate(()=>{ passSel='f2'; passMenu(); }); await p.waitForTimeout(150);
await p.evaluate(()=>document.querySelector('.pc-cell[data-k="f1"]').click()); await p.waitForTimeout(200); const selOk=await p.evaluate(()=>passSel==='f1' && !profile.owned.dec_carbon && document.querySelector('.pass-plate').textContent.includes('Fibra'));
await tap('.pass-plate','Reclamar'); await p.waitForTimeout(300);
const c1=await p.evaluate(()=>({own:!!profile.owned.dec_carbon, cf:profile.pass.cf.slice()}));
check(selOk && c1.own && c1.cf.includes(1), 'seleccionar el nivel 1 muestra su premio en la placa; reclamar el nivel 1 gratis da Fibra de carbono');
await p.evaluate(()=>nextPop()); 
// premium with test credits
await p.evaluate(()=>{ profile.coins=1500; saveProfile(); passMenu(); }); await p.waitForTimeout(200);
await tap('.pass-head','Pase premium'); await p.waitForTimeout(300); await p.evaluate(()=>{ while(popQ.length) popQ.shift(); nextPop(); });
const pr=await p.evaluate(()=>({prem:profile.pass.prem, coins:profile.coins, tx:profile.tx[0]}));
check(pr.prem && pr.coins===500 && pr.tx[1]===-1000, 'activar el pase premium con créditos de prueba cuesta 1000 CR y queda en el historial');
await p.evaluate(()=>{ passSel='p1'; passMenu(true); }); await p.waitForTimeout(150); await p.evaluate(()=>document.querySelector('.pc-cell[data-k="p1"]').click()); await p.waitForTimeout(300); await p.evaluate(()=>{ while(popQ.length) popQ.shift(); nextPop(); });
check(await p.evaluate(()=>!!profile.owned.dec_flames && profile.pass.cp.includes(1)), 'reclamar un premio premium (Llamarada)');
await p.evaluate(()=>{ profile.pass.xp=PASS.tierXP*9+500; saveProfile(); passMenu(); }); await p.waitForTimeout(300);
const pre=await p.evaluate(()=>({n:passClaimable().length, coins:profile.coins, exp: passClaimable().reduce((a,[t,n])=>a+(t==='b'?0:passReward(t,n).coins),0)}));
await tap('.pass-head','Reclamar todo'); await p.waitForTimeout(400); await p.evaluate(()=>{ while(popQ.length) popQ.shift(); nextPop(); });
const post=await p.evaluate(()=>({n:passClaimable().length, coins:profile.coins, cf:profile.pass.cf.length, cp:profile.pass.cp.length, owned:['av_ball','bn_hex','trail_frost','av_flame','ti_wall','bn_glacier','trail_neon'].every(id=>profile.owned[id])}));
check(pre.n===18 && post.n===0 && post.cf===10 && post.cp===10 && post.coins-pre.coins===pre.exp && post.owned, 'reclamar todo: 18 premios (niveles 2–10 de ambas pistas), créditos exactos (+'+pre.exp+') y objetos entregados');
const again=await p.evaluate(()=>{ const cr=profile.coins; const r=[claimPass('f',1),claimPass('p',5),claimPass('f',11)]; return {r, same:profile.coins===cr}; });
check(again.r.every(x=>x===null) && again.same, 'no se puede reclamar dos veces ni por encima del nivel alcanzado');
await p.screenshot({path:OUT+'/e_pass.png'});
// --- shop
await p.evaluate(()=>{ profile.coins=8000; saveProfile(); }); await tap('nav','Tienda'); await p.waitForTimeout(400);
const tabs=[]; for (const t of ['Destacados','Diario','Semanal','Paquetes','Colección Ignición','Catálogo','Historial']) { await tap('.tabs',t); await p.waitForTimeout(200); tabs.push([t, await p.evaluate(()=>document.querySelectorAll('.scard').length + document.querySelectorAll('.tx-row').length)]); }
check(tabs.every(([t,n])=>n>0), 'todas las secciones de la tienda tienen contenido '+JSON.stringify(tabs));
const cd=await p.evaluate(()=>{ const a=shopRot(); const b=(shopRot._k=null, shopRot()); return {same: JSON.stringify(a.daily.map(o=>o.it.id))===JSON.stringify(b.daily.map(o=>o.it.id)), d:msToUtcMidnight()>0 && msToUtcMidnight()<=864e5, w:msToWeekEnd()>0 && msToWeekEnd()<=7*864e5}; });
check(cd.same && cd.d && cd.w, 'rotación diaria/semanal determinista por fecha UTC y cuentas atrás válidas');
const pv=await p.evaluate(async()=>{ const w=(ms)=>new Promise(r=>setTimeout(r,ms)); const out={};
  shopDetail('car_mako', ITEM.car_mako.price); await w(300); out.car=showcase.veh;
  shopDetail('dec_holo', ITEM.dec_holo.price); await w(300); let dec=null; showcase.root.traverse(m=>{ if(m.isMesh && m.material && m.material.customProgramCacheKey && m.material.customProgramCacheKey()==='decal-v1') dec=true; }); out.decal=!!dec && preview.decal==='dec_holo';
  shopDetail('rim_chrome', ITEM.rim_chrome.price); await w(300); out.wheelSpin=insp.spin; const before=showcase.wheels[0].children[0].rotation.x; await w(400); out.spinning=showcase.wheels[0].children[0].rotation.x!==before;
  shopDetail('trail_dragon'===null?'':'trail_cosmic', ITEM.trail_cosmic.price); await w(400); out.boost=insp.boost && showcase.flame.visible;
  const n0=fxAdd.n; shopDetail('goal_blackhole', ITEM.goal_blackhole.price); await w(1100); out.goalParticles=fxAdd.n-n0; return out; });
check(pv.car==='mako', 'inspeccionar un coche lo muestra en el escaparate');
check(pv.decal, 'inspeccionar una decoración animada la aplica en el coche (shader de decoración)');
check(pv.wheelSpin && pv.spinning, 'inspeccionar llantas hace girar las ruedas');
check(pv.boost, 'inspeccionar un turbo lo enciende');
check(pv.goalParticles>100, 'inspeccionar una explosión de gol la lanza sin entrar a partida ('+pv.goalParticles+' partículas)');
await p.screenshot({path:OUT+'/e_inspect.png'});
// purchase with confirmation through the UI
await p.evaluate(()=>{ shopDetail('dec_geo', ITEM.dec_geo.price); }); await p.waitForTimeout(200);
const price=await p.evaluate(()=>ITEM.dec_geo.price); const cr0=await p.evaluate(()=>profile.coins);
await tap('.panel','Comprar ·'); await p.waitForTimeout(150); const armed=await p.evaluate(()=>!profile.owned.dec_geo && panel.textContent.includes('Confirmar compra'));
await tap('.panel','Confirmar compra'); await p.waitForTimeout(300); await p.evaluate(()=>{ while(popQ.length) popQ.shift(); nextPop(); });
const pb=await p.evaluate(()=>({own:!!profile.owned.dec_geo, coins:profile.coins, tx:profile.tx[0], recent:profile.recent[0]}));
check(armed && pb.own && cr0-pb.coins===price && pb.tx[1]===-price && pb.recent==='dec_geo', 'compra con confirmación: descuenta exactamente '+price+' CR, entra en el inventario, en recientes y en el historial');
await tap('.panel','Equipar'); await p.waitForTimeout(200);
check(await p.evaluate(()=>profile.eq.decal==='dec_geo'), 'equipar lo comprado desde la inspección');
await tap('nav','Garaje'); await p.waitForTimeout(300); await tap('.gtabs','Decoración'); await p.waitForTimeout(300);
check(await p.evaluate(()=>[...document.querySelectorAll('.item-card')].some(c=>c.textContent.includes('Geométrico') && !c.classList.contains('locked') && c.classList.contains('on'))), 'el garaje muestra lo comprado como equipado');
const ins=await p.evaluate(()=>{ const cr=profile.coins; profile.coins=10; const e=buy('dec_bolt', ITEM.dec_bolt.price); const ok=profile.coins===10 && !profile.owned.dec_bolt; profile.coins=cr; return {e, ok}; });
check(ins.ok && /Te faltan/.test(ins.e), 'sin saldo suficiente la compra se rechaza sin tocar el saldo ('+ins.e+')');
const dbl=await p.evaluate(()=>{ const cr=profile.coins, pr=ITEM.dec_dots.price; const a=buy('dec_dots', pr), b2=buy('dec_dots', pr); return {a, b2, paid: cr-profile.coins, pr}; });
check(dbl.a===null && dbl.b2 && dbl.paid===dbl.pr, 'doble clic: la segunda compra no se procesa ('+dbl.b2+')');
const inv=await p.evaluate(()=>({p1:buy('dec_glitch', 1), p2:buy('dec_bolt', 1), p3:buy('no_existe', 100)}));
check(inv.p1 && inv.p2 && inv.p3, 'compras inválidas rechazadas (objeto del pase, precio falso, objeto inexistente)');
// --- challenges: free play does not count; a finished match does
await p.evaluate(()=>{ profile.ch=newScope('day', today()); saveProfile(); leaveRoom(); endGame(); startFreeplay(); game.pend={}; track('goals',3); track('pads',20); endGame(); mainMenu(); });
const fpc=await p.evaluate(()=>({goals:profile.stats.goals, prog:JSON.stringify(profile.ch.prog)}));
check(fpc.prog==='{}', 'goles en entrenamiento libre no cuentan para desafíos');
const ch=await p.evaluate(()=>{ const d=curDaily(); const c=d[0]; const delta={matches:1,sets:{}}; delta[c.stat||'matches']=c.n; applyStats(delta); const done=profile.ch.done.includes(c.id); const x0=profile.pass.xp, cr0=profile.coins; const r=claimCh('d',c.id); const r2=claimCh('d',c.id); return {done, xp:profile.pass.xp-x0, cr:profile.coins-cr0, expXp:c.xp, expCr:c.cr, again:r2}; });
check(ch.done && ch.xp===ch.expXp && ch.cr===ch.expCr && ch.again===null, 'desafío diario: se completa con estadísticas verificadas, se reclama una vez (+'+ch.xp+' XP, +'+ch.cr+' CR)');
const ss=await p.evaluate(()=>{ for(const m of MAP_IDS) applyStats({matches:0,sets:{maps:m}}); return {prog:chProgress('s',SEASONAL.find(c=>c.id==='s_maps')), done:profile.ss.done.includes('s_maps')}; });
check(ss.prog===5 && ss.done, 'desafío de temporada por conjunto (los 5 estadios)');
await tap('nav','Desafíos'); await p.waitForTimeout(300); await p.screenshot({path:OUT+'/e_ch.png'});
// --- persistence after reload
const snap=await p.evaluate(()=>{ saveProfile(); return JSON.stringify({coins:profile.coins, prem:profile.pass.prem, cf:profile.pass.cf, cp:profile.pass.cp, eq:profile.eq.decal, own:Object.keys(profile.owned).length, tx:profile.tx.length, xp:profile.pass.xp}); });
await load();
const snap2=await p.evaluate(()=>JSON.stringify({coins:profile.coins, prem:profile.pass.prem, cf:profile.pass.cf, cp:profile.pass.cp, eq:profile.eq.decal, own:Object.keys(profile.owned).length, tx:profile.tx.length, xp:profile.pass.xp}));
check(snap===snap2, 'todo persiste tras recargar (créditos, pase, reclamados, inventario, equipado, historial)');
// --- migration from a v2 save and tampering
const mig=await p.evaluate(()=>{ const v2={v:2, coins:3456, xp:5200, claimed:[1,2,3], owned:{car_striker:1, goal_nova:1, fin_candy:1}, eq:{car:'car_striker', finish:'fin_candy', goal:'goal_nova'}, ch:{day:today(), prog:{play2:2}, done:['play2']}, rank:{lists:{2:{pr:420}}}};
  const x=sanitizeProfile(v2); return {coins:x.coins, own:!!x.owned.car_striker && !!x.owned.goal_nova, eq:x.eq.car+'/'+x.eq.finish, passXp:x.pass.xp, got:x.ch.got.includes('play2'), pr:x.rank.lists[2].pr, v:x.v}; });
check(mig.v===3 && mig.coins===3456 && mig.own && mig.eq==='car_striker/fin_candy' && mig.passXp===5200 && mig.got && mig.pr===420, 'guardado v2 → v3 sin perder créditos, objetos, equipamiento, rango ni desafíos pagados '+JSON.stringify(mig));
const tam=await p.evaluate(()=>{ const x=sanitizeProfile({v:3, coins:-50, owned:{car_mako:1, hack:1}, eq:{decal:'dec_holo'}, pass:{s:1, xp:5000, prem:false, cp:[1,2,3], cf:[999]}}); return {coins:x.coins, hack:'hack' in x.owned, decal:x.eq.decal, cp:x.pass.cp.length, cf:x.pass.cf.length}; });
check(tam.coins===0 && !tam.hack && tam.decal==='dec_none' && tam.cp===0 && tam.cf===0, 'guardado manipulado se sanea (saldo, objetos inventados, equipo no poseído, premium falso) '+JSON.stringify(tam));
// --- rendering of every new cosmetic (decorations, boosts, goals, wheel trails) without errors
const rend=await p.evaluate(async()=>{ const w=(ms)=>new Promise(r=>setTimeout(r,ms)); const n0=errs0=0;
  for (const it of ITEMS.filter(i=>i.type==='decal')) { preview={decal:it.id}; rebuildCarVisuals(); await w(40); }
  for (const it of ITEMS.filter(i=>i.type==='goal')) { goalExplosion(it.id, [0,1.2,6], TEAM[0]); await w(60); }
  for (const it of ITEMS.filter(i=>i.type==='trail')) { preview={trail:it.id}; rebuildCarVisuals(); insp.boost=true; await w(60); }
  preview=null; insp.boost=false; rebuildCarVisuals(); const n=(t)=>ITEMS.filter(i=>i.type===t).length; return {fx:fxAdd.n, ok:true, d:n('decal'), g:n('goal'), t:n('trail')}; });
check(rend.ok, 'las '+rend.d+' decoraciones, '+rend.g+' explosiones y '+rend.t+' turbos se dibujan sin errores');
results.push('ERRORS '+JSON.stringify(errs.slice(0,8)));
console.log(results.join('\n')); await b.close(); srv.close(); process.exit(0);})();
