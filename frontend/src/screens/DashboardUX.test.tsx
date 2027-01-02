import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
import type {ApiClient,Role} from '../api';
import {ApiError} from '../api';
import {DashboardScreen} from './Dashboard';
afterEach(cleanup);
const administrator:Role='administrador';
const api=(request:ReturnType<typeof vi.fn>)=>({request} as unknown as ApiClient);
const userId='11111111-1111-4111-8111-111111111111';
const activity={blocked_requests:7,suppressed_events:12,covered_from:'2026-12-30',covered_to:'2026-12-30'};
const page={items:[{id:userId,action:'auth.login_success',actor_id:userId,entity_type:'auth',entity_id:null,result:'success',request_id:userId,occurred_at:'2026-12-30T15:00:00Z'}],next_cursor:null,security_activity:activity};

test('Bitácora muestra agregado con alcance y acción en lenguaje normal, no códigos técnicos por defecto',async()=>{
  const request=vi.fn().mockResolvedValue(page);
  render(<DashboardScreen role={administrator} api={api(request)}/>);
  fireEvent.click(screen.getByRole('button',{name:'Consultar bitácora'}));
  const summary=await screen.findByRole('region',{name:'Actividad de seguridad agregada'});
  expect(within(summary).getByText('7')).toBeTruthy();
  expect(within(summary).getByText('12')).toBeTruthy();
  expect(within(summary).getByText(/mínimos observados/i)).toBeTruthy();
  expect(screen.getByRole('heading',{name:'Inicio de sesión · Éxito'})).toBeTruthy();
  const detail=screen.getByText('Datos técnicos').closest('details');
  expect(detail?.open).toBe(false);
});

test('Versiones anteriores no muestran cero falsamente y actor se elige por nombre del directorio autorizado',async()=>{
  const request=vi.fn().mockResolvedValueOnce({items:[{id:userId,username:'operador.prueba',active:true}],next_cursor:null})
    .mockResolvedValueOnce({items:page.items,next_cursor:null});
  render(<DashboardScreen role={administrator} api={api(request)}/>);
  fireEvent.click(screen.getByRole('button',{name:'Cargar actores por nombre'}));
  await screen.findByRole('option',{name:'operador.prueba'});
  fireEvent.change(screen.getByLabelText('Actor (opcional)'),{target:{value:userId}});
  fireEvent.change(screen.getByLabelText('Evento (opcional)'),{target:{value:'auth.login_success'}});
  fireEvent.click(screen.getByRole('button',{name:'Consultar bitácora'}));
  expect(await screen.findByText(/Resumen de seguridad no disponible en esta versión/i)).toBeTruthy();
  expect(screen.getByText('operador.prueba',{selector:'dd'})).toBeTruthy();
  await waitFor(()=>expect(request.mock.calls[1]?.[0]).toContain('actor_id='+userId));
  expect(request.mock.calls[1]?.[0]).toContain('action=auth.login_success');
});

test('Un acceso fallido no presenta la cuenta objetivo como identidad del actor verificada',async()=>{
  const request=vi.fn().mockResolvedValue({...page,items:[{...page.items[0],action:'auth.login_failed',result:'failure'}]});
  render(<DashboardScreen role={administrator} api={api(request)}/>);
  fireEvent.click(screen.getByRole('button',{name:'Consultar bitácora'}));
  expect(await screen.findByText('Cuenta objetivo (identidad no verificada)')).toBeTruthy();
});

test('Los resultados muestran el período aplicado y no paginan bajo filtros sin confirmar',async()=>{
  const request=vi.fn().mockResolvedValue({rented:1,overdue:0,laundry:0,repair:0,rental_income:'15.00',retained:'0.00',incidents_by_unit:[],next_cursor:'next'});
  render(<DashboardScreen role={administrator} api={api(request)}/>);
  fireEvent.click(screen.getByRole('button',{name:'Consultar indicadores'}));
  expect(await screen.findByText(/Período de los resultados:/)).toBeTruthy();
  const field=screen.getByLabelText('Desde') as HTMLInputElement;
  const earlier=new Date(Date.parse(field.value)-86400000).toISOString().slice(0,10);
  fireEvent.change(field,{target:{value:earlier}});
  expect(screen.getByText(/Cambiaste los filtros/)).toBeTruthy();
  expect((screen.getByRole('button',{name:'Ver más unidades'}) as HTMLButtonElement).disabled).toBe(true);
  expect(request).toHaveBeenCalledTimes(1);
});
test('Reserva afectada abre la solicitud de detalle del ticket y traduce motivo',async()=>{
 const request=vi.fn().mockResolvedValue({items:[{id:userId,status:'reservado',due_date:'2026-12-30',affected_reasons:['pending_inspection']}],next_cursor:null});
 const open=vi.fn();
 render(<DashboardScreen role={administrator} api={api(request)} onOpenTicket={open}/>);
 fireEvent.click(screen.getByRole('button',{name:'Consultar reservas afectadas'}));
 expect(await screen.findByText('Pendiente de inspección')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Abrir ticket '+userId.slice(0,8)}));
 expect(open).toHaveBeenCalledWith(userId);
});

test('La bitácora conserva el corte de eventos en la paginación, no lo confunde con contadores actualizados',async()=>{
  const request=vi.fn().mockResolvedValueOnce({...page,next_cursor:'next',events_before:'2026-12-30T15:05:00Z'})
    .mockResolvedValueOnce({...page,items:[],events_before:'2026-12-30T15:05:00Z'});
  render(<DashboardScreen role={administrator} api={api(request)}/>);
  fireEvent.click(screen.getByRole('button',{name:'Consultar bitácora'}));
  const cutoff=await screen.findByText(/Eventos registrados antes de/);
  expect(cutoff.textContent).toContain('del más reciente al más antiguo');
  fireEvent.click(screen.getByRole('button',{name:'Cargar más eventos'}));
  await waitFor(()=>expect(screen.queryByRole('button',{name:'Cargar más eventos'})).toBeNull());
  expect(screen.getByText(/Eventos registrados antes de/).textContent).toBe(cutoff.textContent);
  expect(request.mock.calls[1]?.[0]).toContain('cursor=next');
});
test('Un período excesivo cancela el estado de consulta sin iniciar una solicitud',()=>{
  const request=vi.fn();
  render(<DashboardScreen role={administrator} api={api(request)}/>);
  const field=screen.getByLabelText('Desde') as HTMLInputElement;
  const earlier=new Date(Date.parse(field.value)-32*86400000).toISOString().slice(0,10);
  fireEvent.change(field,{target:{value:earlier}});
  fireEvent.click(screen.getByRole('button',{name:'Consultar bitácora'}));
  expect(screen.getByRole('alert').textContent).toContain('hasta 31 días');
  expect(screen.getByText('Consulta no iniciada: revisa el período.')).toBeTruthy();
  expect(screen.queryByText('Consultando...')).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

test('Cursor anterior o inválido ofrece reiniciar sin borrar resultados actuales',async()=>{
  const request=vi.fn().mockResolvedValueOnce({...page,next_cursor:'old-cursor'})
    .mockRejectedValueOnce(new ApiError(422,'validation_error','Revisa los campos indicados.'));
  render(<DashboardScreen role={administrator} api={api(request)}/>);
  fireEvent.click(screen.getByRole('button',{name:'Consultar bitácora'}));
  fireEvent.click(await screen.findByRole('button',{name:'Cargar más eventos'}));
  expect((await screen.findByRole('alert')).textContent).toContain('Consultar bitácora');
  expect(screen.getByRole('heading',{name:'Inicio de sesión · Éxito'})).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Cargar más eventos'})).toBeNull();
});

test('las tasas muestran cuatro unidades y permiten ampliar y contraer sin consultar de nuevo',async()=>{
 const rows=Array.from({length:8},(_,i)=>({unit_id:String(i),sku:'AT-DEMO-'+i,rate:'0.25'}));
 const request=vi.fn().mockResolvedValue({rented:1,overdue:0,laundry:0,repair:0,rental_income:'15.00',retained:'0.00',incidents_by_unit:rows,next_cursor:null});
 render(<DashboardScreen role={administrator} api={api(request)}/>);
 fireEvent.click(screen.getByRole('button',{name:'Consultar indicadores'}));
 await screen.findByText('Unidad AT-DEMO-0');
 expect(screen.queryByText('Unidad AT-DEMO-4')).toBeNull();
 const more=screen.getByRole('button',{name:'Ver más unidades'});
 expect(more.getAttribute('aria-expanded')).toBe('false');
 fireEvent.click(more);
 expect(screen.getByText('Unidad AT-DEMO-7')).toBeTruthy();
 const less=screen.getByRole('button',{name:'Ver menos unidades'});
 expect(less.compareDocumentPosition(screen.getByText('Unidad AT-DEMO-7')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 expect(less.getAttribute('aria-expanded')).toBe('true');
 fireEvent.click(less);
 expect(screen.queryByText('Unidad AT-DEMO-4')).toBeNull();
 expect(request).toHaveBeenCalledTimes(1);
});

test('ver más del servidor conserva el cursor y la contracción conserva páginas ya cargadas',async()=>{
 const data=(from:number,to:number,next_cursor:string|null)=>({rented:0,overdue:0,laundry:0,repair:0,rental_income:'0.00',retained:'0.00',incidents_by_unit:Array.from({length:to-from},(_,i)=>({unit_id:String(i+from),sku:'AT-'+(i+from),rate:'0.00'})),next_cursor});
 const request=vi.fn().mockResolvedValueOnce(data(0,6,'next')).mockResolvedValueOnce(data(6,9,null));
 render(<DashboardScreen role={administrator} api={api(request)}/>);
 fireEvent.click(screen.getByRole('button',{name:'Consultar indicadores'}));
 await screen.findByText('Unidad AT-0');
 fireEvent.click(screen.getByRole('button',{name:/^Ver más unidades$/}));
 expect(screen.getByText('Unidad AT-5')).toBeTruthy();
 expect(request).toHaveBeenCalledTimes(1);
 fireEvent.click(screen.getByRole('button',{name:'Ver más unidades del servidor'}));
 expect(await screen.findByText('Unidad AT-8')).toBeTruthy();
 expect(request.mock.calls[1]?.[0]).toContain('cursor=next');
 expect(screen.getByText('Unidad AT-0')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Ver menos unidades'}));
 expect(screen.queryByText('Unidad AT-8')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:/^Ver más unidades$/}));
 expect(screen.getByText('Unidad AT-8')).toBeTruthy();
 expect(request).toHaveBeenCalledTimes(2);
});
