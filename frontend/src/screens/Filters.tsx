import {useId,useState,type ReactNode} from 'react';
import {SlidersHorizontal,ChevronDown} from 'lucide-react';

export function Filters({label,children}:{label:string;children:ReactNode}){
 const [open,setOpen]=useState(false);
 const id=useId();
 return <div className="filter-panel">
   <button type="button" className="secondary filter-toggle" aria-controls={id}
     aria-expanded={open} onClick={()=>setOpen(!open)}>
     <SlidersHorizontal aria-hidden="true"/>{label}<ChevronDown className="filter-chevron" aria-hidden="true"/>
   </button>
   <div id={id}>{children}</div>
 </div>;
}
