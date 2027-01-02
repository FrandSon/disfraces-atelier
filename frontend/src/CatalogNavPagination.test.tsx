import {render,screen,fireEvent,cleanup,within,waitFor} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
import App from './App';

vi.mock('./nativeTransport',()=>({isNative:false,nativeLogin:vi.fn(),nativeRequest:vi.fn(),nativeClear:vi.fn()}));
vi.mock('./pwa',()=>({registerPwa:vi.fn(),clearPwaPrivateCaches:vi.fn().mockResolvedValue(undefined)}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();document.cookie='atelier-local-signout=; Max-Age=0; Path=/'});

test('la flecha no se muestra en catálogo visual y permanece en los demás apartados',async()=>{
 const id='11111111-1111-4111-8111-111111111111';
 const current={user_id:id,role:'administrador',must_reset:false,expires_at:new Date(Date.now()+3600000).toISOString(),idle_seconds:1800};
 vi.stubGlobal('matchMedia',vi.fn((query:string)=>({matches:false,media:query,addEventListener:vi.fn(),removeEventListener:vi.fn()})));
 vi.stubGlobal('fetch',vi.fn((path:string)=>Promise.resolve(new Response(JSON.stringify(path.endsWith('/auth/me')?current:path.endsWith('/auth/csrf')?{csrf:'local'}:{items:[],next_cursor:null}),{headers:{'Content-Type':'application/json','X-Atelier-Session-Context':id}}))));
 vi.stubGlobal('scrollTo',vi.fn());
 render(<App/>);
 await screen.findByRole('navigation',{name:'Navegación principal'});
 await waitFor(()=>expect(document.activeElement).toBe(screen.getByRole('heading',{name:'Catálogo visual'})));
 const label='Volver al inicio de la página';
 vi.stubGlobal('scrollY',650);fireEvent.wheel(window,{deltaY:650});fireEvent.scroll(window);
 expect(screen.queryByRole('button',{name:label})).toBeNull();
 expect(screen.queryByRole('button',{name:'Mostrar navegación'})).toBeNull();
 expect(screen.queryByRole('navigation',{name:'Navegación principal'})).toBeNull();
 vi.stubGlobal('scrollY',560);fireEvent.wheel(window,{deltaY:-90});fireEvent.scroll(window);
 expect(await screen.findByRole('navigation',{name:'Navegación principal'})).toBeTruthy();
 fireEvent.click(within(screen.getByRole('group',{name:'Apartados del catálogo'})).getByRole('button',{name:'Inventario'}));
 expect(await screen.findByRole('button',{name:label})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:label}));
 expect(window.scrollTo).toHaveBeenLastCalledWith({top:0,behavior:'smooth'});
 expect(screen.getByRole('heading',{name:'Inventario'})).toBe(document.activeElement);
});
