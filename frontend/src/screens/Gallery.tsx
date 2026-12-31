import {useState} from 'react';
export const normalize=(s:string)=>s.trim().toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
export function Photo({id,alt,large=false}:{id:number;alt:string;large?:boolean}){
 return <img className="costume" alt={alt} src={'/coleccion/'+id+'-432.webp'}
  srcSet={'/coleccion/'+id+'-432.webp 432w, /coleccion/'+id+'-896.webp 896w'}
  sizes={large?'(max-width: 768px) 96vw, 56vw':'(max-width: 560px) 94vw, 340px'}
  width="896" height="669" loading={large?'eager':'lazy'} decoding="async"/>;
}
export function Gallery({id,name}:{id:number;name:string}){
 const [index,setIndex]=useState(0);
 const angles=['Frente','Espalda','Detalle del cuello','En uso'];
 return <div><Photo id={index?10+index:id} alt={name+' · '+angles[index]} large/>
  {id===1&&<div className="angles">{angles.map((angle,i)=>
   <button key={angle} className="secondary" aria-label={angle} aria-pressed={i===index} onClick={()=>setIndex(i)}>
    <Photo id={i?10+i:id} alt=""/>
   </button>)}</div>}
 </div>;
}
