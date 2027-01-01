// Draw real SVG geometry, rather than fading a whole button or its label.
// One shared intersection/mutation observer limits work to visible icons;
// hidden/reduced-motion/forced-color situations always retain static strokes.
const icons='svg[aria-hidden="true"]:not(.feedback-mark):not([data-icon-static])';
const geometry='path,line,polyline,polygon,rect,circle,ellipse';
const traceDuration=300;

// A label retained only for assistive technology must not justify a deeper
// trace of an otherwise icon-only control (e.g. compact header sign-out).
function hasVisibleLabel(container:Element|null){
 if(!container)return false;
 const bounds=container.getBoundingClientRect(),walker=document.createTreeWalker(container,NodeFilter.SHOW_TEXT);
 for(let text=walker.nextNode();text;text=walker.nextNode()){
  const parent=text.parentElement;
  if(!text.textContent?.trim()||!parent||parent.closest('svg,[hidden],[aria-hidden=true],.sr-only'))continue;
  let clipped=false;
  for(let node:Element|null=parent;node&&container.contains(node);node=node.parentElement){
   const style=getComputedStyle(node);
   if(style.display==='none'||style.visibility!=='visible'||style.clipPath!=='none'||style.clip!=='auto'){clipped=true;break}
  }
  if(clipped)continue;
  const range=document.createRange();range.selectNodeContents(text);
  const rect=range.getBoundingClientRect();
  const visibleWidth=Math.min(bounds.right,rect.right)-Math.max(bounds.left,rect.left);
  const visibleHeight=Math.min(bounds.bottom,rect.bottom)-Math.max(bounds.top,rect.top);
  if(rect.width>1&&rect.height>1&&visibleWidth>=rect.width*.8&&visibleHeight>=rect.height*.8)return true;
 }
 return false;
}

export function installIconMotion(root:HTMLElement){
 if(typeof IntersectionObserver==='undefined'||typeof MutationObserver==='undefined'||typeof SVGGeometryElement==='undefined'||!window.matchMedia)return ()=>{};
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 const forced=window.matchMedia('(forced-colors: active)');
 const observed=new Set<SVGSVGElement>(),visible=new Set<SVGSVGElement>();
 const played=new WeakSet<SVGSVGElement>(),lastPlay=new WeakMap<SVGSVGElement,number>();
 const running=new Map<SVGSVGElement,Animation[]>();
 const allowed=()=>!reduced.matches&&!forced.matches&&!document.hidden;
 function isIcon(element:Element):element is SVGSVGElement{
  return element instanceof SVGSVGElement&&element.matches(icons)&&!element.closest('[data-icon-static]');
 }
 function visit(node:Node,callback:(svg:SVGSVGElement)=>void){
  if(!(node instanceof Element))return;
  if(isIcon(node))callback(node);
  node.querySelectorAll(icons).forEach(element=>{if(isIcon(element))callback(element)});
 }
 function stop(icon:SVGSVGElement){
  running.get(icon)?.forEach(animation=>animation.cancel());
  running.delete(icon);
 }
 function play(icon:SVGSVGElement,force=false){
  if(!allowed()||!icon.isConnected||(!visible.has(icon)&&!force)||icon.closest('[hidden],[inert],[data-icon-static]'))return;
  const now=performance.now();
  if((played.has(icon)&&!force)||(lastPlay.has(icon)&&now-lastPlay.get(icon)!<traceDuration+40))return;
  const bounds=icon.getBoundingClientRect();
  if(!bounds.width||!bounds.height||bounds.bottom<=0||bounds.right<=0||bounds.top>=innerHeight||bounds.left>=innerWidth||getComputedStyle(icon).visibility!=='visible')return;
  stop(icon); // Bound concurrent effects even if a slow compositor overruns the debounce.
  const animations:Animation[]=[];
  // Icons without a visible text label retain at least 72% of each outline.
  // Longer labeled/logo paths may trace a more perceptible final segment.
  const labeled=hasVisibleLabel(icon.closest('button')??icon.closest('.brand'));
  icon.querySelectorAll(geometry).forEach(element=>{
   if(!(element instanceof SVGGeometryElement)||typeof element.animate!=='function')return;
   const style=getComputedStyle(element);
   if(style.stroke==='none'||style.strokeDasharray!=='none')return;
   try{
    const length=Number(element.getAttribute('pathLength'))||element.getTotalLength();
    if(!Number.isFinite(length)||length<=0)return;
    const dash=String(length),offset=String(length*(labeled ? .48 : .28));
    const animation=element.animate([{strokeDasharray:dash,strokeDashoffset:offset},{strokeDasharray:dash,strokeDashoffset:'0'}],{
     duration:traceDuration,easing:'cubic-bezier(.2,.7,.25,1)',fill:'none'
    });
    animations.push(animation);
   }catch{/* Unsupported SVG geometry stays fully drawn. */}
  });
  if(!animations.length)return;
  played.add(icon);lastPlay.set(icon,now);
  running.set(icon,animations);
  void Promise.allSettled(animations.map(animation=>animation.finished)).then(()=>{
   if(running.get(icon)===animations)running.delete(icon);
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
 const mutation=new MutationObserver(records=>{
  for(const record of records){
   if(record.type==='childList'){
    record.removedNodes.forEach(node=>visit(node,forget));
    record.addedNodes.forEach(node=>visit(node,observe));
   }else if(record.target instanceof Element){
    if(record.attributeName==='hidden'||record.attributeName==='inert')hidden(record.target);
    else if(record.attributeName!=='aria-current'||record.target.getAttribute('aria-current')==='page')visit(record.target,icon=>play(icon,true));
   }
  }
 });
 function click(event:Event){
  if(event.target instanceof Element){const control=event.target.closest('button:not(:disabled)');if(control)visit(control,icon=>play(icon,true))}
 }
 function stopAll(){running.forEach((_animations,icon)=>stop(icon))}
 function preference(){if(!allowed())stopAll()}
 visit(root,observe);
 mutation.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','inert','aria-expanded','aria-current','aria-pressed','aria-busy']});
 root.addEventListener('click',click);
 reduced.addEventListener('change',preference);forced.addEventListener('change',preference);
 document.addEventListener('visibilitychange',preference);window.addEventListener('pagehide',stopAll);
 return ()=>{
  stopAll();intersection.disconnect();mutation.disconnect();observed.clear();visible.clear();
  root.removeEventListener('click',click);reduced.removeEventListener('change',preference);forced.removeEventListener('change',preference);
  document.removeEventListener('visibilitychange',preference);window.removeEventListener('pagehide',stopAll);
 };
}
