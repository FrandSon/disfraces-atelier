import {test,expect} from '@playwright/test';

test('navegación M5/M1 elegida: acceso, recuperación y movimiento real',async({page},info)=>{
 const user=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
 test.skip(!user||!password,'Laboratorio PostgreSQL aislado');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.goto('/');
 await page.getByLabel('Usuario').fill(user!+'-admin');
 await page.getByLabel('Contraseña',{exact:true}).fill(password!);
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Catálogo visual',exact:true})).toBeVisible();
 const header=page.getByRole('banner'),nav=page.getByRole('navigation',{name:'Navegación principal'});
 if(info.project.name==='mobile-320'){
  const menu=page.getByRole('button',{name:'Menú principal'});
  await expect(menu).toHaveCount(0);
  await expect(header.getByRole('button',{name:'Cambiar contraseña'})).toHaveCount(0);
  const logout=header.getByRole('button',{name:'Cerrar sesión'});
  await expect(logout).toBeVisible();
  const brand=header.getByRole('button',{name:'Atelier · Inicio'});
  expect((await logout.boundingBox())!.x).toBeGreaterThan((await brand.boundingBox())!.x);
  await expect(nav.getByRole('button')).toHaveCount(4);
  for(const label of ['Inventario','Tickets','Devoluciones','Más'])await expect(nav.getByRole('button',{name:label,exact:true})).toBeVisible();
  // Exercise actual scrolling with enough content to hide the footer. Only
  // the catalogue READ is enlarged for this deterministic navigation fixture.
  const models=Array.from({length:25},(_,i)=>({id:'90000000-0000-4000-8000-'+String(i).padStart(12,'0'),name:'Modelo de navegación '+i,category:'Prueba',description:'Dato ficticio de navegación y reflow',active:true,version:1}));
  await page.route('**/api/v1/models?limit=25',route=>route.fulfill({json:{items:models,next_cursor:null}}));
  await page.evaluate(()=>window.dispatchEvent(new Event('atelier:models-updated')));
  await expect(page.getByRole('button',{name:'Ver modelo Modelo de navegación 24'})).toBeAttached();
  const reveal=page.getByRole('button',{name:'Mostrar navegación'});
  await page.mouse.move(150,510);await page.mouse.wheel(0,690);
  await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(100);
  await expect(reveal).toBeVisible();
  await expect(nav.getByRole('button',{name:'Tickets',exact:true})).toHaveCount(0);
  await page.mouse.wheel(0,-420);
  await expect(nav.getByRole('button',{name:'Tickets',exact:true})).toBeVisible();
  await page.mouse.wheel(0,650);
  await expect(reveal).toBeVisible();
  await reveal.focus();await page.keyboard.press('Enter');
  await expect(nav.getByRole('button',{name:'Más',exact:true})).toBeVisible();
  await nav.getByRole('button',{name:'Más',exact:true}).click();
  const sheet=page.getByRole('dialog',{name:'Más opciones'});
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('button',{name:'Tablero y auditoría'})).toBeVisible();
  await expect(sheet.getByRole('button',{name:'Administración'})).toBeVisible();
  await expect(sheet.getByRole('button',{name:'Cambiar contraseña'})).toBeVisible();
  await expect(sheet.getByRole('button',{name:'Cerrar sesión'})).toHaveCount(0);
  await sheet.getByRole('checkbox',{name:'Mantener navegación visible'}).check();
  await sheet.getByRole('button',{name:'Cerrar menú'}).click();
  await expect(sheet).toHaveCount(0);
  await page.mouse.wheel(0,650);
  await expect(nav.getByRole('button',{name:'Tickets',exact:true})).toBeVisible();
  await expect(reveal).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await logout.click();
 }else{
  await expect(header.getByRole('button',{name:'Cerrar sesión'})).toHaveCount(0);
  await expect(header.getByRole('button',{name:'Cambiar contraseña'})).toHaveCount(0);
  const trigger=header.getByRole('button',{name:'Menú principal'});
  await expect(trigger).toHaveAttribute('aria-expanded','false');
  await expect(nav).toHaveCount(0);
  const content=page.locator('[data-active-view=true]');
  const initialContent=(await content.boundingBox())!;
  expect(initialContent.x).toBeLessThan(10);
  const svg=trigger.locator('svg');
  const initial=await svg.evaluate(node=>Array.from(node.querySelectorAll('line,path,polyline')).map(s=>({tr:getComputedStyle(s).transform,d:getComputedStyle(s).d,attr:s.getAttribute('d')})));
  const trace=page.evaluate(()=>new Promise<{x:number;width:number;icon:string}[]>(resolve=>{
   const samples:{x:number;width:number;icon:string}[]=[];const end=performance.now()+850;
   const frame=()=>{const panel=document.querySelector('#navigation');const icon=document.querySelector('button[aria-label="Menú principal"] svg');
    if(panel&&icon){const box=panel.getBoundingClientRect();samples.push({x:box.x,width:box.width,icon:Array.from(icon.querySelectorAll('line,path,polyline')).map(s=>getComputedStyle(s).transform+' '+getComputedStyle(s).d).join('|')})}
    if(performance.now()<end)requestAnimationFrame(frame);else resolve(samples)
   };frame();
  }));
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded','true');
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('button',{name:'Cambiar contraseña'})).toBeVisible();
  await expect(nav.getByRole('button',{name:'Cerrar sesión'})).toBeVisible();
  const samples=await trace;
  expect(samples.length).toBeGreaterThan(2);
  expect(Math.max(...samples.map(v=>v.x))-Math.min(...samples.map(v=>v.x))>1 || Math.max(...samples.map(v=>v.width))-Math.min(...samples.map(v=>v.width))>1).toBe(true);
  const after=await svg.evaluate(node=>Array.from(node.querySelectorAll('line,path,polyline')).map(s=>({tr:getComputedStyle(s).transform,d:getComputedStyle(s).d,attr:s.getAttribute('d')})));
  expect(after).not.toEqual(initial);
  await expect.poll(async()=>((await content.boundingBox())?.x??0)-initialContent.x).toBeGreaterThan(220);
  await trigger.click();
  await expect.poll(async()=>Math.abs(((await content.boundingBox())?.x??0)-initialContent.x)).toBeLessThan(2);
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(nav).toHaveCount(0);
  await trigger.click();
  await expect(nav).toBeVisible();
  await expect.poll(async()=>((await content.boundingBox())?.x??0)-initialContent.x).toBeGreaterThan(220);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await nav.getByRole('button',{name:'Cambiar contraseña'}).click();
  await expect(page.getByRole('heading',{name:'Cambiar contraseña'})).toBeVisible();
  await header.getByRole('button',{name:'Atelier · Inicio'}).click();
  await expect(page.getByRole('heading',{name:'Catálogo visual',exact:true})).toBeVisible();
  if(await trigger.getAttribute('aria-expanded')==='false')await trigger.click();
  await page.getByRole('navigation',{name:'Navegación principal'}).getByRole('button',{name:'Cerrar sesión'}).click();
 }
 await expect(page.getByRole('heading',{name:'Iniciar sesión',exact:true})).toBeVisible();
});
