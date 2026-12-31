import {useLayoutEffect,useRef,type ReactNode} from 'react';

export function Drawer({label,onDismiss,children}:{label:string;onDismiss:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useLayoutEffect(()=>{
  const dialog=ref.current!;
  const opener=document.activeElement;
  dialog.showModal();
  return ()=>{
   dialog.close();
   if(opener instanceof HTMLElement&&opener.isConnected)opener.focus();
  };
 },[]);
 return <dialog ref={ref} className="drawer" aria-label={label} onCancel={event=>{
  event.preventDefault();
  onDismiss();
 }}>{children}</dialog>;
}
