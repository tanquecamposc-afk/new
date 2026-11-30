// Usage: node prof.js <out.json> <preset> <seconds> [teamSize] [label]
const { chromium } = require('playwright'); const fs=require('fs'),path=require('path'),http=require('http');
const PKG='/tmp/claude-0/threepkg/package'; const [OUT,PRESET='high',SECS='45',TS='3',LABEL=''] = process.argv.slice(2);
const HTML=process.env.HTML||'/home/user/new/velocity-arena/web/index.html';
const page='<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1"></head><body>'+fs.readFileSync(HTML,'utf8')+'</body></html>';
const CSP="default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; connect-src 'self'; img-src 'self' data: blob:";
const port=8800+Math.floor(Math.random()*150);
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html','content-security-policy':CSP});r.end(page);}).listen(port);
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--enable-precise-memory-info','--js-flags=--expose-gc']});
const c=await b.newContext({viewport:{width:+(process.env.VW||480),height:+(process.env.VH||270)}});
await c.route('https://cdn.jsdelivr.net/npm/three@0.147.0/**',r=>r.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:fs.readFileSync(path.join(PKG,r.request().url().split('three@0.147.0/')[1]))}));
await c.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
await c.addInitScript(`localStorage.clear(); localStorage.setItem('va_preset','${PRESET}'); localStorage.setItem('va_dynres','0'); localStorage.setItem('va_mpsel','centro'); localStorage.setItem('va_gm','futbol');`);
const p=await c.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.type()+': '+m.text().slice(0,160));});
const t0=Date.now(); await p.goto(`http://localhost:${port}/`); await p.waitForFunction(()=>typeof loadDone!=='undefined'&&loadDone,null,{timeout:120000}); const loadMs=Date.now()-t0;
const cdp=await c.newCDPSession(p); await cdp.send('Performance.enable');
await p.click('.mode:has-text("Contra bots")'); await p.selectOption('#ts', TS); await p.selectOption('#mp','centro'); await p.click('text=Empezar');
await p.waitForFunction(()=>game && game.world.phase==='play',null,{timeout:60000});
await p.evaluate(()=>{ for(const c of game.world.cars) c.skill=0.7; game.myCar=-1; });   // all bots, camera follows car 0
const m0=(await cdp.send('Performance.getMetrics')).metrics; await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.startSampling',{samplingInterval:2048, includeObjectsCollectedByMajorGC:true, includeObjectsCollectedByMinorGC:true});
const res=await p.evaluate(async(secs)=>{
  renderer.info.autoReset=false; const oF=window.frame; const T={}; const wrap=(name)=>{ const o=window[name]; if(typeof o!=='function') return; T[name]=0; window[name]=function(...a){ const s=performance.now(); const r=o.apply(this,a); T[name]+=performance.now()-s; return r; }; };
  ['simTick','render','renderFrame','updateFx','drawLed','drawScoreboard','updateBoard','botControl','updateCamera','updateWeather'].forEach(wrap);
  let longN=0, longMs=0; try{ new PerformanceObserver(l=>{ for(const e of l.getEntries()){ longN++; longMs+=e.duration; } }).observe({entryTypes:['longtask']}); }catch(e){}
  const ft=[]; let last=performance.now(); const start=last; let alloc=0, prevHeap=performance.memory.usedJSHeapSize, heapStart=prevHeap, gcDrops=0, calls=0, tris=0, n=0, ticks0=game.world.tick, goals0=game.world.score[0]+game.world.score[1];
  const heapSamples=[];
  await new Promise(res=>{ const f=(now)=>{ ft.push(now-last); last=now; const hp=performance.memory.usedJSHeapSize; if(hp>=prevHeap) alloc+=hp-prevHeap; else gcDrops++; prevHeap=hp; calls+=renderer.info.render.calls; tris+=renderer.info.render.triangles; renderer.info.reset(); n++;
    if(n%60===0) heapSamples.push(+(hp/1048576).toFixed(1));
    if(now-start<secs*1000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  const dur=(performance.now()-start)/1000; const s=ft.slice(5).sort((a,b)=>a-b); const avg=s.reduce((a,b)=>a+b,0)/s.length;
  const pct=(q)=>s[Math.min(s.length-1,Math.floor(s.length*q))]; const low1=s.slice(Math.floor(s.length*0.99)); const low1avg=low1.reduce((a,b)=>a+b,0)/low1.length;
  const jitter=Math.sqrt(s.reduce((a,b)=>a+(b-avg)**2,0)/s.length);
  const per={}; for(const k in T) per[k]=+(T[k]/n).toFixed(3);
  return { frames:n, fps:+(1000/avg).toFixed(1), low1:+(1000/low1avg).toFixed(1), p50:+pct(0.5).toFixed(2), p99:+pct(0.99).toFixed(2), worst:+s[s.length-1].toFixed(1), jitterMs:+jitter.toFixed(2), over33:s.filter(x=>x>33.4).length,
    perFrameMs:per, simTicksPerSec:+((game.world.tick-ticks0)/dur).toFixed(1), allocMBs:+(alloc/1048576/dur).toFixed(2), gcDrops, heapStartMB:+(heapStart/1048576).toFixed(1), heapEndMB:+(prevHeap/1048576).toFixed(1), heapSamples,
    drawCalls:Math.round(calls/n), tris:Math.round(tris/n), longTasks:longN, longTaskMs:Math.round(longMs), goals:game.world.score[0]+game.world.score[1]-goals0, phase:game.world.phase, clock:game.world.left.toFixed(1) };
}, +SECS);
const m1=(await cdp.send('Performance.getMetrics')).metrics; const prof=(await cdp.send('HeapProfiler.stopSampling')).profile; const by={}; const walk=(n)=>{ const f=n.callFrame; const k=(f.functionName||'(anon)')+':'+f.lineNumber; by[k]=(by[k]||0)+n.selfSize; (n.children||[]).forEach(walk); }; walk(prof.head); res.allocTop=Object.entries(by).sort((a,b)=>b[1]-a[1]).slice(0,14).map(([k,v])=>k+' '+(v/1048576/ +SECS).toFixed(2)+'MB/s'); const g=(m,k)=>(m.find(x=>x.name===k)||{}).value||0;
res.scriptSecPerSec=+((g(m1,'ScriptDuration')-g(m0,'ScriptDuration'))/ +SECS).toFixed(3); res.taskSecPerSec=+((g(m1,'TaskDuration')-g(m0,'TaskDuration'))/ +SECS).toFixed(3);
res.layoutCount=g(m1,'LayoutCount')-g(m0,'LayoutCount'); res.styleRecalcs=g(m1,'RecalcStyleCount')-g(m0,'RecalcStyleCount');
res.loadMs=loadMs; res.preset=PRESET; res.label=LABEL; res.teamSize=+TS; res.errors=errs.slice(0,8);
fs.writeFileSync(OUT, JSON.stringify(res,null,1)); console.log(JSON.stringify(res));
await b.close(); srv.close(); process.exit(0);})();
