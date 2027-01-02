import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
import {ApiError,type ApiClient,type RequestOptions} from '../api';
import {TicketsScreen} from './Tickets';

vi.mock('../api',()=>({ApiError:class extends Error{
  constructor(public status:number,public code:string,message:string,public fields:{field:string;code:string}[]=[]){super(message)}
}}));
const screenRole={role:'empleado' as const};
const uid='22222222-2222-4222-8222-222222222222';
const cid='11111111-1111-4111-8111-111111111111';
const tid='33333333-3333-4333-8333-333333333333';
const tariff='44444444-4444-4444-8444-444444444444';
const customer={id:cid,name:'Cliente de prueba',masked_phone:'***123'};
const ticket={id:tid,status:'reservado',version:1,customer_id:cid,pickup_date:'2027-01-12',due_date:'2027-01-14',
  total:'20.00',advance:'6.00',balance:'14.00',deposit:'30.00',overdue:false,affected:false,affected_reasons:[],
  units:[{unit_id:uid,price:'20.00',deposit:'30.00',tariff_version_id:tariff}]};
const detail={...ticket,component_terms:[],components:[],payments:[],payments_next_cursor:null,return_id:null,settlement_id:null};
const quote={total:'20.00',advance:'6.00',balance:'14.00',deposit:'30.00',quote_hash:'synthetic-quoted',expires_at:'2099-01-01T00:00:00Z'};
afterEach(()=>{cleanup();vi.restoreAllMocks()});
test('missing response retains the same intent and checks operation result before re-sending',async()=>{
  let posts=0;
  const request=vi.fn(async(path:string,options?:RequestOptions)=>{
    if(path.startsWith('/customers'))return {items:[customer],next_cursor:null};
    if(path==='/quotes')return quote;
    if(path==='/tickets'&&options?.method==='POST'){
      posts++;
      if(posts===1)throw new ApiError(0,'network_error','No response');
      return ticket;
    }
    if(path.startsWith('/operations/'))throw new ApiError(404,'not_found','Not found');
    if(path==='/tickets/'+tid)return detail;
    return {items:[],next_cursor:null};
  });
  render(<TicketsScreen api={{request} as unknown as ApiClient} {...screenRole} initialUnitId={uid}/>);
  const selection=await screen.findByRole('option',{name:'Cliente de prueba · ***123'});
  expect(selection).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Cliente registrado'),{target:{value:cid}});
  fireEvent.click(screen.getByRole('button',{name:'Obtener cotización'}));
  expect(await screen.findByRole('heading',{name:'4. Confirmar cotización'})).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Referencia del recibo (sin datos de tarjeta)'),{target:{value:'REC-PRUEBA'}});
  fireEvent.click(screen.getByRole('button',{name:'Revisar reserva'}));
  fireEvent.click(screen.getByRole('button',{name:'Confirmar operación'}));
  expect(await screen.findByText('Operación pendiente de comprobar')).toBeTruthy();
  const retry=screen.getByRole('button',{name:'Comprobar resultado y recuperar operación'}) as HTMLButtonElement;
  await waitFor(()=>expect(retry.disabled).toBe(false));
  fireEvent.click(retry);
  expect(await screen.findByRole('heading',{name:'Detalle del ticket'})).toBeTruthy();
  const effects=request.mock.calls.filter(([path,opts])=>path==='/tickets'&&opts?.method==='POST');
  expect(effects).toHaveLength(2);
  expect(effects[0]?.[1]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
  expect(effects[1]?.[1]).toEqual(effects[0]?.[1]);
  const paths=request.mock.calls.map(([path])=>path);
  expect(paths.findIndex(path=>path.startsWith('/operations/'))).toBeGreaterThan(paths.indexOf('/tickets'));
  expect(paths.findIndex(path=>path.startsWith('/operations/'))).toBeLessThan(paths.lastIndexOf('/tickets'));
});
test('confirmed operation lookup retrieves ticket without resending a mutation',async()=>{
  const request=vi.fn(async(path:string,options?:RequestOptions)=>{
    if(path.startsWith('/customers'))return {items:[customer],next_cursor:null};
    if(path==='/quotes')return quote;
    if(path==='/tickets'&&options?.method==='POST')throw new ApiError(503,'unavailable','lost');
    if(path.startsWith('/operations/'))return {ticket_id:tid,resource_id:tid};
    if(path==='/tickets/'+tid)return detail;
    return {items:[],next_cursor:null};
  });
  render(<TicketsScreen api={{request} as unknown as ApiClient} {...screenRole} initialUnitId={uid}/>);
  await screen.findByRole('option',{name:'Cliente de prueba · ***123'});
  fireEvent.change(screen.getByLabelText('Cliente registrado'),{target:{value:cid}});
  fireEvent.click(screen.getByRole('button',{name:'Obtener cotización'}));
  await screen.findByRole('heading',{name:'4. Confirmar cotización'});
  fireEvent.change(screen.getByLabelText('Referencia del recibo (sin datos de tarjeta)'),{target:{value:'REC-PRUEBA'}});
  fireEvent.click(screen.getByRole('button',{name:'Revisar reserva'}));
  fireEvent.click(screen.getByRole('button',{name:'Confirmar operación'}));
  const retry=await screen.findByRole('button',{name:'Comprobar resultado y recuperar operación'}) as HTMLButtonElement;
  await waitFor(()=>expect(retry.disabled).toBe(false));
  fireEvent.click(retry);
  await screen.findByRole('heading',{name:'Detalle del ticket'});
  expect(request.mock.calls.filter(([path,opts])=>path==='/tickets'&&opts?.method==='POST')).toHaveLength(1);
});

test('inventory handoff applies its searched dates and protects an existing ticket draft',async()=>{
  const request=vi.fn(async(path:string)=> path.startsWith('/customers')?{items:[customer],next_cursor:null}:{items:[],next_cursor:null});
  const api={request} as unknown as ApiClient;
  const first={unitId:uid,sku:'A-001',size:'M',modelId:'model-1',pickupDate:'2099-01-12',dueDate:'2099-01-14'};
  const second={...first,unitId:'55555555-5555-4555-8555-555555555555',sku:'A-002',pickupDate:'2099-01-20',dueDate:'2099-01-22'};
  const app=render(<TicketsScreen api={api} {...screenRole} entryContext={first}/>);
  await screen.findByRole('option',{name:'Cliente de prueba · ***123'});
  expect((screen.getByLabelText('Fecha de retiro') as HTMLInputElement).value).toBe(first.pickupDate);
  expect((screen.getByLabelText('Fecha límite de devolución') as HTMLInputElement).value).toBe(first.dueDate);
  expect(screen.getByRole('button',{name:'Quitar unidad A-001'})).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Cliente registrado'),{target:{value:cid}});
  app.rerender(<TicketsScreen api={api} {...screenRole} entryContext={second}/>);
  expect(await screen.findByText(/Existe un borrador sin confirmar/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Conservar borrador'}));
  expect((screen.getByLabelText('Cliente registrado') as HTMLSelectElement).value).toBe(cid);
  expect((screen.getByLabelText('Fecha de retiro') as HTMLInputElement).value).toBe(first.pickupDate);
  expect(screen.getByRole('button',{name:'Quitar unidad A-001'})).toBeTruthy();
  app.rerender(<TicketsScreen api={api} {...screenRole} entryContext={{...second}}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Descartar borrador y continuar'}));
  expect(await screen.findByRole('button',{name:'Quitar unidad A-002'})).toBeTruthy();
  expect((screen.getByLabelText('Fecha de retiro') as HTMLInputElement).value).toBe(second.pickupDate);
});

test('unavailable units during cotización expose only compatible available alternatives',async()=>{
  const replacement='55555555-5555-4555-8555-555555555555';
  const wrong='66666666-6666-4666-8666-666666666666';
  const unit=(id:string,sku:string,model_id:string,available:boolean)=>({id,sku,size:'M',model_id,state:available?'disponible':'reservado',physical_state:'disponible',available,version:1});
  const request=vi.fn(async(path:string)=>{
    if(path.startsWith('/customers'))return {items:[customer],next_cursor:null};
    if(path==='/quotes')throw new ApiError(409,'unit_unavailable','No disponible');
    if(path.startsWith('/units?'))return {items:[unit(uid,'A-001','model-1',false),unit(replacement,'A-002','model-1',true),unit(wrong,'B-001','otro-modelo',true)],next_cursor:null};
    return {items:[],next_cursor:null};
  });
  const entryContext={unitId:uid,sku:'A-001',size:'M',modelId:'model-1',pickupDate:'2099-01-12',dueDate:'2099-01-14'};
  render(<TicketsScreen api={{request} as unknown as ApiClient} {...screenRole} entryContext={entryContext}/>);
  await screen.findByRole('option',{name:'Cliente de prueba · ***123'});
  fireEvent.change(screen.getByLabelText('Cliente registrado'),{target:{value:cid}});
  fireEvent.click(screen.getByRole('button',{name:'Obtener cotización'}));
  fireEvent.click(await screen.findByRole('button',{name:'Buscar reemplazo de A-001'}));
  fireEvent.click(await screen.findByRole('button',{name:'Elegir reemplazo A-002'}));
  expect(screen.queryByRole('button',{name:'Elegir reemplazo B-001'})).toBeNull();
  expect(screen.getByRole('button',{name:'Quitar unidad A-002'})).toBeTruthy();
  expect((screen.getByLabelText('Cliente registrado') as HTMLSelectElement).value).toBe(cid);
});

test('unregistered customer fields validate the same bounded phone format on blur and retain other data',async()=>{
  const request=vi.fn(async(path:string)=>path.startsWith('/customers')?{items:[customer],next_cursor:null}:{items:[],next_cursor:null});
  render(<TicketsScreen api={{request} as unknown as ApiClient} {...screenRole} initialUnitId={uid}/>);
  await screen.findByRole('option',{name:'Cliente de prueba · ***123'});
  fireEvent.click(screen.getByRole('button',{name:'Registrar cliente'}));
  const name=screen.getByLabelText('Nombre del cliente') as HTMLInputElement;
  expect(name.maxLength).toBe(120);
  fireEvent.input(name,{target:{value:'Persona sintética'}});
  const phone=screen.getByLabelText('Teléfono') as HTMLInputElement;
  expect(phone.getAttribute('aria-invalid')).toBeNull();
  fireEvent.input(phone,{target:{value:'123'}});
  fireEvent.blur(phone);
  expect(phone.getAttribute('aria-invalid')).toBe('true');
  fireEvent.input(phone,{target:{value:'0990000012'}});
  expect(phone.getAttribute('aria-invalid')).toBeNull();
  expect(name.value).toBe('Persona sintética');
  expect(request.mock.calls.filter(([path])=>path==='/customers')).toHaveLength(0);
});

test('dashboard ticket handoff requires explicit discard of a new ticket',async()=>{
  const request=vi.fn(async(path:string)=>path.startsWith('/customers')?{items:[customer],next_cursor:null}:path==='/tickets/'+tid?detail:{items:[],next_cursor:null});
  const api={request} as unknown as ApiClient;
  const app=render(<TicketsScreen api={api} {...screenRole} initialUnitId={uid}/>);
  await screen.findByRole('option',{name:'Cliente de prueba · ***123'});
  fireEvent.change(screen.getByLabelText('Cliente registrado'),{target:{value:cid}});
  app.rerender(<TicketsScreen api={api} {...screenRole} initialUnitId={uid} detailRequest={{ticketId:tid}}/>);
  expect(await screen.findByText(/Abrir el ticket solicitado puede sustituir/)).toBeTruthy();
  expect(request.mock.calls.some(([p])=>p==='/tickets/'+tid)).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'Conservar borrador'}));
  expect((screen.getByLabelText('Cliente registrado') as HTMLSelectElement).value).toBe(cid);
  app.rerender(<TicketsScreen api={api} {...screenRole} initialUnitId={uid} detailRequest={{ticketId:tid}}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Descartar borrador y abrir ticket'}));
  expect(await screen.findByRole('heading',{name:'Detalle del ticket'})).toBeTruthy();
  expect(request.mock.calls.filter(([p])=>p==='/tickets/'+tid)).toHaveLength(1);
});

test('a create-ticket availability conflict keeps the draft and obtains a new quote before user reconfirmation',async()=>{
  const replacement='55555555-5555-4555-8555-555555555555';
  const other='66666666-6666-4666-8666-666666666666';
  const mk=(id:string,sku:string,model_id:string,available=true)=>({id,sku,size:'M',model_id,state:available?'disponible':'reservado',physical_state:'disponible',available,version:1});
  let postCount=0,quoteCount=0;
  const request=vi.fn(async(path:string,options?:RequestOptions)=>{
    if(path.startsWith('/customers'))return {items:[customer],next_cursor:null};
    if(path==='/quotes'){quoteCount++;return {...quote,quote_hash:'fresh-'+quoteCount};}
    if(path==='/tickets'&&options?.method==='POST'){
      postCount++;if(postCount===1)throw new ApiError(409,'unit_unavailable','No disponible');
      return ticket;
    }
    if(path==='/tickets/'+tid)return detail;
    if(path.startsWith('/units?')) return {items:[mk(uid,'A-001','model-1',postCount===0),mk(other,'B-001','model-2'),mk(replacement,'A-002','model-1')],next_cursor:null};
    return {items:[],next_cursor:null};
  });
  const context={unitId:uid,sku:'A-001',size:'M',modelId:'model-1',pickupDate:'2099-01-12',dueDate:'2099-01-14'};
  render(<TicketsScreen api={{request} as unknown as ApiClient} {...screenRole} entryContext={context}/>);
  await screen.findByRole('option',{name:'Cliente de prueba · ***123'});
  fireEvent.change(screen.getByLabelText('Cliente registrado'),{target:{value:cid}});
  fireEvent.click(screen.getByRole('button',{name:'Consultar disponibilidad'}));
  const otherControl=await screen.findByRole('checkbox',{name:/B-001/}) as HTMLInputElement;
  await waitFor(()=>expect(otherControl.disabled).toBe(false));
  fireEvent.click(otherControl);
  fireEvent.click(screen.getByRole('button',{name:'Obtener cotización'}));
  await screen.findByRole('heading',{name:'4. Confirmar cotización'});
  fireEvent.change(screen.getByLabelText('Referencia del recibo (sin datos de tarjeta)'),{target:{value:'REC-PRUEBA'}});
  fireEvent.click(screen.getByRole('button',{name:'Revisar reserva'}));
  fireEvent.click(screen.getByRole('button',{name:'Confirmar operación'}));
  fireEvent.click(await screen.findByRole('button',{name:'Buscar reemplazo de A-001'}));
  fireEvent.click(await screen.findByRole('button',{name:'Elegir reemplazo A-002'}));
  expect(screen.getByRole('button',{name:'Quitar unidad B-001'})).toBeTruthy();
  expect((screen.getByLabelText('Cliente registrado') as HTMLSelectElement).value).toBe(cid);
  expect((screen.getByLabelText('Fecha de retiro') as HTMLInputElement).value).toBe(context.pickupDate);
  expect(postCount).toBe(1);
  expect(screen.queryByRole('button',{name:'Revisar reserva'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Obtener cotización'}));
  await screen.findByRole('heading',{name:'4. Confirmar cotización'});
  expect((screen.getByLabelText('Referencia del recibo (sin datos de tarjeta)') as HTMLInputElement).value).toBe('REC-PRUEBA');
  fireEvent.click(screen.getByRole('button',{name:'Revisar reserva'}));
  fireEvent.click(screen.getByRole('button',{name:'Confirmar operación'}));
  expect(await screen.findByRole('heading',{name:'Detalle del ticket'})).toBeTruthy();
  const writes=request.mock.calls.filter(([p,o])=>p==='/tickets'&&o?.method==='POST').map(([,o])=>o!);
  expect(writes).toHaveLength(2);
  expect(writes[1]?.idempotencyKey).not.toBe(writes[0]?.idempotencyKey);
  expect(writes[1]?.body).toMatchObject({unit_ids:[replacement,other],customer_id:cid,quote_hash:'fresh-2',payment_reference:'REC-PRUEBA'});
});

test('confirmed operation with a missing detail never retries the mutation',async()=>{
  let detailReads=0;
  const request=vi.fn(async(path:string,options?:RequestOptions)=>{
    if(path.startsWith('/customers'))return {items:[customer],next_cursor:null};
    if(path==='/quotes')return quote;
    if(path==='/tickets'&&options?.method==='POST')throw new ApiError(503,'unavailable','lost');
    if(path.startsWith('/operations/'))return {ticket_id:tid,resource_id:tid};
    if(path==='/tickets/'+tid){detailReads++;if(detailReads===1)throw new ApiError(404,'not_found','Not found');return detail;}
    return {items:[],next_cursor:null};
  });
  render(<TicketsScreen api={{request} as unknown as ApiClient} {...screenRole} initialUnitId={uid}/>);
  await screen.findByRole('option',{name:'Cliente de prueba · ***123'});
  fireEvent.change(screen.getByLabelText('Cliente registrado'),{target:{value:cid}});
  fireEvent.click(screen.getByRole('button',{name:'Obtener cotización'}));
  await screen.findByRole('heading',{name:'4. Confirmar cotización'});
  fireEvent.change(screen.getByLabelText('Referencia del recibo (sin datos de tarjeta)'),{target:{value:'REC-PRUEBA'}});
  fireEvent.click(screen.getByRole('button',{name:'Revisar reserva'}));
  fireEvent.click(screen.getByRole('button',{name:'Confirmar operación'}));
  const retry=await screen.findByRole('button',{name:'Comprobar resultado y recuperar operación'}) as HTMLButtonElement;
  await waitFor(()=>expect(retry.disabled).toBe(false));
  fireEvent.click(retry);
  await waitFor(()=>expect(detailReads).toBe(1));
  await waitFor(()=>expect(retry.disabled).toBe(false));
  expect(request.mock.calls.filter(([path,opts])=>path==='/tickets'&&opts?.method==='POST')).toHaveLength(1);
  fireEvent.click(retry);
  expect(await screen.findByRole('heading',{name:'Detalle del ticket'})).toBeTruthy();
  expect(request.mock.calls.filter(([path,opts])=>path==='/tickets'&&opts?.method==='POST')).toHaveLength(1);
});

test('lost response creating a customer is recovered as a single contact, without repeating the confirmed POST',async()=>{
  const request=vi.fn(async(path:string,options?:RequestOptions)=>{
    if(path==='/customers'&&options?.method==='POST')throw new ApiError(503,'unavailable','lost');
    if(path.startsWith('/customers'))return {items:[],next_cursor:null};
    if(path.startsWith('/operations/'))return {resource_type:'customer',resource_id:cid,ticket_id:null,return_id:null,status:'completed'};
    return {items:[],next_cursor:null};
  });
  render(<TicketsScreen api={{request} as unknown as ApiClient} {...screenRole} initialUnitId={uid}/>);
  await waitFor(()=>expect((screen.getByRole('button',{name:'Registrar cliente'}) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button',{name:'Registrar cliente'}));
  fireEvent.change(screen.getByLabelText('Nombre del cliente'),{target:{value:'Persona sintética'}});
  fireEvent.change(screen.getByLabelText('Teléfono'),{target:{value:'0990000012'}});
  fireEvent.click(screen.getByRole('button',{name:'Guardar cliente'}));
  const retry=await screen.findByRole('button',{name:'Comprobar registro de cliente'});
  await waitFor(()=>expect((retry as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(retry);
  const option=await screen.findByRole('option',{name:'Persona sintética · ***012'});
  expect((option as HTMLOptionElement).selected).toBe(true);
  const posts=request.mock.calls.filter(([p,o])=>p==='/customers'&&o?.method==='POST');
  expect(posts).toHaveLength(1);
  expect(posts[0]?.[1]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
  expect(request.mock.calls.some(([p])=>p==='/operations/'+posts[0]?.[1]?.idempotencyKey+'?operation=createCustomer')).toBe(true);
});

test('indexed delivery validation identifies and focuses only the affected piece fields, clearing just the edited field',async()=>{
  const parts=[{id:'term-1',component_id:'part-1',unit_id:uid,name:'Sombrero',expected_qty:2,replacement_cost:'5.00'},{id:'term-2',component_id:'part-2',unit_id:uid,name:'Cinturón',expected_qty:2,replacement_cost:'5.00'}];
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Guayaquil',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const current={...detail,pickup_date:today,due_date:today,component_terms:parts};
  const request=vi.fn(async(path:string,options?:RequestOptions)=>{
    if(path==='/tickets/'+tid)return current;
    if(path.startsWith('/tickets?'))return {items:[current],next_cursor:null};
    if(path==='/tickets/'+tid+'/deliver'&&options?.method==='POST')throw new ApiError(422,'invalid','Invalid',[{field:'components.1.qty',code:'invalid'},{field:'components.1.condition',code:'invalid'}]);
    return {items:[],next_cursor:null};
  });
  render(<TicketsScreen api={{request} as unknown as ApiClient} {...screenRole} />);
  fireEvent.click(await screen.findByRole('button',{name:'Ver detalle del ticket '+tid.slice(0,8)}));
  fireEvent.click(await screen.findByRole('button',{name:'Registrar entrega'}));
  fireEvent.change(screen.getByLabelText('Referencia del recibo (sin datos de tarjeta)'),{target:{value:'REC-PRUEBA'}});
  fireEvent.click(screen.getByRole('button',{name:'Revisar operación'}));
  fireEvent.click(screen.getByRole('button',{name:'Confirmar operación'}));
  const quantities=screen.getAllByRole('spinbutton');
  const conditions=screen.getAllByRole('combobox');
  await waitFor(()=>expect(quantities[1]?.getAttribute('aria-invalid')).toBe('true'));
  expect(quantities[0]?.hasAttribute('aria-invalid')).toBe(false);
  expect(conditions[0]?.hasAttribute('aria-invalid')).toBe(false);
  expect(conditions[1]?.getAttribute('aria-invalid')).toBe('true');
  await waitFor(()=>expect(document.activeElement).toBe(quantities[1]));
  expect(document.getElementById(quantities[1]?.getAttribute('aria-describedby')??'')?.textContent).toMatch(/Cinturón/);
  fireEvent.change(quantities[1]!,{target:{value:'1'}});
  expect(quantities[1]?.hasAttribute('aria-invalid')).toBe(false);
  expect(conditions[1]?.getAttribute('aria-invalid')).toBe('true');
  expect((quantities[0] as HTMLInputElement).value).toBe('2');
  fireEvent.change(conditions[1]!,{target:{value:'manchado'}});
  expect(conditions[1]?.hasAttribute('aria-invalid')).toBe(false);
});

test('expired inventory date context remains explicit and cannot create a quote until corrected',async()=>{
  const request=vi.fn(async(path:string)=>path.startsWith('/customers')?{items:[customer],next_cursor:null}:{items:[],next_cursor:null});
  render(<TicketsScreen api={{request} as unknown as ApiClient} {...screenRole} entryContext={{unitId:uid,sku:'SKU-01',modelId:'m1',size:'M',pickupDate:'2000-01-01',dueDate:'2000-01-02'}}/>);
  await screen.findByRole('option',{name:'Cliente de prueba · ***123'});
  fireEvent.change(screen.getByLabelText('Cliente registrado'),{target:{value:cid}});
  expect((screen.getByLabelText('Fecha de retiro') as HTMLInputElement).value).toBe('2000-01-01');
  expect((screen.getByLabelText('Fecha límite de devolución') as HTMLInputElement).value).toBe('2000-01-02');
  expect(screen.getByText(/Las fechas del contexto ya no son válidas/)).toBeTruthy();
  fireEvent.submit(screen.getByRole('button',{name:'Obtener cotización'}).closest('form')!);
  expect(request.mock.calls.some(([p])=>p==='/quotes')).toBe(false);
});

test('consulta por intervalo y cliente sin enviar el nombre, conserva filtros al paginar y limpia',async()=>{
 const request=vi.fn(async(path:string)=>path.startsWith('/customers')?{items:[customer],next_cursor:null}:{items:[ticket],next_cursor:path.includes('from=')&&!path.includes('cursor=')?'pag2':null});
 render(<TicketsScreen api={{request} as unknown as ApiClient} {...screenRole}/>);
 const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
 await screen.findByText(/Ticket 33333333/);
 click('Elegir cliente');
 await screen.findByRole('option',{name:/Cliente de prueba/});
 const fill=(label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
 fill('Filtrar por cliente',cid);
 fill('Período desde','2027-01-15');
 fill('Período hasta','2027-01-14');
 click('Aplicar filtros');
 await screen.findByText(/El final del período/);
 expect(request.mock.calls).toHaveLength(2);
 fill('Período desde','2027-01-12');
 click('Aplicar filtros');
 await screen.findByRole('button',{name:'Cargar más tickets'});
 fill('Período desde','2027-01-11');
 click('Cargar más tickets');
 await waitFor(()=>expect(request.mock.calls.at(-1)?.[0]).toContain('cursor=pag2'));
 for(const [url] of request.mock.calls.slice(-2)){
  expect(url).toContain('customer_id='+cid);
  expect(url).toContain('from=2027-01-12');
  expect(url).toContain('to=2027-01-14');
  expect(url).not.toContain('Cliente');
 }
 click('Actualizar tickets');
 await waitFor(()=>expect(request.mock.calls.at(-1)?.[0]).not.toContain('cursor='));
 expect(request.mock.calls.at(-1)?.[0]).toContain('from=2027-01-12');
 click('Limpiar filtros de tickets');
 await waitFor(()=>expect(request.mock.calls.at(-1)?.[0]).toBe('/tickets?limit=25'));
});
