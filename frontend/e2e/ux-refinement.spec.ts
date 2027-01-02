import {test,expect,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {openNavigation,signOut} from './navigation';
import {readFileSync} from 'node:fs';
const demoModels=JSON.parse(readFileSync(new URL('../../backend/scripts/demo_models.json',import.meta.url),'utf8')) as Record<string,string>;

async function signIn(page:Page,admin=false){
 const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
 test.skip(!username||!password,'Laboratorio PostgreSQL aislado');
 await page.goto('/');
 await page.getByLabel('Usuario').fill(username!+(admin?'-admin':''));
 await page.getByLabel('Contraseña',{exact:true}).fill(password!);
 const csrf=page.waitForResponse(response=>response.url().endsWith('/api/v1/auth/csrf'));
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
 expect((await csrf).status(),'Emisión de pre-sesión HTTP').toBe(200);
 await expect(page.getByLabel('Buscar en modelos cargados')).toBeVisible();
 return username!;
}
const tabs=(page:Page)=>page.getByRole('group',{name:'Apartados del catálogo'});

test('inicio, historial, pestaña y marca distinguen lista y ficha',async({page})=>{
 const user=await signIn(page);
 const search=page.getByLabel('Buscar en modelos cargados');
 await search.fill('Modelo T11');
 const open=page.getByRole('button',{name:'Ver modelo Modelo T11 '+user});
 await open.click();
 const back=page.getByRole('button',{name:'Volver al catálogo visual'});
 await expect(back).toBeFocused();await back.click();await expect(open).toBeFocused();
 await expect(search).toHaveValue('Modelo T11');
 await open.click();await page.goBack();await expect(search).toBeVisible();
 await page.goForward();await expect(back).toBeVisible();
 await tabs(page).getByRole('button',{name:'Modelos'}).click();
 await tabs(page).getByRole('button',{name:'Catálogo visual'}).click();
 await expect(search).toBeVisible();await expect(back).toHaveCount(0);
 await open.click();await openNavigation(page);
 await page.getByRole('navigation',{name:'Navegación principal'}).getByRole('button',{name:'Tickets',exact:true}).click();
 await page.getByRole('button',{name:'Atelier · Inicio'}).click();
 await expect(search).toBeVisible();await expect(back).toHaveCount(0);
 await signOut(page);
});

test('fotografías independientes y tarjeta alcanzable con teclado',async({page},info)=>{
 const user=await signIn(page);
 await page.getByLabel('Buscar en modelos cargados').fill('Modelo E2E '+user);
 await expect(page.getByRole('button',{name:'Ver modelo Modelo E2E '+user})).toBeVisible();
 await page.getByLabel('Buscar en modelos cargados').clear();
 // Only the catalog read is a fixture, linked to actual bundled demo images.
 // All role/session checks continue against the real lab backend.
 await page.route('**/api/v1/models?limit=25',route=>route.fulfill({json:{items:[{id:demoModels['1'],name:'Modelo ilustrativo',category:'Demostración',description:'Datos sintéticos',active:true,version:1}],next_cursor:null}}));
 await tabs(page).getByRole('button',{name:'Modelos'}).click();
 // Force refresh via the same public models-updated notification used by a successful edit.
 await page.evaluate(()=>window.dispatchEvent(new Event('atelier:models-updated')));
 await tabs(page).getByRole('button',{name:'Catálogo visual'}).click();
 const open=page.getByRole('button',{name:'Ver modelo Modelo ilustrativo'});
 await expect(open).toBeVisible();
 const next=page.getByRole('button',{name:'Foto siguiente de Modelo ilustrativo'});
 // Read both rectangles in a single frame. The page can legitimately be
 // entering while the controls already are interactive.
 const geometry=await next.evaluate(button=>{
  const image=button.closest('article')?.querySelector('img[alt="Modelo ilustrativo"]');
  const heroBox=image?.getBoundingClientRect(),nextBox=button.getBoundingClientRect();
  return {distance:heroBox?nextBox.y-heroBox.bottom:-Infinity,height:nextBox.height};
 });
 expect(geometry.distance).toBeGreaterThanOrEqual(-1);
 expect(geometry.height).toBeGreaterThanOrEqual(44);
 await next.click();
 await expect(page.getByRole('img',{name:'Modelo ilustrativo · Espalda'})).toBeVisible();
 await expect(open).toBeVisible();
 await open.focus();await page.keyboard.press('ArrowRight');
 await expect(page.getByRole('img',{name:'Modelo ilustrativo · Detalle del cuello'})).toBeVisible();
 if(info.project.name==='mobile-320'){
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  const image=page.getByRole('img',{name:'Modelo ilustrativo · Detalle del cuello'});
  // Visibility follows the logical selection before the previous slide has
  // finished moving. Touch is deliberately eligible only when it is still.
  const card=page.locator('.catalog-card').filter({has:open});
  await expect(card.locator('.photo-outgoing,.photo-incoming,.photo-awaiting')).toHaveCount(0);
  await expect.poll(()=>image.evaluate(img=>(img as HTMLImageElement).complete&&(img as HTMLImageElement).naturalWidth>0)).toBe(true);
  await image.scrollIntoViewIfNeeded();
  const rect=(await image.boundingBox())!;
  const y=Math.round(rect.y+rect.height*.3),x=Math.round(rect.x+rect.width*.7);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-80,y,id:1}]});
  await expect.poll(()=>image.evaluate(img=>new DOMMatrixReadOnly(getComputedStyle(img.parentElement!).transform).m41)).toBeLessThan(-40);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect(page.getByRole('img',{name:'Modelo ilustrativo · En uso'})).toBeVisible();
  await expect(open).toBeVisible();
  await cdp.detach();
 }

 const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
 expect(results.violations).toEqual([]);
 await page.screenshot({path:info.outputPath('ux-catalogo.png')});
 await open.focus();await page.keyboard.press('Enter');
 await expect(page.getByRole('button',{name:'Volver al catálogo visual'})).toBeVisible();
});

test('edición cercana, descarte explícito y contacto protegido',async({page},info)=>{
 const user=await signIn(page,true);
 await tabs(page).getByRole('button',{name:'Modelos'}).click();
 const edit=page.getByRole('button',{name:'Editar modelo Modelo E2E '+user});
 await edit.click();
 const dialog=page.getByRole('dialog',{name:'Editar Modelo E2E '+user});
 await expect(dialog).toBeVisible();
 await page.screenshot({path:info.outputPath('ux-edicion.png')});
 const input=dialog.getByLabel('Nombre',{exact:true});
 await input.fill('Cambio sin guardar');
 await page.keyboard.press('Escape');
 await expect(dialog.getByRole('heading',{name:'¿Descartar los cambios sin guardar?'})).toBeVisible();
 await dialog.getByRole('button',{name:'Seguir editando'}).click();
 await expect(input).toHaveValue('Cambio sin guardar');
 await dialog.getByRole('button',{name:'Cerrar edición'}).click();
 await dialog.getByRole('button',{name:'Descartar cambios'}).click();
 await expect(edit).toBeFocused();
 await tabs(page).getByRole('button',{name:'Clientes'}).click();
 const contact=page.getByRole('button',{name:'Ver contacto de Cliente E2E '+user});
 await contact.click();
 const details=page.getByRole('dialog',{name:'Contacto del cliente'});
 await expect(details.getByText('0000000000',{exact:true})).toBeVisible();
 const contactBox=await details.boundingBox();
 const viewport=page.viewportSize()!;
 expect(contactBox!.width).toBeLessThan(viewport.width);
 expect(contactBox!.height).toBeLessThan(viewport.height*.6);
 await page.keyboard.press('Tab');
 expect(await details.evaluate(dialog=>dialog.contains(document.activeElement))).toBe(true);
 await page.keyboard.press('Shift+Tab');
 expect(await details.evaluate(dialog=>dialog.contains(document.activeElement))).toBe(true);
 await page.goBack();
 await expect(details).toHaveCount(0);
 await expect(contact).toBeFocused();
 await expect(page.getByText('0000000000',{exact:true})).toHaveCount(0);
});

test('historial restaura cada exploración y el panel admite backdrop sin perder foco',async({page},info)=>{
 const user=await signIn(page);
 await page.getByLabel('Buscar en modelos cargados').fill('Modelo E2E '+user);
 await expect(page.getByRole('button',{name:'Ver modelo Modelo E2E '+user})).toBeVisible();
 await page.getByLabel('Buscar en modelos cargados').clear();
 const fixtures=Array.from({length:22},(_,i)=>({id:'90000000-0000-4000-8000-'+String(i).padStart(12,'0'),name:(i<20?'Clase A ':'Clase B ')+i,category:'Prueba',description:'Registro sintético de interfaz. '.repeat(30),active:true,version:1}));
 await page.route('**/api/v1/models?limit=25',route=>route.fulfill({json:{items:fixtures,next_cursor:null}}));
 await page.evaluate(()=>window.dispatchEvent(new Event('atelier:models-updated')));
 const search=page.getByLabel('Buscar en modelos cargados');
 await search.fill('Clase A');
 await page.getByRole('navigation',{name:'Paginación del catálogo'}).getByRole('button',{name:'Página 4'}).click();
 const first=page.getByRole('button',{name:'Ver modelo Clase A 19'});
 // Page 4 enters 14px below its final position and resets scroll smoothly.
 // Capture the user's stable exploration position, not a transient frame
 // before Playwright rechecks actionability and scrolls the card for clicking.
 await expect(page.locator('.products[data-pagination-motion]')).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(0);
 await first.scrollIntoViewIfNeeded();
 const offset=await page.evaluate(()=>window.scrollY);
 expect(offset).toBeGreaterThan(0);
 let observeClick:(value:number)=>void=()=>{};
 const clickedOffset=new Promise<number>(resolve=>{observeClick=resolve});
 await page.exposeFunction('recordCatalogClickScroll',observeClick);
 await first.evaluate(button=>button.addEventListener('click',()=>{
  void (window as Window&{recordCatalogClickScroll:(value:number)=>Promise<void>}).recordCatalogClickScroll(window.scrollY);
 },{capture:true,once:true}));
 await first.click();
 // Verify sampling captured the actual click-time position. Restore must
 // still equal it exactly; neither animation nor rounding is tolerated.
 expect(await clickedOffset).toBe(offset);
 const back=page.getByRole('button',{name:'Volver al catálogo visual'});
 await tabs(page).getByRole('button',{name:'Catálogo visual'}).click();
 await search.fill('Clase B');
 await page.getByRole('button',{name:'Ver modelo Clase B 21'}).click();
 await page.goBack();await expect(search).toHaveValue('Clase B');
 await page.goBack();await expect(back).toBeVisible();
 await expect(page.getByRole('heading',{name:'Clase A 19',exact:true})).toBeVisible();
 await back.click();await expect(search).toHaveValue('Clase A');await expect(first).toBeFocused();
 await expect(page.getByRole('navigation',{name:'Paginación del catálogo'}).getByRole('button',{name:'Página 4'})).toHaveAttribute('aria-current','page');
 await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(offset);
 // Desktop/tablet checks of the actual drawer and reflow; mobile separately uses the X.
 if(info.project.name==='desktop-1280'){
  await page.setViewportSize({width:768,height:900});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(768);
  await tabs(page).getByRole('button',{name:'Inventario',exact:true}).click();
  const open=page.getByRole('button',{name:'Ver detalles de '+user.toUpperCase()+'-K'});
  await open.click();const dialog=page.getByRole('dialog',{name:'Detalle de unidad'});
  await expect(dialog).toBeVisible();await page.mouse.click(5,300);await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
 }
});

test('modales de edición y alta centrados, movimiento opcional y foco restaurado',async({page},info)=>{
 const user=await signIn(page,true);
 await tabs(page).getByRole('button',{name:'Modelos'}).click();
 const edit=page.getByRole('button',{name:'Editar modelo Modelo E2E '+user});
 const centered=async(name:string)=>{
  const dialog=page.getByRole('dialog',{name});
  await expect(dialog).toBeVisible();
  const viewport=page.viewportSize()!;
  await expect.poll(async()=>{
   const r=await dialog.boundingBox();
   return r?Math.max(Math.abs(r.x+r.width/2-viewport.width/2),Math.abs(r.y+r.height/2-viewport.height/2)):1000;
  }).toBeLessThan(3);
  const box=(await dialog.boundingBox())!;
  expect(box.width).toBeLessThan(viewport.width);
  expect(box.height).toBeLessThan(viewport.height);
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  return dialog;
 };
 await page.emulateMedia({reducedMotion:'no-preference'});
 // Optional instrumented local measurement (4x CPU throttling is not physical Android).
 const instrument=process.env.ATELIER_MOTION_METRICS==='1';
 const cdp=instrument?await page.context().newCDPSession(page):null;
 if(cdp&&info.project.name==='mobile-320')await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 const frames=instrument?page.evaluate(()=>new Promise<number[]>(resolve=>{
  const start=performance.now(),times:number[]=[];let previous=start;
  function frame(now:number){times.push(now-previous);previous=now;if(now-start<500)requestAnimationFrame(frame);else resolve(times)}
  requestAnimationFrame(frame);
 })):null;
 await edit.click();
 const modal=await centered('Editar Modelo E2E '+user);
 const animation=await modal.evaluate(el=>getComputedStyle(el).animationName);
 expect(animation).not.toBe('none');
 if(frames){
  const deltas=(await frames).slice(1).sort((a,b)=>a-b);
  const metrics={project:info.project.name,emulatedCpuThrottle:info.project.name==='mobile-320'?4:1,frames:deltas.length,p95Ms:deltas[Math.max(0,Math.ceil(deltas.length*.95)-1)],maxMs:deltas.at(-1)};
  console.log('MOTION_FRAME_METRICS '+JSON.stringify(metrics));
  expect(deltas.length).toBeGreaterThan(3);
  await cdp?.send('Emulation.setCPUThrottlingRate',{rate:1});await cdp?.detach();
 }
 await page.screenshot({path:info.outputPath('motion-model-modal.png')});
 const close=modal.getByRole('button',{name:'Cerrar edición'});
 const last=modal.getByLabel('Confirmo estos cambios.');
 await close.focus();await page.keyboard.press('Shift+Tab');await expect(last).toBeFocused();
 await page.keyboard.press('Tab');await expect(close).toBeFocused();
 await page.keyboard.press('Escape');await expect(modal).toHaveCount(0);await expect(edit).toBeFocused();

 await page.emulateMedia({reducedMotion:'reduce'});
 await tabs(page).getByRole('button',{name:'Inventario',exact:true}).click();
 const add=page.getByRole('button',{name:'Nueva unidad'});
 await add.click();
 const unit=await centered('Nueva unidad');
 expect(await unit.evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
 const field=unit.getByLabel('SKU de la unidad',{exact:true});
 await expect(field).toBeVisible();
 await unit.getByRole('button',{name:'Cerrar formulario'}).click();
 await expect(unit).toHaveCount(0);await expect(add).toBeFocused();

 const detailButton=page.getByRole('button',{name:'Ver detalles de '+user.toUpperCase()+'-K'});
 await detailButton.click();
 const detail=await centered('Detalle de unidad');
 await expect(detail.getByRole('heading',{name:'Detalle de unidad'})).toBeVisible();
 const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
 expect(results.violations).toEqual([]);
 await page.screenshot({path:info.outputPath('motion-unit-modal.png')});
 if(info.project.name==='mobile-320'){
  await page.setViewportSize({width:390,height:500});await centered('Detalle de unidad');
  await expect.poll(()=>detail.evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);
  await page.screenshot({path:info.outputPath('motion-unit-short.png')});
 }
 await page.keyboard.press('Escape');await expect(detail).toHaveCount(0);await expect(detailButton).toBeFocused();
});
