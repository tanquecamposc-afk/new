const { chromium } = require('playwright'); const fs=require('fs'),path=require('path'),http=require('http');
const PKG='/tmp/claude-0/threepkg/package';
const page='<!doctype html><html><head><meta charset=utf8></head><body>'+fs.readFileSync('/home/user/new/velocity-arena/web/index.html','utf8')+'</body></html>';
const port=8500+Math.floor(Math.random()*90); const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(page);}).listen(port);
const results=[]; const check=(ok,msg)=>{results.push((ok?'PASS ':'FAIL ')+msg);};
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']});const c=await b.newContext({viewport:{width:320,height:200}});
await c.route('https://cdn.jsdelivr.net/npm/three@0.147.0/**',r=>r.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:fs.readFileSync(path.join(PKG,r.request().url().split('three@0.147.0/')[1]))}));
await c.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
await c.addInitScript("localStorage.clear(); localStorage.setItem('va_preset','competitive')");
const p=await c.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto(`http://localhost:${port}/`); await p.waitForFunction(()=>typeof loadDone!=='undefined'&&loadDone,null,{timeout:120000});
const r=await p.evaluate((MODES_LIST)=>{
  const out={}; const rnd=mulberry(42);
  // P1: max-speed shots in 300 directions (normal and giant ball)
  for (const giant of [false,true]) { let worst=99, nan=0, over=0;
    for(let k=0;k<300;k++){ const w=new World(1,5); w.phase='play'; w.lastTouch=0; for(const c of w.cars) c.active=false; if(giant) setupMode(w,'gigante'); else setupMode(w,'futbol'); w.phase='play';
      const th=rnd()*Math.PI*2, ph=(rnd()-0.3)*Math.PI*0.9; const d=V(Math.cos(th)*Math.cos(ph), Math.sin(ph), Math.sin(th)*Math.cos(ph)); w.ball.pos.set((rnd()-0.5)*60, 2+rnd()*14, (rnd()-0.5)*70); w.ball.vel.copy(d).multiplyScalar(C.ballMax);
      for(let i=0;i<360 && w.phase==='play';i++){ w.step(DT); const b=w.ball; if(!isFinite(b.pos.x+b.pos.y+b.pos.z)) nan++; const pen=distV(b.pos)-b.r; if(pen<worst) worst=pen; if(b.vel.length()>C.ballMax+1e-6) over++; } }
    out[giant?'P1g':'P1']={worstPenetration:+worst.toFixed(3), nan, over}; }
  setupMode(new World(1,5),'futbol'); C.g=BASE_G;
  // P2: goal at max speed, straight and angled into the corner of the goal
  out.P2=[[0,0],[C.GW-1.2,0.2],[-(C.GW-1.2),-0.2]].map(([x,a])=>{ const w=new World(1,5); w.phase='play'; w.lastTouch=0; for(const c of w.cars) c.active=false; w.ball.pos.set(0,2.5,30); w.ball.vel.set(x,0.4,C.L+1-30).setLength(C.ballMax); let g=0,t=0; for(let i=0;i<240;i++){ w.step(DT); g+=w.events.filter(e=>e.type==='goal').length; if(g&&!t) t=i; } return {goals:g, score:w.score.join('-'), ticks:t}; });
  // P3: long bot match (10 simulated minutes, 3v3, skill mix), checking invariants every tick
  const w=new World(3,10); for(const c of w.cars) c.skill=0.4+rnd()*0.55; let nanT=0, ballOut=0, carOut=0, goalsEv=0, maxCarSpd=0, stuck=0; const t0=performance.now(); const still=new Array(6).fill(0);
  for(let i=0;i<120*600;i++){
    for(const c of w.cars) botControl(w,c,c.ctl); w.step(DT);
    for(const e of w.events) if(e.type==='goal') goalsEv++;
    const b=w.ball; if(!isFinite(b.pos.x+b.pos.y+b.pos.z+b.vel.x)) nanT++; if(distV(b.pos)<b.r-0.15) ballOut++;
    w.cars.forEach((c,k)=>{ if(!isFinite(c.pos.x+c.pos.y+c.pos.z)) nanT++; if(!c.demo && distV(c.pos)<-0.3) carOut++; if(!c.demo && w.phase==='play' && c._wasDemo!==true){ const sp=c.pos.distanceTo(c.ppos)/DT; if(sp>maxCarSpd) maxCarSpd=sp; } c._wasDemo=c.demo; if(!c.demo && w.phase==='play' && c.vel.length()<0.3) { still[k]++; if(still[k]===120*8) stuck++; } else still[k]=0; });
    if(w.phase==='end') break;
  }
  out.P3={simMin:+(w.time/60).toFixed(2), msPerTick:+((performance.now()-t0)/w.tick).toFixed(4), nanT, ballOut, carOut, goalsEv, score:w.score.join('-'), maxCarSpd, stuck8s:stuck, phase:w.phase, ot:w.ot};
  return out; });
check(r.P1.nan===0 && r.P1.worstPenetration>-0.2 && r.P1.over===0, 'balón a velocidad máxima en 300 direcciones: nunca atraviesa paredes/techo (peor penetración '+r.P1.worstPenetration+' m)');
check(r.P1g.nan===0 && r.P1g.worstPenetration>-0.2, 'balón gigante a velocidad máxima: tampoco atraviesa (peor '+r.P1g.worstPenetration+' m)');
check(r.P2.every(x=>x.goals===1), 'gol a velocidad máxima detectado una sola vez (centro y esquinas) '+JSON.stringify(r.P2));
check(r.P3.nanT===0 && r.P3.ballOut===0 && r.P3.carOut===0, '10 minutos 3v3 de bots: sin NaN, balón y coches siempre dentro '+JSON.stringify(r.P3));
check(r.P3.goalsEv===r.P3.score.split('-').reduce((a,b)=>+a+ +b,0), 'cada gol del marcador tiene exactamente un evento de gol ('+r.P3.goalsEv+' eventos, '+r.P3.score+')');
check(r.P3.maxCarSpd<=23*1.15, 'desplazamiento real de los coches por tick dentro del límite de 23 m/s (máx. '+r.P3.maxCarSpd.toFixed(1)+' m/s, incluye empujes de choques)');
check(r.P3.stuck8s===0, 'ningún coche se queda atascado 8 s seguidos ('+r.P3.stuck8s+')');
results.push('ERRORS '+JSON.stringify(errs.slice(0,6)));
console.log(results.join('\n')); await b.close(); srv.close(); process.exit(0);})();
