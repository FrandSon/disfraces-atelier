export function Brand({onHome}:{onHome?:()=>void}={}){
 const wordmark=<span className="brand">
  <svg aria-hidden="true" width="30" height="30" viewBox="14 14 80 80" stroke="currentColor" strokeWidth="7" fill="none" strokeLinecap="round" strokeLinejoin="round">
   <path d="M40 36 C40 22 62 21 62 35 C62 43 53 45 53 50 L53 52 L84 71 Q89 75 83 76 L24 76 Q18 75 24 71 L53 52"/>
  </svg>Atelier
 </span>;
 return onHome?<button type="button" className="brand-home secondary" aria-label="Atelier · Inicio" onClick={onHome}>{wordmark}</button>:wordmark;
}
