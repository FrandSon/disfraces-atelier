import {Filters} from './Filters';
import {DateInput} from './DateInput';
import {Drawer,CloseDrawer,Concealed,useDrawerDraft,useDrawerDismiss,useHasDrawerDraft,useDrawerPending} from './Drawer';
import {VisualCatalog} from './VisualCatalog';
import {normalize} from './Gallery';
import type {BrowseContext,CatalogChoice,CatalogRoute} from '../workspaceNavigation';
import {useContext,useEffect,useRef,useState,type FormEvent} from 'react';
import type {ApiClient,Role} from '../api';
import type {TicketEntryContext} from './Tickets';
import {CustomerFields,customerPayload,customerIntent,postCustomer,recoverCustomer,customerUncertain,type CustomerIntent} from './CustomerFields';
import {type ScreenProps,type Model,type Unit,type UnitDetail,type Piece,type Problem,
  Field,Notice,Registration,Offline,PageStatus,ModelPicker,useModelOptions,usePage,useMutation,useOnline,withQuery,
  moneyInput,dollars,localProblem,problem,states,conditions,physicalOptions,availability,businessToday,businessDateLabel} from './catalogShared';

type CustomerSummary={id:string;name:string;masked_phone:string};
type Customer=Omit<CustomerSummary,'masked_phone'>&{phone:string;email:string|null};
type PieceDraft={name:string;expected_qty:string;condition:string;replacement_cost:string};
const emptyPiece=():PieceDraft=>({name:'',expected_qty:'1',condition:'bueno',replacement_cost:''});
const initialFilters={sku:'',size:'',category:'',state:'',from:'',to:''};

export function CatalogScreen({api,role,onTicket,activeView=true,route,onRoute,onReplaceRoute,onBack}:ScreenProps&{activeView?:boolean;route?:CatalogRoute;onRoute?:(route:CatalogRoute)=>void;onReplaceRoute?:(route:CatalogRoute)=>void;onBack?:()=>void}){
  const online=useOnline();const [local,setLocal]=useState<CatalogRoute>({section:'visual'});
  const {section:view,modelId,browse:routeBrowse}=route??local;
  const catalogPage=useModelOptions(api,online,25);
  const model=catalogPage.data.items.find(item=>item.id===modelId);
  const remembered=useRef<BrowseContext>({query:'',scroll:0});
  const browse=routeBrowse??remembered.current;
  const setRoute=onRoute??setLocal;
  const [visited,setVisited]=useState<CatalogChoice[]>(['visual']);
  useEffect(()=>{setVisited(before=>before.includes(view)?before:[...before,view])},[view]);
  const replaceRoute=onReplaceRoute??setLocal;
  useEffect(()=>{if(routeBrowse)remembered.current=routeBrowse},[routeBrowse]);
  function visit(next:CatalogChoice){setRoute({section:next,...(next==='visual'?{browse}: {})})}
  function replaceBrowse(next:BrowseContext){remembered.current=next;replaceRoute({section:'visual',browse:next})}
  function showModel(next:Model,context:BrowseContext){
    replaceBrowse(context);
    setRoute({section:'visual',modelId:next.id,browse:context});
  }
  const loaded=(next:CatalogChoice)=>view===next||visited.includes(next);

  return <section className="atelier-screen" aria-labelledby="catalog-title">
    <h1 id="catalog-title">{view==='visual'?'Catálogo visual':view==='inventory'?'Inventario':view==='models'?'Modelos':'Clientes'}</h1>
    <Offline online={online}/>
    <div className="atelier-selector" role="group" aria-label="Apartados del catálogo">
      {([['inventory','Inventario'],['visual','Catálogo visual'],['models','Modelos'],['customers','Clientes']] as const).map(([value,label])=><button type="button" key={value} aria-pressed={view===value} onClick={()=>visit(value)}>{label}</button>)}
    </div>
    {loaded('inventory')&&<div className="motion-tab" hidden={view!=='inventory'}><Inventory api={api} role={role} online={online} onTicket={onTicket}/></div>}
    {loaded('visual')&&<div className="stack motion-tab" hidden={view!=='visual'}>
      <VisualCatalog page={catalogPage} online={online} selectedId={modelId} selected={model} active={activeView&&view==='visual'} browse={browse} onBrowse={replaceBrowse} onSelect={showModel} onBack={onBack??(()=>setRoute({section:'visual',browse}))}/>
      {model&&<Inventory key={model.id} model={model} api={api} role={role} online={online} onTicket={model.active?onTicket:undefined}/>}
    </div>}
    {loaded('models')&&<div className="motion-tab" hidden={view!=='models'}><Models api={api} role={role} online={online}/></div>}
    {loaded('customers')&&<div className="motion-tab" hidden={view!=='customers'}><Customers api={api} online={online} activeView={activeView&&view==='customers'}/></div>}
  </section>;
}

function Customers({api,online,activeView}:{api:ApiClient;online:boolean;activeView:boolean}){
  const [query,setQuery]=useState('');
  const page=usePage<CustomerSummary>(api,'/customers?limit=25',online);
  const [name,setName]=useState('');const [phone,setPhone]=useState('');const [email,setEmail]=useState('');
  const mutation=useMutation();
  const [customerPending,setCustomerPending]=useState<CustomerIntent|null>(null);
  const [contact,setContact]=useState<string|null>(null);const [detail,setDetail]=useState<Customer|null>(null);const [detailError,setDetailError]=useState<Problem|null>(null);
  const [detailBusy,setDetailBusy]=useState(false);const generation=useRef(0);
  useEffect(()=>()=>{generation.current++},[]);
  useEffect(()=>{if(!online||!activeView){generation.current++;setContact(null);setDetail(null);setDetailError(null);setDetailBusy(false);}},[online,activeView]);
  async function viewCustomer(id:string){
    if(!activeView||!online)return;
    const g=++generation.current;setContact(id);setDetailBusy(true);setDetail(null);setDetailError(null);
    try{const result=await api.request<Customer>('/customers/'+encodeURIComponent(id));if(g===generation.current)setDetail(result);}
    catch(e){if(g===generation.current)setDetailError(problem(e));}
    finally{if(g===generation.current)setDetailBusy(false);}
  }
  function submit(e:FormEvent){
    e.preventDefault();
    if(customerPending)return;
    const payload=customerPayload({name,phone,email});
    if(payload.error){mutation.setError(payload.error);return;}
    finishCustomer(customerIntent(payload.body),false);
  }
  function finishCustomer(intent:CustomerIntent,recovery:boolean){
    if(!online||mutation.busy)return;
    setCustomerPending(intent);
    void mutation.run(async()=>{
      try{return await (recovery?recoverCustomer(api,intent):postCustomer(api,intent))}
      catch(e){if(!recovery&&!customerUncertain(e))setCustomerPending(null);throw e}
    },'Cliente registrado.',async()=>{
      setCustomerPending(null);setName('');setPhone('');setEmail('');await page.reload();
    });
  }
  return <>
    <article className="atelier-section"><Registration heading="Clientes registrados" label="Nuevo cliente" busy={mutation.busy||!!customerPending}>
      <h3>Registrar cliente</h3><p>No solicites documentos de identidad, domicilio ni datos de pago.</p>
      <form onSubmit={submit}><fieldset disabled={!online||mutation.busy||!!customerPending}>
        <div className="atelier-grid">
          <CustomerFields values={{name,phone,email}} update={(field,value)=>{if(field==='name')setName(value);else if(field==='phone')setPhone(value);else setEmail(value)}} error={mutation.error} disabled={!online||mutation.busy||!!customerPending}/>
        </div><div className="atelier-actions"><button type="submit">{mutation.busy?'Registrando…':'Registrar cliente'}</button></div>
      </fieldset><Notice error={mutation.error} success={mutation.success}/></form>
      {customerPending&&<div className="atelier-warning" role="status"><p>Registro de cliente pendiente de comprobar. No lo crees por segunda vez. Consultaremos su resultado antes de enviar la intención original.</p><button type="button" disabled={!online||mutation.busy} onClick={()=>finishCustomer(customerPending,true)}>Comprobar registro de cliente</button></div>}
    </Registration>
<p>{page.data.items.length} clientes cargados · Teléfonos protegidos hasta consultar el contacto.</p>
      <label>Buscar entre clientes cargados<input type="search" value={query} onChange={e=>{setQuery(e.target.value);generation.current++;setContact(null);setDetail(null);setDetailBusy(false)}}/></label>
      {query&&!page.data.items.some(c=>normalize(c.name).includes(normalize(query)))&&<p role="status">Sin coincidencias en los clientes cargados.</p>}
      <ul className="atelier-card-list directory customers">{page.data.items.filter(c=>normalize(c.name).includes(normalize(query))).map(c=><li className="atelier-record" key={c.id}><div className="atelier-record-top"><strong>{c.name}</strong><span>{c.masked_phone}</span></div><div className="atelier-actions"><button type="button" disabled={!online} className="atelier-secondary text-action" aria-haspopup="dialog" aria-label={`Ver contacto de ${c.name}`} onClick={e=>{e.currentTarget.focus();void viewCustomer(c.id)}}>Ver contacto</button></div></li>)}</ul>
      <PageStatus page={page} online={online} more={query?'Buscar en los siguientes clientes':undefined} empty="Todavía no hay clientes registrados."/>
      {contact&&online&&activeView&&<Drawer compact label="Contacto del cliente" onDismiss={()=>{generation.current++;setContact(null);setDetail(null);setDetailError(null);setDetailBusy(false)}}>
        <div className="atelier-record-top"><h2>Contacto del cliente</h2><CloseDrawer onClick={()=>{generation.current++;setContact(null);setDetail(null)}}>Ocultar contacto</CloseDrawer></div>
        {detailBusy&&<p role="status">Consultando contacto…</p>}<Notice error={detailError}/>
        {detailError&&<button type="button" disabled={detailBusy} onClick={()=>void viewCustomer(contact)}>Volver a consultar contacto</button>}
        {detail&&<section className="contact-details"><h3>{detail.name}</h3><dl><div><dt>Teléfono</dt><dd>{detail.phone}</dd></div><div><dt>Correo</dt><dd>{detail.email??'No registrado'}</dd></div></dl></section>}
      </Drawer>}
    </article>
  </>;
}

function Models({api,role,online}:{api:ApiClient;role:Role;online:boolean}){
  const page=usePage<Model>(api,'/models?limit=25',online);const mutation=useMutation();
  const [name,setName]=useState('');const [category,setCategory]=useState('');const [description,setDescription]=useState('');
  const [editing,setEditing]=useState<Model|null>(null);
  const [query,setQuery]=useState('');
  const results=page.data.items.filter(m=>normalize(m.name+' '+m.category).includes(normalize(query)));
  async function modelSaved(){
    window.dispatchEvent(new Event('atelier:models-updated'));
    await page.reload();
  }
  function submit(e:FormEvent){e.preventDefault();
    if(!name.trim()||!category.trim()){mutation.setError(localProblem('Indica nombre y categoría.'));return;}
    void mutation.run(()=>api.request('/models',{method:'POST',body:{name:name.trim(),category:category.trim(),description}}),'Modelo registrado.',async()=>{setName('');setCategory('');setDescription('');await modelSaved();});
  }
  return <>
    <article className="atelier-section"><Registration heading="Modelos disponibles" label="Nuevo modelo" busy={mutation.busy}>
      <h3>Registro de modelo</h3><p>Nombre y categoría son obligatorios. La descripción es opcional. La tarifa se establece por separado.</p>
      <form onSubmit={submit}><fieldset disabled={!online||mutation.busy}><div className="atelier-grid">
        <Field label="Nombre del modelo" name="name" error={mutation.error}>{a=><input {...a} required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/>}</Field>
        <Field label="Categoría" name="category" error={mutation.error}>{a=><input {...a} required maxLength={80} value={category} onChange={e=>setCategory(e.target.value)}/>}</Field>
        </div><Field label="Descripción" name="description" error={mutation.error}>{a=><textarea {...a} maxLength={1000} value={description} onChange={e=>setDescription(e.target.value)}/>}</Field>
        <div className="atelier-actions"><button type="submit">{mutation.busy?'Registrando…':'Registrar modelo'}</button></div>
      </fieldset><Notice error={mutation.error} success={mutation.success}/></form>
    </Registration>
<label>Buscar en la lista de modelos<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <p role="status">{results.length} de {page.data.items.length} modelos cargados</p>
    <ul className="atelier-card-list directory models">
      {results.map(m=><li key={m.id} className="atelier-record"><div className="atelier-record-top"><strong>{m.name}</strong><span className={`atelier-badge ${m.active?'ready':'wait'}`}>{m.active?'Activo':'Inactivo'}</span></div><p>{m.category}{m.description?' · '+m.description:''}</p>{role==='administrador'&&<div className="atelier-actions"><button type="button" className="atelier-secondary text-action" disabled={!online||page.loading} aria-haspopup="dialog" aria-label={`Editar modelo ${m.name}`} onClick={e=>{e.currentTarget.focus();setEditing(m)}}>Editar modelo</button></div>}</li>)}
    </ul><PageStatus page={page} online={online} more={query?'Buscar en los siguientes modelos':undefined} empty="No hay modelos registrados."/>
    {editing&&role==='administrador'&&<Drawer label={'Editar '+editing.name} resume onDismiss={()=>setEditing(null)}><ModelEditor key={editing.id+':'+editing.version} model={editing} api={api} online={online} onClose={()=>setEditing(null)} onSaved={modelSaved}/></Drawer>}
    </article>
  </>;
}
function ModelEditor({model,api,online,onClose,onSaved}:{model:Model;api:ApiClient;online:boolean;onClose:()=>void;onSaved:()=>Promise<void>}){
  const [name,setName]=useState(model.name),[category,setCategory]=useState(model.category),[description,setDescription]=useState(model.description),[active,setActive]=useState(model.active);
  const [version,setVersion]=useState(model.version);const [confirmed,setConfirmed]=useState(false);const mutation=useMutation();
  const [baseline,setBaseline]=useState({name:model.name,category:model.category,description:model.description,active:model.active});
  const dismiss=useDrawerDismiss(onClose);
  useDrawerDraft(name!==baseline.name||category!==baseline.category||description!==baseline.description||active!==baseline.active);
  function submit(e:FormEvent){e.preventDefault();if(!confirmed)return;
    if(!name.trim()||!category.trim()){mutation.setError(localProblem('Indica nombre y categoría.'));return;}
    void mutation.run(()=>api.request<{version:number}>('/models/'+model.id,{method:'PATCH',body:{name:name.trim(),category:category.trim(),description,active,version},reauthPurpose:'updateModel'}),'Modelo actualizado.',async value=>{setVersion(value.version);setConfirmed(false);setBaseline({name,category,description,active});await onSaved();});
  }
  return <section className="atelier-record" aria-label="Edición de modelo"><div className="atelier-record-top"><h2>Editar {model.name}</h2><CloseDrawer onClick={onClose}>Cerrar edición</CloseDrawer></div>
    <form onSubmit={submit}><fieldset disabled={!online||mutation.busy}><div className="atelier-grid">
      <Field label="Nombre" name="name" error={mutation.error}>{a=><input {...a} required maxLength={120} value={name} onChange={e=>{setName(e.target.value);setConfirmed(false)}}/>}</Field>
      <Field label="Categoría del modelo" name="category" error={mutation.error}>{a=><input {...a} required maxLength={80} value={category} onChange={e=>{setCategory(e.target.value);setConfirmed(false)}}/>}</Field>
      </div><Field label="Descripción del modelo" name="description" error={mutation.error}>{a=><textarea {...a} maxLength={1000} value={description} onChange={e=>{setDescription(e.target.value);setConfirmed(false)}}/>}</Field>
      <div className="model-status"><label className="atelier-check"><input type="checkbox" checked={active} aria-describedby="model-active-hint" onChange={e=>{setActive(e.target.checked);setConfirmed(false);}}/>Modelo activo</label>
       <p id="model-active-hint">Desactivar impide nuevas asignaciones. Se conserva el historial.</p></div>
      <label className="atelier-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} required/>Confirmo estos cambios.</label>
      <div className="atelier-actions"><button disabled={!confirmed} type="submit">Guardar modelo</button></div>
    </fieldset><Notice error={mutation.error} success={mutation.success}/></form>
    {mutation.error?.status===409&&<button type="button" className="atelier-secondary" onClick={()=>{void onSaved();dismiss();}}>Cerrar y consultar versión actual</button>}
  </section>;
}

function Inventory({api,role,online,onTicket,model}:{model?:Model;api:ApiClient;role:Role;online:boolean;onTicket?:(entry:TicketEntryContext)=>void}){
  const [filters,setFilters]=useState(initialFilters);const [applied,setApplied]=useState(initialFilters);
  const [filterError,setFilterError]=useState<Problem|null>(null);
  const page=usePage<Unit>(api,withQuery('/units',{...applied,model_id:model?.id,limit:25}),online);
  const models=useModelOptions(api,online&&!model);
  const [selected,setSelected]=useState<string|null>(null);const [creating,setCreating]=useState(false);const [suspended,setSuspended]=useState(false);
  const concealed=useContext(Concealed);

  const onSaved=async()=>{await page.reload();};
  function filterSubmit(e:FormEvent){
    e.preventDefault();setFilterError(null);
    if(Boolean(filters.from)!==Boolean(filters.to)||filters.from&&filters.to&&(filters.from>filters.to||Date.parse(filters.to)-Date.parse(filters.from)>365*86400000)){
      setFilterError(localProblem('Indica ambas fechas, en orden y con un intervalo máximo de 366 días.','to'));return;
    }
    if(JSON.stringify(filters)===JSON.stringify(applied))void page.reload();else setApplied({...filters});
  }
  return <>
    <article className="atelier-section inventory"><div className="atelier-record-top"><h2>Disponibilidad del inventario</h2>
      {!model&&<button type="button" aria-haspopup="dialog" disabled={!online} onClick={e=>{e.currentTarget.focus();setCreating(true)}}>{suspended?'Recuperar registro pendiente':'Nueva unidad'}</button>}</div><p>La agenda y la condición física son distintas. La confirmación del ticket verifica disponibilidad nuevamente.</p>
      <Filters label="Filtros de inventario"><form onSubmit={filterSubmit}><fieldset disabled={!online||page.loading}>
        <div className="atelier-grid">
          <Field label="SKU" name="sku">{a=><input {...a} maxLength={40} value={filters.sku} onChange={e=>setFilters({...filters,sku:e.target.value.toUpperCase()})}/>}</Field>
          <Field label="Talla" name="size">{a=><input {...a} maxLength={30} value={filters.size} onChange={e=>setFilters({...filters,size:e.target.value})}/>}</Field>
          {!model&&<Field label="Categoría del inventario" name="category">{a=><input {...a} maxLength={80} value={filters.category} onChange={e=>setFilters({...filters,category:e.target.value})}/>}</Field>}
          <Field label="Estado" name="state">{a=><select {...a} value={filters.state} onChange={e=>setFilters({...filters,state:e.target.value})}><option value="">Todos</option>{Object.entries(states).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>}</Field>
          <Field label="Desde (salida)" name="from" error={filterError}>{a=><DateInput {...a} value={filters.from} onChange={e=>setFilters({...filters,from:e.target.value})}/>}</Field>
          <Field label="Hasta (devolución incluida)" name="to" error={filterError}>{a=><DateInput {...a} min={filters.from||undefined} value={filters.to} onChange={e=>setFilters({...filters,to:e.target.value})}/>}</Field>
        </div><div className="atelier-actions"><button type="submit">Consultar disponibilidad</button><button type="button" className="atelier-secondary text-action" onClick={()=>{setFilters(initialFilters);setApplied(initialFilters);setFilterError(null);}}>Limpiar filtros</button></div>
      </fieldset><Notice error={filterError}/></form></Filters>
      <p role="status">Consulta aplicada: {applied.from&&applied.to?businessDateLabel(applied.from)+' a '+businessDateLabel(applied.to):'hoy'}{applied.sku?' · SKU '+applied.sku:''}{applied.size?' · Talla '+applied.size:''}{applied.category?' · Categoría '+applied.category:''}{applied.state?' · '+(states[applied.state]??applied.state):''}.</p>
      {JSON.stringify(filters)!==JSON.stringify(applied)&&<p>Los filtros editados todavía no se han aplicado a estos resultados.</p>}
      {applied.from&&applied.from<businessToday()&&<p>Consulta histórica: para iniciar un ticket, consulta fechas desde hoy.</p>}
      <ul className="atelier-card-list" aria-label="Unidades del inventario">
      {page.data.items.map(u=><li key={u.id} className="atelier-record">
        <div className="atelier-record-top"><strong>{u.sku}</strong><span className={`atelier-badge ${u.available&&u.pricing_ready!==false?'ready':'wait'}`}>{u.available&&u.pricing_ready!==false?'✓ Disponible':availability(u)}</span></div>
        <p>{model?.name??models.data.items.find(m=>m.id===u.model_id)?.name??'Unidad de inventario'} · Talla {u.size}</p>
        <dl><div><dt>Agenda</dt><dd>{u.state==='disponible'?availability(u):states[u.state]??u.state}</dd></div><div><dt>Condición física</dt><dd>{states[u.physical_state]??u.physical_state}</dd></div></dl>
        <div className="atelier-actions"><button type="button" disabled={!online} className="atelier-secondary text-action" aria-haspopup="dialog" aria-label={`Ver detalles de ${u.sku}`} onClick={e=>{e.currentTarget.focus();setSelected(u.id)}}>Ver detalles</button>
        {onTicket&&<button type="button" disabled={!online||!u.available||u.pricing_ready===false||!!(applied.from&&applied.from<businessToday())||page.loading} aria-label={`Añadir a ticket: ${u.sku}`} onClick={()=>onTicket({unitId:u.id,sku:u.sku,modelId:u.model_id,size:u.size,...(applied.from&&applied.to?{pickupDate:applied.from,dueDate:applied.to}:{})})}>Añadir a ticket</button>}</div>
      </li>)}</ul><PageStatus page={page} online={online} empty="No hay unidades que coincidan con estos filtros."/>
    </article>
    {selected&&<Drawer wide resume label="Detalle de unidad" onDismiss={()=>setSelected(null)}>
      <UnitEditor key={selected} id={selected} api={api} role={role} online={online} onClose={()=>setSelected(null)} onSaved={onSaved}/>
    </Drawer>}
    {(creating||suspended)&&<Concealed.Provider value={concealed||!creating}><Drawer wide resume label="Nueva unidad" onDismiss={()=>{setCreating(false);setSuspended(false)}} onSuspend={()=>{setCreating(false);setSuspended(true)}}>
      <div className="atelier-record-top"><h2>Nueva unidad</h2><CloseDrawer onClick={()=>setCreating(false)}>Cerrar formulario</CloseDrawer></div>
      <p>Usa un SKU único por unidad. Solo el administrador puede registrar accesorios.</p>
      <CreateUnit api={api} role={role} online={online} models={models} onSaved={onSaved}/>
    </Drawer></Concealed.Provider>}
  </>;
}

function PieceInputs({draft,setDraft,error,prefix,path=''}:{draft:PieceDraft;setDraft:(v:PieceDraft)=>void;error?:Problem|null;prefix:string;path?:string}){
  return <div className="atelier-grid">
    <Field label={`${prefix}: nombre`} name={path+"name"} error={error}>{a=><input {...a} required maxLength={120} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/>}</Field>
    <Field label={`${prefix}: cantidad`} name={path+"expected_qty"} error={error}>{a=><input {...a} type="number" required min="1" max="1000" step="1" value={draft.expected_qty} onChange={e=>setDraft({...draft,expected_qty:e.target.value})}/>}</Field>
    <Field label={`${prefix}: condición`} name={path+"condition"} error={error}>{a=><select {...a} value={draft.condition} onChange={e=>setDraft({...draft,condition:e.target.value})}>{Object.entries(conditions).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>}</Field>
    <Field label={`${prefix}: reposición USD`} name={path+"replacement_cost"} error={error} hint="Ej. 12.50">{a=><input {...a} inputMode="decimal" required maxLength={14} value={draft.replacement_cost} onChange={e=>setDraft({...draft,replacement_cost:e.target.value})}/>}</Field>
  </div>;
}
function piecePayload(draft:PieceDraft){
  const cost=moneyInput(draft.replacement_cost),qty=Number(draft.expected_qty);
  if(!draft.name.trim()||cost===null||!Number.isInteger(qty)||qty<1||qty>1000)return null;
  return {name:draft.name.trim(),expected_qty:qty,condition:draft.condition,replacement_cost:cost};
}
function CreateUnit({api,role,online,models,onSaved}:{api:ApiClient;role:Role;online:boolean;models:ReturnType<typeof usePage<Model>>;onSaved:()=>Promise<void>}){
  const [model,setModel]=useState(''),[sku,setSku]=useState(''),[size,setSize]=useState('');
  const [pieces,setPieces]=useState<{key:number;draft:PieceDraft}[]>([]);const nextKey=useRef(0);
  const mutation=useMutation();
  const [check,setCheck]=useState<'idle'|'uncertain'|'found'|'absent'>('idle');
  const uncertain=check==='uncertain'||check==='found';
  useDrawerDraft(check!=='found'&&!!(model||sku||size||pieces.length),check==='uncertain');
  function reconcile(){
    void mutation.run(async()=>{
      const result=await api.request<{items:Unit[]}>(withQuery('/units',{sku,limit:1}));
      const exists=result.items.some(item=>item.sku===sku);
      setCheck(exists?'found':'absent');
      if(exists)await onSaved();
    },'Consulta de inventario completada.');
  }
  function submit(e:FormEvent){e.preventDefault();
    if(uncertain)return;
    setCheck('idle');
    if(!model||!size.trim()||!/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(sku)){mutation.setError(localProblem('Verifica SKU, modelo y talla.'));return;}
    const parsed=pieces.map(p=>piecePayload(p.draft));
    const bad=parsed.findIndex(p=>p===null);
    if(bad>=0){
      const draft=pieces[bad]!.draft;
      const field=!draft.name.trim()?'name':moneyInput(draft.replacement_cost)===null?'replacement_cost':'expected_qty';
      mutation.setError(localProblem('Revisa el nombre, cantidad o valor del accesorio indicado.','components.'+bad+'.'+field));return;
    }
    const names=parsed.map(p=>p?.name);
    const duplicate=names.findIndex((name,i)=>names.indexOf(name)!==i);
    if(duplicate>=0){mutation.setError(localProblem('Otro accesorio usa este nombre. Usa un nombre diferente para identificarlo.','components.'+duplicate+'.name'));return;}
    if(role!=='administrador'&&pieces.length){mutation.setError(localProblem('Solo el administrador registra accesorios.'));return;}
    void mutation.run(async()=>{
      try{
        return await api.request('/units',{method:'POST',body:{sku,model_id:model,size:size.trim(),components:parsed},...(parsed.length?{reauthPurpose:'createUnit'}:{})});
      }catch(e){
        const {status,code}=problem(e);
        if(code!=='cancelled'&&(!status||status>=500||status===408))setCheck('uncertain');
        throw e;
      }
    },'Unidad registrada.',async()=>{setSku('');setSize('');setModel('');setPieces([]);await onSaved();});
  }
  return <form onSubmit={submit}><fieldset disabled={!online||mutation.busy||uncertain}>
    <div className="atelier-grid">
      <Field label="SKU de la unidad" name="sku" error={mutation.error} hint="Letras mayúsculas, números, guion o guion bajo.">{a=><input {...a} required maxLength={40} pattern="[A-Z0-9][A-Z0-9_\-]{0,39}" value={sku} onChange={e=>{setCheck('idle');setSku(e.target.value.toUpperCase())}}/>}</Field>
      <ModelPicker models={models} value={model} onChange={setModel} error={mutation.error} onlyActive disabled={!online||mutation.busy||uncertain}/>
      <Field label="Talla de la unidad" name="size" error={mutation.error}>{a=><input {...a} required maxLength={30} value={size} onChange={e=>setSize(e.target.value)}/>}</Field>
    </div>
    {role==='administrador'?<>
      <h3>Accesorios incluidos</h3>
      {pieces.map((p,i)=><section className="atelier-record" key={p.key}><PieceInputs draft={p.draft} prefix={`Accesorio ${i+1}`} path={`components.${i}.`} error={mutation.error} setDraft={draft=>setPieces(old=>old.map(x=>x.key===p.key?{...x,draft}:x))}/><div className="atelier-actions"><button type="button" className="atelier-secondary text-action" onClick={()=>setPieces(old=>old.filter(x=>x.key!==p.key))}>Quitar accesorio {i+1}</button></div></section>)}
      <div className="atelier-actions"><button type="button" className="atelier-secondary" disabled={pieces.length>=100} onClick={()=>setPieces(old=>[...old,{key:nextKey.current++,draft:emptyPiece()}])}>Añadir accesorio</button></div>
    </>:<p className="atelier-warning">Registra únicamente unidades que no incluyen accesorios. Solicita al administrador el registro y valoración de piezas antes de ofrecerlas.</p>}
    <div className="atelier-actions"><button type="submit">{mutation.busy?'Registrando…':'Registrar unidad'}</button></div>
  </fieldset><Notice error={mutation.error} success={mutation.success}/>
    {uncertain&&<div role="status" className="atelier-warning">
      {check==='found'?<p>{sku} ya figura en el inventario. Cierra el formulario y revisa los detalles antes de continuar.</p>:
        <><p>El alta pudo completarse. Consulta el SKU antes de volver a enviar.</p>
        <button type="button" disabled={!online||mutation.busy} onClick={reconcile}>Comprobar SKU</button></>}
    </div>}
    {check==='absent'&&<p role="status">El SKU todavía no figura en el inventario. Puedes volver a intentarlo con el mismo código.</p>}
  </form>;
}

function UnitEditor({id,api,role,online,onClose,onSaved}:{id:string;api:ApiClient;role:Role;online:boolean;onClose:()=>void;onSaved:()=>Promise<void>}){
  const [unit,setUnit]=useState<UnitDetail|null>(null);const [loading,setLoading]=useState(false);const [error,setError]=useState<Problem|null>(null);
  const [detailStatus,setDetailStatus]=useState('');
  const [versionConflict,setVersionConflict]=useState(false);const unitSnapshot=useRef<UnitDetail|null>(null);
  const hasDraft=useHasDrawerDraft();const dismiss=useDrawerDismiss(onClose);
  const generation=useRef(0);const titleRef=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{titleRef.current?.focus();},[]);
  async function reload(afterSaved=false){
    if(!online)return false;
    const g=++generation.current;setLoading(true);setError(null);
    try{
      const data=await api.request<UnitDetail>('/units/'+encodeURIComponent(id));
      if(g!==generation.current)return false;
      if(!afterSaved&&unitSnapshot.current&&data.version!==unitSnapshot.current.version&&hasDraft()){
        setVersionConflict(true);setDetailStatus('La versión de la unidad ha cambiado. Revisa tus borradores en modo lectura; ciérralos y confirma el descarte antes de consultar la versión nueva.');return false;
      }
      unitSnapshot.current=data;setVersionConflict(false);setUnit(data);return true;
    }catch(e){if(g===generation.current)setError(problem(e));return false}
    finally{if(g===generation.current)setLoading(false)}
  }
  useEffect(()=>{if(online)void reload();else{generation.current++;setLoading(false);}
    return()=>{generation.current++;};
  // Las dependencias definen una lectura nueva o cancelan la anterior.
  },[id,api,online]);
  async function refresh(){
    setDetailStatus('Consultando versión actualizada…');
    const ok=await reload(true);await onSaved();
    if(ok)setDetailStatus('Consulta de actualización terminada.');
    else{setVersionConflict(true);setDetailStatus('Cambio guardado. No se pudo recuperar la versión actual; consulta antes de editar de nuevo.')}
  }
  async function refreshConflict(){
    const ok=await reload(false);
    if(ok){await onSaved();setDetailStatus('Consulta de actualización terminada.')}
  }
  return <article className="atelier-section"><div className="atelier-record-top"><h2 ref={titleRef} tabIndex={-1}>Detalle de unidad</h2><CloseDrawer onClick={onClose}>Cerrar detalle</CloseDrawer></div>
    {loading&&<p role="status">Cargando detalle…</p>}{detailStatus&&<p role="status">{detailStatus}</p>}<Notice error={error}/>
    {error&&<button type="button" disabled={!online||loading} onClick={()=>void reload()}>Volver a consultar detalle</button>}
    {!online&&<p role="status">Sin conexión. El borrador permanece en memoria; vuelve a conectar para revisar los datos.</p>}
    {versionConflict&&<button type="button" disabled={!online||loading} onClick={dismiss}>Cerrar detalle para revisar la versión actual</button>}
    {unit&&<div className="unit-detail-body" hidden={!online}><div className="unit-summary"><h3>{unit.sku}</h3><p>Talla {unit.size} · {states[unit.physical_state]??unit.physical_state}</p></div>
      <UnitChange key={unit.id+':'+unit.version} unit={unit} api={api} role={role} online={online&&!loading} readOnly={versionConflict} onSaved={refresh} onConflict={refreshConflict}/>
      <h3>Accesorios</h3>
      {!unit.components.length&&<p>No hay accesorios registrados.</p>}
      <ul className="atelier-card-list">{unit.components.map(piece=><li className="atelier-record" key={piece.id}><div className="atelier-record-top"><strong>{piece.name}</strong><span className={`atelier-badge ${piece.active?'ready':'wait'}`}>{piece.active?'Activo':'Inactivo'}</span></div>
        <dl><div><dt>Cantidad</dt><dd>{piece.expected_qty}</dd></div><div><dt>Condición</dt><dd>{conditions[piece.condition]??piece.condition}</dd></div><div><dt>Reposición</dt><dd>{dollars(piece.replacement_cost)}</dd></div></dl>
        {role==='administrador'&&<PieceEditor key={piece.id+':'+unit.version} piece={piece} unit={unit} api={api} online={online&&!loading} readOnly={versionConflict} onSaved={refresh} onConflict={refreshConflict}/>}
      </li>)}</ul>
      {role==='administrador'&&unit.components.length<100&&<PieceEditor key={'new:'+unit.version} unit={unit} api={api} online={online&&!loading} readOnly={versionConflict} onSaved={refresh} onConflict={refreshConflict}/>}
    </div>}
  </article>;
}
function UnitChange({unit,api,role,online,readOnly,onSaved,onConflict}:{unit:UnitDetail;api:ApiClient;role:Role;online:boolean;readOnly:boolean;onSaved:()=>Promise<void>;onConflict:()=>Promise<void>}){
  const [size,setSize]=useState(unit.size),[state,setState]=useState(unit.physical_state),[reason,setReason]=useState(''),[confirm,setConfirm]=useState(false);
  const mutation=useMutation();const pending=useDrawerPending();const locked=['pendiente_inspeccion','dado_de_baja'].includes(unit.physical_state);
  const changed=size.trim()!==unit.size||state!==unit.physical_state;
  const otherDrafts=useDrawerDraft(changed||!!reason);
  function submit(e:FormEvent){e.preventDefault();
    if(readOnly||pending)return;
    if(otherDrafts()){mutation.setError(localProblem('Guarda o descarta primero el otro borrador de esta unidad.'));return}
    if(!changed||!size.trim()||reason.trim().length<3||!confirm){mutation.setError(localProblem('Indica un cambio, motivo y confirmación.','reason'));return;}
    void mutation.run(()=>api.request('/units/'+unit.id,{method:'PATCH',body:{version:unit.version,reason:reason.trim(),...(size.trim()!==unit.size?{size:size.trim()}:{}),...(state!==unit.physical_state?{physical_state:state}:{})},...(state==='dado_de_baja'?{reauthPurpose:'updateUnit'}:{})}),'Unidad actualizada.',onSaved);
  }
  return <section className="atelier-record"><h3>Actualizar talla o condición</h3>
    {locked?<p>Esta condición no se cambia desde inventario. Consulta la liquidación o la baja registrada.</p>:<>
    <form onSubmit={submit}><fieldset disabled={!online||mutation.busy||pending||readOnly}>
      <div className="atelier-grid"><Field label="Talla actualizada" name="size" error={mutation.error}>{a=><input {...a} required maxLength={30} value={size} onChange={e=>{setSize(e.target.value);setConfirm(false);}}/>}</Field>
      <Field label="Condición física" name="physical_state" error={mutation.error}>{a=><select {...a} value={state} onChange={e=>{setState(e.target.value);setConfirm(false);}}>{physicalOptions.filter(s=>s!=='dado_de_baja'||role==='administrador').map(s=><option key={s} value={s}>{states[s]}</option>)}</select>}</Field></div>
      <Field label="Motivo del cambio" name="reason" error={mutation.error}>{a=><textarea {...a} required minLength={3} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/>}</Field>
      {state==='dado_de_baja'&&<p className="atelier-warning">Baja definitiva: impide nuevas asignaciones. Las reservas vigentes no se cancelan automáticamente.</p>}
      <label className="atelier-check"><input type="checkbox" required checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>Confirmo el cambio de la unidad.</label>
      <div className="atelier-actions"><button type="submit" disabled={!changed||!confirm}>Guardar unidad</button><button type="button" className="atelier-secondary text-action" onClick={()=>{setSize(unit.size);setState(unit.physical_state);setReason('');setConfirm(false);mutation.clear()}}>Restablecer campos</button></div>
    </fieldset><Notice error={mutation.error} success={mutation.success}/></form>
    {mutation.error?.status===409&&<button type="button" className="atelier-secondary" disabled={!online||pending||readOnly} onClick={()=>void onConflict()}>Consultar versión actual</button>}
    </>}
  </section>;
}
function PieceEditor({piece,unit,api,online,readOnly,onSaved,onConflict}:{piece?:Piece;unit:UnitDetail;api:ApiClient;online:boolean;readOnly:boolean;onSaved:()=>Promise<void>;onConflict:()=>Promise<void>}){
  const [open,setOpen]=useState(false),[draft,setDraft]=useState<PieceDraft>(piece?{name:piece.name,expected_qty:String(piece.expected_qty),condition:piece.condition,replacement_cost:piece.replacement_cost}:emptyPiece());
  const [active,setActive]=useState(piece?.active??true),[confirm,setConfirm]=useState(false);const mutation=useMutation();const pending=useDrawerPending();
  const otherDrafts=useDrawerDraft(JSON.stringify(draft)!==JSON.stringify(piece?{name:piece.name,expected_qty:String(piece.expected_qty),condition:piece.condition,replacement_cost:piece.replacement_cost}:emptyPiece())||active!==(piece?.active??true));
  function submit(e:FormEvent){e.preventDefault();if(readOnly||pending)return;if(otherDrafts()){mutation.setError(localProblem('Guarda o descarta primero el otro borrador de esta unidad.'));return}const payload=piecePayload(draft);
    if(!payload||!confirm){mutation.setError(localProblem('Revisa los datos y confirma el cambio.'));return;}
    const path='/units/'+unit.id+'/components'+(piece?'/'+piece.id:'');
    void mutation.run(()=>api.request(path,{method:piece?'PATCH':'POST',body:{...payload,version:unit.version,...(piece?{active}:{})},reauthPurpose:piece?'updateComponent':'createComponent'}),piece?'Accesorio actualizado.':'Accesorio registrado.',onSaved);
  }
  return <section><div className="atelier-actions"><button type="button" className={piece||open?'atelier-secondary text-action':'atelier-secondary'} aria-expanded={open} disabled={!online||pending||['pendiente_inspeccion','dado_de_baja'].includes(unit.physical_state)} onClick={()=>setOpen(!open)}>{open?'Ocultar accesorio (conservar borrador)':piece?'Editar '+piece.name:'Agregar accesorio'}</button></div>
    {open&&<form onSubmit={submit}><fieldset disabled={!online||mutation.busy||pending||readOnly}>
      <PieceInputs draft={draft} setDraft={d=>{setDraft(d);setConfirm(false);}} error={mutation.error} prefix={piece?'Editar accesorio':'Nuevo accesorio'}/>
      {piece&&<label className="atelier-check"><input type="checkbox" checked={active} onChange={e=>{setActive(e.target.checked);setConfirm(false);}}/>Accesorio activo</label>}
      <p>Los cambios solo afectan contratos futuros; se conservan piezas y costos confirmados en el historial.</p>
      <label className="atelier-check"><input type="checkbox" required checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>Confirmo los datos del accesorio.</label>
      <div className="atelier-actions"><button type="submit" disabled={!confirm}>Guardar accesorio</button><button type="button" className="atelier-secondary" onClick={()=>{setDraft(piece?{name:piece.name,expected_qty:String(piece.expected_qty),condition:piece.condition,replacement_cost:piece.replacement_cost}:emptyPiece());setActive(piece?.active??true);setConfirm(false);setOpen(false);mutation.clear()}}>Descartar borrador de accesorio</button></div>
    </fieldset><Notice error={mutation.error} success={mutation.success}/>{mutation.error?.status===409&&<button type="button" className="atelier-secondary" disabled={!online||pending||readOnly} onClick={()=>void onConflict()}>Consultar versión actual</button>}</form>}
  </section>;
}
