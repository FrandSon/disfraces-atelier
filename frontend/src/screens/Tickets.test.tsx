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
