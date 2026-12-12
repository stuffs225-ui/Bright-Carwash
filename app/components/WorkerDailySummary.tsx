"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {listWorkerRecords,type QueuedWorkerRecord} from "@/lib/workerOfflineQueue";
import {mergeLocalDayTotals,type OperationalDay} from "@/lib/localDayTotals";
import {subscribeCommittedCars} from "@/lib/registrationFeedback";
import {riyadhDayKey} from "@/lib/carwashCalendarDay";
import {supabase} from "@/lib/supabaseClient";
import {WorkerDayReport} from "./WorkerDayReport";
import {dayIsFinished} from "@/lib/carwashCalendarDay";
import {workerText,workerMessage,workerDate,workerDirection,workerMoney,type WorkerLocale} from "@/lib/workerI18n";

import {CollectionSummary} from "./CollectionSummary";

type OpenDay=OperationalDay;
type Props={token?:string;manager?:boolean;locale?:WorkerLocale;refreshKey?:number;queued?:number;outboxKey?:string;active?:boolean;onOpenDay?:(day:string)=>void};
const dateLabel=(date:string,locale:WorkerLocale)=>workerDate(date,locale);
export function WorkerDailySummary({token,manager=false,locale="ar",refreshKey=0,queued=0,outboxKey="",active=true,onOpenDay}:Props){
 const tt=(key:Parameters<typeof workerText>[1],vars?:Record<string,string|number>)=>workerText(locale,key,vars);
 const [days,setDays]=useState<OpenDay[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const snapshot=useRef<{days:OpenDay[];matched:string[];today:string;todayAcceptsLocal:boolean}>({days:[],matched:[],today:"",todayAcceptsLocal:true});
 const overlay=useRef(new Map<string,QueuedWorkerRecord>());
 const revision=useRef(0);
 const lastOutbox=useRef(outboxKey);
 useEffect(()=>{if(lastOutbox.current!==outboxKey){lastOutbox.current=outboxKey;overlay.current.clear();snapshot.current={days:[],matched:[],today:"",todayAcceptsLocal:true};++revision.current;setDays([]);}},[outboxKey]);
 useEffect(()=>subscribeCommittedCars(outboxKey,rows=>{
  if(lastOutbox.current!==outboxKey)return;
  ++revision.current;for(const row of rows)overlay.current.set(row.id,row);
  const today=riyadhDayKey(new Date());const s=snapshot.current;
  setDays(mergeLocalDayTotals(s.days,[...overlay.current.values()],s.matched,today,s.today!==today||s.todayAcceptsLocal));setLoading(false);
 }),[outboxKey]);
 const refresh=useCallback(async()=>{
  const rev=++revision.current;
  let local:QueuedWorkerRecord[]=[];
  if(outboxKey){try{local=await listWorkerRecords(outboxKey);}catch{/* authoritative server summary still available */}}
  if(rev!==revision.current)return;
  for(const row of local)overlay.current.set(row.id,row);
  const render=()=>setDays(mergeLocalDayTotals(snapshot.current.days,[...overlay.current.values()],snapshot.current.matched,riyadhDayKey(new Date()),snapshot.current.today!==riyadhDayKey(new Date())||snapshot.current.todayAcceptsLocal));
  if(!navigator.onLine){render();setLoading(false);return;}
  try{
   const headers:Record<string,string>={"content-type":"application/json"};
   if(manager){
    const {data:{session}}=await supabase.auth.getSession();
    if(!session)throw Error("جلسة المدير غير متاحة");
    headers.authorization="Bearer "+session.access_token;
   }
   const response=await fetch("/api/worker-links/summary",{
    method:"POST",headers,body:JSON.stringify({...token?{token}:{},registrationIds:[...overlay.current.keys()].slice(0,1000)}),
    cache:"no-store",credentials:"same-origin"
   });
   const json=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(json.error||"تعذر تحميل الملخص");
   if(rev!==revision.current)return;
   if(!Array.isArray(json.days))throw Error("تعذر تحميل الملخص");
   // Legacy synthetic fixtures have no matches; only the new endpoint can merge.
   const matched=Array.isArray(json.matchedRegistrationIds)?json.matchedRegistrationIds:[];
   snapshot.current={days:json.days,matched,today:typeof json.today==="string"?json.today:riyadhDayKey(new Date()),todayAcceptsLocal:json.todayAcceptsLocal!==false};
   if(Array.isArray(json.matchedRegistrationIds)){for(const id of matched)overlay.current.delete(id);}else overlay.current.clear();
   render();setError("");
  }catch(e){if(rev===revision.current){render();if(navigator.onLine)setError(e instanceof Error?e.message:"تعذر تحديث الملخص");}}
  finally{if(rev===revision.current)setLoading(false);}
 },[token,manager,outboxKey]);
 useEffect(()=>{void refresh();},[refresh,refreshKey,queued]);
 useEffect(()=>{
  const onDelivery=()=>{void refresh();};
  window.addEventListener("carwash:delivery-saved",onDelivery);
  window.addEventListener("carwash:data-changed",onDelivery);
  return()=>{window.removeEventListener("carwash:delivery-saved",onDelivery);
   window.removeEventListener("carwash:data-changed",onDelivery);};
 },[refresh]);
 useEffect(()=>{
  if(!active)return;
  const periodic=window.setInterval(()=>{if(!document.hidden&&navigator.onLine)void refresh();},20000);
  const focus=()=>{if(!document.hidden&&navigator.onLine)void refresh();};
  document.addEventListener("visibilitychange",focus);
  window.addEventListener("online",focus);
  return()=>{window.clearInterval(periodic);
   document.removeEventListener("visibilitychange",focus);
   window.removeEventListener("online",focus);};
 },[active,refresh]);
 return <section className="card space-y-3" dir={workerDirection(locale)} lang={locale}>
  <div className="flex flex-wrap justify-between items-center gap-2">
   <h2 className="section-title compact-manager-heading mb-0">{tt("days.title")}</h2>
  </div>
  {error&&<p role="status" className="txt-warning text-sm">{workerMessage(locale,error,"error.summary")} — {tt("days.lastData")}</p>}
  {days.length===0&&!loading?<p className="txt-muted text-sm">{tt("days.none")}</p>:null}
  {days.some(d=>dayIsFinished(d.date)&&d.status==="open"&&!d.submitted)&&!manager&&<p className="txt-warning font-bold">{tt("days.reportNeeded")}</p>}
  {days.map(day=><details key={day.date} data-testid="worker-day" className="border rounded-xl p-3"
   style={{borderColor:"var(--border)",background:"var(--surface-2)"}}>
   <summary className="cursor-pointer font-bold flex items-center justify-between gap-2">
    <span>{dateLabel(day.date,locale)} — {day.status==="awaiting_owner"||day.submitted?tt("days.pending"):tt("days.unapproved")}</span>
    <span className="txt-muted text-xs">{tt("days.carUnit",{n:day.cars})}</span>
   </summary>
   <div className="mt-3">
    <CollectionSummary cars={day.cars} cash={day.cash} card={day.card} crew={day.crew} locale={locale}/>
    {!!day.oilCars&&<p className="mt-2 text-sm font-bold" data-testid="oil-worker-day">{tt("reg.oil")} · {tt("days.carUnit",{n:day.oilCars})} · {workerMoney(day.oilCash??0)}</p>}
   </div>

   {!manager&&!!token&&dayIsFinished(day.date)&&day.status==="open"&&!day.submitted&&<WorkerDayReport date={day.date} token={token} manager={manager} locale={locale} queued={queued} onSent={()=>{setDays(old=>old.map(d=>d.date===day.date?{...d,submitted:true}:d));void refresh();}}/>}
   {manager&&onOpenDay&&dayIsFinished(day.date)&&<button type="button" className="btn-primary mt-3"
    onClick={()=>onOpenDay(day.date)}>فتح اعتماد هذا اليوم</button>}
   {day.submitted&&<p className="txt-cash font-bold mt-3">{tt("days.reportSent")}</p>}
  </details>)}

 </section>;
}
