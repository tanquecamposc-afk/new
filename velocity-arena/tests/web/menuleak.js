// Opens and closes the shop, item inspection, garage tabs and the pass many times; GPU resources must stay flat.
const { chromium } = require('playwright'); const fs=require('fs'),path=require('path'),http=require('http');
const PKG='/tmp/claude-0/threepkg/package';
const page='<!doctype html><html><head><meta charset=utf8></head><body>'+fs.readFileSync(process.env.HTML||'/home/user/new/velocity-arena/web/index.html','utf8')+'</body></html>';
const port=8500+Math.floor(Math.random()*90); const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(page);}).listen(port);
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--enable-precise-memory-info','--js-flags=--expose-gc']});const c=await b.newContext({viewport:{width:640,height:400}});
await c.route('https://cdn.jsdelivr.net/npm/three@0.147.0/**',r=>r.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:fs.readFileSync(path.join(PKG,r.request().url().split('three@0.147.0/')[1]))}));
await c.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
await c.addInitScript("localStorage.setItem('va_preset','competitive');");
const p=await c.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto(`http://localhost:${port}/`); await p.waitForFunction(()=>typeof loadDone!=='undefined'&&loadDone,null,{timeout:120000}); await p.waitForTimeout(500);
// A leak = a geometry still uploaded to the GPU that nothing on screen or in the shared models uses any more.
// (The raw counter also grows while the orbiting menu camera brings new stadium pieces into view for the first time.)
await p.evaluate(()=>{ window.__up=new Set(); const ED=THREE.EventDispatcher.prototype, oAdd=ED.addEventListener, oRem=ED.removeEventListener;
  ED.addEventListener=function(t,f){ if(t==='dispose' && this.isBufferGeometry) __up.add(this); return oAdd.call(this,t,f); };
  ED.removeEventListener=function(t,f){ if(t==='dispose' && this.isBufferGeometry) __up.delete(this); return oRem.call(this,t,f); }; });
const snap=()=>p.evaluate(()=>{ if(window.gc) gc(); const m=renderer.info.memory; const keep=new Set(); for (const sc of [scene, thumbScene].filter(Boolean)) sc.traverse(o=>{ if(o.geometry) keep.add(o.geometry); }); for (const mo of Object.values(models)) mo.traverse(o=>{ if(o.geometry) keep.add(o.geometry); });
  return {geo:m.geometries, orphanGeo:[...__up].filter(g=>!keep.has(g)).length, tex:m.textures, prog:renderer.info.programs.length, heap:Math.round(performance.memory.usedJSHeapSize/1e5)/10, dom:document.getElementsByTagName('*').length}; });
const cycle=()=>p.evaluate(async()=>{ const w=(ms)=>new Promise(r=>setTimeout(r,ms));
  const ids=['car_mako','dec_holo','dec_lava','rim_chrome','trail_cosmic','goal_blackhole','tt_fire','bn_aurora'];
  shopMenu(); await w(120); for (const id of ids) { const it=ITEM[id]; shopDetail(id, it.price||1); await w(120); }
  shopMenu(); await w(60); garageMenu(); for (const t of GARAGE_TABS) { garageTab=t; garageMenu(); await w(80); }
  passSel=null; passMenu(); await w(150); passSel='p70'; passMenu(true); await w(150); preview=null; insp.on=false; mainMenu(); await w(150); });
const s0=await snap(); await cycle(); const s1=await snap(); for(let i=0;i<8;i++) await cycle(); const s9=await snap();
console.log('start', JSON.stringify(s0)); console.log('after 1 cycle', JSON.stringify(s1)); console.log('after 9 cycles', JSON.stringify(s9));
console.log(s9.orphanGeo<=s1.orphanGeo+1 && (s9.tex-s1.tex)<=2 && (s9.prog-s1.prog)<=1 && (s9.dom-s1.dom)<=5 ? 'PASS sin fugas al abrir/cerrar tienda, inspección, garaje y pase (geometrías huérfanas '+s1.orphanGeo+' → '+s9.orphanGeo+')' : 'FAIL recursos crecen');
console.log('ERRORS', JSON.stringify(errs.slice(0,5)));
await b.close(); srv.close(); process.exit(0);})();
