// Menu navigation with a (mocked) controller and with the keyboard arrows.
const { chromium } = require('playwright'); const fs=require('fs'),path=require('path'),http=require('http');
const PKG='/tmp/claude-0/threepkg/package'; const OUT=process.argv[2]||'/tmp/claude-0/navfit';
const page='<!doctype html><html><head><meta charset=utf8></head><body>'+fs.readFileSync('/home/user/new/velocity-arena/web/index.html','utf8')+'</body></html>';
const port=8600+Math.floor(Math.random()*90); const srv=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(page);}).listen(port);
const results=[]; const check=(ok,msg)=>results.push((ok?'PASS ':'FAIL ')+msg);
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']});const c=await b.newContext({viewport:{width:1280,height:800}});
await c.route('https://cdn.jsdelivr.net/npm/three@0.147.0/**',r=>r.fulfill({status:200,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'},body:fs.readFileSync(path.join(PKG,r.request().url().split('three@0.147.0/')[1]))}));
await c.route('https://fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
await c.addInitScript(`localStorage.setItem('va_preset','competitive'); window.__pad={buttons:Array.from({length:17},()=>({pressed:false,value:0})),axes:[0,0,0,0],connected:true,id:'mock'}; navigator.getGamepads=()=>[window.__pad];`);
const p=await c.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.goto(`http://localhost:${port}/`); await p.waitForFunction(()=>typeof loadDone!=='undefined'&&loadDone,null,{timeout:120000}); await p.waitForTimeout(500);
// press = hold for a couple of frames then release (frames are slow under software rendering, so wait on rAF counts)
const press=async(i)=>{ await p.evaluate(async(i)=>{ const f=()=>new Promise(r=>requestAnimationFrame(()=>r())); __pad.buttons[i].pressed=true; __pad.buttons[i].value=1; await f(); __pad.buttons[i].pressed=false; __pad.buttons[i].value=0; await f(); await f(); }, i); await p.waitForTimeout(100); };
const st=()=>p.evaluate(()=>({view:panel.dataset.view, tab:(document.querySelector('#topbar .navtab.on')||{}).textContent, focus:document.activeElement===document.body?'body':(document.activeElement.className+'|'+document.activeElement.textContent.slice(0,30)), sel:passSel}));
await p.evaluate(()=>mainMenu());
await press(5); let s=await st(); check(s.view==='ranked' || /Competitivo/i.test(s.tab), 'RB pasa a la siguiente sección '+JSON.stringify(s));
await press(5); s=await st(); check(s.view==='pass', 'RB otra vez abre el pase '+JSON.stringify(s));
// move focus with the d-pad until the tier track has it, then move the selection along it
for (let i=0;i<8 && !(await p.evaluate(()=>document.activeElement.classList.contains('pass-track'))); i++) await press(13);
const onTrack=await p.evaluate(()=>document.activeElement.classList.contains('pass-track')); check(onTrack, 'la cruceta llega a la pista de niveles');
const sel0=(await st()).sel; await press(15); await press(15); const sel1=(await st()).sel; check(onTrack && +sel1.slice(1)===+sel0.slice(1)+2, 'cruceta → mueve la selección del pase dos niveles ('+sel0+' → '+sel1+')');
await press(13); check((await st()).sel[0]==='p', 'cruceta ↓ baja a la pista premium');
await press(12); await press(12); const up=await p.evaluate(()=>!document.activeElement.closest('.pass-track') && document.activeElement!==document.body); check(up, 'cruceta ↑ desde la pista gratis sale de la pista hacia los botones');
await press(1); s=await st(); check(s.view==='main', 'B vuelve al menú principal '+JSON.stringify(s));
// A on a focused hub/mode button opens it
await press(13); s=await st(); check(s.focus!=='body', 'la cruceta pone el foco en un botón del menú '+JSON.stringify(s));
const label=await p.evaluate(()=>document.activeElement.textContent.slice(0,40)); await press(0); s=await st(); check(s.view!=='main', 'A pulsa el botón con foco ('+label+' → '+s.view+')');
await p.screenshot({path:OUT+'/pad_focus.png'});
await press(1);
// keyboard arrows
await p.evaluate(()=>{ mainMenu(); document.activeElement.blur(); }); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(150);
const k1=await p.evaluate(()=>document.activeElement!==document.body); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(150);
const k2=await p.evaluate(()=>({f:document.activeElement.textContent.slice(0,30), keys:[...keys].join()}));
check(k1 && k2.f, 'las flechas del teclado mueven el foco por el menú ('+k2.f+')');
// in a match, the controller drives; Start opens the menu
await p.evaluate(()=>{ startFreeplay(); }); await p.waitForFunction(()=>game&&game.world.phase==='play',null,{timeout:60000}).catch(()=>{});
await press(9); const m=await p.evaluate(()=>!panel.hidden); await press(9); const m2=await p.evaluate(()=>panel.hidden);
check(m && m2, 'Start abre y cierra el menú en partida');
await p.keyboard.up('ArrowRight'); const stuck=await p.evaluate(()=>[...keys].join()); check(stuck==='', 'no quedan teclas pegadas tras navegar ('+stuck+')');
console.log(results.join('\n')); console.log('ERRORS', JSON.stringify(errs.slice(0,5)));
await b.close(); srv.close(); process.exit(0);})();
