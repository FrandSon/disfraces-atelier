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
 fireEvent.click(screen.getByRole('button',{name:'Nueva cuenta'}));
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

it('no ofrece al administrador modificar o recuperar su propia cuenta mediante acciones prohibidas',async()=>{
 const me={id:'11111111-1111-4111-8111-111111111111',username:'admin.demo',role:'administrador',active:true,locked:false,version:1};
 const other={id:'22222222-2222-4222-8222-222222222222',username:'employee.demo',role:'empleado',active:true,locked:false,version:1};
 const request=vi.fn(async()=>({items:[me,other],next_cursor:null}));
 render(<AdminScreen api={{request} as unknown as ApiClient} role={adminRole} currentUserId={me.id}/>);
 fireEvent.click(await screen.findByRole('button',{name:'Gestionar cuenta admin.demo'}));
 expect((screen.getByLabelText('Rol asignado') as HTMLSelectElement).disabled||(screen.getByLabelText('Rol asignado').closest('fieldset') as HTMLFieldSetElement|null)?.disabled).toBe(true);
 expect(screen.queryByLabelText('Acción de recuperación')).toBeNull();
 expect(screen.getByText(/tu propia cuenta/)).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Gestionar cuenta employee.demo'}));
 expect(screen.getByLabelText('Acción de recuperación')).toBeTruthy();
 expect((screen.getByLabelText('Rol asignado') as HTMLSelectElement).disabled).toBe(false);
});

it('purga el código de un uso al cambiar de módulo sin volver a revelarlo',async()=>{
 const request=vi.fn(async(path:string,options?:{method?:string})=>path==='/users'&&options?.method==='POST'?{id:'u',activation_token:'codigo-sintetico-local'}:{items:[],next_cursor:null});
 const api={request} as unknown as ApiClient;
 const view=render(<AdminScreen api={api} role={adminRole} activeView/>);
 fireEvent.click(screen.getByRole('button',{name:'Nueva cuenta'}));
 fireEvent.change(screen.getByLabelText('Nuevo nombre de usuario'),{target:{value:'empleado.demo'}});
 fireEvent.click(screen.getByLabelText('Confirmo la creación de esta cuenta.'));
 fireEvent.click(screen.getByRole('button',{name:'Crear cuenta'}));
 expect(await screen.findByText('codigo-sintetico-local')).toBeTruthy();
 view.rerender(<AdminScreen api={api} role={adminRole} activeView={false}/>);
 expect(screen.queryByText('codigo-sintetico-local')).toBeNull();
 view.rerender(<AdminScreen api={api} role={adminRole} activeView/>);
 expect(screen.queryByText('codigo-sintetico-local')).toBeNull();
});

it('no revela un código cuya respuesta llega después de salir y volver al módulo',async()=>{
 let resolve!: (v:unknown)=>void;
 const deferred=new Promise(r=>{resolve=r});
 const request=vi.fn(async(path:string,options?:{method?:string})=>path==='/users'&&options?.method==='POST'?await deferred:{items:[],next_cursor:null});
 const api={request} as unknown as ApiClient;
 const view=render(<AdminScreen api={api} role={adminRole} activeView/>);
 fireEvent.click(screen.getByRole('button',{name:'Nueva cuenta'}));
 fireEvent.change(screen.getByLabelText('Nuevo nombre de usuario'),{target:{value:'empleado.demo'}});
 fireEvent.click(screen.getByLabelText('Confirmo la creación de esta cuenta.'));
 fireEvent.click(screen.getByRole('button',{name:'Crear cuenta'}));
 await waitFor(()=>expect(request).toHaveBeenCalledWith('/users',expect.objectContaining({method:'POST'})));
 view.rerender(<AdminScreen api={api} role={adminRole} activeView={false}/>);
 view.rerender(<AdminScreen api={api} role={adminRole} activeView/>);
 resolve({id:'u',activation_token:'codigo-tardio-sintetico'});
 await screen.findByText('Cuenta creada.');
 expect(screen.queryByText('codigo-tardio-sintetico')).toBeNull();
});

it('avisa antes de descartar una tarifa de otro modelo y distingue versiones vigentes/históricas',async()=>{
 const first={id:'m1',name:'Capa',category:'Prueba',description:'',active:true,version:1};
 const second={...first,id:'m2',name:'Sombrero'};
 const base={model_id:'m1',base_days:1,base_price:'15.00',extra_day:'2.00',late_day:'3.00',cleaning:'0.00',repair:'4.00',advance_pct:'0.00',deposit:'20.00'};
 const request=vi.fn(async(path:string)=>path.startsWith('/models')?{items:[first,second],next_cursor:null}:path.includes('/tariffs?model_id=m1')?{items:[{...base,id:'t1',valid_from:'2025-01-01'},{...base,id:'t2',valid_from:'2026-01-01'},{...base,id:'t3',valid_from:'2099-01-01'}],next_cursor:null}:{items:[],next_cursor:null});
 render(<AdminScreen api={{request} as unknown as ApiClient} role={adminRole}/>);
 fireEvent.click(screen.getByRole('button',{name:'Tarifas'}));
 await screen.findByRole('option',{name:'Capa · Prueba'});
 fireEvent.change(screen.getByLabelText('Modelo'),{target:{value:'m1'}});
 expect(await screen.findByText('Vigente')).toBeTruthy();
 expect(screen.getByText('Histórica')).toBeTruthy();
 expect(screen.getByText('Futura')).toBeTruthy();
 fireEvent.change(screen.getByLabelText('Precio base (USD)'),{target:{value:'15'}});
 fireEvent.change(screen.getByLabelText('Modelo'),{target:{value:'m2'}});
 expect(screen.getByText(/borrador de tarifa/)).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Conservar borrador'}));
 expect((screen.getByLabelText('Modelo') as HTMLSelectElement).value).toBe('m1');
 expect((screen.getByLabelText('Precio base (USD)') as HTMLInputElement).value).toBe('15');
 fireEvent.change(screen.getByLabelText('Modelo'),{target:{value:'m2'}});
 fireEvent.click(screen.getByRole('button',{name:'Descartar borrador y cambiar modelo'}));
 expect((screen.getByLabelText('Modelo') as HTMLSelectElement).value).toBe('m2');
 expect((screen.getByLabelText('Precio base (USD)') as HTMLInputElement).value).toBe('');
 expect(request.mock.calls.filter(([path])=>path==='/tariffs')).toHaveLength(0);
});

it('conserva borradores al alternar Personal y Tarifas sin persistirlos fuera de la sesión',async()=>{
 const request=vi.fn(async(path:string)=>path.startsWith('/models')?{items:[{id:'m1',name:'Capa',category:'Prueba',active:true,version:1}],next_cursor:null}:{items:[],next_cursor:null});
 render(<AdminScreen api={{request} as unknown as ApiClient} role={adminRole}/>);
 fireEvent.click(screen.getByRole('button',{name:'Nueva cuenta'}));
 fireEvent.change(screen.getByLabelText('Nuevo nombre de usuario'),{target:{value:'nuevo.demo'}});
 fireEvent.click(screen.getByRole('button',{name:'Tarifas'}));
 await screen.findByRole('option',{name:'Capa · Prueba'});
 fireEvent.change(screen.getByLabelText('Modelo'),{target:{value:'m1'}});
 fireEvent.change(screen.getByLabelText('Precio base (USD)'),{target:{value:'15'}});
 fireEvent.click(screen.getByRole('button',{name:'Personal'}));
 expect((screen.getByLabelText('Nuevo nombre de usuario') as HTMLInputElement).value).toBe('nuevo.demo');
 fireEvent.click(screen.getByRole('button',{name:'Tarifas'}));
 expect((screen.getByLabelText('Precio base (USD)') as HTMLInputElement).value).toBe('15');
 expect(request.mock.calls.filter(([path])=>path==='/tariffs')).toHaveLength(0);
});
