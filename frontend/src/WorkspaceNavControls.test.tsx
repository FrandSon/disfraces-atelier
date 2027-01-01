import {render,screen,fireEvent,cleanup,within} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
import App from './App';

vi.mock('./nativeTransport',()=>({isNative:false,nativeLogin:vi.fn(),nativeRequest:vi.fn(),nativeClear:vi.fn()}));
vi.mock('./pwa',()=>({registerPwa:vi.fn(),clearPwaPrivateCaches:vi.fn().mockResolvedValue(undefined)}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();document.cookie='atelier-local-signout=; Max-Age=0; Path=/'});
function session(compact:boolean,role:'administrador'|'empleado'='empleado'){
 const id='11111111-1111-4111-8111-111111111111';
 const current={user_id:id,role,must_reset:false,expires_at:new Date(Date.now()+3600000).toISOString(),idle_seconds:1800};
 vi.stubGlobal('matchMedia',vi.fn((query:string)=>({matches:query.includes('min-width:64rem')?!compact:false,media:query,addEventListener:vi.fn(),removeEventListener:vi.fn()})));
 vi.stubGlobal('fetch',vi.fn((path:string)=>Promise.resolve(new Response(JSON.stringify(path.endsWith('/auth/me')?current:path.endsWith('/auth/csrf')?{csrf:'local'}:{items:[],next_cursor:null}),{headers:{'Content-Type':'application/json','X-Atelier-Session-Context':id}}))));
 render(<App/>);
}
test('el escritorio oculta acciones de cuenta en el panel hasta abrirlo',async()=>{
 session(false);
 const menu=await screen.findByRole('button',{name:'Menú principal'});
 expect(menu.getAttribute('aria-expanded')).toBe('false');
 expect(screen.queryByRole('button',{name:'Cerrar sesión'})).toBeNull();
 expect(screen.queryByRole('button',{name:'Cambiar contraseña'})).toBeNull();
 fireEvent.click(menu);
 const nav=await screen.findByRole('navigation',{name:'Navegación principal'});
 expect(within(nav).getByRole('button',{name:'Cambiar contraseña'})).toBeTruthy();
 expect(within(nav).getByRole('button',{name:'Cerrar sesión'})).toBeTruthy();
 fireEvent.click(within(nav).getByRole('button',{name:'Tickets'}));
 expect(await screen.findByRole('heading',{name:'Tickets de alquiler'})).toBeTruthy();
 expect(menu.getAttribute('aria-expanded')).toBe('true');
 fireEvent.click(menu);
 expect(screen.queryByRole('navigation',{name:'Navegación principal'})).toBeNull();
});
test('el móvil muestra tres destinos y Más sin menú superior ni contraseña en cabecera',async()=>{
 session(true,'administrador');
 const nav=within(await screen.findByRole('navigation',{name:'Navegación principal'}));
 expect(nav.getAllByRole('button').map(el=>el.textContent)).toEqual(['Inventario','Tickets','Devoluciones','Más']);
 expect(screen.queryByRole('button',{name:'Menú principal'})).toBeNull();
 const header=within(screen.getByRole('banner'));
 expect(header.getByRole('button',{name:'Cerrar sesión'})).toBeTruthy();
 expect(header.queryByRole('button',{name:'Cambiar contraseña'})).toBeNull();
 expect(nav.getByRole('button',{name:'Más'}).getAttribute('aria-haspopup')).toBe('dialog');
 fireEvent.click(nav.getByRole('button',{name:'Tickets'}));
 expect(await screen.findByRole('heading',{name:'Tickets de alquiler'})).toBeTruthy();
 expect(nav.getByRole('button',{name:'Tickets'}).getAttribute('aria-current')).toBe('page');
});
