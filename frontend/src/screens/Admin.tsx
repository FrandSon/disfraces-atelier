import {DateInput} from './DateInput';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import type {ApiClient,Role} from '../api';
import {type ScreenProps,type Model,Field,Notice,Registration,Offline,PageStatus,ModelPicker,usePage,useMutation,useOnline,
  withQuery,moneyInput,dollars,businessToday,businessDateLabel,localProblem} from './catalogShared';

type Staff={id:string;username:string;role:Role;active:boolean;locked:boolean;version:number};
type Tariff={id:string;model_id:string;valid_from:string;base_days:number;base_price:string;extra_day:string;late_day:string;cleaning:string;repair:string;advance_pct:string;deposit:string};
type OneTimeCode={kind:'activación'|'restablecimiento';value:string;username:string};
const roleLabel:Record<Role,string>={empleado:'Empleado',administrador:'Administrador'};

export function AdminScreen({api,role,currentUserId,activeView=true}:ScreenProps&{currentUserId?:string;activeView?:boolean}){
  if(role!=='administrador')return <section className="atelier-screen"><h1>Administración</h1><p role="alert">Acceso reservado a administradores.</p></section>;
  return <AdminContent api={api} currentUserId={currentUserId} activeView={activeView}/>;
}
function AdminContent({api,currentUserId,activeView}:{api:ApiClient;currentUserId?:string;activeView:boolean}){
  const online=useOnline(),[view,setView]=useState<'staff'|'tariffs'>('staff');
  const [tariffsVisited,setTariffsVisited]=useState(false);
  return <section className="atelier-screen" aria-labelledby="admin-title">
    <div><p className="atelier-kicker">Gestión interna · administrador</p><h1 id="admin-title" tabIndex={-1}>Administración</h1><p>Gestiona cuentas del personal y conserva un historial de versiones de tarifas.</p></div>
    <Offline online={online}/>
    <div className="atelier-selector" role="group" aria-label="Apartados de administración">
      <button type="button" aria-pressed={view==='staff'} onClick={()=>setView('staff')}>Personal</button>
      <button type="button" aria-pressed={view==='tariffs'} onClick={()=>{setTariffsVisited(true);setView('tariffs');}}>Tarifas</button>
    </div>
    <div hidden={view!=='staff'}><Personnel api={api} online={online} currentUserId={currentUserId} activeView={activeView&&view==='staff'}/></div>
    {tariffsVisited&&<div className="tariff-layout" hidden={view!=='tariffs'}><Tariffs api={api} online={online}/></div>}
  </section>;
}
function Personnel({api,online,currentUserId,activeView}:{api:ApiClient;online:boolean;currentUserId?:string;activeView:boolean}){
  const [activeFilter,setActiveFilter]=useState('');
  const page=usePage<Staff>(api,withQuery('/users',{limit:25,active:activeFilter}),online);
  const [username,setUsername]=useState(''),[newRole,setNewRole]=useState<Role>('empleado'),[confirm,setConfirm]=useState(false);
  const [code,setCode]=useState<OneTimeCode|null>(null);
  const codeHeading=useRef<HTMLHeadingElement>(null);const createHeading=useRef<HTMLHeadingElement>(null);
  const codeEpoch=useRef(0);const viewAllowed=useRef(activeView&&online);viewAllowed.current=activeView&&online;
  const [selected,setSelected]=useState<string|null>(null);
  const mutation=useMutation();
  function discardCode(){codeEpoch.current++;setCode(null);}
  useEffect(()=>{if(!activeView||!online){codeEpoch.current++;setCode(null);}},[activeView,online]);
  useEffect(()=>{
    const hidden=()=>{if(document.hidden)discardCode();};
    const hide=()=>discardCode();
    document.addEventListener('visibilitychange',hidden);window.addEventListener('pagehide',hide);
    return()=>{document.removeEventListener('visibilitychange',hidden);window.removeEventListener('pagehide',hide);codeEpoch.current++;};
  },[]);
  useEffect(()=>{
    if(!code)return;
    codeHeading.current?.focus();
    // El servidor decide la caducidad. Borrar antes de sus 15 min para no presentar un código vencido.
    const cleanup=window.setTimeout(discardCode,14*60*1000);
    return()=>window.clearTimeout(cleanup);
  },[code]);
  const snapshot=codeEpoch.current;
  function acceptCode(value:OneTimeCode|null){
    if(value===null){setCode(null);return;}
    if(codeEpoch.current===snapshot&&viewAllowed.current&&!document.hidden)setCode(value);
  }
  function create(e:FormEvent){e.preventDefault();if(!confirm)return;
    const value=username.trim();
    if(!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(value)){mutation.setError(localProblem('Usa de 3 a 64 caracteres en minúsculas: letras, números, punto, guion o guion bajo.','username'));return;}
    setCode(null);
    void mutation.run(()=>api.request<{id:string;activation_token:string}>('/users',{method:'POST',body:{username:value,role:newRole},reauthPurpose:'createUser'}),'Cuenta creada.',async result=>{
      acceptCode({kind:'activación',value:result.activation_token,username:value});setUsername('');setNewRole('empleado');setConfirm(false);await page.reload();
    });
  }
  return <>
    <article className="atelier-section"><Registration heading="Cuentas del personal" label="Nueva cuenta" busy={mutation.busy}>
      <h3 ref={createHeading} tabIndex={-1}>Nueva cuenta de personal</h3><p>La cuenta requiere establecer una contraseña con un código de un solo uso. No se genera ni solicita una contraseña temporal.</p>
      <form onSubmit={create}><fieldset disabled={!online||mutation.busy}>
        <div className="atelier-grid">
          <Field label="Nuevo nombre de usuario" name="username" error={mutation.error} hint="De 3 a 64 caracteres, letras minúsculas, números, punto, guion o guion bajo.">{a=><input {...a} autoComplete="off" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={64} pattern="[a-z0-9][a-z0-9._\\-]{2,63}" value={username} onChange={e=>{setUsername(e.target.value);setConfirm(false);}}/>}</Field>
          <Field label="Rol de la cuenta" name="role" error={mutation.error}>{a=><select {...a} value={newRole} onChange={e=>{setNewRole(e.target.value as Role);setConfirm(false);}}><option value="empleado">Empleado</option><option value="administrador">Administrador</option></select>}</Field>
        </div>
        {newRole==='administrador'&&<p className="atelier-warning">El rol administrador puede gestionar personal, tarifas y consultar auditoría.</p>}
        <label className="atelier-check"><input type="checkbox" checked={confirm} required onChange={e=>setConfirm(e.target.checked)}/>Confirmo la creación de esta cuenta.</label>
        <div className="atelier-actions"><button type="submit" disabled={!confirm}>{mutation.busy?'Creando…':'Crear cuenta'}</button></div>
      </fieldset><Notice error={mutation.error} success={mutation.success}/></form>
      {mutation.success&&!code&&activeView&&<p role="status">El código ya no se muestra. Si necesitas otro, usa la recuperación de la cuenta.</p>}
</Registration>
      {code&&online&&activeView&&<section className="atelier-secret" aria-labelledby="one-time-code-heading"><h3 id="one-time-code-heading" tabIndex={-1} ref={codeHeading}>Código de {code.kind} de {code.username}</h3>
        <p>Válido una sola vez durante 15 minutos. Entrégalo únicamente al titular por un canal seguro autorizado; no se volverá a mostrar al cerrar.</p>
        <code aria-label={`Código de ${code.kind}`}>{code.value}</code><div className="atelier-actions"><button type="button" className="atelier-secondary" onClick={()=>{discardCode();document.getElementById("admin-title")?.focus();}}>Ocultar código</button></div>
      </section>}

      <Field label="Filtrar por estado de cuenta" name="active">{a=><select {...a} value={activeFilter} disabled={!online} onChange={e=>{setActiveFilter(e.target.value);setSelected(null);}}><option value="">Todas</option><option value="true">Activas</option><option value="false">Inactivas</option></select>}</Field>
      <ul className="atelier-card-list directory staff-rows">{page.data.items.map(u=><li className="atelier-record" key={u.id}>
        <div className="atelier-record-top"><strong>{u.username}</strong><span className={`atelier-badge ${u.active&&!u.locked?'ready':'wait'}`}>{u.active?'Activa':'Inactiva'}{u.locked?' · Bloqueada':''}</span></div><p>{roleLabel[u.role]}</p>
        <div className="atelier-actions"><button type="button" className="atelier-secondary" aria-expanded={selected===u.id} aria-label={selected===u.id?`Cerrar gestión de ${u.username}`:`Gestionar cuenta ${u.username}`} disabled={!online} onClick={()=>setSelected(selected===u.id?null:u.id)}>{selected===u.id?'Cerrar gestión':'Gestionar cuenta'}</button></div>
        {selected===u.id&&<StaffEditor key={u.id+':'+u.version} api={api} user={u} online={online} ownAccount={currentUserId===u.id} onCode={acceptCode} onSaved={async()=>await page.reload()}/>}
      </li>)}</ul><PageStatus page={page} online={online} empty="No se encontraron cuentas."/>
    </article>
  </>;
}
function StaffEditor({api,user,online,ownAccount,onCode,onSaved}:{api:ApiClient;user:Staff;online:boolean;ownAccount:boolean;onCode:(v:OneTimeCode|null)=>void;onSaved:()=>Promise<void>}){
  const [role,setRole]=useState<Role>(user.role),[active,setActive]=useState(user.active),[confirm,setConfirm]=useState(false);
  const [action,setAction]=useState<'unlock'|'reset'|''>(''),[reason,setReason]=useState(''),[confirmAction,setConfirmAction]=useState(false);
  const mutation=useMutation(),actionMutation=useMutation();
  const changed=role!==user.role||active!==user.active;
  function update(e:FormEvent){e.preventDefault();
    if(ownAccount||!changed||!confirm)return;
    void mutation.run(()=>api.request('/users/'+user.id,{method:'PATCH',body:{version:user.version,...(role!==user.role?{role}:{}),...(active!==user.active?{active}:{})},reauthPurpose:'updateUser'}),'Cuenta actualizada.',async()=>{setConfirm(false);await onSaved();});
  }
  function recover(e:FormEvent){e.preventDefault();
    if(ownAccount||(action==='reset'&&!user.active)||!action||!confirmAction||reason.trim().length<3){actionMutation.setError(localProblem('Escribe un motivo y confirma la operación.','reason'));return;}
    onCode(null);
    if(action==='reset'){
      void actionMutation.run(()=>api.request<{reset_token:string}>('/users/'+user.id+'/reset',{method:'POST',body:{reason:reason.trim()},reauthPurpose:'resetUser'}),'Código de restablecimiento generado.',async value=>{
        onCode({kind:'restablecimiento',value:value.reset_token,username:user.username});setReason('');setAction('');setConfirmAction(false);await onSaved();
      });
    }else{
      void actionMutation.run(()=>api.request<void>('/users/'+user.id+'/unlock',{method:'POST',body:{reason:reason.trim()},reauthPurpose:'unlockUser'}),'Cuenta desbloqueada.',async()=>{setReason('');setAction('');setConfirmAction(false);await onSaved();});
    }
  }
  return <section aria-label={`Configuración de ${user.username}`}>
    <h3>Permisos y acceso</h3>
    {ownAccount&&<p role="status">Estás gestionando tu propia cuenta. Para proteger tu acceso, no puedes cambiar tu rol, desactivarla ni recuperar tu contraseña desde aquí. Usa Cambiar contraseña.</p>}
    <form onSubmit={update}><fieldset disabled={!online||ownAccount||mutation.busy||actionMutation.busy}>
      <Field label="Rol asignado" name="role" error={mutation.error}>{a=><select {...a} disabled={ownAccount} value={role} onChange={e=>{setRole(e.target.value as Role);setConfirm(false);}}><option value="empleado">Empleado</option><option value="administrador">Administrador</option></select>}</Field>
      <label className="atelier-check"><input type="checkbox" checked={active} onChange={e=>{setActive(e.target.checked);setConfirm(false);}}/>Cuenta activa</label>
      {changed&&<p className="atelier-warning">Cambiar rol o desactivar revoca las sesiones de esta cuenta. No se permite dejar el local sin administrador.</p>}
      <label className="atelier-check"><input type="checkbox" required checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>Confirmo los cambios de acceso.</label>
      <div className="atelier-actions"><button type="submit" disabled={!confirm||!changed}>Guardar permisos</button></div>
    </fieldset><Notice error={mutation.error} success={mutation.success}/></form>
    {mutation.error?.status===409&&<button type="button" className="atelier-secondary" onClick={()=>void onSaved()}>Consultar versión actual</button>}
    {!ownAccount&&<form onSubmit={recover}><fieldset disabled={!online||mutation.busy||actionMutation.busy}>
      <Field label="Acción de recuperación" name="action">{a=><select {...a} value={action} onChange={e=>{setAction(e.target.value as typeof action);setConfirmAction(false);setReason('');}}><option value="">Selecciona una acción</option><option value="unlock">Desbloquear cuenta</option><option value="reset" disabled={!user.active}>Restablecer contraseña</option></select>}</Field>
      {action&&<>
        <p className="atelier-warning">{action==='reset'?'Se revocarán sesiones y códigos previos. El titular debe recibir el nuevo código por separado.':'Solo se desbloquea la cuenta seleccionada, no se deshabilitan los límites generales de seguridad.'}</p>
        <Field label="Motivo de recuperación" name="reason" error={actionMutation.error} hint="Explica el motivo, de 3 a 500 caracteres, sin datos personales.">{a=><textarea {...a} required minLength={3} maxLength={500} value={reason} onChange={e=>{setReason(e.target.value);setConfirmAction(false);}}/>}</Field>
        <label className="atelier-check"><input type="checkbox" checked={confirmAction} required onChange={e=>setConfirmAction(e.target.checked)}/>Confirmo la operación de recuperación.</label>
        <div className="atelier-actions"><button type="submit" disabled={!confirmAction}>{action==='reset'?'Generar código de restablecimiento':'Desbloquear cuenta'}</button></div>
      </>}
    </fieldset></form>}<Notice error={actionMutation.error} success={actionMutation.success}/>
  </section>;
}

const prices=[
  ['base_price','Precio base (USD)'],['extra_day','Día adicional (USD)'],['late_day','Mora diaria (USD)'],
  ['cleaning','Limpieza (USD)'],['repair','Reparación (USD)'],['advance_pct','Anticipo (%)'],['deposit','Garantía (USD)']
] as const;
type PriceKey=typeof prices[number][0];
type Prices=Record<PriceKey,string>;
const blankPrices=():Prices=>({base_price:'',extra_day:'',late_day:'',cleaning:'',repair:'',advance_pct:'',deposit:''});

function Tariffs({api,online}:{api:ApiClient;online:boolean}){
  const models=usePage<Model>(api,'/models?limit=100',online);
  const [model,setModel]=useState(''),[pendingModel,setPendingModel]=useState<string|null>(null);const [validFrom,setValidFrom]=useState(businessToday);const [days,setDays]=useState('1');
  const [values,setValues]=useState<Prices>(blankPrices);const [confirm,setConfirm]=useState(false);
  const mutation=useMutation();const page=usePage<Tariff>(api,model?withQuery('/tariffs',{model_id:model,limit:25}):null,online);
  const selection=models.data.items.find(m=>m.id===model);
  const versions=page.data.items.filter(t=>t.model_id===model).slice().sort((a,b)=>b.valid_from.localeCompare(a.valid_from));
  // Por UUID la consulta pagina sin garantía cronológica. No afirmar "vigente"
  // hasta tener todas las páginas del modelo.
  const allLoaded=!page.loading&&!page.error&&!page.data.next_cursor;
  const applicable=allLoaded?versions.find(t=>t.valid_from<=businessToday())?.id:undefined;
  const dirty=Object.values(values).some(v=>v!=='')||days!=='1'||validFrom!==businessToday()||confirm;
  function switchModel(next:string){setModel(next);setPendingModel(null);setConfirm(false);setDays('1');setValidFrom(businessToday());setValues(blankPrices());mutation.clear();}
  function chooseModel(next:string){if(next===model)return;if(dirty){setPendingModel(next);return;}switchModel(next);}
  function submit(e:FormEvent){e.preventDefault();
    if(pendingModel!==null||!model||!selection?.active||validFrom<businessToday()||!validFrom||!confirm){
      mutation.setError(localProblem('Selecciona un modelo activo, fecha no retroactiva y confirma la versión.','valid_from'));return;
    }
    const baseDays=Number(days);
    if(!Number.isInteger(baseDays)||baseDays<1||baseDays>366){mutation.setError(localProblem('Los días base deben ser un entero de 1 a 366.','base_days'));return;}
    const body:Partial<Prices>={};
    for(const [key] of prices){
      const price=moneyInput(values[key],key==='advance_pct');
      if(price===null){mutation.setError(localProblem(key==='advance_pct'?'Indica un porcentaje de 0 a 100 con hasta dos decimales.':'Indica un importe no negativo con hasta dos decimales.',key));return;}
      body[key]=price;
    }
    void mutation.run(()=>api.request('/tariffs',{method:'POST',body:{model_id:model,valid_from:validFrom,base_days:baseDays,...body},reauthPurpose:'createTariff'}),'Nueva versión tarifaria registrada.',async()=>{setConfirm(false);setValues(blankPrices());await page.reload();});
  }
  return <>
    <article className="atelier-section"><h2>Tarifas por modelo</h2><p>La versión aplicable se determina por la fecha de confirmación local. Los acuerdos anteriores conservan sus importes pactados.</p>
      <ModelPicker models={models} value={model} onChange={chooseModel} disabled={!online||mutation.busy||pendingModel!==null} error={mutation.error}/>
      {pendingModel!==null&&<div className="atelier-warning" role="status"><p>Hay un borrador de tarifa sin guardar. ¿Quieres conservarlo o descartarlo antes de cambiar modelo?</p><div className="atelier-actions"><button type="button" className="atelier-secondary" onClick={()=>setPendingModel(null)}>Conservar borrador</button><button type="button" onClick={()=>switchModel(pendingModel)}>Descartar borrador y cambiar modelo</button></div></div>}
      {model?<><ul className="atelier-card-list">{versions.map(t=><li className="atelier-record" key={t.id}>
        <div className="atelier-record-top"><strong>Vigencia desde {businessDateLabel(t.valid_from)}</strong><span className="atelier-badge">{t.valid_from>businessToday()?'Futura':!allLoaded?'Fecha alcanzada · historial parcial':t.id===applicable?'Vigente':'Histórica'}</span></div>
        <dl><div><dt>Días base</dt><dd>{t.base_days}</dd></div>{prices.map(([key,label])=><div key={key}><dt>{label}</dt><dd>{key==='advance_pct'?`${t[key]} %`:dollars(t[key])}</dd></div>)}</dl>
      </li>)}</ul><PageStatus page={page} online={online} empty="Este modelo aún no tiene tarifas registradas."/></>:<p role="status">Selecciona un modelo para consultar su tarifario.</p>}
    </article>
    <article className="atelier-section"><h2>Nueva versión tarifaria</h2><p>No se editan ni borran tarifas anteriores. Introduce importes exactos con máximo dos decimales.</p>
      {!selection?.active&&<p className="atelier-warning">Selecciona un modelo activo para registrar una nueva versión.</p>}
      <form onSubmit={submit}><fieldset disabled={!online||!selection?.active||mutation.busy||pendingModel!==null}>
        <div className="atelier-grid">
          <Field label="Fecha inicial de vigencia" name="valid_from" error={mutation.error}>{a=><DateInput {...a} required min={businessToday()} value={validFrom} onChange={e=>{setValidFrom(e.target.value);setConfirm(false);}}/>}</Field>
          <Field label="Días incluidos en tarifa base" name="base_days" error={mutation.error}>{a=><input {...a} type="number" required min="1" max="366" step="1" value={days} onChange={e=>{setDays(e.target.value);setConfirm(false);}}/>}</Field>
          {prices.map(([key,label])=><Field key={key} label={label} name={key} error={mutation.error} hint={key==='advance_pct'?'0–100, ej. 30':'Ej. 15,00'}>{a=><input {...a} required inputMode="decimal" maxLength={14} value={values[key]} onChange={e=>{setValues({...values,[key]:e.target.value});setConfirm(false);}}/>}</Field>)}
        </div>
        <p>La nueva versión no cambia valores de contratos confirmados. La garantía es reembolsable según liquidación.</p>
        <label className="atelier-check"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)} required/>Confirmo los importes y la vigencia de esta versión.</label>
        <div className="atelier-actions"><button type="submit" disabled={!confirm}>{mutation.busy?'Guardando…':'Registrar versión tarifaria'}</button></div>
      </fieldset><Notice error={mutation.error} success={mutation.success}/></form>
    </article>
  </>;
}
