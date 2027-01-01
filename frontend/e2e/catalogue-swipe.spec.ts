import {test,expect,type CDPSession,type Locator,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';

const models=JSON.parse(readFileSync(new URL('../../backend/scripts/demo_models.json',import.meta.url),'utf8')) as Record<string,string>;
type Point={x:number;y:number};
async function touch(cdp:CDPSession,type:'touchStart'|'touchMove'|'touchEnd'|'touchCancel',point?:Point){
 await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:point?[{...point,id:1}]:[]});
}
async function center(photo:Locator,right=true){
 await photo.scrollIntoViewIfNeeded();
 const b=await photo.boundingBox();
 if(!b)throw new Error('Foto fuera de la vista');
 return {x:Math.round(b.x+b.width*(right ? .72 : .28)),y:Math.round(b.y+b.height*.48)};
}
async function translation(photo:Locator){
 return photo.evaluate(img=>new DOMMatrixReadOnly(getComputedStyle(img.parentElement!).transform).m41);
}
async function signIn(page:Page){
 const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
 test.skip(!username||!password,'Laboratorio PostgreSQL aislado');
 await page.goto('/');
 await page.getByLabel('Usuario').fill(username!+'-admin');
 await page.getByLabel('Contraseña',{exact:true}).fill(password!);
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
 await expect(page.getByLabel('Buscar en modelos cargados')).toBeVisible();
 await page.route('**/api/v1/models?limit=25',route=>route.fulfill({json:{
  items:['1','2','3'].map((id,i)=>({id:models[id],name:'Modelo táctil '+(i+1),category:'Demostración',description:'Sintético',active:true,version:1})),next_cursor:null
 }}));
 await page.evaluate(()=>window.dispatchEvent(new Event('atelier:models-updated')));
}
test('arrastre táctil continuo, cancelación, scroll vertical y ficha del catálogo',async({page})=>{
 test.skip(page.viewportSize()!.width>=700,'Gesto táctil: proyecto móvil');
 await page.emulateMedia({reducedMotion:'no-preference'});
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 await signIn(page);
 const card=page.locator('.catalog-card').filter({hasText:'Modelo táctil 1'});
 const first=card.getByRole('img',{name:'Modelo táctil 1',exact:true});
 const next=card.getByRole('img',{name:'Modelo táctil 1 · Espalda',exact:true});
 const open=card.getByRole('button',{name:'Ver modelo Modelo táctil 1'});
 await expect(first).toBeVisible();
 const start=await center(first);
 await touch(cdp,'touchStart',start);
 await touch(cdp,'touchMove',{x:start.x-32,y:start.y});
 await expect.poll(()=>translation(first)).toBeLessThan(-15);
 await touch(cdp,'touchMove',{x:start.x-90,y:start.y+2});
 await expect.poll(()=>translation(first)).toBeLessThan(-65);
 // Warm neighbor: the release transition starts where the finger left it,
 // rather than restarting from the initial two-photo position.
 await expect.poll(()=>card.locator('.photo-swipe-preview img').evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
 await page.evaluate(()=>{
  const state=window as Window&{swipeSamples?:number[]};state.swipeSamples=[];
  document.addEventListener('animationstart',event=>{
   if(!(event.target instanceof Element)||!event.target.matches('.photo-outgoing')||event.animationName!=='atelier-photo-swipe-out')return;
   const node=event.target,began=performance.now();
   function sample(){
    state.swipeSamples?.push(new DOMMatrixReadOnly(getComputedStyle(node).transform).m41);
    if(node.isConnected&&performance.now()-began<310)requestAnimationFrame(sample);
   }
   sample();
  },{signal:AbortSignal.timeout(1800)});
 });
 await touch(cdp,'touchEnd');
 await expect(next).toBeVisible();
 await expect.poll(()=>translation(next)).toBeCloseTo(0,0);
 await expect(card.locator('.photo-outgoing')).toHaveCount(0);
 await expect(open).toBeVisible();
 await expect(page.getByRole('button',{name:'Volver al catálogo visual'})).toHaveCount(0);
 const samples=await page.evaluate(()=>(window as Window&{swipeSamples?:number[]}).swipeSamples??[]);
 expect(samples.length).toBeGreaterThan(2);
 expect(samples[0]).toBeLessThan(-55);
 expect(samples[0]).toBeGreaterThan(-180);
 expect(Math.min(...samples)).toBeLessThan(samples[0]-30);
 console.log('Foto saliente tras soltar: '+Math.round(samples[0])+' → '+Math.round(Math.min(...samples))+' px');

 // The opposite swipe goes to the previous image, never opening the card.
 const reverse=await center(next,false);
 await touch(cdp,'touchStart',reverse);
 await touch(cdp,'touchMove',{x:reverse.x+85,y:reverse.y});
 await expect.poll(()=>translation(next)).toBeGreaterThan(55);
 await touch(cdp,'touchEnd');
 await expect(first).toBeVisible();
 await expect.poll(()=>translation(first)).toBeCloseTo(0,0);
 await expect(card.locator('.photo-outgoing')).toHaveCount(0);
 await card.getByRole('button',{name:'Foto siguiente de Modelo táctil 1'}).click();
 await expect(next).toBeVisible();
 await expect.poll(()=>translation(next)).toBeCloseTo(0,0);
 await expect(card.locator('.photo-outgoing')).toHaveCount(0);

 // Ambiguous diagonal travel is not a tap, horizontal selection or route.
 const diagonal=await center(next);
 await touch(cdp,'touchStart',diagonal);
 await touch(cdp,'touchMove',{x:diagonal.x-36,y:diagonal.y-31});
 await touch(cdp,'touchEnd');
 await expect(open).toBeVisible();
 await expect(next).toBeVisible();
 await expect(page.getByRole('button',{name:'Volver al catálogo visual'})).toHaveCount(0);

 // Short or interrupted movements must neither select nor activate the
 // stretched card button. The outgoing transition returns to its origin.
 let release12:()=>void=()=>{};
 const gate12=new Promise<void>(resolve=>{release12=resolve});
 await page.route('**/coleccion/12-*.webp',async route=>{await gate12;await route.continue().catch(()=>{})});
 const short=await center(next);
 await touch(cdp,'touchStart',short);
 await touch(cdp,'touchMove',{x:short.x-28,y:short.y});
 await touch(cdp,'touchEnd');
 await expect.poll(()=>translation(next)).toBeCloseTo(0,0);
 await expect(open).toBeVisible();
 await touch(cdp,'touchStart',short);
 await touch(cdp,'touchMove',{x:short.x-88,y:short.y});
 await expect.poll(()=>translation(next)).toBeLessThan(-55);
 await touch(cdp,'touchCancel');
 await expect.poll(()=>translation(next)).toBeCloseTo(0,0);

 // A second finger abandons the horizontal gesture, permitting ordinary
 // platform gestures such as pinch zoom. No synthetic selection is made.
 await touch(cdp,'touchStart',short);
 await touch(cdp,'touchMove',{x:short.x-84,y:short.y});
 await expect.poll(()=>translation(next)).toBeLessThan(-55);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:short.x-84,y:short.y},{id:2,x:short.x,y:short.y+30}]});
 await touch(cdp,'touchEnd');
 await expect.poll(()=>translation(next)).toBeCloseTo(0,0);
 await expect(open).toBeVisible();

 // Edge-originating movement is not claimed by this component (the OS/browser
 // can decide whether to handle its own Back gesture).
 await touch(cdp,'touchStart',{x:18,y:short.y});
 await touch(cdp,'touchMove',{x:108,y:short.y});
 expect(await translation(next)).toBeCloseTo(0,0);
 await touch(cdp,'touchEnd');
 await expect(open).toBeVisible();
 await expect(next).toBeVisible();

 // Slow target: the decoded previous photo remains visible; when loading
 // is released, selection completes and arrows still work.
 try{
  await touch(cdp,'touchStart',short);
  await touch(cdp,'touchMove',{x:short.x-91,y:short.y});
  await expect.poll(()=>translation(next)).toBeLessThan(-60);
  await touch(cdp,'touchEnd');
  const third=card.getByRole('img',{name:'Modelo táctil 1 · Detalle del cuello',exact:true});
  await expect(third).toHaveCount(1);
  const preserved=card.locator('.photo-outgoing img');
  await expect(preserved).toHaveAttribute('src','/coleccion/11-432.webp');
  expect(await preserved.evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect.poll(()=>translation(preserved)).toBeCloseTo(0,0);
  release12();
  await expect.poll(()=>third.evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect.poll(()=>translation(third)).toBeCloseTo(0,0);
  await expect(card.locator('.photo-outgoing')).toHaveCount(0);
  // A failed asset must not lock the carousel; the visible controls recover.
  await page.route('**/coleccion/13-*.webp',route=>route.abort());
  const broken=await center(third);
  await touch(cdp,'touchStart',broken);
  await touch(cdp,'touchMove',{x:broken.x-90,y:broken.y});
  await touch(cdp,'touchEnd');
  const fallback=card.getByRole('img',{name:'Modelo táctil 1 · Detalle del cuello · Última fotografía disponible',exact:true});
  await expect(fallback).toBeVisible();
  await expect(card.getByText('No se pudo cargar esta fotografía.',{exact:false})).toBeVisible();
  expect(await fallback.evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(card.locator('.photo-outgoing')).toHaveCount(0);
  let release101:()=>void=()=>{};
  const gate101=new Promise<void>(resolve=>{release101=resolve});
  await page.route('**/coleccion/101-*.webp',async route=>{await gate101;await route.continue().catch(()=>{})});
  try{
   await card.getByRole('button',{name:'Foto siguiente de Modelo táctil 1'}).click();
   const fifth=card.getByRole('img',{name:'Modelo táctil 1 · Detalle del frente',exact:true});
   await expect(fifth).toHaveCount(1);
   const retained=card.locator('.photo-outgoing img');
   await expect(retained).toHaveAttribute('src','/coleccion/12-432.webp');
   expect(await retained.evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
   release101();
   await expect.poll(()=>fifth.evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
   await expect(card.locator('.photo-outgoing')).toHaveCount(0);
  }finally{release101()}
  await card.getByRole('button',{name:'Foto anterior de Modelo táctil 1'}).click();
  await expect(card.getByRole('img',{name:'Modelo táctil 1 · Detalle del frente · Última fotografía disponible',exact:true})).toBeVisible();
  await card.getByRole('button',{name:'Foto anterior de Modelo táctil 1'}).click();
  await expect(third).toBeVisible();
  await expect(card.locator('.photo-outgoing')).toHaveCount(0);
  await card.getByRole('button',{name:'Foto anterior de Modelo táctil 1'}).click();
  await expect(next).toBeVisible();
  await expect(card.locator('.photo-outgoing')).toHaveCount(0);
 }finally{release12();await page.unroute('**/coleccion/13-*.webp')}

 // A vertical touch on the photo remains native scrolling with no route change.
 const vertical=await center(next);
 const before=await page.evaluate(()=>window.scrollY);
 await touch(cdp,'touchStart',vertical);
 for(let i=1;i<=5;i++)await touch(cdp,'touchMove',{x:vertical.x+2,y:vertical.y-i*16});
 await touch(cdp,'touchEnd');
 await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(before+20);
 await expect(open).toBeVisible();
 await expect(next).toBeVisible();

 // A normal tap still opens the model. Its hero photo supports the same
 // direct manipulation and visible thumbnail alternatives.
 const tap=await center(next);
 await touch(cdp,'touchStart',tap);
 await touch(cdp,'touchEnd');
 await expect(page.getByRole('button',{name:'Volver al catálogo visual'})).toBeVisible();
 const detail=page.locator('.product-detail');
 const hero=detail.getByRole('img',{name:'Modelo táctil 1 · Frente',exact:true});
 const back=detail.getByRole('img',{name:'Modelo táctil 1 · Espalda',exact:true});
 const heroStart=await center(hero);
 await touch(cdp,'touchStart',heroStart);
 await touch(cdp,'touchMove',{x:heroStart.x-87,y:heroStart.y});
 await expect.poll(()=>translation(hero)).toBeLessThan(-50);
 await touch(cdp,'touchEnd');
 await expect(back).toBeVisible();
 await expect.poll(()=>translation(back)).toBeCloseTo(0,0);
 await expect(detail.getByRole('button',{name:'Espalda',exact:true})).toHaveAttribute('aria-pressed','true');

 await page.emulateMedia({reducedMotion:'reduce'});
 const reducedStart=await center(back);
 await touch(cdp,'touchStart',reducedStart);
 await touch(cdp,'touchMove',{x:reducedStart.x-80,y:reducedStart.y});
 expect(await translation(back)).toBeCloseTo(0,0);
 await touch(cdp,'touchEnd');
 const third=detail.getByRole('img',{name:'Modelo táctil 1 · Detalle del cuello',exact:true});
 await expect(third).toBeVisible();
 expect(await translation(third)).toBeCloseTo(0,0);
 expect(await third.evaluate(img=>getComputedStyle(img.parentElement!).animationName)).toBe('none');
 await detail.getByRole('button',{name:'Frente',exact:true}).click();
 await expect(hero).toBeVisible();
});
