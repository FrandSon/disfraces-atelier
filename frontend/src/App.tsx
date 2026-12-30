import {useState} from 'react';
import {checkHealth,type HealthState} from './health';
const text: Record<HealthState,string> = {
  ready:'Servidor y base de datos disponibles.',
  unavailable:'No se pudo confirmar la conexión. Intenta de nuevo.',
  unconfigured:'Servidor HTTPS no configurado para esta compilación de Android.',
  offline:'Sin conexión. Las operaciones permanecen bloqueadas.',
};
export default function App(){
  const [state,setState]=useState<HealthState|'loading'|'idle'>('idle');
  async function refresh(){
    setState('loading');
    setState(await checkHealth());
  }
  return <>
    <a className="skip" href="#main">Saltar al contenido</a>
    <header className="brand">Atelier</header>
    <main id="main">
      <section aria-labelledby="health-title" className="panel">
        <p className="eyebrow">Fase 4 · entorno de verificación</p>
        <h1 id="health-title">Diagnóstico de conexión</h1>
        <p>Comprobación inicial de la aplicación y su API. Este prototipo no admite operaciones de alquiler ni credenciales.</p>
        <p role="status" aria-live="polite" className={'state state-'+state}>{state==='idle'?'Conexión aún no comprobada.':state==='loading'?'Comprobando…':text[state]}</p>
        <button type="button" disabled={state==='loading'} onClick={()=>void refresh()}>Comprobar conexión</button>
      </section>
    </main>
  </>;
}
