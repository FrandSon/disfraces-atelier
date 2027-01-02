import {Brand} from './Brand';
import {Concealed} from './screens/Drawer';
import {DesktopNavigation,MobileNavigation,NavigationToggle,LogoutButton,NavigationPreference} from './WorkspaceNavControls';
import {useDialogBackdrop,useDialogHistory} from './screens/dialogBackdrop';
import {RefreshCw} from 'lucide-react';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {PasswordField,AuthError,RetryFeedback,authFailure,localAuthProblem,newPasswordRules,usernameRules,passwordLength,useRetryWait,validFactorCode,VerificationCodeField,type AuthProblem} from './AuthFields';
import {ApiError,AtelierApi,isLocallySignedOut,isMfaChallenge,type Session,type MfaChallenge,type ReauthProof} from './api';
import {checkHealth,type HealthState} from './health';
import {clearPwaPrivateCaches} from './pwa';
import {CatalogScreen} from './screens/Catalog';
import {AdminScreen} from './screens/Admin';
import {TicketsScreen,type TicketEntryContext} from './screens/Tickets';
import {ReturnsScreen} from './screens/Returns';
import {DashboardScreen} from './screens/Dashboard';
import {AccountSecurity} from './screens/AccountSecurity';

import {home,useWorkspaceNavigation,type View} from './workspaceNavigation';
import {useWorkspaceScroll,workspaceScreenKey} from './workspaceScroll';
const healthText:Record<HealthState,string>={
 ready:'Servidor y base de datos disponibles.',
 unavailable:'No se pudo confirmar la conexión. Intenta de nuevo.',
 unconfigured:'Servidor HTTPS no configurado para esta compilación de Android.',
 offline:'Sin conexión. Las operaciones permanecen bloqueadas.',
};

function HealthPanel(){
 const [state,setState]=useState<HealthState|'loading'|'idle'>('idle');
 async function refresh(){setState('loading');setState(await checkHealth())}
 return <section aria-labelledby="health-title" className="panel health-panel">
   <h2 className="sr-only" id="health-title">Diagnóstico de conexión</h2>
   <p className={'state state-'+state} role="status">{state==='idle'?'Sin verificar':state==='loading'?'Comprobando conexión… Si el servidor gratuito estaba inactivo, puede tardar alrededor de un minuto.':healthText[state]}</p>
   <button className="secondary" type="button" disabled={state==='loading'} onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>Comprobar conexión</button>
 </section>
}

function Login({api,onLogin,offline}:{api:AtelierApi;onLogin:(s:Session)=>void;offline:boolean}){
 const [mode,setMode]=useState<'login'|'reset'|'mfa'>('login');const [busy,setBusy]=useState(false);const [problem,setProblem]=useState<AuthProblem>();const [success,setSuccess]=useState('');
 const [challenge,setChallenge]=useState<(MfaChallenge&{username:string})>();const [resetFactor,setResetFactor]=useState(false);
 const retry=useRetryWait();const lock=useRef(false);const form=useRef<HTMLFormElement>(null);
 const mfaHeading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(mode==='mfa')mfaHeading.current?.focus()},[mode]);
 function abandonVerification(message=''){
  api.clearLocal();setChallenge(undefined);setMode('login');setProblem(undefined);setSuccess(message);form.current?.reset();
 }
 useEffect(()=>{
  if(!challenge||mode!=='mfa')return;
  const timer=window.setTimeout(()=>{api.clearLocal();setChallenge(undefined);setMode('login');setProblem({text:'La verificación caducó. Inicia sesión de nuevo.'})},Math.max(0,Date.parse(challenge.expires_at)-Date.now()));
  return()=>window.clearTimeout(timer);
 },[api,challenge,mode]);
 useEffect(()=>{if(!busy&&problem?.field&&problem.focus)(form.current?.elements.namedItem(problem.field) as HTMLElement|null)?.focus()},[problem,busy]);
 function checkField(field:string,blur=false){if(busy||!form.current||(!blur&&!problem))return;const data=new FormData(form.current);if(blur&&!String(data.get(field)??'')&&problem?.field!==field)return;if(blur||problem?.field===field){const invalid=mode==='mfa'?undefined:localAuthProblem(data,mode,field);if(invalid){setProblem(invalid);return}if(problem?.field===field)setProblem(undefined)}else if(!problem?.field)setProblem(undefined)}
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(lock.current||offline||retry.seconds>0)return;
  const fd=new FormData(e.currentTarget),code=String(fd.get('code')??'').trim();
  const invalid=mode==='mfa'?(!validFactorCode(code)?{field:'code',text:'Introduce un código válido de seis dígitos o de recuperación.'}:undefined):localAuthProblem(fd,mode)??(mode==='reset'&&(resetFactor||code)&&!validFactorCode(code)?{field:'code',text:'Introduce el código de verificación de tu cuenta.'}:undefined);
  if(invalid){setProblem({...invalid,focus:true});return}
  lock.current=true;setBusy(true);setProblem(undefined);setSuccess('');
  try{
   if(mode==='login'){
    const username=String(fd.get('username')??'');
    const result=await api.login(username,String(fd.get('password')??''));
    form.current?.reset();
    if(isMfaChallenge(result)){setChallenge({...result,username});setMode('mfa')}
    else onLogin(result);
   }else if(mode==='mfa'&&challenge){
    const identity=await api.verifyMfa(challenge.challenge,code,challenge.username);
    form.current?.reset();setChallenge(undefined);onLogin(identity);
   }else if(mode==='reset'){await api.reset(String(fd.get('token')??''),String(fd.get('new_password')??''),code||undefined);form.current?.reset();setResetFactor(false);setMode('login');setSuccess('Contraseña restablecida. Inicia sesión con la nueva contraseña.')}
  }catch(e){
   if(mode==='mfa'){
    setProblem({text:e instanceof ApiError&&e.status===401?'No se pudo confirmar el código. Verifica la hora de tu dispositivo o vuelve a iniciar sesión.':e instanceof ApiError?e.message:'No se pudo verificar el acceso.',focus:true});
    form.current?.reset();
   }else{
    if(mode==='reset'&&e instanceof ApiError&&e.code==='mfa_required'){setResetFactor(true);setProblem({field:'code',text:e.message,focus:true})}
    else setProblem({...authFailure(e,mode),focus:true});
   }
   retry.record(e);
   const pass=form.current?.querySelector<HTMLInputElement>(mode==='reset'?'#new-password':'#login-password');if(pass)pass.value='';
   if(mode==='reset'&&e instanceof ApiError&&e.status===401){const token=form.current?.querySelector<HTMLInputElement>('#reset-token');if(token)token.value=''}
  }finally{lock.current=false;setBusy(false)}
 }
 return <div className="login-layout">
 <div className="identity" aria-hidden="true"><Brand/><div><strong>Inventario y alquiler de vestuario</strong></div><footer>Ecuador · USD</footer></div>
 <div className="auth-column"><section className="panel">
  <Brand/>
  <p className="eyebrow">Gestión de alquileres</p>
  <div className="auth-flow-motion" key={mode}><h1 ref={mfaHeading} tabIndex={mode==='mfa'?-1:undefined}>{mode==='login'?'Iniciar sesión':mode==='reset'?'Activar cuenta o recuperar acceso':'Verificación en dos pasos'}</h1>
  {mode==='mfa'&&<p>Abre tu aplicación autenticadora e introduce el código temporal. Si ya no tienes acceso, utiliza uno de tus códigos de recuperación guardados.</p>}
  {mode==='reset'&&<p>{'Utiliza el código de activación o recuperación entregado por el administrador; es de un solo uso y dura 15 minutos.'}</p>}
  <AuthError problem={problem&&!problem.field?problem:undefined} id="auth-error"/>
  {success&&<p role="status" className="success">{success}</p>}
  <RetryFeedback seconds={retry.seconds} hasWait={retry.hasWait}/>
  <form ref={form} onSubmit={e=>void submit(e)} className="stack" noValidate aria-busy={busy}>
   {mode==='login'?<>
    <div className="field"><label htmlFor="login-username">Usuario</label><p id="login-username-help" className="auth-help">{usernameRules}</p><input id="login-username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={65} disabled={busy} aria-invalid={problem?.field==='username'?true:undefined} aria-describedby={'login-username-help'+(problem?.field==='username'?' login-username-error':'')} onChange={()=>checkField('username')} onBlur={()=>checkField('username',true)}/>
     <AuthError problem={problem?.field==='username'?problem:undefined} id="login-username-error"/>
    </div>
    <PasswordField key="login" id="login-password" name="password" label="Contraseña" autoComplete="current-password" busy={busy} problem={problem} onChange={()=>checkField('password')} onBlur={()=>checkField('password',true)}/>
   </>:mode==='mfa'?<VerificationCodeField id="login-mfa-code" busy={busy} problem={problem} onChange={()=>setProblem(undefined)}/>:<>
    <PasswordField key="token" id="reset-token" name="token" label="Código de recuperación" autoComplete="one-time-code" help="Introduce el código completo, sin espacios." busy={busy} problem={problem} onChange={()=>checkField('token')} onBlur={()=>checkField('token',true)}/>
    <PasswordField key="new" id="new-password" name="new_password" label="Nueva contraseña" autoComplete="new-password" help={newPasswordRules} busy={busy} problem={problem} onChange={()=>checkField('new_password')} onBlur={()=>checkField('new_password',true)}/>
    <VerificationCodeField id="reset-mfa-code" busy={busy} problem={problem} optional={!resetFactor} onChange={()=>setProblem(undefined)}/>
   </>}
   <button type="submit" disabled={busy||offline||retry.seconds>0}>{busy?'Procesando…':mode==='login'?'Iniciar sesión':mode==='mfa'?'Verificar código':'Restablecer contraseña'}</button>
   {busy&&<p role="status">Comprobando el acceso…</p>}
  </form></div><button className="secondary" type="button" disabled={busy} onClick={()=>{if(lock.current)return;if(mode==='mfa'){abandonVerification();return}form.current?.reset();setProblem(undefined);setSuccess('');setResetFactor(false);setMode(mode==='login'?'reset':'login')}}>{mode==='login'?'Activar cuenta o recuperar contraseña':'Volver a iniciar sesión'}</button>
 <HealthPanel/></section>
 </div></div>
}
function PasswordChange({api,onDone,onBusyChange,offline,mfaEnabled,externalBusy,mandatory}:{api:AtelierApi;onDone:()=>void;onBusyChange:(busy:boolean)=>void;offline:boolean;mfaEnabled:boolean;externalBusy:boolean;mandatory:boolean}){
 const [busy,setBusy]=useState(false);const [problem,setProblem]=useState<AuthProblem>();const [needsCode,setNeedsCode]=useState(false);const requireCode=mfaEnabled||needsCode;const ref=useRef<HTMLFormElement>(null);const lock=useRef(false);const retry=useRetryWait();
 useEffect(()=>{if(!busy&&problem?.field&&problem.focus)(ref.current?.elements.namedItem(problem.field) as HTMLElement|null)?.focus()},[problem,busy]);
 function checkField(field:string,blur=false){if(busy||!ref.current||(!blur&&!problem))return;const data=new FormData(ref.current);if(blur&&!String(data.get(field)??''))return;if(blur||problem?.field===field){const invalid=localAuthProblem(data,'change',field);if(invalid){setProblem(invalid);return}if(problem?.field===field)setProblem(undefined)}else if(!problem?.field)setProblem(undefined)}
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(lock.current||offline||externalBusy||retry.seconds>0)return;
  const data=new FormData(e.currentTarget),code=String(data.get('code')??'').trim(),invalid=localAuthProblem(data,'change')??(requireCode&&!validFactorCode(code)?{field:'code',text:'Introduce un código de verificación válido.'}:undefined);
  if(invalid){setProblem({...invalid,focus:true});return}
  lock.current=true;setBusy(true);onBusyChange(true);setProblem(undefined);
  try {await api.request<void>('/auth/password',{method:'POST',body:{current_password:String(data.get('current_password')??''),new_password:String(data.get('new_password')??''),...(code?{code}:{})}});ref.current?.reset();onDone()}
  catch(e){
   if(e instanceof ApiError&&e.code==='mfa_required'){setNeedsCode(true);setProblem({field:'code',text:e.message,focus:true})}
   else if(requireCode&&e instanceof ApiError&&e.code==='proof_failed')setProblem({text:'No se pudo confirmar la contraseña o el código de verificación.',focus:true})
   else setProblem({...authFailure(e,'change'),focus:true});retry.record(e);ref.current?.reset()
  }
  finally{lock.current=false;setBusy(false);onBusyChange(false)}
 }
 return <section className="panel" aria-labelledby="security-password-title">{mandatory?<h1 id="security-password-title">Cambiar contraseña</h1>:<h2 id="security-password-title">Cambiar contraseña</h2>}<p>Por seguridad, se cerrarán tus sesiones al completar el cambio.</p>
  <AuthError problem={problem&&!problem.field?problem:undefined} id="change-error"/>
  <RetryFeedback seconds={retry.seconds} hasWait={retry.hasWait}/>
  <form ref={ref} onSubmit={e=>void submit(e)} className="stack" noValidate aria-busy={busy}>
   <PasswordField id="current-password" name="current_password" label="Contraseña actual" autoComplete="current-password" busy={busy||externalBusy} problem={problem} onChange={()=>checkField('current_password')} onBlur={()=>checkField('current_password',true)}/>
   <PasswordField id="password-new" name="new_password" label="Nueva contraseña" autoComplete="new-password" help={newPasswordRules+' Debe ser distinta de la actual.'} busy={busy||externalBusy} problem={problem} onChange={()=>checkField('new_password')} onBlur={()=>checkField('new_password',true)}/>
   {requireCode&&<VerificationCodeField id="change-mfa-code" busy={busy||externalBusy} problem={problem} onChange={()=>setProblem(undefined)}/>}
   <button disabled={busy||externalBusy||offline||retry.seconds>0} type="submit">{busy?'Cambiando contraseña…':'Cambiar contraseña'}</button>
   {busy&&<p role="status">No cierres esta pantalla hasta conocer el resultado.</p>}
  </form></section>
}
const reauthLabels:Record<string,string>={
 createUser:'crear una cuenta de personal',updateUser:'cambiar los permisos o el estado de una cuenta',unlockUser:'desbloquear una cuenta',resetUser:'generar un nuevo código de recuperación',updateModel:'modificar un modelo',createUnit:'registrar una unidad con sus piezas',updateUnit:'modificar o retirar una unidad',createComponent:'añadir una pieza',updateComponent:'modificar una pieza',createTariff:'registrar una versión de tarifa',settleReturn:'liquidar una devolución que incluye una baja',reversePayment:'registrar un movimiento compensatorio de pago',manageTelegram:'administrar las alertas de Telegram'
};

export default function App(){
 const [compact,setCompact]=useState(()=>window.matchMedia?.('(min-width:64rem)').matches===false);
 const [expanded,setExpanded]=useState(false);
 const [navigationPinned,setNavigationPinned]=useState(false);
 const badge=useRef<HTMLSpanElement>(null);
 const resizeFocusPending=useRef(false);
 const lastNavigationFocus=useRef(false);
 useEffect(()=>{
   const media=window.matchMedia?.('(min-width:64rem)');
   if(!media)return;
   const isNavigation=(target:EventTarget|null)=>target instanceof HTMLElement&&!!target.closest('.navigation-toggle,.desktop-sidebar,.mobile-nav-shell');
   const focused=(event:FocusEvent)=>{lastNavigationFocus.current=isNavigation(event.target)};
   const resize=()=>{
    const active=document.activeElement;
    // The breakpoint can hide the old navigation before the media change
    // callback runs. In that case the browser may already have blurred it.
    resizeFocusPending.current=isNavigation(active)||((!active||active===document.body)&&lastNavigationFocus.current);
    setCompact(!media.matches);setExpanded(false);
   };
   document.addEventListener('focusin',focused);media.addEventListener('change',resize);
   return()=>{document.removeEventListener('focusin',focused);media.removeEventListener('change',resize)};
 },[]);
 useLayoutEffect(()=>{
   if(!resizeFocusPending.current)return;
   resizeFocusPending.current=false;
   // Wait for the replacement navigation and drawer cleanup to commit, rather
   // than scheduling from the pre-commit media-query event.
   const frame=requestAnimationFrame(()=>{
    const selector=compact?'.mobile-navigation button.selected':'.navigation-toggle';
    const target=document.querySelector<HTMLElement>(selector)??document.querySelector<HTMLElement>('.brand-home');
    if(target?.getClientRects().length)target.focus({preventScroll:true});
   });
   return()=>cancelAnimationFrame(frame);
 },[compact]);
 const api=useMemo(()=>new AtelierApi(),[]);
 const [session,setSession]=useState<Session|null>(null);const [loading,setLoading]=useState(true);const [offline,setOffline]=useState(!navigator.onLine);
 const {beforeNavigation,capture:retainScroll,reset:resetScroll,restore:restoreScroll}=useWorkspaceScroll();
 const [notice,setNotice]=useState('');const {route,start,clear:clearNavigation,go,replace,backToCatalog,backFromPassword,setPasswordPending}=useWorkspaceNavigation(beforeNavigation);const view=route.view;
 const [visited,setVisited]=useState<View[]>([]);
 function setView(next:View){
   setVisited(before=>before.includes(next)?before:[...before,next]);
   go(next==='inventory'?home():{view:next,catalog:{section:'visual'}});
 }
 const [unit,setUnit]=useState<TicketEntryContext|undefined>();const [detailRequest,setDetailRequest]=useState<{ticketId:string}|undefined>();const [ticket,setTicket]=useState<{ticketId:string}|undefined>();
 const [checking,setChecking]=useState(false);const [idleWarning,setIdleWarning]=useState(false);const [changeBusy,setChangeBusy]=useState(false);const [logoutBusy,setLogoutBusy]=useState(false);const enrollmentRequired=!!session?.mfa_enrollment_required&&!session.mfa_enabled;const changing=!!route.password||changeBusy||!!session?.must_reset||enrollmentRequired;const logoutLock=useRef(false);const [reauthProblem,setReauthProblem]=useState<AuthProblem>();
 const lastActivity=useRef(Date.now());const [activityTick,setActivityTick]=useState(0);
 const sessionEpoch=useRef(0);const concealEpoch=useRef(0);const privateArea=useRef<HTMLDivElement>(null);const invoker=useRef<HTMLElement|null>(null);
 const [reauthPurpose,setReauthPurpose]=useState<string|null>(null);const prompt=useRef<((s:ReauthProof|null)=>void)|null>(null);const dialog=useRef<HTMLDialogElement>(null);
 const clear=useCallback((msg:string)=>{
   // No typed reauthentication password or pending promise survives a session loss.
   sessionEpoch.current++;setReauthProblem(undefined);dialog.current?.querySelector('form')?.reset();
   const resume=prompt.current;prompt.current=null;setReauthPurpose(null);resume?.(null);
   resetScroll();api.clearLocal();void clearPwaPrivateCaches();setSession(null);setExpanded(false);setNavigationPinned(false);clearNavigation();setVisited([]);setUnit(undefined);setDetailRequest(undefined);setTicket(undefined);setChangeBusy(false);setChecking(false);setIdleWarning(false);setNotice(msg)
 },[api,clearNavigation,resetScroll]);
 const accept=useCallback((s:Session)=>{resetScroll();sessionEpoch.current++;lastActivity.current=Date.now();setActivityTick(t=>t+1);setChecking(document.visibilityState!=='visible');setIdleWarning(false);setSession(s);setExpanded(false);setNavigationPinned(false);start();setVisited(['inventory']);setUnit(undefined);setDetailRequest(undefined);setTicket(undefined);setNotice('')},[start,resetScroll]);
 useEffect(()=>{let active=true;api.setActivityListener(()=>{if(active){lastActivity.current=Date.now();setActivityTick(t=>t+1);setIdleWarning(false)}});api.setSessionLost(()=>{if(active)clear('Tu sesión no es válida. Vuelve a iniciar sesión.')});api.setReauthPrompt(purpose=>new Promise(resolve=>{if(prompt.current){resolve(null);return}invoker.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setReauthProblem(undefined);prompt.current=resolve;setReauthPurpose(purpose)}));
 api.restore().then(s=>{if(active&&s)accept(s)}).catch(()=>{if(active)setNotice('No se pudo confirmar la sesión. Puedes iniciar sesión de nuevo.')}).finally(()=>{if(active)setLoading(false)});
 return()=>{active=false;api.setActivityListener(()=>{});api.setSessionLost(()=>{});api.setReauthPrompt(async()=>null);if(prompt.current){prompt.current(null);prompt.current=null}};
 },[api,accept,clear]);
 useEffect(()=>{const online=()=>setOffline(false),down=()=>setOffline(true);window.addEventListener('online',online);window.addEventListener('offline',down);return()=>{window.removeEventListener('online',online);window.removeEventListener('offline',down)}},[]);
 const deadline=session?Math.min(Date.parse(session.expires_at),lastActivity.current+session.idle_seconds*1000):0;
 const revalidate=useCallback(async()=>{
   if(!session)return;
   if(isLocallySignedOut()||Date.now()>=Math.min(Date.parse(session.expires_at),lastActivity.current+session.idle_seconds*1000)){clear('Tu sesión ha expirado.');return}
   retainScroll();setChecking(true);
   if(document.visibilityState!=='visible'||!navigator.onLine)return;
   const epoch=sessionEpoch.current;const conceal=concealEpoch.current;
   try{const current=await api.request<Session>('/auth/me');if(epoch===sessionEpoch.current&&conceal===concealEpoch.current&&document.visibilityState==='visible'){if(isLocallySignedOut()||current.user_id!==session.user_id||current.role!==session.role||current.must_reset!==session.must_reset){clear('Tu sesión ha cambiado. Vuelve a iniciar sesión.');return}
     setSession({...current,username:session.username});setChecking(false)}}
   catch(e){if(epoch!==sessionEpoch.current)return;if(e instanceof ApiError&&e.status===401)clear('Tu sesión ha expirado.');else setNotice('No se pudo verificar la sesión. Comprueba la conexión.')}
 },[api,clear,session,retainScroll]);
 useEffect(()=>{if(!session)return;
   const hide=()=>{
     // Preserve position before any protected content is collapsed or reset.
     retainScroll();concealEpoch.current++;
     if(badge.current)badge.current.hidden=true;
     if(privateArea.current)privateArea.current.hidden=true;
     document.querySelectorAll<HTMLElement>('[data-private-pass]').forEach(el=>{el.hidden=true;el.querySelectorAll('form').forEach(form=>form.reset())});
     // Close top-layer dialogs synchronously before a possible BFCache snapshot.
     privateArea.current?.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(node=>{if(!node.hasAttribute('data-resume'))node.dispatchEvent(new Event('cancel',{cancelable:true}));node.close()});
     dialog.current?.querySelector('form')?.reset();if(dialog.current?.open)dialog.current.close();
     setChecking(true);if(prompt.current){const cb=prompt.current;prompt.current=null;setReauthProblem(undefined);setReauthPurpose(null);cb(null)}
   };
   const visible=()=>{if(document.visibilityState==='visible')void revalidate();else hide()};
   const restored=(event:PageTransitionEvent)=>{if(event.persisted)void revalidate()};
   const reconnect=()=>{if(document.visibilityState==='visible')void revalidate()};
   window.addEventListener('online',reconnect);window.addEventListener('pagehide',hide,true);window.addEventListener('pageshow',restored);document.addEventListener('visibilitychange',visible,true);
   return()=>{window.removeEventListener('online',reconnect);window.removeEventListener('pagehide',hide,true);window.removeEventListener('pageshow',restored);document.removeEventListener('visibilitychange',visible,true)};
 },[session,revalidate,retainScroll]);
 useEffect(()=>{if(!session)return;
   const delay=Math.max(0,deadline-Date.now());
   const expiry=window.setTimeout(()=>clear('Tu sesión ha expirado por seguridad.'),delay);
   const warning=window.setTimeout(()=>setIdleWarning(true),Math.max(0,delay-120000));
   return()=>{clearTimeout(expiry);clearTimeout(warning)};
 },[session,deadline,activityTick,clear]);
 useEffect(()=>{if(reauthPurpose&&!dialog.current?.open)dialog.current?.showModal();else if(!reauthPurpose&&dialog.current?.open){dialog.current.close();if(invoker.current?.isConnected)invoker.current.focus();invoker.current=null}},[reauthPurpose]);
 const screenKey=!session||checking||logoutBusy?null:session.must_reset?'security:reset':enrollmentRequired?'security:enrollment':changing?'security':workspaceScreenKey(route);
 const authenticatedUser=session?.user_id;
 useLayoutEffect(()=>{
  if(!screenKey){
   // No previous-session position can influence the public entry screen.
   if(!authenticatedUser&&window.scrollY)window.scrollTo({top:0,behavior:'instant'});
   return;
  }
  const root=changing?document.querySelector<HTMLElement>('[data-private-pass]'):privateArea.current?.querySelector<HTMLElement>('[data-active-view="true"]');
  if(root)return restoreScroll(screenKey,root);
 },[screenKey,changing,authenticatedUser,restoreScroll]);
 const proofBackdrop=useDialogBackdrop(dialog,()=>resolvePrompt(null));
 const releaseProofHistory=useDialogHistory(dialog,!!reauthPurpose,()=>resolvePrompt(null));
 useEffect(()=>{
  const handle=(event:Event)=>{
   const active=document.activeElement?.closest('dialog[open]')??Array.from(document.querySelectorAll('dialog[open]')).at(-1);
   if(active){event.preventDefault();active.dispatchEvent(new Event('atelier:back-dismiss'));return}
   if(changing){event.preventDefault();if(!session?.must_reset&&!enrollmentRequired&&!changeBusy&&!checking)backFromPassword()}
  };
  window.addEventListener('atelier:device-back',handle);return()=>window.removeEventListener('atelier:device-back',handle);
 },[changing,session?.must_reset,enrollmentRequired,changeBusy,checking,backFromPassword]);
 function resolvePrompt(value:ReauthProof|null){releaseProofHistory();setReauthProblem(undefined);dialog.current?.querySelector('form')?.reset();const cb=prompt.current;prompt.current=null;setReauthPurpose(null);cb?.(value)}
 async function logout(){if(logoutLock.current||changeBusy)return;logoutLock.current=true;resetScroll();if(privateArea.current)privateArea.current.hidden=true;setLogoutBusy(true);try{const revoked=await api.logout();clear(revoked?'Sesión cerrada.':'Salida local completada. No se pudo confirmar la revocación remota.')}finally{logoutLock.current=false;setLogoutBusy(false)}}
 const role=session?.role;
 // Cargar al entrar por primera vez y mantener los borradores mientras dure la sesión.
 const loaded=(name:View)=>!session?.must_reset&&!enrollmentRequired&&(view===name||visited.includes(name));
 useEffect(()=>{if(session)setVisited(before=>before.includes(view)?before:[...before,view])},[view,session]);
 const goHome=()=>{if(!session||session.must_reset||enrollmentRequired||checking||logoutBusy||changeBusy)return;if(route.password)replace(home());else setView('inventory')};
 const canNavigate=!!session&&!changing&&!session.must_reset&&!checking&&!logoutBusy;
 const requestPassword=()=>{if(canNavigate&&!offline)go({...route,password:true})};
 // Retrieve the authoritative identity after a factor change without destroying the
 // current screen: newly returned recovery codes are meant to be shown exactly once.
 const securityEpoch=sessionEpoch.current;
 function securityBusy(busy:boolean){if(securityEpoch===sessionEpoch.current){setPasswordPending(busy);setChangeBusy(busy)}}
 async function refreshSecurityIdentity(){
  const conceal=concealEpoch.current;
  if(securityEpoch!==sessionEpoch.current)return;
  const current=await api.request<Session>('/auth/me');
  if(securityEpoch!==sessionEpoch.current||conceal!==concealEpoch.current||!session)return;
  if(current.user_id!==session.user_id||current.role!==session.role||current.must_reset!==session.must_reset){clear('Tu sesión ha cambiado. Vuelve a iniciar sesión.');return}
  if(enrollmentRequired&&!current.mfa_enrollment_required){setPasswordPending(false);replace({...route,password:true})}
  setSession({...current,username:session.username});
 }
 const routeKey=view+':'+route.catalog.section+':'+(route.catalog.modelId??'');

 return <>
  <a className="skip" href="#main" onClick={event=>{event.preventDefault();const main=document.getElementById("main");if(main){main.tabIndex=-1;main.focus();main.scrollIntoView({block:"start"})}}}>Saltar al contenido</a>
  {session&&<header className="brand-bar staff"><div className="actions">
    {!compact&&canNavigate&&<NavigationToggle expanded={expanded} onToggle={()=>setExpanded(before=>!before)}/>}
    {!session.must_reset&&!enrollmentRequired&&!checking&&!logoutBusy&&!changeBusy?<Brand onHome={goHome}/>:<Brand/>}</div>
    <div className="actions">
     <span className="workspace-session-label sr-only" ref={badge} hidden={checking||logoutBusy}>{!checking&&!logoutBusy&&session.username&&<>{session.username} · </>}{role==='administrador'?'Administrador':'Empleado'}</span>
     {(compact||!canNavigate)&&<LogoutButton busy={logoutBusy} disabled={changeBusy} onLogout={()=>void logout()}/>}
    </div></header>}

  {offline&&<p className="global-banner" role="status">Sin conexión. No puedes registrar cambios.</p>}
  {notice&&<p className="global-banner" role="status">{notice}</p>}
  {idleWarning&&session&&!checking&&<div role="status" className="global-banner">Tu sesión está a punto de expirar. El plazo máximo no se amplía. <button type="button" onClick={()=>void revalidate()} disabled={offline}>Continuar sesión</button></div>}
  {loading?<main id="main"><p role="status">Verificando sesión…</p></main>:!session?<main id="main" className="entry"><Login api={api} offline={offline} onLogin={accept}/></main>:<main id="main" className="workspace">
    {logoutBusy&&<p role="status">Cerrando sesión y protegiendo los datos de este dispositivo…</p>}
    {!logoutBusy&&checking&&<section className="panel" role="status"><h1>Sesión protegida</h1><p>Confirma la conexión antes de volver a mostrar datos privados.</p><button type="button" disabled={offline} onClick={()=>void revalidate()}>Verificar sesión</button></section>}
    {!logoutBusy&&!checking&&(changing||session.must_reset)&&<div data-private-pass className="security-page">
    {!session.must_reset&&(enrollmentRequired?<p className="eyebrow">Seguridad de la cuenta</p>:<h1 id="security-account-title">Seguridad de la cuenta</h1>)}
    {!session.must_reset&&!enrollmentRequired&&<div className="security-shortcuts" role="group" aria-label="Accesos a seguridad">
     <button className="secondary" type="button" disabled={changeBusy} onClick={()=>document.getElementById('security-mfa-title')?.focus()}>Verificación en dos pasos</button>
     <button className="secondary" type="button" disabled={changeBusy} onClick={()=>document.getElementById('security-telegram-title')?.focus()}>Alertas por Telegram</button>
    </div>}
    {enrollmentRequired&&!session.must_reset?<section className="panel"><h1>Protege tu cuenta</h1><p>Debes activar la verificación en dos pasos para continuar como administrador. Puedes cerrar sesión y volver cuando tengas tu aplicación autenticadora.</p></section>:<PasswordChange api={api} offline={offline} mandatory={session.must_reset} mfaEnabled={!!session.mfa_enabled} externalBusy={changeBusy} onBusyChange={securityBusy} onDone={()=>{if(securityEpoch===sessionEpoch.current)clear('Contraseña actualizada. Inicia sesión nuevamente.')}}/>}
    {!session.must_reset&&<AccountSecurity api={api} offline={offline} required={enrollmentRequired} externalBusy={changeBusy} onBusyChange={securityBusy} onFactorChanged={refreshSecurityIdentity}/>}
    {!session.must_reset&&!enrollmentRequired&&<button className="secondary" type="button" disabled={changeBusy||logoutBusy} onClick={backFromPassword}>Cancelar</button>}{compact&&session.role==='empleado'&&!session.must_reset&&!enrollmentRequired&&<section className="panel navigation-preferences" aria-labelledby="navigation-preferences-heading"><h2 id="navigation-preferences-heading">Preferencias de navegación</h2><NavigationPreference pinned={navigationPinned} onPinned={setNavigationPinned} disabled={changeBusy}/></section>}</div>}
    <div className="staff-layout" data-desktop-open={!compact&&expanded} ref={privateArea} hidden={!canNavigate}>
    {!compact&&canNavigate&&<DesktopNavigation expanded={expanded} view={view} role={session.role} username={session.username} offline={offline} logoutBusy={logoutBusy} onNavigate={setView} onPassword={requestPassword} onLogout={()=>void logout()}/>}

    <Concealed.Provider value={checking||logoutBusy||changing||session.must_reset}>
    {loaded('inventory')&&<div hidden={view!=='inventory'} data-active-view={view==='inventory'}><CatalogScreen api={api} role={session.role} activeView={view==='inventory'&&!logoutBusy&&!checking&&!changing&&!session.must_reset} route={route.catalog} onRoute={catalog=>go({view:'inventory',catalog})} onReplaceRoute={catalog=>replace({view:'inventory',catalog})} onBack={backToCatalog} onTicket={id=>{setUnit(id);setView('tickets')}}/></div>}
    {loaded('tickets')&&<div hidden={view!=='tickets'} data-active-view={view==='tickets'}><TicketsScreen api={api} role={session.role} entryContext={unit} detailRequest={detailRequest} onReturn={id=>{setTicket({ticketId:id});setView('returns')}}/></div>}
    {loaded('returns')&&<div hidden={view!=='returns'} data-active-view={view==='returns'}><ReturnsScreen api={api} role={session.role} entryRequest={ticket}/></div>}
    {role==='administrador'&&<>{loaded('dashboard')&&<div hidden={view!=='dashboard'} data-active-view={view==='dashboard'}><DashboardScreen api={api} role={session.role} onOpenTicket={id=>{setDetailRequest({ticketId:id});setView('tickets')}}/></div>}{loaded('admin')&&<div hidden={view!=='admin'} data-active-view={view==='admin'}><AdminScreen api={api} role={session.role} currentUserId={session.user_id} activeView={view==='admin'&&!logoutBusy&&!checking&&!changing&&!session.must_reset}/></div>}</>}
    </Concealed.Provider>
    {compact&&canNavigate&&<MobileNavigation view={view} role={session.role} username={session.username} offline={offline} onNavigate={setView} onPassword={requestPassword} routeKey={routeKey} showReturnTop={view!=='inventory'||route.catalog.section!=='visual'} pinned={navigationPinned} onPinned={setNavigationPinned}/>}
    </div>
  </main>}
  <dialog ref={dialog} {...proofBackdrop} aria-labelledby="reauth-title" aria-describedby="reauth-purpose" onCancel={e=>{e.preventDefault();resolvePrompt(null)}}><h2 id="reauth-title">Confirma tu identidad</h2><p id="reauth-purpose">Por seguridad, confirma tu contraseña actual{session?.mfa_enabled?' y tu código de verificación':''} para {reauthLabels[reauthPurpose??'']??'autorizar esta operación sensible'}.</p><form className="stack" noValidate onSubmit={e=>{e.preventDefault();if(!prompt.current)return;const data=new FormData(e.currentTarget),value=String(data.get('password')??''),code=String(data.get('code')??'').trim();if(passwordLength(value)>128||!value){setReauthProblem({field:'password',text:'Introduce una contraseña de 1 a 128 caracteres.'});document.getElementById('reauth-password')?.focus();return}if(session?.mfa_enabled&&!validFactorCode(code)){setReauthProblem({field:'code',text:'Introduce un código de verificación válido.'});document.getElementById('reauth-mfa-code')?.focus();return}e.currentTarget.reset();resolvePrompt({password:value,...(code?{code}:{})})}}>
    <PasswordField id="reauth-password" name="password" label="Contraseña actual" autoComplete="current-password" help="Introduce tu contraseña actual, de hasta 128 caracteres." problem={reauthProblem} onChange={()=>setReauthProblem(undefined)}/>
    {session?.mfa_enabled&&<VerificationCodeField id="reauth-mfa-code" problem={reauthProblem} onChange={()=>setReauthProblem(undefined)}/>}
    <div className="actions"><button type="submit">Confirmar</button><button className="secondary" type="button" onClick={()=>resolvePrompt(null)}>Cancelar</button></div>
  </form></dialog>
 </>;
}
