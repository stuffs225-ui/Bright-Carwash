"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {listWorkerRecords,type QueuedWorkerRecord,type WorkerCatalog} from "@/lib/workerOfflineQueue";
import {localActiveCars,addLocalActiveTotals} from "@/lib/localActiveCars";
import {supabase} from "@/lib/supabaseClient";
import {riyadhDayKey} from "@/lib/carwashCalendarDay";
import {workerText,workerMessage,workerCarName,workerServiceName,workerDirection,workerTime,type WorkerLocale} from "@/lib/workerI18n";
import {CollectionSummary} from "./CollectionSummary";
import {DeleteVehicleDialog} from "./DeleteVehicleDialog";
import {Modal} from "./Modal";
import {formatCurrency} from "@/lib/business";
type Car={id:string;carType:string;serviceType:string;date:string;occurredAt:string;
 cash:number;card:number;discount:number;phone:string|null;consent:boolean;
 status:"washing"|"ready"|"delivered";photoAvailable:boolean;readyAt:string|null;
 deliveredAt:string|null;shareRequestedAt:string|null;localOnly?:boolean};
const STATUS_KEYS={washing:"ready.washing",delivered:"ready.delivered"} as const;
type CarFilter="all"|keyof typeof STATUS_KEYS;
const displayStatus=(status:Car["status"])=>status==="delivered"?"delivered":"washing";
type Status="washing"|"ready"|"delivered";
type TodaySummary={today:string;cars:number;cash:number;card:number;crew:number;
 counts:Record<Status,number>;truncated:boolean;updatedAt:string;archived?:boolean;acceptsLocal?:boolean;matchedRegistrationIds?:string[]};
async function imageForShare(raw:File):Promise<File>{
 if(raw.size<100)throw Error("الصورة فارغة");
 if(!raw.type.startsWith("image/"))throw Error("اختر ملف صورة");
 const image=new Image();
 const url=URL.createObjectURL(raw);
 try{
  await new Promise<void>((resolve,reject)=>{
   image.onload=()=>resolve();
   image.onerror=()=>reject(Error("تعذر قراءة صورة السيارة"));
   image.src=url;
  });
  const scale=Math.min(1,1440/Math.max(image.width,image.height));
  const canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(image.width*scale));
  canvas.height=Math.max(1,Math.round(image.height*scale));
  const ctx=canvas.getContext("2d");
  if(!ctx)throw Error("تعذر ضغط الصورة");
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",0.78));
  if(!blob)throw Error("لم ينجح تجهيز الصورة");
  if(blob.size>6_000_000)throw Error("الصورة لا تزال كبيرة؛ اختر صورة أصغر");
  return new File([blob],"carwash-ready.jpg",{type:"image/jpeg"});
 }finally{URL.revokeObjectURL(url);}
}

export function ReadyCarsPanel({token,manager=false,locale="ar",refreshKey=0,active=true,outboxKey="",queued=0,presets=[]}:{
 token?:string;manager?:boolean;locale?:WorkerLocale;refreshKey?:number;active?:boolean;outboxKey?:string;queued?:number;presets?:WorkerCatalog["presets"]
}){
 const tt=(key:Parameters<typeof workerText>[1],vars?:Record<string,string|number>)=>workerText(locale,key,vars);
 const [open,setOpen]=useState(false);
 const [cars,setCars]=useState<Car[]>([]);
 const [readyMessage,setReadyMessage]=useState("");
 const [busy,setBusy]=useState("");
 const [bulkBusy,setBulkBusy]=useState(false);
 const bulkInProgress=useRef(false);
 const [preparedPhoto,setPreparedPhoto]=useState<{id:string;file:File}|null>(null);
 const pending=useRef(new Set<string>());
 const [pendingCount,setPendingCount]=useState(0);
 const revision=useRef(0);
 const summaryRead=useRef(0);
 const listRead=useRef(0);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [truncated,setTruncated]=useState(false);
 const [serverSummary,setSummary]=useState<TodaySummary|null>(null);
 const localOverlay=useRef(new Map<string,QueuedWorkerRecord>());
 const [localRows,setLocalRows]=useState<QueuedWorkerRecord[]>([]);
 const [openDates,setOpenDates]=useState<string[]>([]);
 const lastOutbox=useRef(outboxKey);
 useEffect(()=>{if(lastOutbox.current!==outboxKey){lastOutbox.current=outboxKey;localOverlay.current.clear();setLocalRows([]);setOpenDates([]);setSummary(null);setCars([]);++revision.current;}},[outboxKey]);
 const refreshLocal=useCallback(async()=>{if(outboxKey)try{for(const row of await listWorkerRecords(outboxKey))localOverlay.current.set(row.id,row);}catch{}},[outboxKey]);
 const publishLocal=useCallback((matched?:string[])=>{if(matched)for(const id of matched)localOverlay.current.delete(id);setLocalRows([...localOverlay.current.values()]);},[]);
 const [summaryError,setSummaryError]=useState("");
 const [filter,setFilter]=useState<CarFilter>("all");
 const [scope,setScope]=useState<"today"|"unapproved">("today");
 const [deleting,setDeleting]=useState<Car|null>(null);
 const [detail,setDetail]=useState<Car|null>(null);
 const headers=useCallback(async(contentType=true)=>{
  const h:Record<string,string>={};
  if(contentType)h["content-type"]="application/json";
  if(manager){
   const {data:{session}}=await supabase.auth.getSession();
   if(!session)throw Error("يجب استعادة جلسة المدير");
   h.authorization="Bearer "+session.access_token;
  }
  return h;
 },[manager]);
 const call=useCallback(async(op:string,entryId?:string,day?:string,registrationIds?:string[])=>{
  const response=await fetch("/api/worker-links/active",{
   method:"POST",headers:await headers(),
   body:JSON.stringify({op,entryId,day,...(registrationIds?{registrationIds}:{}),...(token?{token}:{})}),
   credentials:"same-origin",cache:"no-store",keepalive:op==="share_opened"||op==="delivered",
   signal:op==="delivered"||op==="deliver_all"?AbortSignal.timeout(20000):undefined
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error||"تعذر تحميل السيارات");
  return data;
 },[headers,token]);
 const loadSummary=useCallback(async()=>{
  if(pending.current.size||bulkInProgress.current)return;
  const started=revision.current;
  const read=++summaryRead.current;
  const current=()=>started===revision.current&&read===summaryRead.current;
  try{
   await refreshLocal();if(!current())return;
   if(!navigator.onLine){publishLocal();return;}
   const data=await call("today_summary",undefined,undefined,[...localOverlay.current.keys()].slice(0,1000));
   if(current()&&data?.ok===true&&data.counts&&typeof data.today==="string"){
    setSummary(data as TodaySummary);publishLocal(Array.isArray(data.matchedRegistrationIds)?data.matchedRegistrationIds:[...localOverlay.current.keys()]);setSummaryError("");
   }
  }catch(e){if(current()){publishLocal();if(navigator.onLine)setSummaryError(e instanceof Error?e.message:"تعذر تحديث ملخص اليوم");}}
 },[call,refreshLocal,publishLocal]);
 const load=useCallback(async()=>{
  if(pending.current.size||bulkInProgress.current)return;
  const started=revision.current;
  const read=++listRead.current;
  const current=()=>started===revision.current&&read===listRead.current;
  try{
   await refreshLocal();if(!current())return;
   if(!navigator.onLine){publishLocal();return;}
   const data=await call("list",undefined,undefined,[...localOverlay.current.keys()].slice(0,1000));
   if(!current())return;
   setCars(data.cars||[]);
   setOpenDates(Array.isArray(data.openDates)?data.openDates:[]);
   publishLocal(Array.isArray(data.matchedRegistrationIds)?[...data.matchedRegistrationIds,...(data.todaySummary?.matchedRegistrationIds||[])]:[...localOverlay.current.keys()]);
   if(data.todaySummary?.counts){
    ++summaryRead.current;
    setSummary(data.todaySummary as TodaySummary);setSummaryError("");
   }
   setReadyMessage(data.readyMessage||"سيارتك جاهزة للاستلام من مغسلة سيارتك اللامعة.");
   setTruncated(!!data.truncated);
  }catch(e){if(current()){publishLocal();if(navigator.onLine)setError(e instanceof Error?e.message:"تعذر قراءة السيارات");}}
 },[call,refreshLocal,publishLocal]);
 const refreshOperations=useCallback(()=>{if(open)void load();else void loadSummary();},[open,load,loadSummary]);
 useEffect(()=>{refreshOperations();},[refreshOperations,refreshKey,queued]);
 useEffect(()=>{
  if(!active)return;
  const refresh=()=>{
   if(!document.hidden&&navigator.onLine)refreshOperations();
  };
  const timer=window.setInterval(refresh,20000);
  window.addEventListener("online",refresh);
  document.addEventListener("visibilitychange",refresh);
  return()=>{
   window.clearInterval(timer);
   window.removeEventListener("online",refresh);
   document.removeEventListener("visibilitychange",refresh);
  };
 },[active,refreshOperations]);

 function moveSummary(car:Car,from:Status,to:Status){
  setSummary(previous=>{
   if(!previous||previous.archived||previous.today!==car.date||previous.counts[from]<1)return previous;
   const counts={...previous.counts};
   counts[from]--;counts[to]++;
   return {...previous,counts};
  });
 }
 async function deliver(car:Car){
  if(car.localOnly||bulkInProgress.current||busy===car.id||car.status==="delivered"||pending.current.has(car.id))return;
  if(!navigator.onLine){setError(workerText("ar","ready.deliveryFailed"));return;}
  pending.current.add(car.id);setPendingCount(pending.current.size);
  revision.current++;
  setError("");setNotice("");
  try{
   const result=await call("delivered",car.id);
   if(result.ok!==true||result.status!=="delivered")throw Error("Delivery was not confirmed");
   ++revision.current;
   setCars(rows=>rows.map(row=>row.id===car.id?{...row,status:"delivered"}:row));
   moveSummary(car,car.status,"delivered");
   setNotice(workerText("ar","ready.savedDelivered"));
   window.dispatchEvent(new Event("carwash:delivery-saved"));
  }catch{
   setError(workerText("ar","ready.deliveryFailed"));
  }finally{
   pending.current.delete(car.id);setPendingCount(pending.current.size);
   if(pending.current.size===0)refreshOperations();
  }
 }
 async function upload(car:Car,original:File){
  if(car.localOnly||busy)return;
  setBusy(car.id);setError("");setNotice("");
  try{
   const file=await imageForShare(original);
   const form=new FormData();
   form.append("entryId",car.id);
   if(token)form.append("token",token);
   form.append("photo",file);
   const result=await fetch("/api/worker-links/photo",{
    method:"POST",headers:await headers(false),
    body:form,credentials:"same-origin",cache:"no-store"
   });
   const json=await result.json().catch(()=>({}));
   if(!result.ok)throw Error(json.error||"تعذر حفظ الصورة");
   setPreparedPhoto({id:car.id,file});
   setNotice(workerText("ar","ready.savedPhoto"));
   await load();
  }catch(e){setError(e instanceof Error?e.message:"فشل الصورة");}
  finally{setBusy("");}
 }
 function share(car:Car){
  if(car.localOnly||car.status==="delivered"||busy||pending.current.has(car.id))return;
  setError("");setNotice("");
  const phone=(car.phone||"").replace(/\D/g,"");
  if(!/^9665\d{8}$/.test(phone)){
   setError("لا يوجد رقم جوال سعودي صالح لهذه السيارة؛ لا يمكن فتح محادثة العميل.");return;
  }
  // WhatsApp deep link opens the stored customer's conversation with text.
  // Sending and photo attachment are manual and cannot be verified by a browser.
  const text=readyMessage||"سيارتك جاهزة للاستلام من مغسلة سيارتك اللامعة.";
  const url="https://wa.me/"+phone+"?text="+encodeURIComponent(text);
  const popup=window.open(url,"_blank");
  if(popup)popup.opener=null;
  // Log only an attempted share, even if WhatsApp is canceled.
  void call("share_opened",car.id).then(()=>{
   setNotice("تم تسجيل محاولة مشاركة الجاهزية؛ إرسال الرسالة غير مؤكد. يمكنك إضافة الصورة يدويًا من واتساب.");
   refreshOperations();
   if(!popup)window.location.assign(url);
  }).catch(err=>setError(err instanceof Error?err.message:tt("error.cars")));
 }
 async function preparePhoto(car:Car){
  setBusy(car.id);setError("");
  try{
   const response=await call("photo",car.id);
   if(typeof response.url!=="string")throw Error("Photo unavailable");
   const photo=await fetch(response.url,{cache:"no-store",referrerPolicy:"no-referrer"});
   if(!photo.ok)throw Error("Photo unavailable");
   const blob=await photo.blob();
   if(blob.type!=="image/jpeg"||!blob.size||blob.size>6_000_000)throw Error("Invalid image");
   setPreparedPhoto({id:car.id,file:new File([blob],"carwash-ready.jpg",{type:"image/jpeg"})});
  }catch{setError(workerText("ar","ready.imageError"));}
  finally{setBusy("");}
 }
 function sharePhoto(car:Car,file:File){
  setError("");setNotice("");
  const files=[file];
  if(!navigator.share||!navigator.canShare?.({files})){
   setError(workerText("ar","ready.noSharing"));return;
  }
  const text=readyMessage||"سيارتك جاهزة للاستلام من مغسلة سيارتك اللامعة.";
  // Invoke directly from the click while the browser still grants user activation.
  void navigator.share({files,text}).then(async()=>{
   setNotice(workerText("ar","ready.shareClosed"));
   await call("share_opened",car.id);
   refreshOperations();
  }).catch(error=>{
   if(error instanceof DOMException&&error.name==="AbortError")return;
   setError(workerText("ar","ready.imageError"));
  });
 }
 const today=riyadhDayKey(new Date());
 const currentSummary=serverSummary?.today===today?serverSummary:null;
 const localCars=localActiveCars(localRows,presets,today,currentSummary?.acceptsLocal??!currentSummary?.archived,openDates,truncated||!!currentSummary?.truncated);
 const summary=currentSummary?addLocalActiveTotals(currentSummary,localCars):localCars.some(c=>c.date===today)?addLocalActiveTotals({today,cars:0,cash:0,card:0,crew:0,counts:{washing:0,ready:0,delivered:0},truncated:false,updatedAt:""} satisfies TodaySummary,localCars):null;
 const remainingToday=(summary?.counts.washing||0)+(summary?.counts.ready||0);
 async function deliverToday(){
  if(localCars.some(c=>c.date===today)||bulkInProgress.current||pending.current.size||!navigator.onLine||!summary||remainingToday<2)return;
  bulkInProgress.current=true;setBulkBusy(true);setError("");++revision.current;
  try{
   const result=await call("deliver_all",undefined,summary.today);
   if(result.ok!==true)throw Error("Delivery was not confirmed");
   window.dispatchEvent(new Event("carwash:delivery-saved"));
  }catch{setError(tt("ready.deliveryFailed"));}
  finally{
   bulkInProgress.current=false;setBulkBusy(false);refreshOperations();
  }
 }
 const visibleCars=[...cars,...localCars].sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt)).filter(c=>(scope==="unapproved"||c.date===today)&&
  (filter==="all"||displayStatus(c.status)===filter));
 return <section className="card space-y-3" dir={workerDirection(locale)} lang={locale} data-testid="today-operations-center">
  <button type="button" className="w-full flex items-center justify-between text-start gap-2"
   aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
   <span className={manager?"section-title compact-manager-heading mb-0":"section-title mb-0"}>{tt("ready.title")}</span>
   <span className="txt-muted">{open?tt("ready.hide"):tt("ready.show")}</span>
  </button>
  {summary&&<div className="space-y-3" data-testid="today-status-summary">
   <CollectionSummary cars={summary.cars} cash={summary.cash} card={summary.card} crew={summary.crew}
    locale={locale} carsLabel={tt("ready.todayTotal")} carsSelected={open&&scope==="today"&&filter==="all"}
    onCars={()=>{setFilter("all");setScope("today");setOpen(true);}}/>
   <div className="grid grid-cols-2 gap-2">
    {([{key:"washing",label:"ready.washing",count:remainingToday},
      {key:"delivered",label:"ready.delivered",count:summary.counts.delivered}] as const).map(item=>
     <button type="button" key={item.key} className="rounded-xl border p-2 text-center"
      aria-pressed={open&&scope==="today"&&filter===item.key}
      style={{borderColor:open&&scope==="today"&&filter===item.key?"var(--brand)":"var(--border)",background:"var(--surface-2)"}}
      onClick={()=>{setFilter(item.key);setScope("today");setOpen(true);}}>
      <strong className="block text-sm" dir="ltr">{item.count}</strong>
      <span className="text-xs block">{tt(item.label)}</span>
     </button>)}
   </div>
   {summary.truncated&&<p className="txt-warning text-xs" role="status">{tt("ready.countsLimited")}</p>}
  </div>}
  {(remainingToday>1||bulkBusy)&&<button type="button" className="btn-secondary w-full"
   disabled={bulkBusy||pendingCount>0||!!busy||localCars.some(c=>c.date===today)} onClick={()=>void deliverToday()}>
   {bulkBusy?tt("ready.savingDelivery"):tt("ready.deliverAllToday",{n:remainingToday})}
  </button>}
  {summaryError&&<p className="txt-warning text-xs" role="status">{workerMessage(locale,summaryError,"error.cars")}</p>}
  {pendingCount>0&&<p className="txt-muted text-sm" role="status">{tt("ready.savingDelivery")}</p>}
  {error&&<p className="txt-danger text-sm" role="alert">{workerMessage(locale,error,"ready.deliveryFailed")}</p>}
  {notice&&<p className="txt-cash text-sm" role="status">{workerMessage(locale,notice,"ready.savedReady")}</p>}
  {open&&<>
   <div className="flex flex-wrap gap-2">
    <button type="button" className={scope==="today"?"btn-primary text-xs":"btn-secondary text-xs"}
     onClick={()=>setScope("today")}>{tt("ready.todayOnly")}</button>
    <button type="button" className={scope==="unapproved"?"btn-primary text-xs":"btn-secondary text-xs"}
     onClick={()=>setScope("unapproved")}>{tt("ready.allUnapproved")}</button>
   </div>
   {scope==="unapproved"&&<div className="flex flex-wrap gap-1">
    <button type="button" className={filter==="all"?"btn-primary text-xs":"btn-secondary text-xs"}
     onClick={()=>setFilter("all")}>{tt("ready.statusAll")}</button>
    {(["washing","delivered"] as const).map(status=>
     <button key={status} type="button" className={filter===status?"btn-primary text-xs":"btn-secondary text-xs"}
      onClick={()=>setFilter(status)}>{tt(STATUS_KEYS[status])}</button>)}
   </div>}
   <p className="txt-muted text-xs">{tt("ready.archived")}</p>
   {truncated&&<p className="txt-warning text-sm">{tt("ready.truncated")}</p>}

   {visibleCars.length===0?<p className="txt-muted text-sm">{tt("ready.statusMissing")}</p>:
    <div className="space-y-3">{visibleCars.map(car=><div key={car.id}
      className="modern-car-record rounded-xl p-3 border space-y-3" style={{borderColor:"var(--border)",background:"var(--surface-2)"}}>
     <div className="flex flex-wrap justify-between gap-2">
      {manager?<button type="button" className="min-w-0 flex-1 text-start" data-testid="manager-car-details" aria-label="تفاصيل السيارة" onClick={()=>setDetail(car)}>
       <strong>{workerCarName(locale,car.carType)} — {workerServiceName(locale,car.serviceType)}</strong>
       <span className="block txt-muted text-xs">{tt("ready.date")} <bdi dir="ltr">{car.date}</bdi> · {tt("ready.time")} <bdi dir="ltr">{workerTime(car.occurredAt,locale)}</bdi></span>
       <span className="block text-xs mt-1 link-inline">تفاصيل السيارة</span>
      </button>:<div className="min-w-0">
       <strong>{workerCarName(locale,car.carType)} — {workerServiceName(locale,car.serviceType)}</strong>
       <p className="txt-muted text-xs">{tt("ready.date")} <bdi dir="ltr">{car.date}</bdi> · {tt("ready.time")} <bdi dir="ltr">{workerTime(car.occurredAt,locale)}</bdi></p>
      </div>}
      <span className="modern-car-status" data-delivered={car.status==="delivered"}>{tt(STATUS_KEYS[displayStatus(car.status)])}</span>
     </div>
     <div className="modern-car-payment"><strong dir="ltr">{formatCurrency(Number(car.cash)+Number(car.card))}</strong><span>{[Number(car.cash)>0&&tt("reg.cash")+" "+formatCurrency(Number(car.cash)),Number(car.card)>0&&tt("reg.pos")+" "+formatCurrency(Number(car.card))].filter(Boolean).join(" · ")}</span></div>
     {car.status!=="delivered"&&<>
      <div className="grid grid-cols-2 gap-2" data-testid="direct-ready-actions">
       <button type="button" className="btn-primary py-3"
        disabled={car.localOnly||!!busy||pending.current.has(car.id)} onClick={()=>share(car)}>{tt("ready.share")}</button>
       <button type="button" className="btn-secondary py-3"
        disabled={car.localOnly||bulkBusy||busy===car.id||pending.current.has(car.id)} onClick={()=>void deliver(car)}>{tt("ready.markDelivered")}</button>
      </div>
      {preparedPhoto?.id===car.id?
       <button type="button" className="btn-secondary w-full" disabled={!!busy}
        onClick={()=>sharePhoto(car,preparedPhoto.file)}>{tt("ready.sharePhoto")}</button>:
       car.photoAvailable&&<button type="button" className="btn-secondary w-full" disabled={!!busy}
        onClick={()=>void preparePhoto(car)}>{tt("ready.preparePhoto")}</button>}
      <details className="rounded-lg border p-2 text-sm" style={{borderColor:"var(--border)"}}>
       <summary className="cursor-pointer txt-muted">{tt("ready.photoOptional")}</summary>
       <label className="btn-secondary block mt-2 text-center cursor-pointer">
        {tt("ready.capture")}
        <input type="file" className="sr-only" accept="image/*" capture="environment"
         disabled={car.localOnly||!!busy} onChange={e=>{
          const photo=e.currentTarget.files?.[0];
          if(photo)void upload(car,photo);
          e.currentTarget.value="";
         }}/>
       </label>
      </details>
     </>}
    </div>)}</div>}

  </>}
  {manager&&detail&&<Modal title="تفاصيل عملية السيارة" onClose={()=>setDetail(null)}>
   <div className="space-y-3" dir="rtl">
    <div className="rounded-xl p-4 tone-emerald text-center">
     <span className="block text-sm">{workerCarName(locale,detail.carType)} · {workerServiceName(locale,detail.serviceType)}</span>
     <strong className="block text-2xl mt-1" dir="ltr">{formatCurrency(Number(detail.cash)+Number(detail.card))}</strong>
     <span className="block text-xs mt-1">{detail.date} · {workerTime(detail.occurredAt,locale)}</span>
    </div>
    <div className="rounded-xl border divide-y px-3" style={{borderColor:"var(--border)"}}>
     {Number(detail.cash)>0&&<div className="flex justify-between py-3"><span>نقد</span><strong dir="ltr">{formatCurrency(detail.cash)}</strong></div>}
     {Number(detail.card)>0&&<div className="flex justify-between py-3"><span>شبكة</span><strong dir="ltr">{formatCurrency(detail.card)}</strong></div>}
     {Number(detail.discount)>0&&<div className="flex justify-between py-3"><span>خصم</span><strong dir="ltr">{formatCurrency(detail.discount)}</strong></div>}
    </div>
    <button type="button" className="btn-secondary txt-danger w-full" data-testid="manager-delete-car-detail" disabled={detail.localOnly||bulkBusy||pendingCount>0||!!busy||!!deleting} onClick={()=>{setDeleting(detail);setDetail(null);}}>حذف السيارة</button>
   </div>
  </Modal>}
  {manager&&deleting&&<DeleteVehicleDialog entry={{id:deleting.id,car_type:deleting.carType,service_type:deleting.serviceType,cash_paid:deleting.cash,card_paid:deleting.card}} onClose={()=>setDeleting(null)} onSaved={async()=>{++revision.current;setCars(rows=>rows.filter(row=>row.id!==deleting.id));setDeleting(null);await Promise.all([load(),loadSummary()]);window.dispatchEvent(new Event("carwash:data-changed"));setNotice("تم حذف السيارة وتحديث الحسابات.");}}/>}
 </section>;
}
