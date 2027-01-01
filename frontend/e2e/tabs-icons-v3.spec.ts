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
});

type TraceWindow=Window&{strokeMotion?:number[]};
async function watchStroke(page:Page,selector:string){
 await page.evaluate(selector=>{
  const values:number[]=[];(window as TraceWindow).strokeMotion=values;
  const until=performance.now()+1000;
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
