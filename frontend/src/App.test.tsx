import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { expect, test, vi, afterEach } from 'vitest';
import App from './App';
vi.mock('@capacitor/core',()=>({Capacitor:{isNativePlatform:()=>false},CapacitorHttp:{get:vi.fn()}}));
afterEach(()=>{cleanup(); vi.unstubAllGlobals()});
test('displays a truthful health result from the real HTTP boundary (mock response contract only)',async()=>{
  const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({status:'ok'}),{status:200,headers:{'Content-Type':'application/json'}}));
  vi.stubGlobal('fetch',fetcher);
  render(<App/>);
  fireEvent.click(screen.getByRole('button',{name:'Comprobar conexión'}));
  expect(await screen.findByText('Servidor y base de datos disponibles.')).toBeTruthy();
  expect(fetcher.mock.calls[0]?.[0]).toBe('/api/v1/health');
});
test('does not present HTTP 503 as healthy', async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{}',{status:503})));
  render(<App/>);
  fireEvent.click(screen.getByRole('button',{name:'Comprobar conexión'}));
  expect(await screen.findByText('No se pudo confirmar la conexión. Intenta de nuevo.')).toBeTruthy();
});
test('rejects unexpected success payload', async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('{"status":"unknown"}',{status:200})));
  render(<App/>);
  fireEvent.click(screen.getByRole('button',{name:'Comprobar conexión'}));
  expect(await screen.findByText('No se pudo confirmar la conexión. Intenta de nuevo.')).toBeTruthy();
});
