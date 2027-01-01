import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import demoViews from './demoPhotoViews.json';
import {cssTimeMs} from '../motionDuration';
export const normalize=(s:string)=>s.trim().toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
type PhotoView={id:number;label:string};
const catalogViews:Record<string,PhotoView[]>=demoViews;
export function photoViews(id:number){return catalogViews[String(id)]??[]}
export function Photo({id,alt,large=false,priority=false,onReady}:{id:number;alt:string;large?:boolean;priority?:boolean;onReady?:()=>void}){
 return <img className="costume" alt={alt} src={'/coleccion/'+id+'-432.webp'}
  srcSet={'/coleccion/'+id+'-432.webp 432w, /coleccion/'+id+'-896.webp 896w'}
  sizes={large?'(max-width: 768px) 96vw, 56vw':'(max-width: 560px) 94vw, 340px'}
  width="896" height="669" loading={large||priority?'eager':'lazy'} decoding="async" draggable={false} onLoad={onReady} onError={onReady}/>;
}
type SlideState={index:number;presented:number;previous?:number;direction:1|-1;revision:number;phase:'still'|'loading'|'moving';animate:boolean};
export function usePhotoSelection(length:number){
 const [slide,setSlide]=useState<SlideState>({index:0,presented:0,direction:1,revision:0,phase:'still',animate:false});
 function selection(s:SlideState,index:number,direction:1|-1):SlideState{
  if(s.index===index)return s;
  // A second click during a slow load must keep the last decoded image, not
  // replace it with an unready request. Returning to that image is immediate.
  const previous=s.presented!==index?s.presented:undefined;
  return {index,presented:s.presented,previous,direction,revision:s.revision+1,phase:previous===undefined?'still':'loading',animate:true};
 }
 function advance(delta:1|-1){if(length<2)return;setSlide(s=>selection(s,(s.index+delta+length)%length,delta))}
 function select(index:number){setSlide(s=>selection(s,index,index>s.index?1:-1))}
 const loaded=useCallback((revision:number,animate:boolean)=>setSlide(s=>{
  if(s.revision!==revision||s.phase!=='loading')return s;
  return {...s,presented:s.index,previous:s.animate&&animate?s.previous:undefined,phase:s.animate&&animate?'moving':'still'};
 }),[]);
 const cancel=useCallback((revision:number)=>setSlide(s=>{
  if(s.revision!==revision||s.phase==='still')return s;
  return s.phase==='loading'?{...s,animate:false}:{...s,previous:undefined,phase:'still',animate:false};
 }),[]);
 return {slide,advance,select,loaded,cancel};
}
// A moving photo retains only the last loaded outgoing photo. The current
// logical selection is accessible immediately; the outgoing one is visual
// only. Key by asset ID to reuse already-loaded elements on rapid reversal.
export function PhotoSlide({views,name,slide,onLoaded,onCancel,large=false}:{views:PhotoView[];name:string;slide:SlideState;onLoaded:(revision:number,animate:boolean)=>void;onCancel:(revision:number)=>void;large?:boolean}){
 const current=views[slide.index]??views[0],previous=slide.previous===undefined?undefined:views[slide.previous];
 const root=useRef<HTMLDivElement>(null),frame=useRef<HTMLDivElement>(null);
 const moving=slide.phase==='moving';
 const canMove=()=>Boolean(root.current?.isConnected&&!root.current.closest('[hidden]')&&!document.hidden&&window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches);
 useLayoutEffect(()=>{
  // A reuse from the preceding transition already has the image loaded, so
  // there is no new load event. Recover its actual readiness from the DOM.
  if(slide.phase==='loading'&&frame.current?.querySelector('img')?.complete)onLoaded(slide.revision,canMove());
 },[slide.phase,slide.revision,onLoaded]);
 useEffect(()=>{
  if(slide.phase==='still'||!root.current)return;
  const node=root.current;
  const preference=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const stop=()=>onCancel(slide.revision);
  const cancelIfHidden=()=>{if(document.hidden||node.closest('[hidden]')||preference?.matches)stop()};
  const observer=typeof MutationObserver==='undefined'?null:new MutationObserver(cancelIfHidden);
  for(let parent:HTMLElement|null=node;parent;parent=parent.parentElement)observer?.observe(parent,{attributes:true,attributeFilter:['hidden']});
  preference?.addEventListener('change',cancelIfHidden);
  document.addEventListener('visibilitychange',cancelIfHidden);
  window.addEventListener('pagehide',stop);
  cancelIfHidden();
  // A display:none or browser compositor cancellation may suppress animationend.
  // The bounded fallback never changes the logical selection.
  const duration=cssTimeMs(getComputedStyle(node).getPropertyValue('--at-motion-slide'),360);
  const timer=moving?window.setTimeout(stop,duration+80):undefined;
  return()=>{
   observer?.disconnect();preference?.removeEventListener('change',cancelIfHidden);
   document.removeEventListener('visibilitychange',cancelIfHidden);window.removeEventListener('pagehide',stop);
   if(timer!==undefined)clearTimeout(timer);
  };
 },[slide.phase,slide.revision,moving,onCancel]);
 if(!current)return null;
 const alt=large||slide.index?name+' · '+current.label:name;
 return <div className="photo-slide" ref={root} data-direction={slide.direction===1?'next':'previous'}>
  {previous&&<div className={'photo-frame photo-outgoing'+(moving?' photo-leaving':'')} aria-hidden="true" key={previous.id}><Photo id={previous.id} alt="" large={large}/></div>}
  <div ref={frame} className={'photo-frame'+(moving?' photo-incoming':previous?' photo-awaiting':'')} key={current.id} onAnimationEnd={e=>{if(e.target===e.currentTarget&&e.animationName==='atelier-photo-enter')onCancel(slide.revision)}}>
   <Photo id={current.id} alt={alt} large={large} priority={!!previous} onReady={()=>onLoaded(slide.revision,canMove())}/>
  </div>
 </div>;
}
export function Gallery({id,name}:{id:number;name:string}){
 const views=photoViews(id);
 const {slide,select,loaded,cancel}=usePhotoSelection(views.length);
 if(!views.length)return null;
 return <div><PhotoSlide views={views} name={name} slide={slide} onLoaded={loaded} onCancel={cancel} large/>
  {views.length>1&&<div className="angles">{views.map((view,i)=>
   <button key={view.id} className="secondary" aria-label={view.label} aria-pressed={i===slide.index} onClick={()=>select(i)}>
    <Photo id={view.id} alt=""/>
   </button>)}</div>}
 </div>;
}
