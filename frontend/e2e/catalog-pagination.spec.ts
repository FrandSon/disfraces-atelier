import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {readFileSync} from 'node:fs';

const ids=JSON.parse(readFileSync(new URL('../../backend/scripts/demo_models.json',import.meta.url),'utf8')) as Record<string,string>;
const fixture=Array.from({length:13},(_,i)=>({id:ids[String(i+1)]??'90000000-0000-4000-8000-'+String(i).padStart(12,'0'),name:'Colección ficticia '+(i+1),category:i%2===0?'Época':'Fantasía',description:'Modelo de demostración para el recorrido de paginación.',active:true,version:1}));

test('paginación visual móvil (cinco) y escritorio (seis), transición, recuperación y accesibilidad',async({page},info)=>{
 const mobile=info.project.name==='mobile-320';
 const pageSize=mobile?5:6;
 const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
 test.skip(!username||!password,'Laboratorio PostgreSQL aislado');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.goto('/');
 await page.getByLabel('Usuario').fill(username!);
 await page.getByLabel('Contraseña',{exact:true}).fill(password!);
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
 const search=page.getByLabel('Buscar en modelos cargados');
 await expect(search).toBeVisible();
 // The same authenticated catalog read seam as the existing image tests:
 // deterministic fixture, photos from real bundled assets, no mutation stub.
 await page.route('**/api/v1/models?limit=25',route=>route.fulfill({json:{items:fixture,next_cursor:null}}));
 await page.evaluate(()=>window.dispatchEvent(new Event('atelier:models-updated')));
 const cards=page.locator('.catalog-card:visible');
 const nav=page.getByRole('navigation',{name:'Paginación del catálogo'});
 const number=(value:number)=>nav.getByRole('button',{name:'Página '+value,exact:true});
 const next=nav.getByRole('button',{name:'Página siguiente'});
 const previous=nav.getByRole('button',{name:'Página anterior'});
 const heading=page.getByRole('heading',{name:'Catálogo visual',exact:true});
 await expect(page.getByRole('button',{name:'Ver modelo Colección ficticia 1',exact:true})).toBeVisible();
 await expect(cards).toHaveCount(pageSize);
 await expect(number(1)).toHaveAttribute('aria-current','page');
 await expect(previous).toBeDisabled();
 if(!mobile){
  const boxes=await cards.evaluateAll(nodes=>nodes.map(node=>{const box=node.getBoundingClientRect();return {x:Math.round(box.x),y:Math.round(box.y)}}));
  expect(new Set(boxes.map(box=>box.x)).size).toBe(3);
  expect(new Set(boxes.map(box=>box.y)).size).toBe(2);
 }
 await nav.scrollIntoViewIfNeeded();
 await expect(nav).toBeVisible();
 await expect(page.getByRole('button',{name:'Volver al inicio de la página'})).toHaveCount(0);
 const geometry=await nav.getByRole('button').evaluateAll(buttons=>buttons.map(button=>{
  const box=button.getBoundingClientRect();
  return {width:box.width,height:box.height,background:getComputedStyle(button).backgroundColor};
 }));
 expect(geometry.every(control=>control.width>=44&&control.height>=44&&control.background==='rgba(0, 0, 0, 0)')).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('catalog-pagination-controls.png')});

 // Sample actual computed transforms after the animation starts. A frozen
 // screenshot or CSS class alone is not proof of visible motion.
 const samples=page.evaluate(()=>new Promise<number[]>(resolve=>{
  const values:number[]=[];
  document.addEventListener('animationstart',event=>{
   if(event.animationName!=='atelier-page-next'||!(event.target instanceof HTMLElement))return;
   const node=event.target,began=performance.now();
   const sample=()=>{
    values.push(new DOMMatrixReadOnly(getComputedStyle(node).transform).m42);
    if(performance.now()-began<350)requestAnimationFrame(sample);else resolve(values);
   };
   sample();
  },{signal:AbortSignal.timeout(2100)});
  setTimeout(()=>resolve(values),1900);
 }));
 await number(2).click();
 await expect(number(2)).toHaveAttribute('aria-current','page');
 await expect(heading).toBeFocused();
 await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeLessThan(3);
 await expect(cards).toHaveCount(pageSize);
 const motion=await samples;
 expect(motion.length).toBeGreaterThan(3);
 expect(Math.max(...motion)).toBeGreaterThan(3);
 expect(Math.abs(motion.at(-1)!)).toBeLessThan(1);
 const card=cards.filter({has:page.getByRole('heading',{name:'Colección ficticia 7',exact:true})});
 const open=card.getByRole('button',{name:'Ver modelo Colección ficticia 7'});
 const image=card.getByRole('img',{name:'Colección ficticia 7',exact:true});
 await expect(image).toBeVisible();
 if(mobile){
  await image.scrollIntoViewIfNeeded();
  const box=(await image.boundingBox())!;
  const x=Math.round(box.x+box.width*.74),y=Math.round(box.y+box.height*.48);
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-85,y}]});
  await expect.poll(()=>image.evaluate(node=>new DOMMatrixReadOnly(getComputedStyle(node.parentElement!).transform).m41)).toBeLessThan(-45);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await cdp.detach();
 }else await card.getByRole('button',{name:'Foto siguiente de Colección ficticia 7'}).click();
 await expect(card.getByRole('img',{name:'Colección ficticia 7 · Detalle del frente',exact:true})).toBeVisible();
 await expect(open).toBeVisible();
 // Detail return must restore the same page and triggering model.
 await open.click();
 const back=page.getByRole('button',{name:'Volver al catálogo visual'});
 await expect(back).toBeFocused();
 await back.click();
 await expect(number(2)).toHaveAttribute('aria-current','page');
 await expect(open).toBeFocused();
 await open.click();await page.goBack();
 await expect(number(2)).toHaveAttribute('aria-current','page');
 await expect(open).toBeFocused();
 await expect(card.getByRole('img',{name:'Colección ficticia 7 · Detalle del frente',exact:true})).toBeVisible();

 if(!mobile){
  const focused=page.getByRole('button',{name:'Ver modelo Colección ficticia 12'});
  await focused.focus();
  await page.setViewportSize({width:320,height:900});
  await expect(number(3)).toHaveAttribute('aria-current','page');
  await expect(cards).toHaveCount(3);
  await expect(focused).toBeFocused();
  await page.setViewportSize({width:1280,height:900});
  await expect(number(2)).toHaveAttribute('aria-current','page');
  await expect(cards).toHaveCount(6);
  await expect(focused).toBeFocused();
 }
 await page.emulateMedia({reducedMotion:'reduce'});
 await next.focus();await page.keyboard.press('Enter');
 await expect(number(3)).toHaveAttribute('aria-current','page');
 await expect(cards).toHaveCount(mobile?3:1);
 await expect(next).toBeDisabled();
 await expect(heading).toBeFocused();
 expect(await page.evaluate(()=>window.scrollY)).toBe(0);
 expect(await cards.first().locator('..').evaluate(node=>getComputedStyle(node).animationName)).toBe('none');
 await search.fill('Época');
 await expect(search).toBeFocused();
 await expect(number(1)).toHaveAttribute('aria-current','page');
 await expect(cards).toHaveCount(pageSize);
 await next.click();
 await expect(cards).toHaveCount(mobile?2:1);
 await expect(search).toHaveValue('Época');
 await expect(number(2)).toHaveAttribute('aria-current','page');
 const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
 expect(results.violations).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath('catalog-pagination-filtered.png')});
});
