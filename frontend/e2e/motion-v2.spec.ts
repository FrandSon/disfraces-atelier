import {test,expect,type Page} from '@playwright/test';
import {openNavigation} from './navigation';
import {readFileSync} from 'node:fs';
const demoModels=JSON.parse(readFileSync(new URL('../../backend/scripts/demo_models.json',import.meta.url),'utf8')) as Record<string,string>;

async function signIn(page:Page){
 const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
 test.skip(!username||!password,'Laboratorio PostgreSQL aislado');
 await page.goto('/');
 await page.getByLabel('Usuario').fill(username!+'-admin');
 await page.getByLabel('Contraseña',{exact:true}).fill(password!);
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
 await expect(page.getByLabel('Buscar en modelos cargados')).toBeVisible();
}
type Sample={x:number;y:number;rotation:number;opacity:number;backdrop:number;animation:string};
type MotionWindow=Window&{motionSamples?:Sample[]};
async function watchMotion(page:Page,selector:string,action:()=>Promise<void>){
 await page.evaluate(selector=>{
  const state=window as MotionWindow;
  const samples:Sample[]=[];state.motionSamples=samples;
  function start(event:Event){
   if(!(event.target instanceof Element)||!event.target.matches(selector))return;
   const node=event.target;
   const began=performance.now();
   function sample(){
    const style=getComputedStyle(node),matrix=new DOMMatrixReadOnly(style.transform);
    samples.push({x:matrix.m41,y:matrix.m42,rotation:matrix.m12,opacity:Number(style.opacity),backdrop:node instanceof HTMLDialogElement?Number(getComputedStyle(node,'::backdrop').opacity):1,animation:style.animationName});
    if(node.isConnected&&performance.now()-began<420)requestAnimationFrame(sample);
   }
   sample();
  }
  document.addEventListener('animationstart',start,{once:false,signal:AbortSignal.timeout(2000)});
  document.addEventListener('transitionrun',start,{once:false,signal:AbortSignal.timeout(2000)});
 },selector);
 await action();
 return ()=>page.evaluate(()=>(window as MotionWindow).motionSamples??[]);
}
test('transiciones visibles, dirección de fotos, indicador y movimiento reducido',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'});
 await signIn(page);
 // Sample animationstart and actual rendered transform before Playwright's
 // action returns. An animation name alone does not prove visible movement.
 const tabs=page.getByRole('group',{name:'Apartados del catálogo'});
 const tabMotion=await watchMotion(page,'.atelier-screen > .motion-tab:not([hidden])',()=>tabs.getByRole('button',{name:'Modelos',exact:true}).click());
 await expect.poll(async()=>(await tabMotion()).some(sample=>sample.y>5&&sample.opacity===1)).toBe(true);
 const indicator=tabs.locator('.selector-indicator');
 await expect(indicator).toBeVisible();
 const selected=await tabs.getByRole('button',{name:'Modelos',exact:true}).boundingBox();
 await expect.poll(async()=>Math.abs((await indicator.boundingBox())!.x-selected!.x)).toBeLessThan(2);
 await page.route('**/api/v1/models?limit=25',route=>route.fulfill({json:{items:[{id:demoModels['1'],name:'Modelo de prueba visual',category:'Demostración',description:'Sintético',active:true,version:1}],next_cursor:null}}));
 await page.evaluate(()=>window.dispatchEvent(new Event('atelier:models-updated')));
 await tabs.getByRole('button',{name:'Catálogo visual'}).click();
 const next=page.getByRole('button',{name:'Foto siguiente de Modelo de prueba visual'});
 const prev=page.getByRole('button',{name:'Foto anterior de Modelo de prueba visual'});
 await expect(next).toBeVisible();
 const incoming=await watchMotion(page,'.photo-incoming',()=>next.click());
 const nextPhoto=page.getByRole('img',{name:'Modelo de prueba visual · Espalda'});
 await expect(nextPhoto).toBeVisible();
 await expect.poll(async()=>(await incoming()).some(sample=>sample.x>30)).toBe(true);
 await expect.poll(()=>nextPhoto.evaluate(img=>new DOMMatrixReadOnly(getComputedStyle(img.parentElement!).transform).m41)).toBeCloseTo(0,0);
 await expect(page.locator('.photo-outgoing')).toHaveCount(0);
 const backward=await watchMotion(page,'.photo-incoming',()=>prev.click());
 const original=page.getByRole('img',{name:'Modelo de prueba visual',exact:true});
 await expect(original).toBeVisible();
 await expect.poll(async()=>(await backward()).some(sample=>sample.x< -30)).toBe(true);
 await expect.poll(()=>original.evaluate(img=>new DOMMatrixReadOnly(getComputedStyle(img.parentElement!).transform).m41)).toBeCloseTo(0,0);
 await openNavigation(page);
 const navMotion=await watchMotion(page,'[data-active-view=true], nav.navigation button[aria-current=page] > svg',()=>page.getByRole('navigation').getByRole('button',{name:'Tickets',exact:true}).click());
 await expect.poll(async()=>(await navMotion()).some(sample=>sample.y>5&&sample.opacity===1)).toBe(true);
 // The page transition is preserved, but the selected icon no longer
 // jumps or scales; its contour feedback is covered in tabs-icons-v3.
 if(page.viewportSize()!.width>=1024){
  const selectedIcon=page.getByRole('navigation').getByRole('button',{name:'Tickets',exact:true}).locator('svg');
  await expect(selectedIcon).toHaveCSS('transform','none');
  expect((await navMotion()).some(sample=>sample.animation==='atelier-nav-icon')).toBe(false);
 }
 await page.getByRole('button',{name:'Atelier · Inicio'}).click();
 await tabs.getByRole('button',{name:'Inventario',exact:true}).click();
 const filter=page.locator('.filter-panel .filter-toggle').first();
 if(await filter.isVisible()){
  const rotation=await watchMotion(page,'.filter-chevron',()=>filter.click());
  await expect.poll(async()=>(await rotation()).some(sample=>Math.abs(sample.rotation)>.2)).toBe(true);
  await expect(filter).toHaveAttribute('aria-expanded','true');
 }
 const add=page.getByRole('button',{name:'Nueva unidad'});
 const opening=await watchMotion(page,'dialog[open]',()=>add.click());
 const modal=page.getByRole('dialog',{name:'Nueva unidad'});
 await expect(modal).toBeVisible();
 await expect.poll(async()=>(await opening()).some(sample=>sample.y>5&&sample.opacity===1&&sample.backdrop<.8)).toBe(true);
 await expect.poll(()=>modal.evaluate(node=>Number(getComputedStyle(node).opacity))).toBe(1);
 const close=modal.getByRole('button',{name:'Cerrar formulario'});
 await modal.evaluate(node=>{
  const samples:Sample[]=[];(window as MotionWindow).motionSamples=samples;
  const observer=new MutationObserver(()=>{
   if(!node.hasAttribute('data-motion-closing'))return;
   observer.disconnect();
   const start=performance.now();
   function sample(){
    if(!node.isConnected||!(node as HTMLDialogElement).open)return;
    const style=getComputedStyle(node),matrix=new DOMMatrixReadOnly(style.transform);
    samples.push({x:matrix.m41,y:matrix.m42,rotation:matrix.m12,opacity:Number(style.opacity),backdrop:Number(getComputedStyle(node,'::backdrop').opacity),animation:node.getAttribute('data-motion-closing')??''});
    if(performance.now()-start<400)requestAnimationFrame(sample);
   }
   sample();
  });
  observer.observe(node,{attributeFilter:['data-motion-closing'],attributes:true});
 });
 await close.click();
 await expect(page.locator('dialog[aria-label="Nueva unidad"]')).toHaveCount(0);
 const closing=await page.evaluate(()=>(window as MotionWindow).motionSamples??[]);
 expect(closing.length,'muestras reales del cierre').toBeGreaterThan(1);
 expect(Math.max(...closing.map(sample=>sample.y)),JSON.stringify(closing)).toBeGreaterThan(2);
 expect(Math.min(...closing.map(sample=>sample.opacity)),JSON.stringify(closing)).toBe(1);
 expect(Math.min(...closing.map(sample=>sample.backdrop)),JSON.stringify(closing)).toBeLessThan(.8);
 await expect(add).toBeFocused();
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.getByRole('button',{name:'Atelier · Inicio'}).click();
 expect(await page.locator('[data-active-view=true]').evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
 await expect(next).toBeVisible();
 await next.click();
 expect(await nextPhoto.evaluate(img=>getComputedStyle(img.parentElement!).animationName)).toBe('none');
});

test('indicador recorre posiciones intermedias y conserva selección en colores forzados',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'});
 await signIn(page);
 const tabs=page.getByRole('group',{name:'Apartados del catálogo'}),indicator=tabs.locator('.selector-indicator');
 await expect(indicator).toBeVisible();
 const position=()=>indicator.evaluate(node=>{const matrix=new DOMMatrixReadOnly(getComputedStyle(node).transform);return {x:matrix.m41,y:matrix.m42}});
 const before=await position();
 const motion=await watchMotion(page,'.selector-indicator',()=>tabs.getByRole('button',{name:'Clientes',exact:true}).click());
 const selected=await tabs.getByRole('button',{name:'Clientes',exact:true}).boundingBox();
 await expect.poll(async()=>Math.abs((await indicator.boundingBox())!.x-selected!.x)).toBeLessThan(2);
 // In the mobile 2×2 layout, selection moves across both rows/columns, so
 // allow movement on either axis; wait until the transition has finished.
 await expect.poll(async()=>Math.abs((await indicator.boundingBox())!.y-(selected!.y+selected!.height-3))).toBeLessThan(2);
 const after=await position();
 expect(Math.hypot(after.x-before.x,after.y-before.y)).toBeGreaterThan(10);
 const samples=await motion();
 expect(samples.some(sample=>Math.hypot(sample.x-before.x,sample.y-before.y)>1&&Math.hypot(sample.x-after.x,sample.y-after.y)>1)).toBe(true);
 await page.emulateMedia({forcedColors:'active'});
 await expect(indicator).toBeHidden();
 expect(await tabs.getByRole('button',{name:'Clientes',exact:true}).evaluate(node=>getComputedStyle(node).borderBottomColor)).not.toBe('rgba(0, 0, 0, 0)');
 await expect(tabs.getByRole('button',{name:'Clientes',exact:true})).toHaveAttribute('aria-pressed','true');
});

test('carrusel conserva foto descargada ante clics rápidos, carga lenta y cambio de pestaña',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'});
 await signIn(page);
 const tabs=page.getByRole('group',{name:'Apartados del catálogo'});
 await page.route('**/api/v1/models?limit=25',route=>route.fulfill({json:{items:[{id:demoModels['1'],name:'Modelo de carga lenta',category:'Demostración',description:'Sintético',active:true,version:1}],next_cursor:null}}));
 let release11:()=>void=()=>{},release12:()=>void=()=>{};
 const gate11=new Promise<void>(resolve=>{release11=resolve}),gate12=new Promise<void>(resolve=>{release12=resolve});
 await page.route('**/coleccion/11-*.webp',async route=>{await gate11;await route.continue().catch(()=>{})});
 await page.route('**/coleccion/12-*.webp',async route=>{await gate12;await route.continue().catch(()=>{})});
 await page.evaluate(()=>window.dispatchEvent(new Event('atelier:models-updated')));
 const card=page.locator('.catalog-card').filter({hasText:'Modelo de carga lenta'});
 const next=card.getByRole('button',{name:'Foto siguiente de Modelo de carga lenta'});
 const first=card.getByRole('img',{name:'Modelo de carga lenta',exact:true});
 await expect(first).toBeVisible();
 await expect.poll(()=>first.evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
 try{
  await next.click();
  await expect(card.getByRole('img',{name:'Modelo de carga lenta · Espalda'})).toHaveCount(1);
  await expect(card.locator('.photo-outgoing img')).toHaveAttribute('src','/coleccion/1-432.webp');
  expect(await card.locator('.photo-outgoing img').evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await next.click();
  const detail=card.getByRole('img',{name:'Modelo de carga lenta · Detalle del cuello'});
  await expect(detail).toHaveCount(1);
  await expect(card.locator('.photo-outgoing img')).toHaveAttribute('src','/coleccion/1-432.webp');
  release11(); // Stale request must not replace the latest requested image.
  await tabs.getByRole('button',{name:'Modelos',exact:true}).click();
  await expect(card).toBeHidden();
  release12();
  await tabs.getByRole('button',{name:'Catálogo visual',exact:true}).click();
  await expect(detail).toBeVisible();
  await expect.poll(()=>detail.evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(card.locator('.photo-outgoing')).toHaveCount(0);
  await expect(card.locator('.photo-incoming')).toHaveCount(0);
  expect(await detail.evaluate(img=>getComputedStyle(img.parentElement!).animationName)).toBe('none');
 }finally{release11();release12();}
});
