import {openNavigation} from './navigation';
import {expect,test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('catálogo y compra simulada no acceden a operaciones internas',async({page})=>{
 await page.goto('/');
 const button=(name:string)=>page.getByRole('button',{name,exact:true});
 await button('Explorar catálogo').click();
 await expect(page.getByRole('article')).toHaveCount(12);
 const requests:string[]=[];
 page.on('request',r=>{if(r.url().includes('/api/'))requests.push(r.url())});
 await page.getByLabel('Buscar disfraz').fill('conde');
 await page.getByRole('button',{name:/Ver detalle de Conde/}).click();
 await button('Espalda').click();
 await expect(page.getByRole('img',{name:/Espalda/})).toBeVisible();
 await page.getByLabel('Talla').selectOption('M');
 await button('Añadir al carrito').click();
 await expect(page.getByRole('status')).toContainText('USD 58.00');
 await button('Simular compra sin pago').click();
 await expect(page.getByText(/Simulación completada/)).toBeVisible();
 await button('Acceso del personal').click();
 await button('Explorar catálogo').click();
 await button('Carrito (0)').click();
 await expect(page.getByText('Tu carrito está vacío.')).toBeVisible();
 expect(requests).toEqual([]);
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
 if(await page.getByRole('dialog').isVisible())await page.keyboard.press('Escape');
 else await menu.click();
 await expect(page.getByRole('navigation')).toHaveCount(0);
 if(await menu.getAttribute('aria-haspopup')!=='dialog')await menu.click();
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
 await page.getByRole('button',{name:'Cerrar sesión'}).click();
});

test('conserva el carrito y bloquea la simulación sin conexión',async({page,context})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explorar catálogo'}).click();
 await page.getByRole('button',{name:/Ver detalle de Conde/}).click();
 await page.getByRole('button',{name:'Añadir al carrito'}).click();
 const buy=page.getByRole('button',{name:/Simular compra/});
 await context.setOffline(true);
 await expect(buy).toBeDisabled();
 await expect(page.getByText(/Sin conexión/)).toBeVisible();
 await context.setOffline(false);
 await expect(buy).toBeEnabled();
 await expect(page.getByRole('status')).toContainText('USD 58.00');
});

test('el panel no se descarta durante una escritura',async({page})=>{
 const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
 test.skip(!username||!password,'Laboratorio aislado');
 await page.goto('/');
 await page.getByLabel('Usuario').fill(username!);
 await page.getByLabel('Contraseña',{exact:true}).fill(password!);
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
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
