// A travelling highlight follows a copy of the actual SVG contour. The
// original stroke remains complete, contrast-bearing and React-owned.
const hoverOnly='svg.navigation-toggle-icon[aria-hidden="true"][data-icon-static]';
const returnArrow='.mobile-scroll-top svg[aria-hidden="true"][data-icon-static]';
const icons='svg[aria-hidden="true"]:not([data-icon-static]),'+hoverOnly+','+returnArrow;
const geometry='path,line,polyline,polygon,rect,circle,ellipse';
const overlayMarker='data-icon-trace';
const shapeAttrs=['d','points','x','y','x1','x2','y1','y2','width','height','rx','ry','cx','cy','r','transform','class'];
const traceDuration=860,travelDuration=traceDuration*2;
const accentDark='#99541b',accentLight='#ffd29a';
type TraceTrigger='entry'|'action'|'hover';
type Trace={overlays:SVGGeometryElement[];animations:Animation[]};

// A dash period is expressed in the *author's* path units (not percentages
// against the SVG viewport). Every overlay has pathLength=1, independently
// of the source's own pathLength. An open contour has no real seam: travel
// to the far end and back with a gentle reversal rather than teleporting.
function traceFrames(closed:boolean):Keyframe[]{
 const start=closed?'0':'.14',turn='-.86',end=closed?'-2':start;
 return [
  {offset:0,strokeDashoffset:start,opacity:0,easing:closed?'linear':'ease-in-out'},
  {offset:.1,opacity:1},
  ...(closed?[]:[{offset:.5,strokeDashoffset:turn,easing:'ease-in-out'}]),
  {offset:.9,opacity:1,easing:'ease-in-out'},
  {offset:1,strokeDashoffset:end,opacity:0}
 ];
}

function accent(stroke:string){
 const rgb=/^rgba?\(\s*(\d+(?:\.\d+)?)[, ]+\s*(\d+(?:\.\d+)?)[, ]+\s*(\d+(?:\.\d+)?)/.exec(stroke);
 if(!rgb)return accentDark;
 const [r,g,b]=rgb.slice(1,4).map(channel=>{
  const value=Number(channel)/255;
  return value<=.04045?value/12.92:((value+.055)/1.055)**2.4;
 });
 return .2126*r!+.7152*g!+.0722*b!>.5?accentLight:accentDark;
}

// SVG restarts the dash pattern on each moveto. Splitting independent
// subpaths allows each to travel twice. A later relative moveto starts at
// the preceding endpoint; implicit coordinate pairs remain relative lines.
function contours(element:SVGGeometryElement):string[]|undefined{
 if(element.localName!=='path')return undefined;
 const data=element.getAttribute('d')??'';
 const pieces=data.match(/[Mm][^Mm]*/g);
 if(!pieces?.length||pieces.length===1)return data?[data]:[];
 const scratch=document.createElementNS('http://www.w3.org/2000/svg','path');
 const number='[+-]?(?:\\d*\\.\\d+|\\d+\\.?\\d*)(?:[eE][+-]?\\d+)?';
 const relative=new RegExp('^m\\s*('+number+')[\\s,]*('+number+')([\\s\\S]*)$');
 let endpoint={x:0,y:0};
 return pieces.map((piece,index)=>{
  let part=piece;
  if(index>0&&piece.startsWith('m')){
   const match=relative.exec(piece);
   if(!match)throw new Error('Unsupported relative contour');
   const remainder=match[3]!.trimStart().replace(/^,\s*/,'');
   const implicit=remainder&&/^[+\-.\d]/.test(remainder)?'l ':'';
   part=`M${endpoint.x+Number(match[1])} ${endpoint.y+Number(match[2])} ${implicit}${remainder}`;
  }
  scratch.setAttribute('d',part);
  endpoint=scratch.getPointAtLength(scratch.getTotalLength());
  return part;
 });
}

function createTrace(element:SVGGeometryElement,style:CSSStyleDeclaration):Trace{
 const trace:Trace={overlays:[],animations:[]};
 try{
  const parts=contours(element)??[undefined];
  for(const part of parts){
   const overlay=document.createElementNS('http://www.w3.org/2000/svg',element.localName) as SVGGeometryElement;
   for(const name of shapeAttrs){const value=element.getAttribute(name);if(value!==null)overlay.setAttribute(name,value)}
   if(part!==undefined)overlay.setAttribute('d',part);
   overlay.setAttribute(overlayMarker,'');
   overlay.setAttribute('aria-hidden','true');overlay.setAttribute('focusable','false');
   overlay.setAttribute('pathLength','1');
   // Only geometry and paint are copied: no IDs, links, events, data- or
   // accessibility semantics. No source attribute or inline style changes.
   Object.assign(overlay.style,{pointerEvents:'none',fill:'none',opacity:'0',stroke:accent(style.stroke),
    strokeWidth:style.strokeWidth,strokeLinecap:style.strokeLinecap,strokeLinejoin:style.strokeLinejoin,
    strokeMiterlimit:style.strokeMiterlimit,strokeOpacity:style.strokeOpacity,vectorEffect:style.vectorEffect,
    transform:style.transform,transformOrigin:style.transformOrigin,transformBox:style.transformBox});
   const closed=part!==undefined?/z\s*$/i.test(part):['rect','polygon','circle','ellipse'].includes(element.localName);
   // Closed: a periodic .28/.72 dash, uninterrupted offset 0→-2. Open:
   // a gap longer than the contour, so no second dash wraps to the start.
   overlay.style.strokeDasharray=closed?'.28 .72':'.28 2';
   overlay.style.strokeDashoffset=closed?'0':'.14';
   element.parentElement?.appendChild(overlay);
   trace.overlays.push(overlay);
   if(!Number.isFinite(overlay.getTotalLength())||overlay.getTotalLength()<=0){overlay.remove();trace.overlays.pop();continue}
   trace.animations.push(overlay.animate(traceFrames(closed),{duration:travelDuration,iterations:1,easing:'linear',fill:'none'}));
  }
 }catch{
  // Unsupported geometry or animation falls back to the complete original.
  trace.animations.forEach(a=>a.cancel());trace.overlays.forEach(node=>node.remove());
  return {overlays:[],animations:[]};
 }
 return trace;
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
  trace.animations.forEach(animation=>animation.cancel());
  trace.overlays.forEach(node=>node.remove());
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
  // Never cancel and restart a moving accent: rapid inputs coalesce into
  // the active finite trace. Once idle, each genuine hover/tap replays.
  if(running.has(icon)||(trigger==='action'&&lastPlay.has(icon)&&now-lastPlay.get(icon)!<80))return;
  const bounds=icon.getBoundingClientRect();
  if(!bounds.width||!bounds.height||bounds.bottom<=0||bounds.right<=0||bounds.top>=innerHeight||bounds.left>=innerWidth||getComputedStyle(icon).visibility!=='visible')return;
  const trace:Trace={overlays:[],animations:[]};
  const selector=icon.matches(returnArrow)?'.scroll-arrow-line':geometry;
  icon.querySelectorAll(selector).forEach(element=>{
   if(!(element instanceof SVGGeometryElement)||element.hasAttribute(overlayMarker)||element.closest('defs,clipPath,mask,marker')||typeof element.animate!=='function')return;
   const style=getComputedStyle(element);
   if(style.stroke==='none'||style.strokeDasharray!=='none'||style.visibility!=='visible'||Number(style.opacity)===0||Number(style.strokeOpacity)===0)return;
   const effect=createTrace(element,style);
   trace.overlays.push(...effect.overlays);trace.animations.push(...effect.animations);
  });
  if(!trace.animations.length)return;
  // All contours start from the same document timeline tick. No per-shape
  // timers, no iteration-boundary discontinuity and no perpetual animation.
  const start=document.timeline.currentTime;
  if(start!==null)trace.animations.forEach(animation=>{animation.startTime=start});
  played.add(icon);lastPlay.set(icon,now);running.set(icon,trace);
  void Promise.allSettled(trace.animations.map(a=>a.finished)).then(()=>{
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
   if(record.target instanceof Element&&record.target.hasAttribute(overlayMarker))continue;
   if(record.type==='childList'){
    const nodes=[...record.removedNodes,...record.addedNodes];
    // Ignore our transient paint; otherwise the observer would restart
    // itself. React geometry changes invalidate old copies before next paint.
    if(nodes.every(node=>node instanceof Element&&node.hasAttribute(overlayMarker)))continue;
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
