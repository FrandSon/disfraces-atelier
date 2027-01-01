import {useLayoutEffect,useRef} from 'react';
import {ArrowLeft,ChevronLeft,ChevronRight,ImageOff} from 'lucide-react';
import {Gallery,PhotoSlide,usePhotoSelection,normalize,photoViews} from './Gallery';
import {type Model,PageStatus,useModelOptions} from './catalogShared';
import type {BrowseContext} from '../workspaceNavigation';
import photoTags from './demoPhotoTags.json';

// Etiqueta ilustrativa del laboratorio. No usar en consultas ni para autorizar.
const photos=new Map(Object.entries(photoTags));
const photoId=(model:Model)=>photos.get(model.id.slice(-17));

function CatalogCard({model,onOpen}:{model:Model;onOpen:()=>void}){
 const id=photoId(model);
 const views=id?photoViews(id):[];
 const {slide,advance,loaded,cancel}=usePhotoSelection(views.length);
 const {index}=slide;
 const current=views[index]??views[0];
 const touch=useRef<{x:number;y:number}|null>(null),swiped=useRef(false);
 return <article className="catalog-card">
  {current?<div className="catalog-photo">
   <PhotoSlide views={views} name={model.name} slide={slide} onLoaded={loaded} onCancel={cancel}/>
   {views.length>1&&<div className="photo-navigation">
    <button type="button" className="secondary photo-control prev" aria-label={'Foto anterior de '+model.name} onClick={()=>advance(-1)}><ChevronLeft aria-hidden="true"/></button>
    <span className="photo-indicators" aria-hidden="true">{views.map((view,i)=><i key={view.id} data-current={i===index}/>)}</span>
    <button type="button" className="secondary photo-control next" aria-label={'Foto siguiente de '+model.name} onClick={()=>advance(1)}><ChevronRight aria-hidden="true"/></button>
    <span className="sr-only" role="status">Foto {index+1} de {views.length} · {current.label}</span>
   </div>}
  </div>:<div className="catalog-photo"><div className="catalog-placeholder"><ImageOff aria-hidden="true"/><span>Sin fotografía</span></div></div>}
  <div className="catalog-copy"><small>{model.category} · {model.active?'Activo':'Inactivo'}</small><h2>{model.name}</h2><p>{model.description}</p></div>
  <button className="card-open secondary" type="button" aria-label={'Ver modelo '+model.name} data-model-id={model.id}
   onPointerDown={e=>{swiped.current=false;if(e.pointerType==='touch'&&e.isPrimary&&views.length>1)touch.current={x:e.clientX,y:e.clientY}}}
   onPointerCancel={()=>{touch.current=null;swiped.current=false}}
   onPointerUp={e=>{const start=touch.current;touch.current=null;if(!start)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.5){swiped.current=true;advance(dx<0?1:-1)}}}
   onClick={e=>{if(swiped.current&&e.detail!==0){swiped.current=false;return}onOpen()}}
   onKeyDown={e=>{if(views.length>1&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();advance(e.key==='ArrowLeft'?-1:1)}}}/>
 </article>;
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
 const wasSelected=useRef(false);
 const matches=page.data.items.filter(m=>normalize(m.name+' '+m.category).includes(normalize(browse.query)));
 useLayoutEffect(()=>{
  if(!active)return;
  if(selectedId){wasSelected.current=true;back.current?.focus();window.scrollTo(0,0)}
  else if(wasSelected.current){
   wasSelected.current=false;
   const target=Array.from(list.current?.querySelectorAll<HTMLButtonElement>('[data-model-id]')??[]).find(button=>button.dataset.modelId===browse.sourceId)??searchRef.current;
   target?.focus({preventScroll:true});window.scrollTo(0,browse.scroll);
  }
 },[selectedId,active,browse.sourceId,browse.scroll]);
 const photo=selected&&photoId(selected);
 return <>
  <div ref={list} hidden={!!selectedId}>
   <label>Buscar en modelos cargados<input ref={searchRef} type="search" value={browse.query} placeholder="Nombre o categoría" onChange={e=>onBrowse({query:e.target.value,scroll:0})}/></label>
   <p className={browse.query?undefined:'sr-only'} role="status">{matches.length} {matches.length===1?'coincidencia':'coincidencias'} entre {page.data.items.length} {page.data.items.length===1?'modelo cargado':'modelos cargados'}.</p>
   <div className="products">{matches.map(m=><CatalogCard key={m.id} model={m} onOpen={()=>onSelect(m,{query:browse.query,scroll:window.scrollY,sourceId:m.id})}/>)}</div>
   <PageStatus page={page} online={online} more={browse.query?'Buscar en los siguientes modelos':undefined} empty="Todavía no hay modelos registrados."/>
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
