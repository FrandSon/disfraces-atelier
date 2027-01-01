export function Brand({onHome}:{onHome?:()=>void}={}){
 const wordmark=<span className="brand">
  <svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
   <path d="M13 7a3 3 0 1 1 4 3l-1 1v2L3 22q-2 2 1 2h24q3 0 1-2L16 13M11 29h10"/>
  </svg>Atelier
 </span>;
 return onHome?<button type="button" className="brand-home secondary" aria-label="Atelier · Inicio" onClick={onHome}>{wordmark}</button>:wordmark;
}
