import {createContext,useContext,useState,useLayoutEffect,useRef,type ReactNode} from 'react';
import {X} from 'lucide-react';
import {useDialogBackdrop} from './dialogBackdrop';

export const PendingWrites=createContext<((delta:number)=>void)|null>(null);
export const Concealed=createContext(false);
const Busy=createContext(false);
export function useDrawerPending(){return useContext(Busy)}
const Dismiss=createContext<(()=>void)|null>(null);
export function useDrawerDismiss(fallback:()=>void){return useContext(Dismiss)??fallback}
const Drafts=createContext<Map<symbol,{dirty:boolean;blocked:boolean}>|null>(null);

// Each writable form registers its own actual dirty/reconciliation state.
// Closing a read-only drawer is immediate, while a draft requires confirmation.
export function useDrawerDraft(dirty:boolean,blocked=false){
 const drafts=useContext(Drafts),key=useRef(Symbol());
 useLayoutEffect(()=>{
  if(!drafts)return;
  const id=key.current;drafts.set(id,{dirty,blocked});
  return()=>{drafts.delete(id)};
 },[drafts,dirty,blocked]);
 return ()=>[...drafts??[]].some(([id,value])=>id!==key.current&&(value.dirty||value.blocked));
}
export function useHasDrawerDraft(){const drafts=useContext(Drafts);return ()=>[...drafts?.values()??[]].some(value=>value.dirty||value.blocked)}

export function CloseDrawer({onClick,children}:{onClick:()=>void;children:ReactNode}){
 const request=useContext(Dismiss);
 const label=typeof children==='string'?children:'Cerrar panel';
 return <button type="button" className="secondary icon-action" title={label} aria-label={label} disabled={useContext(Busy)} onClick={request??onClick}><X aria-hidden="true"/></button>;
}

export function Drawer({label,onDismiss,children,resume=false,onSuspend,compact=false}:{compact?:boolean;resume?:boolean;label:string;onDismiss:()=>void;onSuspend?:()=>void;children:ReactNode}){
 const concealed=useContext(Concealed);
 const [pending,setPending]=useState(0),[confirm,setConfirm]=useState(false),[blocked,setBlocked]=useState(false);
 const [drafts]=useState(()=>new Map<symbol,{dirty:boolean;blocked:boolean}>());
 const ref=useRef<HTMLDialogElement>(null),keep=useRef<HTMLButtonElement>(null);
 const invoker=useRef<Element|null>(null),priorFocus=useRef<HTMLElement|null>(null);
 const marker=useRef<string|null>(null);

 const latest=useRef({pending,onDismiss});
 useLayoutEffect(()=>{latest.current={pending,onDismiss}},[pending,onDismiss]);
 function discard(suspend=false){
  // A single extra history entry represents a drawer. The native/browser
  // Back action can then dismiss it before navigating away from the workspace.
  if(marker.current&&history.state?.atelierDrawer===marker.current){marker.current=null;history.back()}
  if(suspend&&onSuspend){setBlocked(false);onSuspend()}else latest.current.onDismiss();
 }
 function requestDismiss(fromBack=false){
  const values=[...drafts.values()];
  if(latest.current.pending||values.some(v=>v.blocked)){
   setBlocked(true);return false;
  }
  if(values.some(v=>v.dirty)){
   if(confirm){keep.current?.focus();return false}
   priorFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
   setConfirm(true);return false;
  }
  if(fromBack){marker.current=null;latest.current.onDismiss()}else discard();
  return true;
 }
 const backdrop=useDialogBackdrop(ref,()=>requestDismiss());
 const requestRef=useRef(requestDismiss);
 useLayoutEffect(()=>{requestRef.current=requestDismiss});
 useLayoutEffect(()=>{
  if(concealed)return;
  const dialog=ref.current!;
  const opener=invoker.current??=document.activeElement;
  dialog.showModal();
  // No private content, route or credentials are written to history.
  const {atelierDrawer:ignored,...state}=history.state??{};
  void ignored;
  if(state?.atelierNav&&!marker.current){
   marker.current=crypto.randomUUID();history.pushState({...state,atelierDrawer:marker.current},'');
  }
  const pop=(event:PopStateEvent)=>{
   if(!marker.current||!dialog.open||document.querySelector('dialog[open]:not(.drawer)'))return;
   if(history.state?.atelierDrawer===marker.current)return;
   // A multi-step Back cannot navigate underneath a dirty or pending dialog.
   // Capture before the workspace's listener and retain the original route.
   event.stopImmediatePropagation();
   const priorMarker=marker.current;
   const sameRoute=history.state?.atelierNav===state?.atelierNav&&history.state?.index===state?.index;
   if(!requestRef.current(true))history.pushState({...state,atelierDrawer:priorMarker},'');
   else if(!sameRoute)history.pushState(state,'');
  };
  const unload=(event:BeforeUnloadEvent)=>{
   if(latest.current.pending||[...drafts.values()].some(v=>v.dirty||v.blocked)){event.preventDefault();event.returnValue=''}
  };
  const nativeBack=()=>requestRef.current();
  dialog.addEventListener('atelier:back-dismiss',nativeBack);
  window.addEventListener('popstate',pop,true);
  window.addEventListener('beforeunload',unload);
  return ()=>{
   dialog.removeEventListener('atelier:back-dismiss',nativeBack);
   window.removeEventListener('popstate',pop,true);
   window.removeEventListener('beforeunload',unload);
   dialog.close();
   if(opener instanceof HTMLElement&&opener.isConnected&&!opener.closest('[hidden]'))opener.focus();
   queueMicrotask(()=>{
    if(!dialog.isConnected&&marker.current&&history.state?.atelierDrawer===marker.current){marker.current=null;history.back()}
   });
  };
 },[concealed]);
 useLayoutEffect(()=>{if(confirm)keep.current?.focus()},[confirm]);
 return <dialog data-resume={resume?true:undefined} ref={ref} className="drawer" data-compact={compact||undefined} aria-label={label} {...backdrop}
  onKeyDown={event=>{
   // A read-only compact dialog can have one tab stop; keep Tab on its visible controls.
   if(!compact||event.key!=='Tab')return;
   const controls=Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]'))
    .filter(control=>control.tabIndex>=0&&control.getClientRects().length>0&&!control.closest('[hidden],[inert]'));
   const first=controls.at(0),last=controls.at(-1);
   if(first&&last&&((event.shiftKey&&document.activeElement===first)||(!event.shiftKey&&document.activeElement===last))){
    event.preventDefault();(event.shiftKey?last:first).focus();
   }
  }}
  onCancel={event=>{
   event.preventDefault();
   if(!event.isTrusted){latest.current.onDismiss();return}
   requestDismiss();
  }}>
  <PendingWrites.Provider value={delta=>setPending(n=>n+delta)}>
   <Busy.Provider value={pending>0}>
    <Drafts.Provider value={drafts}><Dismiss.Provider value={()=>requestDismiss()}>
     {pending>0&&<p role="status">Guardando los cambios…</p>}
     {blocked&&<p role="status">No debes repetir la operación hasta comprobar su resultado. {onSuspend&&!pending&&<button type="button" className="secondary" onClick={()=>discard(true)}>Cerrar y conservar consulta pendiente</button>} <button type="button" className="secondary" onClick={()=>setBlocked(false)}>Entendido</button></p>}
     {confirm&&<section className="atelier-warning" aria-label="Cambios sin guardar">
      <h2>¿Descartar los cambios sin guardar?</h2><p>Si cierras, perderás los cambios de este formulario.</p>
      <div className="actions"><button ref={keep} type="button" onClick={()=>{setConfirm(false);priorFocus.current?.focus()}}>Seguir editando</button><button className="secondary" type="button" onClick={()=>{if(!latest.current.pending&&![...drafts.values()].some(v=>v.blocked))discard()}}>Descartar cambios</button></div>
     </section>}
     {children}
    </Dismiss.Provider></Drafts.Provider>
   </Busy.Provider>
  </PendingWrites.Provider>
 </dialog>;
}
