// Ejecutar exclusivamente con el seed sintético de scripts.seed_demo.
const {mkdtempSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
if(!process.env.DEMO_ADMIN)throw new Error('Define DEMO_ADMIN para el laboratorio local');
const folder=mkdtempSync(join(tmpdir(),'atelier-visual-'));
console.log('Evidencias en',folder);
const {chromium}=require('@playwright/test');
const Axe=require('@axe-core/playwright').default;
(async()=>{
const b=await chromium.launch({executablePath:process.env.ATELIER_CHROMIUM});try{
const c=await b.newContext({locale:'es-EC'}),p=await c.newPage();
p.setDefaultTimeout(24000);
const btn=(name)=>p.getByRole('button',{name,exact:true});
const nav=(name)=>p.getByRole('navigation').getByRole('button',{name,exact:true}).click();
const widths=[320,360,390,412,768,844,1024,1280,1440];
async function shot(key){
 await p.mouse.move(0,0);
 await p.evaluate(async()=>{await document.fonts.ready; window.scrollTo(0,0)});
 for(const width of widths){
 await p.setViewportSize({width,height:width===844?390:900});
 await p.waitForTimeout(75);
 const clipped=await p.evaluate(()=>Array.from(document.querySelectorAll('main button, header button, dialog, main article, main li, main fieldset, main label, main h1, main h2:not(.sr-only)'))
   .filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2)
   .map(el=>el.tagName+'.'+el.className));
 if(clipped.length){console.log(key,width,'internal',Array.from(new Set(clipped)));process.exitCode=1}
 const w=await p.evaluate(()=>document.documentElement.scrollWidth);
 if(w>width){console.log(key,width,'overflow',w);process.exitCode=1}
 if([390,1440].includes(width)){
 await p.screenshot({path:folder+'/'+key+'-'+width+'.jpg',quality:84});
 if(process.env.AXECHECK&&(width===390||process.env.AXECHECK==='both')) {
 const res=await new Axe({page:p}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
 if(res.violations.length)process.exitCode=1;
 for(const v of res.violations)console.log(key,width,v.id,v.nodes[0].target,v.nodes[0].failureSummary);
 }
 }
 }
 console.log(key,'checked');
}
await p.goto('http://127.0.0.1:8023');
await btn('Iniciar sesión').waitFor();await shot('acceso');
await btn('Activar cuenta o recuperar contraseña').click();await shot('activar');
await btn('Volver a iniciar sesión').click();
await btn('Explorar catálogo').click();await p.getByRole('article').first().waitFor();await shot('publico');
await p.getByLabel('Categoría').selectOption('Época');
await p.getByRole('button',{name:'Ver detalle de Túnica barroca'}).waitFor();
await shot('epoca');
await btn('Limpiar filtros').click();
await p.getByRole('button',{name:/Ver detalle de Conde/}).click();await shot('ficha');
await btn('Añadir al carrito').click();await shot('carrito');await btn('Simular compra sin pago').click();await shot('comprobante');
await btn('Acceso del personal').click();
await p.getByLabel('Usuario').fill('admin.demo');await p.getByLabel('Contraseña',{exact:true}).fill(process.env.DEMO_ADMIN);await btn('Iniciar sesión').click();
await btn('Consultar indicadores').click();
await p.getByRole('heading',{name:'Indicadores del período'}).waitFor();await shot('tablero');
await p.setViewportSize({width:390,height:900});
await btn('Menú principal').click();
await p.getByRole('navigation').waitFor();
await p.screenshot({path:folder+'/menu-390.jpg',quality:84});
if(process.env.AXECHECK){
 const result=await new Axe({page:p}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
 for(const v of result.violations){console.log('menu',v.id,v.nodes[0].target);process.exitCode=1}
}
await p.keyboard.press('Escape');
await p.setViewportSize({width:1440,height:900});
for(const name of ['Administración','Tickets','Devoluciones','Inventario']){
 await nav(name);
 await p.locator('[data-active-view=true] h1').first().waitFor();
 await shot(name);
 if(name==='Administración'){
  await btn('Nueva cuenta').click();await shot('cuenta');await btn('Ocultar formulario').click();
  await btn('Tarifas').click();await p.getByLabel('Modelo',{exact:true}).selectOption({index:1});await shot('tarifas');
 }
 if(name==='Tickets'){
  await p.getByRole('button',{name:/Ver detalle del ticket/}).first().click();
  await btn('Actualizar detalle').waitFor();await shot('ticket');await btn('Volver a tickets').click();
  await btn('Nuevo ticket').click();await shot('nuevo');
 }
 if(name==='Devoluciones'){
  await btn('Buscar tickets').click();await p.getByRole('button',{name:/Abrir ticket/}).first().click();
  await btn('Registrar recepción').waitFor();await shot('inspeccion');
 }
}
await btn('Nueva unidad').click();await shot('alta');await p.keyboard.press('Escape');
await p.getByRole('button',{name:/Ver detalles de/}).first().click();await btn('Cerrar detalle').waitFor();await shot('unidad');await p.keyboard.press('Escape');
for(const name of ['Clientes','Modelos']){await btn(name).click();await shot(name);
 await btn(name==='Clientes'?'Nuevo cliente':'Nuevo modelo').click();await shot('alta-'+name);
 await btn('Ocultar formulario').click()}
await btn('Catálogo visual').click();await p.getByRole('article').first().waitFor();await shot('visual');
await btn('Ver modelo Conde Vampiro Victoriano').click();await shot('modelo');
await btn('Cambiar contraseña').click();await shot('clave');
await btn('Cerrar sesión').click();
await btn('Iniciar sesión').waitFor();
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
