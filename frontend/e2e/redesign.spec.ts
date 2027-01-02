import {openNavigation,openPassword,signOut} from './navigation';
import {expect,test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('el acceso anónimo limita la interfaz a acceso, recuperación y diagnóstico',async({page})=>{
 const requests:string[]=[];
 page.on('request',r=>{if(r.url().includes('/api/'))requests.push(new URL(r.url()).pathname)});
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Iniciar sesión'})).toBeVisible();
 for(const label of ['Explorar catálogo','Catálogo visual','Carrito','Simular compra sin pago']){
  await expect(page.getByRole('button',{name:label,exact:true})).toHaveCount(0);
 }
 await expect(page.getByRole('navigation')).toHaveCount(0);
 await page.getByRole('button',{name:'Activar cuenta o recuperar contraseña'}).click();
 await expect(page.getByRole('heading',{name:'Activar cuenta o recuperar acceso'})).toBeVisible();
 await page.getByRole('button',{name:'Comprobar conexión'}).click();
 await expect(page.getByText('Servidor y base de datos disponibles.')).toBeVisible();
 expect(requests.every(path=>path.startsWith('/api/v1/auth/')||path==='/api/v1/health')).toBe(true);
 const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
 expect(results.violations).toEqual([]);
});

test('menú y panel de unidad con Escape, foco y teclado',async({page})=>{
 const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
 test.skip(!username||!password,'Laboratorio aislado');
 await page.goto('/');
 await page.getByLabel('Usuario').fill(username!);
 await page.getByLabel('Contraseña',{exact:true}).fill(password!);
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
 const menu=page.getByRole('button',{name:'Menú principal'});
 await openNavigation(page);
 if(await menu.isVisible()){
  await menu.click();await expect(page.getByRole('navigation',{name:'Navegación principal'})).toHaveCount(0);
  await menu.click();await expect(page.getByRole('navigation',{name:'Navegación principal'})).toBeVisible();
 }else{
  await expect(page.getByRole('button',{name:'Más',exact:true})).toHaveCount(0);
  await openPassword(page);
  await expect(page.getByRole('heading',{name:'Seguridad de la cuenta',exact:true})).toBeFocused();
  await page.getByRole('button',{name:'Cancelar',exact:true}).click();
  await expect(page.getByRole('navigation',{name:'Navegación principal'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Catálogo visual',exact:true})).toBeFocused();
 }
 await page.getByRole('group',{name:'Apartados del catálogo'}).getByRole('button',{name:'Inventario',exact:true}).click();
 const open=page.getByRole('button',{name:'Nueva unidad'});
 await open.click();
 const dialog=page.getByRole('dialog',{name:'Nueva unidad'});
 await expect(dialog).toBeVisible();
 const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
 expect(results.violations.filter(v=>v.impact==='serious'||v.impact==='critical')).toEqual([]);
 await page.keyboard.press('Escape');
 await expect(open).toBeFocused();
 const detail=page.getByRole('button',{name:/Ver detalles de/}).first();
 await detail.click();
 await expect(page.getByRole('dialog',{name:'Detalle de unidad'})).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(detail).toBeFocused();
 await signOut(page);
});

test('el empleado consulta un modelo interno y traslada su unidad al borrador sin emitir una venta',async({page},info)=>{
 const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
 test.skip(!username||!password,'Laboratorio aislado');
 const suffix=info.project.name==='mobile-320'?'M':'D';
 const sku=username!.toUpperCase()+'-T11-'+suffix;
 await page.goto('/');
 await page.getByLabel('Usuario').fill(username!);
 await page.getByLabel('Contraseña',{exact:true}).fill(password!);
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
 await page.getByRole('button',{name:'Catálogo visual'}).click();
 await page.getByLabel('Buscar en modelos cargados').fill('Modelo T11 '+username);
 await page.getByRole('button',{name:'Ver modelo Modelo T11 '+username}).click();
 await expect(page.getByRole('heading',{name:'Disponibilidad del inventario'})).toBeVisible();
 const inventory=page.getByRole('article').filter({has:page.getByRole('heading',{name:'Disponibilidad del inventario'})});
 const filters=inventory.getByRole('button',{name:'Filtros de inventario'});
 if(await filters.isVisible())await filters.click();
 await inventory.getByLabel('Talla',{exact:true}).fill('M');
 const date=await page.evaluate(()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Guayaquil',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));
 await inventory.getByLabel('Desde (salida)',{exact:true}).fill(date);
 await inventory.getByLabel('Hasta (devolución incluida)',{exact:true}).fill(date);
 await inventory.getByRole('button',{name:'Consultar disponibilidad'}).click();
 const add=page.getByRole('button',{name:'Añadir a ticket: '+sku,exact:true});
 await expect(add).toBeEnabled();
 await add.click();
 await expect(page.getByRole('group',{name:'Seleccionar unidades disponibles (1 seleccionadas)'})).toBeVisible();
 await expect(page.getByRole('complementary',{name:'Resumen del borrador'})).toContainText(sku);
 await expect(page.getByRole('button',{name:'Simular compra sin pago'})).toHaveCount(0);
 await signOut(page);
 await expect(page.getByRole('heading',{name:'Iniciar sesión'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Catálogo visual'})).toHaveCount(0);
});

test('el panel no se descarta durante una escritura',async({page})=>{
 const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
 test.skip(!username||!password,'Laboratorio aislado');
 await page.goto('/');
 await page.getByLabel('Usuario').fill(username!);
 await page.getByLabel('Contraseña',{exact:true}).fill(password!);
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
 await page.getByRole('group',{name:'Apartados del catálogo'}).getByRole('button',{name:'Inventario',exact:true}).click();
 await page.getByRole('button',{name:'Nueva unidad'}).click();
 const dialog=page.getByRole('dialog',{name:'Nueva unidad'});
 await dialog.getByLabel('SKU de la unidad').fill('AT-PANEL');
 await dialog.getByLabel('Modelo').selectOption({index:1});
 await dialog.getByLabel('Talla de la unidad').fill('M');
 let finish!:()=>void;
 const pause=new Promise<void>(resolve=>{finish=resolve});
 await page.route('**/api/v1/units',async route=>{
  await pause;
  await route.fulfill({status:409,json:{code:'conflict'}});
 });
 await dialog.getByRole('button',{name:'Registrar unidad'}).click();
 try{
  await expect(dialog.getByRole('button',{name:'Cerrar formulario'})).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
 }finally{finish()}
 await expect(dialog.getByRole('button',{name:'Cerrar formulario'})).toBeEnabled();
 await expect(dialog.getByLabel('SKU de la unidad')).toHaveValue('AT-PANEL');
});
