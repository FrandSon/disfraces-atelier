import {DateField} from './DateInput';
import {useId,useRef,useState} from 'react';
import {ChevronDown} from 'lucide-react';
import type {FormEvent} from 'react';
import type {ApiClient,Role} from '../api';
import {ApiError} from '../api';
import {useOnline,businessToday as today,businessDateLabel as dateLabel,dollars} from './catalogShared';

type Dashboard={rented:number;overdue:number;laundry:number;repair:number;rental_income:string;retained:string;incidents_by_unit:{unit_id:string;sku:string;rate:string}[];next_cursor:string|null};
const RATE_PREVIEW=4;
function RateRows({rows,label}:{rows:Dashboard['incidents_by_unit'];label:string}){
 return <ul className="rates" aria-label={label}>{rows.map(row=><li key={row.unit_id}><span>Unidad {row.sku??row.unit_id.slice(0,8)}</span>: {(Number(row.rate)*100).toFixed(2)} %</li>)}</ul>;
}
type AuditEvent={id:string;actor_id:string|null;action:string;entity_type:string;entity_id:string|null;result:'success'|'denied'|'failure';request_id:string;occurred_at:string};
type AffectedPage={items:{id:string;status:string;due_date:string;affected_reasons:string[]}[];next_cursor:string|null};
type SecurityActivity={blocked_requests:number;suppressed_events:number;covered_from:string|null;covered_to:string|null};
type AuditPage={items:AuditEvent[];next_cursor:string|null;events_before?:string;security_activity?:SecurityActivity};
type ActorPage={items:{id:string;username:string;active:boolean}[];next_cursor:string|null};
const labels={success:'Éxito',denied:'Denegado',failure:'Fallido'};
const actions:Record<string,string>={
 'auth.login_success':'Inicio de sesión','auth.login_failed':'Intento de acceso fallido','auth.login_locked':'Bloqueo de acceso',
 'auth.logout':'Cierre de sesión','auth.password_changed':'Cambio de contraseña','auth.password_failed':'Contraseña actual no verificada',
 'auth.reset_success':'Recuperación de contraseña','auth.reset_failed':'Recuperación fallida','auth.reauth_success':'Identidad confirmada',
 'auth.reauth_failed':'Confirmación de identidad fallida','auth.reauth_denied':'Confirmación de identidad requerida',
 'auth.csrf_denied':'Solicitud web denegada','auth.transport_denied':'Solicitud desde cliente no permitido',
 'auth.role_denied':'Acceso sin permisos','api.validation_denied':'Datos de solicitud inválidos','api.payload_denied':'Solicitud demasiado grande',
 'users.create':'Creación de cuenta','users.update':'Cambio de cuenta','users.unlock':'Desbloqueo de cuenta','users.reset':'Código de recuperación',
 'model.create':'Registro de modelo','model.update':'Actualización de modelo','unit.create':'Registro de unidad',
 'unit.create.denied':'Registro de unidad denegado','unit.retire.denied':'Baja de unidad denegada','unit.update':'Actualización de unidad',
 'component.create':'Registro de accesorio','component.update':'Actualización de accesorio','customer.create':'Registro de cliente',
 'tariff.create':'Nueva tarifa','ticket.create':'Emisión de ticket','ticket.cancel':'Cancelación de reserva','ticket.deliver':'Entrega de alquiler',
 'ticket.extend':'Prórroga de alquiler','ticket.reassign':'Reasignación de reserva','return.receive':'Recepción de devolución',
 'return.settle':'Liquidación de devolución','payment.reverse':'Compensación de movimiento','audit.list':'Consulta de bitácora',
 'admin.bootstrap':'Alta inicial de administrador','admin.recover':'Recuperación administrativa',
};
const affectedLabels:Record<string,string>={overdue_previous_rental:'Alquiler anterior vencido',pending_inspection:'Pendiente de inspección',unsuitable_physical_state:'Condición física no apta'};
const entityLabels:Record<string,string>={auth:'Acceso',api:'Solicitud',audit:'Bitácora',user:'Cuenta',users:'Cuenta',customer:'Cliente',model:'Modelo',unit:'Unidad',component:'Accesorio',ticket:'Ticket',return:'Devolución',payment:'Movimiento',tariff:'Tarifa'};
const timeLabel=(value:string)=>new Date(value).toLocaleString('es-EC',{timeZone:'America/Guayaquil'});
function AppliedPeriod({filters,dirty,updated}:{filters:string;dirty:boolean;updated:string}){
 const params=new URLSearchParams(filters),from=params.get('from'),to=params.get('to');
 return <div className="notice">
   {from&&to&&<p>Período de los resultados: <strong>{dateLabel(from)} – {dateLabel(to)}</strong> (Ecuador).</p>}
   {updated&&<p>Última consulta: {timeLabel(updated)} (Ecuador).</p>}
   {dirty&&<p role="status">Cambiaste los filtros. Estos resultados son de la consulta anterior; realiza una nueva consulta.</p>}
 </div>;
}
function SecuritySummary({activity}:{activity?:SecurityActivity}){
 return <section aria-labelledby="audit-security-title">
   <h3 id="audit-security-title">Actividad de seguridad agregada</h3>
   {!activity?<p>Resumen de seguridad no disponible en esta versión.</p>:!activity.covered_from||!activity.covered_to?
    <p>No hay cobertura de los contadores nuevos en este período. No equivale a ausencia de intentos o bloqueos.</p>:<>
    <p>Período cubierto: {dateLabel(activity.covered_from)} – {dateLabel(activity.covered_to)}. Resumen del período, independiente de los filtros de eventos; hasta 31 días desde su activación.</p>
    <dl className="grid">
      <div className="notice"><dt>Solicitudes rechazadas por bloqueo activo</dt><dd>{activity.blocked_requests}</dd></div>
      <div className="notice"><dt>Eventos anónimos resumidos, sin registro individual</dt><dd>{activity.suppressed_events}</dd></div>
    </dl>
    <p>Son mínimos observados, no personas ni intentos únicos. Los eventos pueden agruparse con demora; un fallo o apagado abrupto del servidor puede dejar incrementos sin registrar. No se exponen credenciales ni direcciones de origen.</p>
   </>}
 </section>;
}
function message(err:unknown){return err instanceof Error?err.message:'No se pudo completar la consulta.';}

export function DashboardScreen({api,role,onOpenTicket}:{api:ApiClient;role:Role;onOpenTicket?:(id:string)=>void}){
 const online=useOnline();
 const [from,setFrom]=useState(today),[to,setTo]=useState(today);
 const [actor,setActor]=useState(''),[action,setAction]=useState(''),[result,setResult]=useState('');
 const ratesId=useId(),[ratesExpanded,setRatesExpanded]=useState(false);
 const [dashboard,setDashboard]=useState<Dashboard|null>(null),[audit,setAudit]=useState<AuditPage|null>(null);
 const [affected,setAffected]=useState<AffectedPage|null>(null);
 const [actors,setActors]=useState<ActorPage|null>(null);
 const [dashUpdated,setDashUpdated]=useState(''),[auditUpdated,setAuditUpdated]=useState('');
 const [dashFilters,setDashFilters]=useState(''),[auditFilters,setAuditFilters]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
 const lock=useRef(false);
 if(role!=='administrador')return <section className="panel dashboard"><h1>Administración</h1><p role="alert">Acceso reservado al personal administrador.</p></section>;
 const query=(includeAudit:boolean)=>{
   const params=new URLSearchParams({from,to});
   if(includeAudit){if(actor.trim())params.set('actor_id',actor.trim());if(action.trim())params.set('action',action.trim());if(result)params.set('result',result);}
   return params.toString();
 };
 const disabled=busy||!online;
 const ratesOpen=ratesExpanded&&!!dashboard&&dashboard.incidents_by_unit.length>RATE_PREVIEW;
 const dashDirty=!!dashboard&&query(false)!==dashFilters,auditDirty=!!audit&&query(true)!==auditFilters;
 async function load(kind:'dashboard'|'audit',more=false){
   if(lock.current||!navigator.onLine)return;
   lock.current=true;setBusy(true);setError('');setStatus('Consultando...');
   const filters=more?(kind==='dashboard'?dashFilters:auditFilters):query(kind==='audit');
   const next=more?(kind==='dashboard'?dashboard?.next_cursor:audit?.next_cursor):null;
   if(!more){const days=(Date.parse(to)-Date.parse(from))/86400000+1;const max=kind==='dashboard'?366:31;if(!Number.isFinite(days)||days<1||days>max){setError('Selecciona un período válido de hasta '+max+' días. Los resultados anteriores se conservan.');setStatus('Consulta no iniciada: revisa el período.');setBusy(false);lock.current=false;return;}}
   try{
      if(kind==='dashboard'){
        const data=await api.request<Dashboard>('/dashboard?'+filters+(next?'&cursor='+encodeURIComponent(next):''));
        setDashboard(prev=>more&&prev?{...data,incidents_by_unit:[...prev.incidents_by_unit,...data.incidents_by_unit]}:data);setDashFilters(filters);setDashUpdated(new Date().toISOString());setRatesExpanded(more);
      }else{
        const data=await api.request<AuditPage>('/audit?'+filters+(next?'&cursor='+encodeURIComponent(next):''));
        setAudit(prev=>more&&prev?{...data,items:[...prev.items,...data.items]}:data);setAuditFilters(filters);setAuditUpdated(new Date().toISOString());
      }
      setStatus('Consulta completada.');
   }catch(e){
     if(kind==='audit'&&more&&e instanceof ApiError&&e.status===422){
       setAudit(prev=>prev?{...prev,next_cursor:null}:prev);
       setError('La continuación ya no es válida. Selecciona Consultar bitácora para empezar una nueva consulta.');
     }else{setError(message(e));}
     setStatus('No se pudo completar la consulta. Los resultados anteriores pueden estar desactualizados.');
   }
   finally{setBusy(false);lock.current=false;}
 }
 async function loadAffected(more=false){
    if(lock.current||!navigator.onLine)return;
    lock.current=true;setBusy(true);setError('');setStatus('Consultando reservas afectadas...');
    try{const data=await api.request<AffectedPage>('/tickets?affected=true'+(more&&affected?.next_cursor?'&cursor='+encodeURIComponent(affected.next_cursor):''));setAffected(prev=>more&&prev?{...data,items:[...prev.items,...data.items]}:data);setStatus('Consulta completada.');}
    catch(e){setError(message(e));setStatus('No se pudo completar la consulta. Los resultados anteriores pueden estar desactualizados.');}
    finally{setBusy(false);lock.current=false;}
 }
 async function loadActors(more=false){
   if(lock.current||!navigator.onLine)return;
   lock.current=true;setBusy(true);setError('');setStatus('Consultando directorio de cuentas…');
   try{
     const data=await api.request<ActorPage>('/users?limit=100'+(more&&actors?.next_cursor?'&cursor='+encodeURIComponent(actors.next_cursor):''));
     setActors(prev=>more&&prev?{...data,items:[...prev.items,...data.items]}:data);
     setStatus('Directorio de cuentas disponible.');
   }catch(e){setError(message(e));setStatus('No se pudo consultar el directorio.');}
   finally{setBusy(false);lock.current=false;}
 }
 const isUnverifiedTarget=(event:AuditEvent)=>event.action==='auth.login_failed'||event.action==='auth.login_locked';
 const actorName=(id:string|null)=>id===null?'Sistema / no identificado':actors?.items.find(u=>u.id===id)?.username??'Cuenta (nombre no cargado)';
 function onDashboard(e:FormEvent){e.preventDefault();void load('dashboard');}
 function onAudit(e:FormEvent){e.preventDefault();void load('audit');}
 return <section className="panel dashboard">
   <h1>Tablero y auditoría</h1>
   <p>Indicadores de operación y movimientos netos. Los depósitos reembolsables no son ingresos.</p>
   {!online&&<p className="notice" role="status">Sin conexión. Los resultados anteriores pueden estar desactualizados.</p>}
   <form onSubmit={onDashboard}>
     <fieldset disabled={disabled}><legend>Período de consulta (Ecuador)</legend><div className="grid">
       <DateField label="Desde" required value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)}/>
       <DateField label="Hasta" required value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/>
     </div><p>Indicadores: hasta 366 días; bitácora: hasta 31 días.</p>
     <button type="submit">Consultar indicadores</button></fieldset>
   </form>
   <p role="status" aria-live="polite">{status}</p>{error&&<p role="alert" className="error">{error}</p>}
   {dashboard&&<section aria-labelledby="kpis"><h2 id="kpis">Indicadores del período</h2><AppliedPeriod filters={dashFilters} dirty={dashDirty} updated={dashUpdated}/>
     <dl className="grid"><div className="notice"><dt>Unidades alquiladas ahora</dt><dd>{dashboard.rented}</dd></div>
      <div className="notice"><dt>Alquileres vencidos</dt><dd>{dashboard.overdue}</dd></div>
      <div className="notice"><dt>En lavandería</dt><dd>{dashboard.laundry}</dd></div>
      <div className="notice"><dt>En reparación</dt><dd>{dashboard.repair}</dd></div>
      <div className="notice"><dt>Ingreso neto de alquiler</dt><dd>{dollars(dashboard.rental_income)}</dd></div>
      <div className="notice"><dt>Garantías retenidas netas</dt><dd>{dollars(dashboard.retained)}</dd></div></dl>
     {(dashboard.overdue>0||dashboard.repair+dashboard.laundry>0)&&<section className="notice" aria-label="Avisos operativos">
      <h3>Seguimiento de hoy</h3>
      {dashboard.overdue>0&&<p>{dashboard.overdue===1?'1 alquiler vencido':dashboard.overdue+' alquileres vencidos'} · Revisa las entregas pendientes en Tickets.</p>}
      {dashboard.repair+dashboard.laundry>0&&<p>{dashboard.repair+dashboard.laundry===1?'1 unidad':(dashboard.repair+dashboard.laundry)+' unidades'} en mantenimiento · Consulta su estado en Inventario.</p>}
     </section>}
     <h3>Tasa de incidencias por unidad</h3>
     {dashboard.incidents_by_unit.length?<RateRows rows={dashboard.incidents_by_unit.slice(0,RATE_PREVIEW)} label="Resumen de tasas por unidad"/>:<p>No hay unidades en la consulta.</p>}
     {(dashboard.incidents_by_unit.length>RATE_PREVIEW||dashboard.next_cursor)&&<div className="rate-actions">
       <span className="sr-only" role="status">{ratesOpen?dashboard.incidents_by_unit.length:Math.min(RATE_PREVIEW,dashboard.incidents_by_unit.length)} de {dashboard.incidents_by_unit.length} unidades cargadas.</span>
       <button className="secondary text-action disclosure-action" type="button" aria-label={ratesOpen?'Ver menos unidades':'Ver más unidades'}
        aria-expanded={ratesOpen} aria-controls={ratesId}
        disabled={!ratesOpen&&dashboard.incidents_by_unit.length<=RATE_PREVIEW&&(disabled||dashDirty)}
        onClick={()=>ratesOpen?setRatesExpanded(false):dashboard.incidents_by_unit.length>RATE_PREVIEW?setRatesExpanded(true):void load('dashboard',true)}>
        {ratesOpen?'Ver menos':'Ver más'}<ChevronDown aria-hidden="true"/>
       </button>
     </div>}
     <div id={ratesId} className="motion-tab" hidden={!ratesOpen}>{ratesOpen&&<>
       <RateRows rows={dashboard.incidents_by_unit.slice(RATE_PREVIEW)} label="Tasas adicionales por unidad"/>
       {dashboard.next_cursor&&<button className="secondary text-action" disabled={disabled||dashDirty} type="button" aria-label="Ver más unidades del servidor" onClick={()=>void load('dashboard',true)}>Ver más <ChevronDown aria-hidden="true"/></button>}
     </>}</div>
   </section>}
   <section aria-labelledby="affected-title"><h2 id="affected-title">Reservas afectadas</h2>
   <p>Consulta las reservas con restricciones y abre el ticket en Tickets para revisar alternativas.</p>
   <button type="button" disabled={disabled} onClick={()=>void loadAffected()}>Consultar reservas afectadas</button>
   {affected&&(affected.items.length?<ul>{affected.items.map(t=><li className="notice" key={t.id}>Ticket {t.id.slice(0,8)} · retorno {dateLabel(t.due_date)}<ul>{t.affected_reasons.map(reason=><li key={reason}>{affectedLabels[reason]??'Revisar disponibilidad'}</li>)}</ul>{onOpenTicket&&<button type="button" disabled={disabled} onClick={()=>onOpenTicket(t.id)} aria-label={'Abrir ticket '+t.id.slice(0,8)}>Abrir ticket</button>}</li>)}</ul>:<p>No hay reservas afectadas.</p>)}
   {affected?.next_cursor&&<button className="secondary text-action" disabled={disabled} type="button" onClick={()=>void loadAffected(true)}>Cargar más reservas</button>}
   </section>
   <section aria-labelledby="audit-title"><h2 id="audit-title">Bitácora de auditoría</h2>
   <p>Solo lectura. Los resultados no contienen credenciales ni datos de formularios. El resumen agregado también contabiliza eventos omitidos por los límites de protección. Al filtrar por actor, los fallos de acceso pueden identificar la cuenta objetivo, no una identidad verificada.</p>
   <form onSubmit={onAudit}><fieldset disabled={disabled}><legend>Filtros de auditoría</legend>
    <div className="grid"><label className="field">Actor (opcional)<select value={actor} onChange={e=>setActor(e.target.value)}><option value="">Todos</option>
     {actors?.items.map(u=><option key={u.id} value={u.id}>{u.username}{u.active?'':' (inactiva)'}</option>)}
     {actor&&!actors?.items.some(u=>u.id===actor)&&<option value={actor}>Cuenta por identificador</option>}</select></label>
     <label className="field">Evento (opcional)<select value={action} onChange={e=>setAction(e.target.value)}><option value="">Todos</option>
       {Object.entries(actions).map(([code,label])=><option key={code} value={code}>{label}</option>)}
       {action&&!Object.hasOwn(actions,action)&&<option value={action}>Otro evento por código</option>}</select></label>
     <label className="field">Resultado<select value={result} onChange={e=>setResult(e.target.value)}><option value="">Todos</option><option value="success">Éxito</option><option value="denied">Denegado</option><option value="failure">Fallido</option></select></label></div>
    <div className="actions"><button type="button" className="secondary text-action" onClick={()=>void loadActors()}>Cargar actores por nombre</button>
     {actors?.next_cursor&&<button type="button" className="secondary text-action" onClick={()=>void loadActors(true)}>Cargar más actores</button>}
    </div>
    <details><summary>Filtros técnicos opcionales</summary>
      <div className="grid">
       <label className="field">Identificador de actor (UUID)<input value={actor} onChange={e=>setActor(e.target.value)} pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}"/></label>
       <label className="field">Código de evento<input maxLength={80} value={action} onChange={e=>setAction(e.target.value)}/></label>
      </div>
    </details>
    <button type="submit">Consultar bitácora</button>
   </fieldset></form>
   {audit&&<>
     <AppliedPeriod filters={auditFilters} dirty={auditDirty} updated={auditUpdated}/>
     {audit.events_before&&<p>Eventos registrados antes de {timeLabel(audit.events_before)} (Ecuador), del más reciente al más antiguo. Consulta nuevamente para ver eventos nuevos o transacciones confirmadas con demora; los contadores de seguridad se actualizan en cada página.</p>}
     <SecuritySummary activity={audit.security_activity}/>
     {audit.items.length?<ul>{audit.items.map(event=><li key={event.id} className="notice"><h3>{actions[event.action]??'Otro evento registrado'} · {labels[event.result]}</h3>
     <dl><dt>Fecha y hora (Ecuador)</dt><dd><time dateTime={event.occurred_at}>{timeLabel(event.occurred_at)}</time></dd><dt>{isUnverifiedTarget(event)?'Cuenta objetivo (identidad no verificada)':'Actor'}</dt><dd>{isUnverifiedTarget(event)&&!event.actor_id?'Cuenta no identificada':actorName(event.actor_id)}</dd><dt>Entidad</dt><dd>{entityLabels[event.entity_type]??'Registro'}</dd></dl>
     <details><summary>Datos técnicos</summary><dl><dt>Código de evento</dt><dd>{event.action}</dd><dt>{isUnverifiedTarget(event)?'Identificador de cuenta objetivo':'Identificador de actor'}</dt><dd>{event.actor_id??'No identificado'}</dd><dt>Entidad</dt><dd>{event.entity_type} {event.entity_id??''}</dd><dt>Identificador de solicitud</dt><dd>{event.request_id}</dd></dl></details></li>)}</ul>:<p>No hay eventos individuales para estos filtros.</p>}
     {audit.next_cursor&&<button className="secondary text-action" disabled={disabled||auditDirty} type="button" onClick={()=>void load('audit',true)}>Cargar más eventos</button>}
   </>}
   </section>
 </section>;
}
