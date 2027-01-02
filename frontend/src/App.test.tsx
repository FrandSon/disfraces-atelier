import {render,screen,fireEvent,cleanup,within,waitFor} from '@testing-library/react';
import {expect,test,vi,afterEach} from 'vitest';
import App from './App';
import {AtelierApi} from './api';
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

test('una prueba de contraseña inválida no cierra la sesión ni autoriza el cambio',async()=>{
 const session={user_id:'11111111-1111-4111-8111-111111111111',role:'empleado',must_reset:false,expires_at:new Date(Date.now()+3600000).toISOString(),idle_seconds:1800};
 const ctx='11111111-1111-4111-8111-111111111111';
 const respond=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','X-Atelier-Session-Context':ctx}});
 const fetcher=vi.fn((path:string)=>Promise.resolve(path.endsWith('/auth/me')?respond(session):path.endsWith('/auth/csrf')?respond({csrf:'sintetico'}):path.endsWith('/auth/password')?respond({code:'proof_failed'},403):respond({items:[],next_cursor:null})));
 vi.stubGlobal('fetch',fetcher);
 render(<App/>);
 fireEvent.click(await screen.findByRole('button',{name:'Menú principal'}));
 fireEvent.click(await screen.findByRole('button',{name:'Seguridad de la cuenta'}));
 const main=within(screen.getByRole('main'));
 fireEvent.change(main.getByLabelText('Contraseña actual'),{target:{value:'Errónea ficticia'}});
 fireEvent.change(main.getByLabelText('Nueva contraseña'),{target:{value:'Frase sintética larga'}});
 fireEvent.click(main.getByRole('button',{name:'Cambiar contraseña'}));
 expect(await screen.findByText('No se pudo confirmar tu contraseña actual. Vuelve a intentarlo.')).toBeTruthy();
 expect(main.getByLabelText('Contraseña actual')).toBeTruthy();
 expect(screen.queryByRole('button',{name:'Iniciar sesión'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Cancelar'}));
 expect(await screen.findByRole('navigation',{name:'Navegación principal'})).toBeTruthy();
});

test('la contraseña se puede mostrar y ocultar sin enviar y conserva el valor',async()=>{
 const fetcher=healthResponse(new Response('{}',{status:503}));vi.stubGlobal('fetch',fetcher);
 render(<App/>);
 const main=within(screen.getByRole('main'));
 const input=await main.findByLabelText('Contraseña',{exact:true}) as HTMLInputElement;
 expect(input.type).toBe('password');
 fireEvent.change(input,{target:{value:'Frase ficticia'}});
 fireEvent.click(main.getByRole('button',{name:'Mostrar contraseña'}));
 expect(input.type).toBe('text');expect(input.value).toBe('Frase ficticia');
 fireEvent.click(main.getByRole('button',{name:'Ocultar contraseña'}));
 expect(input.type).toBe('password');expect(input.value).toBe('Frase ficticia');
 expect(fetcher.mock.calls.some(c=>c[0]==='/api/v1/auth/login')).toBe(false);
});

test('reauth con prueba errónea no envía la mutación ni pierde sesión, pero 401 real sí la cierra',async()=>{
 const ctx='11111111-1111-4111-8111-111111111111';
 const session={user_id:ctx,role:'administrador',must_reset:false,expires_at:new Date(Date.now()+3600000).toISOString(),idle_seconds:1800};
 const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','X-Atelier-Session-Context':ctx}});
 let revoked=false,correct=false;
 const fetcher=vi.fn((path:string)=>Promise.resolve(
  path.endsWith('/auth/me')?(revoked?json({code:'unauthenticated'},401):json(session)):
  path.endsWith('/auth/csrf')?json({csrf:'ficticio'}):
  path.endsWith('/auth/reauthenticate')?(correct?json({reauth_token:'ficticio'}):json({code:'proof_failed'},403)):
  json({id:'creado'},201)));
 vi.stubGlobal('fetch',fetcher);
 const api=new AtelierApi(),lost=vi.fn(),prompt=vi.fn().mockResolvedValue('Frase de prueba');
 api.setSessionLost(lost);api.setReauthPrompt(prompt);expect(await api.restore()).toBeTruthy();
 const options={method:'POST' as const,body:{username:'sintetico',role:'empleado'},reauthPurpose:'createUser'};
 await expect(api.request('/users',options)).rejects.toMatchObject({status:403,code:'proof_failed'});
 expect(fetcher.mock.calls.some(c=>c[0]==='/api/v1/users')).toBe(false);
 expect(lost).not.toHaveBeenCalled();correct=true;
 await expect(api.request('/users',options)).resolves.toEqual({id:'creado'});
 revoked=true;await expect(api.request('/auth/me')).rejects.toMatchObject({status:401});
 expect(lost).toHaveBeenCalledOnce();
});

test('login ocupado no permite cambiar de modo ni duplicar solicitudes y anuncia espera 429',async()=>{
 const ref='11111111-1111-4111-8111-111111111111';
 let release:(r:Response)=>void=()=>{};
 const pending=new Promise<Response>(resolve=>{release=resolve});
 const fetcher=vi.fn((path:string)=>path.endsWith('/auth/login')?pending:Promise.resolve(path.endsWith('/auth/csrf')?new Response('{"csrf":"sintetico"}'):new Response('{}',{status:401})));
 vi.stubGlobal('fetch',fetcher);render(<App/>);
 const submit=await screen.findByRole('button',{name:'Iniciar sesión'});
 const user=screen.getByLabelText('Usuario') as HTMLInputElement, password=screen.getByLabelText('Contraseña',{exact:true}) as HTMLInputElement;
 fireEvent.change(user,{target:{value:'sintetico'}});fireEvent.change(password,{target:{value:'Contraseña ficticia'}});
 fireEvent.click(submit);
 const toggle=screen.getByRole('button',{name:'Activar cuenta o recuperar contraseña'}) as HTMLButtonElement;
 expect(toggle.disabled).toBe(true);
 fireEvent.click(toggle);expect(screen.queryByRole('heading',{name:'Activar cuenta o recuperar acceso'})).toBeNull();
 fireEvent.submit(password.form!);
 await waitFor(()=>expect(fetcher.mock.calls.filter(c=>c[0].endsWith('/auth/login'))).toHaveLength(1));
 release(new Response(JSON.stringify({code:'rate_limited',request_id:ref}),{status:429,headers:{'Retry-After':'7'}}));
 expect(await screen.findByText(/Podrás volver a intentarlo en [0-9]+ s/)).toBeTruthy();
 expect((screen.getByRole('button',{name:'Iniciar sesión'}) as HTMLButtonElement).disabled).toBe(true);
 expect(screen.getByText('Referencia para soporte: '+ref)).toBeTruthy();
 expect(user.value).toBe('sintetico');expect(password.value).toBe('');
});

test('el formato se comprueba al salir y el error desaparece al corregir, sin enviar al servidor',async()=>{
 const fetcher=healthResponse(new Response('{}',{status:503}));vi.stubGlobal('fetch',fetcher);render(<App/>);
 const input=await screen.findByLabelText('Usuario') as HTMLInputElement;
 fireEvent.change(input,{target:{value:'Sintético'}});
 expect(input.getAttribute('aria-invalid')).toBeNull();
 fireEvent.blur(input);
 expect(input.getAttribute('aria-invalid')).toBe('true');
 expect(input.getAttribute('aria-describedby')).toContain('login-username-error');
 fireEvent.change(input,{target:{value:'sintetico'}});
 expect(input.getAttribute('aria-invalid')).toBeNull();
 expect(fetcher.mock.calls.some(c=>c[0]==='/api/v1/auth/login')).toBe(false);
});

test('el acceso sin sesión sólo ofrece autenticación, recuperación y diagnóstico',async()=>{
 const fetcher=healthResponse(new Response('{}',{status:401}));
 vi.stubGlobal('fetch',fetcher);
 render(<App/>);
 expect(await screen.findByRole('heading',{name:'Iniciar sesión'})).toBeTruthy();
 expect(screen.queryByRole('button',{name:'Explorar catálogo'})).toBeNull();
 expect(screen.queryByRole('button',{name:'Catálogo visual'})).toBeNull();
 expect(screen.queryByRole('navigation')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Activar cuenta o recuperar contraseña'}));
 expect(await screen.findByRole('heading',{name:'Activar cuenta o recuperar acceso'})).toBeTruthy();
 expect(screen.queryByRole('button',{name:'Explorar catálogo'})).toBeNull();
 expect(screen.getByRole('button',{name:'Comprobar conexión'})).toBeTruthy();
 expect(fetcher.mock.calls.every(([path])=>path.startsWith('/api/v1/auth/'))).toBe(true);
});

test('el tablero no descarga registros de módulos sin visitar y conserva los visitados',async()=>{
 const session={user_id:'11111111-1111-4111-8111-111111111111',role:'administrador',must_reset:false,expires_at:new Date(Date.now()+3600000).toISOString(),idle_seconds:1800};
 const fetcher=vi.fn((path:string)=>Promise.resolve(new Response(JSON.stringify(path.endsWith('/auth/me')?session:path.endsWith('/auth/csrf')?{csrf:'local'}:{items:[],next_cursor:null}),{headers:{'Content-Type':'application/json','X-Atelier-Session-Context':session.user_id}})));
 vi.stubGlobal('fetch',fetcher);
 render(<App/>);
 fireEvent.click(await screen.findByRole('button',{name:'Menú principal'}));
 const nav=within(await screen.findByRole('navigation'));
 const modules=()=>fetcher.mock.calls.filter(([path])=>!path.includes('/auth/')).map(([path])=>path);
 await waitFor(()=>expect(modules()).toEqual(['/api/v1/models?limit=25']));
 fireEvent.click(nav.getByRole('button',{name:'Tickets'}));
 await waitFor(()=>expect(modules()).toEqual(['/api/v1/models?limit=25','/api/v1/tickets?limit=25']));
 fireEvent.click(nav.getByRole('button',{name:'Tablero y auditoría'}));
 fireEvent.click(nav.getByRole('button',{name:'Tickets'}));
 expect(modules()).toHaveLength(2);
});

test('cambio obligatorio nunca muestra navegación ni salida hacia catálogo',async()=>{
 const ctx='11111111-1111-4111-8111-111111111111';
 const session={user_id:ctx,role:'empleado',must_reset:true,expires_at:new Date(Date.now()+3600000).toISOString(),idle_seconds:1800};
 const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','X-Atelier-Session-Context':ctx}});
 vi.stubGlobal('fetch',vi.fn((path:string)=>Promise.resolve(path.endsWith('/auth/me')?json(session):json({items:[],next_cursor:null}))));
 render(<App/>);
 expect(await screen.findByRole('heading',{name:'Cambiar contraseña',level:1})).toBeTruthy();
 expect(screen.queryByRole('heading',{name:'Seguridad de la cuenta'})).toBeNull();
 expect(screen.queryByRole('heading',{name:'Verificación en dos pasos'})).toBeNull();
 expect(screen.queryByRole('button',{name:'Atelier · Inicio'})).toBeNull();
 expect(screen.queryByRole('button',{name:'Cancelar'})).toBeNull();
 expect(screen.queryByRole('navigation')).toBeNull();
 window.dispatchEvent(new Event('atelier:device-back',{cancelable:true}));
 expect(screen.getByRole('heading',{name:'Cambiar contraseña'})).toBeTruthy();
});
