import {useRef,useState} from 'react';
import type {FormEvent} from 'react';
import type {ApiClient,Role} from '../api';

type Dashboard={rented:number;overdue:number;laundry:number;repair:number;rental_income:string;retained:string;incidents_by_unit:{unit_id:string;rate:string}[];next_cursor:string|null};
type AuditEvent={id:string;actor_id:string|null;action:string;entity_type:string;entity_id:string|null;result:'success'|'denied'|'failure';request_id:string;occurred_at:string};
type AffectedPage={items:{id:string;status:string;due_date:string;affected_reasons:string[]}[];next_cursor:string|null};
type AuditPage={items:AuditEvent[];next_cursor:string|null};
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Guayaquil',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const labels={success:'Éxito',denied:'Denegado',failure:'Fallido'};
function message(err:unknown){return err instanceof Error?err.message:'No se pudo completar la consulta.';}

export function DashboardScreen({api,role}:{api:ApiClient;role:Role;initialTicketId?:string}){
 const [from,setFrom]=useState(today),[to,setTo]=useState(today);
 const [actor,setActor]=useState(''),[action,setAction]=useState(''),[result,setResult]=useState('');
 const [dashboard,setDashboard]=useState<Dashboard|null>(null),[audit,setAudit]=useState<AuditPage|null>(null);
 const [affected,setAffected]=useState<AffectedPage|null>(null);
 const [dashFilters,setDashFilters]=useState(''),[auditFilters,setAuditFilters]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
 const lock=useRef(false);
 if(role!=='administrador')return <section className="panel"><h1>Administración</h1><p role="alert">Acceso reservado al personal administrador.</p></section>;
 const query=(includeAudit:boolean)=>{
   const params=new URLSearchParams({from,to});
   if(includeAudit){if(actor.trim())params.set('actor_id',actor.trim());if(action.trim())params.set('action',action.trim());if(result)params.set('result',result);}
   return params.toString();
 };
 async function load(kind:'dashboard'|'audit',more=false){
   if(lock.current)return;
   lock.current=true;setBusy(true);setError('');setStatus('Consultando...');
   const filters=more?(kind==='dashboard'?dashFilters:auditFilters):query(kind==='audit');
   const next=more?(kind==='dashboard'?dashboard?.next_cursor:audit?.next_cursor):null;
   try{
      if(kind==='dashboard'){
        const data=await api.request<Dashboard>('/dashboard?'+filters+(next?'&cursor='+encodeURIComponent(next):''));
        setDashboard(prev=>more&&prev?{...data,incidents_by_unit:[...prev.incidents_by_unit,...data.incidents_by_unit]}:data);setDashFilters(filters);
      }else{
        const data=await api.request<AuditPage>('/audit?'+filters+(next?'&cursor='+encodeURIComponent(next):''));
        setAudit(prev=>more&&prev?{...data,items:[...prev.items,...data.items]}:data);setAuditFilters(filters);
      }
      setStatus('Consulta completada.');
   }catch(e){setError(message(e));setStatus('No se pudo completar la consulta.');}
   finally{setBusy(false);lock.current=false;}
 }
 async function loadAffected(more=false){
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');setStatus('Consultando reservas afectadas...');
    try{const data=await api.request<AffectedPage>('/tickets?affected=true'+(more&&affected?.next_cursor?'&cursor='+encodeURIComponent(affected.next_cursor):''));setAffected(prev=>more&&prev?{...data,items:[...prev.items,...data.items]}:data);setStatus('Consulta completada.');}
    catch(e){setError(message(e));setStatus('No se pudo completar la consulta.');}
    finally{setBusy(false);lock.current=false;}
 }
 function onDashboard(e:FormEvent){e.preventDefault();void load('dashboard');}
 function onAudit(e:FormEvent){e.preventDefault();void load('audit');}
 return <section className="panel">
   <h1>Tablero y auditoría</h1>
   <p>Indicadores de operación y movimientos netos. Los depósitos reembolsables no son ingresos.</p>
   <form onSubmit={onDashboard}>
     <fieldset disabled={busy}><legend>Período de consulta (Ecuador)</legend><div className="grid">
       <label className="field">Desde<input type="date" required value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)}/></label>
       <label className="field">Hasta<input type="date" required value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/></label>
     </div><p>Indicadores: hasta 366 días; bitácora: hasta 31 días.</p>
     <button type="submit">Consultar indicadores</button></fieldset>
   </form>
   <p role="status" aria-live="polite">{status}</p>{error&&<p role="alert" className="error">{error}</p>}
   {dashboard&&<section aria-labelledby="kpis"><h2 id="kpis">Indicadores del período</h2>
     <dl className="grid"><div className="notice"><dt>Unidades alquiladas ahora</dt><dd>{dashboard.rented}</dd></div>
      <div className="notice"><dt>Alquileres vencidos</dt><dd>{dashboard.overdue}</dd></div>
      <div className="notice"><dt>En lavandería</dt><dd>{dashboard.laundry}</dd></div>
      <div className="notice"><dt>En reparación</dt><dd>{dashboard.repair}</dd></div>
      <div className="notice"><dt>Ingreso neto de alquiler</dt><dd>USD {dashboard.rental_income}</dd></div>
      <div className="notice"><dt>Garantías retenidas netas</dt><dd>USD {dashboard.retained}</dd></div></dl>
     <h3>Tasa de incidencias por unidad</h3>
     {dashboard.incidents_by_unit.length?<ul>{dashboard.incidents_by_unit.map(row=><li key={row.unit_id}><span>Unidad {row.unit_id}</span>: {(Number(row.rate)*100).toFixed(2)} %</li>)}</ul>:<p>No hay unidades en la consulta.</p>}
     {dashboard.next_cursor&&<button disabled={busy} type="button" onClick={()=>void load('dashboard',true)}>Cargar más unidades</button>}
   </section>}
   <section aria-labelledby="affected-title"><h2 id="affected-title">Reservas afectadas</h2>
   <p>Consulta las reservas con restricciones y abre el ticket en Alquileres para revisar alternativas.</p>
   <button type="button" disabled={busy} onClick={()=>void loadAffected()}>Consultar reservas afectadas</button>
   {affected&&(affected.items.length?<ul>{affected.items.map(t=><li className="notice" key={t.id}>Ticket {t.id} · retorno {t.due_date}<ul>{t.affected_reasons.map(reason=><li key={reason}>{reason.replaceAll('_',' ')}</li>)}</ul></li>)}</ul>:<p>No hay reservas afectadas.</p>)}
   {affected?.next_cursor&&<button disabled={busy} type="button" onClick={()=>void loadAffected(true)}>Cargar más reservas</button>}
   </section>
   <section aria-labelledby="audit-title"><h2 id="audit-title">Bitácora de auditoría</h2>
   <p>Solo lectura. Los resultados corresponden al período seleccionado; no contienen credenciales ni datos de formularios.</p>
   <form onSubmit={onAudit}><fieldset disabled={busy}><legend>Filtros de auditoría</legend>
    <div className="grid"><label className="field">Actor (UUID, opcional)<input value={actor} onChange={e=>setActor(e.target.value)} pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}" name="actor"/></label>
    <label className="field">Acción (opcional)<input maxLength={80} value={action} onChange={e=>setAction(e.target.value)}/></label>
    <label className="field">Resultado<select value={result} onChange={e=>setResult(e.target.value)}><option value="">Todos</option><option value="success">Éxito</option><option value="denied">Denegado</option><option value="failure">Fallido</option></select></label></div>
    <button type="submit">Consultar bitácora</button>
   </fieldset></form>
   {audit&&(audit.items.length?<ul>{audit.items.map(event=><li key={event.id} className="notice"><h3>{event.action} · {labels[event.result]}</h3><dl><dt>Fecha y hora</dt><dd><time dateTime={event.occurred_at}>{new Date(event.occurred_at).toLocaleString('es-EC',{timeZone:'America/Guayaquil'})}</time></dd><dt>Actor</dt><dd>{event.actor_id??'Sistema/no identificado'}</dd><dt>Entidad</dt><dd>{event.entity_type} {event.entity_id??''}</dd><dt>Solicitud</dt><dd>{event.request_id}</dd></dl></li>)}</ul>:<p>No hay eventos para estos filtros.</p>)}
   {audit?.next_cursor&&<button disabled={busy} type="button" onClick={()=>void load('audit',true)}>Cargar más eventos</button>}
   </section>
 </section>;
}
