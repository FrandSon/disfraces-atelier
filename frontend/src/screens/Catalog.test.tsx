import {render, screen, fireEvent, waitFor, cleanup} from '@testing-library/react';
import {vi, expect, it, beforeEach, afterEach} from 'vitest';
import {CatalogScreen} from './Catalog';
import type {ApiClient,Role} from '../api';
const employeeRole:Role='empleado';
const adminRole:Role="administrador";
beforeEach(()=>{
  // jsdom does not implement the native modal or scrolling; real focus and
  // backdrop behavior are covered in Chromium (e2e/ux-refinement.spec.ts).
  HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')};
  HTMLDialogElement.prototype.close=function(){this.removeAttribute('open')};
  vi.spyOn(window,'scrollTo').mockImplementation(()=>{});
});
afterEach(()=>{cleanup();vi.restoreAllMocks()});

it('consulta disponibilidad real y permite iniciar ticket solo para unidad apta', async () => {
  const onTicket=vi.fn();
  const unit={id:'unit-1', sku:'SKU-001', model_id:'m-1', size:'M', state:'disponible',physical_state:'disponible', available:true,version:1};
  const request=vi.fn(async (path:string) => {
    if(path.startsWith('/models')) return {items:[{id:'m-1',name:'Capa',category:'Teatro',description:'',active:true,version:1}],next_cursor:null};
    if(path.startsWith('/units')) return {items:[unit],next_cursor:null};
    throw new Error('Solicitud inesperada');
  });
  const api={request} as unknown as ApiClient;
  render(<CatalogScreen api={api} role={employeeRole} onTicket={onTicket}/>);
  fireEvent.click(screen.getByRole('button',{name:'Inventario'}));
  expect(await screen.findByText('SKU-001')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Añadir a ticket: SKU-001'}));
  expect(onTicket).toHaveBeenCalledWith({unitId:'unit-1',sku:'SKU-001',modelId:'m-1',size:'M'});
  fireEvent.change(screen.getByLabelText('SKU'),{target:{value:'SKU-001'}});
  fireEvent.click(screen.getByRole('button',{name:'Consultar disponibilidad'}));
  await waitFor(()=>expect(request.mock.calls.some(([path])=>path.includes('sku=SKU-001'))).toBe(true));
  fireEvent.change(screen.getByLabelText('Desde (salida)'),{target:{value:'2099-01-12'}});
  fireEvent.change(screen.getByLabelText('Hasta (devolución incluida)'),{target:{value:'2099-01-14'}});
  fireEvent.click(screen.getByRole('button',{name:'Consultar disponibilidad'}));
  await waitFor(()=>expect(request.mock.calls.some(([path])=>path.includes('from=2099-01-12')&&path.includes('to=2099-01-14'))).toBe(true));
  fireEvent.click(await screen.findByRole('button',{name:'Añadir a ticket: SKU-001'}));
  expect(onTicket).toHaveBeenLastCalledWith({unitId:'unit-1',sku:'SKU-001',modelId:'m-1',size:'M',pickupDate:'2099-01-12',dueDate:'2099-01-14'});
});

it('registra cliente mínimo sin enviar campos vacíos y mantiene errores del servidor', async () => {
  const request=vi.fn(async(path:string, options?: {method?:string,body?:unknown})=>{
    if(path.startsWith('/units')||path.startsWith('/models')) return {items:[],next_cursor:null};
    if(path==='/customers'&&options?.method==='POST') return {id:'customer-1'};
    if(path.startsWith('/customers')) return {items:[],next_cursor:null};
    throw new Error('Solicitud inesperada');
  });
  render(<CatalogScreen api={{request} as unknown as ApiClient} role={employeeRole}/>);
  fireEvent.click(screen.getByRole('button',{name:'Clientes'}));
  fireEvent.click(screen.getByRole('button',{name:'Nuevo cliente'}));
  fireEvent.change(screen.getByLabelText('Nombre del cliente'),{target:{value:'Persona sintética'}});
  fireEvent.change(screen.getByLabelText('Teléfono'),{target:{value:'0990000012'}});
  fireEvent.click(screen.getByRole('button',{name:'Registrar cliente'}));
  await waitFor(()=>expect(request).toHaveBeenCalledWith('/customers',{
    method:'POST',body:{name:'Persona sintética',phone:'0990000012'},idempotencyKey:expect.stringMatching(/^[0-9a-f-]{36}$/)
  }));
  expect(await screen.findByText('Cliente registrado.')).toBeTruthy();
});

it('conserva el formulario cuando el servidor rechaza un campo', async()=>{
  const request=vi.fn(async(path:string, options?:{method?:string})=>{
    if(path==='/customers'&&options?.method==='POST') throw {status:422,code:'validation_error',fields:[{field:'phone',code:'invalid'}],message:'Corrige el teléfono.'};
    return {items:[],next_cursor:null};
  });
  render(<CatalogScreen api={{request} as unknown as ApiClient} role={employeeRole}/>);
  fireEvent.click(screen.getByRole('button',{name:'Clientes'}));
  fireEvent.click(screen.getByRole('button',{name:'Nuevo cliente'}));
  fireEvent.change(screen.getByLabelText('Nombre del cliente'),{target:{value:'Persona de ensayo'}});
  fireEvent.change(screen.getByLabelText('Teléfono'),{target:{value:'0990000012'}});
  fireEvent.click(screen.getByRole('button',{name:'Registrar cliente'}));
  expect(await screen.findByText('Corrige el teléfono.')).toBeTruthy();
  expect(screen.getByLabelText('Teléfono').getAttribute('aria-invalid')).toBe('true');
  await waitFor(()=>expect(document.activeElement).toBe(screen.getByLabelText('Teléfono')));
  expect((screen.getByLabelText('Nombre del cliente') as HTMLInputElement).value).toBe('Persona de ensayo');
  expect(screen.queryByText('Cliente registrado.')).toBeNull();
});

it('sin conexión no consulta ni habilita la creación de unidad',()=>{
  const original=Object.getOwnPropertyDescriptor(navigator,'onLine');
  Object.defineProperty(navigator,'onLine',{configurable:true,value:false});
  try{
    const request=vi.fn();
    render(<CatalogScreen api={{request} as unknown as ApiClient} role={employeeRole}/>);
    fireEvent.click(screen.getByRole('button',{name:'Inventario'}));
    expect(screen.getByText(/Sin conexión/)).toBeTruthy();
    expect((screen.getByRole('button',{name:'Nueva unidad'}) as HTMLButtonElement).disabled).toBe(true);
    expect(request).not.toHaveBeenCalled();
  }finally{
    if(original)Object.defineProperty(navigator,'onLine',original);
    else Reflect.deleteProperty(navigator,'onLine');
  }
});

it('preserva el formulario de cliente entre apartados sin repetir automáticamente la consulta',async()=>{
  const request=vi.fn(async()=>({items:[],next_cursor:null}));
  render(<CatalogScreen api={{request} as unknown as ApiClient} role={employeeRole}/>);
  fireEvent.click(screen.getByRole('button',{name:'Clientes'}));
  fireEvent.click(screen.getByRole('button',{name:'Nuevo cliente'}));
  const name=screen.getByLabelText('Nombre del cliente') as HTMLInputElement;
  fireEvent.change(name,{target:{value:'Persona ficticia'}});
  fireEvent.click(screen.getByRole('button',{name:'Modelos'}));
  expect(screen.queryByRole('textbox',{name:'Nombre del cliente'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Clientes'}));
  expect((screen.getByLabelText('Nombre del cliente') as HTMLInputElement).value).toBe('Persona ficticia');
});

it('revalida la confirmación de edición al cambiar un valor de modelo',async()=>{
  const model={id:'m-1',name:'Capa',category:'Teatro',description:'',active:true,version:1};
  const request=vi.fn(async(path:string)=>({items:path.startsWith('/models')?[model]:[],next_cursor:null}));
  render(<CatalogScreen api={{request} as unknown as ApiClient} role={adminRole}/>);
  fireEvent.click(screen.getByRole('button',{name:'Modelos'}));
  fireEvent.click(await screen.findByRole('button',{name:'Editar modelo Capa'}));
  const button=screen.getByRole('button',{name:'Guardar modelo'}) as HTMLButtonElement;
  fireEvent.click(screen.getByLabelText('Confirmo estos cambios.'));
  expect(button.disabled).toBe(false);
  fireEvent.change(screen.getByLabelText('Nombre',{exact:true}),{target:{value:'Capa nueva'}});
  expect(button.disabled).toBe(true);
});

it('vincula el catálogo visual al modelo real y a la disponibilidad de su unidad',async()=>{
 const request=vi.fn(async(path:string)=>({next_cursor:null,items:path.startsWith('/models')?
  [{id:'m1',name:'Capa de prueba',category:'Época',active:true}]:
  path.includes('model_id=m1')?[{id:'u1',sku:'PRUEBA',model_id:'m1',available:true,size:'M',state:'disponible',physical_state:'disponible'}]:[]}));
 const onTicket=vi.fn();
 render(<CatalogScreen role={employeeRole} api={{request} as unknown as ApiClient} onTicket={onTicket}/>);
 fireEvent.click(screen.getByRole('button',{name:'Catálogo visual'}));
 fireEvent.click(await screen.findByRole('button',{name:'Ver modelo Capa de prueba'}));
 fireEvent.click(await screen.findByRole('button',{name:'Añadir a ticket: PRUEBA'}));
 expect(onTicket).toHaveBeenCalledWith({unitId:'u1',modelId:'m1',sku:'PRUEBA',size:'M'});
});

it('distingue modelos homónimos y encuentra una ficha renombrada en la página siguiente',async()=>{
 const item={name:'Conde Vampiro Victoriano',category:'Terror',description:'Ilustración',active:true,version:1};
 const request=vi.fn(async(path:string)=>{
  if(path.includes('cursor='))return {items:[{...item,id:(await import('../../../backend/scripts/demo_models.json')).default['1'],name:'Nuevo título'}],next_cursor:null};
  return {items:path==='/models?limit=25'?Array.from({length:25},(_,i)=>({...item,id:String(i)})):[],next_cursor:path==='/models?limit=25'?'pag2':null};
 });
 render(<CatalogScreen api={{request} as unknown as ApiClient} role={employeeRole}/>);
 const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
 click('Modelos');
 expect(screen.queryByLabelText('Nombre del modelo')).toBeNull();
 click('Nuevo modelo');
 expect(screen.getByLabelText('Nombre del modelo')).toBeTruthy();
 click('Catálogo visual');
 await screen.findByText(/25 coincidencias/);
 expect(screen.queryByRole('img')).toBeNull();
 fireEvent.change(screen.getByLabelText('Buscar en modelos cargados'),{target:{value:'titulo'}});
 click('Buscar en los siguientes modelos');
 expect(await screen.findByRole('img',{name:'Nuevo título'})).toBeTruthy();
});

it('abre el catálogo visual en inicio, vuelve a la lista al pulsar su pestaña y conserva la búsqueda',async()=>{
 const model={id:'m-1',name:'Capa de prueba',category:'Época',description:'',active:true,version:1};
 const request=vi.fn(async(path:string)=>({items:path.startsWith('/models')?[model]:[],next_cursor:null}));
 render(<CatalogScreen role={employeeRole} api={{request} as unknown as ApiClient}/>);
 const search=await screen.findByLabelText('Buscar en modelos cargados');
 fireEvent.change(search,{target:{value:'Capa'}});
 fireEvent.click(await screen.findByRole('button',{name:'Ver modelo Capa de prueba'}));
 expect(await screen.findByRole('heading',{name:'Disponibilidad del inventario'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Modelos'}));
 fireEvent.click(screen.getByRole('button',{name:'Catálogo visual'}));
 expect(screen.queryByRole('heading',{name:'Disponibilidad del inventario'})).toBeNull();
 expect((screen.getByLabelText('Buscar en modelos cargados') as HTMLInputElement).value).toBe('Capa');
});

it('el contacto se consulta en un panel inmediato y desaparece al cerrarlo',async()=>{
 const person={id:'c1',name:'Persona ficticia',masked_phone:'••••0012'};
 const request=vi.fn(async(path:string)=>path==='/customers/c1'?{id:'c1',name:person.name,phone:'0000000012',email:null}:{items:path.startsWith('/customers')?[person]:[],next_cursor:null});
 render(<CatalogScreen role={employeeRole} api={{request} as unknown as ApiClient}/>);
 fireEvent.click(screen.getByRole('button',{name:'Clientes'}));
 const link=await screen.findByRole('button',{name:'Ver contacto de Persona ficticia'});
 fireEvent.click(link);
 expect(await screen.findByRole('dialog',{name:'Contacto del cliente'})).toBeTruthy();
 expect(await screen.findByText('0000000012')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Ocultar contacto'}));
 expect(screen.queryByText('0000000012')).toBeNull();
});

it('ofrece distintos ángulos y detalles y conserva el acceso a modelos sin fotografía',async()=>{
 const ids=(await import('../../../backend/scripts/demo_models.json')).default;
 const item=(id:string,name:string)=>({id,name,category:'Época',active:true,description:'',version:1});
 const request=vi.fn(async(path:string)=>({items:path.startsWith('/models')?[item(ids['1'],'Modelo A'),item(ids['2'],'Modelo B'),item('sin-foto','Modelo C')]:[],next_cursor:null}));
 render(<CatalogScreen role={employeeRole} api={{request} as unknown as ApiClient}/>);
 const next=await screen.findByRole('button',{name:'Foto siguiente de Modelo A'});
 fireEvent.click(screen.getByRole('button',{name:'Foto siguiente de Modelo B'}));
 expect(screen.getByRole('img',{name:/^Modelo B · Detalle/})).toBeTruthy();
 expect(screen.queryByRole('button',{name:'Foto siguiente de Modelo C'})).toBeNull();
 fireEvent.click(next);
 expect(screen.getByRole('img',{name:'Modelo A · Espalda'})).toBeTruthy();
 expect(screen.queryByRole('heading',{name:'Disponibilidad del inventario'})).toBeNull();
 const open=screen.getByRole('button',{name:'Ver modelo Modelo A'});
 fireEvent.keyDown(open,{key:'ArrowRight'});
 expect(screen.getByRole('img',{name:'Modelo A · Detalle del cuello'})).toBeTruthy();
 fireEvent.click(open);expect(screen.getByRole('heading',{name:'Disponibilidad del inventario'})).toBeTruthy();
});

it('identifica de forma explícita un modelo sin fotografía sin mostrar imágenes erróneas',async()=>{
 const request=vi.fn(async(path:string)=>({items:path.startsWith('/models')?[{id:'modelo-sin-imagen',name:'Modelo sin foto',category:'Época',active:true,description:'',version:1}]:[],next_cursor:null}));
 render(<CatalogScreen role={employeeRole} api={{request} as unknown as ApiClient}/>);
 const open=await screen.findByRole('button',{name:'Ver modelo Modelo sin foto'});
 expect(screen.getByText('Sin fotografía')).toBeTruthy();
 expect(screen.queryByRole('img',{name:/Modelo sin foto/})).toBeNull();
 fireEvent.click(open);
 expect(screen.getByRole('heading',{name:'Modelo sin foto'})).toBeTruthy();
});

it('un conflicto de versión conserva los borradores de unidad y accesorio al consultar',async()=>{
 const unit={id:'unit-1',sku:'SKU-001',model_id:'m-1',size:'M',state:'disponible',physical_state:'disponible',available:true,version:1};
 const component={id:'p1',name:'Gorro',expected_qty:1,condition:'bueno',replacement_cost:'12.50',active:true};
 let detailReads=0;
 const request=vi.fn(async(path:string,options?:{method?:string})=>{
  if(path==='/units/unit-1'&&options?.method==='PATCH')throw {status:409,code:'conflict',message:'Versión desactualizada.'};
  if(path==='/units/unit-1'){detailReads++;return {...unit,version:detailReads,components:[component]}}
  if(path.startsWith('/units'))return {items:[unit],next_cursor:null};
  return {items:[],next_cursor:null};
 });
 render(<CatalogScreen role={adminRole} api={{request} as unknown as ApiClient}/>);
 fireEvent.click(screen.getByRole('button',{name:'Inventario'}));
 fireEvent.click(await screen.findByRole('button',{name:'Ver detalles de SKU-001'}));
 const size=await screen.findByLabelText('Talla actualizada');
 fireEvent.change(size,{target:{value:'L'}});
 fireEvent.change(screen.getByLabelText('Motivo del cambio'),{target:{value:'Corrección sintética'}});
 fireEvent.click(screen.getByLabelText('Confirmo el cambio de la unidad.'));
 fireEvent.click(screen.getByRole('button',{name:'Guardar unidad'}));
 await screen.findByText('Versión desactualizada.');
 fireEvent.click(screen.getByRole('button',{name:'Editar Gorro'}));
 const name=screen.getByLabelText('Editar accesorio: nombre');
 fireEvent.change(name,{target:{value:'Gorro de ensayo'}});
 fireEvent.click(screen.getByRole('button',{name:'Consultar versión actual'}));
 expect(await screen.findByText(/La versión de la unidad ha cambiado/)).toBeTruthy();
 expect((screen.getByLabelText('Talla actualizada') as HTMLInputElement).value).toBe('L');
 expect((screen.getByLabelText('Editar accesorio: nombre') as HTMLInputElement).value).toBe('Gorro de ensayo');
 expect(screen.getByRole('button',{name:'Guardar unidad'}).matches(':disabled')).toBe(true);
});

it('el cierre de un modal no depende de que Web Animations esté operativo',async()=>{
 const model={id:'m-1',name:'Capa',category:'Teatro',description:'',active:true,version:1};
 const request=vi.fn(async(path:string)=>({items:path.startsWith('/models')?[model]:[],next_cursor:null}));
 vi.stubGlobal('matchMedia',()=>({matches:true}));
 const descriptor=Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype,'animate');
 const inert=Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype,'inert');
 Object.defineProperty(HTMLDialogElement.prototype,'inert',{value:false,writable:true,configurable:true});
 Object.defineProperty(HTMLDialogElement.prototype,'animate',{value:()=>{throw new Error('Animación indisponible')},configurable:true});
 try{
  render(<CatalogScreen api={{request} as unknown as ApiClient} role={adminRole}/>);
  fireEvent.click(screen.getByRole('button',{name:'Modelos'}));
  fireEvent.click(await screen.findByRole('button',{name:'Editar modelo Capa'}));
  const count=request.mock.calls.length;
  fireEvent.click(screen.getByRole('button',{name:'Cerrar edición'}));
  expect(screen.queryByRole('dialog',{name:'Editar Capa'})).toBeNull();
  expect(request).toHaveBeenCalledTimes(count);
 }finally{
  vi.unstubAllGlobals();
  if(descriptor)Object.defineProperty(HTMLDialogElement.prototype,'animate',descriptor);else Reflect.deleteProperty(HTMLDialogElement.prototype,'animate');
  if(inert)Object.defineProperty(HTMLDialogElement.prototype,'inert',inert);else Reflect.deleteProperty(HTMLDialogElement.prototype,'inert');
 }
});
