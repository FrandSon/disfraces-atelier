import {render, screen, fireEvent, waitFor, cleanup} from '@testing-library/react';
import {vi, expect, it, afterEach} from 'vitest';
import {AdminScreen} from './Admin';
import type {ApiClient,Role} from '../api';
const employeeRole:Role='empleado';
const adminRole:Role='administrador';
afterEach(cleanup);

it('no consulta personal ni tarifas para empleado',()=>{
  const request=vi.fn();
  render(<AdminScreen api={{request} as unknown as ApiClient} role={employeeRole}/>);
  expect(screen.getByText('Acceso reservado a administradores.')).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
});
it('crea usuario con reautenticación y muestra código de activación solo tras confirmación',async()=>{
  const request=vi.fn(async(path:string, options?: {method?:string})=>{
    if(path==='/users'&&options?.method==='POST') return {id:'u',activation_token:'solo-ejemplo-de-codigo-de-un-uso'};
    if(path.startsWith('/users')) return {items:[],next_cursor:null};
    throw new Error('Solicitud inesperada');
  });
  render(<AdminScreen api={{request} as unknown as ApiClient} role={adminRole}/>);
  fireEvent.change(screen.getByLabelText('Nuevo nombre de usuario'),{target:{value:'empleado.demo'}});
  fireEvent.click(screen.getByLabelText('Confirmo la creación de esta cuenta.'));
  fireEvent.click(screen.getByRole('button',{name:'Crear cuenta'}));
  await waitFor(()=>expect(request).toHaveBeenCalledWith('/users',{method:'POST',body:{username:'empleado.demo',role:'empleado'},reauthPurpose:'createUser'}));
  expect(await screen.findByText('solo-ejemplo-de-codigo-de-un-uso')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Ocultar código'}));
  expect(screen.queryByText('solo-ejemplo-de-codigo-de-un-uso')).toBeNull();
});

it('registra una nueva versión tarifaria con decimales exactos y propósito reauth',async()=>{
  const request=vi.fn(async(path:string, options?:{method?:string,body?:unknown})=>{
    if(path.startsWith('/users'))return {items:[],next_cursor:null};
    if(path.startsWith('/models'))return {items:[{id:'modelo-1',name:'Traje de ensayo',category:'Teatro',description:'',active:true,version:1}],next_cursor:null};
    if(path==='/tariffs'&&options?.method==='POST')return {id:'tarifa-1'};
    if(path.startsWith('/tariffs'))return {items:[],next_cursor:null};
    throw new Error('Solicitud inesperada');
  });
  render(<AdminScreen api={{request} as unknown as ApiClient} role={adminRole}/>);
  fireEvent.click(screen.getByRole('button',{name:'Tarifas'}));
  await screen.findByRole('option',{name:'Traje de ensayo · Teatro'});
  fireEvent.change(screen.getByLabelText('Modelo'),{target:{value:'modelo-1'}});
  for(const [label,val] of [
    ['Precio base (USD)','15,5'],['Día adicional (USD)','2'],['Mora diaria (USD)','3'],
    ['Limpieza (USD)','0'],['Reparación (USD)','5'],['Anticipo (%)','30'],['Garantía (USD)','20']
  ] as const) fireEvent.change(screen.getByLabelText(label),{target:{value:val}});
  fireEvent.click(screen.getByLabelText('Confirmo los importes y la vigencia de esta versión.'));
  fireEvent.click(screen.getByRole('button',{name:'Registrar versión tarifaria'}));
  await waitFor(()=>expect(request).toHaveBeenCalledWith('/tariffs',expect.objectContaining({
    method:'POST',reauthPurpose:'createTariff',body:expect.objectContaining({
      model_id:'modelo-1',base_days:1,base_price:'15.50',extra_day:'2.00',advance_pct:'30.00',deposit:'20.00'
    })
  })));
  expect(await screen.findByText('Nueva versión tarifaria registrada.')).toBeTruthy();
});
