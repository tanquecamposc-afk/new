const { chromium, devices } = require('playwright'); const fs=require('fs'),path=require('path'),http=require('http');
const PKG='/tmp/claude-0/threepkg/package'; const OUT=process.argv[2]; const WEB=process.argv[3]||'/home/user/new/velocity-arena/web/index.html';
const page='<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"></head><body>'+fs.readFileSync(WEB,'utf8')+'</body></html>';
const CSP="default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; connect-src 'self'; img-src 'self' data: blob:";
const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html','content-security-policy':CSP});r.end(page);}).listen(8776);
const issues=[];
async function run(name, ctxOpts){
  const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}); const c=await b.newContext(ctxOpts);
  await c.route('https://cdn.jsdelivr.net/npm/three@0.147.0/**',r=>r.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:fs.readFileSync(path.join(PKG,r.request().url().split('three@0.147.0/')[1]))}));
  await c.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
  await c.addInitScript("localStorage.setItem('va_preset','competitive')");
  const p=await c.newPage(); p.on('pageerror',e=>issues.push(name+' pageerror: '+e.message)); p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')issues.push(name+' console.'+m.type()+': '+m.text().slice(0,180));});
  await p.goto('http://localhost:8776/'); await p.waitForFunction(()=>Object.keys(models).length>=3,null,{timeout:90000}); await p.waitForTimeout(500);
  const layout=async(tag)=>{ const r=await p.evaluate(()=>{ const pr=panel.getBoundingClientRect(); return {pw:pr.width, ph:pr.height, right:pr.right, bottom:pr.bottom, vw:innerWidth, vh:innerHeight, sx:document.documentElement.scrollWidth, over:[...panel.querySelectorAll('*')].filter(e=>{const q=e.getBoundingClientRect(); if(!(q.width>0 && q.right>pr.right+1)) return false; for(let a=e.parentElement; a && a!==panel; a=a.parentElement){ const cs=getComputedStyle(a); if(/auto|scroll|hidden/.test(cs.overflowX) && a.getBoundingClientRect().right<=pr.right+1) return false; } return true; }).map(e=>e.className||e.tagName).slice(0,4)}; });
    if(r.right>r.vw+1||r.sx>r.vw+1) issues.push(`${name} ${tag}: panel/página se sale del ancho (${JSON.stringify(r)})`);
    if(r.over.length) issues.push(`${name} ${tag}: elementos se salen del panel: ${r.over.join(', ')}`);
    await p.screenshot({path:`${OUT}/${name}_${tag}.png`}); };
  await layout('main');
  // every section is reachable from the top bar; "Jugar" brings back the main menu
  const tabs=['Tienda','Garaje','Pase','Desafíos','Perfil','Ajustes','Competitivo'];
  for (const [lbl, tag] of [...tabs.map(t=>['nav >> text='+t, t.toLowerCase()]), ['.hub:has-text("Ruleta")','spin']]) {
    if (tag==='spin') { await p.click('nav >> text=Jugar'); await p.waitForTimeout(200); }
    await p.click(lbl); await p.waitForTimeout(300); await layout(tag);
    await p.click('nav >> text=Jugar'); await p.waitForTimeout(200);
    const v=await p.evaluate(()=>panel.dataset.view); if(v!=='main') issues.push(`${name} ${tag}: volver no regresa al menú principal (view=${v})`);
  }
  await p.click('.mode:has-text("Competitivo")'); await p.waitForTimeout(300); await layout('ranked'); await p.click('text=Volver');
  await p.click('nav >> text=Tienda'); await p.click('.tab:has-text("Paquetes")'); await p.click('.scard >> nth=0'); await p.waitForTimeout(200); await layout('shopdetail'); await p.click('button:has-text("Volver a la tienda")'); await p.click('nav >> text=Jugar');
  for (const t of ['Diario','Semanal','Colección','Catálogo','Historial']) { await p.click('nav >> text=Tienda'); await p.click('.tab:has-text("'+t+'")'); await p.waitForTimeout(200); await layout('shop_'+t); }
  await p.click('nav >> text=Jugar');
  for (const slot of ['Decoración','Pintura','Acento','Llantas','Turbo','Estela','Explosión','Motor','Estandarte','Avatar','Título','Marco']) { await p.click('nav >> text=Garaje'); await p.click(`.tab:has-text("${slot}")`); await p.waitForTimeout(200); await layout('garage_'+slot); await p.click('text=Listo'); }
  await p.click('.mode:has-text("Contra bots")'); await layout('solo'); await p.click('text=Empezar'); await p.waitForTimeout(2500);
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); await layout('ingame');
  await p.click('button:has-text("Gráficos y ajustes")'); await p.waitForTimeout(200); await layout('ingame_gfx'); await p.click('text=Volver');
  const v1=await p.evaluate(()=>panel.dataset.view); if(v1!=='ingame') issues.push(name+' gráficos en partida: volver no regresa al menú de partida ('+v1+')');
  await p.click('text=Reiniciar partida'); await p.waitForTimeout(1500);
  if(!(await p.evaluate(()=>panel.hidden && game && game.world.phase))) issues.push(name+' reiniciar partida falla');
  await p.evaluate(()=>{ game.playT=80; game.world.score=[0,2]; game.world.left=0.3; });
  await p.waitForFunction(()=>game&&game.world.phase==='end',null,{timeout:90000}); await p.waitForTimeout(3300); await layout('results');
  await p.click('text=Salir al menú'); await p.waitForTimeout(500);
  if(await p.evaluate(()=>panel.dataset.view)!=='main') issues.push(name+' salir al menú tras resultados falla');
  await p.click('.mode:has-text("Con amigos")'); await layout('friends'); await p.click('button:has-text("Crear sala")'); await layout('create'); await p.click('text=Volver');
  await p.click('button:has-text("Unirse con código")'); await layout('join'); await p.click('text=Volver'); await p.click('text=Volver');
  await Promise.race([b.close(), new Promise(r=>setTimeout(r,5000))]);
}
(async()=>{ for (const [n,o] of [['desk',{viewport:{width:1280,height:720}}],['movil',{...devices['iPhone 13'], hasTouch:true}]].filter(([n])=>!process.env.ONLY || process.env.ONLY===n)) { try { await run(n,o); } catch(e) { issues.push(n+' FALLO DEL FLUJO: '+e.message.slice(0,300)); } console.log('--- '+n+' terminado'); }
  fs.writeFileSync(OUT+'/issues.txt', issues.length? issues.join('\n') : 'SIN INCIDENCIAS'); srv.close(); process.exit(0); })();
