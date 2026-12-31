import {useEffect,useRef,useState} from 'react';
import {Gallery,Photo,normalize} from './Gallery';
import {type Model,type ScreenProps,PageStatus,useModelOptions} from './catalogShared';
import photoTags from './demoPhotoTags.json';

// Etiqueta ilustrativa del laboratorio. No usar en consultas ni para autorizar.
const photos=new Map(Object.entries(photoTags));
const photoId=(model:Model)=>photos.get(model.id.slice(-17));

export function VisualCatalog({api,online,selected,onSelect}:Pick<ScreenProps,'api'>&{
 online:boolean;selected?:Model;onSelect:(model?:Model)=>void
}){
 const page=useModelOptions(api,online,25);
 const [search,setSearch]=useState('');
 const back=useRef<HTMLButtonElement>(null);
 const source=useRef<HTMLButtonElement>(null);
 const matches=page.data.items.filter(m=>normalize(m.name+' '+m.category).includes(normalize(search)));
 useEffect(()=>{if(selected)back.current?.focus();else source.current?.focus()},[selected]);
 const photo=selected&&photoId(selected);
 return <>
  <div hidden={!!selected}>
   <label>Buscar en modelos cargados<input type="search" value={search} placeholder="Nombre o categoría" onChange={e=>setSearch(e.target.value)}/></label>
   <p role="status">{matches.length} coincidencias entre {page.data.items.length} modelos cargados.</p>
   <div className="products">{matches.map(m=>{
    const id=photoId(m);
    return <article key={m.id}>
     {id&&<Photo id={id} alt={m.name}/>}
     <div><small>{m.category} · {m.active?'Activo':'Inactivo'}</small>
      <h2>{m.name}</h2><p>{m.description}</p>
      <button aria-label={'Ver modelo '+m.name} onClick={e=>{source.current=e.currentTarget;onSelect(m)}}>Ver modelo</button></div>
    </article>;
   })}</div>
   <PageStatus page={page} online={online} more={search?'Buscar en los siguientes modelos':undefined} empty="Todavía no hay modelos registrados."/>
  </div>
  {selected&&<><button className="secondary" ref={back} onClick={()=>onSelect()}>Volver al catálogo visual</button>
   <div className="product-detail">
    {photo&&<Gallery id={photo} name={selected.name}/>}
    <section className="panel"><p className="eyebrow">{selected.category}</p><h2>{selected.name}</h2>
     <p>{selected.description}</p>{photo&&<p>Imagen ilustrativa de la colección de demostración.</p>}
     {!selected.active&&<p className="notice">Modelo inactivo para nuevos tickets.</p>}
    </section>
   </div></>}
 </>;
}
