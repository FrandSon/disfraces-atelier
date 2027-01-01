import {useLayoutEffect,useRef} from 'react';

// Preserve native buttons, aria-pressed and the existing responsive layout.
// A decorative indicator follows geometry, not guessed percentages (the
// selector wraps at 420px). The static border remains the fallback.
export function MotionTabs<T extends string>({choices,value,onSelect,label}:{
 choices:readonly (readonly [T,string])[];value:T;onSelect:(value:T)=>void;label:string;
}){
 const group=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  const node=group.current;
  if(!node)return;
  const indicator=node.querySelector<HTMLElement>('.selector-indicator');
  const active=node.querySelector<HTMLElement>('button[aria-pressed=true]');
  if(!indicator||!active)return;
  function position(){
   if(!node||!indicator||!active||!node.offsetWidth||!active.offsetWidth)return;
   indicator.style.setProperty('--selector-x',active.offsetLeft+'px');
   indicator.style.setProperty('--selector-y',(active.offsetTop+active.offsetHeight-3)+'px');
   indicator.style.setProperty('--selector-width',active.offsetWidth+'px');
   node.dataset.indicatorReady='true';
  }
  position();
  if(typeof ResizeObserver==='undefined')return;
  const observer=new ResizeObserver(position);
  observer.observe(node);node.querySelectorAll('button').forEach(button=>observer.observe(button));
  return()=>observer.disconnect();
 },[value]);
 return <div className="atelier-selector" role="group" aria-label={label} ref={group}>
  {choices.map(([choice,text])=><button type="button" key={choice} aria-pressed={value===choice} onClick={()=>onSelect(choice)}>{text}</button>)}
  <span aria-hidden="true" className="selector-indicator"/>
 </div>;
}
