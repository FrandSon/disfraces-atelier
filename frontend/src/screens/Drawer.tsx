import {createContext,useContext,useState,useLayoutEffect,useRef,type ReactNode} from 'react';

export const PendingWrites=createContext<((delta:number)=>void)|null>(null);
export const Concealed=createContext(false);
const Busy=createContext(false);

export function CloseDrawer({onClick,children}:{onClick:()=>void;children:ReactNode}){
 return <button type="button" className="secondary" disabled={useContext(Busy)} onClick={onClick}>{children}</button>;
}

export function Drawer({label,onDismiss,children,resume=false}:{resume?:boolean;label:string;onDismiss:()=>void;children:ReactNode}){
 const concealed=useContext(Concealed);
 const [pending,setPending]=useState(0);
 const ref=useRef<HTMLDialogElement>(null);
 const invoker=useRef<Element|null>(null);
 useLayoutEffect(()=>{
  if(concealed)return;
  const dialog=ref.current!;
  const opener=invoker.current??=document.activeElement;
  dialog.showModal();
  return ()=>{
   dialog.close();
   if(opener instanceof HTMLElement&&opener.isConnected)opener.focus();
  };
 },[concealed]);
 return <dialog data-resume={resume?true:undefined} ref={ref} className="drawer" aria-label={label} onCancel={event=>{
  event.preventDefault();
  if(!pending||!event.isTrusted)onDismiss();
 }}>
  <PendingWrites.Provider value={delta=>setPending(n=>n+delta)}>
   <Busy.Provider value={pending>0}>
    {pending>0&&<p role="status">Guardando los cambios…</p>}
    {children}
   </Busy.Provider>
  </PendingWrites.Provider>
 </dialog>;
}
