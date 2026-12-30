import {render, screen, fireEvent, waitFor, cleanup} from '@testing-library/react';
import {vi, expect, it, afterEach} from 'vitest';
import {CatalogScreen} from './Catalog';
import type {ApiClient,Role} from '../api';
const employeeRole:Role='empleado';
afterEach(cleanup);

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
  expect(await screen.findByText('SKU-001')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Seleccionar SKU-001 para ticket'}));
  expect(onTicket).toHaveBeenCalledWith('unit-1');
  fireEvent.change(screen.getByLabelText('SKU'),{target:{value:'SKU-001'}});
  fireEvent.click(screen.getByRole('button',{name:'Consultar disponibilidad'}));
  await waitFor(()=>expect(request.mock.calls.some(([path])=>path.includes('sku=SKU-001'))).toBe(true));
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
  fireEvent.change(screen.getByLabelText('Nombre del cliente'),{target:{value:'Persona sintética'}});
  fireEvent.change(screen.getByLabelText('Teléfono'),{target:{value:'0990000012'}});
  fireEvent.click(screen.getByRole('button',{name:'Registrar cliente'}));
  await waitFor(()=>expect(request).toHaveBeenCalledWith('/customers',{
    method:'POST',body:{name:'Persona sintética',phone:'0990000012'}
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
  fireEvent.change(screen.getByLabelText('Nombre del cliente'),{target:{value:'Persona de ensayo'}});
  fireEvent.change(screen.getByLabelText('Teléfono'),{target:{value:'0990000012'}});
  fireEvent.click(screen.getByRole('button',{name:'Registrar cliente'}));
  expect(await screen.findByText('Corrige el teléfono.')).toBeTruthy();
  expect(screen.getByLabelText('Teléfono').getAttribute('aria-invalid')).toBe('true');
  expect((screen.getByLabelText('Nombre del cliente') as HTMLInputElement).value).toBe('Persona de ensayo');
  expect(screen.queryByText('Cliente registrado.')).toBeNull();
});

it('sin conexión no consulta ni habilita la creación de unidad',()=>{
  const original=Object.getOwnPropertyDescriptor(navigator,'onLine');
  Object.defineProperty(navigator,'onLine',{configurable:true,value:false});
  try{
    const request=vi.fn();
    render(<CatalogScreen api={{request} as unknown as ApiClient} role={employeeRole}/>);
    expect(screen.getByText(/Sin conexión/)).toBeTruthy();
    expect((screen.getByRole('button',{name:'Nueva unidad'}) as HTMLButtonElement).disabled).toBe(true);
    expect(request).not.toHaveBeenCalled();
  }finally{
    if(original)Object.defineProperty(navigator,'onLine',original);
    else Reflect.deleteProperty(navigator,'onLine');
  }
});
