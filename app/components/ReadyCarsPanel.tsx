"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {listWorkerRecords,type QueuedWorkerRecord,type WorkerCatalog} from "@/lib/workerOfflineQueue";
import {localActiveCars,addLocalActiveTotals} from "@/lib/localActiveCars";
import {subscribeCommittedCars} from "@/lib/registrationFeedback";
import {supabase} from "@/lib/supabaseClient";
import {riyadhDayKey} from "@/lib/carwashCalendarDay";
import {workerText,workerMessage,workerCarName,workerServiceName,workerDirection,workerTime,type WorkerLocale} from "@/lib/workerI18n";
import {CollectionSummary} from "./CollectionSummary";
import {PaymentIcon,type PaymentMethod} from "./PaymentIcon";
import {DeleteVehicleDialog} from "./DeleteVehicleDialog";
import {PaymentCorrectionDialog} from "./PaymentCorrectionDialog";
import {WorkerVehicleCorrectionDialog} from "./WorkerVehicleCorrectionDialog";
import {VehicleCorrectionNote} from "./VehicleCorrectionNote";
import type {VehicleCorrection} from "@/lib/vehicleCorrections";
import {RegistrationOriginMark} from "./RegistrationOriginMark";
import type {RegistrationOrigin} from "@/lib/registrationOrigin";
import {Modal} from "./Modal";
import {CarPhotoThumbnail} from "./CarPhotoThumbnail";
import {formatCurrency} from "@/lib/business";
type Car={id:string;carType:string;serviceType:string;date:string;occurredAt:string;
 cash:number;card:number;discount:number;phone:string|null;consent:boolean;
 status:"washing"|"ready"|"delivered";photoAvailable:boolean;photoRevision?:string;photoDataUrl?:string;readyAt:string|null;
 deliveredAt:string|null;shareRequestedAt:string|null;localOnly?:boolean;collectionSource?:string|null;registrationOrigin?:RegistrationOrigin;updatedAt?:string;oilAllowed?:boolean;corrections?:VehicleCorrection[]};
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
 const [open,setOpen]=useState(true);
 const [cars,setCars]=useState<Car[]>([]);
 const [readyMessage,setReadyMessage]=useState("");
 const [busy,setBusy]=useState("");
 const [viewer,setViewer]=useState<{id:string;url:string;loading:boolean;error:boolean}|null>(null);
 const viewerRequest=useRef(0);
 const [preparedPhoto,setPreparedPhoto]=useState<{id:string;file:File}|null>(null);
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
 useEffect(()=>{if(lastOutbox.current!==outboxKey){lastOutbox.current=outboxKey;localOverlay.current.clear();setLocalRows([]);setOpenDates([]);setSummary(null);setCars([]);++viewerRequest.current;setViewer(null);++revision.current;}},[outboxKey]);
 const refreshLocal=useCallback(async()=>{if(outboxKey)try{for(const row of await listWorkerRecords(outboxKey))localOverlay.current.set(row.id,row);}catch{}},[outboxKey]);
 const publishLocal=useCallback((matched?:string[])=>{if(matched)for(const id of matched)localOverlay.current.delete(id);setLocalRows([...localOverlay.current.values()]);},[]);
 useEffect(()=>subscribeCommittedCars(outboxKey,rows=>{
  if(lastOutbox.current!==outboxKey)return;
  ++revision.current;for(const row of rows)localOverlay.current.set(row.id,row);publishLocal();
 }),[outboxKey,publishLocal]);
 const [summaryError,setSummaryError]=useState("");

 const [deleting,setDeleting]=useState<Car|null>(null);
 const [detail,setDetail]=useState<Car|null>(null);
 const [correcting,setCorrecting]=useState<string|null>(null);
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
  const started=revision.current;
  const read=++listRead.current;
  const current=()=>started===revision.current&&read===listRead.current;
  try{
   await refreshLocal();if(!current())return;
   if(!navigator.onLine){publishLocal();return;}
   const data=await call("daily_list",undefined,undefined,[...localOverlay.current.keys()].slice(0,1000));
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
 function closeViewer(){++viewerRequest.current;setViewer(null);}
 async function viewPhoto(car:Car){const req=++viewerRequest.current;setViewer({id:car.id,url:car.photoDataUrl||"",loading:!car.photoDataUrl,error:false});if(car.photoDataUrl)return;try{const result=await call("photo",car.id);if(typeof result.url!=="string"||!result.url.startsWith("https://"))throw Error("Photo unavailable");if(req===viewerRequest.current)setViewer({id:car.id,url:result.url,loading:false,error:false});}catch{if(req===viewerRequest.current)setViewer({id:car.id,url:"",loading:false,error:true});}}
 const viewLabel=locale==="ar"?"عرض الصورة كاملة":locale==="en"?"View full photo":"Duba cikakken hoto";
 const refreshOperations=useCallback(()=>{void load();},[load]);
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
  if(car.localOnly||busy)return;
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
 const visibleCars:Car[]=[...cars,...localCars].filter(c=>c.date===today).sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt));
 const correctionTimeline=manager?visibleCars.flatMap(car=>(car.corrections||[]).map(change=>({car,change}))).sort((a,b)=>b.change.at.localeCompare(a.change.at)):[];
 const nearbyMatches=manager?visibleCars.filter((car,index)=>{const next=visibleCars[index+1];return !!next&&car.id!==next.id&&car.carType===next.carType&&car.serviceType===next.serviceType&&Number(car.cash)===Number(next.cash)&&Number(car.card)===Number(next.card)&&car.collectionSource===next.collectionSource&&Math.abs(Date.parse(car.occurredAt)-Date.parse(next.occurredAt))<=60000;}):[];
 return <section className="card space-y-3" dir={workerDirection(locale)} lang={locale} data-testid="today-operations-center">
  <button type="button" className="w-full flex items-center justify-between text-start gap-2"
   aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
   <span className={manager?"section-title compact-manager-heading mb-0":"section-title mb-0"}>{tt("ready.title")}</span>
   <span className="txt-muted">{open?tt("ready.hide"):tt("ready.show")}</span>
  </button>
  {summary&&<div className="space-y-3" data-testid="today-status-summary">
   <CollectionSummary cars={summary.cars} cash={summary.cash} card={summary.card} crew={summary.crew}
    locale={locale} carsLabel={tt("ready.todayTotal")} carsSelected={open}
    onCars={()=>setOpen(true)}/>
   {summary.truncated&&<p className="txt-warning text-xs" role="status">{tt("ready.countsLimited")}</p>}
  </div>}
  {summaryError&&<p className="txt-warning text-xs" role="status">{workerMessage(locale,summaryError,"error.cars")}</p>}
  {error&&<p className="txt-danger text-sm" role="alert">{workerMessage(locale,error,"ready.deliveryFailed")}</p>}
  {notice&&<p className="txt-cash text-sm" role="status">{workerMessage(locale,notice,"ready.savedReady")}</p>}
  {manager&&correctionTimeline.length>0&&<details className="rounded-xl border p-3"><summary className="cursor-pointer font-bold">سجل تعديلات اليوم ({correctionTimeline.length})</summary>{correctionTimeline.map(({car,change})=><div className="border-b py-2" key={change.id}><span className="text-sm">{car.carType} · {car.serviceType}</span><VehicleCorrectionNote changes={[change]} expanded/></div>)}</details>}
  {manager&&nearbyMatches.length>0&&<details className="rounded-xl border p-3"><summary className="cursor-pointer font-bold txt-warning">عمليات متشابهة خلال دقيقة ({nearbyMatches.length})</summary><p className="text-xs txt-muted">للمراجعة فقط؛ قد تكون سيارات مختلفة. لا يحذف النظام أي تسجيل تلقائيًا.</p>{nearbyMatches.map(car=><button key={car.id} type="button" className="btn-secondary w-full mt-1" onClick={()=>setDetail(car)}>{workerTime(car.occurredAt,locale)} · {car.carType} · {formatCurrency(Number(car.cash)+Number(car.card))}</button>)}</details>}
  {open&&<>
   {truncated&&<p className="txt-warning text-sm">{tt("ready.truncated")}</p>}

   {visibleCars.length===0?<p className="txt-muted text-sm">{tt("ready.statusMissing")}</p>:
    <div className="space-y-2">{visibleCars.map(car=>{
     const method:PaymentMethod=car.collectionSource==="oil_invoice"?"oil":Number(car.cash)>0&&Number(car.card)>0?"mixed":Number(car.card)>0?"card":"cash";
     const payLabel=tt(method==="oil"?"reg.oil":method==="mixed"?"reg.mixed":method==="card"?"reg.pos":"reg.cash");
     const payColor=method==="cash"?"var(--cash)":method==="card"?"var(--card)":method==="oil"?"#a3541f":"var(--tone-blue-fg)";
     const name=<><strong className="text-sm"><RegistrationOriginMark source={car.localOnly?(manager?"manager":"worker"):("registrationOrigin" in car?car.registrationOrigin:undefined)} locale={locale}/>{workerCarName(locale,car.carType)} · {workerServiceName(locale,car.serviceType)}</strong><span className="txt-muted text-xs" style={{whiteSpace:"nowrap"}}><bdi dir="ltr">{car.date.slice(5)} · {workerTime(car.occurredAt,locale)}</bdi></span></>;
     return <div key={car.id} className="modern-car-record rounded-xl border" data-collection-source={car.collectionSource==="oil_invoice"?"oil_invoice":"direct"} style={{borderColor:method==="oil"?"#e5b990":"var(--border)",background:method==="oil"?"#fff4e8":"var(--surface-2)",color:method==="oil"?"#713d1c":undefined,padding:"9px 10px"}}>
      <button type="button" className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 w-full text-start" data-testid={manager?"manager-car-details":"worker-car-details"} aria-label={manager?"تفاصيل السيارة":locale==="ar"?"تعديل العملية":locale==="en"?"Edit transaction":"Gyara rajista"} onClick={()=>setDetail(car)}>{name}</button>
      <div className="flex items-center gap-2 mt-1">
       <button type="button" onClick={()=>setDetail(car)} data-testid="car-payment-compact" data-method={method} className="flex items-center justify-between flex-1 min-w-0 gap-2 text-start" style={{color:payColor}}>
        <span className="flex items-center gap-1 font-bold text-sm"><span style={{display:"inline-block",width:32,height:28,flexShrink:0}}><PaymentIcon method={method}/></span>{payLabel}</span>
        <strong data-testid="car-total" dir="ltr" style={{fontSize:"1.15rem",fontWeight:850,color:method==="oil"?"#a3541f":"var(--text)",whiteSpace:"nowrap"}}>{formatCurrency(Number(car.cash)+Number(car.card))}</strong>
       </button>
       <details className="shrink-0" style={{position:"relative"}}>
        <summary className="cursor-pointer list-none flex items-center justify-center rounded-lg" style={{width:60,height:52,color:"var(--text-2)"}} aria-label={tt("ready.photoOptional")} title={tt("ready.photoOptional")} data-testid="car-photo-toggle">
         <CarPhotoThumbnail id={car.id} available={car.photoAvailable} localPhoto={car.photoDataUrl} fetchPhoto={call} label={tt("ready.photoOptional")} active={active} revision={car.photoRevision??refreshKey}/>
         <span className="sr-only">{tt("ready.photoOptional")}</span>
        </summary>
        <div className="rounded-xl border p-2 space-y-2" style={{position:"absolute",insetInlineEnd:0,top:"100%",zIndex:10,minWidth:190,background:"var(--surface)",borderColor:"var(--border)",boxShadow:"0 8px 24px #0002"}} data-testid="car-photo-options">
         {(car.photoAvailable||car.photoDataUrl)&&<button type="button" data-testid="view-full-car-photo" className="btn-secondary w-full" onClick={()=>void viewPhoto(car)}>{viewLabel}</button>}
         <label className="btn-secondary block text-center cursor-pointer">{tt("ready.capture")}<input type="file" className="sr-only" accept="image/*" capture="environment" disabled={car.localOnly||!!busy} onChange={e=>{const photo=e.currentTarget.files?.[0];if(photo)void upload(car,photo);e.currentTarget.value="";}}/></label>
         {preparedPhoto?.id===car.id?<button type="button" className="btn-secondary w-full" disabled={!!busy} onClick={()=>sharePhoto(car,preparedPhoto.file)}>{tt("ready.sharePhoto")}</button>:car.photoAvailable&&<button type="button" className="btn-secondary w-full" disabled={!!busy} onClick={()=>void preparePhoto(car)}>{tt("ready.preparePhoto")}</button>}
         {car.consent&&car.phone&&<button type="button" className="btn-secondary w-full" disabled={car.localOnly||!!busy} onClick={()=>share(car)}>{tt("ready.share")}</button>}
        </div>
       </details>
      </div>
      <VehicleCorrectionNote changes={car.corrections} locale={locale}/>
       {method==="mixed"&&<div className="flex flex-wrap gap-x-3 gap-y-1 text-xs txt-muted"><span>{tt("reg.cash")} <bdi>{formatCurrency(car.cash)}</bdi></span><span>{tt("reg.pos")} <bdi>{formatCurrency(car.card)}</bdi></span></div>}
     </div>;
    })}</div>}


  </>}
  {viewer&&<Modal title={viewLabel} dir={workerDirection(locale)} closeLabel={locale==="ar"?"إغلاق":locale==="en"?"Close":"Rufe"} onClose={closeViewer}><div data-testid="full-car-photo" style={{minHeight:100}}>{viewer.loading?<p role="status">{locale==="ar"?"جارٍ تحميل الصورة…":locale==="en"?"Loading photo…":"Ana loda hoto…"}</p>:viewer.error?<p role="alert">{tt("ready.imageError")}</p>:<img src={viewer.url} referrerPolicy="no-referrer" alt={viewLabel} style={{width:"100%",maxHeight:"75dvh",objectFit:"contain",borderRadius:12}} onError={()=>setViewer(v=>v?{...v,error:true}:null)}/>}</div></Modal>}
  {!manager&&detail&&token&&<WorkerVehicleCorrectionDialog car={detail} token={token} locale={locale} editable={!detail.localOnly&&!!detail.updatedAt&&openDates.includes(today)&&detail.date===today} onClose={()=>setDetail(null)} onSaved={async()=>{setDetail(null);++revision.current;await Promise.all([load(),loadSummary()]);window.dispatchEvent(new Event("carwash:data-changed"));}}/>}
   {manager&&detail&&<Modal title="تفاصيل عملية السيارة" onClose={()=>setDetail(null)}>
   <div className="space-y-3" dir="rtl">
    <div className="rounded-xl p-4 tone-emerald text-center">
     <span className="block text-sm"><RegistrationOriginMark source={detail.localOnly?"manager":detail.registrationOrigin} locale={locale}/>{workerCarName(locale,detail.carType)} · {workerServiceName(locale,detail.serviceType)}</span>
     <strong className="block text-2xl mt-1" dir="ltr">{formatCurrency(Number(detail.cash)+Number(detail.card))}</strong>
     <span className="block text-xs mt-1">{detail.date} · {workerTime(detail.occurredAt,locale)}</span>
    </div>
    <div className="rounded-xl border divide-y px-3" style={{borderColor:"var(--border)"}}>
     {Number(detail.cash)>0&&<div className="flex justify-between py-3"><span>نقد</span><strong dir="ltr">{formatCurrency(detail.cash)}</strong></div>}
     {Number(detail.card)>0&&<div className="flex justify-between py-3"><span>شبكة</span><strong dir="ltr">{formatCurrency(detail.card)}</strong></div>}
     {Number(detail.discount)>0&&<div className="flex justify-between py-3"><span>خصم</span><strong dir="ltr">{formatCurrency(detail.discount)}</strong></div>}
    </div>
    <VehicleCorrectionNote changes={detail.corrections} expanded/>
     <button type="button" className="btn-secondary w-full" data-testid="manager-correct-payment" disabled={detail.localOnly||!!busy} onClick={()=>{setCorrecting(detail.id);setDetail(null);}}>تصحيح طريقة الدفع</button>
    <button type="button" className="btn-secondary txt-danger w-full" data-testid="manager-delete-car-detail" disabled={detail.localOnly||!!busy||!!deleting} onClick={()=>{setDeleting(detail);setDetail(null);}}>حذف السيارة</button>
   </div>
  </Modal>}
  {manager&&correcting&&<PaymentCorrectionDialog entryId={correcting} onClose={()=>setCorrecting(null)} onSaved={async()=>{setCorrecting(null);++revision.current;await load();window.dispatchEvent(new Event("carwash:data-changed"));setNotice("تم تصحيح طريقة الدفع.");}}/>}
  {manager&&deleting&&<DeleteVehicleDialog entry={{id:deleting.id,car_type:deleting.carType,service_type:deleting.serviceType,cash_paid:deleting.cash,card_paid:deleting.card}} onClose={()=>setDeleting(null)} onSaved={async()=>{++revision.current;setCars(rows=>rows.filter(row=>row.id!==deleting.id));setDeleting(null);await Promise.all([load(),loadSummary()]);window.dispatchEvent(new Event("carwash:data-changed"));setNotice("تم حذف السيارة وتحديث الحسابات.");}}/>}
 </section>;
}
