import {test,expect,type Locator,type Page} from '@playwright/test';

// Every focus transition is through Tab, not locator.focus/click/fill.
async function tabTo(page:Page,target:Locator){
  await expect(target).toBeVisible();await expect(target).toBeEnabled();
  for(let n=0;n<120;n++){
    if(await target.evaluate(el=>document.activeElement===el))return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Control not reachable by keyboard: '+target);
}
async function activate(page:Page,target:Locator,key='Enter'){await tabTo(page,target);await page.keyboard.press(key)}
async function enter(page:Page,target:Locator,value:string){await tabTo(page,target);await page.keyboard.press('Control+a');await page.keyboard.insertText(value)}
async function select(page:Page,target:Locator,value:string){
  const index=await target.evaluate((el,v)=>Array.from((el as HTMLSelectElement).options).findIndex(o=>o.value===v),value);
  expect(index).toBeGreaterThanOrEqual(0);
  await tabTo(page,target);await page.keyboard.press('Home');
  for(let i=0;i<index;i++)await page.keyboard.press('ArrowDown');
  await expect(target).toHaveValue(value);
}

test('keyboard-only reservation, delivery and settlement on desktop',async({page},info)=>{
  test.skip(info.project.name!=='desktop-1280','Keyboard reservation flow tested at desktop; mobile reflow elsewhere');
  test.setTimeout(90000);
  const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
  test.skip(!username||!password,'Only disposable seeded lab');
  const sku=username!.toUpperCase()+'-K';
  await page.goto('/');
  await enter(page,page.getByLabel('Usuario'),username!);
  await enter(page,page.getByLabel('Contraseña',{exact:true}),password!);
  await activate(page,page.getByRole('button',{name:'Iniciar sesión',exact:true}));
  await activate(page,page.getByRole('group',{name:'Apartados del catálogo'}).getByRole('button',{name:'Inventario',exact:true}));
  await expect(page.getByRole('list',{name:'Unidades del inventario'})).toBeVisible();
  await activate(page,page.getByRole('button',{name:'Menú principal'}));
  await activate(page,page.getByRole('navigation').getByRole('button',{name:'Tickets',exact:true}));
  await activate(page,page.getByRole('button',{name:'Nuevo ticket',exact:true}));
  const customer=page.getByLabel('Cliente registrado');
  const option=customer.locator('option').filter({hasText:'Cliente E2E '+username});
  await expect(option).toHaveCount(1);
  await select(page,customer,(await option.getAttribute('value'))!);
  await expect(page.getByLabel('Modalidad')).toHaveValue('reservation');
  await enter(page,page.getByLabel('Buscar por SKU (opcional)'),sku);
  await activate(page,page.getByRole('button',{name:'Consultar disponibilidad'}));
  await activate(page,page.getByRole('checkbox',{name:new RegExp(sku)}),'Space');
  await activate(page,page.getByRole('button',{name:'Obtener cotización'}));
  await activate(page,page.getByRole('button',{name:'Revisar reserva'}));
  await activate(page,page.getByRole('button',{name:'Confirmar operación'}));
  await activate(page,page.getByRole('button',{name:'Registrar entrega'}));
  await enter(page,page.getByLabel('Referencia del recibo (sin datos de tarjeta)'),'key-rec-'+sku);
  await activate(page,page.getByRole('button',{name:'Revisar operación'}));
  await activate(page,page.getByRole('button',{name:'Confirmar operación'}));
  await activate(page,page.getByRole('button',{name:'Registrar devolución'}));
  await activate(page,page.getByRole('button',{name:'Consultar ticket'}));
  await enter(page,page.getByLabel('Cantidad devuelta'),'0');
  await select(page,page.getByLabel('Condición de la pieza'),'faltante');
  await activate(page,page.getByRole('checkbox',{name:/Confirmo las cantidades/}),'Space');
  await activate(page,page.getByRole('button',{name:'Registrar recepción'}));
  await expect(page.getByRole('heading',{name:'Devolución registrada'})).toBeVisible();
  await expect(page.getByText('USD 5.00',{exact:true})).toBeVisible();
  await select(page,page.getByLabel('Estado final'),'danado');
  await enter(page,page.getByLabel('Motivo de disposición'),'Inspeccion sintetica');
  await enter(page,page.getByLabel('Referencia del recibo de liquidación'),'key-liq-'+sku);
  await activate(page,page.getByRole('checkbox',{name:/Confirmo los importes/}),'Space');
  await activate(page,page.getByRole('button',{name:'Confirmar liquidación'}));
  await expect(page.getByText(/Liquidación confirmada/)).toBeVisible();
  await activate(page,page.getByRole('button',{name:'Cerrar sesión'}));
  await expect(page.getByRole('button',{name:'Iniciar sesión',exact:true})).toBeVisible();
});
