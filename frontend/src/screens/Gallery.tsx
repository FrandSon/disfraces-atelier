import {useCallback,useEffect,useLayoutEffect,useRef,useState,type CSSProperties} from 'react';
import {usePhotoSwipe} from './photoSwipe';
import './carouselGesture.css';
import demoViews from './demoPhotoViews.json';
import {cssTimeMs} from '../motionDuration';
export const normalize=(s:string)=>s.trim().toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
type PhotoView={id:number;label:string};
const catalogViews:Record<string,PhotoView[]>=demoViews;
export function photoViews(id:number){return catalogViews[String(id)]??[]}
export function Photo({id,alt,large=false,priority=false,onResult}:{id:number;alt:string;large?:boolean;priority?:boolean;onResult?:(success:boolean)=>void}){
 return <img className="costume" alt={alt} src={'/coleccion/'+id+'-432.webp'}
  srcSet={'/coleccion/'+id+'-432.webp 432w, /coleccion/'+id+'-896.webp 896w'}
  sizes={large?'(max-width: 768px) 96vw, 56vw':'(max-width: 560px) 94vw, 340px'}
  width="896" height="669" loading={large||priority?'eager':'lazy'} decoding="async" draggable={false} onLoad={e=>onResult?.(e.currentTarget.naturalWidth>0)} onError={()=>onResult?.(false)}/>;
}
type SlideState={index:number;presented?:number;previous?:number;failed?:boolean;direction:1|-1;revision:number;phase:'still'|'loading'|'moving';animate:boolean;swipeOrigin?:number};
export function usePhotoSelection(length:number){
 const [slide,setSlide]=useState<SlideState>({index:0,direction:1,revision:0,phase:'still',animate:false});
 function selection(s:SlideState,index:number,direction:1|-1,swipeOrigin?:number):SlideState{
  if(s.index===index)return s;
  // A second click during a slow load must keep the last decoded image, not
  // replace it with an unready request. Returning to that image is immediate.
  const previous=s.presented!==index?s.presented:undefined;
  return {index,presented:s.presented,previous,direction,revision:s.revision+1,phase:s.presented===index?'still':'loading',animate:true,swipeOrigin:previous===undefined?undefined:swipeOrigin};
 }
 function advance(delta:1|-1,origin?:number){if(length<2)return;setSlide(s=>selection(s,(s.index+delta+length)%length,delta,origin))}
 function select(index:number){setSlide(s=>selection(s,index,index>s.index?1:-1))}
 const loaded=useCallback((revision:number,success:boolean,animate:boolean,origin?:number)=>setSlide(s=>{
  if(s.revision!==revision||s.phase==='moving'||s.failed)return s;
  // An error finishes the request without claiming that its image loaded.
  // Keep the last successful image for a fallback and later slow requests.
  if(!success)return {...s,presented:s.presented===s.index?undefined:s.presented,previous:undefined,failed:true,phase:'still',animate:false,swipeOrigin:undefined};
  if(s.phase==='still')return s.presented===s.index?s:{...s,presented:s.index};
  const moving=s.animate&&animate&&s.previous!==undefined;
  return {...s,presented:s.index,previous:moving?s.previous:undefined,phase:moving?'moving':'still',swipeOrigin:moving?origin:undefined};
 }),[]);
 const cancel=useCallback((revision:number)=>setSlide(s=>{
  if(s.revision!==revision||s.phase==='still')return s;
  return s.phase==='loading'?{...s,animate:false,swipeOrigin:undefined}:{...s,previous:undefined,phase:'still',animate:false,swipeOrigin:undefined};
 }),[]);
 return {slide,advance,select,loaded,cancel};
}
// A moving photo retains only the last loaded outgoing photo. The current
// logical selection is accessible immediately; the outgoing one is visual
// only. Key by asset ID to reuse already-loaded elements on rapid reversal.
export function PhotoSlide({views,name,slide,onLoaded,onCancel,swipe,large=false}:{views:PhotoView[];name:string;slide:SlideState;onLoaded:(revision:number,success:boolean,animate:boolean,origin?:number)=>void;onCancel:(revision:number)=>void;swipe:ReturnType<typeof usePhotoSwipe>;large?:boolean}){
 const current=views[slide.index]??views[0],previous=slide.previous===undefined?undefined:views[slide.previous];
 const fallback=slide.failed&&slide.presented!==undefined?views[slide.presented]:undefined;
 const root=swipe.root,frame=useRef<HTMLDivElement>(null),outgoing=useRef<HTMLDivElement>(null);
 const visual=slide.phase==='still'?swipe.visual:undefined;
 const preview=visual?views[(slide.index+visual.direction+views.length)%views.length]:undefined;
 const moving=slide.phase==='moving';
 const canMove=()=>Boolean(root.current?.isConnected&&!root.current.closest('[hidden]')&&!document.hidden&&window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches);
 const ready=(success:boolean)=>{
  // If a neighbor was slow, the old image recenters while loading. Continue
  // from its actual rendered position, not the original finger coordinate.
  let origin=slide.swipeOrigin;
  if(origin!==undefined&&outgoing.current&&typeof DOMMatrixReadOnly!=='undefined'){
   try{origin=new DOMMatrixReadOnly(getComputedStyle(outgoing.current).transform).m41}catch{/* Browser without matrix parsing keeps the drag origin. */}
  }
  onLoaded(slide.revision,success,canMove(),origin);
 };
 useLayoutEffect(()=>{
  // A reuse from the preceding transition already has the image loaded, so
  // there is no new load event. Recover its actual readiness from the DOM.
  const img=frame.current?.querySelector('img');
  if(!slide.failed&&slide.phase!=='moving'&&img?.complete)ready(img.naturalWidth>0);
 },[slide.phase,slide.revision,slide.failed,onLoaded]);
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
 return <div className="photo-slide" ref={root} data-direction={slide.direction===1?'next':'previous'}
  data-swipe-enabled={views.length>1} data-swipe-direction={visual?.direction===1?'next':'previous'}
  data-swipe-settling={visual?.settling} data-swipe-origin={slide.swipeOrigin!==undefined}
  style={{'--swipe-offset':(visual?.offset??0)+'px','--swipe-origin':(slide.swipeOrigin??0)+'px'} as CSSProperties}
  {...(large?swipe.handlers:{})}>
  {previous&&<div ref={outgoing} className={'photo-frame photo-outgoing'+(moving?' photo-leaving':'')} aria-hidden="true" key={previous.id}><Photo id={previous.id} alt="" large={large}/></div>}
  {slide.failed&&fallback&&<div className={'photo-frame'+(visual?' photo-swipe-current':'')} key={fallback.id}><Photo id={fallback.id} alt={name+' · '+fallback.label+' · Última fotografía disponible'} large={large}/></div>}
  {slide.failed&&<p className="photo-load-error">No se pudo cargar esta fotografía. {fallback?'Se muestra la última disponible.':'Usa los controles para consultar otra.'}</p>}
  {!slide.failed&&<div ref={frame} className={'photo-frame'+(moving?' photo-incoming':previous?' photo-awaiting':visual?' photo-swipe-current':'')} key={current.id} onAnimationEnd={e=>{if(e.target===e.currentTarget&&(e.animationName==='atelier-photo-enter'||e.animationName==='atelier-photo-swipe-in'))onCancel(slide.revision)}}>
    <Photo id={current.id} alt={alt} large={large} priority={!!previous} onResult={ready}/>
   </div>}
  {preview&&<div className="photo-frame photo-swipe-preview" aria-hidden="true" key={fallback?.id===preview.id?"preview-"+preview.id:preview.id}><Photo id={preview.id} alt="" large={large} priority/></div>}
 </div>;
}
export function Gallery({id,name}:{id:number;name:string}){
 const views=photoViews(id);
 const {slide,advance,select,loaded,cancel}=usePhotoSelection(views.length);
 const swipe=usePhotoSwipe(views.length,slide.phase==='still'&&(!slide.failed||slide.presented!==undefined),advance);
 if(!views.length)return null;
 return <div><PhotoSlide views={views} name={name} slide={slide} onLoaded={loaded} onCancel={cancel} swipe={swipe} large/>
  {views.length>1&&<div className="angles">{views.map((view,i)=>
   <button key={view.id} className="secondary" aria-label={view.label} aria-pressed={i===slide.index} onClick={()=>select(i)}>
    <Photo id={view.id} alt=""/>
   </button>)}</div>}
  {views.length>1&&<span className="sr-only" role="status">Foto {slide.index+1} de {views.length} · {views[slide.index]?.label}{slide.failed?' · No se pudo cargar.':''}</span>}
 </div>;
}
