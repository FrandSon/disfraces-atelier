import {isNative,nativeLogin,nativeRequest,nativeClear,nativeVerifyMfa} from './nativeTransport';

export type Role='empleado'|'administrador';
export type FieldError={field:string;code:string};
export class ApiError extends Error {
  constructor(public status:number, public code:string, message:string, public fields:FieldError[]=[], public requestId?:string, public retryAfter?:number) {
    super(message); this.name='ApiError';
  }
}
export type Session={user_id:string;username?:string;role:Role;must_reset:boolean;expires_at:string;idle_seconds:number;mfa_enabled?:boolean;mfa_enrollment_required?:boolean};
export type MfaChallenge={mfa_required:true;challenge:string;expires_at:string};
export type LoginResult=Session|MfaChallenge;
export type ReauthProof=string|{password:string;code?:string};
export type RequestOptions={method?:'GET'|'POST'|'PATCH';body?:unknown;reauthPurpose?:string;idempotencyKey?:string};
export interface ApiClient {
  request<T>(path:string,options?:RequestOptions):Promise<T>;
}
const messages:Record<string,string>={
  session_changed:'La sesión cambió en otra pestaña. Inicia sesión de nuevo.',
  unauthenticated:'Sesión no válida. Inicia sesión de nuevo.',
  forbidden:'No tienes permiso para esta operación.',
  csrf_invalid:'La protección de sesión ha cambiado. Vuelve a intentar.',
  invalid_request:'Revisa los datos de la solicitud.',
  validation_error:'Revisa los campos indicados.',
  session_reset_required:'Cambia tu contraseña antes de continuar.',
  reauthentication_required:'Vuelve a autenticarte para confirmar.',
  mfa_required:'Introduce el código de verificación de tu cuenta.',
  mfa_enrollment_required:'Activa la verificación en dos pasos antes de continuar.',
  proof_failed:'No se pudo confirmar tu contraseña actual. Vuelve a intentarlo.',
  password_policy:'La nueva contraseña no cumple las reglas indicadas. Elige otra.',
  version_conflict:'Los datos cambiaron. Actualiza y revisa.',
  quote_changed:'La cotización cambió. Solicita otra antes de confirmar.',
  unit_unavailable:'Una unidad ya no está disponible.',
  conflict:'Los datos actuales impiden completar la operación.',
  idempotency_conflict:'No se confirmó el reintento. Consulta la operación antes de volver a enviarla.',
  payment_reference_conflict:'Esa referencia de recibo ya está registrada.',
  invalid_transition:'El estado actual no permite esta acción.',
  rate_limited:'Demasiados intentos. Espera antes de intentar otra vez.',
  not_found:'No se encontró el registro.',
  payload_too_large:'La solicitud supera el límite permitido.',
  unavailable:'El servicio no está disponible. Intenta más tarde.',
  offline:'Sin conexión. Los cambios están bloqueados.',
  unconfigured:'Servidor Android no configurado para esta compilación.',
  network_error:'No se pudo confirmar la respuesta. Verifica el estado antes de reintentar.',
  cancelled:'Operación cancelada.',
};
type ErrorPayload={code?:unknown;fields?:unknown;message?:unknown;request_id?:unknown;retry_after?:unknown};
function sessionShape(value:unknown):value is Session {
  if(!value||typeof value!=='object')return false;
  const s=value as Partial<Session>;
  return typeof s.user_id==='string'&&(s.role==='empleado'||s.role==='administrador')&&typeof s.must_reset==='boolean'&&typeof s.expires_at==='string'&&Number.isFinite(Date.parse(s.expires_at))&&s.idle_seconds===1800&&(s.mfa_enabled===undefined||typeof s.mfa_enabled==='boolean')&&(s.mfa_enrollment_required===undefined||typeof s.mfa_enrollment_required==='boolean');
}
export function isMfaChallenge(value:unknown):value is MfaChallenge {
  if(!value||typeof value!=='object')return false;
  const challenge=value as Partial<MfaChallenge>;
  return challenge.mfa_required===true&&typeof challenge.challenge==='string'&&/^[A-Za-z0-9_-]{43}$/.test(challenge.challenge)&&typeof challenge.expires_at==='string'&&Number.isFinite(Date.parse(challenge.expires_at));
}
function challengeProjection(result:MfaChallenge):MfaChallenge {
  return {mfa_required:true,challenge:result.challenge,expires_at:result.expires_at};
}
function sessionProjection(result:Session,username?:string):Session {
  return {user_id:result.user_id,role:result.role,must_reset:result.must_reset,expires_at:result.expires_at,idle_seconds:result.idle_seconds,...(username?{username}:{}),...(result.mfa_enabled?{mfa_enabled:true}:{}),...(result.mfa_enrollment_required?{mfa_enrollment_required:true}:{})};
}
function publicError(status:number,payload:unknown,retryHeader?:string|null):ApiError {
  const obj=payload && typeof payload==='object'?payload as ErrorPayload:{};
  const code=typeof obj.code==='string' && Object.hasOwn(messages,obj.code)?obj.code:(status===401?'unauthenticated':status===403?'forbidden':status===404?'not_found':status===409?'conflict':status===422?'validation_error':status===429?'rate_limited':status===0?'network_error':'unavailable');
  const fields=Array.isArray(obj.fields)?obj.fields.filter((x):x is FieldError=>!!x&&typeof x==='object'&&typeof x.field==='string'&&typeof x.code==='string').slice(0,50):[];
  const ref=typeof obj.request_id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(obj.request_id)?obj.request_id:undefined;
  const retryValue=retryHeader??obj.retry_after;
  const retry=typeof retryValue==='number'?retryValue:typeof retryValue==='string'&&/^[0-9]{1,6}$/.test(retryValue)?Number(retryValue):0;
  const retryAfter=status===429&&Number.isSafeInteger(retry)&&retry>0&&retry<=999999?retry:undefined;
  return new ApiError(status,code,messages[code]??'No se pudo completar la operación.',fields,ref,retryAfter);
}
const marker='atelier-local-signout';
function rememberLocalLogout(){
  // Boolean marker only, never credentials/PII. Prevents restoring old server session after offline signout.
  if (typeof document!=='undefined') document.cookie=marker+'=1; Max-Age=86400; Path=/; SameSite=Strict'+(location.protocol==='https:'?'; Secure':'');
}
function forgetLocalLogout(){
  if (typeof document!=='undefined') document.cookie=marker+'=; Max-Age=0; Path=/; SameSite=Strict'+(location.protocol==='https:'?'; Secure':'');
}
export function isLocallySignedOut():boolean {
  return typeof document!=='undefined' && document.cookie.split(';').some(p=>p.trim()===marker+'=1');
}

function checkedPath(path:string):string {
  if(!path.startsWith('/')||path.startsWith('//')||path.includes('\\')||path.includes('#')||/\s/.test(path)||path.includes('..'))throw new ApiError(400,'invalid_request',messages.invalid_request!);
  return path.startsWith('/api/v1/')?path:'/api/v1'+path;
}
export class AtelierApi implements ApiClient {
  private csrf?:string;
  private webContext?:string;
  private generation=0;
  private sessionLost:()=>void=()=>{};
  private activity:()=>void=()=>{};
  private promptPassword:(purpose:string)=>Promise<ReauthProof|null>=async()=>null;
  setSessionLost(callback:()=>void){this.sessionLost=callback;}
  setActivityListener(callback:()=>void){this.activity=callback;}
  setReauthPrompt(callback:(purpose:string)=>Promise<ReauthProof|null>){this.promptPassword=callback;}
  clearLocal(){this.generation++;this.csrf=undefined;this.webContext=undefined;rememberLocalLogout();if(isNative)void nativeClear().catch(()=>{});}
  private async raw<T>(path:string,options:RequestOptions={},reauth?:string,notify=true):Promise<T>{
    if(!navigator.onLine)throw publicError(0,{code:'offline'});
    const generation=this.generation;
    const url=checkedPath(path), method=options.method??'GET';
    const headers:Record<string,string>={Accept:'application/json'};
    if(options.body!==undefined)headers['Content-Type']='application/json';
    if(options.idempotencyKey)headers['Idempotency-Key']=options.idempotencyKey;
    if(reauth)headers['X-Reauth-Token']=reauth;
    try{
      if(isNative){const result=await nativeRequest<T>(url,{method,body:options.body,headers});if(generation!==this.generation)throw publicError(0,{code:'cancelled'});if(notify)this.activity();return result;}
      if(this.webContext)headers['X-Atelier-Session-Context']=this.webContext;
      if(method!=='GET'&&this.csrf)headers['X-CSRF-Token']=this.csrf;
      const response=await fetch(url,{method,headers,credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),body:options.body===undefined?undefined:JSON.stringify(options.body)});
      const result:unknown=response.status===204?undefined:await response.json().catch(()=>null);
      if(generation!==this.generation)throw publicError(0,{code:'cancelled'});
      if(!response.ok)throw publicError(response.status,result,response.headers.get('Retry-After'));
      if(response.status===202&&url==='/api/v1/auth/login'){
        if(!isMfaChallenge(result)||response.headers.get('X-Atelier-Session-Context'))throw publicError(503,null);
        return challengeProjection(result) as T;
      }
      if((url==='/api/v1/auth/login'||url==='/api/v1/auth/login/verify')&&(response.status!==200||isMfaChallenge(result)))throw publicError(503,null);
      if(url==='/api/v1/auth/me'||url==='/api/v1/auth/login'||url==='/api/v1/auth/login/verify'){
        const context=response.headers.get('X-Atelier-Session-Context');
        if(!context||! /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(context))throw publicError(503,null);
        if(this.webContext&&this.webContext!==context)throw publicError(401,{code:'session_changed'});
        this.webContext=context;
      }
      if(notify)this.activity();
      return result as T;
    }catch(error){
      const e=error instanceof ApiError?error:typeof error==='object'&&error!==null&&'status' in error?publicError(Number(error.status),error):publicError(0,null);
      if(e.status===401&&notify){this.clearLocal();this.sessionLost()}
      throw e;
    }
  }
  private async rawWithCsrfRetry<T>(path:string,options:RequestOptions,reauth?:string,notify=true):Promise<T>{
    try{return await this.raw<T>(path,options,reauth,notify)}
    catch(e){
      // Explicit pre-mutation CSRF rejection only; never retry ambiguous failures.
      if(!isNative&&options.method&&options.method!=='GET'&&e instanceof ApiError&&e.code==='csrf_invalid'){
        await this.refreshCsrf();
        return this.raw<T>(path,options,reauth,notify);
      }
      throw e;
    }
  }
  private async refreshCsrf():Promise<void>{
    if(!isNative){const result=await this.raw<{csrf:string}>('/auth/csrf',{},undefined,Boolean(this.webContext));this.csrf=result.csrf}
  }
  async restore():Promise<Session|null>{
    if(!navigator.onLine||isLocallySignedOut())return null;
    try{const identity=await this.raw<Session>('/auth/me',{},undefined,false);if(!sessionShape(identity))throw publicError(503,null);await this.refreshCsrf();return identity}catch(e){if(e instanceof ApiError&&e.status===401)return null;throw e}
  }
  async login(username:string,password:string):Promise<LoginResult>{
    if(!navigator.onLine)throw publicError(0,{code:'offline'});
    if(isNative){try{const generation=this.generation;const result=await nativeLogin(username,password);if(generation!==this.generation)throw publicError(0,{code:'cancelled'});if(isMfaChallenge(result)){rememberLocalLogout();return challengeProjection(result)}if(!sessionShape(result))throw publicError(503,null);forgetLocalLogout();return sessionProjection(result,username)}catch(e){if(e instanceof ApiError)throw e;throw typeof e==='object'&&e!==null&&'status' in e?publicError(Number(e.status),e):publicError(0,null)}}
    this.webContext=undefined;this.csrf=undefined;
    // A previous offline logout may have left an HttpOnly cookie on the server.
    // Revoke an existing session before requesting a fresh preauth challenge.
    try{
      await this.raw<Session>('/auth/me',{},undefined,false);
      await this.refreshCsrf();
      await this.rawWithCsrfRetry<void>('/auth/logout',{method:'POST'},undefined,false);
    }catch(e){if(!(e instanceof ApiError)||e.status!==401)throw e}
    this.csrf=undefined;this.webContext=undefined;
    await this.refreshCsrf();
    const result=await this.raw<(Session&{csrf:string})|MfaChallenge>('/auth/login',{method:'POST',body:{username,password}},undefined,false);
    if(isMfaChallenge(result)){rememberLocalLogout();return challengeProjection(result)}
    if(!sessionShape(result)||typeof result.csrf!=='string')throw publicError(503,null);
    this.csrf=result.csrf;forgetLocalLogout();
    return sessionProjection(result,username);
  }
  async verifyMfa(challenge:string,code:string,username:string):Promise<Session>{
    if(!navigator.onLine)throw publicError(0,{code:'offline'});
    if(isNative){
      try{
        const generation=this.generation;
        const result=await nativeVerifyMfa(challenge,code);
        if(generation!==this.generation)throw publicError(0,{code:'cancelled'});
        if(!sessionShape(result))throw publicError(503,null);
        forgetLocalLogout();return sessionProjection(result,username);
      }catch(e){if(e instanceof ApiError)throw e;throw typeof e==='object'&&e!==null&&'status' in e?publicError(Number(e.status),e):publicError(0,null)}
    }
    const result=await this.raw<Session&{csrf:string}>('/auth/login/verify',{method:'POST',body:{challenge,code}},undefined,false);
    if(!sessionShape(result)||typeof result.csrf!=='string')throw publicError(503,null);
    this.csrf=result.csrf;forgetLocalLogout();return sessionProjection(result,username);

  }
  async logout():Promise<boolean>{
    try{
      if(!isNative&&!this.csrf)await this.refreshCsrf();
      await this.rawWithCsrfRetry<void>('/auth/logout',{method:'POST'},undefined,false);
      return true;
    }catch{return false}
    finally{this.clearLocal()}
  }
  async reset(token:string,newPassword:string,code?:string):Promise<void>{
    if(!isNative){
      this.webContext=undefined;this.csrf=undefined;
      // Reset requires a fresh, unauthenticated pre-session.
      try{await this.raw<Session>('/auth/me',{},undefined,false);await this.refreshCsrf();await this.rawWithCsrfRetry<void>('/auth/logout',{method:'POST'},undefined,false)}catch(e){if(!(e instanceof ApiError)||e.status!==401)throw e}
      this.csrf=undefined;this.webContext=undefined;await this.refreshCsrf();
    }
    await this.raw<void>(isNative?'/auth/android/reset':'/auth/reset',{method:'POST',body:{token,new_password:newPassword,...(code?{code}:{})}},undefined,false);
    this.clearLocal();
  }
  async request<T>(path:string,options:RequestOptions={}):Promise<T>{
    if(!navigator.onLine)throw publicError(0,{code:'offline'});
    if(!isNative&&options.method&&options.method!=='GET'&&!this.csrf)await this.refreshCsrf();
    let reauth:string|undefined;
    if(options.reauthPurpose){
      const generation=this.generation;
      const proof=await this.promptPassword(options.reauthPurpose);
      if(proof===null||generation!==this.generation)throw publicError(0,{code:'cancelled'});
      const credentials=typeof proof==='string'?{password:proof}:proof;
      try{
        const result=await this.rawWithCsrfRetry<{reauth_token:string}>('/auth/reauthenticate',{method:'POST',body:{current_password:credentials.password,purpose:options.reauthPurpose,...(credentials.code?{code:credentials.code}:{})}});
        reauth=result.reauth_token;
      }catch(error){
        if(credentials.code&&error instanceof ApiError&&error.code==='proof_failed')throw new ApiError(error.status,error.code,'No se pudo confirmar tu identidad. Revisa contraseña y código de verificación.',error.fields,error.requestId,error.retryAfter);
        throw error;
      }
    }
    return this.rawWithCsrfRetry<T>(path,options,reauth);
  }
}
