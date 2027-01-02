import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
import type {ApiClient,Role} from '../api';
import {DashboardScreen} from './Dashboard';
import {ReturnsScreen} from './Returns';
afterEach(cleanup);
const employee:Role='empleado',administrator:Role='administrador';
const api=(request:ReturnType<typeof vi.fn>)=>({request} as unknown as ApiClient);
test('El tablero no presenta cifras a empleados',()=>{
 const call=vi.fn();
 render(<DashboardScreen api={api(call)} role={employee}/>);
 expect(screen.getByText('Acceso reservado al personal administrador.')).toBeTruthy();
 expect(call).not.toHaveBeenCalled();
});
test('El tablero conserva ingreso neto negativo',async()=>{
 const call=vi.fn().mockResolvedValue({rented:1,overdue:0,laundry:0,repair:0,rental_income:'-6.00',retained:'0.00',incidents_by_unit:[],next_cursor:null});
 render(<DashboardScreen api={api(call)} role={administrator}/>);
 fireEvent.click(screen.getByRole('button',{name:'Consultar indicadores'}));
 expect(await screen.findByText('USD -6.00')).toBeTruthy();
});
test('La recepción exige ticket antes de habilitar liquidación',()=>{
 const call=vi.fn();
 render(<ReturnsScreen api={api(call)} role={employee}/>);
 expect(screen.getByLabelText('Identificador del ticket')).toBeTruthy();
 expect(screen.queryByRole('button',{name:'Confirmar liquidación'})).toBeNull();
});
test('Recepción envía las cantidades reales y muestra únicamente los cargos confirmados',async()=>{
 const ticketId='11111111-1111-4111-8111-111111111111',unitId='22222222-2222-4222-8222-222222222222',pieceId='33333333-3333-4333-8333-333333333333',returnId='44444444-4444-4444-8444-444444444444';
 const ticket={id:ticketId,status:'alquilado',version:2,pickup_date:'2026-12-29',due_date:'2026-12-30',units:[{unit_id:unitId,price:'15.00',deposit:'30.00',tariff_version_id:pieceId}],components:[{id:pieceId,component_id:pieceId,unit_id:unitId,name:'Gorro',delivered_qty:1,condition_out:'bueno',replacement_cost:'35.00'}],component_terms:[],payments:[],payments_next_cursor:null,deposit:'30.00',return_id:null,settlement_id:null};
 const received={return_id:returnId,ticket_id:ticketId,version:3,charges:[{unit_id:unitId,ticket_component_id:pieceId,kind:'missing',detail:'Piezas faltantes',amount:'35.00'}],retained:'30.00',refund:'0.00',outstanding:'5.00'};
 const call=vi.fn().mockResolvedValueOnce(ticket).mockResolvedValueOnce(received).mockResolvedValueOnce({...ticket,status:'en_inspeccion',version:3,return_id:returnId}).mockResolvedValueOnce({...received,status:'en_inspeccion',settlement:null,inspections:[{ticket_component_id:pieceId,qty:0,condition:'faltante'}]});
 render(<ReturnsScreen api={{request:(path:string,...args:unknown[])=>path.startsWith("/units/")?Promise.resolve({id:path.slice(7),sku:"DEMO-001"}):call(path,...args)} as unknown as ApiClient} role={employee} initialTicketId={ticketId}/>);
 fireEvent.click(screen.getByRole('button',{name:'Consultar ticket'}));
 const qty=await screen.findByLabelText('Cantidad devuelta');
 fireEvent.change(qty,{target:{value:'0'}});
 fireEvent.change(screen.getByLabelText('Condición de la pieza'),{target:{value:'faltante'}});
 fireEvent.click(screen.getByLabelText(/Confirmo las cantidades/));
 fireEvent.click(screen.getByRole('button',{name:'Registrar recepción'}));
 expect(await screen.findByText('USD 5.00')).toBeTruthy();
 expect(call.mock.calls[1]?.[0]).toBe('/tickets/'+ticketId+'/return');
 expect(call.mock.calls[1]?.[1]).toMatchObject({method:'POST',body:{version:2,items:[{ticket_component_id:pieceId,qty:0,condition:'faltante'}],incidents:[]}});
 expect(call.mock.calls[1]?.[1].idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
 expect(screen.queryByRole('option',{name:'Baja definitiva'})).toBeNull();
});
test('Una recepción incierta consulta la operación antes de reenviar la misma intención',async()=>{
 const ticketId='11111111-1111-4111-8111-111111111111',returnId='44444444-4444-4444-8444-444444444444';
 const ticket={id:ticketId,status:'alquilado',version:2,pickup_date:'2026-12-29',due_date:'2026-12-30',units:[{unit_id:'22222222-2222-4222-8222-222222222222',price:'15.00',deposit:'0.00',tariff_version_id:'33333333-3333-4333-8333-333333333333'}],components:[],component_terms:[],payments:[],payments_next_cursor:null,deposit:'0.00',return_id:null,settlement_id:null};
 const received={return_id:returnId,ticket_id:ticketId,version:3,charges:[],retained:'0.00',refund:'0.00',outstanding:'0.00'};
 const call=vi.fn().mockResolvedValueOnce(ticket).mockRejectedValueOnce({status:0,code:'network_error',message:'Respuesta perdida'}).mockRejectedValueOnce({status:404,code:'not_found'}).mockResolvedValueOnce(received).mockResolvedValueOnce({...ticket,status:'en_inspeccion',version:3,return_id:returnId}).mockResolvedValueOnce({...received,status:'en_inspeccion',settlement:null,inspections:[]});
 render(<ReturnsScreen api={{request:(path:string,...args:unknown[])=>path.startsWith("/units/")?Promise.resolve({id:path.slice(7),sku:"DEMO-001"}):call(path,...args)} as unknown as ApiClient} role={employee} initialTicketId={ticketId}/>);
 fireEvent.click(screen.getByRole('button',{name:'Consultar ticket'}));
 fireEvent.click(await screen.findByRole('button',{name:'Registrar recepción'}));
 fireEvent.click(await screen.findByRole('button',{name:'Consultar y reintentar operación original'}));
 expect(await screen.findByText('Devolución registrada')).toBeTruthy();
 const first=call.mock.calls[1]?.[1];
 expect(call.mock.calls[2]?.[0]).toBe('/operations/'+first.idempotencyKey+'?operation=receiveReturn');
 expect(call.mock.calls[3]?.[1]).toEqual(first);
});
test('El tablero destaca alertas calculadas a partir de los indicadores',async()=>{
 const call=vi.fn().mockResolvedValue({rented:4,overdue:2,laundry:1,repair:2,rental_income:'80.00',retained:'0.00',incidents_by_unit:[],next_cursor:null});
 render(<DashboardScreen api={api(call)} role={administrator}/>);
 fireEvent.click(screen.getByRole('button',{name:'Consultar indicadores'}));
 expect(await screen.findByText(/2 alquileres vencidos/)).toBeTruthy();
 expect(screen.getByText(/3 unidades en mantenimiento/)).toBeTruthy();
});
