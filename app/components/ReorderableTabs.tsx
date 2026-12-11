"use client";
import {useEffect,useRef,useState,type PointerEvent,type KeyboardEvent,type ReactNode} from "react";
import {restoreTabOrder,swapTabOrder} from "@/lib/tabOrder";
export type ReorderTab<T extends string>={id:T;label:string;icon:ReactNode};
type Gesture<T extends string>={id:T;pointer:number;x:number;y:number;active:boolean;cancelled:boolean;rects:{id:T;rect:DOMRect}[];target:T|null};
const HOLD_MS=2000, MOVE_LIMIT=12;
export function ReorderableTabs<T extends string>({items,active,onSelect,storageKey,label,className,testId}:{items:readonly ReorderTab<T>[];active:T;onSelect:(id:T)=>void;storageKey:string;label:string;className:string;testId?:string}){
 const [order,setOrder]=useState<T[]>(()=>items.map(t=>t.id));
 const [drag,setDrag]=useState<{id:T;target:T|null;dx:number;dy:number}|null>(null);
 const [notice,setNotice]=useState("");
 const nav=useRef<HTMLElement|null>(null),gesture=useRef<Gesture<T>|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null),suppress=useRef(false);
 const latest=useRef(order);latest.current=order;
 const defaults=items.map(t=>t.id),signature=defaults.join("|");
 function clear(){if(timer.current!==null){clearTimeout(timer.current);timer.current=null;}}
 useEffect(()=>{
  let saved:unknown=null;try{saved=JSON.parse(localStorage.getItem(storageKey)||"null");}catch{}
  setOrder(restoreTabOrder(defaults,saved));setDrag(null);gesture.current=null;clear();
  const reset=()=>{clear();gesture.current=null;setDrag(null);setOrder(defaults);setNotice("");};
  window.addEventListener("carwash:reset-tab-order",reset);
  return()=>{clear();gesture.current=null;window.removeEventListener("carwash:reset-tab-order",reset);};
 // Identity of the stable IDs, not the icon elements, defines this group.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[storageKey,signature]);
 function commit(from:T,to:T){
  if(from===to)return;
  const next=swapTabOrder(latest.current,from,to);
  latest.current=next;setOrder(next);
  try{localStorage.setItem(storageKey,JSON.stringify(next));setNotice("تم حفظ ترتيب التبويبات.");}
  catch{setNotice("تم تغيير الترتيب، لكن الجهاز لم يسمح بحفظه.");}
 }
 function down(e:PointerEvent<HTMLButtonElement>,id:T){
  if(!e.isPrimary||e.button!==0||gesture.current)return;
  suppress.current=false;setNotice("");
  const rects=Array.from(nav.current?.querySelectorAll<HTMLButtonElement>("button[data-reorder-id]")||[]).map(el=>({id:el.dataset.reorderId as T,rect:el.getBoundingClientRect()}));
  const g:Gesture<T>={id,pointer:e.pointerId,x:e.clientX,y:e.clientY,active:false,cancelled:false,rects,target:null};
  gesture.current=g;
  try{e.currentTarget.setPointerCapture(e.pointerId);}catch{}
  timer.current=setTimeout(()=>{
   if(gesture.current!==g||g.cancelled)return;
   g.active=true;suppress.current=true;setDrag({id,target:null,dx:0,dy:0});
   setNotice("اسحب التبويب إلى مكانه الجديد ثم ارفع إصبعك.");
   try{navigator.vibrate?.(25);}catch{}
  },HOLD_MS);
 }
 function move(e:PointerEvent<HTMLButtonElement>){
  const g=gesture.current;if(!g||g.pointer!==e.pointerId)return;
  const dx=e.clientX-g.x,dy=e.clientY-g.y;
  if(!g.active){if(Math.hypot(dx,dy)>MOVE_LIMIT){g.cancelled=true;suppress.current=true;clear();}return;}
  e.preventDefault();
  const hit=g.rects.find(({rect})=>e.clientX>=rect.left&&e.clientX<=rect.right&&e.clientY>=rect.top&&e.clientY<=rect.bottom);
  g.target=hit?.id??null;setDrag({id:g.id,target:g.target,dx,dy});
 }
 function finish(e:PointerEvent<HTMLButtonElement>,cancel=false){
  const g=gesture.current;if(!g||g.pointer!==e.pointerId)return;
  clear();gesture.current=null;
  if(g.active||g.cancelled||cancel)suppress.current=true;
  if(g.active&&!cancel){
   const hit=g.rects.find(({rect})=>e.clientX>=rect.left&&e.clientX<=rect.right&&e.clientY>=rect.top&&e.clientY<=rect.bottom);
   if(hit&&hit.id!==g.id)commit(g.id,hit.id);else setNotice("");
  }else if(cancel)setNotice("");
  setDrag(null);
  try{if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}catch{}
 }
 function keyboard(e:KeyboardEvent<HTMLButtonElement>,id:T){
  if(e.key==="Enter"||e.key===" ")suppress.current=false;
  if(!e.altKey||!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;
  e.preventDefault();
  const rect= e.currentTarget.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  const candidates=Array.from(nav.current?.querySelectorAll<HTMLButtonElement>("button[data-reorder-id]")||[]).filter(el=>el.dataset.reorderId!==id).map(el=>{const r=el.getBoundingClientRect();return {id:el.dataset.reorderId as T,dx:r.left+r.width/2-x,dy:r.top+r.height/2-y};}).filter(p=>e.key==="ArrowLeft"?p.dx< -1:e.key==="ArrowRight"?p.dx>1:e.key==="ArrowUp"?p.dy< -1:p.dy>1);
  const horizontal=e.key==="ArrowLeft"||e.key==="ArrowRight";
  candidates.sort((a,b)=>(horizontal?Math.abs(a.dy)*5+Math.abs(a.dx):Math.abs(a.dx)*5+Math.abs(a.dy))-(horizontal?Math.abs(b.dy)*5+Math.abs(b.dx):Math.abs(b.dx)*5+Math.abs(b.dy)));
  if(candidates[0])commit(id,candidates[0].id);
 }
 return <>
  <nav ref={nav} className={className+" reorderable-tabs"+(drag?" reordering":"")} aria-label={label} data-testid={testId}>
   {restoreTabOrder(defaults,order).map(id=>{const item=items.find(t=>t.id===id)!;const moving=drag?.id===id;return <button type="button" key={id} data-reorder-id={id}
    className={[active===id?"active":"",moving?"reorder-dragging":"",drag?.target===id&&!moving?"reorder-target":""].filter(Boolean).join(" ")}
    aria-current={active===id?"page":undefined} title="اضغط مطولًا لمدة ثانيتين لتغيير المكان" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown"
    style={moving?{transform:`translate(${drag!.dx}px,${drag!.dy}px)`}:undefined}
    onPointerDown={e=>down(e,id)} onPointerMove={move} onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={e=>finish(e,true)}
    onContextMenu={e=>e.preventDefault()} onKeyDown={e=>keyboard(e,id)} onClick={e=>{if(suppress.current){e.preventDefault();suppress.current=false;return;}suppress.current=false;onSelect(id);}}>
    {item.icon}<span>{item.label}</span>
   </button>})}
  </nav>
  <span className={drag?"reorder-instruction":"sr-only"} role="status" aria-live="polite">{notice}</span>
 </>;
}
