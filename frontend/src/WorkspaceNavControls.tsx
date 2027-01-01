import {useEffect,useRef,useState} from 'react';
import {Shirt,Tickets,Undo2,ChartColumn,Settings,Ellipsis,KeyRound,LogOut} from 'lucide-react';
import type {Role} from './api';
import type {View} from './workspaceNavigation';
import {Drawer,CloseDrawer} from './screens/Drawer';

const destinations=[
 ['inventory','Inventario',Shirt],['tickets','Tickets',Tickets],['returns','Devoluciones',Undo2],
 ['dashboard','Tablero y auditoría',ChartColumn],['admin','Administración',Settings]
] as const;
type NavigationProps={view:View;role:Role;username?:string;offline:boolean;logoutBusy:boolean;onNavigate:(view:View)=>void;onPassword:()=>void;onLogout:()=>void};

function Destinations({items,view,onNavigate}:{items:ReadonlyArray<(typeof destinations)[number]>;view:View;onNavigate:(view:View)=>void}){
 return <>{items.map(([id,label,Icon])=><button key={id} className={view===id?'selected':'secondary'} type="button" aria-current={view===id?'page':undefined} onClick={()=>onNavigate(id)}><Icon aria-hidden="true"/><span>{label}</span></button>)}</>;
}
export function NavigationToggle({expanded,onToggle}:{expanded:boolean;onToggle:()=>void}){
 return <button type="button" className="secondary navigation-toggle" aria-label="Menú principal" aria-expanded={expanded} aria-controls="navigation" onClick={event=>{event.currentTarget.focus();onToggle()}}>
  <svg className="navigation-toggle-icon" data-icon-static="true" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path className="menu-line top" d="M5 6H19"/><path className="menu-line middle" d="M5 12H19"/><path className="menu-line bottom" d="M5 18H19"/></svg>
 </button>;
}
export function LogoutButton({busy,disabled=false,onLogout}:{busy:boolean;disabled?:boolean;onLogout:()=>void}){
 return <button type="button" className="secondary" disabled={disabled||busy} onClick={onLogout}><LogOut aria-hidden="true"/><span>{busy?'Cerrando sesión…':'Cerrar sesión'}</span></button>;
}
function AccountPassword({offline,onPassword,compact=false}:{offline:boolean;onPassword:()=>void;compact?:boolean}){
 return <button type="button" className="secondary" aria-label="Cambiar contraseña" disabled={offline} onClick={onPassword}><KeyRound aria-hidden="true"/><span>{compact?'Contraseña':'Cambiar contraseña'}</span></button>;
}
export function NavigationPreference({pinned,onPinned,disabled=false}:{pinned:boolean;onPinned:(value:boolean)=>void;disabled?:boolean}){
 return <>
  <label className="keep-navigation"><input type="checkbox" checked={pinned} disabled={disabled} onChange={e=>onPinned(e.currentTarget.checked)}/> Mantener navegación visible</label>
  <p className="local-date">Si está desactivada, la barra puede ocultarse al bajar y reaparece al subir o volver al inicio de la página.</p>
 </>;
}
export function DesktopNavigation({expanded,view,role,username,offline,onNavigate,onPassword,onLogout,logoutBusy}:NavigationProps&{expanded:boolean}){
 const items=role==='administrador'?destinations:destinations.slice(0,3);
 return <aside className="desktop-sidebar" aria-hidden={!expanded||undefined} inert={!expanded}>
  <nav id="navigation" aria-label="Navegación principal" className="navigation desktop-navigation">
   <div className="desktop-destinations"><Destinations items={items} view={view} onNavigate={onNavigate}/></div>
   <div className="desktop-account">
    <p className="workspace-account-name">{username&&<>{username} · </>}{role==='administrador'?'Administrador':'Empleado'}</p>
    <AccountPassword offline={offline} onPassword={onPassword}/>
    <LogoutButton busy={logoutBusy} onLogout={onLogout}/>
   </div>
  </nav>
 </aside>;
}
const isEditable=(node:Element|null)=>node instanceof HTMLElement&&node.matches('input,textarea,select,[contenteditable="true"]');
const topThreshold=()=>Math.max(220,Math.min(480,window.innerHeight*.45));
function focusPageStart(){
 const heading=document.querySelector<HTMLElement>('.workspace [data-active-view="true"] h1')??document.getElementById('main');
 if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}
}

export function MobileNavigation({view,role,username,offline,onNavigate,onPassword,routeKey,pinned,onPinned,showReturnTop=true}:Omit<NavigationProps,'logoutBusy'|'onLogout'>&{routeKey:string;pinned:boolean;onPinned:(pinned:boolean)=>void;showReturnTop?:boolean}){
 const [visible,setVisible]=useState(true),[more,setMore]=useState(false),[keyboardOpen,setKeyboardOpen]=useState(false);
 const [showTop,setShowTop]=useState(()=>window.scrollY>=topThreshold());
 const bar=useRef<HTMLElement>(null),topControl=useRef<HTMLButtonElement>(null);
 const recoverFocus=useRef(false);
 const currentVisible=useRef(true);
 const reveal=()=>setVisible(true);
 useEffect(()=>{currentVisible.current=visible},[visible]);
 useEffect(()=>{
  if(showTop||!visible||!recoverFocus.current)return;
  recoverFocus.current=false;
  const frame=requestAnimationFrame(()=>{
   if(document.activeElement===document.body||document.activeElement===topControl.current){
    (bar.current?.querySelector<HTMLButtonElement>('button.selected')??bar.current?.querySelector<HTMLButtonElement>('button'))?.focus({preventScroll:true});
   }
  });
  return()=>cancelAnimationFrame(frame);
 },[showTop,visible]);
 // ResizeObserver records the actual fixed navigation height, including user
 // text scaling and safe area. Do not change the reserve when auto-hiding:
 // doing so would shift page content or trigger another scroll.
 useEffect(()=>{
  const element=bar.current;if(!element)return;
  const root=document.documentElement;
  const measure=()=>root.style.setProperty('--mobile-nav-reserve',Math.ceil(element.getBoundingClientRect().height+12)+'px');
  measure();
  const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(measure):null;
  observer?.observe(element);window.addEventListener('resize',measure);
  return()=>{observer?.disconnect();window.removeEventListener('resize',measure);root.style.removeProperty('--mobile-nav-reserve')};
 },[]);
 useEffect(()=>{reveal()},[routeKey,pinned]);
 useEffect(()=>{
  const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const short=window.matchMedia?.('(max-height: 32rem)');
  let lastY=Math.max(0,window.scrollY),down=0,up=0,lastGesture=-Infinity,keyMode=false,frame=0;
  const gesture=(event:Event)=>{
   if(event.type==='pointerdown'&&typeof PointerEvent!=='undefined'&&event instanceof PointerEvent&&event.pointerType==='mouse'){
    // Pointer interaction alone is not scroll intent (wheel is handled separately).
    keyMode=false;return;
   }
   keyMode=false;lastGesture=performance.now();
  };
  const keyboard=()=>{keyMode=true;reveal()};
  const revealIfRestricted=()=>{if(pinned||reduce?.matches||short?.matches){reveal();down=up=0}};
  const resized=()=>{
   const canReturn=window.scrollY>=topThreshold();
   if(!canReturn&&document.activeElement===topControl.current){recoverFocus.current=true;reveal()};
   setShowTop(canReturn);if(!canReturn)reveal();
   lastY=Math.max(0,window.scrollY);down=up=0;
  };
  const scroll=()=>{
   const now=Math.max(0,window.scrollY),delta=now-lastY;lastY=now;
   const canReturn=now>=topThreshold();
   // Outside the visual catalogue the floating return control is also available;
   // the catalogue uses numbered pagination, reverse scrolling and keyboard.
   // Retain useful focus when manual scrolling removes the return control.
   if(!canReturn&&document.activeElement===topControl.current){recoverFocus.current=true;reveal()};
   setShowTop(canReturn);
   if(!canReturn||pinned||more||keyboardOpen||reduce?.matches||short?.matches||keyMode||isEditable(document.activeElement)||document.querySelector('dialog[open]')){
    reveal();down=up=0;return;
   }
   if(!delta)return;
   if(delta<0){up+=-delta;down=0;if(up>=14){reveal();up=0}return}
   if(performance.now()-lastGesture>750||bar.current?.contains(document.activeElement)){down=up=0;return}
   down+=delta;up=0;if(down>=40){setVisible(false);down=0}
  };
  const focus=(event:FocusEvent)=>{
   const target=event.target;
   if(!(target instanceof HTMLElement))return;
   if(bar.current?.contains(target)){reveal();return}
   if(isEditable(target)||keyMode)reveal();
   if(target.closest('dialog,header')||!target.closest('.workspace'))return;
   // Focus remains visible above the fixed footer; browser scroll-padding is
   // the first line of defense and this corrects browsers that ignore it on focus.
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(()=>{
    if(!target.isConnected||document.activeElement!==target||!bar.current)return;
    if(target===topControl.current)return;
    const rect=target.getBoundingClientRect();if(!rect.width||!rect.height)return;let limit=currentVisible.current?bar.current.getBoundingClientRect().top-8:window.innerHeight;
    const arrow=topControl.current?.getBoundingClientRect();
    if(arrow&&rect.left<arrow.right&&rect.right>arrow.left&&rect.top<arrow.bottom)limit=Math.min(limit,arrow.top-8);
    if(rect.bottom>limit&&rect.top<window.innerHeight){window.scrollBy(0,rect.bottom-limit)}
   });
  };
  window.addEventListener('wheel',gesture,{passive:true});window.addEventListener('touchmove',gesture,{passive:true});window.addEventListener('pointerdown',gesture,{passive:true});
  window.addEventListener('keydown',keyboard);window.addEventListener('scroll',scroll,{passive:true});window.addEventListener('resize',resized);document.addEventListener('focusin',focus);
  reduce?.addEventListener('change',revealIfRestricted);short?.addEventListener('change',revealIfRestricted);
  revealIfRestricted();resized();
  return()=>{window.removeEventListener('wheel',gesture);window.removeEventListener('touchmove',gesture);window.removeEventListener('pointerdown',gesture);window.removeEventListener('keydown',keyboard);window.removeEventListener('scroll',scroll);window.removeEventListener('resize',resized);document.removeEventListener('focusin',focus);reduce?.removeEventListener('change',revealIfRestricted);short?.removeEventListener('change',revealIfRestricted);cancelAnimationFrame(frame)};
 },[routeKey,pinned,more,keyboardOpen]);
 useEffect(()=>{
  const viewport=window.visualViewport;
  if(!viewport)return;
  const resize=()=>{const open=isEditable(document.activeElement)&&window.innerHeight-viewport.height>120;setKeyboardOpen(open);if(open)reveal()};
  viewport.addEventListener('resize',resize);document.addEventListener('focusin',resize);document.addEventListener('focusout',resize);
  return()=>{viewport.removeEventListener('resize',resize);document.removeEventListener('focusin',resize);document.removeEventListener('focusout',resize)};
 },[]);
 const returnToTop=()=>{
  reveal();focusPageStart();
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({top:0,behavior:reduced?'instant':'smooth'});
 };
 const choose=(next:View)=>{reveal();setMore(false);onNavigate(next)};
 return <div className="mobile-nav-shell" data-nav-visible={visible} data-keyboard-open={keyboardOpen} data-return-top={showReturnTop}>
  {showReturnTop&&showTop&&!keyboardOpen&&<button ref={topControl} type="button" className="secondary mobile-scroll-top" aria-label="Volver al inicio de la página" title="Volver al inicio de la página" onClick={returnToTop}><svg data-icon-static="true" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round"><path className="scroll-arrow-halo" d="M12 19V5M6 11l6-6 6 6"/><path className="scroll-arrow-line" d="M12 19V5M6 11l6-6 6 6"/></svg></button>}
  <nav ref={bar} id="navigation" className="navigation mobile-navigation" aria-label="Navegación principal" aria-hidden={!visible||undefined} inert={!visible}>
   <Destinations items={destinations.slice(0,3)} view={view} onNavigate={choose}/>
   {role==='empleado'?<AccountPassword compact offline={offline} onPassword={onPassword}/>:<button type="button" className={view==='dashboard'||view==='admin'?'selected':'secondary'} aria-describedby={view==='dashboard'||view==='admin'?'more-current':undefined} aria-haspopup="dialog" aria-expanded={more} onClick={e=>{e.currentTarget.focus();setMore(true)}}><Ellipsis aria-hidden="true"/><span>Más</span></button>}
   {(view==='dashboard'||view==='admin')&&<span className="sr-only" id="more-current">Sección actual: {view==='dashboard'?'Tablero y auditoría':'Administración'}</span>}
  </nav>
  {role==='administrador'&&more&&<Drawer compact sheet animateExit label="Más opciones" onDismiss={()=>setMore(false)}>
   <div className="workspace-more">
    <div className="atelier-record-top"><h2>Más opciones</h2><CloseDrawer onClick={()=>setMore(false)}>Cerrar menú</CloseDrawer></div>
    <p className="workspace-account-name">{username&&<>{username} · </>}{role==='administrador'?'Administrador':'Empleado'}</p>
    <div className="more-destinations">
     {role==='administrador'&&<Destinations items={destinations.slice(3)} view={view} onNavigate={choose}/>}
     <AccountPassword offline={offline} onPassword={()=>{setMore(false);onPassword()}}/>
    </div>
    <NavigationPreference pinned={pinned} onPinned={onPinned}/>
   </div>
  </Drawer>}
 </div>;
}
