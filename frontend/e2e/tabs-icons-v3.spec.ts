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
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded','false');
 }
});

type TraceWindow=Window&{strokeMotion?:number[]};
async function watchStroke(page:Page,selector:string){
 await page.evaluate(selector=>{
  const values:number[]=[];(window as TraceWindow).strokeMotion=values;
  const until=performance.now()+1400;
  function sample(){
   document.querySelectorAll(selector).forEach(shape=>{
    const style=getComputedStyle(shape);
    if(style.strokeDasharray!=='none')values.push(Number.parseFloat(style.strokeDashoffset));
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
   document.querySelectorAll('.brand svg path').forEach(path=>{
    if(getComputedStyle(path).strokeDasharray!=='none')samples.push(Number.parseFloat(getComputedStyle(path).strokeDashoffset));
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

test('SVG: ratón vuelve a trazar dos veces en cada entrada, sin bucle ni falsos cambios',async({page})=>{
 test.skip(page.viewportSize()!.width<1024,'Interacción de ratón de escritorio');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.goto('/');
 const control=page.getByRole('button',{name:'Comprobar conexión'});
 const selector='.health-panel button svg path:first-of-type';
 const shape=page.locator(selector);
 await expect(control).toBeVisible();
 // Let the initial presentation settle independently of any hover.
 await page.waitForTimeout(1100);
 await page.mouse.move(1,1);
 await watchStroke(page,selector);
 await control.hover();
 const timing=()=>shape.evaluate(el=>el.getAnimations().map(animation=>animation.effect?.getTiming()).find(value=>value&&value.iterations===2)??null);
 await expect.poll(timing).not.toBeNull();
 const actual=await timing();
 expect(Number(actual!.duration)).toBeGreaterThanOrEqual(420);
 expect(Number(actual!.duration)).toBeLessThanOrEqual(480);
 await expect.poll(()=>page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(true);
 await expect.poll(()=>shape.evaluate(el=>getComputedStyle(el).strokeDasharray)).toBe('none');
 const frames=await page.evaluate(()=>(window as TraceWindow).strokeMotion??[]);
 const peak=Math.max(...frames);
 // A second visible rise after the first stroke had reached its end is
 // stronger evidence than inspecting an animation iteration count alone.
 expect(frames.some((value,index)=>index>0&&value>peak*.50&&frames[index-1]!<peak*.30)).toBe(true);
 await watchStroke(page,selector);
 // Boundary remains the same button even when pointer crosses its children.
 await control.hover({position:{x:8,y:8}});
 await page.waitForTimeout(1050);
 expect(await page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(false);
 await page.mouse.move(1,1);
 await watchStroke(page,selector);
 await control.hover();
 await expect.poll(()=>page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(true);
 // Rapid intentional exit/reentry while still drawing restarts just one
 // sequence, never stacks two stroke effects on this geometry.
 await page.mouse.move(1,1);
 await control.hover();
 const active=await shape.evaluate(el=>el.getAnimations().filter(a=>a.playState==='running'&&a.effect?.getTiming().iterations===2).length);
 expect(active).toBe(1);
 // A preference change during a running trace cancels it immediately.
 await page.emulateMedia({reducedMotion:'reduce'});
 await expect.poll(()=>shape.evaluate(el=>getComputedStyle(el).strokeDasharray)).toBe('none');
 await page.mouse.move(1,1);
 await watchStroke(page,selector);
 await control.hover();
 await page.waitForTimeout(350);
 expect(await page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(false);
 await page.emulateMedia({reducedMotion:'no-preference',forcedColors:'active'});
 await page.mouse.move(1,1);
 await watchStroke(page,selector);
 await control.hover();
 await page.waitForTimeout(350);
 expect(await page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(false);
});

test('SVG: un contacto táctil cancelado no simula hover de ratón',async({page})=>{
 test.skip(page.viewportSize()!.width>=1024,'Emulación táctil móvil');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.goto('/');
 const control=page.getByRole('button',{name:'Comprobar conexión'});
 await expect(control).toBeVisible();
 await page.waitForTimeout(1100);
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 const box=(await control.boundingBox())!;
 await watchStroke(page,'.health-panel button svg path:first-of-type');
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
 await page.waitForTimeout(350);
 expect(await page.evaluate(()=>(window as TraceWindow).strokeMotion?.some(x=>x>.05)??false)).toBe(false);
 await cdp.detach();
});
