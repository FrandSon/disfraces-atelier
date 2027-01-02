// Draw the existing vector strokes once. No cloned paint, extra geometry,
// color accents or permanent source attributes are needed.
const hoverOnly='svg.navigation-toggle-icon[aria-hidden="true"][data-icon-static]';
const returnArrow='.mobile-scroll-top svg[aria-hidden="true"][data-icon-static]';
const icons='svg[aria-hidden="true"]:not([data-icon-static]),'+hoverOnly+','+returnArrow;
const geometry='path,line,polyline,polygon,rect,circle,ellipse';
const drawDuration=1900;
type TraceTrigger='entry'|'action'|'hover';
type Trace=Animation[];

// SVG stroke lengths are in author path units. Respect an existing pathLength
// without modifying it. A short visible leading stroke avoids a blank icon;
// the single dash grows to the full original contour and then WAAPI releases
// its paint override, leaving exactly the unmodified static icon.
function draw(element:SVGGeometryElement):Animation|undefined{
 try{
  const measured=element.getTotalLength();
  const authored=element.getAttribute('pathLength');
  const length=authored===null?measured:Number(authored);
  if(!Number.isFinite(measured)||measured<=0||!Number.isFinite(length)||length<=0)return;
  const dash=`${length} ${length}`;
  return element.animate([
   {strokeDasharray:dash,strokeDashoffset:String(length*.9)},
   {strokeDasharray:dash,strokeDashoffset:'0'}
  ],{duration:drawDuration,iterations:1,easing:'cubic-bezier(.4,.03,.45,.97)',fill:'none'});
 }catch{
  // Unsupported geometry or animation leaves the existing full stroke.
  return;
 }
}

export function installIconMotion(root:HTMLElement){
 if(typeof IntersectionObserver==='undefined'||typeof MutationObserver==='undefined'||typeof SVGGeometryElement==='undefined'||!window.matchMedia)return ()=>{};
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 const forced=window.matchMedia('(forced-colors: active)');
 const mouseHover=window.matchMedia('(any-hover: hover) and (any-pointer: fine)');
 const observed=new Set<SVGSVGElement>(),visible=new Set<SVGSVGElement>();
 const played=new WeakSet<SVGSVGElement>(),lastPlay=new WeakMap<SVGSVGElement,number>();
 const running=new Map<SVGSVGElement,Trace>();
 const allowed=()=>!reduced.matches&&!forced.matches&&!document.hidden;
 function isIcon(element:Element):element is SVGSVGElement{
  return element instanceof SVGSVGElement&&element.matches(icons)&&(!element.closest('[data-icon-static]')||element.matches(hoverOnly+','+returnArrow));
 }
 function visit(node:Node,callback:(svg:SVGSVGElement)=>void){
  if(!(node instanceof Element))return;
  if(isIcon(node))callback(node);
  node.querySelectorAll(icons).forEach(element=>{if(isIcon(element))callback(element)});
 }
 function stop(icon:SVGSVGElement){
  const trace=running.get(icon);
  if(!trace)return;
  running.delete(icon);
  trace.forEach(animation=>animation.cancel());
 }
 function play(icon:SVGSVGElement,trigger:TraceTrigger='entry'){
  // The menu's hamburger↔arrow morph keeps priority on state changes.
  if(icon.matches(hoverOnly)&&trigger!=='hover'){
   if(trigger==='action')stop(icon);
   return;
  }
  if(!allowed()||!icon.isConnected||(!visible.has(icon)&&trigger==='entry')||icon.closest('[hidden],[inert]'))return;
  const now=performance.now();
  if(trigger==='entry'&&played.has(icon))return;
  // Never cancel and restart a moving contour: rapid inputs coalesce into
  // the active finite trace. Once idle, each genuine hover/tap replays.
  if(running.has(icon)||(trigger==='action'&&lastPlay.has(icon)&&now-lastPlay.get(icon)!<80))return;
  const bounds=icon.getBoundingClientRect();
  if(!bounds.width||!bounds.height||bounds.bottom<=0||bounds.right<=0||bounds.top>=innerHeight||bounds.left>=innerWidth||getComputedStyle(icon).visibility!=='visible')return;
  const trace:Trace=[];
  // Draw both strokes of the return arrow together, including its intentional
  // contrast halo; neither remains as a static underlying shape.
  const selector=icon.matches(returnArrow)?'.scroll-arrow-line,.scroll-arrow-halo':geometry;
  icon.querySelectorAll(selector).forEach(element=>{
   if(!(element instanceof SVGGeometryElement)||element.closest('defs,clipPath,mask,marker')||typeof element.animate!=='function')return;
   const style=getComputedStyle(element);
   if(style.stroke==='none'||style.strokeDasharray!=='none'||style.visibility!=='visible'||Number(style.opacity)===0||Number(style.strokeOpacity)===0)return;
   const animation=draw(element);
   if(animation)trace.push(animation);
  });
  if(!trace.length)return;
  // All contours start from the same document timeline tick. No per-shape
  // timers, no iteration-boundary discontinuity and no perpetual animation.
  const start=document.timeline.currentTime;
  if(start!==null)trace.forEach(animation=>{animation.startTime=start});
  played.add(icon);lastPlay.set(icon,now);running.set(icon,trace);
  void Promise.allSettled(trace.map(a=>a.finished)).then(()=>{
   if(running.get(icon)===trace)stop(icon);
  });
 }
 const intersection=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting,intersectionRatio} of entries){
   if(!isIcon(target))continue;
   if(isIntersecting&&intersectionRatio>=.75){visible.add(target);play(target)}
   else{visible.delete(target);stop(target)}
  }
 },{threshold:.75});
 function observe(icon:SVGSVGElement){
  if(observed.has(icon))return;
  observed.add(icon);intersection.observe(icon);
 }
 function forget(icon:SVGSVGElement){
  if(icon.isConnected&&root.contains(icon))return;
  stop(icon);intersection.unobserve(icon);observed.delete(icon);visible.delete(icon);played.delete(icon);lastPlay.delete(icon);
 }
 function hidden(node:Element){
  if(node.hasAttribute('hidden')||node.hasAttribute('inert')){
   visit(node,icon=>{stop(icon);played.delete(icon);lastPlay.delete(icon);visible.delete(icon)});
  }
 }
 const geometryAttributes=['d','points','x','y','x1','x2','y1','y2','width','height','rx','ry','cx','cy','r','transform','pathLength'];
 const mutation=new MutationObserver(records=>{
  const changed=new Set<SVGSVGElement>(),actions=new Set<SVGSVGElement>();
  for(const record of records){
   if(record.type==='childList'){
    // WAAPI updates computed paint only: it never creates a mutation record.
    // React geometry changes invalidate the active draw before next paint.
    if(record.target instanceof Element){const icon=record.target.closest(icons);if(icon&&isIcon(icon))changed.add(icon)}
    record.removedNodes.forEach(node=>visit(node,forget));
    record.addedNodes.forEach(node=>visit(node,observe));
   }else if(record.target instanceof Element){
    if(record.attributeName==='hidden'||record.attributeName==='inert')hidden(record.target);
    else if(geometryAttributes.includes(record.attributeName??'')){
     const icon=record.target.closest(icons);if(icon&&isIcon(icon))changed.add(icon);
    }else if(record.attributeName!=='aria-current'||record.target.getAttribute('aria-current')==='page')visit(record.target,icon=>actions.add(icon));
   }
  }
  for(const icon of changed){
   stop(icon);lastPlay.delete(icon);
   if(visible.has(icon))actions.add(icon);
  }
  actions.forEach(icon=>play(icon,'action'));
 });
 function click(event:Event){
  if(event.target instanceof Element){const control=event.target.closest('button:not(:disabled)');if(control)visit(control,icon=>play(icon,'action'))}
 }

 // One delegated mouse boundary, not pointermove/mouseover loops. A touch
 // must finish in a click: cancelled contacts and swipes never fake hover.
 function hover(event:PointerEvent){
  if(!event.isTrusted||event.pointerType!=='mouse'||!mouseHover.matches||!allowed()||!(event.target instanceof Element))return;
  const control=event.target.closest('button');
  if(control?.hasAttribute('disabled'))return;
  const boundary=control??event.target.closest('.brand,.catalog-placeholder,.feedback-with-icon')??event.target.closest(icons);
  if(!boundary||!root.contains(boundary)||(event.relatedTarget instanceof Node&&boundary.contains(event.relatedTarget)))return;
  visit(boundary,icon=>play(icon,'hover'));
 }
 function stopAll(){running.forEach((_trace,icon)=>stop(icon))}
 function preference(){if(!allowed())stopAll()}
 visit(root,observe);
 mutation.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','inert','aria-expanded','aria-current','aria-pressed','aria-busy',...geometryAttributes]});
 root.addEventListener('click',click);root.addEventListener('pointerover',hover);
 reduced.addEventListener('change',preference);forced.addEventListener('change',preference);
 document.addEventListener('visibilitychange',preference);window.addEventListener('pagehide',stopAll);
 return ()=>{
  stopAll();intersection.disconnect();mutation.disconnect();observed.clear();visible.clear();
  root.removeEventListener('click',click);root.removeEventListener('pointerover',hover);reduced.removeEventListener('change',preference);forced.removeEventListener('change',preference);
  document.removeEventListener('visibilitychange',preference);window.removeEventListener('pagehide',stopAll);
 };
}
