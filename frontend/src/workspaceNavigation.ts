import {useCallback,useEffect,useRef,useState} from 'react';
export type View='inventory'|'tickets'|'returns'|'dashboard'|'admin';
export type CatalogChoice='visual'|'inventory'|'models'|'customers';
export type BrowseContext={query:string;scroll:number;page?:number;pageSize?:5|6;sourceId?:string};
export type CatalogRoute={section:CatalogChoice;modelId?:string;browse?:BrowseContext};
export type WorkspaceRoute={view:View;catalog:CatalogRoute;password?:true};
export const home=():WorkspaceRoute=>({view:'inventory',catalog:{section:'visual'}});
const same=(a:WorkspaceRoute,b:WorkspaceRoute)=>a.view===b.view&&a.catalog.section===b.catalog.section&&a.catalog.modelId===b.catalog.modelId&&a.password===b.password;

// Only opaque, session-local indexes enter browser history. Catalog context
// is held in memory and discarded on logout; older sessions cannot restore it.
export function useWorkspaceNavigation(beforeChange?:(from:WorkspaceRoute,to:WorkspaceRoute,kind:'push'|'replace'|'pop')=>void){
 const [route,setRoute]=useState<WorkspaceRoute>(home);
 const current=useRef(route);
 const epoch=useRef<string|null>(null);
 const entries=useRef(new Map<number,WorkspaceRoute>());
 const index=useRef(0);
 const passwordPending=useRef(false);
 const setPasswordPending=useCallback((pending:boolean)=>{passwordPending.current=pending},[]);
 const apply=useCallback((next:WorkspaceRoute,kind?:'push'|'replace'|'pop')=>{if(kind&&!same(current.current,next))beforeChange?.(current.current,next,kind);current.current=next;setRoute(next)},[beforeChange]);
 const start=useCallback(()=>{
  epoch.current=crypto.randomUUID();entries.current.clear();index.current=0;passwordPending.current=false;
  const next=home();entries.current.set(0,next);
  history.replaceState({atelierNav:epoch.current,index:0},'');apply(next);
 },[apply]);
 const clear=useCallback(()=>{
  epoch.current=null;entries.current.clear();index.current=0;passwordPending.current=false;history.replaceState(null,'');apply(home());
 },[apply]);
 const go=useCallback((next:WorkspaceRoute)=>{
  if(!epoch.current||passwordPending.current)return;
  if(same(current.current,next))return;
  for(const k of entries.current.keys())if(k>index.current)entries.current.delete(k);
  index.current++;entries.current.set(index.current,next);
  if(history.state?.atelierDrawer)history.replaceState({atelierNav:epoch.current,index:index.current},'');
  else history.pushState({atelierNav:epoch.current,index:index.current},'');
  apply(next,'push');
 },[apply]);
 const replace=useCallback((next:WorkspaceRoute)=>{
  if(!epoch.current||passwordPending.current)return;
  entries.current.set(index.current,next);apply(next,'replace');
 },[apply]);
 const backToCatalog=useCallback(()=>{
  const prev=entries.current.get(index.current-1);
  if(prev?.view==='inventory'&&prev.catalog.section==='visual'&&!prev.catalog.modelId)history.back();
  else go(home());
 },[go]);
 const backFromPassword=useCallback(()=>{
  if(passwordPending.current||!current.current.password)return;
  const {password:ignored,...next}=current.current;void ignored;
  // Explicit Cancel/native Back restores the underlying view synchronously.
  // A prior blocked browser Back can create a duplicate history index; do not
  // depend on the browser traversing it to leave a completed voluntary form.
  replace(next);
 },[replace]);
 useEffect(()=>{
  const onPop=(event:PopStateEvent)=>{
   if(!epoch.current)return;
   const state=event.state as {atelierNav?:string;index?:number}|null;
   const next=state?.atelierNav===epoch.current&&typeof state.index==='number'?entries.current.get(state.index):undefined;
   if(passwordPending.current&&current.current.password&&!next?.password){
    // Back must not conceal an in-flight password change or expose private content.
    history.pushState({atelierNav:epoch.current,index:index.current},'');return;
   }
   if(next){index.current=state!.index!;apply(next,'pop')}
   else start();
  };
  window.addEventListener('popstate',onPop);return()=>window.removeEventListener('popstate',onPop);
 },[apply,start]);
 return {route,start,clear,go,replace,backToCatalog,backFromPassword,setPasswordPending};
}
