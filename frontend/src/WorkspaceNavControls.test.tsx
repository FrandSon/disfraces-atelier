import {render,screen,fireEvent,cleanup,within,waitFor} from '@testing-library/react';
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
 expect(screen.queryByRole('button',{name:'Seguridad de la cuenta'})).toBeNull();
 fireEvent.click(menu);
 const nav=await screen.findByRole('navigation',{name:'Navegación principal'});
 expect(within(nav).getByRole('button',{name:'Seguridad de la cuenta'}).textContent).toBe('Seguridad de la cuenta');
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
 expect(header.queryByRole('button',{name:'Seguridad de la cuenta'})).toBeNull();
 expect(nav.getByRole('button',{name:'Más'}).getAttribute('aria-haspopup')).toBe('dialog');
 fireEvent.click(nav.getByRole('button',{name:'Tickets'}));
 expect(await screen.findByRole('heading',{name:'Tickets de alquiler'})).toBeTruthy();
 expect(nav.getByRole('button',{name:'Tickets'}).getAttribute('aria-current')).toBe('page');
});

test('el empleado abre seguridad directamente y conserva preferencia de navegación fuera del formulario',async()=>{
 session(true,'empleado');
 const nav=within(await screen.findByRole('navigation',{name:'Navegación principal'}));
 expect(nav.queryByRole('button',{name:'Más'})).toBeNull();
 expect(nav.queryByRole('button',{name:'Cambiar contraseña'})).toBeNull();
 const password=nav.getByRole('button',{name:'Seguridad de la cuenta'});
 expect(password.textContent).toBe('Seguridad de la cuenta');
 expect((password as HTMLButtonElement).disabled).toBe(false);
 fireEvent.click(password);
 const title=await screen.findByRole('heading',{name:'Seguridad de la cuenta',level:1});
 await waitFor(()=>expect(document.activeElement).toBe(title));
 expect(screen.getByRole('heading',{name:'Cambiar contraseña',level:2})).toBeTruthy();
 expect(screen.getByRole('region',{name:'Cambiar contraseña'})).toBeTruthy();
 expect(screen.getByRole('heading',{name:'Verificación en dos pasos',level:2})).toBeTruthy();
 expect(screen.getByRole('heading',{name:'Alertas por Telegram',level:2})).toBeTruthy();
 const preference=screen.getByRole('checkbox',{name:'Mantener navegación visible'});
 expect(preference.closest('form')).toBeNull();
 fireEvent.click(preference);
 expect((preference as HTMLInputElement).checked).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'Cancelar'}));
 expect(await screen.findByRole('navigation',{name:'Navegación principal'})).toBeTruthy();
});

test('la flecha sustituye el botón textual sólo tras desplazar suficiente contenido',async()=>{
 session(true,'administrador');
 const label='Volver al inicio de la página';
 await screen.findByRole('navigation',{name:'Navegación principal'});
 fireEvent.click(within(screen.getByRole('group',{name:'Apartados del catálogo'})).getByRole('button',{name:'Inventario'}));
 const heading=screen.getByRole('heading',{name:'Inventario'});
 heading.tabIndex=-1;heading.focus();
 await waitFor(()=>expect(document.activeElement).toBe(heading));
 expect(screen.queryByRole('button',{name:label})).toBeNull();
 const scroll=vi.fn();vi.stubGlobal('scrollTo',scroll);
 vi.stubGlobal('scrollY',100);fireEvent.wheel(window,{deltaY:100});fireEvent.scroll(window);
 vi.stubGlobal('scrollY',650);fireEvent.wheel(window,{deltaY:550});fireEvent.scroll(window);
 const arrow=await screen.findByRole('button',{name:label});
 expect(screen.queryByRole('button',{name:'Mostrar navegación'})).toBeNull();
 expect(screen.queryByRole('navigation',{name:'Navegación principal'})).toBeNull();
 fireEvent.click(arrow);
 expect(scroll).toHaveBeenCalledWith({top:0,behavior:'smooth'});
 expect(await screen.findByRole('navigation',{name:'Navegación principal'})).toBeTruthy();
 expect(screen.getByRole('heading',{name:'Inventario'})).toBe(document.activeElement);
});

test('la acción directa de seguridad del empleado queda bloqueada sin conexión',async()=>{
 session(true,'empleado');
 const nav=within(await screen.findByRole('navigation',{name:'Navegación principal'}));
 const password=nav.getByRole('button',{name:'Seguridad de la cuenta'});
 fireEvent(window,new Event('offline'));
 expect((password as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(password);
 expect(screen.queryByRole('heading',{name:'Seguridad de la cuenta'})).toBeNull();
});
