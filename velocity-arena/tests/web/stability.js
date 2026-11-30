// Clock / state machine / restart / leak regression tests. node stability.js <outdir>
const { chromium } = require('playwright'); const fs=require('fs'),path=require('path'),http=require('http');
const PKG='/tmp/claude-0/threepkg/package'; const OUT=process.argv[2];
const page='<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1"></head><body>'+fs.readFileSync('/home/user/new/velocity-arena/web/index.html','utf8')+'</body></html>';
const CSP="default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; connect-src 'self'; img-src 'self' data: blob:";
const port=8700+Math.floor(Math.random()*90); const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html','content-security-policy':CSP});r.end(page);}).listen(port);
const results=[]; const check=(ok,msg)=>{results.push((ok?'PASS ':'FAIL ')+msg);};
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']});const c=await b.newContext({viewport:{width:480,height:300}});
await c.route('https://cdn.jsdelivr.net/npm/three@0.147.0/**',r=>r.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:fs.readFileSync(path.join(PKG,r.request().url().split('three@0.147.0/')[1]))}));
await c.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
await c.addInitScript("localStorage.clear(); localStorage.setItem('va_preset','competitive')");
const p=await c.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,200));});
await p.goto(`http://localhost:${port}/`); await p.waitForFunction(()=>typeof loadDone!=='undefined'&&loadDone,null,{timeout:120000});
// deterministic world-level tests
const r=await p.evaluate(()=>{
  const out={}; const run=(w,n,fn)=>{ const ev=[]; for(let i=0;i<n;i++){ if(fn) fn(w,i); w.step(DT); for(const e of w.events) ev.push(e.type); } return ev; };
  // A: countdown
  let w=new World(1,5); const p0=w.cars[0].pos.clone(); const hz=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z); let ev=run(w,359,(w)=>{ w.cars[0].ctl.t=1; w.cars[0].ctl.b=true; });
  out.A={phase359:w.phase, moved:+hz(w.cars[0].pos,p0).toFixed(4), boost:w.cars[0].boost}; ev=run(w,1); out.A.phase360=w.phase; out.A.go=ev.filter(x=>x==='go').length; zeroCtl(w.cars[0].ctl);
  // B: clock waits for touch, then 1 s per second
  ev=run(w,600,(w)=>zeroCtl(w.cars[0].ctl)); out.B={leftNoTouch:w.left}; w.lastTouch=0; run(w,600,(w)=>zeroCtl(w.cars[0].ctl)); out.B.leftAfter5s=+w.left.toFixed(6);
  // C: goal once, clock stopped during goal, kickoff resets touch
  w.ball.pos.set(0,2,C.L+4); w.ball.vel.set(0,0,5); const l0=w.left; ev=run(w,1100); out.C={goals:ev.filter(x=>x==='goal').length, score:w.score.slice(), leftDuringGoal:+(l0-w.left).toFixed(6), phase:w.phase, lastTouch:w.lastTouch};
  // D: tie at time up with ball grounded -> overtime once
  w=new World(1,5); w.phase='play'; w.lastTouch=0; w.left=0.5; w.ball.reset(); ev=run(w,90); out.D={ot:w.ot, otEvents:ev.filter(x=>x==='ot').length, phase:w.phase, left:w.left};
  run(w,400); w.lastTouch=0; run(w,240); out.D.otT=+w.otT.toFixed(3);
  w.ball.pos.set(0,2,-C.L-4); w.ball.vel.set(0,0,-5); ev=run(w,1200); out.D.end={phase:w.phase, winner:w.winner, ends:ev.filter(x=>x==='end').length, score:w.score.slice()};
  // E: zero-second rule
  w=new World(1,5); w.phase='play'; w.lastTouch=0; w.left=0.2; w.score=[1,0]; w.ball.pos.set(0,14,0); w.ball.vel.set(0,6,0); run(w,60);
  out.E={phaseAt0:w.phase, left:w.left, clock:clockText(w)}; let k=0; while(w.phase==='play' && k<2000){ w.step(DT); k++; } out.E.endPhase=w.phase; out.E.ballY=+w.ball.pos.y.toFixed(2); out.E.winner=w.winner;
  // F: tying goal at 0:00 -> straight to overtime kickoff
  w=new World(1,5); w.phase='play'; w.lastTouch=0; w.left=0; w.score=[0,1]; w.ball.pos.set(0,2,C.L+4); w.ball.vel.set(0,0,5); ev=[]; k=0; while(k<1400){ w.step(DT); for(const e of w.events) ev.push(e.type); k++; if(w.phase==='count' && ev.includes('ot')) break; }
  out.F={seq:ev.filter(x=>['goal','ot','count','end'].includes(x)).join(','), ot:w.ot, phase:w.phase, score:w.score.slice()};
  // G: clock text
  const cw={ot:false,left:0}; out.G=[299.2,240,239.99,59.01,0.4,0].map(l=>{cw.left=l; return clockText(cw,false);}); cw.ot=true; cw.otT=83.6; out.G.push(clockText(cw,false));
  // H: frame-rate independence: same inputs at 30/60/120/144 fps through the real accumulator logic
  const sim=(fps)=>{ const w=new World(1,5); w.phase='play'; w.lastTouch=0; w.cars[0].place(V(-10,0.17,-30), V(0,0,1)); w.cars[1].place(V(10,0.17,30), V(0,0,-1)); w.ball.reset(); let acc=0; const frame=1/fps; while(w.tick<360){ acc+=frame; while(acc>=DT && w.tick<360){ w.cars[0].ctl.t=1; w.cars[0].ctl.s=0.4; w.cars[0].ctl.b=w.tick<200; w.step(DT); acc-=DT; } } return {tick:w.tick, x:+w.cars[0].pos.x.toFixed(4), z:+w.cars[0].pos.z.toFixed(4), left:+w.left.toFixed(4)}; };
  out.H=[30,60,120,144].map(sim);
  return out;
});
const R=r;
check(R.A.phase359==='count' && R.A.phase360==='play' && R.A.go===1, 'cuenta atrás: 3,00 s exactos (360 ticks) y un solo «¡YA!» '+JSON.stringify(R.A));
check(R.A.moved<0.01, 'durante la cuenta atrás el coche no se mueve aunque acelere y use turbo (desplazamiento '+R.A.moved+' m)');
check(R.B.leftNoTouch===300 && Math.abs(R.B.leftAfter5s-295)<1e-6, 'el reloj espera al primer toque y luego baja exactamente 1 s por segundo '+JSON.stringify(R.B));
check(R.C.goals===1 && R.C.score[0]===1 && R.C.leftDuringGoal===0 && R.C.phase==='count' && R.C.lastTouch===-1, 'gol: cuenta una vez, el reloj no corre durante gol/repetición y vuelve el saque '+JSON.stringify(R.C));
check(R.D.ot && R.D.otEvents===1 && R.D.phase==='count' && R.D.left===0, 'empate al llegar a 0:00 con el balón en el suelo: prórroga una sola vez '+JSON.stringify({ot:R.D.ot,n:R.D.otEvents}));
check(Math.abs(R.D.otT-2)<0.01, 'el reloj de prórroga sube 1 s por segundo tras el toque (+'+R.D.otT+')');
check(R.D.end.phase==='end' && R.D.end.winner===1 && R.D.end.ends===1, 'gol en prórroga termina la partida una vez con el ganador correcto '+JSON.stringify(R.D.end));
check(R.E.phaseAt0==='play' && R.E.left===0 && R.E.clock==='0:00' && R.E.endPhase==='end' && R.E.ballY<2, 'regla de 0 segundos: sigue con el balón en el aire y termina al tocar el suelo '+JSON.stringify(R.E));
check(/goal/.test(R.F.seq) && R.F.ot && R.F.phase==='count' && !/end/.test(R.F.seq), 'gol del empate a 0:00: tras la repetición va directo a la prórroga (sin saque normal) '+JSON.stringify(R.F));
check(JSON.stringify(R.G)===JSON.stringify(["5:00","4:00","4:00","1:00","0:01","0:00","+1:23"]), 'texto del reloj '+JSON.stringify(R.G));
const h0=R.H[0]; check(R.H.every(x=>x.tick===h0.tick && x.x===h0.x && x.z===h0.z && x.left===h0.left), 'misma física y mismo reloj a 30, 60, 120 y 144 FPS '+JSON.stringify(R.H));
// I: real loop: the HUD clock matches the world clock while playing
await p.click('.mode:has-text("Contra bots")'); await p.selectOption('#ts','1'); await p.click('text=Empezar'); await p.waitForFunction(()=>game&&game.world.phase==='play',null,{timeout:60000});
await p.evaluate(()=>{ game.world.lastTouch=0; }); await p.waitForTimeout(2500);
const hud=await p.evaluate(()=>({hud:document.getElementById('clock').textContent, txt:clockText(game.world,false)}));
check(hud.hud===hud.txt, 'el reloj de la pantalla coincide con el del juego '+JSON.stringify(hud));
// I2: local match pauses with the menu open, resumes when closed
const pz=await p.evaluate(async()=>{ const w=game.world, t0=w.time; menuInGame(); await new Promise(r=>setTimeout(r,1200)); const t1=w.time, title=panel.querySelector('h2').textContent; hidePanel(); await new Promise(r=>setTimeout(r,1200)); return {paused:+(t1-t0).toFixed(3), resumed:+(w.time-t1).toFixed(3), title}; });
check(pz.paused===0 && pz.resumed>0.2 && pz.title.includes('pausa'), 'partida local: se pausa con el menú abierto y sigue al cerrarlo '+JSON.stringify(pz));
// J: restart resets everything
await p.evaluate(()=>{ game.world.left=100; game.world.score=[2,1]; game.world.ot=true; }); await p.keyboard.press('Escape'); await p.click('text=Reiniciar partida'); await p.waitForTimeout(300);
const rs=await p.evaluate(()=>({left:game.world.left, score:game.world.score, ot:game.world.ot, phase:game.world.phase, cars:carVis.length, balls:scene.children.filter(o=>o===ballMesh).length}));
check(rs.left===300 && rs.score.join()==='0,0' && !rs.ot && rs.phase==='count' && rs.cars===2 && rs.balls===1, 'reiniciar: reloj, marcador, prórroga y fase a cero, sin coches ni balones duplicados '+JSON.stringify(rs));
// K: 25 match/menu cycles: no growth of GPU resources or scene objects
const mem=await p.evaluate(async()=>{ const snap=()=>({geo:renderer.info.memory.geometries, tex:renderer.info.memory.textures, objs:(()=>{let n=0; scene.traverse(()=>n++); return n;})()});
  leaveRoom(); endGame(); for(const m of MAP_IDS){ applyArena(m); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); } newGame('offline', 3, 5, true, ['velocity_x','mako','titan','halcon','vortex','bastion']); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); endGame(); mainMenu(); await new Promise(r=>setTimeout(r,300)); const a=snap();
  const cyc=async()=>{ newGame('offline', 3, 5, true, ['velocity_x','mako','titan','halcon','vortex','bastion']); applyMatchSetup(); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); endGame(); mainMenu(); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); };
  for(let i=0;i<10;i++) await cyc(); const a10=snap(); for(let i=0;i<25;i++) await cyc();
  await new Promise(r=>setTimeout(r,300)); const b2=snap(); return {a:a10, first:a, b:b2}; });
check(mem.b.geo-mem.a.geo<=2 && mem.b.tex-mem.a.tex<=2 && mem.b.objs-mem.a.objs<=5, '25 partidas más (de la 10 a la 35): sin fugas de geometrías, texturas ni objetos '+JSON.stringify(mem));
results.push('ERRORS '+JSON.stringify(errs.slice(0,6)));
console.log(results.join('\n')); await b.close(); srv.close(); process.exit(0);})();
