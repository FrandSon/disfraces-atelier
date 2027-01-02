import {expect,test} from '@playwright/test';

test.beforeEach(async({page})=>{
 const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
 test.skip(!username||!password,'Laboratorio aislado');
 await page.goto('/');
 await page.getByLabel('Usuario').fill(username!);
 await page.getByLabel('Contraseña',{exact:true}).fill(password!);
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
 await page.getByRole('group',{name:'Apartados del catálogo'}).getByRole('button',{name:'Inventario',exact:true}).click();
 await expect(page.getByRole('button',{name:'Nueva unidad'})).toBeVisible();
});

test('oculta identidad y panel de inmediato y conserva el borrador al verificar',async({page})=>{
 await page.getByRole('button',{name:'Nueva unidad'}).click();
 const field=page.getByLabel('SKU de la unidad');
 await field.fill('AT-ESPERA');
 const visible=await page.evaluate(()=>{
  window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
  return [!!document.querySelector('.staff .workspace-session-label')?.getClientRects().length,!!document.querySelector('dialog[open]')];
 });
 expect(visible).toEqual([false,false]);
 await expect(page.getByText('Sesión protegida')).toBeVisible();
 await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
 await expect(field).toBeVisible();
 await expect(field).toHaveValue('AT-ESPERA');
 await page.keyboard.press('Escape');
 await expect(page.getByRole('heading',{name:'¿Descartar los cambios sin guardar?'})).toBeVisible();
 await page.getByRole('button',{name:'Descartar cambios'}).click();
 await expect(page.getByRole('button',{name:'Nueva unidad'})).toBeFocused();
});

test('navegación compacta, retorno del foco y filtros móviles',async({page})=>{
 await test.step('barra compacta, navegación modal y retorno de foco',async()=>{
  await page.setViewportSize({width:320,height:568});
  await expect(page.getByRole('button',{name:'Menú principal'})).toHaveCount(0);
  expect((await page.locator('.staff').boundingBox())!.height).toBeLessThanOrEqual(58);
  const nav=page.getByRole('navigation',{name:'Navegación principal'});
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('button',{name:'Más',exact:true})).toHaveCount(0);
  const password=nav.getByRole('button',{name:'Seguridad de la cuenta',exact:true});
  await expect(password).toHaveText('Seguridad de la cuenta');
  const labelBox=await password.locator('span').boundingBox(),buttonBox=await password.boundingBox();
  expect(buttonBox!.width).toBeGreaterThanOrEqual(44);
  expect(buttonBox!.height).toBeGreaterThanOrEqual(44);
  expect(labelBox!.x).toBeGreaterThanOrEqual(buttonBox!.x);
  expect(labelBox!.x+labelBox!.width).toBeLessThanOrEqual(buttonBox!.x+buttonBox!.width+.5);
  expect(labelBox!.y+labelBox!.height).toBeLessThanOrEqual(buttonBox!.y+buttonBox!.height+.5);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await password.click();
  await expect(page.getByRole('heading',{name:'Seguridad de la cuenta',level:1,exact:true})).toBeFocused();
  await expect(page.getByRole('heading',{name:'Cambiar contraseña',level:2,exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:'Verificación en dos pasos'})).toBeVisible();
  await expect(page.getByRole('region',{name:'Alertas por Telegram'})).toBeVisible();
  await expect(page.getByRole('checkbox',{name:'Mantener navegación visible'})).toBeVisible();
  await page.getByRole('button',{name:'Cancelar',exact:true}).click();
  await expect(nav).toBeVisible();
  await expect(page.getByRole('heading',{name:'Inventario',exact:true})).toBeFocused();
 });
 await test.step('el listado móvil es visible antes de abrir los filtros y conserva criterios',async()=>{
  await page.setViewportSize({width:390,height:844});
  const btn=page.getByRole('button',{name:'Filtros de inventario'});
  await expect(btn).toHaveAttribute('aria-expanded','false',{timeout:2000});
  await expect(page.getByRole('list',{name:'Unidades del inventario'})).toBeInViewport();
  await btn.click();
  const sku=page.getByLabel('SKU',{exact:true});
  await sku.fill('AT-PRUEBA');
  await btn.click();
  await expect(sku).toBeHidden();
  await btn.click();
  await expect(sku).toHaveValue('AT-PRUEBA');
 });
});

test('crear un modelo y verificar una respuesta de alta de unidad perdida',async({page})=>{
 await test.step('un alta de modelo alimenta el selector en la misma sesión',async()=>{
  const btn=(name:string)=>page.getByRole('button',{name,exact:true});
  const created={id:'3bb0fbc4-6958-4a5f-9fff-1fe79253559d',name:'Faro',category:'Mar',active:true,version:1,description:''};
  let saved=false;
  await page.route('**/api/v1/models*',route=>{
   if(route.request().method()==='POST'){saved=true;return route.fulfill({status:201,json:created})}
   return route.fulfill({json:{items:saved?[created]:[],next_cursor:null}});
  });
  await btn('Modelos').click();await btn('Nuevo modelo').click();
  await page.getByLabel('Nombre del modelo').fill('Faro');
  await page.getByLabel('Categoría',{exact:true}).fill('Mar');
  await btn('Registrar modelo').click();
  await expect(page.getByText('Modelo registrado.')).toBeVisible();
  await page.getByRole('group',{name:'Apartados del catálogo'}).getByRole('button',{name:'Inventario'}).click();
  await btn('Nueva unidad').click();
  await expect(page.getByRole('dialog').locator('option').filter({hasText:'Faro · Mar'})).toHaveCount(1);
 });
 await test.step('respuesta de alta perdida exige verificar el SKU antes de repetir',async()=>{
  const panel=page.getByRole('dialog');
  const sku='AT-PERDIDO';
  await panel.getByLabel('SKU de la unidad').fill(sku);
  await panel.getByLabel('Modelo').selectOption({index:1});
  await panel.getByLabel('Talla de la unidad').fill('S');
  let posts=0;
  await page.route('**/api/v1/units',route=>{posts++;return route.abort()});
  await page.route('**/api/v1/units?sku=AT-PERDIDO*',route=>route.fulfill({json:{items:[{sku}],next_cursor:null}}));
  const submit=panel.getByRole('button',{name:'Registrar unidad'});
  await submit.click();
  await panel.getByRole('button',{name:'Comprobar SKU'}).click();
  await expect(panel.getByText(/ya figura en el inventario/)).toBeVisible();
  await expect(submit).toBeDisabled();
  expect(posts).toBe(1);
 });
});
