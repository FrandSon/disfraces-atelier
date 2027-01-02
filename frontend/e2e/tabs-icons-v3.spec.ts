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
  const admin=page.getByRole('button',{name:'Administración',exact:true});
  // Keep all closed-stroke assertions on the Settings icon's real circle.
  await expect(admin).toBeVisible();await page.waitForTimeout(2050);
  await page.mouse.move(1,1);await admin.hover();
  await expect.poll(()=>hasStroke(admin)).toBe(true);
  const closed=await recordContour(admin,'circle');
  assertSingleDraw(closed);
  console.log(`SVG closed ${closed.frames.length} frames; ${closed.frames[0]!.phase.toFixed(3)} -> ${closed.frames.at(-1)!.phase.toFixed(3)}, unchanged geometry=${closed.geometryStable}`);
  await expect.poll(()=>hasStroke(admin)).toBe(false);
  await expect(admin.locator('circle')).toHaveCSS('stroke-dasharray','none');
  await expect(admin.locator('[data-icon-trace]')).toHaveCount(0);
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded','false');
 }
});

type TraceWindow=Window&{strokeMotion?:number[]};
async function watchStroke(page:Page,selector:string){
 await page.evaluate(selector=>{
  const values:number[]=[];(window as TraceWindow).strokeMotion=values;
  const until=performance.now()+2600;
  function sample(){
   const svgs=new Set(Array.from(document.querySelectorAll(selector),shape=>shape.closest('svg')));
   for(const svg of svgs)svg?.querySelectorAll('path,line,polyline,polygon,rect,circle,ellipse').forEach(shape=>{
    const style=getComputedStyle(shape);
    if(style.strokeDasharray!=='none'&&Number(style.opacity)>.05)values.push(Math.abs(Number.parseFloat(style.strokeDashoffset))/Number.parseFloat(style.strokeDasharray));
   });
   if(performance.now()<until)requestAnimationFrame(sample);
  }
  sample();
 },selector);
}
async function hasStroke(control:ReturnType<Page['getByRole']>){
 return control.evaluate(button=>Array.from(button.querySelectorAll('svg path,svg circle,svg line,svg rect,svg polyline,svg polygon,svg ellipse')).some(shape=>shape.getAnimations().some(animation=>animation.effect instanceof KeyframeEffect&&animation.effect.getKeyframes().some(frame=>'strokeDashoffset' in frame))));
}
test('trazo SVG perceptible en controles decorativos; el ojo sólo cambia con su estado',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'});
 // Capture the logo from its first painted frames, before goto returns.
 await page.addInitScript(()=>{
  const samples:number[]=[];(window as TraceWindow).strokeMotion=samples;
  const start=performance.now();
  function sample(){
   document.querySelectorAll('.brand svg path').forEach(path=>{
    const style=getComputedStyle(path);if(style.strokeDasharray!=='none'&&Number(style.opacity)>.05)samples.push(Math.abs(Number.parseFloat(style.strokeDashoffset))/Number.parseFloat(style.strokeDasharray));
   });
   if(performance.now()-start<3000)requestAnimationFrame(sample);
  }
  sample();
 });
 await page.goto('/');
 const reveal=page.getByRole('button',{name:'Mostrar contraseña'});
 await expect.poll(()=>page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(true);
 await expect(reveal).toBeVisible();
 await reveal.click();
 const hide=page.getByRole('button',{name:'Ocultar contraseña'});
 await expect(hide).toBeVisible();
 await expect(hide.locator('[data-icon-trace]')).toHaveCount(0);
 const health=page.getByRole('button',{name:'Comprobar conexión'});
 await watchStroke(page,'.health-panel button svg :is(path,line,rect,circle,polyline,polygon,ellipse)');
 await health.click();
 await expect.poll(()=>page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(true);
 await expect(health).toBeEnabled();
 await hide.click();
 await page.emulateMedia({reducedMotion:'reduce'});
 await watchStroke(page,'.password-visibility svg path');
 await reveal.click();
 await expect(hide).toBeVisible();
 await page.waitForTimeout(350);
 expect(await page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(false);
 await hide.click();
 await page.emulateMedia({reducedMotion:'no-preference',forcedColors:'active'});
 await watchStroke(page,'.password-visibility svg path');
 await reveal.click();
 await expect(hide).toBeVisible();
 await page.waitForTimeout(350);
 expect(await page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(false);
});

type TraceFrame={t:number;phase:number;opacity:number};
type DrawRecord={frames:TraceFrame[];geometryStable:boolean;noOverlay:boolean;duration:number;iterations:number;finalDash:string;finalOffset:string};
async function recordContour(control:ReturnType<Page['getByRole']>,tag:string){
 return control.evaluate((button,tag)=>{
  const svg=button.querySelector('svg')!;
  const source=svg.querySelector<SVGGeometryElement>(tag)!;
  const animation=source.getAnimations().find(animation=>animation.effect instanceof KeyframeEffect&&animation.effect.getKeyframes().some(frame=>'strokeDashoffset' in frame))!;
  if(!animation)throw new Error('No se anima la geometría original del icono');
  const before=Array.from(svg.querySelectorAll('path,line,polyline,polygon,rect,circle,ellipse'),shape=>shape.outerHTML);
  const length=source.getTotalLength();
  const frames:TraceFrame[]=[];let geometryStable=true,noOverlay=true;
  return new Promise<DrawRecord>(resolve=>{
   const duration=Number(animation.effect!.getTiming().duration),iterations=animation.effect!.getTiming().iterations;
   function sample(){
    const paint=getComputedStyle(source);
    if(animation.playState!=='running'){
     resolve({frames,geometryStable,noOverlay,duration,iterations,finalDash:paint.strokeDasharray,finalOffset:paint.strokeDashoffset});return
    }
    const shapes=Array.from(svg.querySelectorAll('path,line,polyline,polygon,rect,circle,ellipse'),shape=>shape.outerHTML);
    noOverlay=noOverlay&&shapes.length===before.length&&!svg.querySelector('[data-icon-trace]');
    geometryStable=geometryStable&&shapes.every((shape,index)=>shape===before[index])&&source.getTotalLength()===length;
    frames.push({t:Number(animation.currentTime),phase:Number.parseFloat(paint.strokeDashoffset)/Number.parseFloat(paint.strokeDasharray),opacity:Number(paint.opacity)});
    requestAnimationFrame(sample);
   }
   sample();
  });
 },tag);
}
function assertSingleDraw(draw:DrawRecord){
 expect(draw.duration).toBeGreaterThanOrEqual(1800);expect(draw.duration).toBeLessThanOrEqual(2400);
 expect(draw.iterations).toBe(1);
 expect(draw.geometryStable&&draw.noOverlay).toBe(true);
 expect(draw.frames.length).toBeGreaterThan(10);
 const phases=draw.frames.map(f=>f.phase);
 expect(phases[0]).toBeGreaterThan(.65);expect(phases[0]).toBeLessThanOrEqual(1);
 expect(phases.at(-1)!).toBeLessThan(.05);expect(phases.every(value=>value>=-.002&&value<=1.002)).toBe(true);
 expect(phases.every((value,i)=>i===0||value<=phases[i-1]!+.002)).toBe(true);
 expect(draw.frames.every(frame=>frame.opacity===1)).toBe(true);
 expect(draw.finalDash).toBe('none');
 expect(Number.parseFloat(draw.finalOffset)).toBe(0);
}

test('SVG: dibujo único lento sobre el contorno real, reentrada y preferencias',async({page})=>{
 test.skip(page.viewportSize()!.width<1024,'Interacción de ratón de escritorio');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.goto('/');
 const control=page.getByRole('button',{name:'Comprobar conexión'}),reveal=page.getByRole('button',{name:'Mostrar contraseña'});
 const openSelector='.health-panel button svg path:first-of-type';
 await expect(control).toBeVisible();await page.waitForTimeout(2050);
 await expect.poll(()=>hasStroke(control)).toBe(false);
 const initial=await control.locator('svg path').count();
 await expect(reveal.locator('[data-icon-trace]')).toHaveCount(0);
 await page.mouse.move(1,1);
 // The real painted path is gradually completed; the same geometry and
 // number of paths remain before, during and after the single animation.
 await control.hover();
 await expect.poll(()=>hasStroke(control)).toBe(true);
 await expect(control.locator('svg path')).toHaveCount(initial);
 const open=await recordContour(control,'path');
 assertSingleDraw(open);
 console.log(`SVG open ${open.frames.length} frames; ${open.frames[0]!.phase.toFixed(3)} -> ${open.frames.at(-1)!.phase.toFixed(3)}, unchanged geometry=${open.geometryStable}`);
 await expect.poll(()=>hasStroke(control)).toBe(false);
 await expect(control.locator('svg path')).toHaveCount(initial);
 await expect(control.locator('[data-icon-trace]')).toHaveCount(0);
 // The password eye has dedicated state-only animation.
 await reveal.hover();await expect.poll(()=>hasStroke(reveal)).toBe(false);
 // New idle hover replays. Crossing a child while hovering does not.
 await control.hover();await expect.poll(()=>hasStroke(control)).toBe(true);
 const trace=control.locator('path').first();
 const started=await trace.evaluate(el=>el.getAnimations()[0]!.startTime);
 await page.mouse.move(1,1);await control.hover();
 const active=await trace.evaluate(el=>({count:el.getAnimations().length,start:el.getAnimations()[0]!.startTime}));
 expect(active.count).toBe(1);expect(active.start).toBe(started);
 await expect.poll(()=>hasStroke(control)).toBe(false);
 await control.hover({position:{x:8,y:8}});await expect.poll(()=>hasStroke(control)).toBe(false);
 await page.mouse.move(1,1);await control.hover();await expect.poll(()=>hasStroke(control)).toBe(true);
 await page.emulateMedia({reducedMotion:'reduce'});
 await expect.poll(()=>hasStroke(control)).toBe(false);
 await expect(trace).toHaveCSS('stroke-dasharray','none');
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
 // complete 1900 ms sequence before beginning the cancelled gesture.
 await control.scrollIntoViewIfNeeded();
 await page.waitForTimeout(2050);
 await expect(control.locator('[data-icon-trace]')).toHaveCount(0);
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 const box=(await control.boundingBox())!;
 await watchStroke(page,'.health-panel button svg path:first-of-type');
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
 await page.waitForTimeout(350);
 expect(await page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(false);
 // A completed real touch of the same decorative control creates a new finite trace.
 await watchStroke(page,'.health-panel button svg path:first-of-type');
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2),id:1}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await expect.poll(()=>page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(true);
 await expect.poll(()=>hasStroke(control)).toBe(false);
 await expect(control.locator('[data-icon-trace]')).toHaveCount(0);
 await cdp.detach();
});
