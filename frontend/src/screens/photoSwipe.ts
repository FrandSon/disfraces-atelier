import {useCallback,useEffect,useRef,useState,type PointerEvent} from 'react';
import {cssTimeMs} from '../motionDuration';

type Direction=1|-1;
type Visual={offset:number;direction:Direction;settling:boolean};
type Gesture={pointerId:number;x:number;y:number;width:number;eligible:boolean;axis:'pending'|'horizontal'|'vertical'};
const reduced=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true;

// A touch gesture is an optional input to the existing selection, never a
// replacement for the visible buttons or the platform's vertical scroll/zoom.
export function usePhotoSwipe(length:number,available:boolean,advance:(direction:Direction,origin?:number)=>void){
 const root=useRef<HTMLDivElement>(null);
 const gesture=useRef<Gesture|null>(null);
 const suppressClick=useRef(false);
 const [visual,setVisual]=useState<Visual>();
 const [pointerActive,setPointerActive]=useState(false);
 const current=useRef<Visual>(undefined);
 const timer=useRef<number|undefined>(undefined);
 const paint=useCallback((next?:Visual)=>{current.current=next;setVisual(next)},[]);
 const finish=useCallback((settle:boolean)=>{
  gesture.current=null;setPointerActive(false);
  if(timer.current!==undefined){window.clearTimeout(timer.current);timer.current=undefined}
  const before=current.current;
  if(settle&&before&&before.offset!==0&&!reduced()){
   paint({...before,offset:0,settling:true});
   const duration=root.current?cssTimeMs(getComputedStyle(root.current).getPropertyValue('--at-motion-fast'),220):220;
   timer.current=window.setTimeout(()=>{timer.current=undefined;paint()},duration+80);
  }else paint();
 },[paint]);
 const tracking=pointerActive||visual!==undefined;
 useEffect(()=>{
  if(!available)finish(false);
 },[available,finish]);
 useEffect(()=>{
  if(!tracking||!root.current)return;
  const node=root.current;
  const preference=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const stop=()=>{if(gesture.current)suppressClick.current=true;finish(false)};
  const check=()=>{if(document.hidden||node.closest('[hidden]'))stop()};
  const additionalTouch=(event:globalThis.PointerEvent)=>{if(event.pointerType==='touch'&&!event.isPrimary&&gesture.current){suppressClick.current=true;finish(true)}};
  const observer=typeof MutationObserver==='undefined'?null:new MutationObserver(check);
  for(let parent:HTMLElement|null=node;parent;parent=parent.parentElement)observer?.observe(parent,{attributes:true,attributeFilter:['hidden']});
  preference?.addEventListener('change',stop);document.addEventListener('visibilitychange',check);window.addEventListener('pagehide',stop);window.addEventListener('resize',stop);window.addEventListener('pointerdown',additionalTouch,true);
  check();
  return()=>{observer?.disconnect();preference?.removeEventListener('change',stop);document.removeEventListener('visibilitychange',check);window.removeEventListener('pagehide',stop);window.removeEventListener('resize',stop);window.removeEventListener('pointerdown',additionalTouch,true)};
 },[tracking,finish]);
 useEffect(()=>()=>{if(timer.current!==undefined)window.clearTimeout(timer.current)},[]);

 function onPointerDown(e:PointerEvent<HTMLElement>){
  if(!e.isPrimary){if(gesture.current){suppressClick.current=true;finish(true)}return}
  suppressClick.current=false;
  if(length<2||e.pointerType!=='touch')return;
  const box=root.current?.getBoundingClientRect();
  // Do not claim system-edge gestures, touches outside the actual photo,
  // or a photo already making a programmatic transition.
  if(!box||box.width===0)return;
  const edge=e.clientX<24||e.clientX>window.innerWidth-24;
  const inside=e.clientX>=box.left&&e.clientX<=box.right&&e.clientY>=box.top&&e.clientY<=box.bottom;
  finish(false);
  gesture.current={pointerId:e.pointerId,x:e.clientX,y:e.clientY,width:box.width,eligible:available&&inside&&!edge,axis:'pending'};
  setPointerActive(true);
 }
 function onPointerMove(e:PointerEvent<HTMLElement>){
  const start=gesture.current;if(!start||start.pointerId!==e.pointerId)return;
  const dx=e.clientX-start.x,dy=e.clientY-start.y;
  if(start.axis==='pending'){
   if(Math.max(Math.abs(dx),Math.abs(dy))<10)return;
   suppressClick.current=true;
   if(Math.abs(dx)>Math.abs(dy)*1.25)start.axis='horizontal';
   else if(Math.abs(dy)>Math.abs(dx)*1.1)start.axis='vertical';
   else return;
  }
  if(start.axis!=='horizontal'||!start.eligible||!available||reduced())return;
  const offset=Math.min(start.width,Math.max(-start.width,dx));
  const direction:Direction=offset<0?1:-1;
  paint({offset,direction,settling:false});
 }
 function onPointerUp(e:PointerEvent<HTMLElement>){
  const start=gesture.current;if(!start||start.pointerId!==e.pointerId)return;
  const dx=e.clientX-start.x,dy=e.clientY-start.y;
  if(Math.max(Math.abs(dx),Math.abs(dy))>=10)suppressClick.current=true;
  // Commit one photo at most, and only on release following deliberate
  // horizontal travel. Drifting back toward the starting point cancels.
  if(start.axis==='horizontal'&&start.eligible&&available&&Math.abs(dx)>=Math.max(44,start.width*.18)&&Math.abs(dx)>Math.abs(dy)*1.25){
   const direction:Direction=dx<0?1:-1;
   const origin=!reduced()&&current.current?.direction===direction?current.current.offset:undefined;
   suppressClick.current=true;finish(false);advance(direction,origin);
  }else finish(true);
 }
 function onPointerCancel(e:PointerEvent<HTMLElement>){
  if(gesture.current?.pointerId!==e.pointerId)return;
  suppressClick.current=true;finish(true);
 }
 function suppressPointerClick(detail:number){
  // A keyboard/AT activation remains valid even after a cancelled touch.
  if(detail===0)return false;
  const suppress=suppressClick.current;suppressClick.current=false;return suppress;
 }
 return {root,visual,handlers:{onPointerDown,onPointerMove,onPointerUp,onPointerCancel,onLostPointerCapture:onPointerCancel},suppressPointerClick};
}
