import {test,expect,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {openNavigation} from './navigation';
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
 await page.getByRole('navigation').getByRole('button',{name:'Tickets',exact:true}).click();
 await page.getByRole('button',{name:'Atelier · Inicio'}).click();
 await expect(search).toBeVisible();await expect(back).toHaveCount(0);
 await page.getByRole('button',{name:'Cerrar sesión'}).click();
});

test('fotografías independientes y tarjeta alcanzable con teclado',async({page},info)=>{
 const user=await signIn(page);
 await expect(page.getByRole('button',{name:'Ver modelo Modelo E2E '+user})).toBeVisible();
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
 const heroBox=await page.getByRole('img',{name:'Modelo ilustrativo',exact:true}).boundingBox();
 const nextBox=await next.boundingBox();
 expect(nextBox!.y).toBeGreaterThanOrEqual(heroBox!.y+heroBox!.height-1);
 expect(nextBox!.height).toBeGreaterThanOrEqual(44);
 await next.click();
 await expect(page.getByRole('img',{name:'Modelo ilustrativo · Espalda'})).toBeVisible();
 await expect(open).toBeVisible();
 await open.focus();await page.keyboard.press('ArrowRight');
 await expect(page.getByRole('img',{name:'Modelo ilustrativo · Detalle del cuello'})).toBeVisible();
 if(info.project.name==='mobile-320'){
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  const image=page.getByRole('img',{name:'Modelo ilustrativo · Detalle del cuello'});
  await image.scrollIntoViewIfNeeded();
  const rect=(await image.boundingBox())!;
  const y=rect.y+rect.height*.3,x=rect.x+rect.width*.7;
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-80,y}]});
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
 await expect(page.getByRole('button',{name:'Ver modelo Modelo E2E '+user})).toBeVisible();
 const fixtures=Array.from({length:20},(_,i)=>({id:'90000000-0000-4000-8000-'+String(i).padStart(12,'0'),name:(i<18?'Clase A ':'Clase B ')+i,category:'Prueba',description:'Registro sintético de interfaz',active:true,version:1}));
 await page.route('**/api/v1/models?limit=25',route=>route.fulfill({json:{items:fixtures,next_cursor:null}}));
 await page.evaluate(()=>window.dispatchEvent(new Event('atelier:models-updated')));
 const search=page.getByLabel('Buscar en modelos cargados');
 await search.fill('Clase A');
 const first=page.getByRole('button',{name:'Ver modelo Clase A 17'});
 await first.scrollIntoViewIfNeeded();
 const offset=await page.evaluate(()=>window.scrollY);
 expect(offset).toBeGreaterThan(0);
 await first.click();const back=page.getByRole('button',{name:'Volver al catálogo visual'});
 await tabs(page).getByRole('button',{name:'Catálogo visual'}).click();
 await search.fill('Clase B');
 await page.getByRole('button',{name:'Ver modelo Clase B 19'}).click();
 await page.goBack();await expect(search).toHaveValue('Clase B');
 await page.goBack();await expect(back).toBeVisible();
 await expect(page.getByRole('heading',{name:'Clase A 17',exact:true})).toBeVisible();
 await back.click();await expect(search).toHaveValue('Clase A');await expect(first).toBeFocused();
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
