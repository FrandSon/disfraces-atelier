import {useState} from 'react';
import demoViews from './demoPhotoViews.json';
export const normalize=(s:string)=>s.trim().toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
type PhotoView={id:number;label:string};
const catalogViews:Record<string,PhotoView[]>=demoViews;
export function photoViews(id:number){return catalogViews[String(id)]??[]}
export function Photo({id,alt,large=false}:{id:number;alt:string;large?:boolean}){
 return <img key={id} className="costume motion-photo" alt={alt} src={'/coleccion/'+id+'-432.webp'}
  srcSet={'/coleccion/'+id+'-432.webp 432w, /coleccion/'+id+'-896.webp 896w'}
  sizes={large?'(max-width: 768px) 96vw, 56vw':'(max-width: 560px) 94vw, 340px'}
  width="896" height="669" loading={large?'eager':'lazy'} decoding="async" draggable={false}/>;
}
export function Gallery({id,name}:{id:number;name:string}){
 const [index,setIndex]=useState(0);
 const views=photoViews(id),current=views[index]??views[0];
 if(!current)return null;
 return <div><Photo id={current.id} alt={name+' · '+current.label} large/>
  {views.length>1&&<div className="angles">{views.map((view,i)=>
   <button key={view.id} className="secondary" aria-label={view.label} aria-pressed={i===index} onClick={()=>setIndex(i)}>
    <Photo id={view.id} alt=""/>
   </button>)}</div>}
 </div>;
}
