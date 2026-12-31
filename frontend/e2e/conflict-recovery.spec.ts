import {openNavigation} from './navigation';
import {test,expect,type Page} from '@playwright/test';

// Dos sesiones HTTP verdaderas y una unidad alternativa compatible. No mocks/interceptación.
test('a committed conflicting reservation preserves draft and requotes a compatible replacement',async({page,browser},info)=>{
  const username=process.env.ATELIER_E2E_USERNAME,password=process.env.ATELIER_E2E_PASSWORD;
  test.skip(!username?.startsWith('e2e-')||!password,'Only disposable seeded lab');
  const prefix=username!.toUpperCase()+'-CF-'+(info.project.name==='mobile-320'?'M':'D');
  const conflicted=prefix+'-A',replacement=prefix+'-B',untouched=prefix+'-C';
  const ctx=await browser.newContext({baseURL:info.project.use.baseURL,viewport:info.project.use.viewport});
  const other=await ctx.newPage();
  const receipt='cf-'+prefix;
  let attemptPosts=0;
  page.on('request',req=>{if(req.method()==='POST'&&new URL(req.url()).pathname==='/api/v1/tickets')attemptPosts++});
  async function prepare(p:Page,operator:string,units:string[],reference:string){
    await p.goto('/');
    await p.getByLabel('Usuario').fill(operator);
    await p.getByLabel('Contraseña',{exact:true}).fill(password!);
    await p.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
    await openNavigation(p);
    await p.getByRole('navigation').getByRole('button',{name:'Tickets',exact:true}).click();
    await p.getByRole('button',{name:'Nuevo ticket',exact:true}).click();
    const customer=p.getByLabel('Cliente registrado');
    await customer.selectOption((await customer.locator('option').filter({hasText:'Cliente E2E '+username}).getAttribute('value'))!);
    for(const sku of units){
      await p.getByLabel('Buscar por SKU (opcional)').fill(sku);
      await p.getByRole('button',{name:'Consultar disponibilidad'}).click();
      await p.getByRole('checkbox',{name:new RegExp(sku)}).check();
    }
    await p.getByRole('button',{name:'Obtener cotización'}).click();
    await expect(p.getByRole('heading',{name:'4. Confirmar cotización'})).toBeVisible();
    await p.getByLabel('Referencia del recibo (sin datos de tarjeta)').fill(reference);
    await p.getByRole('button',{name:'Revisar reserva'}).click();
  }
  async function submit(p:Page){
    const response=p.waitForResponse(r=>r.url().endsWith('/api/v1/tickets')&&r.request().method()==='POST');
    await p.getByRole('button',{name:'Confirmar operación'}).click();
    return await response;
  }
  try{
    await prepare(page,username!,[conflicted,untouched],receipt);
    await prepare(other,username!+'-admin',[conflicted],'other-'+prefix);
    expect((await submit(other)).status()).toBe(201);
    await expect(other.getByRole('heading',{name:'Detalle del ticket'})).toBeVisible();
    const conflict=await submit(page);
    expect(conflict.status()).toBe(409);
    await expect(page.getByRole('heading',{name:'Reemplazos compatibles'})).toBeVisible();
    expect(attemptPosts).toBe(1);
    await page.getByRole('button',{name:new RegExp('Buscar reemplazo de '+conflicted)}).click();
    await page.getByRole('button',{name:'Elegir reemplazo '+replacement}).click();
    await expect(page.getByRole('button',{name:new RegExp('Quitar unidad '+untouched)})).toBeVisible();
    expect(attemptPosts).toBe(1);
    await page.getByRole('button',{name:'Obtener cotización'}).click();
    await expect(page.getByRole('heading',{name:'4. Confirmar cotización'})).toBeVisible();
    await expect(page.getByLabel('Referencia del recibo (sin datos de tarjeta)')).toHaveValue(receipt);
    await page.getByRole('button',{name:'Revisar reserva'}).click();
    expect((await submit(page)).status()).toBe(201);
    await expect(page.getByRole('heading',{name:'Detalle del ticket'})).toBeVisible();
    expect(attemptPosts).toBe(2);
    await page.getByRole('button',{name:'Cerrar sesión'}).click();
    await other.getByRole('button',{name:'Cerrar sesión'}).click();
  }finally{await ctx.close()}
});
