// Checks the top bar fits (no hidden nav tabs) at common widths, and captures main/pass/shop/garage on a phone.
const { chromium, devices } = require('playwright'); const fs=require('fs'),path=require('path'),http=require('http');
const PKG='/tmp/claude-0/threepkg/package'; const OUT=process.argv[2];
const page='<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"></head><body>'+fs.readFileSync('/home/user/new/velocity-arena/web/index.html','utf8')+'</body></html>';
const port=8400+Math.floor(Math.random()*90); const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(page);}).listen(port);
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']});
const route=async(c)=>{ await c.route('https://cdn.jsdelivr.net/npm/three@0.147.0/**',r=>r.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:fs.readFileSync(path.join(PKG,r.request().url().split('three@0.147.0/')[1]))}));
 await c.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''})); await c.addInitScript("localStorage.setItem('va_preset','competitive');"); };
const c=await b.newContext({viewport:{width:1280,height:800}}); await route(c); const p=await c.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto(`http://localhost:${port}/`); await p.waitForFunction(()=>typeof loadDone!=='undefined'&&loadDone,null,{timeout:120000});
const out=[];
for (const w of [1024,1100,1180,1280,1366,1440,1536,1920]) { await p.setViewportSize({width:w,height:800}); await p.waitForTimeout(250);
  out.push(await p.evaluate((w)=>{ const nav=document.querySelector('.nav'); const tb=document.getElementById('topbar'); const tabs=[...nav.querySelectorAll('.navtab')]; const nr=nav.getBoundingClientRect();
    const hidden=tabs.filter(t=>{ const r=t.getBoundingClientRect(); return r.right>nr.right+1 || r.left<nr.left-1; }).map(t=>t.textContent);
    return w+': nav '+Math.round(nav.scrollWidth)+'/'+Math.round(nav.clientWidth)+' hidden=['+hidden.join(',')+'] topbarOverflow='+(tb.scrollWidth>tb.clientWidth+1); }, w)); }
console.log(out.join('\n'));
await p.setViewportSize({width:1280,height:800}); await p.evaluate(()=>mainMenu()); await p.waitForTimeout(600); await p.screenshot({path:OUT+'/n_main1280.png'});
await p.evaluate(()=>{ passSel=null; passMenu(); }); await p.waitForTimeout(800); await p.screenshot({path:OUT+'/n_pass1280.png'});
// phone
const m=await b.newContext({...devices['iPhone 13']}); await route(m); const q=await m.newPage(); q.on('pageerror',e=>errs.push('m '+e.message));
await q.goto(`http://localhost:${port}/`,{timeout:120000}); await q.waitForFunction(()=>typeof loadDone!=='undefined'&&loadDone,null,{timeout:120000}); await q.waitForTimeout(800);
for (const [n,f] of [['main','mainMenu()'],['pass','passSel=null; passMenu()'],['shop','shopMenu()'],['detail',"shopDetail('dec_holo', ITEM.dec_holo.price)"],['garage','garageMenu()'],['ch','challengesMenu()'],['profile','profileMenu()']]) {
  await q.evaluate(f); await q.waitForTimeout(900); const ov=await q.evaluate(()=>({sx:document.documentElement.scrollWidth>innerWidth+1, panelX:panel.scrollWidth>panel.clientWidth+1})); out.push('phone '+n+' '+JSON.stringify(ov)); await q.screenshot({path:OUT+'/m_'+n+'.png'}); }
console.log(out.slice(-7).join('\n')); console.log('ERRORS', JSON.stringify(errs.slice(0,5)));
await b.close(); srv.close(); process.exit(0);})();
