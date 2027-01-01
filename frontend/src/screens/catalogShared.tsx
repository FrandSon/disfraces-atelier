import {PendingWrites} from './Drawer';
import {useContext,useCallback,useEffect,useId,useRef,useState,type ReactNode} from 'react';
import type {ApiClient,Role} from '../api';
import type {TicketEntryContext} from './Tickets';
import './catalog.css';

export type ScreenProps={api:ApiClient;role:Role;onTicket?:(context:TicketEntryContext)=>void};
export type Page<T>={items:T[];next_cursor:string|null};
export type Model={id:string;name:string;category:string;description:string;active:boolean;version:number};
export type Unit={id:string;sku:string;model_id:string;size:string;state:string;physical_state:string;available:boolean;model_active?:boolean;pricing_ready?:boolean;version:number};
export type Piece={id:string;name:string;expected_qty:number;condition:string;replacement_cost:string;active:boolean};
export type UnitDetail=Unit&{components:Piece[]};
export type Problem={status?:number;code?:string;fields:{field:string;code:string}[];message:string};
export const states:Record<string,string>={disponible:'Disponible',reservado:'Reservado',alquilado:'Alquilado',en_lavanderia:'En lavandería',en_reparacion:'En reparación',danado:'Dañado',dado_de_baja:'Dado de baja',pendiente_inspeccion:'Pendiente de inspección'};
export const conditions:Record<string,string>={bueno:'Buen estado',manchado:'Manchado',danado:'Dañado',faltante:'Faltante'};
export const physicalOptions=['disponible','en_lavanderia','en_reparacion','danado','dado_de_baja'];
export function businessToday(){
  const p=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Guayaquil',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const val=(t:string)=>p.find(x=>x.type===t)?.value??'';
  return `${val('year')}-${val('month')}-${val('day')}`;
}
export function problem(error:unknown):Problem {
  if(error && typeof error==='object'){
    const x=error as Partial<Problem>;
    if(typeof x.status==='number' && typeof x.message==='string'){
      const fields=Array.isArray(x.fields)?x.fields.filter(f=>typeof f?.field==='string'&&typeof f?.code==='string'):[];
      return {status:x.status,code:x.code,fields,message:x.message};
    }
  }
  return {fields:[],message:'No se pudo confirmar la operación. Comprueba la conexión y consulta los datos antes de volver a intentarlo.'};
}
export function localProblem(message:string, field?:string):Problem {
  return {message,fields:field?[{field,code:'invalid'}]:[]};
}
export function moneyInput(value:string, percent=false){
  const normalized=value.trim().replace(',','.');
  if(!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole='',decimal='']=normalized.split('.');
  if(percent&&(Number(whole)>100||(Number(whole)===100&&Number(decimal)>0))) return null;
  return `${whole}.${decimal.padEnd(2,'0')}`;
}
// La API entrega decimal exacto; no convertir a punto flotante al presentar dinero.
export const dollars=(value:string)=>`USD ${value}`;
export function businessDateLabel(value:string){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
  const date=new Date(value+'T00:00:00Z');
  return Number.isNaN(date.getTime())?value:new Intl.DateTimeFormat('es-EC',{timeZone:'UTC',dateStyle:'medium'}).format(date);
}
export function withQuery(path:string,fields:Record<string,string|number|boolean|undefined|null>){
  const p=new URLSearchParams();
  for(const [key,value] of Object.entries(fields)) if(value!==''&&value!==undefined&&value!==null) p.set(key,String(value));
  return p.size?`${path}?${p}`:path;
}
export function useOnline(){
  const [online,setOnline]=useState(()=>navigator.onLine);
  useEffect(()=>{
    const change=()=>setOnline(navigator.onLine);
    window.addEventListener('online',change);window.addEventListener('offline',change);
    return()=>{window.removeEventListener('online',change);window.removeEventListener('offline',change);};
  },[]);
  return online;
}
export function usePage<T>(api:ApiClient,path:string|null,online:boolean){
  const [data,setData]=useState<Page<T>>({items:[],next_cursor:null});
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState<Problem|null>(null);
  const sequence=useRef(0);
  const busy=useRef(false);
  const load=useCallback(async(cursor?:string,append=false)=>{
    if(!path||!online)return;
    if(append&&busy.current)return;
    const current=++sequence.current;busy.current=true;setLoading(true);setError(null);
    const target=cursor?`${path}${path.includes('?')?'&':'?'}cursor=${encodeURIComponent(cursor)}`:path;
    try {
      const result=await api.request<Page<T>>(target);
      if(current===sequence.current) setData(old=>({items:append?[...old.items,...result.items]:result.items,next_cursor:result.next_cursor}));
    }catch(e){if(current===sequence.current)setError(problem(e));}
    finally{if(current===sequence.current){busy.current=false;setLoading(false);}}
  },[api,path,online]);
  useEffect(()=>{
    setData({items:[],next_cursor:null});setError(null);setLoading(false);busy.current=false;
    void load();
    return()=>{sequence.current++;busy.current=false;};
  },[load]);
  return {data,loading,error,reload:load,more:()=>data.next_cursor?load(data.next_cursor,true):Promise.resolve()};
}
export function useMutation(){
  const track=useContext(PendingWrites);
  const [busy,setBusy]=useState(false);const [error,setError]=useState<Problem|null>(null);const [success,setSuccess]=useState('');
  const running=useRef(false);const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const run=async<T,>(task:()=>Promise<T>,message:string,after?:(value:T)=>void|Promise<void>)=>{
    if(running.current||!navigator.onLine)return false;
    running.current=true;track?.(1);setBusy(true);setError(null);setSuccess('');
    try{const result=await task();if(mounted.current){setSuccess(message);await after?.(result);}return true;}
    catch(e){if(mounted.current)setError(problem(e));return false;}
    finally{track?.(-1);running.current=false;if(mounted.current)setBusy(false);}
  };
  return {busy,error,success,run,setError,clear:()=>{setSuccess('');setError(null);}};
}
export function Notice({error,success}:{error?:Problem|null;success?:string}){
  const summary=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const target=summary.current;
    if(!error||!target||target.closest('[hidden]'))return;
    const form=target.closest('form');
    if(!form)return;
    // Sólo formularios de mutación visibles: no robar foco por cargas de listas ocultas.
    const fields=Array.from(form.querySelectorAll<HTMLElement>('[aria-invalid="true"]'));
    const first=fields.find(el=>!el.closest('[hidden]')&&!el.matches(':disabled'));
    (first??target).focus();
  },[error]);
  return <>
    {error&&<div ref={summary} tabIndex={-1} className="atelier-error" role="alert">{error.message}{error.status===409&&<p>Consulta la versión actual antes de repetir o reconfirmar.</p>}</div>}
    {success&&<p className="atelier-success feedback-with-icon" role="status"><svg className="feedback-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m5 12 4 4 10-11" pathLength="1"/></svg><span>{success}</span></p>}
  </>;
}
export function Offline({online}:{online:boolean}){
  return !online?<p className="atelier-warning" role="status">Sin conexión. Los cambios y las consultas están bloqueados hasta que vuelva la conexión.</p>:null;
}
export function PageStatus<T>({page,online,more='Cargar más resultados',empty='No se encontraron resultados.'}:{page:ReturnType<typeof usePage<T>>;online:boolean;more?:string;empty?:string}){
  return <><span role="status" aria-live="polite">{page.loading?'Consultando servidor…':online&&!page.error&&!page.data.items.length?empty:''}</span>
    <Notice error={page.error}/>
    {page.error&&<button type="button" disabled={!online||page.loading} className="atelier-secondary" onClick={()=>void page.reload()}>Volver a consultar</button>}
    {page.data.next_cursor&&<button type="button" disabled={!online||page.loading} className="atelier-secondary text-action" onClick={()=>void page.more()}>{more}</button>}</>;
}
export type FieldAttrs={id:string;'aria-invalid'?:true;'aria-describedby'?:string};
type NativeField=HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement;
function fieldControl(value:EventTarget|null):NativeField|null{
  return value instanceof HTMLInputElement||value instanceof HTMLSelectElement||value instanceof HTMLTextAreaElement?value:null;
}
function nativeFieldError(control:NativeField|null):string{
  if(!control||!control.willValidate||control.validity.valid)return '';
  const v=control.validity;
  if(v.valueMissing)return 'Completa este campo obligatorio.';
  if(v.typeMismatch||v.patternMismatch||v.badInput)return 'Escribe un valor con el formato indicado.';
  if(v.tooLong)return 'Demasiado largo: reduce la cantidad de caracteres.';
  if(v.tooShort)return 'Demasiado corto: completa la longitud mínima.';
  if(v.rangeOverflow||v.rangeUnderflow||v.stepMismatch)return 'Usa un valor dentro del rango y las unidades indicadas.';
  return 'Comprueba el valor y vuelve a intentarlo.';
}
const fieldCodeMessage:Record<string,string>={
  required:'Completa este campo obligatorio.',
  too_long:'Demasiado largo: reduce la cantidad de caracteres.',
  too_short:'Demasiado corto: completa la longitud mínima.',
  out_of_range:'Selecciona un valor dentro del rango indicado.',
  invalid_choice:'Selecciona una de las opciones disponibles.',
  invalid:'Escribe un valor con el formato indicado.',
};
export function Field({label,name,error,hint,children}:{label:string;name:string;error?:Problem|null;hint?:string;children:(attrs:FieldAttrs)=>ReactNode}){
  const id=useId();
  const [local,setLocal]=useState(''),[editedError,setEditedError]=useState<Problem|null>(null);
  const touched=useRef(false);
  // La ruta del contrato incluye índices. No hacer match por sufijo, que señala otras filas.
  const code=error!==editedError?error?.fields.find(f=>f.field===name)?.code:undefined;
  const invalid=Boolean(local||code);
  const message=local||(code?(error?.status===undefined&&error?.fields.length===1?error.message:(fieldCodeMessage[code]??'Comprueba este valor según las indicaciones.')):'');
  return <div className="atelier-field"
    onBlur={e=>{const control=fieldControl(e.target);if(control){touched.current=true;setLocal(nativeFieldError(control));}}}
    onInput={e=>{const control=fieldControl(e.target);if(!control)return;if(touched.current||invalid){const next=nativeFieldError(control);setLocal(next);if(!next&&error)setEditedError(error);}}}>
    <label htmlFor={id}>{label}</label>
    {children({id,'aria-invalid':invalid?true:undefined,'aria-describedby':invalid||hint?`${id}-note`:undefined})}
    {(invalid||hint)&&<small id={`${id}-note`} className={invalid?'atelier-field-error':undefined}>{message}{message&&hint?' ':''}{hint}</small>}
  </div>;
}
export function ModelPicker({models,value,onChange,error,disabled=false,onlyActive=false}:{models:ReturnType<typeof usePage<Model>>;value:string;onChange:(v:string)=>void;error?:Problem|null;disabled?:boolean;onlyActive?:boolean}){
  return <><Field label="Modelo" name="model_id" error={error}>{attrs=><select {...attrs} required value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>
    <option value="">Selecciona modelo</option>
    {models.data.items.filter(m=>!onlyActive||m.active).map(m=><option key={m.id} value={m.id}>{m.name} · {m.category}{!m.active?' (inactivo)':''}</option>)}
  </select>}</Field>
  {models.loading&&<small role="status">Cargando modelos…</small>}
  {models.error&&<Notice error={models.error}/>}
  {models.data.next_cursor&&<button type="button" disabled={disabled||models.loading} className="atelier-secondary" onClick={()=>void models.more()}>Cargar más modelos</button>}</>;
}

export function availability(u:Pick<Unit,'available'|'state'|'model_active'|'pricing_ready'>){
 if(u.model_active===false)return 'Modelo inactivo';
 if(!u.available)return u.state==='disponible'?'Devuelta hoy · disponible desde mañana':states[u.state]??'Bloqueada';
 return u.pricing_ready===false?'Sin tarifa vigente':'Disponible';
}

export function Registration({heading,label,busy,children}:{heading:string;label:string;busy:boolean;children:ReactNode}){
  const [open,setOpen]=useState(false);
  const id=useId();
  return <>
    <div className="atelier-record-top"><h2>{heading}</h2>
      <button type="button" className={open?'secondary text-action':undefined} aria-expanded={open} aria-controls={id} disabled={busy}
        onClick={()=>setOpen(!open)}>{open?'Ocultar formulario':label}</button>
    </div>
    <div id={id} hidden={!open} className="registration">{open&&children}</div>
  </>;
}

export function useModelOptions(api:ApiClient,online:boolean,limit=100){
  const page=usePage<Model>(api,'/models?limit='+limit,online);
  const refresh=page.reload;
  useEffect(()=>{
    const update=()=>void refresh();
    window.addEventListener('atelier:models-updated',update);
    return ()=>window.removeEventListener('atelier:models-updated',update);
  },[refresh]);
  return page;
}
