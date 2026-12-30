import {useCallback,useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {ApiError,AtelierApi,isLocallySignedOut,type Session} from './api';
import {checkHealth,type HealthState} from './health';
import {clearPwaPrivateCaches} from './pwa';
import {CatalogScreen} from './screens/Catalog';
import {AdminScreen} from './screens/Admin';
import {TicketsScreen} from './screens/Tickets';
import {ReturnsScreen} from './screens/Returns';
import {DashboardScreen} from './screens/Dashboard';

type View='inventory'|'tickets'|'returns'|'dashboard'|'admin';
const healthText:Record<HealthState,string>={
 ready:'Servidor y base de datos disponibles.',
 unavailable:'No se pudo confirmar la conexión. Intenta de nuevo.',
 unconfigured:'Servidor HTTPS no configurado para esta compilación de Android.',
 offline:'Sin conexión. Las operaciones permanecen bloqueadas.',
};
function message(error:unknown){return error instanceof ApiError?error.message:'No se pudo completar la operación. Intenta de nuevo.'}

function HealthPanel(){
 const [state,setState]=useState<HealthState|'loading'|'idle'>('idle');
 async function refresh(){setState('loading');setState(await checkHealth())}
 return <section aria-labelledby="health-title" className="panel health-panel">
   <h2 id="health-title">Diagnóstico de conexión</h2>
   <p className={'state state-'+state} role="status">{state==='idle'?'Conexión aún no comprobada.':state==='loading'?'Comprobando…':healthText[state]}</p>
   <button type="button" disabled={state==='loading'} onClick={()=>void refresh()}>Comprobar conexión</button>
 </section>
}

function Login({api,onLogin,offline}:{api:AtelierApi;onLogin:(s:Session)=>void;offline:boolean}){
 const [mode,setMode]=useState<'login'|'reset'>('login');const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const form=useRef<HTMLFormElement>(null);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy||offline)return;setBusy(true);setError('');
  const fd=new FormData(e.currentTarget);
  try{
   if(mode==='login'){const identity=await api.login(String(fd.get('username')??''),String(fd.get('password')??''));form.current?.reset();onLogin(identity)}
   else {await api.reset(String(fd.get('token')??''),String(fd.get('new_password')??''));form.current?.reset();setMode('login');setError('Contraseña restablecida. Inicia sesión con la nueva contraseña.')}
  }catch(e){setError(message(e));const pass=form.current?.querySelector<HTMLInputElement>(mode==='reset'?'#new-password':'#login-password');if(pass)pass.value=''}
  finally{setBusy(false)}
 }
 return <div className="login-layout"><section className="panel">
  <p className="eyebrow">Gestión de alquileres</p>
  <h1>{mode==='login'?'Bienvenido a Atelier':'Recuperar acceso'}</h1>
  <p>{mode==='login'?'Ingresa con tu cuenta de empleado o administrador.':'Utiliza el código de recuperación entregado por el administrador.'}</p>
  {error&&<p className="error" role="alert">{error}</p>}
  <form ref={form} onSubmit={e=>void submit(e)} className="stack">
   {mode==='login'?<>
    <div className="field"><label htmlFor="login-username">Usuario</label><input id="login-username" name="username" autoComplete="username" required minLength={3} maxLength={64}/></div>
    <div className="field"><label htmlFor="login-password">Contraseña</label><input id="login-password" name="password" type="password" autoComplete="current-password" required maxLength={128}/></div>
   </>:<>
    <div className="field"><label htmlFor="reset-token">Código de recuperación</label><input id="reset-token" name="token" type="password" autoComplete="one-time-code" required minLength={43} maxLength={128}/></div>
    <div className="field"><label htmlFor="new-password">Nueva contraseña (mínimo 12 caracteres)</label><input id="new-password" name="new_password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required/></div>
   </>}
   <button type="submit" disabled={busy||offline}>{busy?'Procesando…':mode==='login'?'Iniciar sesión':'Restablecer contraseña'}</button>
  </form><button className="secondary" type="button" onClick={()=>{form.current?.reset();setError('');setMode(mode==='login'?'reset':'login')}}>{mode==='login'?'¿Olvidaste tu contraseña?':'Volver a iniciar sesión'}</button>
 </section><HealthPanel/></div>
}
function PasswordChange({api,onDone,offline}:{api:AtelierApi;onDone:()=>void;offline:boolean}){
 const [busy,setBusy]=useState(false);const [error,setError]=useState('');const ref=useRef<HTMLFormElement>(null);
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(busy||offline)return;setBusy(true);setError('');const data=new FormData(e.currentTarget);
 try {await api.request<void>('/auth/password',{method:'POST',body:{current_password:String(data.get('current_password')??''),new_password:String(data.get('new_password')??'')}});ref.current?.reset();onDone()}catch(e){setError(message(e));ref.current?.reset()}finally{setBusy(false)}}
 return <section className="panel"><h1>Cambiar contraseña</h1><p>Por seguridad, se cerrarán tus sesiones al completar el cambio.</p>{error&&<p role="alert" className="error">{error}</p>}<form ref={ref} onSubmit={e=>void submit(e)} className="stack"><label htmlFor="current-password">Contraseña actual</label><input id="current-password" name="current_password" type="password" autoComplete="current-password" required maxLength={128}/><label htmlFor="password-new">Nueva contraseña</label><input id="password-new" name="new_password" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/><button disabled={busy||offline} type="submit">Cambiar contraseña</button></form></section>
}

export default function App(){
 const api=useMemo(()=>new AtelierApi(),[]);
 const [session,setSession]=useState<Session|null>(null);const [loading,setLoading]=useState(true);const [offline,setOffline]=useState(!navigator.onLine);
 const [notice,setNotice]=useState('');const [view,setView]=useState<View>('inventory');const [unit,setUnit]=useState<string|undefined>();const [ticket,setTicket]=useState<string|undefined>();const [changing,setChanging]=useState(false);
 const [checking,setChecking]=useState(false);const [idleWarning,setIdleWarning]=useState(false);
 const lastActivity=useRef(Date.now());const [activityTick,setActivityTick]=useState(0);
 const sessionEpoch=useRef(0);const concealEpoch=useRef(0);const privateArea=useRef<HTMLDivElement>(null);const invoker=useRef<HTMLElement|null>(null);
 const [reauthPurpose,setReauthPurpose]=useState<string|null>(null);const prompt=useRef<((s:string|null)=>void)|null>(null);const dialog=useRef<HTMLDialogElement>(null);
 const clear=useCallback((msg:string)=>{
   // No typed reauthentication password or pending promise survives a session loss.
   sessionEpoch.current++;dialog.current?.querySelector('form')?.reset();
   const resume=prompt.current;prompt.current=null;setReauthPurpose(null);resume?.(null);
   api.clearLocal();void clearPwaPrivateCaches();setSession(null);setUnit(undefined);setTicket(undefined);setChanging(false);setChecking(false);setIdleWarning(false);setNotice(msg)
 },[api]);
 const accept=useCallback((s:Session)=>{sessionEpoch.current++;lastActivity.current=Date.now();setActivityTick(t=>t+1);setChecking(false);setIdleWarning(false);setSession(s);setView(s.role==='administrador'?'dashboard':'inventory');setUnit(undefined);setTicket(undefined);setNotice('');setChanging(s.must_reset)},[]);
 useEffect(()=>{let active=true;api.setActivityListener(()=>{if(active){lastActivity.current=Date.now();setActivityTick(t=>t+1);setIdleWarning(false)}});api.setSessionLost(()=>{if(active)clear('Tu sesión no es válida. Vuelve a iniciar sesión.')});api.setReauthPrompt(purpose=>new Promise(resolve=>{if(prompt.current){resolve(null);return}invoker.current=document.activeElement instanceof HTMLElement?document.activeElement:null;prompt.current=resolve;setReauthPurpose(purpose)}));
 api.restore().then(s=>{if(active&&s)accept(s)}).catch(()=>{if(active)setNotice('No se pudo confirmar la sesión. Puedes iniciar sesión de nuevo.')}).finally(()=>{if(active)setLoading(false)});
 return()=>{active=false;api.setActivityListener(()=>{});api.setSessionLost(()=>{});api.setReauthPrompt(async()=>null);if(prompt.current){prompt.current(null);prompt.current=null}};
 },[api,accept,clear]);
 useEffect(()=>{const online=()=>setOffline(false),down=()=>setOffline(true);window.addEventListener('online',online);window.addEventListener('offline',down);return()=>{window.removeEventListener('online',online);window.removeEventListener('offline',down)}},[]);
 const deadline=session?Math.min(Date.parse(session.expires_at),lastActivity.current+session.idle_seconds*1000):0;
 const revalidate=useCallback(async()=>{
   if(!session)return;
   if(isLocallySignedOut()||Date.now()>=Math.min(Date.parse(session.expires_at),lastActivity.current+session.idle_seconds*1000)){clear('Tu sesión ha expirado.');return}
   setChecking(true);
   if(document.visibilityState!=='visible'||!navigator.onLine)return;
   const epoch=sessionEpoch.current;const conceal=concealEpoch.current;
   try{const current=await api.request<Session>('/auth/me');if(epoch===sessionEpoch.current&&conceal===concealEpoch.current&&document.visibilityState==='visible'){if(isLocallySignedOut()){clear('Tu sesión ha expirado.');return}setSession(current);if(current.role!==session.role)setView(current.role==='administrador'?'dashboard':'inventory');setChecking(false)}}
   catch(e){if(epoch!==sessionEpoch.current)return;if(e instanceof ApiError&&e.status===401)clear('Tu sesión ha expirado.');else setNotice('No se pudo verificar la sesión. Comprueba la conexión.')}
 },[api,clear,session]);
 useEffect(()=>{if(!session)return;
   const hide=()=>{
     concealEpoch.current++;
     if(privateArea.current)privateArea.current.hidden=true;
     document.querySelectorAll<HTMLElement>('[data-private-pass]').forEach(el=>{el.hidden=true;el.querySelector('form')?.reset()});
     // Close top-layer dialogs synchronously before a possible BFCache snapshot.
     privateArea.current?.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(node=>{node.dispatchEvent(new Event('cancel',{cancelable:true}));node.close()});
     dialog.current?.querySelector('form')?.reset();if(dialog.current?.open)dialog.current.close();
     setChecking(true);if(prompt.current){const cb=prompt.current;prompt.current=null;setReauthPurpose(null);cb(null)}
   };
   const visible=()=>{if(document.visibilityState==='visible')void revalidate();else hide()};
   const restored=(event:PageTransitionEvent)=>{if(event.persisted)void revalidate()};
   const reconnect=()=>{if(document.visibilityState==='visible')void revalidate()};
   window.addEventListener('online',reconnect);window.addEventListener('pagehide',hide);window.addEventListener('pageshow',restored);document.addEventListener('visibilitychange',visible);
   return()=>{window.removeEventListener('online',reconnect);window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',restored);document.removeEventListener('visibilitychange',visible)};
 },[session,revalidate]);
 useEffect(()=>{if(!session)return;
   const delay=Math.max(0,deadline-Date.now());
   const expiry=window.setTimeout(()=>clear('Tu sesión ha expirado por seguridad.'),delay);
   const warning=window.setTimeout(()=>setIdleWarning(true),Math.max(0,delay-120000));
   return()=>{clearTimeout(expiry);clearTimeout(warning)};
 },[session,deadline,activityTick,clear]);
 useEffect(()=>{if(reauthPurpose&&!dialog.current?.open)dialog.current?.showModal();else if(!reauthPurpose&&dialog.current?.open){dialog.current.close();if(invoker.current?.isConnected)invoker.current.focus();invoker.current=null}},[reauthPurpose]);
 useEffect(()=>{if(!session||checking||changing)return;const handle=requestAnimationFrame(()=>{const heading=privateArea.current?.querySelector<HTMLElement>('[data-active-view="true"] h1, [data-active-view="true"] h2');if(heading){heading.tabIndex=-1;heading.focus()}});return()=>cancelAnimationFrame(handle)},[session?.user_id,view,changing,checking]);
 function resolvePrompt(value:string|null){dialog.current?.querySelector('form')?.reset();const cb=prompt.current;prompt.current=null;setReauthPurpose(null);cb?.(value)}
 async function logout(){const revoked=await api.logout();clear(revoked?'Sesión cerrada.':'Salida local completada. No se pudo confirmar la revocación remota.')}
 const role=session?.role;
 return <>
  <a className="skip" href="#main">Saltar al contenido</a>
  <header className="brand-bar"><span className="brand">Atelier</span>{session&&<div className="actions"><span className="badge">{role==='administrador'?'Administrador':'Empleado'}</span><button type="button" className="secondary" onClick={()=>setChanging(true)} disabled={offline}>Cambiar contraseña</button><button type="button" onClick={()=>void logout()}>Cerrar sesión</button></div>}</header>
  {offline&&<p className="global-banner" role="status">Sin conexión. No puedes registrar cambios.</p>}
  {notice&&<p className="global-banner" role="status">{notice}</p>}
  {idleWarning&&session&&!checking&&<div role="status" className="global-banner">Tu sesión está a punto de expirar. El plazo máximo no se amplía. <button type="button" onClick={()=>void revalidate()} disabled={offline}>Continuar sesión</button></div>}
  {loading?<main id="main"><p role="status">Verificando sesión…</p></main>:!session?<main id="main"><Login api={api} offline={offline} onLogin={accept}/></main>:<main id="main" className="workspace">
    {checking&&<section className="panel" role="status"><h1>Sesión protegida</h1><p>Confirma la conexión antes de volver a mostrar datos privados.</p><button type="button" disabled={offline} onClick={()=>void revalidate()}>Verificar sesión</button></section>}
    {!checking&&(changing||session.must_reset)&&<div data-private-pass><PasswordChange api={api} offline={offline} onDone={()=>clear('Contraseña actualizada. Inicia sesión nuevamente.')}/>{!session.must_reset&&<button className="secondary" type="button" onClick={()=>setChanging(false)}>Cancelar</button>}</div>}
    <div ref={privateArea} hidden={checking||changing||session.must_reset}>
    <nav aria-label="Navegación principal" className="navigation"><button className={view==='inventory'?'selected':'secondary'} type="button" aria-current={view==='inventory'?'page':undefined} onClick={()=>setView('inventory')}>Inventario</button><button className={view==='tickets'?'selected':'secondary'} type="button" aria-current={view==='tickets'?'page':undefined} onClick={()=>setView('tickets')}>Tickets</button><button className={view==='returns'?'selected':'secondary'} type="button" aria-current={view==='returns'?'page':undefined} onClick={()=>setView('returns')}>Devoluciones</button>{role==='administrador'&&<><button className={view==='dashboard'?'selected':'secondary'} type="button" aria-current={view==='dashboard'?'page':undefined} onClick={()=>setView('dashboard')}>Tablero y auditoría</button><button className={view==='admin'?'selected':'secondary'} type="button" aria-current={view==='admin'?'page':undefined} onClick={()=>setView('admin')}>Administración</button></>}</nav>
    <div hidden={view!=='inventory'} data-active-view={view==='inventory'}><CatalogScreen api={api} role={session.role} onTicket={id=>{setUnit(id);setView('tickets')}}/></div>
    <div hidden={view!=='tickets'} data-active-view={view==='tickets'}><TicketsScreen api={api} role={session.role} initialUnitId={unit} onReturn={id=>{setTicket(id);setView('returns')}}/></div>
    <div hidden={view!=='returns'} data-active-view={view==='returns'}><ReturnsScreen api={api} role={session.role} initialTicketId={ticket}/></div>
    {role==='administrador'&&<><div hidden={view!=='dashboard'} data-active-view={view==='dashboard'}><DashboardScreen api={api} role={session.role}/></div><div hidden={view!=='admin'} data-active-view={view==='admin'}><AdminScreen api={api} role={session.role}/></div></>}
    </div>
  </main>}
  <dialog ref={dialog} aria-labelledby="reauth-title" onCancel={e=>{e.preventDefault();resolvePrompt(null)}}><h2 id="reauth-title">Confirma tu identidad</h2><p>Escribe tu contraseña actual para autorizar esta operación.</p><form className="stack" onSubmit={e=>{e.preventDefault();const value=String(new FormData(e.currentTarget).get('password')??'');e.currentTarget.reset();resolvePrompt(value)}}>
    <label htmlFor="reauth-password">Contraseña actual</label><input id="reauth-password" name="password" type="password" autoComplete="current-password" required maxLength={128}/>
    <div className="actions"><button type="submit">Confirmar</button><button className="secondary" type="button" onClick={()=>resolvePrompt(null)}>Cancelar</button></div>
  </form></dialog>
 </>;
}
