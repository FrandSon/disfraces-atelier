import {useCallback,useEffect,useRef} from 'react';
import type {WorkspaceRoute} from './workspaceNavigation';

// A position belongs to an authenticated screen, never a URL, storage key,
// user record, form value, or browser history entry. Account Security is one
// screen regardless of which workspace route opened it.
export function workspaceScreenKey(route:WorkspaceRoute):string{
 return route.password?'security':route.view==='inventory'
  ?'inventory:'+route.catalog.section+(route.catalog.modelId?':'+route.catalog.modelId:'')
  :route.view;
}
type Position={top:number;anchor?:{id:string;delta:number}};
const securityLandmarks=['security-password-title','security-mfa-title','security-telegram-title','navigation-preferences-heading'];
const isDetail=(key:string|null)=>!!key?.startsWith('inventory:visual:');
const areCatalogTabs=(a:string|null,b:string)=>!!a?.startsWith('inventory:')&&b.startsWith('inventory:')&&!isDetail(a)&&!isDetail(b);

// offsetTop uses layout, not the temporary transform during an entrance.
// The delta compensates for status/QR/link content above changing height.
function layoutTop(node:HTMLElement){
 let result=0;
 for(let current:HTMLElement|null=node;current;current=current.offsetParent instanceof HTMLElement?current.offsetParent:null)result+=current.offsetTop;
 return result;
}
function snapshot(root:HTMLElement):Position{
 const top=Math.max(0,window.scrollY);
 if(!top||!root.matches('[data-private-pass]'))return {top};
 let anchor:Position['anchor'];
 for(const id of securityLandmarks){
  const node=document.getElementById(id);
  if(node&&root.contains(node)&&layoutTop(node)<=top+Math.min(120,window.innerHeight*.25))
   anchor={id,delta:top-layoutTop(node)};
 }
 return {top,anchor};
}
function scrollImmediately(top:number){
 const maximum=Math.max(0,(document.scrollingElement??document.documentElement).scrollHeight-window.innerHeight);
 const bounded=Math.min(maximum,top);
 if(Math.abs(window.scrollY-bounded)>1)window.scrollTo({top:bounded,behavior:'instant'});
}
function inViewport(node:HTMLElement){
 const box=node.getBoundingClientRect();
 const bar=document.querySelector<HTMLElement>('.mobile-navigation:not([inert])');
 const limit=bar&&!bar.contains(node)&&bar.getBoundingClientRect().top>0?Math.min(window.innerHeight,bar.getBoundingClientRect().top):window.innerHeight;
 return box.width>0&&box.height>0&&box.top>=0&&box.bottom<=limit&&!node.closest('[hidden],[inert]');
}
function focusVisible(root:HTMLElement){
 const active=document.activeElement;
 // Keep a still-visible navigation control or existing control focused.
 if(active instanceof HTMLElement&&active!==document.body&&inViewport(active))return;
 const candidates=Array.from(root.querySelectorAll<HTMLElement>('h1,h2,h3'));
 const heading=candidates.find(node=>inViewport(node));
 if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});return}
 // If the heading is above the restored viewport, choose a visible local
 // control instead of forcing the keyboard onto an editable field or an
 // off-screen control. Never focus the tall scrolling container itself.
 const control=Array.from(root.querySelectorAll<HTMLElement>('button[type=button]:not(:disabled),a[href]')).find(node=>inViewport(node));
 control?.focus({preventScroll:true});
}

export function useWorkspaceScroll(){
 const positions=useRef(new Map<string,Position>());
 const active=useRef<{key:string;root:HTMLElement;waiting:boolean}|null>(null);
 const previous=useRef<string|null>(null);
 const concealedSinceLastShow=useRef(false);
 const stop=useRef<(()=>void)|null>(null);

 useEffect(()=>{
  // SPA owns restoration; browser native restoration cannot overwrite it.
  const old=history.scrollRestoration;
  history.scrollRestoration='manual';
  return()=>{history.scrollRestoration=old;stop.current?.()};
 },[]);

 const capture=useCallback((cause:'conceal'|'route'='conceal')=>{
  if(cause==='conceal')concealedSinceLastShow.current=true;
  stop.current?.();
  const current=active.current;
  if(!current)return; // repeated conceal signals cannot overwrite
  if(!current.waiting&&!current.root.closest('[hidden]')){
   const map=positions.current;
   map.delete(current.key);
   map.set(current.key,snapshot(current.root));
   if(map.size>50)map.delete(map.keys().next().value!);
  }
  active.current=null;
 },[]);
 const reset=useCallback(()=>{
  stop.current?.();active.current=null;previous.current=null;concealedSinceLastShow.current=false;positions.current.clear();
 },[]);
 const beforeNavigation=useCallback((from:WorkspaceRoute,to:WorkspaceRoute,kind:'push'|'replace'|'pop')=>{
  const next=workspaceScreenKey(to);
  if(workspaceScreenKey(from)===next)return; // pagination/filter owns its scroll
  capture('route');
  if(kind==='push'&&isDetail(next))positions.current.delete(next); // newly opened model starts at heading
 },[capture]);

 const restore=useCallback((key:string,root:HTMLElement)=>{
  stop.current?.();
  const before=previous.current;
  const afterConcealment=concealedSinceLastShow.current;
  previous.current=key;concealedSinceLastShow.current=false;
  active.current={key,root,waiting:false};
  const saved=positions.current.get(key);
  const detailReturn=isDetail(before)&&key==='inventory:visual';
  // VisualCatalog explicitly restores the originating card, page and offset.
  // Successful required MFA enrollment can change the route policy while
  // its recovery codes remain mounted. Keep their focused, in-place view.
  if(detailReturn||before==='security:enrollment'&&key==='security'&&!afterConcealment)return;
  const top=saved?.top??0;
  function target(){
   const rememberedAnchor=saved?.anchor;
   const anchor=rememberedAnchor?document.getElementById(rememberedAnchor.id):null;
   return Math.max(0,anchor&&rememberedAnchor&&root.contains(anchor)?layoutTop(anchor)+rememberedAnchor.delta:top);
  }
  function place(){scrollImmediately(target())}
  if(!isDetail(key)&&before!==key&&!top&&!areCatalogTabs(before,key)){
   const heading=root.querySelector<HTMLElement>('h1,h2');
   if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}
  }
  place();
  // Account status is read again after concealment (not retaining private
  // passwords, codes or links). Restore on async settlement, but stop
  // immediately if the operator starts interacting.
  if(!saved||!top){
   if(before===key)focusVisible(root);
   return;
  }
  let frame=0,timer=0,observer:MutationObserver|undefined,done=false;
  const events=['pointerdown','wheel','touchstart','keydown'] as const;
  function cancel(){
   if(done)return;done=true;cancelAnimationFrame(frame);window.clearTimeout(timer);observer?.disconnect();
   for(const event of events)window.removeEventListener(event,userInteracted,true);
   if(stop.current===cancel)stop.current=null;
  }
  function finish(){
   if(active.current?.root===root)active.current.waiting=false;
   cancel();
  }
  function userInteracted(){finish()}
  function settled(){
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(()=>{
    if(done||active.current?.root!==root||root.closest('[hidden]')){cancel();return}
    place();
    if(!root.querySelector('[data-scroll-pending=true]')){focusVisible(root);finish()}
   });
  }
  stop.current=cancel;
  for(const event of events)window.addEventListener(event,userInteracted,{capture:true,passive:true});
  if(root.querySelector('[data-scroll-pending=true]')&&typeof MutationObserver!=='undefined'){
   active.current.waiting=true;
   observer=new MutationObserver(settled);
   observer.observe(root,{subtree:true,attributes:true,attributeFilter:['data-scroll-pending'],childList:true});
  }
  timer=window.setTimeout(finish,16000);
  settled();
  return cancel;
 },[]);
 return {beforeNavigation,capture,reset,restore};
}
