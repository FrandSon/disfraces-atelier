import {render,screen,fireEvent,cleanup,within,waitFor} from '@testing-library/react';
import {expect,test,vi,afterEach} from 'vitest';
import App from './App';
import {AtelierApi} from './api';
import {AccountSecurity} from './screens/AccountSecurity';
vi.mock('./nativeTransport',()=>({isNative:false,nativeLogin:vi.fn(),nativeVerifyMfa:vi.fn(),nativeRequest:vi.fn(),nativeClear:vi.fn()}));
vi.mock('./pwa',()=>({registerPwa:vi.fn(),clearPwaPrivateCaches:vi.fn().mockResolvedValue(undefined)}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();document.cookie='atelier-local-signout=; Max-Age=0; Path=/'});
const sessionId='11111111-1111-4111-8111-111111111111';
const session={user_id:sessionId,role:'empleado',must_reset:false,expires_at:new Date(Date.now()+3600000).toISOString(),idle_seconds:1800};
const respond=(body:unknown,status=200,context=true)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json',...(context?{'X-Atelier-Session-Context':sessionId}:{})}});
test('202 sólo abre el segundo paso; el código válido completa una sesión real',async()=>{
 const requests=vi.fn((path:string,opts?:RequestInit)=>{void opts;return Promise.resolve(path.endsWith('/auth/me')?respond({},401,false):path.endsWith('/auth/csrf')?respond({csrf:'ficticio'},200,false):path.endsWith('/auth/login/verify')?respond({...session,mfa_enabled:true,csrf:'sesion'}):path.endsWith('/auth/login')?respond({mfa_required:true,challenge:'A'.repeat(43),expires_at:new Date(Date.now()+180000).toISOString()},202,false):respond({items:[],next_cursor:null}));});
 vi.stubGlobal('fetch',requests);render(<App/>);
 fireEvent.change(await screen.findByLabelText('Usuario'),{target:{value:'sintetico'}});
 fireEvent.change(screen.getByLabelText('Contraseña',{exact:true}),{target:{value:'Frase ficticia'}});
 fireEvent.click(screen.getByRole('button',{name:'Iniciar sesión'}));
 expect(await screen.findByRole('heading',{name:'Verificación en dos pasos'})).toBeTruthy();
 expect(screen.queryByLabelText('Contraseña',{exact:true})).toBeNull();
 expect(screen.queryByRole('navigation')).toBeNull();
 expect(requests.mock.calls.some(c=>c[0].includes('/models'))).toBe(false);
 fireEvent.change(screen.getByLabelText('Código de verificación'),{target:{value:'123456'}});
 fireEvent.click(screen.getByRole('button',{name:'Verificar código'}));
 await screen.findByRole('heading',{name:'Catálogo visual'});
 const opts=requests.mock.calls.find(c=>c[0].endsWith('/auth/login/verify'))?.[1];
 expect(JSON.parse(String(opts?.body))).toEqual({challenge:'A'.repeat(43),code:'123456'});
 expect(opts?.headers).toMatchObject({'X-CSRF-Token':'ficticio'});
});
test('una cuenta con activación obligatoria no puede navegar ni cargar inventario',async()=>{
 const fetcher=vi.fn((path:string)=>Promise.resolve(path.endsWith('/auth/me')?respond({...session,role:'administrador',mfa_enrollment_required:true}):path.endsWith('/auth/csrf')?respond({csrf:'ficticio'}):path.endsWith('/auth/mfa')?respond({available:true,enabled:false,required:true,remaining_recovery_codes:0}):respond({items:[],next_cursor:null})));
 vi.stubGlobal('fetch',fetcher);render(<App/>);
 expect(await screen.findByRole('heading',{name:'Protege tu cuenta'})).toBeTruthy();
 expect(screen.queryByRole('navigation')).toBeNull();
 expect(screen.queryByRole('button',{name:'Atelier · Inicio'})).toBeNull();
 expect(screen.getByRole('button',{name:'Cerrar sesión'})).toBeTruthy();
 expect(fetcher.mock.calls.some(c=>c[0].includes('/models'))).toBe(false);
});
test('configura TOTP localmente, confirma la clave y no conserva códigos al salir',async()=>{
 let enabled=false;
 const recovery='12345678-abcdefgh-11111111-22222222'.replace('gh','ab');
 const fetcher=vi.fn((path:string)=>{
  if(path.endsWith('/auth/mfa/confirm')){enabled=true;return Promise.resolve(respond({recovery_codes:[recovery]}))}
  if(path.endsWith('/auth/mfa/enroll'))return Promise.resolve(respond({secret:'JBSWY3DPEHPK3PXP',otpauth_uri:'otpauth://totp/Atelier:synthetic?secret=JBSWY3DPEHPK3PXP&issuer=Atelier',expires_at:new Date(Date.now()+600000).toISOString()}));
  return Promise.resolve(path.endsWith('/auth/me')?respond({...session,...(enabled?{mfa_enabled:true}:{})}):path.endsWith('/auth/csrf')?respond({csrf:'ficticio'}):path.endsWith('/auth/mfa')?respond({available:true,enabled,required:false,remaining_recovery_codes:enabled?1:0}):path.endsWith('/auth/telegram')?respond({available:false,linked:false,pending:false,preferences:{login:true,suspicious:true,password:true,two_factor:true}}):respond({items:[],next_cursor:null}));
 });
 vi.stubGlobal('fetch',fetcher);render(<App/>);
 fireEvent.click(await screen.findByRole('button',{name:'Menú principal'}));
 fireEvent.click(await screen.findByRole('button',{name:'Seguridad de la cuenta'}));
 fireEvent.click(await screen.findByRole('button',{name:'Activar verificación en dos pasos'}));
 const panel=within(screen.getByRole('region',{name:'Verificación en dos pasos'}));
 fireEvent.change(panel.getByLabelText('Contraseña actual'),{target:{value:'Frase ficticia'}});
 fireEvent.click(panel.getByRole('button',{name:'Generar clave'}));
 expect(await panel.findByRole('img',{name:'Código QR para la aplicación autenticadora'})).toBeTruthy();
 expect(panel.getByText('JBSWY3DPEHPK3PXP')).toBeTruthy();
 fireEvent.change(panel.getByLabelText('Código de verificación'),{target:{value:'123456'}});
 fireEvent.click(panel.getByRole('button',{name:'Confirmar activación'}));
 expect(await panel.findByText(recovery)).toBeTruthy();
 expect(panel.queryByText('JBSWY3DPEHPK3PXP')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Atelier · Inicio'}));
 await waitFor(()=>expect(screen.queryByText(recovery)).toBeNull());
 expect(localStorage.length).toBe(0);
 expect(sessionStorage.length).toBe(0);
 expect(JSON.stringify(history.state)).not.toContain(recovery);
});


test('Telegram desactivado permite revocar la vinculación y no envía el token del bot al navegador',async()=>{
 const preferences={login:true,suspicious:true,password:true,two_factor:true};
 let linked=true;
 const fetcher=vi.fn((path:string,opts?:RequestInit)=>{
  if(path.endsWith('/auth/telegram/link/remove')){expect(opts?.headers).toMatchObject({'X-Reauth-Token':'ficticio'});linked=false}
  return Promise.resolve(path.endsWith('/auth/me')?respond(session):path.endsWith('/auth/csrf')?respond({csrf:'ficticio'}):path.endsWith('/auth/reauthenticate')?respond({reauth_token:'ficticio'}):path.endsWith('/auth/mfa')?respond({available:false,enabled:false,required:false,remaining_recovery_codes:0}):respond({available:false,linked,pending:false,preferences}));
 });
 vi.stubGlobal('fetch',fetcher);
 const api=new AtelierApi();api.setReauthPrompt(async()=>'Frase ficticia');await api.restore();
 render(<AccountSecurity api={api} offline={false} externalBusy={false} required={false} onBusyChange={()=>{}} onFactorChanged={async()=>{}}/>);
 const telegram=within(await screen.findByRole('region',{name:'Alertas por Telegram'}));
 fireEvent.click(await telegram.findByRole('button',{name:'Desvincular Telegram'}));
 fireEvent.click(telegram.getByRole('button',{name:'Confirmar desvinculación'}));
 expect(await telegram.findByText('Telegram desvinculado.')).toBeTruthy();
 expect(telegram.queryByRole('button',{name:'Vincular Telegram'})).toBeNull();
});
test('Telegram requiere confirmación en el navegador; el enlace externo sólo aparece tras autorización',async()=>{
 const preferences={login:true,suspicious:true,password:true,two_factor:true};
 let linked=false,pending=false;
 const url='https://t.me/atelier_test_bot?start='+'A'.repeat(43);
 const calls=vi.fn((path:string,opts?:RequestInit)=>{
  if(path.endsWith('/auth/telegram/link/start')){pending=true;return Promise.resolve(respond({url,expires_at:new Date(Date.now()+300000).toISOString()}))}
  if(path.endsWith('/auth/telegram/link/confirm')){expect(JSON.parse(String(opts?.body))).toEqual({code:'12345678'});linked=true;pending=false}
  return Promise.resolve(path.endsWith('/auth/me')?respond(session):path.endsWith('/auth/csrf')?respond({csrf:'ficticio'}):path.endsWith('/auth/reauthenticate')?respond({reauth_token:'ficticio'}):path.endsWith('/auth/mfa')?respond({available:true,enabled:false,required:false,remaining_recovery_codes:0}):respond({available:true,linked,pending,preferences}));
 });
 vi.stubGlobal('fetch',calls);
 const api=new AtelierApi();api.setReauthPrompt(async()=>'Frase ficticia');await api.restore();
 const result=render(<AccountSecurity api={api} offline={false} externalBusy={false} required={false} onBusyChange={()=>{}} onFactorChanged={async()=>{}}/>);
 const panel=within(await screen.findByRole('region',{name:'Alertas por Telegram'}));
 fireEvent.click(await panel.findByRole('button',{name:'Vincular Telegram'}));
 const link=await panel.findByRole('link',{name:'Abrir chat de Telegram (otra aplicación o pestaña)'});
 expect(link.getAttribute('href')).toBe(url);
 expect(link.getAttribute('rel')).toBe('noopener noreferrer');
 expect(linked).toBe(false);
 window.dispatchEvent(new PageTransitionEvent('pagehide'));
 await waitFor(()=>expect(panel.queryByRole('link')).toBeNull());
 result.unmount();
 render(<AccountSecurity api={api} offline={false} externalBusy={false} required={false} onBusyChange={()=>{}} onFactorChanged={async()=>{}}/>);
 const resumed=within(await screen.findByRole('region',{name:'Alertas por Telegram'}));
 fireEvent.change(await resumed.findByLabelText('Código de vinculación'),{target:{value:'12345678'}});
 fireEvent.click(resumed.getByRole('button',{name:'Confirmar vinculación'}));
 expect(await resumed.findByText('Telegram vinculado correctamente.')).toBeTruthy();
 expect(resumed.queryByRole('link')).toBeNull();
 expect(calls.mock.calls.map(c=>c[0]).every(path=>path.startsWith('/api/v1/'))).toBe(true);
});

test('si el segundo factor finaliza con la pestaña oculta, protege la sesión antes de cargar la interfaz',async()=>{
 const visibility=vi.spyOn(document,'visibilityState','get').mockReturnValue('visible');
 let finish:(response:Response)=>void=()=>{};
 const pending=new Promise<Response>(resolve=>{finish=resolve});
 const requests=vi.fn((path:string)=>path.endsWith('/auth/login/verify')?pending:Promise.resolve(path.endsWith('/auth/me')?respond({},401,false):path.endsWith('/auth/csrf')?respond({csrf:'ficticio'},200,false):path.endsWith('/auth/login')?respond({mfa_required:true,challenge:'B'.repeat(43),expires_at:new Date(Date.now()+180000).toISOString()},202,false):respond({items:[],next_cursor:null})));
 vi.stubGlobal('fetch',requests);render(<App/>);
 try{
  fireEvent.change(await screen.findByLabelText('Usuario'),{target:{value:'sintetico'}});
  fireEvent.change(screen.getByLabelText('Contraseña',{exact:true}),{target:{value:'Frase ficticia'}});
  fireEvent.click(screen.getByRole('button',{name:'Iniciar sesión'}));
  fireEvent.change(await screen.findByLabelText('Código de verificación'),{target:{value:'123456'}});
  fireEvent.click(screen.getByRole('button',{name:'Verificar código'}));
  await waitFor(()=>expect(requests.mock.calls.some(c=>c[0].endsWith('/auth/login/verify'))).toBe(true));
  visibility.mockReturnValue('hidden');
  finish(respond({...session,csrf:'sesion',mfa_enabled:true}));
  expect(await screen.findByRole('heading',{name:'Sesión protegida'})).toBeTruthy();
  expect(screen.queryByRole('navigation')).toBeNull();
  expect(screen.queryByRole('button',{name:'Atelier · Inicio'})).toBeNull();
 }finally{visibility.mockRestore()}
});
