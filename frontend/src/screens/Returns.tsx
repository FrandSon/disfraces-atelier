import {useRef,useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import type {ApiClient,Role} from '../api';
import {useOnline,businessDateLabel,dollars} from './catalogShared';

type Condition='bueno'|'manchado'|'danado'|'faltante';
type Physical='disponible'|'en_lavanderia'|'en_reparacion'|'danado'|'dado_de_baja';
type Unit={unit_id:string;price:string;deposit:string;tariff_version_id:string};
type Component={id:string;component_id:string;unit_id:string;name:string;delivered_qty:number;condition_out:Condition;replacement_cost:string};
type Term={id:string;component_id:string;unit_id:string;name:string;expected_qty:number;replacement_cost:string};
type Payment={id:string;kind:string;amount:string;receipt_reference:string;reversal_of:string|null};
type Ticket={id:string;status:string;version:number;pickup_date:string;due_date:string;units:Unit[];component_terms:Term[];components:Component[];payments:Payment[];payments_next_cursor:string|null;return_id:string|null;settlement_id:string|null;deposit:string};
type TicketPage={items:{id:string;status:string;due_date:string;customer_name?:string}[];next_cursor:string|null};
type Item={ticket_component_id:string;qty:number;condition:Condition};
type Incident={unit_id:string;kind:'cleaning'|'repair';detail:string;ticket_component_id?:string};
type Disposition={unit_id:string;physical_state:Physical|'';reason:string};
type DraftItem=Omit<Item,'qty'>&{qty:number|''};
type Charge={unit_id:string;ticket_component_id:string|null;kind:string;amount:string;detail:string};
type ReturnResult={return_id:string;ticket_id:string;version:number;charges:Charge[];retained:string;refund:string;outstanding:string};
type ReturnDetail=ReturnResult&{status:'en_inspeccion'|'liquidado';settlement:{id:string;retained:string;refunded:string;outstanding:string}|null;inspections:Item[]};
type Operation={status:'completed';resource_id:string;return_id:string|null};
type Intent={key:string;path:string;operation:'receiveReturn'|'settleReturn'|'reversePayment';body:unknown;reauthPurpose?:string;confirmed?:boolean};
const uuidPattern='[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}';
const conditionLabels:Record<Condition,string>={bueno:'Buena',manchado:'Manchada',danado:'Dañada',faltante:'Faltante'};
const physicalLabels:Record<Physical,string>={disponible:'Disponible',en_lavanderia:'Lavandería',en_reparacion:'Reparación',danado:'Dañada',dado_de_baja:'Baja definitiva'};
const kindLabels:Record<string,string>={late:'Mora',cleaning:'Limpieza especial',repair:'Reparación',missing:'Faltantes',advance:'Anticipo',rent:'Alquiler',deposit_received:'Garantía recibida',deposit_refunded:'Garantía devuelta',deposit_retained:'Garantía retenida',reversal:'Compensación'};
const statusLabels:Record<string,string>={reservado:'Reservado',alquilado:'Alquilado',en_inspeccion:'En inspección',liquidado:'Liquidado',cancelado:'Cancelado',expirado:'Expirado'};
const receiptPattern='[A-Za-z0-9][A-Za-z0-9._\\/\\-]{0,63}';
function errorInfo(e:unknown){const error=e as {status?:number;code?:string;message?:string;fields?:{field:string;code:string}[]};return {status:error?.status,code:error?.code,message:error?.message??'No se pudo completar la operación.',fields:error?.fields??[]};}

export function ReturnsScreen({api,role,initialTicketId,entryRequest}:{api:ApiClient;role:Role;initialTicketId?:string;entryRequest?:{ticketId:string}}){
 const requestedTicketId=entryRequest?.ticketId??initialTicketId;
 const [id,setId]=useState(requestedTicketId??''),[ticket,setTicket]=useState<Ticket|null>(null),[detail,setDetail]=useState<ReturnDetail|null>(null);
 const [tickets,setTickets]=useState<TicketPage|null>(null),[filter,setFilter]=useState('alquilado'),[loadedFilter,setLoadedFilter]=useState('alquilado');
 const online=useOnline();
 const [unitLabels,setUnitLabels]=useState<Record<string,string>>({});
 const unitCache=useRef<{ticketId:string;ids:string[];labels:Record<string,string>}|null>(null);
 const unitLabel=(unitId:string)=>unitLabels[unitId]?'SKU '+unitLabels[unitId]:'Identificador técnico '+unitId;
 const [reviewed,setReviewed]=useState(false),[decisions,setDecisions]=useState<Record<string,string>>({});
 const [items,setItems]=useState<DraftItem[]>([]),[incidents,setIncidents]=useState<Incident[]>([]),[dispositions,setDispositions]=useState<Disposition[]>([]);
 const [receipt,setReceipt]=useState(''),[confirmed,setConfirmed]=useState(false);
 const [payment,setPayment]=useState<Payment|null>(null),[reason,setReason]=useState(''),[reverseRef,setReverseRef]=useState(''),[replacement,setReplacement]=useState(''),[reverseConfirm,setReverseConfirm]=useState(false);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState(''),[fields,setFields]=useState<{field:string;code:string}[]>([]);
 const [pending,setPending]=useState<Intent|null>(null);
 const lock=useRef(false);
 const errRef=useRef<HTMLDivElement>(null),detailHeading=useRef<HTMLHeadingElement>(null);
 const focusAfterRead=useRef(false);
 const [candidate,setCandidate]=useState<string|null>(null);
 const draft=!!ticket&&(reviewed||Object.keys(decisions).length>0||incidents.length>0||items.some(i=>{const c=ticket.components.find(part=>part.id===i.ticket_component_id);return !!c&&(i.qty!==c.delivered_qty||i.condition!==c.condition_out)})||dispositions.some(d=>d.physical_state||d.reason)||!!receipt||confirmed||!!payment&&(!!reason||!!reverseRef||!!replacement||reverseConfirm));
 useEffect(()=>{
   if(requestedTicketId&&!lock.current&&!pending){
    if(draft){setCandidate(ticket?.id===requestedTicketId?null:requestedTicketId);return}
    setId(requestedTicketId);setTicket(null);setDetail(null);setUnitLabels({});unitCache.current=null;setCandidate(null);
   }
 },[requestedTicketId,entryRequest]);
 useEffect(()=>{if(focusAfterRead.current&&ticket){focusAfterRead.current=false;if(!detailHeading.current?.closest('[hidden]'))detailHeading.current?.focus()}},[ticket]);
 function enter(){if(lock.current||!navigator.onLine)return false;lock.current=true;setBusy(true);setError('');setFields([]);return true;}
 function leave(){setBusy(false);lock.current=false;}
 function fail(e:unknown){const x=errorInfo(e);setError(x.message);setFields(x.fields);setNotice('');setTimeout(()=>errRef.current?.focus(),0);}
 async function loadTicket(ticketId:string,reset=true){
   const t=await api.request<Ticket>('/tickets/'+encodeURIComponent(ticketId));
   const d=t.return_id?await api.request<ReturnDetail>('/returns/'+encodeURIComponent(t.return_id)):null;
   const ids=[...new Set(t.units.map(u=>u.unit_id))].sort();
   let labels:Record<string,string>={};
   if(unitCache.current?.ticketId===t.id&&unitCache.current.ids.join(',')===ids.join(',')){
     labels=unitCache.current.labels;
   }else{
     // Consult only the units in this ticket. Bound concurrency and tolerate
     // individual missing records; SKU is a presentation aid, never authority.
     for(let i=0;i<ids.length&&navigator.onLine;i+=5){
       const group=ids.slice(i,i+5);
       const resolved=await Promise.allSettled(group.map(unitId=>api.request<{id:string;sku:string}>('/units/'+encodeURIComponent(unitId))));
       resolved.forEach((r,index)=>{const uid=group[index];if(r.status==='fulfilled'&&uid&&r.value?.id===uid&&typeof r.value.sku==='string'&&r.value.sku)labels[uid]=r.value.sku;});
     }
     unitCache.current={ticketId:t.id,ids,labels};
   }
   setUnitLabels(labels);setTicket(t);setDetail(d);setId(t.id);
   if(reset){setReviewed(false);setDecisions({});setItems(t.components.map(c=>({ticket_component_id:c.id,qty:c.delivered_qty,condition:c.condition_out})));setIncidents([]);setDispositions(t.units.map(u=>({unit_id:u.unit_id,physical_state:'',reason:''})));setReceipt('');setConfirmed(false);setPayment(null);setReverseConfirm(false);}
 }
 async function search(ticketId:string,discard=false){
   if(pending)return;
   if(draft&&!discard){setCandidate(ticketId);return}
   if(!enter())return;
   try{focusAfterRead.current=true;await loadTicket(ticketId);setCandidate(null);setNotice('Ticket recuperado.');}
   catch(e){focusAfterRead.current=false;setCandidate(null);fail(e);}
   finally{leave();}
 }
 async function list(more=false){
   if(!enter())return;
   const f=more?loadedFilter:filter;
   try{const data=await api.request<TicketPage>('/tickets?status='+encodeURIComponent(f)+(more&&tickets?.next_cursor?'&cursor='+encodeURIComponent(tickets.next_cursor):''));setTickets(prev=>more&&prev?{...data,items:[...prev.items,...data.items]}:data);setLoadedFilter(f);setNotice('Consulta completada.');}
   catch(e){fail(e);}finally{leave();}
 }
 async function paymentsMore(){
   if(!ticket?.payments_next_cursor||!enter())return;
   try{const next=await api.request<Ticket>('/tickets/'+ticket.id+'?payments_cursor='+encodeURIComponent(ticket.payments_next_cursor));setTicket({...ticket,payments:[...ticket.payments,...next.payments],payments_next_cursor:next.payments_next_cursor});}
   catch(e){fail(e);}finally{leave();}
 }
 async function reloadAfter(successNotice:string,intent:Intent){
   const tid=ticket?.id??id;
   setNotice(successNotice);
   try{await loadTicket(tid);setPending(null);}catch(e){setPending({...intent,confirmed:true});fail(e);setNotice(successNotice+' Vuelve a consultar el resultado para recuperar el detalle sin repetir el cobro.');}
 }
 async function send(intent:Intent){
   try{await api.request<unknown>(intent.path,{method:'POST',body:intent.body,idempotencyKey:intent.key,...(intent.reauthPurpose?{reauthPurpose:intent.reauthPurpose}:{})});await reloadAfter('Operación confirmada por el servidor.',intent);}
   catch(e){const x=errorInfo(e);if(x.code==='idempotency_conflict'||(x.code!=='cancelled'&&x.code!=='offline'&&(!x.status||x.status>=500))||pending!==null){setPending(intent);setNotice('No se recibió confirmación. Consulta el resultado antes de volver a intentar.');setError('No se pudo confirmar el resultado.');}else{setPending(null);fail(e);}}
 }
 async function execute(intent:Omit<Intent,'key'>){if(!enter())return;try{await send({...intent,key:crypto.randomUUID()});}finally{leave();}}
 async function recover(retry:boolean){
   if(!pending||!enter())return;
   try{
     await api.request<Operation>('/operations/'+pending.key+'?operation='+pending.operation);
     await reloadAfter('El servidor confirmó que la operación ya se completó.',pending);
   }catch(e){const x=errorInfo(e);if(x.status===404){if(pending.confirmed){setNotice('La operación fue confirmada. No se repetirá; consulta el registro con el administrador.');}else if(retry)await send(pending);else setNotice('Todavía no hay un resultado confirmado. Puedes reintentar con la misma clave y datos.');}else{setNotice('No se pudo consultar la operación. Conserva la intención y vuelve a consultar.');setError(x.message);}}
   finally{leave();}
 }
 function localError(field:string,message:string){setFields([{field,code:message}]);setError(message);setNotice('');setTimeout(()=>errRef.current?.focus(),0);}
 function relatedIncident(item:DraftItem,incident:Incident){
   const part=ticket?.components.find(c=>c.id===item.ticket_component_id);
   const kind=item.condition==='danado'?'repair':item.condition==='manchado'?'cleaning':null;
   return !!part&&incident.unit_id===part.unit_id&&incident.kind===kind&&(!incident.ticket_component_id||incident.ticket_component_id===part.id);
 }
 function invalidateDecisions(affected:Incident[]){
   setDecisions(old=>{const next={...old};for(const item of items)if(affected.some(incident=>relatedIncident(item,incident)))delete next[item.ticket_component_id];return next;});
 }
 function updateIncident(i:number,patch:Partial<Incident>,fieldNames:string[]){
   const old=incidents[i];if(!old)return;const next={...old,...patch};invalidateDecisions([old,next]);
   setIncidents(all=>all.map((x,n)=>n===i?next:x));clearFields(fieldNames.map(name=>'incidents.'+i+'.'+name));
 }
 function removeIncident(i:number){
   const old=incidents[i];if(!old)return;invalidateDecisions([old]);setIncidents(all=>all.filter((_,n)=>n!==i));
   // El índice de cada fila posterior puede cambiar: eliminar errores de índices anteriores.
   clearFields(fields.filter(f=>f.field.startsWith('incidents.')).map(f=>f.field));
 }
 function hasShortage(){return items.some((item,i)=>item.qty!==''&&item.qty<(ticket?.components[i]?.delivered_qty??0));}
 function receive(e:FormEvent){
   e.preventDefault();if(!ticket||!online)return;
   for(const [i,item] of items.entries()){
     const part=ticket.components.find(c=>c.id===item.ticket_component_id);
     if(!part||item.qty===''||!Number.isInteger(item.qty)||item.qty<0||item.qty>part.delivered_qty){localError('items.'+i+'.qty','Indica una cantidad entera entre 0 y la cantidad entregada.');return;}
     if(item.condition==='faltante'&&item.qty!==0){localError('items.'+i+'.condition','La condición faltante exige cantidad devuelta 0.');return;}
     if(item.qty>0&&['danado','manchado'].includes(item.condition)){
       const decision=decisions[item.ticket_component_id];
       const matching=incidents.some(incident=>relatedIncident(item,incident));
       if(decision==='no-charge'&&matching){localError('items.'+i+'.decision','La decisión de no aplicar cargo contradice una incidencia de la pieza o de la unidad completa. Corrige la incidencia o confirma la decisión de cargo.');return;}
       if(!decision||(decision==='incident'&&!matching)){localError('items.'+i+'.decision','Decide si corresponde registrar la incidencia o no aplicar ese cargo.');return;}
     }
   }
   if(hasShortage()&&!reviewed){localError('receive-review','Revisa y confirma las cantidades faltantes antes de continuar.');return;}
   const seen=new Set<string>();
   for(const [i,incident] of incidents.entries()){
     const key=incident.unit_id+':'+incident.kind;
     if(seen.has(key)){localError('incidents.'+i+'.kind','Registra una sola incidencia de cada tipo por unidad.');return;}seen.add(key);
   }
   void execute({path:'/tickets/'+ticket.id+'/return',operation:'receiveReturn',body:{version:ticket.version,items,incidents}});
 }
 function settle(e:FormEvent){e.preventDefault();if(!detail||!confirmed||!online)return;const i=dispositions.findIndex(d=>!d.physical_state);if(i!==-1){localError('dispositions.'+i+'.physical_state','Selecciona expresamente el estado final de cada unidad.');return;}const retire=dispositions.some(d=>d.physical_state==='dado_de_baja');void execute({path:'/returns/'+detail.return_id+'/settle',operation:'settleReturn',body:{version:detail.version,confirmed:true,dispositions,...(receipt?{reference:receipt}:{})},...(retire?{reauthPurpose:'settleReturn'}:{})});}
 function reverse(e:FormEvent){e.preventDefault();if(!payment||!reverseConfirm||!online)return;void execute({path:'/payments/'+payment.id+'/reverse',operation:'reversePayment',reauthPurpose:'reversePayment',body:{reason,reference:reverseRef,...(replacement?{replacement_receipt_reference:replacement}:{})}});}
 const disabled=busy||pending!==null||!online;
 function invalid(name:string){return fields.some(f=>f.field===name);}
 function fieldState(name:string){return invalid(name)?{'aria-invalid':true as const,'aria-describedby':'return-form-errors'}:{};}
 function clearFields(names:string[]){if(fields.some(f=>names.includes(f.field))){setFields(old=>old.filter(f=>!names.includes(f.field)));if(fields.every(f=>names.includes(f.field)))setError('');}}
 function clearField(name:string){clearFields([name]);}
 const readableField=(name:string)=>{const parts=name.split('.');const field=parts.at(-1)??'';const index=Number(parts[1]);const labels:Record<string,string>={qty:'Cantidad devuelta',condition:'Condición',decision:'Decisión de incidencia',kind:'Tipo de incidencia',detail:'Detalle',physical_state:'Estado final',reason:'Motivo',reference:'Referencia',unit_id:'Unidad',ticket_component_id:'Pieza',replacement_receipt_reference:'Referencia de reemplazo'};const prefix=parts.length===3&&!Number.isNaN(index)?(parts[0]==='items'?'Pieza ':parts[0]==='incidents'?'Incidencia ':'Unidad ')+(index+1)+': ':'';return prefix+(labels[field]??'Datos de la solicitud');};
 return <section className="panel returns">
 <h1>Devoluciones y liquidaciones</h1>{!online&&<p role="status">Sin conexión. Los cambios están bloqueados hasta recuperar la conexión.</p>}<p>Busca por estado o introduce el identificador del ticket.</p>
 <div className="return-search"><form onSubmit={e=>{e.preventDefault();void list();}}><fieldset disabled={disabled}><legend>Consultar por estado</legend><label className="field">Estado del ticket<select value={filter} onChange={e=>setFilter(e.target.value)}>{Object.entries(statusLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><button type="submit">Buscar tickets</button></fieldset></form>
 <form onSubmit={e=>{e.preventDefault();void search(id);}}><fieldset disabled={disabled}><legend>Con identificador</legend>
 <label className="field">Identificador del ticket<input required pattern={uuidPattern} value={id} onChange={e=>setId(e.target.value)}/></label><button className="secondary" type="submit">Consultar ticket</button></fieldset></form></div>
 {tickets&&<h2>Resultados · {statusLabels[loadedFilter]}</h2>}
 {tickets&&(tickets.items.length?<ul className="return-results">{tickets.items.map(t=><li key={t.id}><button type="button" className="secondary" disabled={disabled} onClick={()=>void search(t.id)}>Abrir ticket {t.id.slice(0,8)}{t.customer_name&&' · '+t.customer_name} · {statusLabels[t.status]} · retorno {businessDateLabel(t.due_date)}</button></li>)}</ul>:<p>No se encontraron tickets.</p>)}{tickets?.next_cursor&&<button className="secondary text-action" type="button" disabled={disabled} onClick={()=>void list(true)}>Cargar más tickets</button>}
 {candidate&&<section className="notice" role="alert" aria-label="Cambios sin guardar"><h2>Hay cambios de devolución sin guardar</h2><p>Conserva la inspección actual o confirma la consulta del otro ticket. Si la consulta falla, el borrador actual se conserva.</p><div className="actions"><button type="button" onClick={()=>setCandidate(null)}>Seguir revisando este ticket</button><button type="button" disabled={disabled} className="secondary" onClick={()=>void search(candidate,true)}>Descartar y consultar ticket</button></div></section>}
 <p role="status" aria-live="polite">{busy?'Procesando solicitud…':notice}</p>
 {error&&<div id="return-form-errors" ref={errRef} tabIndex={-1} role="alert" className="error"><p>{error}</p>{fields.length>0&&<ul>{fields.map((f,i)=><li key={i}>{readableField(f.field)}: revisa el valor indicado.</li>)}</ul>}</div>}
 {pending&&<section className="notice" aria-label="Operación pendiente de verificar"><p>No realices un nuevo cobro mientras esta operación esté pendiente.</p><div className="actions"><button type="button" disabled={busy||!online} onClick={()=>void recover(false)}>Consultar resultado</button><button type="button" disabled={busy||!online} onClick={()=>void recover(true)}>Consultar y reintentar operación original</button></div></section>}
 {ticket&&<section aria-labelledby="ticket-detail"><div className="return-facts"><h2 ref={detailHeading} tabIndex={-1} id="ticket-detail">Ticket {ticket.id.slice(0,8)}</h2><details><summary>Identificador completo</summary><p>Ticket {ticket.id}</p></details><p>Estado: {statusLabels[ticket.status]??ticket.status}</p><p>Salida: {businessDateLabel(ticket.pickup_date)} · Retorno pactado: {businessDateLabel(ticket.due_date)}</p><p>Garantía pactada: {dollars(ticket.deposit)}</p>
 <h3>Términos de piezas pactados</h3>{ticket.component_terms.length?<ul>{ticket.component_terms.map(t=><li key={t.id}>{t.name} · {unitLabel(t.unit_id)} · {t.expected_qty} piezas · reposición {dollars(t.replacement_cost)}</li>)}</ul>:<p>No hay piezas pactadas.</p>}
 <h3>Piezas entregadas</h3>{ticket.components.length?<ul>{ticket.components.map(c=><li key={c.id}>{c.name} · {unitLabel(c.unit_id)} · {c.delivered_qty} entregadas · {conditionLabels[c.condition_out]} · reposición {dollars(c.replacement_cost)}</li>)}</ul>:<p>Sin piezas registradas.</p>}
 </div>{ticket.status==='alquilado'&&<form onSubmit={receive}><fieldset disabled={disabled}><legend>Inspeccionar la devolución completa</legend>
 <p>La limpieza y reparación se cobran una vez por unidad y tipo; los faltantes se calculan por pieza.</p>
 {ticket.components.map(c=>{const i=items.findIndex(item=>item.ticket_component_id===c.id);const item=items[i];if(!item)return null;return <fieldset key={c.id}><legend>{c.name} · {unitLabel(c.unit_id)}</legend><p>Entregadas: {c.delivered_qty}{item.qty!==''&&item.qty<c.delivered_qty?" · Faltan: "+(c.delivered_qty-item.qty):""}</p><label className="field">Cantidad devuelta<input {...fieldState("items."+i+".qty")} type="number" min={0} max={c.delivered_qty} step={1} value={item.qty} required onChange={e=>{const qty=e.target.value===''?'':Number(e.target.value);setItems(old=>old.map((x,n)=>n===i?{...x,qty}:x));setReviewed(false);setDecisions(old=>({...old,[c.id]:''}));clearField('items.'+i+'.qty');}}/></label><label className="field">Condición de la pieza<select {...fieldState("items."+i+".condition")} value={item.condition} onChange={e=>{const condition=e.target.value as Condition;setItems(old=>old.map((x,n)=>n===i?{...x,condition}:x));setReviewed(false);setDecisions(old=>({...old,[c.id]:''}));clearField('items.'+i+'.condition');}}>{Object.entries(conditionLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>{item.qty!==''&&item.qty>0&&['danado','manchado'].includes(item.condition)&&<><label className="field">Decisión de incidencia<select {...fieldState("items."+i+".decision")} required value={decisions[c.id]??''} onChange={e=>{setDecisions(old=>({...old,[c.id]:e.target.value}));clearField('items.'+i+'.decision');}}><option value="">Selecciona una decisión</option><option value="incident">Registrar incidencia de {item.condition==='danado'?'reparación':'limpieza especial'}</option><option value="no-charge">No aplicar cargo por esta condición</option></select></label><p>Si corresponde un cargo, añade la incidencia de la pieza o de la unidad completa abajo y confirma de nuevo la decisión. No se registra automáticamente. Otra pieza puede justificar un cargo aunque esta no lo requiera.</p></>}</fieldset>;})}
 {hasShortage()&&<div className="notice"><p>Revisa las cantidades faltantes. El servidor calculará el cargo de reposición según el contrato.</p><label className="field"><input type="checkbox" {...fieldState("receive-review")} required checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/> Confirmo las cantidades faltantes indicadas.</label></div>}<p>Faltantes y mora se calculan automáticamente. Añade únicamente limpieza o reparación si corresponde.</p>
 {incidents.map((incident,i)=><fieldset key={i}><legend>Incidencia {i+1}</legend><label className="field">Unidad<select {...fieldState("incidents."+i+".unit_id")} required value={incident.unit_id} onChange={e=>updateIncident(i,{unit_id:e.target.value,ticket_component_id:undefined},["unit_id","ticket_component_id"])}>{ticket.units.map(u=><option key={u.unit_id} value={u.unit_id}>{unitLabel(u.unit_id)}</option>)}</select></label><label className="field">Pieza (opcional)<select {...fieldState("incidents."+i+".ticket_component_id")} value={incident.ticket_component_id??''} onChange={e=>updateIncident(i,{ticket_component_id:e.target.value||undefined},["ticket_component_id"])}><option value="">Unidad completa</option>{ticket.components.filter(c=>c.unit_id===incident.unit_id).map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label><label className="field">Tipo<select {...fieldState("incidents."+i+".kind")} value={incident.kind} onChange={e=>updateIncident(i,{kind:e.target.value as Incident["kind"]},["kind"])}><option value="cleaning">Limpieza especial</option><option value="repair">Reparación</option></select></label><label className="field">Detalle (sin datos personales)<textarea {...fieldState("incidents."+i+".detail")} required minLength={3} maxLength={500} value={incident.detail} onChange={e=>updateIncident(i,{detail:e.target.value},["detail"])}/></label><button className="secondary text-action" type="button" onClick={()=>removeIncident(i)}>Eliminar incidencia {i+1}</button></fieldset>)}
 <div className="actions"><button className="secondary" type="button" disabled={incidents.length>=500||!ticket.units[0]} onClick={()=>{const u=ticket.units[0];if(u){const incident:Incident={unit_id:u.unit_id,kind:'cleaning',detail:''};invalidateDecisions([incident]);setIncidents(old=>[...old,incident]);}}}>Añadir incidencia</button><button type="submit">Registrar recepción</button></div></fieldset></form>}
 {detail&&<section aria-labelledby="return-details"><h3 id="return-details">Devolución registrada</h3><h4>Inspección de piezas</h4><ul>{detail.inspections.map(i=><li key={i.ticket_component_id}>{ticket.components.find(c=>c.id===i.ticket_component_id)?.name??i.ticket_component_id}: {i.qty} devueltas, {conditionLabels[i.condition]}</li>)}</ul>
 <h4>Detalle de cargos calculados por el servidor</h4>{detail.charges.length?<ul>{detail.charges.map((c,n)=><li key={n}>{kindLabels[c.kind]??c.kind} · {unitLabel(c.unit_id)} · {c.detail}: {dollars(c.amount)}</li>)}</ul>:<p>No hay cargos.</p>}<dl><dt>Retención</dt><dd>{dollars(detail.retained)}</dd><dt>Reembolso</dt><dd>{dollars(detail.refund)}</dd><dt>Excedente pendiente de revisión administrativa</dt><dd>{dollars(detail.outstanding)}</dd></dl>
 {detail.status==='en_inspeccion'&&<form onSubmit={settle}><fieldset disabled={disabled}><legend>Liquidación de garantía</legend>{dispositions.map((d,i)=><fieldset key={d.unit_id}><legend>{unitLabel(d.unit_id)}</legend><p>Inspección: {detail.inspections.filter(item=>ticket.components.some(c=>c.id===item.ticket_component_id&&c.unit_id===d.unit_id)).map(item=>{const c=ticket.components.find(part=>part.id===item.ticket_component_id);return (c?.name??"Pieza")+": "+item.qty+" de "+(c?.delivered_qty??0)+", "+conditionLabels[item.condition]}).join("; ")||"Sin piezas registradas"}</p><label className="field">Estado final<select required value={d.physical_state} {...fieldState("dispositions."+i+".physical_state")} onChange={e=>{const physical_state=e.target.value as Physical|'';setDispositions(old=>old.map((x,n)=>n===i?{...x,physical_state}:x));setConfirmed(false);clearField("dispositions."+i+".physical_state");}}><option value="">Selecciona el estado final</option>{Object.entries(physicalLabels).filter(([k])=>k!=='dado_de_baja'||role==='administrador').map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label><label className="field">Motivo de disposición<textarea {...fieldState("dispositions."+i+".reason")} required minLength={3} maxLength={500} value={d.reason} onChange={e=>{setDispositions(old=>old.map((x,n)=>n===i?{...x,reason:e.target.value}:x));setConfirmed(false);clearField("dispositions."+i+".reason");}}/></label></fieldset>)}
 <label className="field">Referencia del recibo de liquidación<input {...fieldState("reference")} required={detail.retained!=='0.00'||detail.refund!=='0.00'} value={receipt} maxLength={64} pattern={receiptPattern} onChange={e=>{setReceipt(e.target.value);setConfirmed(false);clearField("reference");}}/></label>
 <label className="field"><input type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo los importes anteriores y la disposición de todas las unidades.</label><button type="submit" disabled={!confirmed}>Confirmar liquidación</button></fieldset></form>}
 {detail.settlement&&<p role="status" className="notice">Liquidación confirmada · {detail.settlement.id.slice(0,8)}. Retenido {dollars(detail.settlement.retained)}, devuelto {dollars(detail.settlement.refunded)}, excedente {dollars(detail.settlement.outstanding)}.</p>}</section>}
 <h3>Movimientos registrados</h3>{ticket.payments.length?<ul>{ticket.payments.map(p=><li key={p.id} className="notice">{kindLabels[p.kind]??p.kind}: {dollars(p.amount)} · referencia {p.receipt_reference}{p.reversal_of?<p>Compensa {p.reversal_of}</p>:null}{role==='administrador'&&p.kind!=='reversal'&&!ticket.payments.some(r=>r.reversal_of===p.id)&&<button type="button" disabled={disabled} onClick={()=>{setPayment(p);setReason('');setReverseRef('');setReplacement('');setReverseConfirm(false);}}>Compensar movimiento {p.receipt_reference}</button>}</li>)}</ul>:<p>Sin movimientos.</p>}
 {ticket.payments_next_cursor&&<button className="secondary text-action" type="button" disabled={disabled} onClick={()=>void paymentsMore()}>Cargar más movimientos</button>}
 {role==='administrador'&&payment&&<form onSubmit={reverse}><fieldset disabled={disabled}><legend>Compensación de {kindLabels[payment.kind]??payment.kind} · {dollars(payment.amount)}</legend><p>El movimiento original se conserva. Si no es un anticipo cancelado o expirado, se debe registrar un reemplazo equivalente.</p><label className="field">Motivo<textarea {...fieldState("reason")} minLength={3} maxLength={500} required value={reason} onChange={e=>{setReason(e.target.value);setReverseConfirm(false);clearField("reason");}}/></label><label className="field">Referencia de compensación<input {...fieldState("reference")} required maxLength={64} pattern={receiptPattern} value={reverseRef} onChange={e=>{setReverseRef(e.target.value);setReverseConfirm(false);clearField("reference");}}/></label><label className="field">Referencia de reemplazo<input {...fieldState("replacement_receipt_reference")} required={!(payment.kind==='advance'&&['cancelado','expirado'].includes(ticket.status))} maxLength={64} pattern={receiptPattern} value={replacement} onChange={e=>{setReplacement(e.target.value);setReverseConfirm(false);clearField("replacement_receipt_reference");}}/></label><label className="field"><input type="checkbox" checked={reverseConfirm} required onChange={e=>setReverseConfirm(e.target.checked)}/> Confirmo la compensación manual y su referencia.</label><div className="actions"><button className="secondary text-action" type="button" onClick={()=>setPayment(null)}>Cancelar</button><button type="submit" disabled={!reverseConfirm}>Confirmar compensación</button></div></fieldset></form>}
 </section>}
 </section>;
}
