import {Brand} from '../Brand';
export default function Showroom({onExit}:{onExit:()=>void}){
 return <><header className="brand-bar"><Brand/><button onClick={onExit}>Acceso del personal</button></header>
 <main id="main"><h1>Catálogo de disfraces</h1></main></>
}
