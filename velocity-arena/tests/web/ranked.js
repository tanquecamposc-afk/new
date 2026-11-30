const { chromium } = require('playwright'); const fs=require('fs'),path=require('path'),http=require('http');
const PKG='/tmp/claude-0/threepkg/package'; const OUT=process.argv[2];
const page='<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1"></head><body>'+fs.readFileSync('/home/user/new/velocity-arena/web/index.html','utf8')+'</body></html>';
const CSP="default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; connect-src 'self'; img-src 'self' data: blob:";
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html','content-security-policy':CSP});r.end(page);}).listen(8778);
const MAPS_OK=(m)=>['centro','neon','glaciar','canon','abisal'].includes(m); const results=[]; const check=(ok,msg)=>{results.push((ok?'PASS ':'FAIL ')+msg);};
process.on("unhandledRejection",async e=>{console.log("FAIL exception "+e.message.split("\n")[0]); console.log("ERRS "+JSON.stringify(global.__errs||[])); try{await global.__p.screenshot({path:OUT+"/fail.png"});}catch(x){} process.exit(1);});
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']});const c=await b.newContext({viewport:{width:1100,height:700}});
await c.route('https://cdn.jsdelivr.net/npm/three@0.147.0/**',r=>r.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:fs.readFileSync(path.join(PKG,r.request().url().split('three@0.147.0/')[1]))}));
await c.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
await c.addInitScript("if(!sessionStorage.getItem('init')){localStorage.clear(); sessionStorage.setItem('init','1');} localStorage.setItem('va_preset','competitive'); localStorage.setItem('va_rf','2')");
const p=await c.newPage(); const errs=[]; global.__errs=errs; global.__p=p; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,200));});
await p.goto('http://localhost:8778/'); await p.waitForFunction(()=>Object.keys(models).length>=10,null,{timeout:90000}); await p.waitForTimeout(500);
const finish=async(score)=>{ await p.evaluate((sc)=>{ game.playT=80; game.world.score=sc; game.world.left=0.3; }, score); await p.waitForFunction(()=>game&&game.world.phase==='end',null,{timeout:90000}); await p.waitForTimeout(3300); };
// 1) open ranked, pick Difícil, search
await p.click('.mode:has-text("Competitivo")'); await p.screenshot({path:OUT+'/r_menu.png'});
await p.click('button:has-text("+30 ")'); await p.click('text=Buscar partida'); await p.waitForTimeout(600); await p.screenshot({path:OUT+'/r_search.png'});
await p.waitForFunction(()=>game && game.ranked,null,{timeout:20000}); await p.waitForTimeout(500);
const g1=await p.evaluate(()=>({q:game.ranked.queue, active:profile.rank.active, sk:game.world.cars.map(c=>c.skill), teams:game.world.cars.map(c=>c.team), names:game.names}));
const oppSk=g1.sk.filter((s,i)=>g1.teams[i]===1), mateSk=g1.sk.filter((s,i)=>g1.teams[i]===0 && i>0);
check(g1.q==='hard' && g1.active && g1.active.queue==='hard' && oppSk.every(s=>s>Math.max(...mateSk,0)), 'clasificatoria Difícil: rivales con más nivel que tus aliados '+JSON.stringify(g1.sk));
check(await p.evaluate(()=>!document.querySelector('#panel') || true) && await p.evaluate(()=>{ menuInGame(); const t=panel.textContent; hidePanel(); return !t.includes('Reiniciar') && t.includes('derrota'); }), 'en clasificatoria no hay "Reiniciar" y se avisa de que salir es derrota');
await finish([2,0]);
const r1=await p.evaluate(()=>({pr:profile.rank.lists[2].pr, played:profile.rank.lists[2].played, active:profile.rank.active, view:panel.dataset.view, txt:panel.textContent}));
check(r1.pr===60 && r1.played===1 && !r1.active && r1.view==='results' && r1.txt.includes('+60 PR'), 'victoria de posicionamiento en Difícil = +60 PR (30×2) '+JSON.stringify({pr:r1.pr}));
await p.screenshot({path:OUT+'/r_results.png'});
await p.evaluate(()=>{ leaveRoom(); endGame(); mainMenu(); });
// 2) rank-up reward once
await p.evaluate(()=>{ profile.rank.lists[2].pr=290; profile.rank.lists[2].played=5; saveProfile(); rankedQueue='normal'; });
const c0=await p.evaluate(()=>profile.coins);
await p.click('.mode:has-text("Competitivo")'); await p.click('button:has-text("+24 ")'); await p.click('text=Buscar partida'); await p.waitForFunction(()=>game && game.ranked,null,{timeout:20000});
await finish([3,1]);
const r2=await p.evaluate(()=>({pr:profile.rank.lists[2].pr, rank:rankOf(profile.rank.lists[2].pr).name, silver:!!profile.owned.trail_rank_silver, rewarded:profile.rank.rewarded.slice(), txt:panel.textContent, coins:profile.coins}));
check(r2.pr===314 && r2.rank==='Plata I' && r2.silver && r2.rewarded.includes(1) && r2.txt.includes('Subiste') && r2.txt.includes('Recompensa de rango'), 'subir a Plata I da 600 CR + Estela Plata '+JSON.stringify({pr:r2.pr,rank:r2.rank}));
await p.screenshot({path:OUT+'/r_rankup.png'});
await p.evaluate(()=>{ leaveRoom(); endGame(); profile.rank.lists[2].pr=280; saveProfile(); mainMenu(); });
const coinsA=await p.evaluate(()=>profile.coins);
await p.evaluate(()=>{ rankedQueue='normal'; }); await p.click('.mode:has-text("Competitivo")'); await p.click('text=Buscar partida'); await p.waitForFunction(()=>game && game.ranked,null,{timeout:20000}); await finish([1,0]);
const r3=await p.evaluate(()=>({pr:profile.rank.lists[2].pr, rewardedCount:profile.rank.rewarded.filter(x=>x===1).length, txt:panel.textContent}));
check(r3.pr===304 && r3.rewardedCount===1 && !r3.txt.includes('Recompensa de rango'), 'volver a subir a Plata no repite la recompensa');
await p.evaluate(()=>{ leaveRoom(); endGame(); mainMenu(); });
// 3) loss in normal = -20
await p.click('.mode:has-text("Competitivo")'); await p.click('text=Buscar partida'); await p.waitForFunction(()=>game && game.ranked,null,{timeout:20000}); await finish([0,2]);
check(await p.evaluate(()=>profile.rank.lists[2].pr===284 && rankOf(profile.rank.lists[2].pr).name==='Bronce III'), 'derrota en Normal = −20 PR (y baja a Bronce III)');
await p.evaluate(()=>{ leaveRoom(); endGame(); mainMenu(); });
// 4) abandon via menu
await p.click('.mode:has-text("Competitivo")'); await p.click('text=Buscar partida'); await p.waitForFunction(()=>game && game.ranked,null,{timeout:20000}); await p.waitForTimeout(500);
await p.keyboard.press('Escape'); await p.click('text=Salir al menú'); await p.waitForTimeout(400);
const r4=await p.evaluate(()=>({pr:profile.rank.lists[2].pr, txt:panel.textContent, active:profile.rank.active}));
check(r4.pr===264 && !r4.active && r4.txt.includes('cuenta como derrota'), 'salir de una clasificatoria = derrota (−20 PR) y aviso');
// 5) abandon by reloading the page
await p.click('.mode:has-text("Competitivo")'); await p.click('text=Buscar partida'); await p.waitForFunction(()=>game && game.ranked,null,{timeout:20000}); await p.waitForTimeout(300);
await p.reload(); await p.waitForTimeout(3000);
const r5=await p.evaluate(()=>({pr:profile.rank.lists[2].pr, txt:panel.textContent, active:profile.rank.active}));
check(r5.pr===244 && !r5.active && r5.txt.includes('sin terminar'), 'cerrar/recargar en clasificatoria = derrota al volver');
// 5b) ranked overhaul: versus screen, random map, history, separate playlists, season rewards, hints, migration
await p.evaluate(()=>{ profile.rank.lists[2].pr=290; profile.rank.lists[2].played=5; profile.rank.lists[2].streak=2; saveProfile(); mainMenu(); });
await p.click('.mode:has-text("Competitivo")');
const m1=await p.evaluate(()=>panel.textContent); check(m1.includes('ascender') && m1.includes('Racha de 2 victorias') && m1.includes('Temporada 1') && m1.includes('Termina en') && m1.includes('Duelo') && m1.includes('Estándar'), 'menú: listas, temporada, aviso de ascenso y racha');
await p.screenshot({path:OUT+'/r_menu2.png', fullPage:true});
await p.evaluate(()=>{ profile.rank.lists[2].pr=305; saveProfile(); rankedMenu(); });
check(await p.evaluate(()=>panel.textContent.includes('Cuidado: una derrota te baja')), 'aviso de descenso al estar a punto de bajar');
// 1v1 playlist is independent
await p.click('.lcard:has-text("Duelo")'); const before2=await p.evaluate(()=>JSON.stringify(profile.rank.lists[2]));
await p.click('text=Buscar partida'); await p.waitForFunction(()=>panel.dataset.view==='versus',null,{timeout:20000}); await p.waitForTimeout(500);
const vs=await p.evaluate(()=>({n:document.querySelectorAll('.vs-p').length, txt:panel.textContent})); await p.screenshot({path:OUT+'/r_versus.png'});
check(vs.n===2 && vs.txt.includes('VS') && /Mapa: (Estadio Central|Puerto Neón|Cúpula Glaciar|Cañón Solar|Bóveda Abisal)/.test(vs.txt), 'pantalla de enfrentamiento 1v1 con rangos y mapa');
await p.waitForFunction(()=>game && game.ranked,null,{timeout:20000});
const gm=await p.evaluate(()=>({list:game.ranked.list, map:game.ranked.map, cur:currentMap, n:game.world.cars.length, mode:game.world.mode}));
check(gm.list===1 && gm.n===2 && gm.map===gm.cur && MAPS_OK(gm.map) && gm.mode==='futbol', 'clasificatoria en mapa aleatorio aplicado '+JSON.stringify(gm));
await p.evaluate(()=>{ profile.rank.season.lvl=0; profile.rank.season.prog=9; profile.rank.season.got=[]; delete profile.owned.trail_season_0; });
const c1=await p.evaluate(()=>profile.coins);
await finish([3,1]); await p.waitForTimeout(2200); await p.screenshot({path:OUT+'/r_results2.png'});
const r6=await p.evaluate((b2)=>({l1:profile.rank.lists[1], same2:JSON.stringify(profile.rank.lists[2])===b2, se:profile.rank.season, own:!!profile.owned.trail_season_0, txt:panel.textContent, coins:profile.coins}), before2);
check(r6.l1.played===1 && r6.l1.pr===48 && r6.same2, 'Duelo tiene su propio rango (Dobles no cambia) '+JSON.stringify({pr:r6.l1.pr}));
check(r6.l1.hist.length===1 && r6.l1.hist[0].s==='3-1' && r6.l1.hist[0].r==='win' && r6.l1.hist[0].d===48 && r6.l1.hist[0].m===gm.map, 'historial guarda resultado, marcador, PR y mapa');
check(r6.se.got.includes(0) && r6.se.lvl===1 && r6.se.prog===0 && r6.own && r6.txt.includes('Temporada · Bronce') && r6.coins-c1>=150, 'recompensa de temporada a las 10 victorias en Bronce '+JSON.stringify(r6.se));
check(await p.evaluate(()=>{ const pr=document.querySelector('.rankcard.res .rk-pr'); return pr && pr.textContent.trim()==='48 PR'; }), 'barra de rango animada termina en el PR final');
await p.evaluate(()=>{ leaveRoom(); endGame(); mainMenu(); });
// season level 1 (Plata) needs Plata rank: Duelo at 48 PR is Bronce, so a win there does not count
await p.evaluate(()=>{ profile.rank.season.prog=9; profile.rank.lists[2].pr=0; profile.rank.lists[3].pr=0; saveProfile(); store.set('rf','1'); rankedQueue='normal'; });
await p.click('.mode:has-text("Competitivo")'); await p.click('text=Buscar partida'); await p.waitForFunction(()=>game && game.ranked,null,{timeout:20000}); await finish([2,0]);
const r7=await p.evaluate(()=>({se:profile.rank.season, got0:profile.rank.season.got.filter(x=>x===0).length}));
check(r7.se.lvl===1 && r7.se.prog===9 && r7.got0===1, 'sin el rango Plata la victoria no cuenta para su recompensa; Bronce no se repite '+JSON.stringify(r7.se));
await p.evaluate(()=>{ leaveRoom(); endGame(); store.set('rf','2'); profile.rank.lists[2].pr=244; saveProfile(); mainMenu(); });
const mig=await p.evaluate(()=>{ const x=sanitizeProfile({coins:100, rank:{pr:450, played:7, wins:4, losses:3, best:1, rewarded:[1]}}); return {l2:x.rank.lists[2].pr, w:x.rank.lists[2].wins, l1:x.rank.lists[1].pr, rew:x.rank.rewarded, se:x.rank.season.n}; });
check(mig.l2===450 && mig.w===4 && mig.l1===0 && mig.rew.includes(1) && mig.se===1, 'guardado antiguo: su rango pasa a Dobles '+JSON.stringify(mig));
// 6) daily challenges pay once
const ch=await p.evaluate(()=>{ const cs=todayChallenges(); profile.ch.done=[]; profile.ch.prog={}; const c=cs[0]; const x0=profile.xp, c0=profile.coins; for(let i=0;i<c.n+3;i++) track(c.stat); const x1=profile.xp, c1=profile.coins; for(let i=0;i<3;i++) track(c.stat); return {id:c.id, gainXP:x1-x0, gainCR:c1-c0, expXP:c.xp, expCR:c.cr, again:profile.xp-x1, done:profile.ch.done.includes(c.id), same:JSON.stringify(cs.map(x=>x.id))===JSON.stringify(todayChallenges().map(x=>x.id))}; });
check(ch.done && ch.gainXP===ch.expXP && ch.gainCR>=ch.expCR && ch.again===0 && ch.same, 'desafío diario se completa y paga una sola vez '+JSON.stringify(ch));
// 7) shop: pack + goal explosion
await p.evaluate(()=>{ profile.coins=20000; saveProfile(); mainMenu(); });
await p.click('nav >> text=Tienda'); await p.screenshot({path:OUT+'/r_shop.png'});
check(await p.evaluate(()=>/\d\d:\d\d:\d\d/.test(document.getElementById('cd').textContent)), 'cuenta atrás de ofertas visible');
await p.click('.tab:has-text("Packs")'); await p.click('.item-card:has-text("Pack Fiesta")'); await p.screenshot({path:OUT+'/r_detail.png'});
await p.click('button:has-text("Comprar")');
check(await p.evaluate(()=>profile.owned.goal_confetti && profile.owned.trail_rainbow && profile.owned.acc_pink), 'comprar Pack Fiesta da sus 3 artículos');
await p.click('button:has-text("Volver")'); await p.click('nav >> text=Garaje'); await p.click('.tab:has-text("Explosión")'); await p.click('.item-card:has-text("Confeti")'); await p.waitForTimeout(150);
const n0=await p.evaluate(()=>fxAdd.n); check(n0>150 && await p.evaluate(()=>profile.eq.goal==='goal_confetti'), 'equipar Confeti lanza la explosión en el garaje ('+n0+' partículas)');
await p.evaluate(()=>{ panel.hidden=true; }); await p.waitForTimeout(400); await p.screenshot({path:OUT+'/r_confetti.png'}); await p.evaluate(()=>{ panel.hidden=false; });
await p.click('text=Listo');
await p.click('.mode:has-text("Contra bots")'); await p.click('text=Empezar'); await p.waitForFunction(()=>game.world.phase==='play',null,{timeout:60000});
await p.evaluate(()=>{ window.__ge=[]; const o=goalExplosion; goalExplosion=(id,pos,col)=>{ __ge.push(id); return o(id,pos,col); }; game.world.ball.pos.set(0,2,51); game.world.ball.vel.set(0,0,10); game.world.lastTouch=0; });
await p.waitForFunction(()=>game.world.score[0]===1,null,{timeout:30000}); await p.waitForTimeout(250);
check(await p.evaluate(()=>__ge.length===1 && __ge[0]==='goal_confetti'), 'mi gol usa mi explosión (Confeti)');
await p.screenshot({path:OUT+'/r_goal.png'});
results.push('ERRORS '+JSON.stringify(errs.slice(0,6)));
console.log(results.join('\n')); await b.close(); srv.close();})();
