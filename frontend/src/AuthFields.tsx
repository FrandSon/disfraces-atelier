import {useEffect,useRef,useState} from 'react';
import {ApiError} from './api';

export type AuthProblem={text:string;field?:string;reference?:string;focus?:boolean};
export const newPasswordRules='Usa entre 12 y 128 caracteres. Elige una frase que no coincida con tu usuario, no sea común o filtrada ni repita un único carácter. Puedes pegar una contraseña o usar tu gestor.';
export const usernameRules='De 3 a 64 caracteres: letras minúsculas, números, punto, guion o guion bajo.';
export const passwordLength=(value:string)=>Array.from(value).length;
export function useRetryWait(){
 const [until,setUntil]=useState(0),[now,setNow]=useState(Date.now());
 useEffect(()=>{if(until<=Date.now())return;const timer=window.setInterval(()=>{const time=Date.now();setNow(time);if(time>=until)clearInterval(timer)},1000);return()=>clearInterval(timer)},[until]);
 return {seconds:Math.max(0,Math.ceil((until-now)/1000)),hasWait:until>0,record(error:unknown){if(error instanceof ApiError&&error.status===429&&error.retryAfter){const time=Date.now();setNow(time);setUntil(time+error.retryAfter*1000)}}};
}
export function RetryFeedback({seconds,hasWait}:{seconds:number;hasWait:boolean}){
 return !hasWait?null:seconds>0?<p className="auth-help" aria-live="off">Podrás volver a intentarlo en {seconds} s.</p>:<p role="status" className="auth-help">Puedes volver a intentarlo.</p>;
}
export function AuthError({problem,id}:{problem:AuthProblem|undefined;id:string}){
 return problem?<div id={id}><p role="alert" className="error">{problem.text}</p>{problem.reference&&<p className="auth-help">Referencia para soporte: {problem.reference}</p>}</div>:null;
}
export function authFailure(error:unknown,mode:'login'|'reset'|'change'):AuthProblem{
 if(error instanceof ApiError){
  const reference=error.requestId;
  if(error.status===401&&mode==='login')return {text:'No se pudo iniciar sesión. Revisa tu usuario y contraseña e inténtalo de nuevo.',reference};
  if(error.status===401&&mode==='reset')return {text:'No se pudo recuperar el acceso. Revisa tu código o solicita uno nuevo al administrador.',reference};
  if(error.code==='proof_failed')return {text:error.message,field:'current_password',reference};
  if(error.code==='password_policy')return {text:error.message,field:'new_password',reference};
  const safeFields:Record<string,string>={username:'Revisa el formato del usuario indicado.',password:'Revisa la longitud de tu contraseña.',token:'Revisa el formato del código de recuperación.',new_password:'Usa una nueva contraseña de 12 a 128 caracteres.',current_password:'Revisa la longitud de tu contraseña actual.'};
  if(error.status===422){const invalid=error.fields.find(f=>Object.hasOwn(safeFields,f.field));if(invalid)return {text:safeFields[invalid.field]!,field:invalid.field,reference};}
  return {text:error.message,reference};
 }
 return {text:'No se pudo completar la operación. Intenta de nuevo.'};
}
export function localAuthProblem(data:FormData,mode:'login'|'reset'|'change',only?:string):AuthProblem|undefined{
 const checks=(field:string)=>!only||only===field;
 const get=(key:string)=>String(data.get(key)??'');
 if(mode==='login'&&checks('username')&&!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(get('username')))return {field:'username',text:usernameRules};
 if(mode==='reset'&&checks('token')&&!/^[A-Za-z0-9_-]{43,128}$/.test(get('token')))return {field:'token',text:'Introduce el código completo entregado por el administrador, sin espacios.'};
 if(mode!=='reset'){
  const field=mode==='login'?'password':'current_password',len=passwordLength(get(field));
  if(checks(field)&&(len<1||len>128))return {field,text:'La contraseña debe contener entre 1 y 128 caracteres.'};
 }
 if(mode!=='login'&&checks('new_password')){
  const len=passwordLength(get('new_password'));
  if(len<12||len>128)return {field:'new_password',text:'La nueva contraseña debe tener entre 12 y 128 caracteres.'};
  if(mode==='change'&&get('new_password')===get('current_password'))return {field:'new_password',text:'Elige una contraseña distinta de la actual.'};
 }
}
export function PasswordField({id,name,label,autoComplete,help,problem,busy=false,onChange,onBlur,inputMode,maxLength,required=true}:{id:string;name:string;label:string;autoComplete:'current-password'|'new-password'|'one-time-code';help?:string;problem?:AuthProblem;busy?:boolean;onChange?:()=>void;onBlur?:()=>void;inputMode?:'numeric'|'text';maxLength?:number;required?:boolean}){
 const input=useRef<HTMLInputElement>(null);
 const [shown,setShown]=useState(false);
 useEffect(()=>{
  const field=input.current,form=field?.form;
  function remask(){setShown(false)}
  function conceal(){if(field){field.type='password';field.value='';}setShown(false)}
  function visible(){if(document.visibilityState==='hidden')conceal()}
  form?.addEventListener('reset',remask);form?.addEventListener('submit',remask);
  document.addEventListener('visibilitychange',visible);window.addEventListener('pagehide',conceal);
  return()=>{form?.removeEventListener('reset',remask);form?.removeEventListener('submit',remask);document.removeEventListener('visibilitychange',visible);window.removeEventListener('pagehide',conceal)};
 },[]);
 const error=problem?.field===name?problem:undefined;
 const description=[help?id+'-help':'',error?id+'-error':''].filter(Boolean).join(' ')||undefined;
 function toggle(){
  const el=input.current;if(!el)return;
  const start=el.selectionStart,end=el.selectionEnd,direction=el.selectionDirection;
  setShown(v=>!v);
  // Mantener la selección si el navegador la pierde al cambiar de tipo.
  requestAnimationFrame(()=>{if(el.isConnected&&start!==null&&end!==null)el.setSelectionRange(start,end,direction??undefined)});
 }
 return <div className="field">
  <label htmlFor={id}>{label}</label>
  {help&&<p id={id+'-help'} className="auth-help">{help}</p>}
  <div className="password-entry">
   <input ref={input} id={id} name={name} type={shown?'text':'password'} autoComplete={autoComplete} autoCapitalize="none" spellCheck={false} required={required} inputMode={inputMode} maxLength={maxLength??(autoComplete==='one-time-code'?129:258)} disabled={busy} aria-describedby={description} aria-invalid={error?true:undefined} onChange={onChange} onBlur={onBlur}/>
   <button type="button" className="secondary password-visibility" disabled={busy} aria-pressed={shown} aria-label={(shown?'Ocultar ':'Mostrar ')+label.toLocaleLowerCase('es')} onClick={toggle}><svg className="password-eye" data-icon-static="true" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 12C7.5 19 16.5 19 21.5 12"/><path className="password-eye-upper" d="M2.5 12C7.5 5 16.5 5 21.5 12"/><circle className="password-eye-pupil" cx="12" cy="12" r="3"/><path className="password-eye-lashes" d="M7 15.7 5.6 18M12 17.2v2.7M17 15.7 18.4 18"/></svg></button>
  </div>
  <AuthError problem={error} id={id+'-error'}/>
 </div>;
}

// Single paste-friendly field; no six-box barriers or automatic submission.
export function validFactorCode(code:string,onlyTotp=false):boolean {
 return /^[0-9]{6}$/.test(code)||(!onlyTotp&&/^(?:[a-fA-F0-9]{32}|[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{8}){3})$/.test(code));
}
export function VerificationCodeField({id,busy,problem,onlyTotp=false,optional=false,onChange}:{id:string;busy?:boolean;problem?:AuthProblem;onlyTotp?:boolean;optional?:boolean;onChange?:()=>void}){
 const [recovery,setRecovery]=useState(false);
 return <><PasswordField key={recovery?'recovery':'totp'} id={id} name="code" label={optional?'Código de verificación (si activaste 2FA)':'Código de verificación'} autoComplete="one-time-code" help={onlyTotp?'Introduce los seis dígitos de tu aplicación autenticadora.': recovery?'Introduce uno de tus códigos de recuperación guardados. Puedes pegarlo.':'Introduce los seis dígitos de tu aplicación autenticadora. Puedes pegarlo.'} busy={busy} problem={problem} inputMode={!recovery?'numeric':'text'} maxLength={onlyTotp?6:35} required={!optional} onChange={onChange}/>
 {!onlyTotp&&<button type="button" className="secondary factor-mode-toggle" disabled={busy} aria-pressed={recovery} onClick={()=>{setRecovery(value=>!value);onChange?.();requestAnimationFrame(()=>document.getElementById(id)?.focus())}}>{recovery?'Usar código de la aplicación':'Usar código de recuperación'}</button>}</>;
}
