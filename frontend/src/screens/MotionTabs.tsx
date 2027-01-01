import {useId,useLayoutEffect,useRef,useState} from 'react';

// Native button group keeps current semantics and focus. Only the selected
// Inventory presentation uses a single row with local horizontal scrolling.
function revealWithin(group:HTMLDivElement,button:HTMLElement){
 if(group.scrollWidth<=group.clientWidth+1)return;
 const outer=group.getBoundingClientRect(),inner=button.getBoundingClientRect(),inset=4;
 if(inner.left<outer.left+inset)group.scrollLeft+=inner.left-outer.left-inset;
 else if(inner.right>outer.right-inset)group.scrollLeft+=inner.right-outer.right+inset;
}
export function MotionTabs<T extends string>({choices,value,onSelect,label,scrollable=false}:{
 choices:readonly (readonly [T,string])[];value:T;onSelect:(value:T)=>void;label:string;scrollable?:boolean;
}){
 const group=useRef<HTMLDivElement>(null);
 const cueId=useId();
 const [overflow,setOverflow]=useState(false);
 const lastValue=useRef(value);
 useLayoutEffect(()=>{
  const node=group.current;
  if(!node)return;
  const indicator=node.querySelector<HTMLElement>('.selector-indicator');
  const active=node.querySelector<HTMLElement>('button[aria-pressed=true]');
  if(!indicator||!active)return;
  const changed=lastValue.current!==value;lastValue.current=value;
  let handledSelectionChange=false;
  function position(){
   if(!node||!indicator||!active||!node.offsetWidth||!active.offsetWidth)return;
   indicator.style.setProperty('--selector-x',active.offsetLeft+'px');
   indicator.style.setProperty('--selector-y',(active.offsetTop+active.offsetHeight-3)+'px');
   indicator.style.setProperty('--selector-width',active.offsetWidth+'px');
   node.dataset.indicatorReady='true';
   if(scrollable){
    setOverflow(node.scrollWidth>node.clientWidth+1);
    // History and orientation can change the active tab while it is out of
    // sight. Bring it into the local viewport without scrolling the page.
    let focused=document.activeElement;
    // Browser Back can restore a different selection while the previous
    // button still owns focus. Keep focus in the strip, on that restored
    // selection, rather than leave a focused tab clipped offscreen.
    if(changed&&!handledSelectionChange){
     handledSelectionChange=true;
     if(focused instanceof HTMLElement&&node.contains(focused)&&focused.matches('button')&&focused!==active){active.focus({preventScroll:true});focused=active}
    }
    revealWithin(node,focused instanceof HTMLElement&&node.contains(focused)&&focused.matches('button')?focused:active);
   }
  }
  position();
  if(typeof ResizeObserver==='undefined')return;
  const observer=new ResizeObserver(position);
  observer.observe(node);node.querySelectorAll('button').forEach(button=>observer.observe(button));
  return()=>observer.disconnect();
 },[value,scrollable]);
 return <>
  <div className={'atelier-selector'+(scrollable?' selector-scroll':'')} role="group" aria-label={label}
   aria-describedby={scrollable&&overflow?cueId:undefined} ref={group}
   onFocus={event=>{if(scrollable&&event.target.matches('button'))revealWithin(event.currentTarget,event.target)}}>
   {choices.map(([choice,text])=><button type="button" key={choice} aria-pressed={value===choice} onClick={()=>onSelect(choice)}>{text}</button>)}
   <span aria-hidden="true" className="selector-indicator"/>
  </div>
  {scrollable&&<p className="selector-scroll-cue" id={cueId} hidden={!overflow}>Desplaza para ver más apartados. También puedes usar Tab.</p>}
 </>;
}
