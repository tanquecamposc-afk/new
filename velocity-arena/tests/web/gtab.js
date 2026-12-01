// Garage: choosing a category on the far right keeps it visible after the panel is rebuilt (desktop and phone).
const { chromium, devices } = require('playwright'); const fs=require('fs'),path=require('path'),http=require('http');
const PKG='/tmp/claude-0/threepkg/package';
const page='<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1"></head><body>'+fs.readFileSync('/home/user/new/velocity-arena/web/index.html','utf8')+'</body></html>';
const port=8650+Math.floor(Math.random()*40); const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(page);}).listen(port);
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const out=[];
for (const [name,opts] of [['escritorio',{viewport:{width:1280,height:720}}],['móvil',{...devices['iPhone 13']}]]) {
  const c=await b.newContext(opts);
  await c.route('https://cdn.jsdelivr.net/npm/three@0.147.0/**',r=>r.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:fs.readFileSync(path.join(PKG,r.request().url().split('three@0.147.0/')[1]))}));
  await c.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
  const p=await c.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.goto(`http://localhost:${port}/`,{timeout:120000}); await p.waitForFunction(()=>typeof loadDone!=='undefined'&&loadDone,null,{timeout:120000});
  const r=await p.evaluate(async()=>{ const w=(ms)=>new Promise(r=>setTimeout(r,ms)); garageMenu(); await w(200); const res={};
    for (const lbl of ['Marco','Título','Coche']) { const t=[...panel.querySelectorAll('.gtabs .tab')].find(e=>e.textContent===lbl); t.click(); await w(250);
      const gt=panel.querySelector('.gtabs'), on=gt.querySelector('.tab.on'), a=gt.getBoundingClientRect(), o=on.getBoundingClientRect();
      res[lbl]={on:on.textContent, visible:o.left>=a.left-1 && o.right<=a.right+1, end:gt.classList.contains('end'), scroll:gt.scrollWidth>gt.clientWidth}; }
    return res; });
  out.push(name+' '+JSON.stringify(r)+' errores '+JSON.stringify(errs));
  out.push((Object.values(r).every(x=>x.visible)?'PASS ':'FAIL ')+name+': la categoría elegida queda a la vista');
  await c.close(); }
console.log(out.join('\n')); await b.close(); srv.close(); process.exit(0);})();
