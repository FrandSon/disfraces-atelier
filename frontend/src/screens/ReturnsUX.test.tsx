import {cleanup, fireEvent, render, screen, within} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
import type {ApiClient,Role} from '../api';
import {ReturnsScreen} from './Returns';
afterEach(cleanup);
const employeeRole:Role='empleado';
const id='11111111-1111-4111-8111-111111111111', unit='22222222-2222-4222-8222-222222222222', piece='33333333-3333-4333-8333-333333333333', rid='44444444-4444-4444-8444-444444444444';
const ticket={id,status:'alquilado',version:2,pickup_date:'2026-12-29',due_date:'2026-12-30',units:[{unit_id:unit,price:'15.00',deposit:'30.00',tariff_version_id:piece}],components:[{id:piece,component_id:piece,unit_id:unit,name:'Gorro',delivered_qty:1,condition_out:'bueno',replacement_cost:'35.00'}],component_terms:[],payments:[],payments_next_cursor:null,deposit:'30.00',return_id:null,settlement_id:null};
const detail={return_id:rid,ticket_id:id,version:3,charges:[],retained:'0.00',refund:'30.00',outstanding:'0.00',status:'en_inspeccion',settlement:null,inspections:[{ticket_component_id:piece,qty:1,condition:'danado'}]};
async function load(settling=false, selectedTicket=ticket){
 const call=vi.fn().mockResolvedValueOnce(settling?{...selectedTicket,status:'en_inspeccion',return_id:rid}:selectedTicket);
 if(settling)call.mockResolvedValueOnce(detail);
 render(<ReturnsScreen api={{request:(path:string,...args:unknown[])=>path==='/units/'+unit?Promise.resolve({id:unit,sku:'DEMO-001'}):call(path,...args)} as unknown as ApiClient} role={employeeRole} initialTicketId={id}/>);
 fireEvent.click(screen.getByRole('button',{name:'Consultar ticket'}));
 await screen.findByText('Ticket '+id);
 return call;
}
test('cantidad borrada se mantiene vacía y bloquea recepción',async()=>{
 const call=await load();const input=screen.getByLabelText('Cantidad devuelta') as HTMLInputElement;
 fireEvent.change(input,{target:{value:''}});
 expect(input.value).toBe('');
 fireEvent.click(screen.getByRole('button',{name:'Registrar recepción'}));
 expect(call).toHaveBeenCalledTimes(1);
});
test('cantidad cero exige revisión explícita y el cambio invalida la revisión',async()=>{
 const call=await load();const input=screen.getByLabelText('Cantidad devuelta');
 fireEvent.change(input,{target:{value:'0'}});
 fireEvent.change(screen.getByLabelText('Condición de la pieza'),{target:{value:'faltante'}});
 fireEvent.click(screen.getByRole('button',{name:'Registrar recepción'}));expect(call).toHaveBeenCalledTimes(1);
 const confirm=screen.getByLabelText(/Confirmo las cantidades/);fireEvent.click(confirm);
 fireEvent.change(input,{target:{value:'1'}});
 fireEvent.change(input,{target:{value:'0'}});expect((screen.getByLabelText(/Confirmo las cantidades/) as HTMLInputElement).checked).toBe(false);
});
test('Daños y manchas exigen decidir si existe incidencia o no se cobra',async()=>{
 const call=await load();
 fireEvent.change(screen.getByLabelText('Condición de la pieza'),{target:{value:'danado'}});
 fireEvent.click(screen.getByRole('button',{name:'Registrar recepción'}));expect(call).toHaveBeenCalledTimes(1);
 expect(screen.getByLabelText(/Decisión de incidencia/)).toBeTruthy();
});
test('La disposición no está preseleccionada y los cambios invalidan confirmación',async()=>{
 const call=await load(true);
 const state=screen.getByLabelText('Estado final') as HTMLSelectElement;
 expect(state.value).toBe('');
 fireEvent.change(screen.getByLabelText('Motivo de disposición'),{target:{value:'Inspección realizada'}});
 fireEvent.change(screen.getByLabelText('Referencia del recibo de liquidación'),{target:{value:'recibo-1'}});
 const confirm=screen.getByLabelText(/Confirmo los importes anteriores/);
 fireEvent.click(confirm);fireEvent.click(screen.getByRole('button',{name:'Confirmar liquidación'}));expect(call).toHaveBeenCalledTimes(2);
 fireEvent.change(state,{target:{value:'en_reparacion'}});expect((confirm as HTMLInputElement).checked).toBe(false);
});
test('Decidir no aplicar cargo por daño no agrega incidencia en el POST',async()=>{
 const call=await load();
 call.mockResolvedValueOnce(detail).mockResolvedValueOnce({...ticket,status:'en_inspeccion',return_id:rid}).mockResolvedValueOnce(detail);
 fireEvent.change(screen.getByLabelText('Condición de la pieza'),{target:{value:'danado'}});
 fireEvent.change(screen.getByLabelText(/Decisión de incidencia/),{target:{value:'no-charge'}});
 fireEvent.click(screen.getByRole('button',{name:'Registrar recepción'}));
 await screen.findByText('Devolución registrada');
 expect(call.mock.calls[1]?.[1]).toMatchObject({body:{items:[{ticket_component_id:piece,qty:1,condition:'danado'}],incidents:[]}});
});
test('Solicitar incidencia por mancha requiere registrar limpieza de esa unidad',async()=>{
 const call=await load();
 fireEvent.change(screen.getByLabelText('Condición de la pieza'),{target:{value:'manchado'}});
 fireEvent.change(screen.getByLabelText(/Decisión de incidencia/),{target:{value:'incident'}});
 fireEvent.click(screen.getByRole('button',{name:'Registrar recepción'}));expect(call).toHaveBeenCalledTimes(1);
 expect(screen.getByRole('alert').textContent).toContain('Decide si corresponde');
 fireEvent.click(screen.getByRole('button',{name:'Añadir incidencia'}));
 fireEvent.change(screen.getByLabelText('Detalle (sin datos personales)'),{target:{value:'Inspección sintética'}});
 expect((screen.getByLabelText(/Decisión de incidencia/) as HTMLSelectElement).value).toBe('');
 fireEvent.change(screen.getByLabelText(/Decisión de incidencia/),{target:{value:'incident'}});
 call.mockResolvedValueOnce(detail).mockResolvedValueOnce({...ticket,status:'en_inspeccion',return_id:rid}).mockResolvedValueOnce(detail);
 fireEvent.click(screen.getByRole('button',{name:'Registrar recepción'}));
 await screen.findByText('Devolución registrada');
 expect(call.mock.calls[1]?.[1]).toMatchObject({body:{incidents:[{unit_id:unit,kind:'cleaning',detail:'Inspección sintética'}]}});
});
test('Modo sin conexión bloquea recepción y consultas',async()=>{
 const call=await load();
 const original=Object.getOwnPropertyDescriptor(navigator,'onLine');
 Object.defineProperty(navigator,'onLine',{configurable:true,value:false});
 try{
   fireEvent(window,new Event('offline'));
   expect(screen.getByRole('button',{name:'Registrar recepción'}).matches(':disabled')).toBe(true);
   fireEvent.click(screen.getByRole('button',{name:'Consultar ticket'}));expect(call).toHaveBeenCalledTimes(1);
 }finally{if(original)Object.defineProperty(navigator,'onLine',original);else Reflect.deleteProperty(navigator,'onLine');fireEvent(window,new Event('online'));}
});
test('No-cargo contradice una incidencia de reparación de la misma pieza o unidad completa',async()=>{
 const call=await load();
 fireEvent.change(screen.getByLabelText('Condición de la pieza'),{target:{value:'danado'}});
 fireEvent.change(screen.getByLabelText(/Decisión de incidencia/),{target:{value:'no-charge'}});
 fireEvent.click(screen.getByRole('button',{name:'Añadir incidencia'}));
 fireEvent.change(screen.getByLabelText('Tipo'),{target:{value:'repair'}});
 fireEvent.change(screen.getByLabelText('Pieza (opcional)'),{target:{value:piece}});
 fireEvent.change(screen.getByLabelText('Detalle (sin datos personales)'),{target:{value:'Daño sintético'}});
 expect((screen.getByLabelText(/Decisión de incidencia/) as HTMLSelectElement).value).toBe('');
 fireEvent.change(screen.getByLabelText(/Decisión de incidencia/),{target:{value:'no-charge'}});
 fireEvent.click(screen.getByRole('button',{name:'Registrar recepción'}));
 expect(call).toHaveBeenCalledTimes(1);
 expect(screen.getByRole('alert').textContent).toContain('contradice');
});

test('La inspección e incidencia identifican la unidad por SKU',async()=>{
 await load();
 expect(screen.getByRole('group',{name:/Gorro · SKU DEMO-001/})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Añadir incidencia'}));
 expect(screen.getByRole('option',{name:'SKU DEMO-001'})).toBeTruthy();
});

test('No aplicar cargo por una pieza no bloquea una incidencia de otra pieza',async()=>{
 const other='55555555-5555-4555-8555-555555555555';
 const two={...ticket,components:[ticket.components[0]!,{...ticket.components[0]!,id:other,name:'Capa'}]};
 const call=await load(false,two);
 const gorro=within(screen.getByRole('group',{name:/Gorro · SKU/}));
 fireEvent.change(gorro.getByLabelText('Condición de la pieza'),{target:{value:'danado'}});
 fireEvent.change(gorro.getByLabelText(/Decisión de incidencia/),{target:{value:'no-charge'}});
 fireEvent.click(screen.getByRole('button',{name:'Añadir incidencia'}));
 fireEvent.change(screen.getByLabelText('Tipo'),{target:{value:'repair'}});
 fireEvent.change(screen.getByLabelText('Pieza (opcional)'),{target:{value:other}});
 fireEvent.change(screen.getByLabelText('Detalle (sin datos personales)'),{target:{value:'Capa dañada'} });
 fireEvent.change(gorro.getByLabelText(/Decisión de incidencia/),{target:{value:'no-charge'}});
 call.mockResolvedValueOnce(detail).mockResolvedValueOnce({...two,status:'en_inspeccion',return_id:rid}).mockResolvedValueOnce(detail);
 fireEvent.click(screen.getByRole('button',{name:'Registrar recepción'}));
 await screen.findByText('Devolución registrada');
 expect(call.mock.calls[1]?.[1]).toMatchObject({body:{incidents:[{ticket_component_id:other,kind:'repair'}]}});
});
test('Errores de incidente se asocian a sus índices y se limpian al corregir',async()=>{
 const call=await load();
 fireEvent.click(screen.getByRole('button',{name:'Añadir incidencia'}));
 fireEvent.change(screen.getByLabelText('Detalle (sin datos personales)'),{target:{value:'Detalle incorrecto'}});
 call.mockRejectedValueOnce({status:422,code:'validation_error',message:'Revisa los campos',fields:[{field:'incidents.0.detail',code:'invalid'}]});
 fireEvent.click(screen.getByRole('button',{name:'Registrar recepción'}));
 await screen.findByRole('alert');
 const input=screen.getByLabelText('Detalle (sin datos personales)');
 expect(input.getAttribute('aria-invalid')).toBe('true');
 expect(input.getAttribute('aria-describedby')).toBe('return-form-errors');
 fireEvent.change(input,{target:{value:'Detalle corregido'}});
 expect(input.hasAttribute('aria-invalid')).toBe(false);expect(screen.queryByRole('alert')).toBeNull();
});

test('cambiar de alquiler exige descartar y una consulta fallida conserva el borrador',async()=>{
 const call=await load();
 const quantity=screen.getByLabelText('Cantidad devuelta') as HTMLInputElement;
 fireEvent.change(quantity,{target:{value:'0'}});
 const next='55555555-5555-4555-8555-555555555555';
 fireEvent.change(screen.getByLabelText('Identificador del ticket'),{target:{value:next}});
 fireEvent.click(screen.getByRole('button',{name:'Consultar ticket'}));
 expect(call).toHaveBeenCalledTimes(1);
 fireEvent.click(screen.getByRole('button',{name:'Seguir revisando este ticket'}));
 expect(quantity.value).toBe('0');
 fireEvent.click(screen.getByRole('button',{name:'Consultar ticket'}));
 call.mockRejectedValueOnce({status:404,message:'Ticket no encontrado.'});
 fireEvent.click(screen.getByRole('button',{name:'Descartar y consultar ticket'}));
 expect(await screen.findByText('Ticket no encontrado.')).toBeTruthy();
 expect(screen.getByLabelText('Cantidad devuelta')).toBe(quantity);
 expect(quantity.value).toBe('0');
});

test('volver a la misma devolución cancela la intención anterior de abrir otro ticket y conserva borrador',async()=>{
 const next='55555555-5555-4555-8555-555555555555';
 const call=vi.fn().mockResolvedValue(ticket);
 const api={request:(path:string,...args:unknown[])=>path==='/units/'+unit?Promise.resolve({id:unit,sku:'DEMO-001'}):call(path,...args)} as unknown as ApiClient;
 const {rerender}=render(<ReturnsScreen api={api} role={employeeRole} entryRequest={{ticketId:id}}/>);
 fireEvent.click(screen.getByRole('button',{name:'Consultar ticket'}));
 await screen.findByText('Ticket '+id);
 fireEvent.change(screen.getByLabelText('Cantidad devuelta'),{target:{value:'0'}});
 rerender(<ReturnsScreen api={api} role={employeeRole} entryRequest={{ticketId:next}}/>);
 expect(screen.getByRole('heading',{name:'Hay cambios de devolución sin guardar'})).toBeTruthy();
 rerender(<ReturnsScreen api={api} role={employeeRole} entryRequest={{ticketId:id}}/>);
 expect(screen.queryByRole('heading',{name:'Hay cambios de devolución sin guardar'})).toBeNull();
 expect((screen.getByLabelText('Cantidad devuelta') as HTMLInputElement).value).toBe('0');
 expect(call).toHaveBeenCalledTimes(1);
});
