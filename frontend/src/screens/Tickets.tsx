import {Filters} from './Filters';
import {DateField} from './DateInput';
import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {ApiError,type ApiClient,type Role} from '../api';
import './Tickets.css';
import {availability,businessToday,dollars as money,businessDateLabel} from './catalogShared';
import {CustomerFields,customerPayload,customerIntent,postCustomer,recoverCustomer,customerUncertain,type CustomerIntent} from './CustomerFields';

export type TicketEntryContext={unitId:string;sku:string;modelId:string;size:string;pickupDate?:string;dueDate?:string};
type UnitIdentity=Pick<Unit,'id'|'sku'|'model_id'|'size'>;
type State='reservado'|'alquilado'|'en_inspeccion'|'liquidado'|'cancelado'|'expirado';
type Mode='reservation'|'immediate';
type Condition='bueno'|'manchado'|'danado'|'faltante';
type Operation='createTicket'|'cancelTicket'|'deliverTicket'|'extendTicket'|'reassignUnit';
type Page<T>={items:T[];next_cursor:string|null};
type Customer={id:string;name:string;masked_phone:string};
type Unit={id:string;sku:string;size:string;model_id:string;state:string;physical_state:string;available:boolean;pricing_ready?:boolean;model_active?:boolean;version:number};
type Component={id:string;name:string;expected_qty:number;condition:Condition;replacement_cost:string;active:boolean};
type UnitDetail=Unit&{components:Component[]};
type TicketUnit={unit_id:string;price:string;deposit:string;tariff_version_id:string};
type Ticket={id:string;status:State;version:number;customer_id:string;customer_name?:string;pickup_date:string;due_date:string;units:TicketUnit[];
  total:string;advance:string;balance:string;deposit:string;overdue:boolean;affected:boolean;affected_reasons:string[]};
type Term={id:string;component_id:string;unit_id:string;name:string;expected_qty:number;replacement_cost:string};
type Piece={id:string;component_id:string;unit_id:string;name:string;delivered_qty:number;condition_out:Condition;replacement_cost:string};
type Payment={id:string;kind:string;amount:string;receipt_reference:string;reversal_of:string|null};
type TicketDetail=Ticket&{component_terms:Term[];components:Piece[];payments:Payment[];payments_next_cursor:string|null;return_id:string|null;settlement_id:string|null};
type Tariff={id:string;model_id:string;base_days:number;extra_day:string};
type Quote={total:string;advance:string;deposit:string;balance:string;quote_hash:string;expires_at:string};
type Delivery={component_id:string;qty:number;condition:Condition};
type Intent={key:string;operation:Operation;path:string;body:Record<string,unknown>;confirmedTicketId?:string};
type Confirmation={intent:Intent;title:string;summary:string};
type Problem={message:string;fields:string[]};

const stateText:Record<State,string>={reservado:'Reservado',alquilado:'Alquilado',en_inspeccion:'En inspección',liquidado:'Liquidado',cancelado:'Cancelado',expirado:'Expirado'};
const conditionText:Record<Condition,string>={bueno:'Bueno',manchado:'Manchado',danado:'Dañado',faltante:'Faltante'};
const affectedText:Record<string,string>={overdue_previous_rental:'Alquiler anterior vencido',pending_inspection:'Pendiente de inspección',unsuitable_physical_state:'Condición física no apta'};
const paymentText:Record<string,string>={advance:'Anticipo',rent:'Alquiler',deposit_received:'Garantía recibida',deposit_retained:'Garantía retenida',deposit_refunded:'Garantía devuelta',reversal:'Compensación'};
const labels:Record<string,string>={filterTo:"Período hasta",customer_id:'Cliente',unit_ids:'Unidades',pickup_date:'Fecha de retiro',due_date:'Fecha límite',components:'Piezas',payment_reference:'Referencia del recibo',version:'Versión del ticket',new_due:'Nueva fecha límite',consent_note:'Consentimiento',reason:'Motivo',old_unit_id:'Unidad anterior',new_unit_id:'Unidad de reemplazo',phone:'Teléfono',name:'Nombre',email:'Correo'};
const receiptPattern='[A-Za-z0-9][A-Za-z0-9._\\/\\-]{0,63}';
const positive=(value:string)=>value!=='0.00';
function sumMoney(a:string,b:string){
  const cents=BigInt(a.replace('.',''))+BigInt(b.replace('.',''));
  const v=cents.toString().padStart(3,'0');
  return v.slice(0,-2)+'.'+v.slice(-2);
}
function query(path:string,params:Record<string,string|undefined|null>){
  const q=new URLSearchParams();
  Object.entries(params).forEach(([k,v])=>{if(v)q.set(k,v)});
  return path+(q.size?'?'+q.toString():'');
}
function problem(error:unknown):Problem{
  if(error instanceof ApiError){
    const fields=(Array.isArray(error.fields)?error.fields:[]).map(x=>typeof x==='object'&&x!==null&&'field' in x?String(x.field):'').filter(Boolean);
    const message=error.status===409?'El servidor encontró un conflicto. Conservamos los datos; actualiza o cotiza de nuevo tras comprobar el resultado.':
      error.status===401?'La sesión ya no está activa. Vuelve a ingresar.':
      error.status===403?'Tu cuenta no tiene permiso para esta operación.':
      error.status===422?'Revisa los campos indicados y vuelve a intentar.':
      error.status===429?'Hay demasiadas solicitudes. Espera un momento.':
      error.status===404?'No se encontró el registro solicitado.':
      'No se pudo confirmar la respuesta del servidor. Comprueba la conexión.';
    return {message,fields};
  }
  return {message:'No se pudo confirmar la respuesta. Comprueba la conexión.',fields:[]};
}
function uncertain(error:unknown){
  return !(error instanceof ApiError)||error.status===0||error.status>=500||error.code==='idempotency_conflict';
}
function idempotencyKey(){
  if(typeof crypto.randomUUID==='function')return crypto.randomUUID();
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]!&15)|64;bytes[8]=(bytes[8]!&63)|128;
  const hex=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
function isDateRange(start:string,end:string){
  return !!start&&!!end&&end>=start&&Date.parse(end)-Date.parse(start)<=365*86400000;
}
import {useDialogBackdrop,useDialogHistory} from './dialogBackdrop';
function ConfirmationDialog({confirmation,onCancel,onConfirm}:{confirmation:Confirmation;onCancel:()=>void;onConfirm:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const focus=useRef<HTMLHeadingElement>(null);
  const title=useId();
  const backdrop=useDialogBackdrop(dialog,cancel);
  const releaseHistory=useDialogHistory(dialog,true,cancel);
  function cancel(){releaseHistory();onCancel()}
  function confirm(){releaseHistory();onConfirm()}
  useEffect(()=>{
    const before=document.activeElement;
    const node=dialog.current;
    if(node&&typeof node.showModal==='function')node.showModal();else node?.setAttribute('open','');
    focus.current?.focus();
    return ()=>{if(node?.open&&typeof node.close==='function')node.close();if(before instanceof HTMLElement&&before.isConnected)before.focus()};
  },[]);
  return <dialog className="ticket-dialog" {...backdrop} ref={dialog} aria-labelledby={title} onCancel={e=>{e.preventDefault();cancel()}}>
    <h2 ref={focus} tabIndex={-1} id={title}>{confirmation.title}</h2>
    <p>{confirmation.summary}</p><p>Comprueba la referencia y el importe antes de confirmar. El servidor vuelve a validar los datos.</p>
    <div className="actions"><button type="button" className="ticket-secondary" onClick={cancel}>Volver a revisar</button>
      <button type="button" onClick={confirm}>Confirmar operación</button></div>
  </dialog>;
}

function PiecesEditor({terms,values,onChange,disabled,error,unitTitle}:{terms:Term[];values:Record<string,Delivery>;onChange:(value:Delivery,field:string)=>void;disabled:boolean;error:Problem|null;unitTitle:(id:string)=>string}){
  const id=useId();
  return <fieldset className="ticket-fieldset" disabled={disabled}><legend>Inventario de piezas entregadas</legend>
    {!terms.length?<p>Estas unidades no tienen piezas previstas.</p>:terms.map((t,index)=>{
      const prefix='components.'+index;
      const field=(name:string)=>prefix+'.'+name;
      const invalid=(name:string)=>error?.fields.includes(field(name));
      const qtyError=id+'-'+index+'-qty',conditionError=id+'-'+index+'-condition';
      const value=values[t.component_id]??{component_id:t.component_id,qty:t.expected_qty,condition:'bueno' as const};
      return <div key={t.component_id} className="ticket-piece">
        <p><strong>{t.name}</strong> · {unitTitle(t.unit_id)} · Previstos: {t.expected_qty}</p>
        <div className="grid ticket-grid"><label>Cantidad entregada
          <input type="number" min={0} max={Math.min(t.expected_qty,1000)} step={1} required value={Number.isNaN(value.qty)?'':value.qty} aria-invalid={invalid('qty')||undefined} aria-describedby={invalid('qty')?qtyError:undefined}
            onChange={e=>onChange({...value,qty:e.currentTarget.valueAsNumber},field('qty'))}/>{invalid('qty')&&<span className="error" id={qtyError}>{t.name}: indica una cantidad entera entre 0 y {Math.min(t.expected_qty,1000)}.</span>}</label>
          <label>Condición en entrega<select value={value.condition} aria-invalid={invalid('condition')||undefined} aria-describedby={invalid('condition')?conditionError:undefined} onChange={e=>onChange({...value,condition:e.currentTarget.value as Condition},field('condition'))}>
            {Object.entries(conditionText).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>{invalid('condition')&&<span className="error" id={conditionError}>{t.name}: comprueba la condición; no marques faltante si entregas piezas.</span>}</label></div>
      </div>;
    })}
  </fieldset>;
}
function defaultPieces(terms:Term[]):Record<string,Delivery>{
  return Object.fromEntries(terms.map(t=>[t.component_id,{component_id:t.component_id,qty:t.expected_qty,condition:'bueno'}]));
}
function invalidDeliveryFields(terms:Term[],values:Record<string,Delivery>){
  return terms.flatMap((term,index)=>{const value=values[term.component_id],prefix='components.'+index;
    return [...(!value||!Number.isInteger(value.qty)||value.qty<0||value.qty>Math.min(term.expected_qty,1000)?[prefix+'.qty']:[]),...(!value||(value.qty>0&&value.condition==='faltante')?[prefix+'.condition']:[])];
  });
}
function deliveryValues(terms:Term[],values:Record<string,Delivery>){
  if(invalidDeliveryFields(terms,values).length)return null;
  return terms.map(term=>values[term.component_id]!);
}

export function TicketsScreen({api,role,initialUnitId,entryContext,detailRequest,onReturn}:{api:ApiClient;role:Role;initialUnitId?:string;entryContext?:TicketEntryContext;detailRequest?:{ticketId:string};onReturn?:(ticketId:string)=>void}){
  const initialEntry=useRef(entryContext);
  const initialDetail=useRef(detailRequest);
  const seenEntry=useRef(entryContext);
  const [entryRequest,setEntryRequest]=useState<TicketEntryContext|null>(null);
  const seenDetail=useRef<{ticketId:string}|undefined>(undefined);
  const [detailCandidate,setDetailCandidate]=useState<{ticketId:string}|null>(null);
  const [discardToList,setDiscardToList]=useState(false);
  const startDates=(entry?:TicketEntryContext)=>entry?.pickupDate&&entry?.dueDate?[entry.pickupDate,entry.dueDate] as const:[businessToday(),businessToday()] as const;
  const [view,setView]=useState<'list'|'new'|'detail'>(initialUnitId||entryContext?'new':'list');
  const [online,setOnline]=useState(()=>navigator.onLine);
  const [busy,setBusy]=useState(false);
  const busyRef=useRef(false);
  const [error,setError]=useState<Problem|null>(null);
  const [message,setMessage]=useState('');
  const errorRef=useRef<HTMLDivElement>(null);
  const clearOnEdit=useRef(false);
  const screenRef=useRef<HTMLElement>(null);
  const headingRef=useRef<HTMLHeadingElement>(null);
  const [tickets,setTickets]=useState<Ticket[]>([]);
  const [next,setNext]=useState<string|null>(null);
  const [statusFilter,setStatusFilter]=useState<State|''>('');
  const [affectedOnly,setAffectedOnly]=useState(false);
  const [customers,setCustomers]=useState<Customer[]>([]);
  const [customerCursor,setCustomerCursor]=useState<string|null>(null);
  const [customer,setCustomer]=useState('');
  const [customerPending,setCustomerPending]=useState<CustomerIntent|null>(null);
  const [addCustomer,setAddCustomer]=useState(false);
  const [customerName,setCustomerName]=useState('');
  const [phone,setPhone]=useState('');
  const [email,setEmail]=useState('');
  const [mode,setMode]=useState<Mode>('reservation');
  const [pickup,setPickup]=useState(()=>startDates(entryContext)[0]);
  const [due,setDue]=useState(()=>startDates(entryContext)[1]);
  const [sku,setSku]=useState('');
  const [units,setUnits]=useState<Unit[]>([]);
  const [unitCursor,setUnitCursor]=useState<string|null>(null);
  const [selected,setSelected]=useState<string[]>(entryContext?[entryContext.unitId]:initialUnitId?[initialUnitId]:[]);
  const [unitInfo,setUnitInfo]=useState<Record<string,UnitIdentity>>(()=>entryContext?{[entryContext.unitId]:{id:entryContext.unitId,sku:entryContext.sku,size:entryContext.size,model_id:entryContext.modelId}}:{});
  const unitTitle=(id:string)=>unitInfo[id]?.sku??units.find(u=>u.id===id)?.sku??'Unidad '+id.slice(0,8);
  const [recoverySource,setRecoverySource]=useState('');
  const [recoveryOptions,setRecoveryOptions]=useState<Unit[]>([]);
  const [recoveryCursor,setRecoveryCursor]=useState<string|null>(null);
  const [conflictRecovery,setConflictRecovery]=useState(false);
  const blankRange={from:'',to:'',customerId:''};
  const [range,setRange]=useState(blankRange);
  const [filterClients,setFilterClients]=useState<Customer[]>([]);
  const [moreClients,setMoreClients]=useState<string|null>(null);
  const [appliedTicketFilters,setAppliedTicketFilters]=useState({...blankRange,status:'' as State|'',affectedOnly:false});
  function customerPage(cursor?:string|null){
    return api.request<Page<Customer>>(query('/customers',{cursor,limit:'50'}));
  }
  async function selectClients(cursor?:string){
    const result=await customerPage(cursor);
    setFilterClients(previous=>cursor?[...previous,...result.items]:result.items);
    setMoreClients(result.next_cursor);
    if(!result.items.length&&!cursor)setMessage('Todavía no hay clientes registrados.');
  }
  const [appliedUnitSearch,setAppliedUnitSearch]=useState('');
  const [quoted,setQuoted]=useState<Quote|null>(null);
  const [terms,setTerms]=useState<Term[]>([]);
  const [pieces,setPieces]=useState<Record<string,Delivery>>({});
  const [receipt,setReceipt]=useState('');
  const [detail,setDetail]=useState<TicketDetail|null>(null);
  const [action,setAction]=useState<Operation|null>(null);
  const [reason,setReason]=useState('');
  const [newDue,setNewDue]=useState('');
  const [extensionEstimate,setExtensionEstimate]=useState<string|null>(null);
  const [consent,setConsent]=useState(false);
  const [oldUnit,setOldUnit]=useState('');
  const [newUnit,setNewUnit]=useState('');
  const [alternatives,setAlternatives]=useState<Unit[]>([]);
  const [alternativeCursor,setAlternativeCursor]=useState<string|null>(null);
  const [confirmation,setConfirmation]=useState<Confirmation|null>(null);
  const [pending,setPending]=useState<Intent|null>(null);
  const locked=busy||!online||!!pending||!!customerPending||!!confirmation||!!entryRequest||!!detailCandidate||discardToList;
  const draftExists=view==='new'&&Boolean(customer||customerName||phone||email||selected.length||receipt||quoted||sku||pickup!==businessToday()||due!==businessToday());
  const editing=role==='empleado'||role==='administrador';
  useEffect(()=>{
    const update=()=>setOnline(navigator.onLine);
    window.addEventListener('online',update);window.addEventListener('offline',update);
    return ()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update)};
  },[]);
  useEffect(()=>{
    if(clearOnEdit.current){clearOnEdit.current=false;return}
    if(error&&!busy){const timer=requestAnimationFrame(()=>{if(screenRef.current?.closest('[hidden]'))return;const target=screenRef.current?.querySelector<HTMLElement>('input[aria-invalid="true"]:not(:disabled), select[aria-invalid="true"]:not(:disabled), textarea[aria-invalid="true"]:not(:disabled)');(target??errorRef.current)?.focus()});return ()=>cancelAnimationFrame(timer)}
  },[error,busy]);
  function editPiece(value:Delivery,field:string){
    setPieces(before=>({...before,[value.component_id]:value}));
    if(error?.fields.includes(field)){clearOnEdit.current=true;const remaining=error.fields.filter(f=>f!==field);setError(remaining.length?{...error,fields:remaining}:null)}
  }
  useEffect(()=>{headingRef.current?.focus()},[view]);
  async function task(fn:()=>Promise<void>){
    if(busyRef.current)return;
    if(!navigator.onLine){setError({message:'Sin conexión. No se envió ninguna solicitud.',fields:[]});return}
    busyRef.current=true;setBusy(true);setError(null);setMessage('');
    try{await fn()}catch(e){setError(problem(e))}finally{busyRef.current=false;setBusy(false)}
  }
  async function list(cursor?:string|null,filters=appliedTicketFilters){
    if(filters.from&&filters.to&&filters.to<filters.from){
      setError({message:'El final del período debe ser igual o posterior al inicio.',fields:['filterTo']});return;
    }
    const data=await api.request<Page<Ticket>>(query('/tickets',{status:filters.status,from:filters.from,to:filters.to,customer_id:filters.customerId,affected:filters.affectedOnly?'true':undefined,cursor,limit:'25'}));
    if(!cursor)setAppliedTicketFilters(filters);
    setTickets(before=>cursor?[...before,...data.items]:data.items);setNext(data.next_cursor);
  }
  async function loadCustomers(cursor?:string|null){
    const data=await customerPage(cursor);
    setCustomers(before=>cursor?[...before,...data.items]:data.items);setCustomerCursor(data.next_cursor);
  }
  async function loadUnits(cursor?:string|null){
    if(!isDateRange(pickup,due)||pickup<businessToday()){setError({message:'Selecciona fechas válidas, con un máximo de 366 días.',fields:['pickup_date','due_date']});return}
    const search=cursor?appliedUnitSearch:sku.trim().toUpperCase();
    const data=await api.request<Page<Unit>>(query('/units',{from:pickup,to:due,sku:search||undefined,cursor,limit:'50'}));
    if(!cursor)setAppliedUnitSearch(search);
    setUnitInfo(before=>({...before,...Object.fromEntries(data.items.map(u=>[u.id,u]))}));
    setUnits(before=>cursor?[...before,...data.items]:data.items);setUnitCursor(data.next_cursor);
  }
  async function openDetail(id:string){
    const data=await api.request<TicketDetail>('/tickets/'+encodeURIComponent(id));
    const unitIds=data.units.map(u=>u.unit_id);
    setDetail(data);setView('detail');setAction(null);setReceipt('');setReason('');setConsent(false);setNewDue(data.due_date);setExtensionEstimate(null);
    setTerms(data.component_terms);setPieces(defaultPieces(data.component_terms));
    setOldUnit(unitIds[0]??'');setNewUnit('');setAlternatives([]);setAlternativeCursor(null);
  }
  useEffect(()=>{
    let alive=true;
    if(pending||initialDetail.current)return;
    if(initialUnitId){
      setView('new');setSelected([initialUnitId]);setQuoted(null);setTerms([]);setPieces({});setReceipt('');
    }
    setBusy(true);busyRef.current=true;
    const fromInventory=Boolean(initialUnitId||initialEntry.current);
    const request=fromInventory?customerPage():api.request<Page<Ticket>>('/tickets?limit=25');
    void request.then(data=>{
      if(!alive)return;
      if(fromInventory){setCustomers(data.items as Customer[]);setCustomerCursor(data.next_cursor)}
      else{setTickets(data.items as Ticket[]);setNext(data.next_cursor)}
    }).catch(e=>{if(alive)setError(problem(e))}).finally(()=>{if(alive){setBusy(false);busyRef.current=false}});
    return ()=>{alive=false;busyRef.current=false};
  },[api,initialUnitId]);
  // Una cotización se invalida al cambiar su intención; los datos de piezas no se
  // pierden por recotizar. Se reconcilian con componentes vigentes en la nueva cotización.
  function invalidate(){setQuoted(null)}
  function resetRecovery(){setConflictRecovery(false);setRecoverySource('');setRecoveryOptions([]);setRecoveryCursor(null)}
  function invalidateSelection(){invalidate();setRecoverySource('');setRecoveryOptions([]);setRecoveryCursor(null)}
  function recoverAvailability(){
    invalidate();setConflictRecovery(true);setRecoverySource('');setRecoveryOptions([]);setRecoveryCursor(null);
    setError({message:'Una unidad dejó de estar disponible. Conservamos tu borrador. Busca reemplazos compatibles, elige una alternativa y obtén una nueva cotización antes de confirmar.',fields:['unit_ids']});
  }
  function applyEntry(entry:TicketEntryContext){
    resetNew();const [from,to]=startDates(entry);
    setPickup(from);setDue(to);setSelected([entry.unitId]);
    setUnitInfo({[entry.unitId]:{id:entry.unitId,sku:entry.sku,size:entry.size,model_id:entry.modelId}});
    setView('new');setEntryRequest(null);setDetailCandidate(null);setDiscardToList(false);void task(()=>loadCustomers());
  }
  useEffect(()=>{
    if(!entryContext||seenEntry.current===entryContext)return;
    seenEntry.current=entryContext;setDetailCandidate(null);setDiscardToList(false);
    if(draftExists||pending||customerPending||confirmation||busyRef.current||!online||action)setEntryRequest(entryContext);
    else applyEntry(entryContext);
  },[entryContext]);
  function acceptDetail(request:{ticketId:string}){
    setEntryRequest(null);setDetailCandidate(null);setDiscardToList(false);
    void task(()=>openDetail(request.ticketId));
  }
  useEffect(()=>{
    if(!detailRequest||seenDetail.current===detailRequest)return;
    seenDetail.current=detailRequest;setEntryRequest(null);setDiscardToList(false);
    if(draftExists||pending||customerPending||confirmation||busyRef.current||!online||action)setDetailCandidate(detailRequest);
    else acceptDetail(detailRequest);
  },[detailRequest]);
  function resetNew(){
    setCustomer('');setCustomerName('');setPhone('');setEmail('');setAddCustomer(false);setSelected([]);
    setMode('reservation');setPickup(businessToday());setDue(businessToday());setSku('');setUnits([]);setUnitCursor(null);
    setReceipt('');setAction(null);setTerms([]);setPieces({});setUnitInfo({});setAppliedUnitSearch('');resetRecovery();invalidate();setError(null);setMessage('');
  }
  function newTicket(){
    if(locked)return;
    resetNew();setView('new');void task(()=>loadCustomers());
  }
  function leaveDraft(){setDiscardToList(false);resetNew();setView('list');setDetail(null);setAction(null);setError(null);void task(()=>list());}
  function showList(){
    if(locked)return;
    if(draftExists){setDiscardToList(true);return}
    leaveDraft();
  }
  function addNewCustomer(event:FormEvent){
    event.preventDefault();
    if(locked||!editing)return;
    const payload=customerPayload({name:customerName,phone,email});
    if(payload.error){setError({message:payload.error.message,fields:payload.error.fields.map(f=>f.field)});return}
    const intent=customerIntent(payload.body);
    void task(()=>finishCustomer(intent,false));
  }
  async function finishCustomer(intent:CustomerIntent,recovery:boolean){
    setCustomerPending(intent);
    try{
      const result=await (recovery?recoverCustomer(api,intent):postCustomer(api,intent));
      const body=intent.body;
      setCustomers(before=>before.some(c=>c.id===result.id)?before:[...before,{id:result.id,name:body.name,masked_phone:'***'+body.phone.replace(/\D/g,'').slice(-3)}]);
      setCustomer(result.id);setCustomerPending(null);setCustomerName('');setPhone('');setEmail('');setAddCustomer(false);setMessage('Cliente registrado y seleccionado.');
    }catch(e){
      if(recovery||customerUncertain(e)){
        setError({message:'No se pudo confirmar el registro del cliente. Comprueba el resultado antes de repetirlo. Conservamos los datos y la misma clave de operación.',fields:[]});
      }else{setCustomerPending(null);throw e}
    }
  }
  function quoteTicket(event:FormEvent){
    event.preventDefault();
    if(locked||!editing)return;
    if(!customer){setError({message:'Selecciona o registra el cliente.',fields:['customer_id']});return}
    if(!selected.length||selected.length>50){setError({message:'Selecciona entre una y cincuenta unidades.',fields:['unit_ids']});return}
    if(!isDateRange(pickup,due)||pickup<businessToday()||(mode==='immediate'&&pickup!==businessToday())){setError({message:'Comprueba las fechas y el modo de alquiler.',fields:['pickup_date','due_date']});return}
    invalidate();
    void task(async()=>{
      let data:Quote;
      try{data=await api.request<Quote>('/quotes',{method:'POST',body:{unit_ids:selected,pickup_date:pickup,due_date:due,mode}})}
      catch(e){if(e instanceof ApiError&&e.status===409&&e.code==='unit_unavailable'){recoverAvailability();return}throw e}
      if(mode==='immediate'){
        const details=await Promise.all(selected.map(id=>api.request<UnitDetail>('/units/'+encodeURIComponent(id))));
        const t=details.flatMap(unit=>unit.components.filter(c=>c.active).map(c=>({id:c.id,component_id:c.id,unit_id:unit.id,name:c.name,expected_qty:c.expected_qty,replacement_cost:c.replacement_cost})));
        setTerms(t);setPieces(before=>Object.fromEntries(t.map(term=>{
          const previous=before[term.component_id];
          const valid=previous&&Number.isInteger(previous.qty)&&previous.qty>=0&&previous.qty<=term.expected_qty;
          return [term.component_id,valid?previous:{component_id:term.component_id,qty:previous?Number.NaN:term.expected_qty,condition:previous?.condition??'bueno'}];
        })));
      }
      setQuoted(data);resetRecovery();setMessage('Cotización obtenida del servidor. Revisa el importe antes de confirmar.');
    });
  }
  function requestConfirmation(operation:Operation,path:string,body:Record<string,unknown>,title:string,summary:string){
    if(locked||!editing||busyRef.current)return;
    setConfirmation({intent:{key:idempotencyKey(),operation,path,body},title,summary});
  }
  function createTicket(event:FormEvent){
    event.preventDefault();
    if(!quoted||locked)return;
    if(Date.parse(quoted.expires_at)<=Date.now()){
      invalidate();setError({message:'La cotización caducó. Vuelve a cotizar antes de confirmar.',fields:[]});return;
    }
    const payNow=mode==='immediate'?sumMoney(quoted.total,quoted.deposit):quoted.advance;
    if(positive(payNow)&&!receipt.trim()){setError({message:'La referencia del recibo es obligatoria si hay un pago.',fields:['payment_reference']});return}
    const parts=mode==='immediate'?deliveryValues(terms,pieces):null;
    if(mode==='immediate'&&!parts){setError({message:'Completa cantidades y condiciones de todas las piezas previstas.',fields:invalidDeliveryFields(terms,pieces)});return}
    const body={unit_ids:[...selected],pickup_date:pickup,due_date:due,mode,customer_id:customer,quote_hash:quoted.quote_hash,
      ...(positive(payNow)?{payment_reference:receipt.trim()}:{}),...(mode==='immediate'?{components:parts}:{})};
    requestConfirmation('createTicket','/tickets',body,mode==='immediate'?'Confirmar alquiler directo':'Confirmar reserva',
      (mode==='immediate'?'Entregar y registrar el alquiler.':'Reservar las unidades sin entregarlas todavía.')+' Importe a registrar: '+money(payNow)+'.');
  }
  async function completeIntent(ticketId:string){
    // Una respuesta previa pudo confirmar el efecto. El detalle es lectura independiente.
    await openDetail(ticketId);setPending(null);invalidate();setMessage('Operación confirmada por el servidor. Revisa el ticket y sus movimientos.');
  }
  async function sendIntent(intent:Intent){
    setPending(intent);
    let result:Ticket;
    try{
      result=await api.request<Ticket>(intent.path,{method:'POST',body:intent.body,idempotencyKey:intent.key});
    }catch(e){
      if(!uncertain(e)){
        setPending(null);
        if(e instanceof ApiError&&e.status===409&&intent.operation==='createTicket'){
          if(e.code==='unit_unavailable'){
            recoverAvailability();return;
          }
          if(e.code==='quote_changed'||e.code==='conflict'){
            invalidate();setError({message:'La disponibilidad o el importe cambiaron. Conservamos el borrador; obtén una nueva cotización y revisa los importes antes de confirmar.',fields:[]});return;
          }
        }
      }else{
        setError({message:'No sabemos si la operación se confirmó. No registres otro cobro. Consulta el estado con la misma clave.',fields:[]});
        return;
      }
      throw e;
    }
    // Un 2xx confirma la mutación aunque falle la siguiente lectura. No se
    // reenvía una intención cuyo ticket confirmado ya conocemos.
    await openCommitted(intent,result.id);
  }
  async function openCommitted(intent:Intent,ticketId:string){
    setPending({...intent,confirmedTicketId:ticketId});
    try{await completeIntent(ticketId)}catch{
      setError({message:'El servidor confirmó la operación, pero no pudimos abrir el detalle. Vuelve a consultar únicamente el ticket; no repitas el cobro.',fields:[]});
    }
  }
  function confirm(){
    if(!confirmation||busyRef.current)return;
    const intent=confirmation.intent;setConfirmation(null);
    void task(()=>sendIntent(intent));
  }
  function retryIntent(){
    if(!pending||busyRef.current||!online)return;
    const intent=pending;
    void task(async()=>{
      if(intent.confirmedTicketId){await openCommitted(intent,intent.confirmedTicketId);return}
      let status:{ticket_id:string};
      try{
        status=await api.request<{ticket_id:string}>(query('/operations/'+encodeURIComponent(intent.key),{operation:intent.operation}));
      }catch(e){
        if(e instanceof ApiError&&e.status===404){
          // Solo el 404 de la consulta de intención permite reenviar exactamente el cuerpo original.
          await sendIntent(intent);
        }else{
          setError({message:'La operación todavía no se pudo verificar. Espera y consulta de nuevo con la misma clave; no registres otro cobro.',fields:[]});
        }
        return;
      }
      await openCommitted(intent,status.ticket_id);

    });
  }
  function findCompatible(sourceId:string,cursor?:string|null){
    if(locked||!sourceId||!selected.includes(sourceId))return;
    if(!isDateRange(pickup,due)||pickup<businessToday()){setError({message:'Comprueba las fechas antes de buscar reemplazos.',fields:['pickup_date','due_date']});return}
    setRecoverySource(sourceId);
    if(!cursor){setRecoveryOptions([]);setRecoveryCursor(null)}
    void task(async()=>{
      const source=unitInfo[sourceId]??await api.request<UnitDetail>('/units/'+encodeURIComponent(sourceId));
      const result=await api.request<Page<Unit>>(query('/units',{from:pickup,to:due,size:source.size,limit:'100',cursor}));
      const options=result.items.filter(u=>u.model_id===source.model_id&&u.size===source.size&&u.available&&!selected.includes(u.id));
      setUnitInfo(before=>({...before,[source.id]:source,...Object.fromEntries(options.map(u=>[u.id,u]))}));
      setRecoveryOptions(before=>cursor?[...before,...options]:options);setRecoveryCursor(result.next_cursor);
      setMessage('Alternativas de la misma talla y modelo consultadas para las fechas elegidas. El servidor comprueba la disponibilidad al confirmar.');
    });
  }
  function replaceSelected(replacement:Unit){
    if(locked||!selected.includes(recoverySource)||selected.includes(replacement.id)||!replacement.available)return;
    const source=unitInfo[recoverySource];
    if(!source||source.model_id!==replacement.model_id||source.size!==replacement.size)return;
    setSelected(before=>before.map(id=>id===recoverySource?replacement.id:id));setUnitInfo(before=>({...before,[replacement.id]:replacement}));
    const removed=terms.filter(t=>t.unit_id===recoverySource).map(t=>t.component_id);
    setPieces(before=>Object.fromEntries(Object.entries(before).filter(([key])=>!removed.includes(key))));
    invalidateSelection();setError(null);
    setMessage('Unidad reemplazada en el borrador. Revisa las unidades y obtén una nueva cotización antes de confirmar.');
  }
  function chooseAction(op:Operation){
    if(locked||!detail)return;
    setAction(op);setReceipt('');setReason('');setConsent(false);setNewDue(detail.due_date);setExtensionEstimate(null);
    setTerms(detail.component_terms);setPieces(defaultPieces(detail.component_terms));
    setAlternatives([]);setAlternativeCursor(null);setOldUnit(detail.units[0]?.unit_id??'');setNewUnit('');setError(null);
  }
  function loadAlternatives(cursor?:string|null){
    if(!detail||!oldUnit||locked)return;
    void task(async()=>{
      const source=await api.request<UnitDetail>('/units/'+encodeURIComponent(oldUnit));
      setUnitInfo(before=>({...before,[source.id]:source}));
      const page=await api.request<Page<Unit>>(query('/units',{from:detail.pickup_date,to:detail.due_date,size:source.size,limit:'100',cursor}));
      const matched=page.items.filter(u=>u.model_id===source.model_id&&u.available&&!detail.units.some(x=>x.unit_id===u.id));
      setAlternatives(before=>cursor?[...before,...matched]:matched);setAlternativeCursor(page.next_cursor);
      if(!cursor)setNewUnit('');setMessage('Alternativas consultadas. El servidor comprueba la compatibilidad final.');
    });
  }
  function estimateExtension(){
    if(!detail||locked||newDue<=detail.due_date||!isDateRange(detail.pickup_date,newDue)){
      setError({message:'Selecciona una nueva fecha posterior válida.',fields:['new_due']});return;
    }
    const days=(end:string)=>Math.round((Date.parse(end)-Date.parse(detail.pickup_date))/86400000)+1;
    const oldDays=days(detail.due_date),newDays=days(newDue);
    void task(async()=>{
      const unitDetails=await Promise.all(detail.units.map(u=>api.request<UnitDetail>('/units/'+encodeURIComponent(u.unit_id))));
      const tariffs=new Map<string,Tariff>();
      for(const model of new Set(unitDetails.map(u=>u.model_id))){
        let cursor:string|null=null;
        for(let page=0;page<20;page++){
          const result:Page<Tariff>=await api.request<Page<Tariff>>(query('/tariffs',{model_id:model,limit:'100',cursor}));
          for(const tariff of result.items)tariffs.set(tariff.id,tariff);
          if(!result.next_cursor)break;
          cursor=result.next_cursor;
        }
      }
      let cents=0n;
      for(const unit of detail.units){
        const t=tariffs.get(unit.tariff_version_id);
        if(!t){setError({message:'No se pudo recuperar la versión pactada. No registres el consentimiento ni el cobro.',fields:[]});return}
        const add=Math.max(0,newDays-t.base_days)-Math.max(0,oldDays-t.base_days);
        cents+=BigInt(add)*BigInt(t.extra_day.replace('.',''));
      }
      const v=cents.toString().padStart(3,'0');setExtensionEstimate(v.slice(0,-2)+'.'+v.slice(-2));
      setMessage('Importe calculado desde las versiones pactadas. El servidor confirma el cálculo al registrar la prórroga.');
    });
  }
  function lifecycle(event:FormEvent){
    event.preventDefault();
    if(!detail||!action||locked)return;
    const path='/tickets/'+encodeURIComponent(detail.id);
    const ref=receipt.trim();
    if(action==='cancelTicket'){
      requestConfirmation(action,path+'/cancel',{version:detail.version,reason},'Cancelar reserva',
        'Se liberan las unidades. Un anticipo registrado queda pendiente de resolución administrativa; no se devolverá dinero automáticamente.');
    }else if(action==='deliverTicket'){
      const amount=sumMoney(detail.balance,detail.deposit);
      const delivered=deliveryValues(terms,pieces);
      if(!delivered){setError({message:'Completa todas las piezas previstas con cantidades válidas.',fields:invalidDeliveryFields(terms,pieces)});return}
      if(positive(amount)&&!ref){setError({message:'Introduce la referencia del recibo para registrar los importes.',fields:['payment_reference']});return}
      requestConfirmation(action,path+'/deliver',{version:detail.version,components:delivered,...(positive(amount)?{payment_reference:ref}:{})},
        'Confirmar entrega','Se registra el saldo pendiente y la garantía: '+money(amount)+'.');
    }else if(action==='extendTicket'){
      if(!consent||newDue<=detail.due_date||!isDateRange(detail.pickup_date,newDue)){
        setError({message:'Selecciona una fecha posterior válida y registra el consentimiento.',fields:['new_due','consent_note']});return;
      }
      if(extensionEstimate===null){setError({message:'Consulta el importe de la prórroga antes de registrar el consentimiento.',fields:['new_due']});return}
      if(positive(extensionEstimate)&&!ref){setError({message:'Introduce la referencia del recibo para la prórroga.',fields:['payment_reference']});return}
      requestConfirmation(action,path+'/extend',{version:detail.version,new_due:newDue,consent_recorded:true,consent_note:reason,...(positive(extensionEstimate)?{payment_reference:ref}:{})},
        'Confirmar prórroga','La prórroga hasta '+newDue+' registra un importe adicional estimado de '+money(extensionEstimate)+'. El servidor recalcula con tarifas pactadas. No modifica una mora ya vencida.');
    }else if(action==='reassignUnit'){
      if(!oldUnit||!newUnit||oldUnit===newUnit){setError({message:'Selecciona una unidad compatible de reemplazo.',fields:['new_unit_id']});return}
      requestConfirmation(action,path+'/reassign',{version:detail.version,old_unit_id:oldUnit,new_unit_id:newUnit,reason},
        'Confirmar reasignación','Se reemplaza la unidad conservando las tarifas, el anticipo y el historial de la reserva.');
    }
  }
  function morePayments(){
    if(!detail?.payments_next_cursor||locked)return;
    void task(async()=>{
      const result=await api.request<TicketDetail>(query('/tickets/'+encodeURIComponent(detail.id),{payments_cursor:detail.payments_next_cursor}));
      setDetail({...result,payments:[...detail.payments,...result.payments]});
    });
  }
  const invalid=(name:string)=>({ 'aria-invalid':error?.fields.includes(name)||undefined,'aria-describedby':error?.fields.includes(name)?'ticket-errors':undefined });
  return <section ref={screenRef} aria-labelledby="ticket-heading" className="panel tickets-screen">
    <h1 id="ticket-heading" ref={headingRef} tabIndex={-1}>{view==='list'?'Tickets de alquiler':view==='new'?'Nuevo ticket':'Detalle del ticket'}</h1>
    {!online&&<p className="notice" role="status">Sin conexión. Las consultas nuevas y las operaciones quedan bloqueadas hasta volver a conectarse.</p>}
    {busy&&<p role="status">Consultando el servidor…</p>}
    {message&&<p role="status" className="notice">{message}</p>}
    {error&&<div className="error" id="ticket-errors" role="alert" ref={errorRef} tabIndex={-1}><p>{error.message}</p>
      {!!error.fields.length&&<ul>{error.fields.map((f,i)=><li key={f+i}>{labels[f]??(f.startsWith('components.')?(terms[Number(f.split('.')[1])]?.name??'Pieza')+' · '+(f.endsWith('.qty')?'Cantidad entregada':f.endsWith('.condition')?'Condición en entrega':'Datos de pieza'):'Datos de la solicitud')}: comprueba este campo.</li>)}</ul>}</div>}
    {customerPending&&<div className="notice" role="status"><p>Registro de cliente pendiente de comprobar. No lo crees por segunda vez. Consultaremos su resultado antes de enviar la intención original.</p><button type="button" disabled={busy||!online} onClick={()=>void task(()=>finishCustomer(customerPending,true))}>Comprobar registro de cliente</button></div>}
    {pending&&<div className="notice" role="status"><strong>Operación pendiente de comprobar</strong>
      <p>{pending.confirmedTicketId?'La operación está confirmada. Solo falta recuperar el detalle del ticket; no se reenviará el cobro.':'La respuesta aún no es segura. No crees otro ticket ni repitas el cobro. Se consulta el resultado antes de reenviar la misma intención.'}</p>
      <button type="button" disabled={busy||!online} onClick={retryIntent}>Comprobar resultado y recuperar operación</button></div>}
    {entryRequest&&<div className="notice" role="status"><p>Existe un borrador sin confirmar o una operación en curso. Abrir {entryRequest.sku} puede sustituir el contexto actual.</p>
      <div className="actions"><button type="button" className="ticket-secondary" onClick={()=>setEntryRequest(null)}>Conservar borrador</button>
      <button type="button" disabled={busy||!online||!!pending||!!customerPending||!!confirmation} onClick={()=>applyEntry(entryRequest)}>Descartar borrador y continuar</button></div></div>}
    {detailCandidate&&<div className="notice" role="status"><p>Existe un borrador sin confirmar o una operación en curso. Abrir el ticket solicitado puede sustituir el contexto actual.</p>
      <div className="actions"><button type="button" className="ticket-secondary" onClick={()=>setDetailCandidate(null)}>Conservar borrador</button>
      <button type="button" disabled={busy||!online||!!pending||!!customerPending||!!confirmation} onClick={()=>acceptDetail(detailCandidate)}>Descartar borrador y abrir ticket</button></div></div>}
    {discardToList&&<div className="notice" role="status"><p>Existe un borrador sin confirmar. Volver a tickets descarta los cambios sin guardar.</p><div className="actions"><button type="button" className="ticket-secondary" onClick={()=>setDiscardToList(false)}>Conservar borrador</button><button type="button" disabled={busy||!online||!!pending||!!customerPending} onClick={leaveDraft}>Descartar borrador y volver</button></div></div>}
    {view==='list'&&<>
      <div className="actions"><button type="button" onClick={newTicket} disabled={locked||!editing}>Nuevo ticket</button>
        <button type="button" className="ticket-secondary" disabled={locked} onClick={()=>void task(()=>list())}>Actualizar tickets</button></div>
      <Filters label="Filtros de tickets"><form className="ticket-form" onSubmit={e=>{e.preventDefault();void task(()=>list(null,{...range,status:statusFilter,affectedOnly}))}}>
        <div className="grid ticket-grid"><label>Estado del ticket<select value={statusFilter} onChange={e=>setStatusFilter(e.currentTarget.value as State|'')} disabled={locked}>
          <option value="">Todos los estados</option>{Object.entries(stateText).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
          <DateField label="Período desde" value={range.from} disabled={locked} onChange={e=>setRange({...range,from:e.target.value})}/>
          <DateField label="Período hasta" {...invalid('filterTo')} value={range.to} disabled={locked} onChange={e=>setRange({...range,to:e.target.value})}/>
          {filterClients.length?<label>Filtrar por cliente<select value={range.customerId} disabled={locked} onChange={e=>setRange({...range,customerId:e.target.value})}>
            <option value="">Todos los clientes</option>{filterClients.map(c=><option key={c.id} value={c.id}>{c.name} · {c.masked_phone}</option>)}
          </select></label>:<button type="button" className="ticket-secondary choose-client" disabled={locked} onClick={()=>void task(()=>selectClients())}>Elegir cliente</button>}
          {moreClients&&<button type="button" className="ticket-secondary text-action" disabled={locked} onClick={()=>void task(()=>selectClients(moreClients))}>Más clientes</button>}
          <label className="ticket-check"><input type="checkbox" checked={affectedOnly} onChange={e=>setAffectedOnly(e.currentTarget.checked)} disabled={locked}/> Solo reservas afectadas</label></div>
        <div className="actions"><button disabled={locked}>Aplicar filtros</button>
        <button className="ticket-secondary" type="button" disabled={locked} onClick={()=>{setRange(blankRange);setStatusFilter('');setAffectedOnly(false);void task(()=>list(null,{...blankRange,status:'',affectedOnly:false}))}}>Limpiar filtros de tickets</button></div>
      </form></Filters>
      <p role="status">Consulta aplicada: {appliedTicketFilters.status?stateText[appliedTicketFilters.status]:'Todos los estados'}{appliedTicketFilters.affectedOnly?' · Solo reservas afectadas':''}
        {appliedTicketFilters.from&&' · Desde '+businessDateLabel(appliedTicketFilters.from)}
        {appliedTicketFilters.to&&' · Hasta '+businessDateLabel(appliedTicketFilters.to)}
        {appliedTicketFilters.customerId&&' · '+filterClients.find(c=>c.id===appliedTicketFilters.customerId)?.name}.</p>
      {(range.from!==appliedTicketFilters.from||range.to!==appliedTicketFilters.to||range.customerId!==appliedTicketFilters.customerId||statusFilter!==appliedTicketFilters.status||affectedOnly!==appliedTicketFilters.affectedOnly)&&<p>Los filtros editados aún no se han aplicado a los resultados.</p>}
      {!tickets.length&&!busy?<p>No se encontraron tickets con estos criterios. Consulta otros estados o crea uno nuevo.</p>:
        <ul className="ticket-list ticket-directory">{tickets.map(t=><li key={t.id}><div><strong>Ticket {t.id.slice(0,8)}</strong>{t.customer_name&&<span> · {t.customer_name}</span>}<p className="badge">{stateText[t.status]}{t.overdue?' · Atención: vencido':''}</p>
          <p>{businessDateLabel(t.pickup_date)} a {businessDateLabel(t.due_date)} · {t.units.length} {t.units.length===1?'unidad':'unidades'}</p>
          {t.affected&&<p className="notice">Reserva afectada: {t.affected_reasons.map(r=>affectedText[r]??'Revisar disponibilidad').join('; ')}</p>}</div>
          <strong className="ticket-total"><span className="sr-only">Total del alquiler </span>{money(t.total)}</strong>
          <button type="button" className="ticket-secondary text-action" onClick={()=>void task(()=>openDetail(t.id))} disabled={locked} aria-label={'Ver detalle del ticket '+t.id.slice(0,8)}>Ver detalle</button></li>)}</ul>}
      {next&&<button className="ticket-secondary text-action" type="button" disabled={locked} onClick={()=>void task(()=>list(next))}>Cargar más tickets</button>}
    </>}
    {view==='new'&&<div className="new-ticket"><div>
      <button type="button" className="ticket-secondary text-action" onClick={showList} disabled={locked}>Volver a tickets</button>
      <h2>1. Cliente</h2><label>Cliente registrado<select required value={customer} onChange={e=>setCustomer(e.currentTarget.value)} disabled={locked} {...invalid('customer_id')}>
        <option value="">Selecciona un cliente</option>{customers.map(c=><option value={c.id} key={c.id}>{c.name} · {c.masked_phone}</option>)}</select></label>
      <div className="actions">{customerCursor&&<button type="button" className="ticket-secondary text-action" disabled={locked} onClick={()=>void task(()=>loadCustomers(customerCursor))}>Más clientes</button>}
        <button type="button" className="ticket-secondary" disabled={locked} onClick={()=>setAddCustomer(!addCustomer)}>{addCustomer?'Ocultar nuevo cliente':'Registrar cliente'}</button></div>
      {addCustomer&&<form className="ticket-form" onSubmit={addNewCustomer}><div className="grid ticket-grid">
        <CustomerFields values={{name:customerName,phone,email}} update={(field,value)=>{if(field==='name')setCustomerName(value);else if(field==='phone')setPhone(value);else setEmail(value)}} error={error?{message:error.message,fields:error.fields.map(field=>({field,code:'invalid'}))}:null} disabled={locked}/>
      </div><button disabled={locked||!editing}>Guardar cliente</button></form>}
      <form className="ticket-form" onSubmit={quoteTicket}>
        <h2>2. Modalidad y fechas</h2><div className="grid ticket-grid">
          <label>Modalidad<select value={mode} onChange={e=>{const m=e.currentTarget.value as Mode;setMode(m);if(m==='immediate'){const now=businessToday();setPickup(now);if(due<now)setDue(now);setUnits([]);setUnitCursor(null)}invalidateSelection()}} disabled={locked}>
            <option value="reservation">Reserva anticipada</option><option value="immediate">Alquiler directo (entregar hoy)</option></select></label>
          <DateField label="Fecha de retiro" required min={businessToday()} value={pickup} disabled={locked||mode==='immediate'} onChange={e=>{setPickup(e.currentTarget.value);setUnits([]);setUnitCursor(null);invalidateSelection()}} {...invalid('pickup_date')}/>
          <DateField label="Fecha límite de devolución" required min={pickup} value={due} disabled={locked} onChange={e=>{setDue(e.currentTarget.value);setUnits([]);setUnitCursor(null);invalidateSelection()}} {...invalid('due_date')}/></div>
        <p>Ambas fechas están incluidas en el período del alquiler. Horario del negocio: Ecuador continental.</p>
        {(!isDateRange(pickup,due)||pickup<businessToday())&&<p role="status" className="notice">Las fechas del contexto ya no son válidas. Conservamos el rango seleccionado; corrige las fechas antes de cotizar.</p>}
        <h2>3. Unidades</h2>
        <label>Buscar por SKU (opcional)<input value={sku} maxLength={40} onChange={e=>setSku(e.currentTarget.value)} disabled={locked}/></label>
        <div className="actions"><button type="button" disabled={locked} onClick={()=>void task(()=>loadUnits())}>Consultar disponibilidad</button>
          <button type="button" className="ticket-secondary" disabled={locked||!selected.length} onClick={()=>{setSelected([]);setPieces({});invalidateSelection()}}>Quitar selección</button></div>
        <fieldset className="ticket-fieldset" disabled={locked} {...invalid('unit_ids')}><legend>Seleccionar unidades disponibles ({selected.length} seleccionadas)</legend>
          {!units.length&&<p>Consulta el calendario para ver las unidades. Si llegaste desde inventario, tu selección se conserva.</p>}
          {units.map(u=><label key={u.id} className="ticket-check"><input type="checkbox" checked={selected.includes(u.id)} disabled={(!u.available||u.pricing_ready===false)&&!selected.includes(u.id)} onChange={e=>{
            const checked=e.currentTarget.checked;if(checked&&selected.length===50){setError({message:'El máximo es de 50 unidades.',fields:['unit_ids']});return}
            if(checked)setUnitInfo(before=>({...before,[u.id]:u}));else {const removed=terms.filter(t=>t.unit_id===u.id).map(t=>t.component_id);setPieces(before=>Object.fromEntries(Object.entries(before).filter(([key])=>!removed.includes(key))))}setSelected(before=>checked?[...before,u.id]:before.filter(id=>id!==u.id));invalidateSelection()}}/> {u.sku} · Talla {u.size} · {availability(u)}</label>)}
          {!!selected.length&&<ul className="ticket-selected">{selected.map(id=><li key={id}>{unitTitle(id)}
            <button type="button" className="ticket-secondary" aria-label={'Quitar unidad '+(unitTitle(id))} onClick={()=>{setSelected(before=>before.filter(x=>x!==id));const removed=terms.filter(t=>t.unit_id===id).map(t=>t.component_id);setPieces(before=>Object.fromEntries(Object.entries(before).filter(([key])=>!removed.includes(key))));invalidateSelection()}}>Quitar</button></li>)}</ul>}
        </fieldset>
        {appliedUnitSearch&&<p>Resultado de búsqueda: {appliedUnitSearch}</p>}
        {unitCursor&&<button type="button" className="ticket-secondary text-action" disabled={locked} onClick={()=>void task(()=>loadUnits(unitCursor))}>Más unidades</button>}
        {conflictRecovery&&selected.length>0&&<section className="notice" aria-label="Recuperación de disponibilidad">
          <h3>Reemplazos compatibles</h3><p>Elige una unidad seleccionada para consultar otras de su modelo y talla en las fechas del ticket. Conserva las demás unidades.</p>
          {selected.map(id=><button key={id} type="button" disabled={locked} className="ticket-secondary" onClick={()=>findCompatible(id)}>Buscar reemplazo de {unitTitle(id)}</button>)}
          {recoverySource&&<div><p>Alternativas para {unitTitle(recoverySource)}</p>
            {recoveryOptions.length?<ul className="ticket-list">{recoveryOptions.map(u=><li key={u.id}>{u.sku} · Talla {u.size}<button type="button" disabled={locked} onClick={()=>replaceSelected(u)}>Elegir reemplazo {u.sku}</button></li>)}</ul>:<p>No se encontraron alternativas compatibles en esta página.</p>}
            {recoveryCursor&&<button type="button" disabled={locked} onClick={()=>findCompatible(recoverySource,recoveryCursor)}>Más reemplazos</button>}</div>}
        </section>}
        <button disabled={locked||!editing}>Obtener cotización</button>
      </form>
      </div>{!quoted&&<aside className="summary draft-summary" aria-label="Resumen del borrador">
        <h2>Resumen del ticket</h2>
        <p>{mode==='immediate'?'Alquiler directo':'Reserva anticipada'} · {customers.find(c=>c.id===customer)?.name||'Cliente por seleccionar'}</p>
        <p>{businessDateLabel(pickup)} a {businessDateLabel(due)}</p>
        <h3>Unidades elegidas ({selected.length})</h3>
        <ul>{selected.map(id=><li key={id}>{unitTitle(id)}</li>)}</ul>
        <p>Al cotizar verás el alquiler, el anticipo y la garantía. La disponibilidad se confirma al registrar el ticket.</p>
      </aside>}{quoted&&<form className="ticket-form summary" onSubmit={createTicket}><h2>4. Confirmar cotización</h2>
        <dl className="ticket-money"><dt>Alquiler</dt><dd>{money(quoted.total)}</dd><dt>Anticipo</dt><dd>{money(quoted.advance)}</dd><dt>Saldo de alquiler</dt><dd>{money(quoted.balance)}</dd><dt>Garantía reembolsable</dt><dd>{money(quoted.deposit)}</dd>
          <dt><strong>A registrar ahora</strong></dt><dd><strong>{money(mode==='immediate'?sumMoney(quoted.total,quoted.deposit):quoted.advance)}</strong></dd></dl>
        <p>Válida hasta {new Date(quoted.expires_at).toLocaleTimeString('es-EC',{timeZone:'America/Guayaquil'})}. Una cotización no reserva una unidad.</p>
        {mode==='immediate'&&<PiecesEditor terms={terms} values={pieces} disabled={locked} onChange={editPiece} error={error} unitTitle={unitTitle}/>}
        {positive(mode==='immediate'?sumMoney(quoted.total,quoted.deposit):quoted.advance)&&<label>Referencia del recibo (sin datos de tarjeta)
          <input value={receipt} required pattern={receiptPattern} maxLength={64} onChange={e=>setReceipt(e.currentTarget.value)} disabled={locked} {...invalid('payment_reference')}/></label>}
        <button disabled={locked||!editing}>{mode==='immediate'?'Revisar alquiler directo':'Revisar reserva'}</button>
      </form>}
    </div>}
    {view==='detail'&&detail&&<>
      <div className="actions"><button type="button" className="ticket-secondary text-action" onClick={showList} disabled={locked}>Volver a tickets</button>
        <button type="button" disabled={locked} onClick={()=>void task(()=>openDetail(detail.id))}>Actualizar detalle</button></div>
      <div className="ticket-facts"><div><h2>Ticket {detail.id.slice(0,8)}</h2><details><summary>Identificador completo</summary><p className="ticket-id">{detail.id}</p></details>
      <p><strong>{stateText[detail.status]}</strong>{detail.overdue?' · Vencido':''}</p>
      <p>Retiro {businessDateLabel(detail.pickup_date)} · Devolución {businessDateLabel(detail.due_date)}</p>
      {detail.affected&&<p className="notice">Reserva afectada: {detail.affected_reasons.map(x=>affectedText[x]??'Revisar unidades').join('; ')}</p>}
      </div><dl className="ticket-money"><dt>Alquiler</dt><dd>{money(detail.total)}</dd><dt>Anticipo</dt><dd>{money(detail.advance)}</dd><dt>Saldo</dt><dd>{money(detail.balance)}</dd><dt>Garantía</dt><dd>{money(detail.deposit)}</dd></dl>
      </div><h2>Unidades y piezas</h2><ul className="ticket-list">{detail.units.map(u=><li key={u.unit_id}>{unitTitle(u.unit_id)} · {money(u.price)} · Garantía {money(u.deposit)}</li>)}</ul>
      {detail.components.length>0?<ul>{detail.components.map(p=><li key={p.id}>{p.name}: {p.delivered_qty} entregadas · {conditionText[p.condition_out]} · {unitTitle(p.unit_id)}</li>)}</ul>:
        detail.component_terms.length>0?<ul>{detail.component_terms.map(p=><li key={p.id}>{p.name}: {p.expected_qty} previstas · {unitTitle(p.unit_id)}</li>)}</ul>:<p>Sin piezas registradas.</p>}
      <h2>Movimientos y recibos</h2>{detail.payments.length===0?<p>No hay cobros registrados.</p>:<ul className="ticket-list">{detail.payments.map(p=>
        <li key={p.id}><span>{paymentText[p.kind]??p.kind}: {money(p.amount)} · Ref. {p.receipt_reference}</span></li>)}</ul>}
      {detail.payments_next_cursor&&<button type="button" className="ticket-secondary text-action" disabled={locked} onClick={morePayments}>Más movimientos</button>}
      <h2>Acciones permitidas</h2><div className="actions">
        {detail.status==='reservado'&&<><button type="button" disabled={locked||!editing||detail.pickup_date!==businessToday()} onClick={()=>chooseAction('deliverTicket')}>Registrar entrega</button>
          <button type="button" className="ticket-secondary" disabled={locked||!editing} onClick={()=>chooseAction('reassignUnit')}>Reasignar unidad</button>
          <button type="button" className="ticket-secondary" disabled={locked||!editing} onClick={()=>chooseAction('cancelTicket')}>Cancelar reserva</button></>}
        {detail.status==='alquilado'&&<button type="button" disabled={locked||!editing||detail.overdue} onClick={()=>chooseAction('extendTicket')}>Prorrogar alquiler</button>}
        {(detail.status==='alquilado'||detail.status==='en_inspeccion'||detail.status==='liquidado')&&onReturn&&
          <button type="button" disabled={locked} onClick={()=>onReturn(detail.id)}>{detail.status==='alquilado'?'Registrar devolución':detail.status==='en_inspeccion'?'Continuar devolución':'Consultar liquidación'}</button>}
      </div>
      {detail.status==='reservado'&&detail.pickup_date!==businessToday()&&<p>La entrega se habilita en la fecha de retiro pactada.</p>}
      {detail.overdue&&<p>El alquiler está vencido. No es posible prorrogar retroactivamente.</p>}
      {action&&<form className="ticket-form" onSubmit={lifecycle}>
        <h3>{action==='cancelTicket'?'Cancelar la reserva':action==='deliverTicket'?'Confirmar piezas de entrega':action==='extendTicket'?'Acordar una prórroga':'Reasignar una unidad'}</h3>
        {action==='deliverTicket'&&<>
          <PiecesEditor terms={terms} values={pieces} disabled={locked} onChange={editPiece} error={error} unitTitle={unitTitle}/>
          <p>Saldo más garantía: <strong>{money(sumMoney(detail.balance,detail.deposit))}</strong></p>
          {positive(sumMoney(detail.balance,detail.deposit))&&<label>Referencia del recibo (sin datos de tarjeta)
            <input required value={receipt} pattern={receiptPattern} maxLength={64} disabled={locked} onChange={e=>setReceipt(e.currentTarget.value)} {...invalid('payment_reference')}/></label>}
        </>}
        {action==='extendTicket'&&<>
          <DateField label="Nueva fecha límite" required min={detail.due_date} value={newDue} onChange={e=>{setNewDue(e.currentTarget.value);setExtensionEstimate(null);setConsent(false)}} disabled={locked} {...invalid('new_due')}/>
          <button type="button" onClick={estimateExtension} disabled={locked}>Consultar importe de prórroga</button>
          {extensionEstimate!==null&&<p>Importe adicional según tarifa pactada: <strong>{money(extensionEstimate)}</strong>. El servidor lo recalcula al confirmar.</p>}
          <label className="ticket-check"><input type="checkbox" required checked={consent} onChange={e=>setConsent(e.currentTarget.checked)} disabled={locked||extensionEstimate===null}/> El cliente consiente la nueva fecha y el costo acordado.</label>
          <label>Registrar consentimiento<textarea required minLength={3} maxLength={500} value={reason} onChange={e=>setReason(e.currentTarget.value)} disabled={locked} {...invalid('consent_note')}/></label>
          <label>Referencia del recibo (obligatoria si hay cobro)<input required={extensionEstimate!==null&&positive(extensionEstimate)} value={receipt} pattern={receiptPattern} maxLength={64} disabled={locked} onChange={e=>setReceipt(e.currentTarget.value)} {...invalid('payment_reference')}/></label>
          <p>La aplicación calcula una estimación con las tarifas pactadas recuperadas del servidor. El servidor vuelve a comprobar el precio y la disponibilidad antes de confirmar.</p>
        </>}
        {action==='reassignUnit'&&<>
          <label>Unidad de la reserva<select required value={oldUnit} disabled={locked} onChange={e=>{setOldUnit(e.currentTarget.value);setNewUnit('');setAlternatives([]);setAlternativeCursor(null)}}>
            {detail.units.map(u=><option key={u.unit_id} value={u.unit_id}>{unitTitle(u.unit_id)}</option>)}</select></label>
          <button type="button" disabled={locked} className="ticket-secondary" onClick={()=>loadAlternatives()}>Buscar reemplazos compatibles</button>
          <label>Unidad de reemplazo<select required disabled={locked} value={newUnit} onChange={e=>setNewUnit(e.currentTarget.value)} {...invalid('new_unit_id')}><option value="">Selecciona un reemplazo</option>
            {alternatives.map(u=><option key={u.id} value={u.id}>{u.sku} · {u.size}</option>)}</select></label>
          {alternativeCursor&&<button type="button" className="ticket-secondary text-action" disabled={locked} onClick={()=>loadAlternatives(alternativeCursor)}>Más reemplazos compatibles</button>}
          {!alternatives.length&&<p>Consulta las alternativas de la misma talla y modelo. No se garantiza disponibilidad hasta confirmar.</p>}
        </>}
        {(action==='cancelTicket'||action==='reassignUnit')&&<label>Motivo de la operación<textarea value={reason} required minLength={3} maxLength={500}
          onChange={e=>setReason(e.currentTarget.value)} disabled={locked} {...invalid('reason')}/></label>}
        <div className="actions"><button type="button" className="ticket-secondary" disabled={locked} onClick={()=>setAction(null)}>Volver sin registrar cambios</button>
          <button disabled={locked||!editing}>Revisar operación</button></div>
      </form>}
    </>}
    {confirmation&&<ConfirmationDialog confirmation={confirmation} onCancel={()=>setConfirmation(null)} onConfirm={confirm}/>}
  </section>;
}
