import {useEffect,useRef,type RefObject,type PointerEvent} from 'react';

// Native dialog ::backdrop sends pointer events to the dialog itself. Check
// bounds and both ends of the gesture; clicks inside or drags out never close.
export function useDialogBackdrop(ref:RefObject<HTMLDialogElement|null>,dismiss:()=>void){
 const beganOutside=useRef(false);
 function outside(e:PointerEvent<HTMLDialogElement>){
  if(!ref.current||e.target!==ref.current)return false;
  const r=ref.current.getBoundingClientRect();
  return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;
 }
 return {
  onPointerDown:(e:PointerEvent<HTMLDialogElement>)=>{beganOutside.current=outside(e)},
  onPointerCancel:()=>{beganOutside.current=false},
  onPointerUp:(e:PointerEvent<HTMLDialogElement>)=>{if(beganOutside.current&&outside(e))dismiss();beganOutside.current=false}
 };
}

// Centered dialogs are also logical history overlays. A Back action cancels
// the top dialog without changing the underlying workspace or executing writes.
export function useDialogHistory(ref:RefObject<HTMLDialogElement|null>,open:boolean,dismiss:()=>void){
 const marker=useRef<string|null>(null);
 const latest=useRef(dismiss);
 useEffect(()=>{latest.current=dismiss},[dismiss]);
 function release(){
  if(marker.current&&history.state?.atelierModal===marker.current){marker.current=null;history.back()}
 }
 useEffect(()=>{
  const dialog=ref.current;
  if(!open||!dialog)return;
  const {atelierModal:ignored,...parent}=history.state??{};
  void ignored;
  if(parent?.atelierNav&&!marker.current){
   marker.current=crypto.randomUUID();history.pushState({...parent,atelierModal:marker.current},'');
  }
  const back=(event:PopStateEvent)=>{
   if(!marker.current||!dialog.open||history.state?.atelierModal===marker.current)return;
   event.stopImmediatePropagation();
   marker.current=null;
   const target=history.state;
   if(target?.atelierNav!==parent?.atelierNav||target?.index!==parent?.index||target?.atelierDrawer!==parent?.atelierDrawer)history.pushState(parent,'');
   latest.current();
  };
  const nativeBack=()=>latest.current();
  dialog.addEventListener('atelier:back-dismiss',nativeBack);
  window.addEventListener('popstate',back,true);
  return ()=>{
   window.removeEventListener('popstate',back,true);
   dialog.removeEventListener('atelier:back-dismiss',nativeBack);
   queueMicrotask(()=>{if(!dialog.isConnected||!dialog.open)release()});
  };
 },[open,ref]);
 return release;
}
