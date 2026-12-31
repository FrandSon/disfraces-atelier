import {openNavigation} from './navigation';
import {test,expect} from '@playwright/test';

// Laboratorio loopback desechable: confirmar una mutación real, perder sólo la respuesta.
test.use({serviceWorkers:'block'});
test('T11 recovery after the server committed but the response was lost',async({page},info)=>{
  const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
  test.skip(!username?.startsWith('e2e-')||!password,'Only synthetic disposable lab');
  const sku=username!.toUpperCase()+(info.project.name==='mobile-320'?'-T11-M':'-T11-D');
  let posts=0,lookups=0,committedId='',intentKey='',commitStatus=0,transportError=false;
  page.on('request',r=>{
    if(r.method()==='GET'&&new URL(r.url()).pathname.startsWith('/api/v1/operations/'))lookups++;
  });
  await page.route('**/api/v1/tickets',async route=>{
    if(route.request().method()!=='POST'){await route.continue();return}
    posts++;
    if(posts!==1){await route.continue();return;}
    intentKey=route.request().headers()['idempotency-key']??'';
    // No imprimir errores de route.fetch: pueden incluir cabeceras de sesión.
    try {
      const actual=await route.fetch({maxRetries:0});
      commitStatus=actual.status();
      if(commitStatus===201)committedId=(await actual.json()).id;
      await route.abort('failed');
    }catch{transportError=true;try{await route.abort('failed')}catch{}}

  });
  await page.goto('/');
  await page.getByLabel('Usuario').fill(username!);
  await page.getByLabel('Contraseña',{exact:true}).fill(password!);
  await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
  await openNavigation(page);
  await page.getByRole('navigation').getByRole('button',{name:'Tickets',exact:true}).click();
  await page.getByRole('button',{name:'Nuevo ticket',exact:true}).click();
  const customer=page.getByLabel('Cliente registrado');
  const option=customer.locator('option').filter({hasText:'Cliente E2E '+username});
  await expect(option).toHaveCount(1);
  await customer.selectOption((await option.getAttribute('value'))!);
  await expect(page.getByLabel('Modalidad')).toHaveValue('reservation');
  await page.getByLabel('Buscar por SKU (opcional)').fill(sku);
  await page.getByRole('button',{name:'Consultar disponibilidad'}).click();
  await page.getByRole('checkbox',{name:new RegExp(sku)}).check();
  await page.getByRole('button',{name:'Obtener cotización'}).click();
  await expect(page.getByRole('heading',{name:'4. Confirmar cotización'})).toBeVisible();
  await page.getByLabel('Referencia del recibo (sin datos de tarjeta)').fill('t11-'+sku);
  await page.getByRole('button',{name:'Revisar reserva'}).click();
  await page.getByRole('button',{name:'Confirmar operación'}).click();
  await expect(page.getByText('Operación pendiente de comprobar')).toBeVisible();
  const recover=page.getByRole('button',{name:'Comprobar resultado y recuperar operación'});
  await expect(recover).toBeEnabled();
  expect(transportError).toBe(false);expect(commitStatus).toBe(201);
  expect(committedId).toMatch(/^[0-9a-f-]{36}$/);
  expect(intentKey).toMatch(/^[0-9a-f-]{36}$/);
  expect(posts).toBe(1);
  await recover.click();
  await expect(page.getByRole('heading',{name:'Detalle del ticket'})).toBeVisible();
  await expect(page.locator('.ticket-id')).toContainText(committedId);
  expect(posts).toBe(1);
  expect(lookups).toBe(1);
  await expect(page.getByText('Ref. t11-'+sku,{exact:false})).toHaveCount(1);
  await expect(page.getByText('Operación pendiente de comprobar')).toHaveCount(0);
  await page.getByRole('button',{name:'Cerrar sesión'}).click();
  await page.unrouteAll({behavior:'wait'});
});
