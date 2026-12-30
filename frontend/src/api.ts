import {isNative,nativeLogin,nativeRequest,nativeClear} from './nativeTransport';

export type Role='empleado'|'administrador';
export type FieldError={field:string;code:string};
export class ApiError extends Error {
  constructor(public status:number, public code:string, message:string, public fields:FieldError[]=[]) {
    super(message); this.name='ApiError';
  }
}
export type Session={user_id:string;username?:string;role:Role;must_reset:boolean;expires_at:string;idle_seconds:number};
export type RequestOptions={method?:'GET'|'POST'|'PATCH';body?:unknown;reauthPurpose?:string;idempotencyKey?:string};
export interface ApiClient {
  request<T>(path:string,options?:RequestOptions):Promise<T>;
}
const messages:Record<string,string>={
  unauthenticated:'Sesión no válida. Inicia sesión de nuevo.',
  forbidden:'No tienes permiso para esta operación.',
  invalid_request:'Revisa los datos de la solicitud.',
  validation_error:'Revisa los campos indicados.',
  session_reset_required:'Cambia tu contraseña antes de continuar.',
  reauthentication_required:'Vuelve a autenticarte para confirmar.',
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
type ErrorPayload={code?:unknown;fields?:unknown;message?:unknown};
function sessionShape(value:unknown):value is Session {
  if(!value||typeof value!=='object')return false;
  const s=value as Partial<Session>;
  return typeof s.user_id==='string'&&(s.role==='empleado'||s.role==='administrador')&&typeof s.must_reset==='boolean'&&typeof s.expires_at==='string'&&Number.isFinite(Date.parse(s.expires_at))&&s.idle_seconds===1800;
}
function publicError(status:number,payload:unknown):ApiError {
  const obj=payload && typeof payload==='object'?payload as ErrorPayload:{};
  const code=typeof obj.code==='string' && Object.hasOwn(messages,obj.code)?obj.code:(status===401?'unauthenticated':status===403?'forbidden':status===404?'not_found':status===409?'conflict':status===422?'validation_error':status===429?'rate_limited':status===0?'network_error':'unavailable');
  const fields=Array.isArray(obj.fields)?obj.fields.filter((x):x is FieldError=>!!x&&typeof x==='object'&&typeof x.field==='string'&&typeof x.code==='string').slice(0,50):[];
  return new ApiError(status,code,messages[code]??'No se pudo completar la operación.',fields);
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
  private sessionLost:()=>void=()=>{};
  private promptPassword:(purpose:string)=>Promise<string|null>=async()=>null;
  setSessionLost(callback:()=>void){this.sessionLost=callback;}
  setReauthPrompt(callback:(purpose:string)=>Promise<string|null>){this.promptPassword=callback;}
  clearLocal(){this.csrf=undefined;rememberLocalLogout();if(isNative)void nativeClear().catch(()=>{});}
  private async raw<T>(path:string,options:RequestOptions={},reauth?:string,notify=true):Promise<T>{
    if(!navigator.onLine)throw publicError(0,{code:'offline'});
    const url=checkedPath(path), method=options.method??'GET';
    const headers:Record<string,string>={Accept:'application/json'};
    if(options.body!==undefined)headers['Content-Type']='application/json';
    if(options.idempotencyKey)headers['Idempotency-Key']=options.idempotencyKey;
    if(reauth)headers['X-Reauth-Token']=reauth;
    try{
      if(isNative)return await nativeRequest<T>(url,{method,body:options.body,headers});
      if(method!=='GET'&&this.csrf)headers['X-CSRF-Token']=this.csrf;
      const response=await fetch(url,{method,headers,credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),body:options.body===undefined?undefined:JSON.stringify(options.body)});
      const result:unknown=response.status===204?undefined:await response.json().catch(()=>null);
      if(!response.ok)throw publicError(response.status,result);
      return result as T;
    }catch(error){
      const e=error instanceof ApiError?error:typeof error==='object'&&error!==null&&'status' in error?publicError(Number(error.status),error):publicError(0,null);
      if(e.status===401&&notify){this.clearLocal();this.sessionLost()}
      throw e;
    }
  }
  private async refreshCsrf():Promise<void>{
    if(!isNative){const result=await this.raw<{csrf:string}>('/auth/csrf',{},undefined,false);this.csrf=result.csrf}
  }
  async restore():Promise<Session|null>{
    if(!navigator.onLine||isLocallySignedOut())return null;
    try{const identity=await this.raw<Session>('/auth/me',{},undefined,false);if(!sessionShape(identity))throw publicError(503,null);await this.refreshCsrf();return identity}catch(e){if(e instanceof ApiError&&e.status===401)return null;throw e}
  }
  async login(username:string,password:string):Promise<Session>{
    if(!navigator.onLine)throw publicError(0,{code:'offline'});
    if(isNative){try{const result=await nativeLogin(username,password);if(!sessionShape(result))throw publicError(503,null);forgetLocalLogout();return result}catch(e){if(e instanceof ApiError)throw e;throw typeof e==='object'&&e!==null&&'status' in e?publicError(Number(e.status),e):publicError(0,null)}}
    // A previous offline logout may have left an HttpOnly cookie on the server.
    // Revoke an existing session before requesting a fresh preauth challenge.
    try{
      await this.raw<Session>('/auth/me',{},undefined,false);
      await this.refreshCsrf();
      await this.raw<void>('/auth/logout',{method:'POST'},undefined,false);
    }catch(e){if(!(e instanceof ApiError)||e.status!==401)throw e}
    this.csrf=undefined;
    await this.refreshCsrf();
    const result=await this.raw<Session&{csrf:string}>('/auth/login',{method:'POST',body:{username,password}},undefined,false);
    if(!sessionShape(result)||typeof result.csrf!=='string')throw publicError(503,null);
    this.csrf=result.csrf;forgetLocalLogout();
    return {user_id:result.user_id,role:result.role,must_reset:result.must_reset,expires_at:result.expires_at,idle_seconds:result.idle_seconds,username};
  }
  async logout():Promise<boolean>{
    try{
      if(!isNative&&!this.csrf)await this.refreshCsrf();
      await this.raw<void>('/auth/logout',{method:'POST'},undefined,false);
      return true;
    }catch{return false}
    finally{this.clearLocal()}
  }
  async reset(token:string,newPassword:string):Promise<void>{
    if(!isNative){
      // Reset requires a fresh, unauthenticated pre-session.
      try{await this.raw<Session>('/auth/me',{},undefined,false);await this.refreshCsrf();await this.raw<void>('/auth/logout',{method:'POST'},undefined,false)}catch(e){if(!(e instanceof ApiError)||e.status!==401)throw e}
      this.csrf=undefined;await this.refreshCsrf();
    }
    await this.raw<void>(isNative?'/auth/android/reset':'/auth/reset',{method:'POST',body:{token,new_password:newPassword}},undefined,false);
    this.clearLocal();
  }
  async request<T>(path:string,options:RequestOptions={}):Promise<T>{
    if(!navigator.onLine)throw publicError(0,{code:'offline'});
    if(!isNative&&options.method&&options.method!=='GET'&&!this.csrf)await this.refreshCsrf();
    let reauth:string|undefined;
    if(options.reauthPurpose){
      const password=await this.promptPassword(options.reauthPurpose);
      if(password===null)throw publicError(0,{code:'cancelled'});
      const result=await this.raw<{reauth_token:string}>('/auth/reauthenticate',{method:'POST',body:{current_password:password,purpose:options.reauthPurpose}});
      reauth=result.reauth_token;
    }
    return this.raw<T>(path,options,reauth);
  }
}
