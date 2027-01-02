import {test,expect,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function signIn(page:Page){
 const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
 test.skip(!username||!password,'Laboratorio PostgreSQL aislado');
 await page.goto('/');
 await page.getByLabel('Usuario').fill(username!+'-admin');
 await page.getByLabel('Contraseña',{exact:true}).fill(password!);
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
 await expect(page.getByLabel('Buscar en modelos cargados')).toBeVisible();
}
test('T1: una línea, acceso mediante teclado y selección visible al regresar',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'});
 await signIn(page);
 const group=page.getByRole('group',{name:'Apartados del catálogo'});
 const choices=group.getByRole('button');
 await expect(choices).toHaveCount(4);
 const sizes=await group.evaluate(node=>{
  const boxes=Array.from(node.querySelectorAll('button'),button=>button.getBoundingClientRect());
  return {heights:boxes.map(box=>box.height),sameRow:Math.max(...boxes.map(box=>box.top))-Math.min(...boxes.map(box=>box.top))<1,scroll:node.scrollWidth-node.clientWidth};
 });
 expect(sizes.sameRow).toBe(true);
 expect(Math.min(...sizes.heights)).toBeGreaterThanOrEqual(44);
 if(page.viewportSize()!.width===320){
  expect(sizes.scroll).toBeGreaterThan(1);
  await expect(page.getByText('Desplaza para ver más apartados. También puedes usar Tab.')).toBeVisible();
 }else expect(sizes.scroll).toBeLessThanOrEqual(1);
 const first=choices.first(),last=choices.last();
 await first.focus();
 for(let i=0;i<3;i++)await page.keyboard.press('Tab');
 await expect(last).toBeFocused();
 const fullyVisible=()=>last.evaluate(el=>{const r=el.getBoundingClientRect(),p=el.parentElement!.getBoundingClientRect();return r.left>=p.left-1&&r.right<=p.right+1});
 await expect.poll(fullyVisible).toBe(true);
 await page.keyboard.press('Enter');
 await expect(last).toHaveAttribute('aria-pressed','true');
 await expect(last).toBeFocused();
 await expect.poll(fullyVisible).toBe(true);
 await expect(page.getByRole('heading',{name:'Clientes',exact:true})).toBeVisible();
 await group.getByRole('button',{name:'Inventario',exact:true}).click();
 await page.goBack();
 await expect(last).toHaveAttribute('aria-pressed','true');
 await expect(last).toBeFocused();
 await expect.poll(fullyVisible).toBe(true);
 const geometry=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,overflow:Array.from(document.querySelectorAll('body *')).filter(el=>el.getBoundingClientRect().right>innerWidth+1).slice(0,12).map(el=>({tag:el.tagName,cls:el.getAttribute('class'),right:el.getBoundingClientRect().right,width:el.getBoundingClientRect().width}))}));
 expect(geometry.scrollWidth,JSON.stringify(geometry)).toBeLessThanOrEqual(geometry.width);
 const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
 expect(results.violations).toEqual([]);
 const brand=page.getByRole('button',{name:'Atelier · Inicio'});
 if(page.viewportSize()!.width>=1024)await watchStroke(page,'button.brand-home .brand svg path');
 await brand.hover();
 if(page.viewportSize()!.width>=1024)await expect.poll(()=>page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(true);
 await expect(brand).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
 await brand.focus();
 await expect(brand).toBeFocused();
 await page.keyboard.press('Enter');
 await expect(page.getByRole('heading',{name:'Catálogo visual',exact:true})).toBeVisible();
 if(page.viewportSize()!.width>=1024){
  const menu=page.getByRole('button',{name:'Menú principal'});
  const menuPath=menu.locator('svg.navigation-toggle-icon path').first();
  await watchStroke(page,'svg.navigation-toggle-icon path:first-of-type');
  await menu.hover();
  await expect.poll(()=>page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(true);
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded','true');
  await expect.poll(()=>menuPath.evaluate(el=>getComputedStyle(el).strokeDasharray)).toBe('none');
  await expect(menu.locator('[data-icon-trace]')).toHaveCount(0);
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded','false');
 }
});

type TraceWindow=Window&{strokeMotion?:number[]};
async function watchStroke(page:Page,selector:string){
 await page.evaluate(selector=>{
  const values:number[]=[];(window as TraceWindow).strokeMotion=values;
  const until=performance.now()+2400;
  function sample(){
   const svgs=new Set(Array.from(document.querySelectorAll(selector),shape=>shape.closest('svg')));
   for(const svg of svgs)svg?.querySelectorAll('[data-icon-trace]').forEach(shape=>{
    const style=getComputedStyle(shape);
    if(Number(style.opacity)>.05)values.push(Math.abs(Number.parseFloat(style.strokeDashoffset)));
   });
   if(performance.now()<until)requestAnimationFrame(sample);
  }
  sample();
 },selector);
}
test('trazo SVG perceptible en cambio de icono, terminado y desactivado según preferencias',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'});
 // Capture the logo from its first painted frames, before goto returns.
 await page.addInitScript(()=>{
  const samples:number[]=[];(window as TraceWindow).strokeMotion=samples;
  const start=performance.now();
  function sample(){
   document.querySelectorAll('.brand svg [data-icon-trace]').forEach(path=>{
    const style=getComputedStyle(path);if(Number(style.opacity)>.05)samples.push(Math.abs(Number.parseFloat(style.strokeDashoffset)));
   });
   if(performance.now()-start<3000)requestAnimationFrame(sample);
  }
  sample();
 });
 await page.goto('/');
 const reveal=page.getByRole('button',{name:'Mostrar contraseña'});
 await expect.poll(()=>page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(true);
 await expect(reveal).toBeVisible();
 const shapes='button[aria-label="Ocultar contraseña"] svg :is(path,line,rect,circle,polyline,polygon,ellipse)';
 await watchStroke(page,shapes);
 await reveal.click();
 const hide=page.getByRole('button',{name:'Ocultar contraseña'});
 await expect(hide).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(true);
 await expect.poll(()=>hide.locator('svg path').first().evaluate(el=>getComputedStyle(el).strokeDasharray)).toBe('none');
 await expect(hide.locator('[data-icon-trace]')).toHaveCount(0);
 const health=page.getByRole('button',{name:'Comprobar conexión'});
 await watchStroke(page,'.health-panel button svg :is(path,line,rect,circle,polyline,polygon,ellipse)');
 await health.click();
 await expect.poll(()=>page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(true);
 await expect(health).toBeEnabled();
 await hide.click();
 await page.emulateMedia({reducedMotion:'reduce'});
 await watchStroke(page,shapes);
 await reveal.click();
 await expect(hide).toBeVisible();
 await page.waitForTimeout(350);
 expect(await page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(false);
 await hide.click();
 await page.emulateMedia({reducedMotion:'no-preference',forcedColors:'active'});
 await watchStroke(page,shapes);
 await reveal.click();
 await expect(hide).toBeVisible();
 await page.waitForTimeout(350);
 expect(await page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(false);
});

type TraceFrame={t:number;phase:number;opacity:number};
async function recordContour(control:ReturnType<Page['getByRole']>,tag:string){
 return control.evaluate((button,tag)=>{
  const source=button.querySelector<SVGGeometryElement>(`svg ${tag}:not([data-icon-trace])`)!;
  const overlay=button.querySelector<SVGGeometryElement>(`svg ${tag}[data-icon-trace]`)!;
  const animation=overlay.getAnimations()[0]!;
  const before={d:source.getAttribute('d'),length:source.getTotalLength(),matrix:source.getAttribute('transform')};
  const frames:TraceFrame[]=[];let staticSource=true;
  return new Promise<{frames:TraceFrame[];staticSource:boolean;duration:number;iterations:number;pattern:string;overlayLength:number;sourceLength:number;pointerless:boolean;authorLength:string|null}>(resolve=>{
   const duration=Number(animation.effect!.getTiming().duration),iterations=animation.effect!.getTiming().iterations;
   const pattern=getComputedStyle(overlay).strokeDasharray,overlayLength=overlay.getTotalLength();
   const pointerless=getComputedStyle(overlay).pointerEvents==='none'&&overlay.getAttribute('aria-hidden')==='true'&&overlay.getAttribute('focusable')==='false';
   const authorLength=overlay.getAttribute('pathLength');
   function sample(){
    if(!overlay.isConnected){resolve({frames,staticSource,duration,iterations,pattern,overlayLength,sourceLength:before.length,pointerless,authorLength});return}
    const paint=getComputedStyle(overlay),base=getComputedStyle(source);
    staticSource=staticSource&&base.strokeDasharray==='none'&&Number(base.opacity)===1&&source.getAttribute('d')===before.d&&source.getTotalLength()===before.length&&source.getAttribute('transform')===before.matrix;
    frames.push({t:Number(animation.currentTime),phase:Number.parseFloat(paint.strokeDashoffset),opacity:Number(paint.opacity)});
    requestAnimationFrame(sample);
   }
   sample();
  });
 },tag);
}

test('SVG: dos recorridos continuos, contorno intacto, reentrada y preferencias',async({page})=>{
 test.skip(page.viewportSize()!.width<1024,'Interacción de ratón de escritorio');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.goto('/');
 const control=page.getByRole('button',{name:'Comprobar conexión'}),reveal=page.getByRole('button',{name:'Mostrar contraseña'});
 const openSelector='.health-panel button svg path:first-of-type';
 await expect(control).toBeVisible();
 await expect(control.locator('[data-icon-trace]')).toHaveCount(0);
 await expect(reveal.locator('[data-icon-trace]')).toHaveCount(0);
 await page.mouse.move(1,1);
 // Open path: deliberate forward-and-back traversal, without a teleport
 // from the open end to the start. Measure actual phase and immutable base.
 await control.hover();
 const trace=control.locator('path[data-icon-trace]').first();
 await expect(trace).toBeVisible();
 const open=await recordContour(control,'path');
 expect(open.duration).toBe(1720);expect(open.iterations).toBe(1);
 expect(open.pointerless&&open.staticSource).toBe(true);
 expect(open.authorLength).toBe('1');
 expect(open.overlayLength).toBeCloseTo(open.sourceLength,2);
 expect(open.frames.length).toBeGreaterThan(10);
 const phases=open.frames.map(f=>f.phase),turn=phases.indexOf(Math.min(...phases));
 expect(Math.min(...phases)).toBeLessThan(-.8);
 expect(phases[0]).toBeGreaterThan(0);expect(phases.at(-1)!).toBeGreaterThan(.05);
 expect(turn).toBeGreaterThan(2);expect(turn).toBeLessThan(phases.length-3);
 expect(open.frames[turn]!.opacity).toBeGreaterThan(.95);
 expect(Math.min(...open.frames.filter(f=>f.t>300&&f.t<1400).map(f=>f.opacity))).toBeGreaterThan(.95);
 expect(open.frames.every((frame,i)=>i===0||Math.abs(frame.phase-open.frames[i-1]!.phase)<(frame.t-open.frames[i-1]!.t)/350+.03)).toBe(true);
 console.log(`SVG open ${open.frames.length} frames; ${phases[0]!.toFixed(3)} -> ${Math.min(...phases).toFixed(3)} -> ${phases.at(-1)!.toFixed(3)}, stable base=${open.staticSource}`);
 await expect(control.locator('[data-icon-trace]')).toHaveCount(0);
 // A closed circle uses one uninterrupted two-period dash displacement.
 // Real eye geometry is kept, including the pupil.
 await reveal.hover();
 await expect(reveal.locator('circle[data-icon-trace]')).toBeVisible();
 const closed=await recordContour(reveal,'circle');
 expect(closed.duration).toBe(1720);expect(closed.iterations).toBe(1);
 expect(closed.pointerless&&closed.staticSource).toBe(true);
 expect(closed.overlayLength).toBeCloseTo(closed.sourceLength,2);
 expect(closed.pattern.split(/[, ]+/).map(x=>Number.parseFloat(x))).toEqual([.28,.72]);
 const circlePhases=closed.frames.map(f=>f.phase);
 expect(circlePhases[0]).toBeGreaterThan(-.25);expect(circlePhases.at(-1)!).toBeLessThan(-1.85);
 expect(circlePhases.every((value,i)=>i===0||value<=circlePhases[i-1]!+.001)).toBe(true);
 expect(closed.frames.every(frame=>Math.abs(frame.phase+2*frame.t/closed.duration)<.03)).toBe(true);
 console.log(`SVG closed ${closed.frames.length} frames; ${circlePhases[0]!.toFixed(3)} -> ${circlePhases.at(-1)!.toFixed(3)}, stable base=${closed.staticSource}`);
 expect(closed.frames.find(f=>f.phase< -1)!.opacity).toBeGreaterThan(.95);
 await expect(reveal.locator('[data-icon-trace]')).toHaveCount(0);
 // New idle hover replays. Crossing a child while hovering does not.
 await control.hover();await expect(trace).toBeVisible();
 const started=await trace.evaluate(el=>el.getAnimations()[0]!.startTime);
 await page.mouse.move(1,1);await control.hover();
 const active=await trace.evaluate(el=>({count:el.getAnimations().length,start:el.getAnimations()[0]!.startTime}));
 expect(active.count).toBe(1);expect(active.start).toBe(started);
 await expect(control.locator('[data-icon-trace]')).toHaveCount(0);
 await control.hover({position:{x:8,y:8}});await expect(control.locator('[data-icon-trace]')).toHaveCount(0);
 await page.mouse.move(1,1);await control.hover();await expect(trace).toBeVisible();
 await page.emulateMedia({reducedMotion:'reduce'});
 await expect(control.locator('[data-icon-trace]')).toHaveCount(0);
 await page.mouse.move(1,1);await watchStroke(page,openSelector);await control.hover();
 await page.waitForTimeout(350);
 expect(await page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(false);
 await page.emulateMedia({reducedMotion:'no-preference',forcedColors:'active'});
 await page.mouse.move(1,1);await watchStroke(page,openSelector);await control.hover();
 await page.waitForTimeout(350);
 expect(await page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(false);
});

test('SVG: un contacto táctil cancelado no simula hover de ratón',async({page})=>{
 test.skip(page.viewportSize()!.width>=1024,'Emulación táctil móvil');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.goto('/');
 const control=page.getByRole('button',{name:'Comprobar conexión'});
 await expect(control).toBeVisible();
 // Initial intersection playback is asynchronous; wait for its known
 // complete 1720 ms sequence before beginning the cancelled gesture.
 await control.scrollIntoViewIfNeeded();
 await page.waitForTimeout(1900);
 await expect(control.locator('[data-icon-trace]')).toHaveCount(0);
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 const box=(await control.boundingBox())!;
 await watchStroke(page,'.health-panel button svg path:first-of-type');
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
 await page.waitForTimeout(350);
 expect(await page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(false);
 // A completed real touch creates a new finite trace; cancellation above did not.
 const reveal=page.getByRole('button',{name:'Mostrar contraseña'});
 await expect(reveal.locator('[data-icon-trace]')).toHaveCount(0);
 await reveal.scrollIntoViewIfNeeded();
 const target=(await reveal.boundingBox())!;
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:Math.round(target.x+target.width/2),y:Math.round(target.y+target.height/2),id:1}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 const hide=page.getByRole('button',{name:'Ocultar contraseña'});
 await expect(hide).toBeVisible();await expect(hide.locator('[data-icon-trace]').first()).toBeVisible();
 await expect(hide.locator('[data-icon-trace]')).toHaveCount(0);
 await cdp.detach();
});
