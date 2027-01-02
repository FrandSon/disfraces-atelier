import {test,expect,type Page,type Route} from '@playwright/test';
import {navigateTo,openNavigation,openPassword} from './navigation';

// Tests the actual browser against a deterministic API seam. No real account,
// writes, Telegram calls, or production data.
const user='10000000-0000-4000-8000-000000000001';
const context='10000000-0000-4000-8000-000000000002';
const models=Array.from({length:25},(_,i)=>({
 id:'20000000-0000-4000-8000-'+String(i).padStart(12,'0'),
 name:'Modelo ficticio '+(i+1),category:'Colección',description:'Registro de laboratorio para desplazamiento.',active:true,version:1
}));
const tickets=Array.from({length:25},(_,i)=>({
 id:'30000000-0000-4000-8000-'+String(i).padStart(12,'0'),status:'reservado',
 pickup_date:'2027-02-01',due_date:'2027-02-02',units:[],total:'20.00'
}));
const identity=(role:'empleado'|'administrador'='empleado')=>({user_id:user,role,must_reset:false,expires_at:new Date(Date.now()+3600000).toISOString(),idle_seconds:1800});
const mfa={available:true,enabled:false,required:false,remaining_recovery_codes:0};
const telegram={available:true,linked:false,pending:true,preferences:{login:true,suspicious:true,password:true,two_factor:true}};
const headers={'X-Atelier-Session-Context':context};
async function fixture(page:Page,override?:(path:string,route:Route)=>Promise<boolean>,role:'empleado'|'administrador'='empleado'){
 await page.route('**/api/v1/**',async route=>{
  const path=new URL(route.request().url()).pathname.replace('/api/v1','');
  if(await override?.(path,route))return;
  if(path==='/auth/me')return route.fulfill({json:identity(role),headers});
  if(path==='/auth/csrf')return route.fulfill({json:{csrf:'laboratorio'}});
  if(path==='/auth/mfa')return route.fulfill({json:mfa});
  if(path==='/auth/telegram')return route.fulfill({json:telegram});
  if(path==='/models')return route.fulfill({json:{items:models,next_cursor:null}});
  if(path==='/tickets')return route.fulfill({json:{items:tickets,next_cursor:null}});
  if(path==='/units')return route.fulfill({json:{items:models.map((model,i)=>({id:'40000000-0000-4000-8000-'+String(i).padStart(12,'0'),sku:'LAB-UNIDAD-'+(i+1),model_id:model.id,size:'M',state:'disponible',physical_state:'disponible',available:true,version:1,model_active:true,pricing_ready:true})),next_cursor:null}});
  if(path==='/customers')return route.fulfill({json:{items:models.map((_,i)=>({id:'50000000-0000-4000-8000-'+String(i).padStart(12,'0'),name:'Cliente ficticio '+(i+1),masked_phone:'***123'})),next_cursor:null}});
  if(path==='/users')return route.fulfill({json:{items:models.map((_,i)=>({id:'60000000-0000-4000-8000-'+String(i).padStart(12,'0'),username:'personal-ficticio-'+(i+1),role:'empleado',active:true,locked:false,version:1})),next_cursor:null}});
  if(path==='/audit')return route.fulfill({json:{items:models.map((_,i)=>({id:'70000000-0000-4000-8000-'+String(i).padStart(12,'0'),action:'auth.login_success',actor_id:user,entity_type:'auth',entity_id:null,result:'success',request_id:'80000000-0000-4000-8000-'+String(i).padStart(12,'0'),occurred_at:'2027-01-01T12:00:00Z'})),next_cursor:null}});
  return route.fulfill({json:{items:[],next_cursor:null}});
 });
 await page.goto('/');
 await expect(page.getByRole('button',{name:'Atelier · Inicio'})).toBeVisible();
}
async function scroll(page:Page,y:number){return page.evaluate(y=>{window.scrollTo({top:y,behavior:'instant'});return window.scrollY},y)}
const y=(page:Page)=>page.evaluate(()=>window.scrollY);
async function frames(page:Page){await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))}
async function closeEnough(page:Page,expected:number){await expect.poll(async()=>Math.abs(await y(page)-expected)).toBeLessThanOrEqual(3);await frames(page);expect(Math.abs(await y(page)-expected)).toBeLessThanOrEqual(3)}
const hide=async(page:Page)=>page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
const show=async(page:Page)=>page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));

test('seguridad conserva la posición al volver de otra pestaña sin restaurar contraseñas',async({page},info)=>{
 if(info.project.name==='desktop-1280')await page.setViewportSize({width:1280,height:600});
 await page.emulateMedia({reducedMotion:'reduce'});
 let afterHide=false,finishValidation!:()=>void,finishTelegram!:()=>void;
 const validation=new Promise<void>(resolve=>finishValidation=resolve),pendingTelegram=new Promise<void>(resolve=>finishTelegram=resolve);
 await fixture(page,async(path,route)=>{
  if(afterHide&&path==='/auth/me'){await validation;await route.fulfill({json:identity(),headers});return true}
  if(afterHide&&path==='/auth/telegram'){await pendingTelegram;await route.fulfill({json:telegram});return true}
  return false;
 });
 await openPassword(page);
 const tg=page.getByRole('region',{name:'Alertas por Telegram'});
 const code=tg.getByLabel('Código de vinculación',{exact:true});
 await expect(code).toBeVisible();
 await page.getByLabel('Nueva contraseña',{exact:true}).fill('Texto ficticio sin enviar');
 await code.scrollIntoViewIfNeeded();
 await frames(page);
 const before=await y(page);expect(before).toBeGreaterThan(150);
 afterHide=true;
 // Headless Chromium may keep concurrent tabs visible. Exercise the exact
 // browser lifecycle events deterministically while retaining real layout.
 await page.evaluate(()=>{
  Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});
  document.dispatchEvent(new Event('visibilitychange'));
 });
 await expect(page.getByRole('heading',{name:'Sesión protegida'})).toBeVisible();
 await expect(tg).toHaveCount(0);
 await page.evaluate(()=>{
  Reflect.deleteProperty(document,'visibilityState');
  document.dispatchEvent(new Event('visibilitychange'));
 });
 await expect(page.getByRole('heading',{name:'Sesión protegida'})).toBeVisible();
 finishValidation();
 await expect(tg.getByText('Consultando vinculación…')).toBeVisible();
 await expect(page.getByLabel('Nueva contraseña',{exact:true})).toHaveValue('');
 finishTelegram();
 await expect(code).toBeVisible();
 await closeEnough(page,before);
 await expect(code).toHaveValue('');
});

test('cada pantalla y apartado mantiene su propia posición al regresar, incluida la validación de sesión',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await fixture(page);
 // Open the sticky desktop navigation first; opening a header control from
 // offscreen would correctly move the document before the route change.
 await openNavigation(page);
 const tabs=page.getByRole('group',{name:'Apartados del catálogo'});
 await tabs.getByRole('button',{name:'Modelos'}).click();
 await expect(page.getByText('Modelo ficticio 25',{exact:true})).toBeVisible();
 const modelY=await scroll(page,620);expect(modelY).toBeGreaterThan(150);
 await frames(page);
 await hide(page);await expect(page.getByRole('heading',{name:'Sesión protegida'})).toBeVisible();
 await show(page);
 await expect(page.getByRole('heading',{name:'Modelos',exact:true})).toBeVisible();
 await closeEnough(page,modelY);
 await navigateTo(page,'Tickets');
 await expect(page.getByRole('heading',{name:'Tickets de alquiler'})).toBeVisible();
 await expect(page.getByRole('button',{name:/Ver detalle del ticket/})).toHaveCount(25);
 await expect.poll(()=>y(page)).toBeLessThan(3);
 const ticketY=await scroll(page,900);expect(ticketY).toBeGreaterThan(150);
 await frames(page);
 await page.goBack();
 await expect(page.getByRole('heading',{name:'Modelos',exact:true})).toBeVisible();
 await closeEnough(page,modelY);
 await page.goForward();
 await expect(page.getByRole('heading',{name:'Tickets de alquiler'})).toBeVisible();
 await closeEnough(page,ticketY);
});

test('una sesión invalidada nunca restaura posición ni contenido privado',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 let revoke=false;
 await fixture(page,async(path,route)=>{
  if(path==='/auth/me'&&revoke){await route.fulfill({status:401,json:{code:'unauthenticated'}});return true}
  return false;
 });
 await openPassword(page);
 await expect(page.getByLabel('Código de vinculación',{exact:true})).toBeVisible();
 await scroll(page,600);
 revoke=true;
 await hide(page);await show(page);
 await expect(page.getByRole('heading',{name:'Iniciar sesión'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Seguridad de la cuenta'})).toHaveCount(0);
 expect(await y(page)).toBeLessThan(3);
});


test('los módulos restantes del administrador conservan el desplazamiento al proteger y volver a mostrar la sesión',async({page},info)=>{
 if(info.project.name==='desktop-1280')await page.setViewportSize({width:1280,height:600});
 await page.emulateMedia({reducedMotion:'reduce'});
 await fixture(page,undefined,'administrador');
 await openNavigation(page);
 async function check(name:string,target:number){
  const heading=page.getByRole('heading',{name,level:1,exact:true});
  await expect(heading).toBeVisible();
  const before=await scroll(page,target);expect(before,name).toBeGreaterThan(100);
  await frames(page);
  await hide(page);
  await expect(page.getByRole('heading',{name:'Sesión protegida'})).toBeVisible();
  await show(page);
  await expect(heading).toBeVisible();
  await closeEnough(page,before);
 }
 const tabs=page.getByRole('group',{name:'Apartados del catálogo'});
 await expect(page.getByRole('button',{name:'Ver modelo Modelo ficticio 5'})).toBeVisible();
 await check('Catálogo visual',320);
 await tabs.getByRole('button',{name:'Inventario',exact:true}).click();
 await expect(page.getByRole('button',{name:'Ver detalles de LAB-UNIDAD-25'})).toBeVisible();
 await check('Inventario',540);
 await tabs.getByRole('button',{name:'Clientes',exact:true}).click();
 await expect(page.getByRole('button',{name:'Ver contacto de Cliente ficticio 25'})).toBeVisible();
 await check('Clientes',460);
 await navigateTo(page,'Devoluciones');
 await page.getByRole('button',{name:'Buscar tickets'}).click();
 await expect(page.getByRole('button',{name:/Abrir ticket/})).toHaveCount(25);
 await check('Devoluciones y liquidaciones',500);
 await navigateTo(page,'Tablero y auditoría');
 await page.getByRole('button',{name:'Consultar bitácora'}).click();
 await expect(page.getByRole('heading',{name:'Inicio de sesión · Éxito'})).toHaveCount(25);
 await check('Tablero y auditoría',680);
 await navigateTo(page,'Administración');
 await expect(page.getByRole('button',{name:'Gestionar cuenta personal-ficticio-25'})).toBeVisible();
 await check('Administración',570);
});

test('el foco de navegación cruza los tamaños después de restaurar una ruta',async({page},info)=>{
 test.skip(info.project.name!=='desktop-1280','El recorrido cubre ambos tamaños');
 await page.emulateMedia({reducedMotion:'reduce'});
 await fixture(page,undefined,'administrador');
 await openNavigation(page);
 await navigateTo(page,'Tickets');
 await expect(page.getByRole('heading',{name:'Tickets de alquiler'})).toBeVisible();
 const ticket=page.getByRole('navigation',{name:'Navegación principal'}).getByRole('button',{name:'Tickets',exact:true});
 const toggle=page.getByRole('button',{name:'Menú principal'});
 for(let i=0;i<2;i++){
  await ticket.focus();
  await page.setViewportSize({width:390,height:500});
  await expect(ticket).toBeFocused();
  await expect(toggle).toHaveCount(0);
  await page.getByRole('button',{name:'Más',exact:true}).click();
  const sheet=page.getByRole('dialog',{name:'Más opciones'});
  await sheet.getByRole('button',{name:'Seguridad de la cuenta',exact:true}).focus();
  await page.setViewportSize({width:1280,height:900});
  await expect(sheet).toHaveCount(0);
  await expect(toggle).toBeFocused();
  await toggle.click();
 }
});
