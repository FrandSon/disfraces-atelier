import {useOnline} from './catalogShared';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ShoppingBag,KeyRound} from 'lucide-react';
import {Brand} from '../Brand';
import products from './collection.json';
import {Gallery,Photo,normalize} from './Gallery';

type Product=typeof products[number];
type Line={item:Product;size:string;qty:number};
type View='list'|'cart'|'receipt'|Product;
const usd=(cents:number)=>'USD '+(cents/100).toFixed(2);
const categories=[...new Set(products.map(p=>p.category))];
const sizes=[...new Set(products.flatMap(p=>p.sizes))];

export default function Showroom({onExit}:{onExit:()=>void}){
 const online=useOnline();
 const [view,show]=useState<View>('list');
 const [query,search]=useState('');
 const [category,filter]=useState('');
 const [size,setSize]=useState('');
 const [variant,choose]=useState('');
 const [cart,setCart]=useState<Line[]>([]);
 const [receipt,setReceipt]=useState<Line[]>([]);
 const heading=useRef<HTMLHeadingElement>(null);
 const matches=products.filter(p=>(!category||category===p.category)&&(!size||p.sizes.includes(size))&&normalize(p.name).includes(normalize(query)));
 const lines=view==='receipt'?receipt:cart;
 const count=cart.reduce((sum,l)=>sum+l.qty,0);
 const total=lines.reduce((sum,l)=>sum+l.item.cents*l.qty,0);
 useEffect(()=>{heading.current?.focus({preventScroll:true});if(window.scrollY)window.scrollTo(0,0)},[view]);
 function add(item:Product){
  setCart(old=>{
   const found=old.find(l=>l.item===item&&l.size===variant);
   return found?old.map(l=>l===found?{...l,qty:l.qty+1}:l):[...old,{item,size:variant,qty:1}];
  });
  show('cart');
 }
 function change(line:Line,qty:number){
  setCart(old=>old.map(l=>l===line?{...l,qty}:l).filter(l=>l.qty>0));
 }
 return <>
  <a className="skip" href="#main">Saltar al contenido</a>
  <header className="brand-bar"><Brand/><div className="actions">
   <button className="secondary" onClick={onExit}><KeyRound aria-hidden="true"/>Acceso del personal</button>
   <button onClick={()=>show('cart')}><ShoppingBag aria-hidden="true"/>Carrito ({count})</button>
  </div></header>
  <main id="main" className="shop">
   {!online&&<p className="global-banner" role="status">Sin conexión. El carrito se conserva hasta que salgas. Los cambios están bloqueados.</p>}
   {view!=='list'&&<button className="secondary" onClick={()=>show('list')}><ArrowLeft aria-hidden="true"/>Volver al catálogo</button>}
   <p className="eyebrow">Colección de demostración</p>
   <h1 tabIndex={-1} ref={heading}>{view==='list'?'Catálogo de disfraces':view==='cart'?'Tu carrito':view==='receipt'?'Compra simulada':view.name}</h1>
   {view==='list'?<>
    <div className="grid panel">
     <label>Buscar disfraz<input type="search" value={query} onChange={e=>search(e.target.value)} placeholder="Nombre del disfraz"/></label>
     <label>Categoría<select value={category} onChange={e=>filter(e.target.value)}><option value="">Todas</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
     <label>Talla<select value={size} onChange={e=>setSize(e.target.value)}><option value="">Todas</option>{sizes.map(s=><option key={s}>{s}</option>)}</select></label>
     <button className="secondary" onClick={()=>{search('');filter('');setSize('')}}>Limpiar filtros</button>
    </div>
    <p role="status">{matches.length?matches.length+' de '+products.length+' modelos':'No encontramos disfraces. Prueba con otra talla o categoría.'}</p>
    <div className="products">{matches.map(p=><article key={p.id}>
     <Photo id={p.id} alt={p.description}/><div><small>{p.category}</small><h2>{p.name}</h2>
     <p>{p.sizes.join(' · ')}</p><strong>{usd(p.cents)}</strong>
     <button aria-label={'Ver detalle de '+p.name} onClick={()=>{choose(size||p.sizes[0]!);show(p)}}>Ver detalle</button></div>
    </article>)}</div>
   </>:typeof view==='object'?<div className="product-detail">
    <Gallery id={view.id} name={view.name}/>
    <section className="panel stack"><h2>{view.category}</h2><p>{view.description}</p><strong>{usd(view.cents)}</strong>
     <label>Talla<select value={variant} onChange={e=>choose(e.target.value)}>{view.sizes.map(s=><option key={s}>{s}</option>)}</select></label>
     <p>Las tallas son ilustrativas. La selección no reserva prendas.</p>
     <button disabled={!online} onClick={()=>add(view)}>Añadir al carrito</button>
    </section>
   </div>:<section className="panel stack">
    {view==='receipt'&&<p className="success">Simulación completada. No se realizó ningún cobro ni se generó un pedido.</p>}
    {!lines.length&&<p>Tu carrito está vacío.</p>}
    {lines.map(l=><div className="cart-line" key={l.item.id+l.size}>
     <Photo id={l.item.id} alt=""/><strong>{l.item.name} · {l.size}</strong>
     <span>{l.qty} × {usd(l.item.cents)}</span>
     {view==='cart'&&<div className="actions">{[[-1,'Restar','−'],[1,'Sumar','+'],[0,'Quitar','Quitar']].map(([delta,title,text])=>
      <button key={title} className="secondary" disabled={!online||(delta===-1&&l.qty===1)} aria-label={title+' '+l.item.name+' '+l.size} onClick={()=>change(l,delta?l.qty+Number(delta):0)}>{text}</button>)}</div>}
    </div>)}
    {lines.length>0&&<><p role="status">Total <strong>{usd(total)}</strong></p>
     {view==='cart'&&<><p>Solo para demostración. No se cobran importes ni se guardan pedidos. Al salir se vacía el carrito.</p>
      <button disabled={!online} onClick={()=>{if(!navigator.onLine)return;setReceipt(cart);setCart([]);show('receipt')}}>Simular compra sin pago</button></>}</>}
   </section>}
  </main>
 </>;
}
