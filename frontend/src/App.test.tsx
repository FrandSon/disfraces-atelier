import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {expect,test,vi,afterEach} from 'vitest';
import App from './App';
vi.mock('./nativeTransport',()=>({isNative:false,nativeLogin:vi.fn(),nativeRequest:vi.fn(),nativeClear:vi.fn()}));
vi.mock('./pwa',()=>({registerPwa:vi.fn(),clearPwaPrivateCaches:vi.fn().mockResolvedValue(undefined)}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();document.cookie='atelier-local-signout=; Max-Age=0; Path=/'});
function healthResponse(response:Response){
 return vi.fn().mockImplementation((path:string)=>Promise.resolve(path.endsWith('/auth/me')?new Response('{}',{status:401}):response));
}
test('presents initial login and truthful health result',async()=>{
 const fetcher=healthResponse(new Response(JSON.stringify({status:'ok'}),{status:200,headers:{'Content-Type':'application/json'}}));
 vi.stubGlobal('fetch',fetcher);
 render(<App/>);
 expect(await screen.findByRole('button',{name:'Iniciar sesión'})).toBeTruthy();
 fireEvent.click(await screen.findByRole('button',{name:'Comprobar conexión'}));
 expect(await screen.findByText('Servidor y base de datos disponibles.')).toBeTruthy();
 expect(fetcher.mock.calls.some(c=>c[0]==='/api/v1/health')).toBe(true);
});
test('does not present HTTP 503 as healthy',async()=>{
 vi.stubGlobal('fetch',healthResponse(new Response('{}',{status:503})));
 render(<App/>);
 fireEvent.click(await screen.findByRole('button',{name:'Comprobar conexión'}));
 expect(await screen.findByText('No se pudo confirmar la conexión. Intenta de nuevo.')).toBeTruthy();
});
test('rejects unexpected success payload',async()=>{
 vi.stubGlobal('fetch',healthResponse(new Response('{"status":"unknown"}',{status:200})));
 render(<App/>);
 fireEvent.click(await screen.findByRole('button',{name:'Comprobar conexión'}));
 expect(await screen.findByText('No se pudo confirmar la conexión. Intenta de nuevo.')).toBeTruthy();
});
