import {test,expect} from '@playwright/test';
import {openNavigation} from './navigation';

test('marca desde contraseña voluntaria vuelve a inicio sin modificar sesión',async({page})=>{
 const user=process.env.ATELIER_E2E_USERNAME,pw=process.env.ATELIER_E2E_PASSWORD;
 test.skip(!user||!pw,'Laboratorio PostgreSQL aislado');
 await page.goto('/');
 await page.getByLabel('Usuario').fill(user!);
 await page.getByLabel('Contraseña',{exact:true}).fill(pw!);
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
 await openNavigation(page);
 await page.getByRole('navigation',{name:'Navegación principal'}).getByRole('button',{name:'Tickets',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Tickets de alquiler'})).toBeVisible();
 await page.getByRole('button',{name:'Cambiar contraseña'}).click();
 const change=page.getByRole('heading',{name:'Cambiar contraseña'});
 await expect(change).toBeVisible();
 await page.getByLabel('Nueva contraseña',{exact:true}).fill('Frase ficticia sin enviar');
 await page.getByRole('button',{name:'Atelier · Inicio'}).click();
 await expect(change).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Catálogo visual',exact:true})).toBeVisible();
 await expect(page.getByLabel('Buscar en modelos cargados')).toBeVisible();
 expect((await page.request.get('/api/v1/auth/me')).status()).toBe(200);
 await page.getByRole('button',{name:'Cambiar contraseña'}).click();
 await expect(page.getByLabel('Nueva contraseña',{exact:true})).toHaveValue('');
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Catálogo visual',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Cerrar sesión'}).click();
 await expect(page.getByRole('heading',{name:'Iniciar sesión'})).toBeVisible();
});

test('Atrás y Adelante recorren el formulario voluntario sin revelar datos',async({page})=>{
 const user=process.env.ATELIER_E2E_USERNAME,pw=process.env.ATELIER_E2E_PASSWORD;
 test.skip(!user||!pw,'Laboratorio PostgreSQL aislado');
 await page.goto('/');
 await page.getByLabel('Usuario').fill(user!);
 await page.getByLabel('Contraseña',{exact:true}).fill(pw!);
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
 await openNavigation(page);
 await page.getByRole('navigation').getByRole('button',{name:'Tickets',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Tickets de alquiler'})).toBeVisible();
 await page.getByRole('button',{name:'Cambiar contraseña'}).click();
 const title=page.getByRole('heading',{name:'Cambiar contraseña'});
 await expect(title).toBeFocused();
 await page.getByLabel('Nueva contraseña',{exact:true}).fill('Ficticia sin enviar');
 await page.goBack();
 await expect(page.getByRole('heading',{name:'Tickets de alquiler'})).toBeVisible();
 await expect(title).toHaveCount(0);
 await page.goForward();
 await expect(title).toBeVisible();
 await expect(page.getByLabel('Nueva contraseña',{exact:true})).toHaveValue('');
 await page.evaluate(()=>window.dispatchEvent(new Event('atelier:device-back',{cancelable:true})));
 await expect(page.getByRole('heading',{name:'Tickets de alquiler'})).toBeVisible();
 await page.getByRole('button',{name:'Cerrar sesión'}).click();
});

for(const admin of [false,true])test(`navegación integral ${admin?'administrador':'empleado'}`,async({page})=>{
 const user=process.env.ATELIER_E2E_USERNAME,pw=process.env.ATELIER_E2E_PASSWORD;
 test.skip(!user||!pw,'Laboratorio PostgreSQL aislado');
 await page.goto('/');
 await page.getByLabel('Usuario').fill(user!+(admin?'-admin':''));
 await page.getByLabel('Contraseña',{exact:true}).fill(pw!);
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
 const nav=page.getByRole('navigation',{name:'Navegación principal'});
 const menu=page.getByRole('button',{name:'Menú principal'});
 const sections=[['Inventario','Catálogo visual'],['Tickets','Tickets de alquiler'],['Devoluciones','Devoluciones y liquidaciones'],...(admin?[['Tablero y auditoría','Tablero y auditoría'],['Administración','Administración']]:[])];
 for(const [button,heading] of sections){
  await openNavigation(page);
  if(!admin){
   await expect(nav.getByRole('button',{name:'Administración'})).toHaveCount(0);
   await expect(nav.getByRole('button',{name:'Tablero y auditoría'})).toHaveCount(0);
  }
  await nav.getByRole('button',{name:button,exact:true}).click();
  await expect(page.getByRole('heading',{name:heading,exact:true})).toBeVisible();
  await openNavigation(page);
  await expect(nav.getByRole('button',{name:button,exact:true})).toHaveAttribute('aria-current','page');
  if(await menu.getAttribute('aria-haspopup')==='dialog'){
   await page.getByRole('button',{name:'Cerrar menú'}).click();
   await expect(page.getByRole('dialog',{name:'Navegación'})).toHaveCount(0);
  }
 }
 await openNavigation(page);
 const navDialog=page.getByRole('dialog',{name:'Navegación'});
 if(await navDialog.isVisible())await navDialog.getByRole('button',{name:'Atelier · Inicio'}).click();
 else await page.getByRole('button',{name:'Atelier · Inicio'}).click();
 await expect(page.getByRole('heading',{name:'Catálogo visual',exact:true})).toBeVisible();
 const tabs=page.getByRole('group',{name:'Apartados del catálogo'});
 for(const label of ['Inventario','Modelos','Clientes','Catálogo visual']){
  const button=tabs.getByRole('button',{name:label,exact:true});
  await button.click();await expect(button).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('heading',{name:label,exact:true})).toBeVisible();
 }
 await page.goBack();await expect(page.getByRole('heading',{name:'Clientes',exact:true})).toBeVisible();
 await page.goForward();await expect(page.getByRole('heading',{name:'Catálogo visual',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Cerrar sesión'}).click();
 await expect(page.getByRole('heading',{name:'Iniciar sesión'})).toBeVisible();
});

test('Atrás no expone contenido durante cambio de contraseña pendiente',async({page})=>{
 const user=process.env.ATELIER_E2E_USERNAME,pw=process.env.ATELIER_E2E_PASSWORD;
 test.skip(!user||!pw,'Laboratorio PostgreSQL aislado');
 await page.goto('/');
 await page.getByLabel('Usuario').fill(user!);
 await page.getByLabel('Contraseña',{exact:true}).fill(pw!);
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Catálogo visual',exact:true})).toBeVisible();
 let finish:()=>void=()=>{};
 const hold=new Promise<void>(resolve=>{finish=resolve});
 let seen:()=>void=()=>{};
 const intercepted=new Promise<void>(resolve=>{seen=resolve});
 // Only the password mutation is held and rejected deliberately: no user password is changed.
 await page.route('**/api/v1/auth/password',async route=>{seen();await hold;await route.fulfill({status:403,json:{code:'proof_failed'}})});
 await page.getByRole('button',{name:'Cambiar contraseña'}).click();
 const main=page.getByRole('main');
 await main.getByLabel('Contraseña actual',{exact:true}).fill('Frase de prueba errónea');
 await main.getByLabel('Nueva contraseña',{exact:true}).fill('Frase nueva de laboratorio');
 await main.getByRole('button',{name:'Cambiar contraseña',exact:true}).click();
 try{
  await intercepted;
  await page.goBack();
  await expect(main.getByRole('heading',{name:'Cambiar contraseña'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Atelier · Inicio'})).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Catálogo visual',exact:true})).toHaveCount(0);
 }finally{finish()}
 await expect(main.getByText('No se pudo confirmar tu contraseña actual. Vuelve a intentarlo.')).toBeVisible();
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Catálogo visual',exact:true})).toBeVisible();
});
