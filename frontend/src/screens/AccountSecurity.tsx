import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ShieldCheck,MessageCircle} from 'lucide-react';
import {ApiError,type AtelierApi} from '../api';
import {AuthError,PasswordField,VerificationCodeField,validFactorCode,passwordLength,RetryFeedback,useRetryWait,type AuthProblem} from '../AuthFields';

type MfaStatus={available:boolean;enabled:boolean;required:boolean;remaining_recovery_codes:number};
type Enrollment={secret:string;otpauth_uri:string;expires_at:string};
type Preferences={login:boolean;suspicious:boolean;password:boolean;two_factor:boolean};
type TelegramStatus={available:boolean;linked:boolean;pending:boolean;preferences:Preferences};
type TelegramLink={url:string;expires_at:string};
type Common={api:AtelierApi;offline:boolean;onBusyChange:(value:boolean)=>void;externalBusy:boolean};
const preferenceLabels:Record<keyof Preferences,string>={login:'Inicio de sesión correcto',suspicious:'Intentos de acceso sospechosos',password:'Cambios y solicitudes de restablecimiento de contraseña',two_factor:'Activación y desactivación de 2FA'};
function mfaStatus(value:unknown):MfaStatus {
 const v=value as MfaStatus|undefined;
 if(!v||typeof v.available!=='boolean'||typeof v.enabled!=='boolean'||typeof v.required!=='boolean'||!Number.isInteger(v.remaining_recovery_codes)||v.remaining_recovery_codes<0||v.remaining_recovery_codes>8)throw new Error('invalid status');
 return v;
}
function telegramStatus(value:unknown):TelegramStatus{
 const v=value as TelegramStatus|undefined;
 if(!v||typeof v.available!=='boolean'||typeof v.linked!=='boolean'||typeof v.pending!=='boolean'||!v.preferences||Object.keys(preferenceLabels).some(k=>typeof v.preferences[k as keyof Preferences]!=='boolean'))throw new Error('invalid status');
 return v;
}
function enrollmentShape(v:Enrollment):Enrollment {
 // Only a bounded TOTP URI is handed to the local QR encoder; never a remote image.
 if(!v||typeof v.secret!=='string'||!/^[A-Z2-7]{16,128}$/.test(v.secret)||typeof v.otpauth_uri!=='string'||v.otpauth_uri.length>512||!v.otpauth_uri.startsWith('otpauth://totp/')||!Number.isFinite(Date.parse(v.expires_at)))throw new Error('invalid enrollment');
 const uri=new URL(v.otpauth_uri);
 if(uri.protocol!=='otpauth:'||uri.host!=='totp'||uri.searchParams.get('secret')!==v.secret)throw new Error('invalid enrollment');
 return v;
}
function recoveryShape(data:{recovery_codes:string[]}):string[]{
 if(!Array.isArray(data?.recovery_codes)||data.recovery_codes.length<1||data.recovery_codes.length>8||data.recovery_codes.some(code=>typeof code!=='string'||!validFactorCode(code)||code.length<32))throw new Error('invalid recovery codes');
 return data.recovery_codes;
}
function telegramLinkShape(v:TelegramLink):TelegramLink {
 if(!v||typeof v.url!=='string'||v.url.length>256||!Number.isFinite(Date.parse(v.expires_at)))throw new Error('invalid link');
 // No arbitrary schemes, hosts, parameters or redirects supplied by the API.
 if(!/^https:\/\/t\.me\/[A-Za-z0-9_]{5,32}\?start=[A-Za-z0-9_-]{20,64}$/.test(v.url))throw new Error('invalid link');
 return v;
}
function safeProblem(error:unknown):AuthProblem{
 if(error instanceof ApiError){
  if(error.code==='proof_failed'||error.status===401)return {text:'No se pudo confirmar la contraseña o el código. Revisa los datos y vuelve a intentarlo.',reference:error.requestId};
  if(error.code==='cancelled')return {text:'Operación cancelada.'};
  if(error.status===0)return {text:'No se pudo confirmar el resultado. Consulta el estado antes de repetir la operación.'};
  return {text:error.message,reference:error.requestId};
 }
 return {text:'No se pudo confirmar la respuesta. Consulta el estado antes de continuar.'};
}

// Every action locks synchronously; late replies from a hidden or discarded
// security screen must not reintroduce QR, link tokens or recovery codes.
function useSecurityAction({offline,onBusyChange,externalBusy}:Common){
 const [busy,setBusy]=useState(false),[problem,setProblem]=useState<AuthProblem>();
 const lock=useRef(false),epoch=useRef(0);const retry=useRetryWait();
 const conceal=()=>{epoch.current++};
 useEffect(()=>{
  const hide=()=>{if(document.visibilityState==='hidden')conceal()};
  window.addEventListener('pagehide',conceal);document.addEventListener('visibilitychange',hide);
  return()=>{conceal();window.removeEventListener('pagehide',conceal);document.removeEventListener('visibilitychange',hide)};
 },[]);
 async function run(work:(current:()=>boolean)=>Promise<void>){
  if(lock.current||offline||externalBusy||retry.seconds>0)return;
  lock.current=true;setBusy(true);onBusyChange(true);setProblem(undefined);
  const serial=epoch.current,current=()=>epoch.current===serial;
  try{await work(current)}
  catch(error){if(current()){setProblem(safeProblem(error));retry.record(error)}}
  finally{lock.current=false;setBusy(false);onBusyChange(false)}
 }
 return {busy,disabled:busy||offline||externalBusy||retry.seconds>0,problem,setProblem,run,retry};
}

function EnrollmentQr({enrollment}:{enrollment:Enrollment}){
 const [data,setData]=useState<string>(),[failed,setFailed]=useState(false);
 useEffect(()=>{
  // The import fetches a fixed local asset chunk; no provisioning data ever
  // enters a URL, external service or persistent browser storage.
  let live=true;
  const hide=()=>{if(document.visibilityState==='hidden')live=false};
  const pagehide=()=>{live=false};
  window.addEventListener('pagehide',pagehide);document.addEventListener('visibilitychange',hide);
  void import('qrcode-generator').then(({default:qrcode})=>{
   if(!live)return;
   const qr=qrcode(0,'M');qr.addData(enrollment.otpauth_uri);qr.make();
   if(live)setData(qr.createDataURL(4,16));
  }).catch(()=>{if(live)setFailed(true)});
  return()=>{live=false;window.removeEventListener('pagehide',pagehide);document.removeEventListener('visibilitychange',hide)};
 },[enrollment.otpauth_uri]);
 return <div className="security-qr">
  {data?<img src={data} width={224} height={224} alt="Código QR para la aplicación autenticadora" draggable={false}/>:failed?<p role="status">No se pudo generar la imagen. Puedes añadir la clave manualmente.</p>:<p role="status">Preparando código QR… También puedes añadir la clave manualmente.</p>}
  <p>Escanea el código con Aegis u otra aplicación autenticadora, o añade una cuenta TOTP de seis dígitos (SHA-1, 30 segundos) con el nombre Atelier y esta clave:</p>
  <code className="security-secret">{enrollment.secret}</code>
  <p className="auth-help">No hagas capturas ni compartas esta clave. Si cambias de aplicación, la ocultaremos; podrás verificar el código al volver.</p>
 </div>;
}

function CopyValue({value,label}:{value:string;label:string}){
 const [status,setStatus]=useState('');
 async function copy(){
  try{await navigator.clipboard.writeText(value);setStatus('Copiado. Borra el portapapeles cuando termines.')}
  catch{setStatus('No se pudo copiar automáticamente. Puedes seleccionar y copiar el texto.')}
 }
 return <><button className="secondary" type="button" onClick={()=>void copy()}>{label}</button>{status&&<p role="status" className="auth-help">{status}</p>}</>;
}

function MfaSettings(props:Common&{onFactorChanged:()=>Promise<void>}){
 const {api,offline,onFactorChanged}=props;
 const [status,setStatus]=useState<MfaStatus>(),[loading,setLoading]=useState(true),[readFailed,setReadFailed]=useState(false);
 const [phase,setPhase]=useState<'idle'|'enroll'|'confirm'|'disable'|'regenerate'>('idle');
 const [enrollment,setEnrollment]=useState<Enrollment>(),[codes,setCodes]=useState<string[]>(),[notice,setNotice]=useState('');
 const action=useSecurityAction(props);
 const [revision,setRevision]=useState(0);
 const heading=useRef<HTMLHeadingElement>(null),form=useRef<HTMLFormElement>(null),privateValues=useRef<HTMLDivElement>(null);
 const first=useRef(true);
 useEffect(()=>{
  let live=true;
  void api.request<unknown>('/auth/mfa').then(value=>{if(live){setStatus(mfaStatus(value));setReadFailed(false)}}).catch(()=>{if(live){setStatus(undefined);setReadFailed(true)}}).finally(()=>{if(live)setLoading(false)});
  return()=>{live=false};
 },[api,revision,offline]);
 const recheck=()=>{setLoading(true);setReadFailed(false);setRevision(value=>value+1);void onFactorChanged().catch(error=>action.setProblem(safeProblem(error)))};
 useEffect(()=>{
  if(first.current){first.current=false;return}
  if(phase!=='idle'||codes)heading.current?.focus();
 },[phase,codes]);
 useEffect(()=>{
  function conceal(){if(privateValues.current)privateValues.current.hidden=true;form.current?.reset();setEnrollment(undefined);setCodes(undefined);setPhase('idle');setNotice('')}
  function onVisibility(){if(document.visibilityState==='hidden')conceal()}
  window.addEventListener('pagehide',conceal);document.addEventListener('visibilitychange',onVisibility);
  return()=>{window.removeEventListener('pagehide',conceal);document.removeEventListener('visibilitychange',onVisibility)}
 },[]);
 useEffect(()=>{
  if(!enrollment)return;
  const timer=window.setTimeout(()=>{setEnrollment(undefined);setPhase('idle');setNotice('La clave caducó. Genera una nueva para continuar.')},Math.max(0,Date.parse(enrollment.expires_at)-Date.now()));
  return()=>window.clearTimeout(timer);
 },[enrollment]);
 function select(next:typeof phase){setCodes(undefined);setEnrollment(undefined);setNotice('');action.setProblem(undefined);setPhase(next)}
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const f=new FormData(e.currentTarget),currentPassword=String(f.get('current_password')??''),code=String(f.get('code')??'').trim();
  if(phase!=='confirm'&&(passwordLength(currentPassword)<1||passwordLength(currentPassword)>128)){action.setProblem({field:'current_password',text:'Introduce tu contraseña actual.'});document.getElementById('mfa-current-password')?.focus();return}
  if(phase!=='enroll'&&!validFactorCode(code,phase==='confirm')){action.setProblem({field:'code',text:'Introduce un código de verificación válido.'});document.getElementById('mfa-verify-code')?.focus();return}
  await action.run(async current=>{
   form.current?.reset();setNotice('');
   if(phase==='enroll'){
    const result=enrollmentShape(await api.request<Enrollment>('/auth/mfa/enroll',{method:'POST',body:{current_password:currentPassword}}));
    if(current()){setEnrollment(result);setPhase('confirm')}
    return;
   }
   if(phase==='confirm'||phase==='regenerate'){
    const confirmed=phase==='confirm';
    const result=recoveryShape(await api.request<{recovery_codes:string[]}>(confirmed?'/auth/mfa/confirm':'/auth/mfa/recovery-codes',{method:'POST',body:confirmed?{code}:{current_password:currentPassword,code}}));
    if(current()){
     setEnrollment(undefined);setCodes(result);setPhase('idle');
     // Confirmed mutation. Do not reveal secrets again if rechecking status fails.
     setStatus(before=>before?{...before,enabled:true,remaining_recovery_codes:result.length}:before);
     setNotice(confirmed?'Verificación en dos pasos activada.':'Códigos anteriores invalidados.');
    }
    if(current())await onFactorChanged();
    return;
   }
   if(phase==='disable'){
    await api.request<void>('/auth/mfa/disable',{method:'POST',body:{current_password:currentPassword,code}});
    if(current()){setStatus(before=>before?{...before,enabled:false,remaining_recovery_codes:0}:before);setPhase('idle');setNotice('Verificación en dos pasos desactivada.');await onFactorChanged()}
   }
  });
 }
 return <section className="panel security-card" aria-labelledby="security-mfa-title" data-scroll-pending={loading||undefined}>
  <div className="security-card-heading"><ShieldCheck aria-hidden="true"/><h2 ref={heading} tabIndex={-1} id="security-mfa-title">Verificación en dos pasos</h2>{status&&<span className={status.enabled?'security-state active':'security-state'}>{status.enabled?'Activa':'Inactiva'}</span>}</div>
  <p>Protege tu cuenta con códigos temporales, incluso si alguien conoce tu contraseña. Si acabas de usar un código, espera al siguiente antes de volver a verificarte.</p>
  {loading?<p role="status">Consultando estado…</p>:readFailed?<><p role="status">No se pudo consultar el estado de seguridad.</p><button className="secondary" type="button" disabled={offline||props.externalBusy} onClick={recheck}>Consultar estado de 2FA</button></>:null}
  {!loading&&status&&!status.available&&<p role="status">La configuración de 2FA aún no está disponible. Si ya está activa, no se deshabilitará automáticamente.</p>}
  {status?.required&&<p className="auth-help">Obligatoria para administradores según la política de esta instalación.</p>}
  {notice&&<p role="status" className="success">{notice}</p>}
  <AuthError id="mfa-settings-error" problem={action.problem&&!action.problem.field?action.problem:undefined}/>
  <RetryFeedback seconds={action.retry.seconds} hasWait={action.retry.hasWait}/>
  {codes&&<div ref={privateValues} className="security-recovery">
   <h3>Códigos de recuperación</h3><p>Guárdalos en un lugar seguro. Cada código funciona una sola vez. No volveremos a mostrar esta lista y no se envía por Telegram.</p>
   <ul className="security-codes">{codes.map((code,index)=><li key={index}><code>{code}</code></li>)}</ul>
   <div className="actions"><CopyValue value={codes.join('\n')} label="Copiar códigos"/><button className="secondary" type="button" onClick={()=>{setCodes(undefined);heading.current?.focus()}}>Ya los he guardado</button></div>
  </div>}
  {!loading&&status?.available&&phase==='idle'&&!codes&&(
   status.enabled?<><p className="auth-help">Códigos de recuperación restantes: {status.remaining_recovery_codes}</p><div className="actions">
    <button className="secondary" type="button" disabled={action.disabled} onClick={()=>select('regenerate')}>Generar nuevos códigos</button>
    {!status.required&&<button className="secondary" type="button" disabled={action.disabled} onClick={()=>select('disable')}>Desactivar 2FA</button>}
   </div></>:<div className="actions"><button type="button" disabled={action.disabled} onClick={()=>select('enroll')}>Activar verificación en dos pasos</button>
    <button className="secondary" type="button" disabled={action.disabled} onClick={()=>select('confirm')}>Ya añadí la clave</button></div>
  )}
  {status?.available&&phase!=='idle'&&<form ref={form} className="stack security-form" aria-busy={action.busy} noValidate onSubmit={e=>void submit(e)}>
   {phase==='enroll'&&<p>Confirma tu contraseña para generar una clave nueva. La anterior preparación incompleta dejará de ser válida.</p>}
   {phase==='confirm'&&<>{enrollment?<div ref={privateValues}><EnrollmentQr enrollment={enrollment}/><CopyValue value={enrollment.secret} label="Copiar clave"/></div>:<p>Si ya añadiste la clave a tu autenticador, introduce su código temporal. Si no, vuelve a generar una clave.</p>}</>}
   {phase==='disable'&&<p>Después de confirmar, la contraseña será el único requisito de acceso. Se cerrarán las otras sesiones.</p>}
   {phase==='regenerate'&&<p>Los códigos anteriores dejarán de funcionar. Guarda la nueva lista en un lugar seguro.</p>}
   {phase!=='confirm'&&<PasswordField id="mfa-current-password" name="current_password" label="Contraseña actual" autoComplete="current-password" busy={action.disabled} problem={action.problem} onChange={()=>action.setProblem(undefined)}/>}
   {phase!=='enroll'&&<VerificationCodeField id="mfa-verify-code" onlyTotp={phase==='confirm'} busy={action.disabled} problem={action.problem} onChange={()=>action.setProblem(undefined)}/>}
   <div className="actions"><button type="submit" disabled={action.disabled}>{action.busy?'Procesando…':phase==='enroll'?'Generar clave':phase==='confirm'?'Confirmar activación':phase==='disable'?'Confirmar desactivación':'Renovar códigos de recuperación'}</button>
   <button className="secondary" type="button" disabled={action.busy||props.externalBusy} onClick={()=>select('idle')}>Volver a opciones de 2FA</button></div>
  </form>}
  {!loading&&status&&<button className="secondary security-refresh" type="button" disabled={action.disabled||!!codes||phase!=='idle'} onClick={recheck}>Actualizar estado de 2FA</button>}
 </section>;
}

function TelegramSettings(props:Common){
 const {api,offline}=props;
 const [status,setStatus]=useState<TelegramStatus>(),[preferences,setPreferences]=useState<Preferences>();
 const [link,setLink]=useState<TelegramLink>(),[notice,setNotice]=useState(''),[confirmRemove,setConfirmRemove]=useState(false);
 const [loading,setLoading]=useState(true),[failed,setFailed]=useState(false),[revision,setRevision]=useState(0);
 const action=useSecurityAction(props);
 const proofForm=useRef<HTMLFormElement>(null),privateLink=useRef<HTMLDivElement>(null);
 function acceptStatus(raw:unknown){const next=telegramStatus(raw);setStatus(next);setPreferences(next.preferences)}
 useEffect(()=>{
  let live=true;
  void api.request<unknown>('/auth/telegram').then(raw=>{if(live){acceptStatus(raw);setFailed(false)}}).catch(()=>{if(live){setStatus(undefined);setFailed(true)}}).finally(()=>{if(live)setLoading(false)});
  return()=>{live=false};
 },[api,revision,offline]);
 useEffect(()=>{
  function conceal(){if(privateLink.current)privateLink.current.hidden=true;proofForm.current?.reset();setLink(undefined);setConfirmRemove(false);setNotice('')}
  function visible(){if(document.visibilityState==='hidden')conceal()}
  window.addEventListener('pagehide',conceal);document.addEventListener('visibilitychange',visible);
  return()=>{window.removeEventListener('pagehide',conceal);document.removeEventListener('visibilitychange',visible)}
 },[]);
 useEffect(()=>{
  if(!link)return;
  const timer=window.setTimeout(()=>{setLink(undefined);setNotice('El enlace caducó. Puedes generar otro.')},Math.max(0,Date.parse(link.expires_at)-Date.now()));
  return()=>window.clearTimeout(timer);
 },[link]);
 function refresh(){setLoading(true);setFailed(false);setRevision(value=>value+1)}
 async function startLink(){
  await action.run(async current=>{
   const result=telegramLinkShape(await api.request<TelegramLink>('/auth/telegram/link/start',{method:'POST',body:{},reauthPurpose:'manageTelegram'}));
   if(current()){setStatus(before=>before?{...before,pending:true}:before);setLink(result);setNotice('')}
  })
 }
 async function confirmLink(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const code=String(new FormData(e.currentTarget).get('code')??'').trim();
  if(!/^[0-9]{8}$/.test(code)){action.setProblem({field:'code',text:'Introduce los ocho dígitos recibidos en el chat privado del bot.'});document.getElementById('telegram-code')?.focus();return}
  await action.run(async current=>{
   proofForm.current?.reset();
   const result=await api.request<unknown>('/auth/telegram/link/confirm',{method:'POST',body:{code}});
   if(current()){acceptStatus(result);setLink(undefined);setNotice('Telegram vinculado correctamente.')}
  })
 }
 async function removeLink(){
  await action.run(async current=>{
   const result=await api.request<unknown>('/auth/telegram/link/remove',{method:'POST',body:{},reauthPurpose:'manageTelegram'});
   if(current()){acceptStatus(result);setLink(undefined);setConfirmRemove(false);setNotice('Telegram desvinculado.')}
  })
 }
 async function savePreferences(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!preferences)return;
  await action.run(async current=>{
   const result=await api.request<unknown>('/auth/telegram/preferences',{method:'PATCH',body:preferences,reauthPurpose:'manageTelegram'});
   if(current()){acceptStatus(result);setNotice('Preferencias guardadas.')}
  })
 }
 const dirty=!!preferences&&!!status&&Object.keys(preferenceLabels).some(k=>preferences[k as keyof Preferences]!==status.preferences[k as keyof Preferences]);
 return <section className="panel security-card" aria-labelledby="security-telegram-title" data-scroll-pending={loading||undefined}>
  <div className="security-card-heading"><MessageCircle aria-hidden="true"/><h2 id="security-telegram-title" tabIndex={-1}>Alertas por Telegram</h2>{status&&<span className={status.linked?'security-state active':'security-state'}>{status.linked?'Vinculado':'Sin vincular'}</span>}</div>
  <p>Recibe avisos de seguridad en tu chat privado con el bot. Al vincular tu cuenta, aceptas enviar a Telegram (un servicio externo) el tipo y la hora de los eventos seleccionados, no direcciones IP, contraseñas ni códigos de acceso o recuperación. La entrega puede demorarse o fallar; Atelier no depende de estas alertas para proteger tu acceso.</p>
  {loading&&<p role="status">Consultando vinculación…</p>}
  {!loading&&failed&&<><p role="status">No se pudo consultar el estado de Telegram.</p><button className="secondary" type="button" disabled={offline||props.externalBusy} onClick={refresh}>Consultar estado de Telegram</button></>}
  {!loading&&status&&!status.available&&<p role="status">El servicio de Telegram no está disponible. Puedes seguir utilizando Atelier y desvincular tu cuenta o cambiar tus preferencias si ya está vinculada.</p>}
  {notice&&<p role="status" className="success">{notice}</p>}
  <AuthError id="telegram-settings-error" problem={action.problem&&!action.problem.field?action.problem:undefined}/>
  <RetryFeedback seconds={action.retry.seconds} hasWait={action.retry.hasWait}/>
  {!loading&&status?.available&&!status.linked&&<>
   <button type="button" disabled={action.disabled} onClick={()=>void startLink()}>{status.pending?'Generar un enlace nuevo':'Vincular Telegram'}</button>
   {status.pending&&<div className="security-form stack">
    {link&&<div ref={privateLink}><p>Abre Telegram y pulsa Iniciar en el chat privado. El enlace es temporal; no lo compartas.</p><a className="button secondary" href={link.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Abrir chat de Telegram (otra aplicación o pestaña)</a></div>}
    <p>Regresa a esta misma sesión de Atelier e introduce el código de vinculación enviado por el bot. No es un código de recuperación ni de inicio de sesión.</p>
    <form ref={proofForm} noValidate className="stack" aria-busy={action.busy} onSubmit={e=>void confirmLink(e)}>
     <PasswordField id="telegram-code" name="code" label="Código de vinculación" autoComplete="one-time-code" inputMode="numeric" maxLength={8} busy={action.disabled} problem={action.problem} onChange={()=>action.setProblem(undefined)}/>
     <button type="submit" disabled={action.disabled}>{action.busy?'Verificando…':'Confirmar vinculación'}</button>
    </form>
   </div>}
  </>}
  {!loading&&status?.linked&&preferences&&<>
   <form className="stack security-form" aria-busy={action.busy} onSubmit={e=>void savePreferences(e)}>
    <fieldset><legend>Notificaciones de seguridad</legend>{(Object.keys(preferenceLabels) as (keyof Preferences)[]).map(key=><label className="security-checkbox" key={key}><input type="checkbox" checked={preferences[key]} disabled={action.disabled} onChange={e=>setPreferences({...preferences,[key]:e.currentTarget.checked})}/>{preferenceLabels[key]}</label>)}</fieldset>
    <button type="submit" disabled={action.disabled||!dirty}>Guardar preferencias</button>
   </form>
   {confirmRemove?<div className="security-form"><p>Dejarás de recibir alertas de esta cuenta por Telegram. ¿Deseas continuar?</p><div className="actions"><button type="button" disabled={action.disabled} onClick={()=>void removeLink()}>Confirmar desvinculación</button><button className="secondary" type="button" disabled={action.disabled} onClick={()=>setConfirmRemove(false)}>Conservar Telegram</button></div></div>:<button className="secondary" type="button" disabled={action.disabled} onClick={()=>setConfirmRemove(true)}>Desvincular Telegram</button>}
  </>}
  {!loading&&status&&<button type="button" className="secondary security-refresh" disabled={action.disabled} onClick={refresh}>Actualizar estado de Telegram</button>}
 </section>;
}

export function AccountSecurity(props:Common&{required:boolean;onFactorChanged:()=>Promise<void>}){
 return <>
  <MfaSettings {...props}/>
  {!props.required&&<TelegramSettings {...props}/>}
 </>;
}
