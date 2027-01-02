import {useLayoutEffect,useRef,useState} from 'react';
import {ArrowLeft,ChevronLeft,ChevronRight,ImageOff} from 'lucide-react';
import './visualPagination.css';
import {Gallery,PhotoSlide,usePhotoSelection,normalize,photoViews} from './Gallery';
import {type Model,PageStatus,useModelOptions} from './catalogShared';
import type {BrowseContext} from '../workspaceNavigation';
import photoTags from './demoPhotoTags.json';
import {usePhotoSwipe} from './photoSwipe';

// Etiqueta ilustrativa del laboratorio. No usar en consultas ni para autorizar.
const photos=new Map(Object.entries(photoTags));
const photoId=(model:Model)=>photos.get(model.id.slice(-17));

function CatalogCard({model,onOpen}:{model:Model;onOpen:()=>void}){
 const id=photoId(model);
 const views=id?photoViews(id):[];
 const {slide,advance,loaded,cancel}=usePhotoSelection(views.length);
 const {index}=slide;
 const current=views[index]??views[0];
 const swipe=usePhotoSwipe(views.length,slide.phase==='still'&&(!slide.failed||slide.presented!==undefined),advance);
 return <article className="catalog-card">
  {current?<div className="catalog-photo">
   <PhotoSlide views={views} name={model.name} slide={slide} onLoaded={loaded} onCancel={cancel} swipe={swipe}/>
   {views.length>1&&<div className="photo-navigation">
    <button type="button" className="secondary photo-control prev" aria-label={'Foto anterior de '+model.name} onClick={()=>advance(-1)}><ChevronLeft aria-hidden="true"/></button>
    <span className="photo-indicators" aria-hidden="true">{views.map((view,i)=><i key={view.id} data-current={i===index}/>)}</span>
    <button type="button" className="secondary photo-control next" aria-label={'Foto siguiente de '+model.name} onClick={()=>advance(1)}><ChevronRight aria-hidden="true"/></button>
    <span className="sr-only" role="status">Foto {index+1} de {views.length} · {current.label}{slide.failed?' · No se pudo cargar.':''}</span>
   </div>}
  </div>:<div className="catalog-photo"><div className="catalog-placeholder"><ImageOff aria-hidden="true"/><span>Sin fotografía</span></div></div>}
  <div className="catalog-copy"><small>{model.category} · {model.active?'Activo':'Inactivo'}</small><h2>{model.name}</h2><p>{model.description}</p></div>
  <button className="card-open secondary" type="button" aria-label={'Ver modelo '+model.name} data-model-id={model.id}
   {...swipe.handlers}
   onClick={e=>{if(!swipe.suppressPointerClick(e.detail))onOpen()}}
   onKeyDown={e=>{if(views.length>1&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();advance(e.key==='ArrowLeft'?-1:1)}}}/>
 </article>;
}

const DESKTOP_VIEWPORT='(min-width:64rem)';
const desktopPageSize=6,mobilePageSize=5;
type PageSize=typeof desktopPageSize|typeof mobilePageSize;
const viewportPageSize=():PageSize=>window.matchMedia?.(DESKTOP_VIEWPORT)?.matches?desktopPageSize:mobilePageSize;
// Keep the control short at 320 CSS pixels and when the sidebar opens. The
// first/last loaded pages and current page remain reachable; arrows traverse
// every intermediate page. Ellipses are decorative, not interactive.
function CatalogPagination({current,count,hasNext,waiting,onPage}:{current:number;count:number;hasNext:boolean;waiting:boolean;onPage:(value:number)=>void}){
 if(count<=1&&!hasNext)return null;
 const pages=count<=3?Array.from({length:count},(_,i)=>i+1):[1,Math.max(2,Math.min(current,count-1)),count];
 return <nav aria-label="Paginación del catálogo" className="catalog-pagination">
  <button className="secondary text-action catalog-pager-arrow" type="button" aria-label="Página anterior" disabled={current===1} onClick={()=>onPage(current-1)}><ChevronLeft aria-hidden="true"/></button>
  {pages.map((number,i)=><span className="catalog-page-slot" key={number}>
   {i>0&&number>pages[i-1]!+1&&<span className="catalog-page-gap" aria-hidden="true">…</span>}
   <button className="secondary text-action catalog-page-number" type="button" aria-label={'Página '+number} aria-current={current===number?'page':undefined} onClick={()=>onPage(number)}>{number}</button>
  </span>)}
  <button className="secondary text-action catalog-pager-arrow" type="button" aria-label="Página siguiente" disabled={current===count&&!hasNext} aria-disabled={current===count&&hasNext&&waiting||undefined} onClick={()=>{if(current<count||!waiting)onPage(current+1)}}><ChevronRight aria-hidden="true"/></button>
 </nav>;
}

export function VisualCatalog({page,online,selectedId,selected,onSelect,onBack,active=true,browse,onBrowse}:{
 page:ReturnType<typeof useModelOptions>;online:boolean;selectedId?:string;selected?:Model;
 onSelect:(model:Model,context:BrowseContext)=>void;onBack:()=>void;active?:boolean;browse:BrowseContext;onBrowse:(context:BrowseContext)=>void
}){
 const back=useRef<HTMLButtonElement>(null),list=useRef<HTMLDivElement>(null),detail=useRef<HTMLDivElement>(null);
 const previous=useRef({active,selectedId});
 useLayoutEffect(()=>{
  const prior=previous.current;previous.current={active,selectedId};
  if(!active||!prior.active||prior.selectedId===selectedId)return;
  const target=selectedId?detail.current:list.current;
  if(!target)return;
  target.dataset.detailMotion="true";
  const timer=window.setTimeout(()=>{delete target.dataset.detailMotion},420);
  return()=>{clearTimeout(timer);delete target.dataset.detailMotion};
 },[active,selectedId]);
 const searchRef=useRef<HTMLInputElement>(null);
 const wasSelected=useRef<string|undefined>(undefined);
 const [pageSize,setPageSize]=useState(viewportPageSize);
 const matches=page.data.items.filter(m=>normalize(m.name+' '+m.category).includes(normalize(browse.query)));
 const pageCount=Math.max(1,Math.ceil(matches.length/pageSize));
 const sourceIndex=browse.sourceId?matches.findIndex(model=>model.id===browse.sourceId):-1;
 const currentPage=sourceIndex>=0?Math.floor(sourceIndex/pageSize)+1:Math.max(1,Math.min(pageCount,Math.floor(((browse.page??1)-1)*(browse.pageSize??pageSize)/pageSize)+1));
 const offset=(currentPage-1)*pageSize;
 const visible=matches.slice(offset,offset+pageSize);
 const grid=useRef<HTMLDivElement>(null);
 const resizeFocus=useRef<{modelId?:string;label:string|null}|null>(null);
 const requestedMotion=useRef<'next'|'previous'|null>(null);
 const request=useRef<{cursor:string;query:string;fromPage:number;data:typeof page.data;advance:boolean;origin:HTMLElement|null}|null>(null);
 const failedCursor=useRef<string|null>(null);
 const canLoadMore=!!page.data.next_cursor&&online&&!page.loading;
 const fullLastPage=currentPage===pageCount&&visible.length===pageSize;
 useLayoutEffect(()=>{
  const media=window.matchMedia?.(DESKTOP_VIEWPORT);
  if(!media)return;
  const resize=()=>{
   const next=media.matches?desktopPageSize:mobilePageSize;
   if(next===pageSize)return;
   // An in-flight cursor may complete, but cannot advance the new layout.
   request.current=null;requestedMotion.current=null;
   if(active&&!selectedId){
    const focused=document.activeElement;
    if(focused instanceof HTMLElement&&list.current?.contains(focused)){
     const modelId=focused.closest('.catalog-card')?.querySelector<HTMLElement>('[data-model-id]')?.dataset.modelId;
     if(modelId||focused.closest('.catalog-pagination')){
      resizeFocus.current={modelId,label:focused.getAttribute('aria-label')};
      if(modelId)onBrowse({...browse,sourceId:modelId,page:currentPage,pageSize,scroll:window.scrollY});
     }
    }
   }
   setPageSize(next);
  };
  media.addEventListener?.('change',resize);
  // Also synchronize if the viewport changed between render and subscription.
  resize();
  return()=>media.removeEventListener?.('change',resize);
 },[active,selectedId,browse,currentPage,pageSize,onBrowse]);
 useLayoutEffect(()=>{
  const intent=resizeFocus.current;resizeFocus.current=null;
  if(!intent||!active||selectedId)return;
  const card=intent.modelId?Array.from(grid.current?.querySelectorAll<HTMLElement>('[data-model-id]')??[]).find(button=>button.dataset.modelId===intent.modelId):undefined;
  const controls=card?.closest('.catalog-card')?.querySelectorAll<HTMLElement>('button')??list.current?.querySelectorAll<HTMLElement>('.catalog-pagination button');
  const sameControl=Array.from(controls??[]).find(button=>button.getAttribute('aria-label')===intent.label&&!button.matches(':disabled,[aria-disabled=true]'));
  const target=sameControl??card??list.current?.querySelector<HTMLElement>('.catalog-pagination [aria-current=page]')??searchRef.current;
  target?.focus({preventScroll:true});
  target?.scrollIntoView?.({block:'nearest',behavior:'instant'});
 },[pageSize,active,selectedId]);
 // A cursor is an opaque continuation, not a known total. At a complete
 // page boundary the arrow can request one batch; a partial page is filled
 // first using the explicit text action, so newly loaded results aren't skipped.
 async function requestMore(advance:boolean){
  if(!canLoadMore||request.current||!page.data.next_cursor)return;
  const origin=document.activeElement instanceof HTMLElement&&list.current?.contains(document.activeElement)?document.activeElement:null;
  request.current={cursor:page.data.next_cursor,query:browse.query,fromPage:currentPage,data:page.data,advance,origin};
  await page.more();
 }
 function changePage(next:number){
  if(next===currentPage||next<1)return;
  if(next>pageCount){
   if(next===currentPage+1&&fullLastPage)void requestMore(true);
   return;
  }
  request.current=null;
  requestedMotion.current=next>currentPage?'next':'previous';
  onBrowse({query:browse.query,page:next,pageSize,sourceId:matches[(next-1)*pageSize]?.id,scroll:0});
 }
 useLayoutEffect(()=>{
  const waiting=request.current;
  if(!waiting)return;
  // Never steal focus or move a list after the operator changed context.
  if(!active||selectedId||waiting.query!==browse.query||waiting.fromPage!==currentPage){request.current=null;return}
  if(page.loading)return;
  if(page.error){failedCursor.current=waiting.cursor;request.current=null;return}
  if(page.data===waiting.data)return;
  request.current=null;failedCursor.current=null;
  // usePage invalidates stale responses and appends in original order.
  // Check the prior prefix as well in case a refresh replaced this batch.
  const extendsPage=page.data.items.length>waiting.data.items.length&&waiting.data.items.every((item,index)=>page.data.items[index]?.id===item.id);
  if(waiting.advance&&extendsPage&&currentPage<pageCount){changePage(currentPage+1);return}
  // A load-more action may disappear after filling the last partial page.
  // Keep a usable focus target without interrupting an operator who moved on.
  if(waiting.origin&&(document.activeElement===document.body||document.activeElement===waiting.origin)){
   if(waiting.origin.isConnected&&!waiting.origin.matches(':disabled')){
    if(document.activeElement===document.body)waiting.origin.focus();
   }else{
    const older=new Set(waiting.data.items.map(item=>item.id));
    const added=visible.find(item=>!older.has(item.id));
    const target=Array.from(grid.current?.querySelectorAll<HTMLButtonElement>('[data-model-id]')??[]).find(button=>button.dataset.modelId===added?.id)
      ??list.current?.querySelector<HTMLElement>('.catalog-pagination [aria-current=page]')??searchRef.current;
    target?.focus();
   }
  }
 },[active,selectedId,browse.query,currentPage,pageCount,page.data,page.loading,page.error]);
 useLayoutEffect(()=>{
  const direction=requestedMotion.current;requestedMotion.current=null;
  if(!direction||!active||selectedId)return;
  const root=grid.current;
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  if(root&&!reduced)root.dataset.paginationMotion=direction;
  const heading=list.current?.closest('section')?.querySelector<HTMLElement>('h1');
  if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}
  window.scrollTo({top:0,behavior:reduced?'instant':'smooth'});
  const end=()=>{if(root)delete root.dataset.paginationMotion};
  const timer=window.setTimeout(end,420);
  return()=>{clearTimeout(timer);end()};
 },[active,currentPage,selectedId]);
 useLayoutEffect(()=>{
  if(!active)return;
  if(selectedId&&selectedId!==wasSelected.current){wasSelected.current=selectedId;back.current?.focus();window.scrollTo(0,0)}
  else if(!selectedId&&wasSelected.current){
   wasSelected.current=undefined;
   const target=Array.from(list.current?.querySelectorAll<HTMLButtonElement>('[data-model-id]')??[]).find(button=>button.dataset.modelId===browse.sourceId)??searchRef.current;
   target?.focus({preventScroll:true});
   if(browse.pageSize!==undefined&&browse.pageSize!==pageSize)target?.scrollIntoView?.({block:'nearest',behavior:'instant'});
   else window.scrollTo(0,browse.scroll);
  }
 },[selectedId,active,browse.sourceId,browse.scroll,browse.pageSize,pageSize]);
 const photo=selected&&photoId(selected);
 return <>
  <div ref={list} hidden={!!selectedId}>
   <label>Buscar en modelos cargados<input ref={searchRef} type="search" value={browse.query} placeholder="Nombre o categoría" onChange={e=>{request.current=null;onBrowse({query:e.target.value,page:1,pageSize,scroll:0})}}/></label>
   <p className={browse.query?undefined:'sr-only'} role="status">{matches.length} {matches.length===1?'coincidencia':'coincidencias'} entre {page.data.items.length} {page.data.items.length===1?'modelo cargado':'modelos cargados'}.</p>
   <div className="products" key={currentPage} ref={grid}>{visible.map(m=><CatalogCard key={m.id} model={m} onOpen={()=>onSelect(m,{query:browse.query,page:currentPage,pageSize,scroll:window.scrollY,sourceId:m.id})}/>)}</div>
   {matches.length>0&&<p className="catalog-page-summary" role="status">Página {currentPage} de {pageCount}{page.data.next_cursor?' cargadas':''} · {offset+1}–{offset+visible.length} de {matches.length} {matches.length===1?'modelo':'modelos'}</p>}
   <CatalogPagination current={currentPage} count={pageCount} hasNext={fullLastPage&&!!page.data.next_cursor} waiting={!canLoadMore} onPage={changePage}/>
   {page.data.next_cursor&&fullLastPage&&<p className="catalog-page-hint">La flecha siguiente consulta más modelos.</p>}
   <PageStatus page={{...page,
    data:{...page.data,next_cursor:fullLastPage||currentPage<pageCount&&!browse.query?null:page.data.next_cursor},
    more:()=>requestMore(false),
    reload:()=>failedCursor.current===page.data.next_cursor&&!!page.data.next_cursor?requestMore(fullLastPage):page.reload()
   }} online={online} more={browse.query?'Buscar en los siguientes modelos':'Consultar más modelos'} empty="Todavía no hay modelos registrados."/>
   {!page.loading&&!page.error&&page.data.items.length>0&&!matches.length&&<p role="status">No hay coincidencias entre los modelos cargados.</p>}
  </div>
  {selectedId&&<><div className="catalog-back"><button className="secondary icon-action" type="button" ref={back} aria-label="Volver al catálogo visual" title="Volver al catálogo visual" onClick={onBack}><ArrowLeft aria-hidden="true"/></button></div>
   {!selected?<p role="status">{page.loading?'Consultando modelos…':'Este modelo no está entre los resultados actuales. Regresa al catálogo y consulta de nuevo.'}</p>:<div ref={detail} className="product-detail">
    {photo&&<Gallery key={selected.id} id={photo} name={selected.name}/>}
    <section className="panel"><p className="eyebrow">{selected.category}</p><h2>{selected.name}</h2>
     <p>{selected.description}</p>{photo&&<p>Imagen ilustrativa de la colección de demostración.</p>}
     {!selected.active&&<p className="notice">Modelo inactivo para nuevos tickets.</p>}
    </section>
   </div>}</>}
 </>;
}
