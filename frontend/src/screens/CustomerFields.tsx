import {Field,type Problem,localProblem} from './catalogShared';
import type {ApiClient} from '../api';

export type CustomerDraft={name:string;phone:string;email:string};
export type CustomerPayload={name:string;phone:string;email?:string};
export type CustomerIntent={key:string;body:CustomerPayload};

export function customerIntent(body:CustomerPayload):CustomerIntent{
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]!&15)|64;bytes[8]=(bytes[8]!&63)|128;
  const hex=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
  return {key:[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-'),body:{...body}};
}
export function customerUncertain(error:unknown){
  const status=error&&typeof error==='object'&&'status' in error?error.status:undefined;
  const code=error&&typeof error==='object'&&'code' in error?error.code:undefined;
  return typeof status!=='number'||status===0||status>=500||code==='idempotency_conflict';
}
export function postCustomer(api:ApiClient,intent:CustomerIntent){
  return api.request<{id:string}>('/customers',{method:'POST',body:intent.body,idempotencyKey:intent.key});
}
export async function recoverCustomer(api:ApiClient,intent:CustomerIntent){
  let result:{resource_type:string;resource_id:string;status:string};
  try{result=await api.request('/operations/'+encodeURIComponent(intent.key)+'?operation=createCustomer')}
  catch(e){if(e&&typeof e==='object'&&'status' in e&&e.status===404)return postCustomer(api,intent);throw e}
  if(result.resource_type!=='customer'||result.status!=='completed'||!result.resource_id)throw new Error('No se pudo verificar el registro.');
  return {id:result.resource_id};
}
const phonePattern='[+0-9][0-9 \\(\\)\\-]{6,23}';
const emailPattern='[^@\\s<>]{1,64}@[^@\\s<>.]+(?:\\.[^@\\s<>.]+)+';

export function customerPayload(values:CustomerDraft){
  const name=values.name.trim(),phone=values.phone.trim(),email=values.email.trim();
  if(!name||name.length>120||Array.from(name).some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127))return {error:localProblem('Escribe un nombre visible entre 1 y 120 caracteres.','name')};
  if(!/^[+0-9][0-9 ()-]{6,23}$/.test(phone))return {error:localProblem('Introduce entre 7 y 24 caracteres: números y separadores de teléfono.','phone')};
  if(email&&(email.length>254||!new RegExp('^(?:'+emailPattern+')$').test(email)||Array.from(email).some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127)))return {error:localProblem('Escribe un correo como nombre@ejemplo.com o deja este campo vacío.','email')};
  return {body:{name,phone,...(email?{email}:{})}};
}

export function CustomerFields({values,update,error,disabled=false}:{values:CustomerDraft;update:(field:keyof CustomerDraft,value:string)=>void;error?:Problem|null;disabled?:boolean}){
  return <>
    <Field label="Nombre del cliente" name="name" error={error} hint="Obligatorio, hasta 120 caracteres.">{a=><input {...a} required maxLength={120} pattern={'.*\\S.*'} disabled={disabled} value={values.name} onChange={e=>update('name',e.target.value)}/>}</Field>
    <Field label="Teléfono" name="phone" error={error} hint="Obligatorio. Entre 7 y 24 caracteres: números, espacios, paréntesis y guion; puede empezar con +. Ej. 0990000012.">{a=><input {...a} type="tel" required minLength={7} maxLength={24} pattern={phonePattern} disabled={disabled} value={values.phone} onChange={e=>update('phone',e.target.value)}/>}</Field>
    <Field label="Correo electrónico (opcional)" name="email" error={error} hint="Ej. nombre@ejemplo.com.">{a=><input {...a} type="email" maxLength={254} pattern={emailPattern} disabled={disabled} value={values.email} onChange={e=>update('email',e.target.value)}/>}</Field>
  </>;
}
