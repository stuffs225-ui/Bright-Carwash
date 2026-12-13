"use client";
import {hasPendingManagerRegistrations} from "@/lib/workerOfflineQueue";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {supabase} from "@/lib/supabaseClient";
import {fetchAllRows} from "@/lib/fetchAll";
import {formatCurrency} from "@/lib/business";
import {settlementAttentionDays,settlementArchiveMonths} from "@/lib/daySettlementNavigation";
import {dayCloseChecks} from "@/lib/carwashCloseReadiness";
import {isCurrentDayRead} from "@/lib/carwashDayReadGuard";
import {CREW_PAYROLL_START,dayIsFinished,riyadhDayKey,calendarDayTotals,vehicleCrewWage} from "@/lib/carwashCalendarDay";
import {Modal} from "./Modal";
import {arabicDate} from "./ArabicDateField";
import {CollectionSummary} from "./CollectionSummary";
import {ArchivedVehicleDialog} from "./ArchivedVehicleDialog";
import {DeleteVehicleDialog} from "./DeleteVehicleDialog";
import {PaymentCorrectionDialog} from "./PaymentCorrectionDialog";
import {VehicleCorrectionNote} from "./VehicleCorrectionNote";
import type {VehicleCorrections} from "@/lib/vehicleCorrections";
import {RegistrationOriginMark} from "./RegistrationOriginMark";
import type {RegistrationOrigin} from "@/lib/registrationOrigin";
import {MetricCard} from "./MetricCard";
import {ArchiveMonthSummary} from "./ArchiveMonthSummary";
import type {Entry} from "@/lib/types";
import {oilInvoiceTotals,directCash} from "@/lib/oilInvoice";

type WorkerReport={business_date:string;actual_cash:number;actual_card:number;terminal_total:number;report_object_path:string;imageUrl:string;submitted_at:string};
type Day={business_date:string;status:"open"|"awaiting_owner"|"approved";approved_at:string|null;approved_by:string|null;historical_approved?:boolean;reported?:boolean};
type Device={device_id:string;sealed_at:string|null;last_seen_at:string};
type Settlement={business_date:string;recorded_cash:number;recorded_card:number;
 actual_cash:number;terminal_card:number;cash_difference:number;card_difference:number;
 cars:number;collective_tens:number;report_object_path:string|null;difference_reason:string|null;
 expected_cash?:number|null;cash_expenses?:number|null;cash_worker_payments?:number|null;cash_movements_net?:number|null};
function toMoney(v:number){return Math.round(v*100)/100;}
export function DaySettlementTab({canApproveVariance,active=true}:{canApproveVariance:boolean;active?:boolean}){
 const [now,setNow]=useState(new Date());
 const [days,setDays]=useState<Day[]>([]);
 const [selected,setSelected]=useState("");
 const [calendarMonth,setCalendarMonth]=useState(()=>riyadhDayKey(new Date()).slice(0,7));
 const [openedArchive,setOpenedArchive]=useState<string[]>([]);
 useEffect(()=>{if(selected)setCalendarMonth(selected.slice(0,7));},[selected]);
 const initialDeepLinkHandled=useRef(false);
 const detailsRef=useRef<HTMLDivElement>(null);
 const scrollToDayRef=useRef(false);
 const [dayDataReady,setDayDataReady]=useState(false);
 // Ignore previous-day responses when rapidly switching between settlements.
 const dayReadVersion=useRef(0);
 const selectedDateRef=useRef("");
 const [loadingDays,setLoadingDays]=useState(true);
 const [rows,setRows]=useState<Entry[]>([]);
 const [origins,setOrigins]=useState<Record<string,RegistrationOrigin>>({});
 const [vehicleCorrections,setVehicleCorrections]=useState<VehicleCorrections>({});
 const [photoMissing,setPhotoMissing]=useState<string[]|null>(null);
 const [lateDay,setLateDay]=useState<{date:string;open:boolean}|null>(null);
 const [deleting,setDeleting]=useState<Entry|null>(null);
 const [lateNotice,setLateNotice]=useState("");
 const [devices,setDevices]=useState<Device[]>([]);
 const [settlement,setSettlement]=useState<Settlement|null>(null);
 const [pendingDeliveries,setPendingDeliveries]=useState<number|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [detail,setDetail]=useState<Entry|null>(null);
 const [correcting,setCorrecting]=useState<string|null>(null);
 const [filter,setFilter]=useState<"all"|"cash"|"card"|"crew"|null>(null);
 const [syncConfirmed,setSyncConfirmed]=useState(false);
 const [cashActual,setCashActual]=useState("");
 const [posActual,setPosActual]=useState("");
 const [managerProof,setManagerProof]=useState<File|null>(null);
 const [workerReport,setWorkerReport]=useState<WorkerReport|null>(null);
 const reportForDay=workerReport?.business_date===selected?workerReport:null;
 const [reportCorrection,setReportCorrection]=useState(false);
 const [correctionsReady,setCorrectionsReady]=useState(false);
 const [corrections,setCorrections]=useState<Array<{id:string;version:number;reason:string;actual_cash:number;actual_card:number;terminal_total:number}>>([]);
 const [correctedCard,setCorrectedCard]=useState("");
 const [correctionReason,setCorrectionReason]=useState("");
 const correctionPending=useRef<Record<string,unknown>|null>(null);
 const [reason,setReason]=useState("");
 const [editing,setEditing]=useState<Entry|null>(null);
 const [editCash,setEditCash]=useState("");
 const [editCard,setEditCard]=useState("");
 const [editNotes,setEditNotes]=useState("");
 const current=days.find(d=>d.business_date===selected);
 const attentionDays=useMemo(()=>settlementAttentionDays(days),[days]);
 const archiveMonths=useMemo(()=>settlementArchiveMonths(days),[days]);
 const archivedCount=days.length-attentionDays.length;
 const totals=useMemo(()=>calendarDayTotals(rows),[rows]);
 const oil=useMemo(()=>oilInvoiceTotals(rows),[rows]);
 const cashDiff=cashActual.trim()?toMoney(Number(cashActual)-totals.cash):null;
 const cardDiff=posActual.trim()?toMoney(Number(posActual)-totals.card):null;
 const workerCardDiff=reportForDay?toMoney(Number(reportForDay.actual_card)-totals.card):null;
 const terminalWorkerDiff=reportForDay?toMoney(Number(reportForDay.terminal_total)-Number(reportForDay.actual_card)):null;
 const networkMismatch=cardDiff!==null&&cardDiff!==0||
  workerCardDiff!==null&&workerCardDiff!==0||terminalWorkerDiff!==null&&terminalWorkerDiff!==0;
 const cashMismatch=cashDiff!==null&&cashDiff!==0;
 const filtered=rows.filter(e=>filter==="all"||(filter==="crew"&&selected>=CREW_PAYROLL_START)||
  (filter==="cash"&&Number(e.cash_paid)>0)||(filter==="card"&&Number(e.card_paid)>0));
 const incomplete=devices.filter(d=>!d.sealed_at);
 const closeChecks=dayCloseChecks({
  dayFinished:dayIsFinished(selected,now),dataLoaded:dayDataReady,
  undelivered:pendingDeliveries,registeredDevices:devices.length,
  unsealedDevices:incomplete.length,actualCash:cashActual,
  actualNetwork:posActual,cashMismatch,
  cardMismatch:cardDiff!==null&&cardDiff!==0,differenceReason:reason
 }).filter(check=>check.id!=="delivered");
 const pendingCloseChecks=closeChecks.filter(c=>c.state!=="passed");
 const readyToClose=pendingCloseChecks.length===0&&syncConfirmed;

 const reloadDays=useCallback(async()=>{
  if(!navigator.onLine)return;
  let data:Day[];
  try{
   data=await fetchAllRows<Day>((from,to)=>supabase.from("carwash_days")
    .select("business_date,status,approved_at,approved_by,historical_approved")
    .order("business_date",{ascending:false}).range(from,to));
  }catch(e){
   setLoadingDays(false);
   setError("تعذر قراءة الأيام: "+(e instanceof Error?e.message:"خطأ الاتصال"));
   return;
  }
  const {data:{session}}=await supabase.auth.getSession();
  if(!session){setError("جلسة المدير غير متاحة");return;}
  const response=await fetch("/api/worker-links/day-report?list=1",{
   headers:{authorization:"Bearer "+session.access_token},cache:"no-store"
  });
  if(!response.ok){setError("تعذر قراءة حالات موازنة العمال");return;}
  const json=await response.json().catch(()=>({}));
  const reportDates=new Set<string>(Array.isArray(json.reportedDates)?json.reportedDates:[]);
  const list=data.map(day=>({...day,reported:reportDates.has(day.business_date)}));
  setLoadingDays(false);
  setDays(list);
  // Deep links select a day once; routine refreshes must not reopen a closed day.
  const requested=!initialDeepLinkHandled.current
   ?new URLSearchParams(window.location.search).get("day"):null;
  initialDeepLinkHandled.current=true;
  setSelected(old=>{
   if(requested&&list.some(d=>d.business_date===requested)){
    if(selectedDateRef.current!==requested){
     selectedDateRef.current=requested;
     dayReadVersion.current++;
    }
    scrollToDayRef.current=true;
    return requested;
   }
   if(old&&list.some(d=>d.business_date===old))return old;
   return "";
  });
 },[]);

 const reloadDay=useCallback(async()=>{
  if(reportCorrection)return;
  if(!selected||!navigator.onLine)return;
  const requestedDay=selected;
  const version=++dayReadVersion.current;
  const stillSelected=()=>isCurrentDayRead(requestedDay,version,selectedDateRef.current,dayReadVersion.current);
  try{
   const [loaded,deviceList,proof]=await Promise.all([
    fetchAllRows<Entry>((from,to)=>supabase.from("entries").select("*")
     .eq("business_date",selected).is("deleted_at",null)
     .order("occurred_at",{ascending:false}).range(from,to)),
    supabase.from("carwash_day_devices").select("device_id,sealed_at,last_seen_at")
     .eq("business_date",selected),
    supabase.from("carwash_day_settlements").select("*")
     .eq("business_date",selected).maybeSingle(),
   ]);
   if(!stillSelected())return;
   if(deviceList.error||proof.error)throw deviceList.error||proof.error;
   setRows(loaded);setDevices((deviceList.data||[]) as Device[]);
   setSettlement((proof.data as Settlement)||null);
   const {data:{session}}=await supabase.auth.getSession();
   if(!session)throw Error("جلسة المدير غير متاحة");
   // The selected day must include the verified correction history before approval.
   const sourceResponse=await fetch("/api/worker-links/active",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+session.access_token},body:JSON.stringify({op:"registration_sources",day:requestedDay}),cache:"no-store"});
   if(!stillSelected())return;
   if(!sourceResponse.ok)throw Error("تعذر قراءة تعديلات السيارات");
   const sourceData=await sourceResponse.json();
   if(!stillSelected())return;
   if(sourceData.ok!==true||!sourceData.corrections||typeof sourceData.corrections!=="object")throw Error("سجل تعديلات السيارات غير مكتمل");
   setOrigins(sourceData.sources||{});setVehicleCorrections(sourceData.corrections);setPhotoMissing(Array.isArray(sourceData.photoMissing)&&!sourceData.photoCoverageLimited?sourceData.photoMissing:null);
   const summaryResponse=await fetch("/api/worker-links/summary",{
    method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+session.access_token},
    body:"{}",cache:"no-store"
   }).catch(()=>null);
   if(!stillSelected())return;
   if(summaryResponse?.ok){
    const summaryJson=await summaryResponse.json().catch(()=>({}));
    const pending=(Array.isArray(summaryJson.days)?summaryJson.days:[])
     .find((d:{date:string})=>d.date===selected)?.undelivered;
    setPendingDeliveries(typeof pending==="number"?pending:null);
   }
   const response=await fetch("/api/worker-links/day-report?date="+encodeURIComponent(selected),{headers:{authorization:"Bearer "+session.access_token},cache:"no-store"});
   const json=await response.json().catch(()=>({}));
   if(!stillSelected())return;
   if(!response.ok)throw Error(json.error||"تعذر تحميل تقرير العامل");
   setWorkerReport(json.report||null);setCorrections(json.corrections||[]);setCorrectionsReady(json.correctionsReady===true);
   setDayDataReady(true);
   if(json.report){
    setPosActual(old=>old||String(json.report.terminal_total));
   }
   setError("");
  }catch(e){
   if(stillSelected()){
    setDayDataReady(false);
    setError("تعذر استكمال معلومات اليوم: "+(e instanceof Error?e.message:"خطأ اتصال"));
   }
  }
 },[selected,reportCorrection,current?.status]);

 function selectDay(date:string){
  if(busy||reportCorrection||lateDay||deleting)return;
  if(selected===date){
   detailsRef.current?.scrollIntoView({behavior:"smooth",block:"start"});
   return;
  }
  scrollToDayRef.current=true;
  selectedDateRef.current=date;dayReadVersion.current++;
  setDayDataReady(false);
  setRows([]);setOrigins({});setVehicleCorrections({});setPhotoMissing(null);setDevices([]);
  setSettlement(null);setPendingDeliveries(null);
  setSelected(date);setWorkerReport(null);setManagerProof(null);setLateNotice("");
  setCashActual("");setPosActual("");setReason("");setError("");setDetail(null);
 }
 useEffect(()=>{
  if(!selected||!scrollToDayRef.current)return;
  scrollToDayRef.current=false;
  const frame=window.requestAnimationFrame(()=>{
   detailsRef.current?.scrollIntoView({behavior:"smooth",block:"start"});
  });
  return()=>window.cancelAnimationFrame(frame);
 },[selected]);

 useEffect(()=>{setPendingDeliveries(null);setSyncConfirmed(false);},[selected]);
 useEffect(()=>{void reloadDays();},[reloadDays]);
 useEffect(()=>{void reloadDay();},[reloadDay]);
 useEffect(()=>{
  const onDelivery=()=>{if(selected)void reloadDay();};
  const onChange=()=>{setSyncConfirmed(false);void reloadDays();onDelivery();};
  window.addEventListener("carwash:delivery-saved",onDelivery);
  window.addEventListener("carwash:data-changed",onChange);
  return()=>{
   window.removeEventListener("carwash:delivery-saved",onDelivery);
   window.removeEventListener("carwash:data-changed",onChange);
  };
 },[reloadDay,reloadDays,selected]);
 useEffect(()=>{
  if(!active)return;
  const datesTimer=setInterval(()=>{
   if(!document.hidden){setNow(new Date());void reloadDays();}
  },20000);
  const detailTimer=setInterval(()=>{if(!document.hidden)void reloadDay();},12000);
  return()=>{clearInterval(datesTimer);clearInterval(detailTimer);};
 },[active,reloadDay,reloadDays]);


 async function saveReportCorrection(){
  if(busy||!reportForDay)return;
  setBusy(true);setError("");
  try{
   const {data:{session}}=await supabase.auth.getSession();
   if(!session)throw Error("جلسة المدير غير متاحة");
   const payload=correctionPending.current||{date:selected,cash:Number(reportForDay.actual_cash),card:Number(correctedCard),terminal:Number(reportForDay.terminal_total),reason:correctionReason,requestId:crypto.randomUUID()};
   correctionPending.current=payload;
   const r=await fetch("/api/worker-links/day-report",{method:"PATCH",headers:{"content-type":"application/json",authorization:"Bearer "+session.access_token},body:JSON.stringify(payload)});
   if(!r.ok){if(r.status<500)correctionPending.current=null;throw Error("لم يتأكد حفظ التصحيح؛ تحقق من القيم وأعد المحاولة بنفس الزر.");}
   correctionPending.current=null;setReportCorrection(false);setCorrectionReason("");
  }catch(e){setError(e instanceof Error?e.message:"تعذر التصحيح");}
  finally{setBusy(false);}
 }
 async function closeDay(){
  if(!current||current.status!=="open"||!dayIsFinished(selected,now)||busy)return;
  try{const {data:{session}}=await supabase.auth.getSession();if(!session||await hasPendingManagerRegistrations(session.user.id,selected)){setError("لا يمكن اعتماد اليوم حتى تكتمل التسجيلات المحفوظة.");return;}}catch{setError("تعذر التحقق من اكتمال التسجيلات. حاول مرة أخرى.");return;}
  if(!syncConfirmed){setError("أكّد اكتمال المزامنة على جهاز العامل أولًا.");return;}
  if(incomplete.length){setError("لا يمكن اعتماد اليوم قبل مزامنة جميع الأجهزة المسجلة وإغلاقها.");return;}
  const actual=Number(cashActual),network=Number(posActual);
  if(!cashActual.trim()||!posActual.trim()||
    !Number.isFinite(actual)||!Number.isFinite(network)||actual<0||network<0||
    toMoney(actual)!==actual||toMoney(network)!==network){
   setError("أدخل تحصيل السيارات النقدي الفعلي وإجمالي جهاز الشبكة بأرقام صحيحة.");return;
  }
  if((cashDiff!==0||cardDiff!==0)&&reason.trim().length<5){
   setError("اكتب سبب فرق الموازنة.");return;
  }
  setBusy(true);setError("");
  try{
   let path=managerProof?null:reportForDay?.report_object_path||null;
   if(managerProof){
    if(!["image/jpeg","image/png","image/webp","application/pdf"].includes(managerProof.type)
     ||managerProof.size<=0||managerProof.size>10*1024*1024)
     throw Error("المرفق يجب أن يكون صورة أو PDF بحجم أقل من 10MB.");
    const ext=managerProof.type==="application/pdf"?"pdf":
     managerProof.type==="image/png"?"png":managerProof.type==="image/webp"?"webp":"jpg";
    path="day/"+selected+"/"+crypto.randomUUID()+"."+ext;
    const {error:uploadError}=await supabase.storage.from("carwash-pos-evidence")
     .upload(path,managerProof,{contentType:managerProof.type,upsert:false});
    if(uploadError)throw Error("تعذر رفع الصورة: "+uploadError.message);
   }
   const {data,error}=await supabase.rpc("carwash_manager_close_day",{
    p_date:selected,p_actual_cash:actual,p_terminal_card:network,
    p_photo_path:path,p_reason:reason.trim()||null
   });
   if(error)throw Error(error.message);
   if(data!=="approved")throw Error("لم يتأكد إقفال اليوم");
   setManagerProof(null);setCashActual("");setPosActual("");setReason("");
   // Closing the day invalidates any in-flight detail or device read.
   selectedDateRef.current="";dayReadVersion.current++;
   setDayDataReady(false);setRows([]);setDevices([]);
   setSelected("");window.dispatchEvent(new Event("carwash:data-changed"));
   await reloadDays();
  }catch(e){setError(e instanceof Error?e.message:"فشل اعتماد الموازنة.");}
  finally{setBusy(false);}
 }
 async function managerApproveDifference(){
  if(!canApproveVariance||current?.status!=="awaiting_owner")return;
  try{const {data:{session}}=await supabase.auth.getSession();if(!session||await hasPendingManagerRegistrations(session.user.id,selected)){setError("لا يمكن اعتماد اليوم حتى تكتمل التسجيلات المحفوظة.");return;}}catch{setError("تعذر التحقق من اكتمال التسجيلات. حاول مرة أخرى.");return;}
  if(!confirm("اعتماد المدير فرق يوم "+selected+"؟"))return;
  setBusy(true);
  const {error}=await supabase.rpc("approve_carwash_day_difference",{p_date:selected});
  setBusy(false);
  if(error){setError(error.message);return;}
  alert("اعتمد المدير اليوم المحدد، وبقيت بقية الأيام غير المعتمدة ظاهرة للعامل.");
  await reloadDays();await reloadDay();
 }
 async function correct(){
  if(!editing||current?.status!=="open")return;
  const c=Number(editCash),p=Number(editCard);
  if(!Number.isFinite(c)||!Number.isFinite(p)||c<0||p<0||c+p<=0){
   setError("المبلغ المصحح غير صحيح.");return;
  }
  setBusy(true);
  const {error}=await supabase.from("entries").update({
   cash_paid:c,card_paid:p,notes:editNotes,
  }).eq("id",editing.id).eq("business_date",selected);
  setBusy(false);
  if(error){setError("تعذر التصحيح: "+error.message);return;}
  setEditing(null);void reloadDay();
 }
 function startEdit(entry:Entry){
  setEditing(entry);setEditCash(String(entry.cash_paid));
  setEditCard(String(entry.card_paid));setEditNotes(entry.notes||"");
 }

 return <div className="space-y-4" dir="rtl">
  <section className="card">
   <div className="flex items-center justify-between gap-3">
    <h2 className="section-title mb-0">الموازنة اليومية</h2>
    <span className="txt-muted text-sm" dir="ltr">{riyadhDayKey(now)}</span>
   </div>
  </section>
  <section className="card space-y-3" data-testid="settlement-attention">
   <div className="flex items-center justify-between gap-2">
    <h3 className="section-title mb-0">أيام بحاجة للاعتماد</h3>
    <span className="txt-muted text-sm">{attentionDays.length} يوم</span>
   </div>
   <div className="flex flex-wrap gap-3 text-xs">
    <span>بانتظار الاعتماد: <strong>{attentionDays.filter(d=>d.status==="awaiting_owner"||d.reported).length}</strong></span>
    <span>غير معتمد: <strong>{attentionDays.filter(d=>d.status==="open"&&!d.reported).length}</strong></span>
   </div>
   {loadingDays?<p className="txt-muted text-sm">جارٍ تحميل الأيام...</p>:
    attentionDays.length===0?<p className="txt-cash text-sm">لا توجد أيام معلقة للاعتماد.</p>:
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
     {attentionDays.map(d=><button type="button" key={d.business_date}
      data-testid="settlement-attention-day"
      className={selected===d.business_date?"btn-primary text-right p-3":"btn-secondary text-right p-3"}
      aria-pressed={selected===d.business_date}
      style={d.reported||d.status==="awaiting_owner"?{borderColor:"#c27c14",borderWidth:2}:undefined}
      disabled={busy||reportCorrection} onClick={()=>selectDay(d.business_date)}>
      <span className="flex justify-between items-center gap-2">
       <strong>{arabicDate(d.business_date)}</strong>
       <span className="text-xs">{d.reported||d.status==="awaiting_owner"?"⏳ بانتظار الاعتماد":"غير معتمد"}</span>
      </span>
     </button>)}
    </div>}
  </section>
  {current&&<div ref={detailsRef} id="settlement-selected-day" className="space-y-4 scroll-mt-20" data-testid="settlement-selected-details">
   <section className="card">
    <h3 className="section-title">حسابات {selected}</h3>
     {dayIsFinished(selected,now)&&canApproveVariance&&<button type="button" className="btn-primary w-full mb-3" data-testid="add-archived-vehicle" disabled={busy||!!reportCorrection} onClick={()=>{setLateNotice("");setLateDay({date:selected,open:current.status==="open"});}}>+ إضافة سيارة لهذا اليوم</button>}
     {lateNotice&&<p role="status" className="txt-cash text-sm">{lateNotice}</p>}
    <CollectionSummary cars={totals.cars} cash={totals.cash} card={totals.card} crew={totals.collectiveTens}
     onCars={()=>setFilter("all")} onTotal={()=>setFilter("all")} onCash={()=>setFilter("cash")}
     onCard={()=>setFilter("card")} onCrew={()=>setFilter("crew")}
     cashDifference={cashMismatch} cardDifference={networkMismatch}/>
     {oil.cars>0&&<div className="mt-3 rounded-xl border p-3 space-y-2" data-testid="oil-day-breakdown" style={{background:"#fff4e8",borderColor:"#e5b990",color:"#713d1c"}}><h4 className="font-bold">تفصيل مصادر النقد</h4><div className="flex justify-between"><span>نقد من العملاء</span><strong>{formatCurrency(directCash(totals.cash,oil.cash))}</strong></div><div className="flex justify-between"><span>فاتورة الزيت · {oil.cars} سيارة</span><strong>{formatCurrency(oil.cash)}</strong></div><div className="flex justify-between border-t pt-2"><span>إجمالي النقد (شامل الزيت)</span><strong>{formatCurrency(totals.cash)}</strong></div>{selected>=CREW_PAYROLL_START&&<div className="flex justify-between text-sm"><span>مستحقات الفريق عن سيارات الزيت</span><strong>{formatCurrency(oil.cars*10)}</strong></div>}<p className="txt-muted text-xs">فاتورة الزيت جزء من النقد وليست إيرادًا إضافيًا.</p></div>}
     {selected>=CREW_PAYROLL_START&&<p className="txt-muted text-sm mt-3">صرف المستحقات من صفحة العمال ← أجور الفريق.</p>}
    <details className="mt-3 border rounded-xl p-3" style={{borderColor:"var(--border)"}}>
     <summary className="cursor-pointer font-semibold">العمليات ({rows.length}){rows.some(e=>vehicleCorrections[e.id]?.length)&&<small className="ms-2 txt-muted">· {rows.filter(e=>vehicleCorrections[e.id]?.length).length} معدلة</small>}</summary>
     <div className="mt-3 space-y-2">{rows.map(e=>
      <div key={e.id} className="flex items-center gap-2 border-b py-2" style={e.collection_source==="oil_invoice"?{background:"#fff4e8",borderColor:"#e5b990",borderRadius:10,paddingInline:8}:undefined}>
       <button type="button" className="flex-1 min-w-0 flex justify-between text-start items-center gap-2 py-2 link-inline" onClick={()=>setDetail(e)}>
        <span><RegistrationOriginMark source={origins[e.id]}/>{e.car_type} · {e.service_type}{e.collection_source==="oil_invoice"&&<small className="block font-bold" style={{color:"#a3541f"}}>فاتورة الزيت</small>}<VehicleCorrectionNote changes={vehicleCorrections[e.id]}/></span><strong>{formatCurrency(Number(e.cash_paid)+Number(e.card_paid))}</strong>
       </button>
      </div>)}</div>
    </details>
   </section>
   {current.status==="open"?(dayIsFinished(selected,now)?
    <section className="card space-y-4">
     <h3 className="section-title">اعتماد يوم {selected}</h3>
     {photoMissing===null?<p className="text-xs txt-muted">حالة مرفقات الصور غير مؤكدة.</p>:photoMissing.length>0?<details className="rounded-xl border p-3" open><summary className="font-bold txt-warning cursor-pointer">⚠ {photoMissing.length} تسجيل بلا صورة مرتبطة</summary><p className="text-xs txt-muted">راجع الصور قبل الاعتماد. قد تشمل عمليات قديمة لم يكن التصوير فيها إلزاميًا. هذا تنبيه للمراجعة وليس فرقًا ماليًا.</p>{rows.filter(row=>photoMissing.includes(row.id)).map(row=><button type="button" key={row.id} className="btn-secondary w-full mt-1" onClick={()=>setDetail(row)}>{row.car_type} · {row.service_type} · {formatCurrency(Number(row.cash_paid)+Number(row.card_paid))}</button>)}</details>:null}
     {devices.length>0&&<details className="rounded-xl border p-3"><summary className="font-bold cursor-pointer">الأجهزة المسجلة ({devices.length})</summary>{devices.map((device,index)=><div className="border-b py-2 text-xs" key={device.device_id}><strong>جهاز {index+1} — {device.sealed_at?"أكد الإغلاق":"لم يؤكد الإغلاق"}</strong><p>آخر ظهور مسجل: {device.last_seen_at?new Date(device.last_seen_at).toLocaleString("ar-SA-u-ca-gregory-nu-latn",{timeZone:"Asia/Riyadh"}):"غير معروف"}</p>{device.sealed_at&&<p>وقت تأكيد الإغلاق: {new Date(device.sealed_at).toLocaleString("ar-SA-u-ca-gregory-nu-latn",{timeZone:"Asia/Riyadh"})}</p>}</div>)}<p className="text-xs txt-muted">آخر ظهور لا يعني مزامنة كل العمليات؛ تحقق من الأجهزة المستخدمة.</p></details>}
     {rows.some(e=>vehicleCorrections[e.id]?.length)&&<details className="rounded-xl border p-3" data-testid="settlement-corrected-vehicles" open><summary className="cursor-pointer font-bold text-sm">عمليات معدلة ({rows.filter(e=>vehicleCorrections[e.id]?.length).length})</summary>{rows.filter(e=>vehicleCorrections[e.id]?.length).map(e=><div className="border-t py-2 mt-1" key={e.id}><span className="text-sm">{e.car_type} · {e.service_type}</span><VehicleCorrectionNote changes={vehicleCorrections[e.id]} expanded/></div>)}</details>}
     <div className="rounded-xl border p-3 space-y-2" style={{borderColor:"var(--border)"}}
      data-testid="day-close-checklist">
      <div className="flex items-center justify-between gap-2">
       <strong className="text-sm">فحص جاهزية الإقفال</strong>
       <span className={readyToClose?"txt-cash text-xs":"txt-warning text-xs"}>
        {closeChecks.length-pendingCloseChecks.length+(syncConfirmed?1:0)} / {closeChecks.length+1} مكتمل
       </span>
      </div>
      {readyToClose?<p className="text-sm txt-cash">✓ اكتملت فحوص الواجهة؛ سيعيد الخادم التحقق عند الاعتماد.</p>:
       pendingCloseChecks.filter(check=>check.id==="devices").map(check=><p key={check.id} className="text-xs txt-warning">
        {check.state==="checking"?"⏳":"⚠️"} {check.label}: {check.message}
       </p>)}
      <details>
       <summary className="cursor-pointer txt-muted text-xs">عرض جميع شروط الإقفال</summary>
       <div className="mt-2 space-y-2">{closeChecks.map(check=>
        <p key={check.id} className="text-xs">
         {check.state==="passed"?"✓":check.state==="checking"?"⏳":"⚠️"} {check.label}
        </p>)}</div>
      </details>
     </div>
     <div className="grid grid-cols-2 gap-2 text-sm">
      <div className="rounded-xl border p-3">تحصيل السيارات نقدًا حسب التسجيل <strong className="block">{formatCurrency(totals.cash)}</strong></div>
      <div className="rounded-xl border p-3">المحصّل عبر الشبكة <strong className="block">{formatCurrency(totals.card)}</strong></div>
     </div>
      <p className="txt-muted text-xs">المطابقة تخصّ تحصيل السيارات فقط. سجّل المصروفات من صفحة المصروفات والأجور من صفحة العمال.</p>
     <label className="flex items-start gap-2 rounded-xl border p-3 text-sm">
      <input type="checkbox" className="mt-1" checked={syncConfirmed} onChange={e=>setSyncConfirmed(e.target.checked)}/>
      <span>تأكدت من اكتمال المزامنة على جوال العامل والأجهزة المستخدمة في هذا اليوم.</span>
     </label>
     <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <label className="form-label">تحصيل السيارات نقدًا فعليًا (ر.س)
       <input type="number" inputMode="decimal" min="0" step=".01" value={cashActual}
        className={cashMismatch?"border-2 border-red-600":""}
        onChange={e=>setCashActual(e.target.value)}/>
      </label>
      <label className="form-label">إجمالي جهاز الشبكة (ر.س)
       <input type="number" inputMode="decimal" min="0" step=".01" value={posActual}
        className={cardDiff!==null&&cardDiff!==0?"border-2 border-red-600":""}
        onChange={e=>setPosActual(e.target.value)}/>
      </label>
     </div>
     <div className="modern-reconcile" data-testid="modern-reconciliation">
      <table><thead><tr><th>الدفع</th><th>المسجل</th><th>الفعلي</th><th>الفرق</th></tr></thead><tbody>
       {[{label:"نقد",recorded:totals.cash,actual:cashActual,diff:cashDiff},{label:"شبكة",recorded:totals.card,actual:posActual,diff:cardDiff}].map(r=><tr key={r.label}><th>{r.label}</th><td>{formatCurrency(r.recorded)}</td><td>{r.actual.trim()&&Number.isFinite(Number(r.actual))?formatCurrency(Number(r.actual)):"—"}</td><td data-mismatch={r.diff!==null&&r.diff!==0}>{r.diff===null?"—":formatCurrency(r.diff)}</td></tr>)}
      </tbody></table>
     </div>
     <div className="grid grid-cols-2 gap-3 text-sm sr-only">
      <div className={cashDiff!==null&&cashDiff!==0?"rounded-xl border-2 border-red-600 p-3":"rounded-xl border p-3"}>
       <span className="block txt-muted">فرق النقد</span>
       <strong>{cashDiff===null?"—":formatCurrency(cashDiff)}</strong>
      </div>
      <div className={cardDiff!==null&&cardDiff!==0?"rounded-xl border-2 border-red-600 p-3":"rounded-xl border p-3"}>
       <span className="block txt-muted">فرق الشبكة</span>
       <strong>{cardDiff===null?"—":formatCurrency(cardDiff)}</strong>
      </div>
     </div>
     {(cashDiff!==null&&cashDiff!==0||cardDiff!==null&&cardDiff!==0)&&<>
      <button type="button" className="btn-secondary w-full text-sm"
       onClick={()=>{
        setFilter(cashMismatch?"cash":"card");
       }}>عرض تسجيلات السيارات لمراجعة الفرق</button>
      <label className="form-label">سبب فرق الموازنة
       <textarea rows={2} value={reason} onChange={e=>setReason(e.target.value)}/>
      </label></>}
     {reportForDay&&<section className="rounded-xl border p-3 space-y-2"><h4 className="font-bold text-sm">مصادر مطابقة الشبكة</h4>{[{name:"التسجيلات",value:totals.card},{name:"إفادة العامل",value:Number(reportForDay.actual_card)},{name:"إجمالي جهاز الشبكة في تقرير العامل",value:Number(reportForDay.terminal_total)}].map(x=><div key={x.name} className="flex justify-between gap-2 text-sm"><span>{x.name}</span><strong>{formatCurrency(x.value)}</strong></div>)}<p className="text-sm">فرق إفادة العامل عن التسجيلات: <strong>{workerCardDiff===null?"—":formatCurrency(workerCardDiff)}</strong></p><p className="text-sm">فرق الجهاز عن إفادة العامل: <strong>{terminalWorkerDiff===null?"—":formatCurrency(terminalWorkerDiff)}</strong></p><p className="text-xs txt-muted">هذه مقارنة للتحصيل فقط ولا تتضمن مصروفات أو رسوم البنك.</p></section>}
     <details className="rounded-xl border p-3">
      <summary className="cursor-pointer text-sm">إرفاق تقرير الشبكة (اختياري){managerProof&&" · تم الاختيار"}</summary>
      <input className="mt-2" aria-label="صورة تقرير الشبكة" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"
       onChange={e=>setManagerProof(e.currentTarget.files?.[0]||null)}/>
     </details>
     <button type="button" className="btn-primary w-full py-3"
      disabled={busy||reportCorrection||!readyToClose} onClick={()=>void closeDay()}>
      {busy?"جارٍ الاعتماد":"اعتماد وإقفال اليوم"}
     </button>
     {reportForDay&&<details className="border rounded-xl p-3" style={{borderColor:"var(--border)"}}>
      <summary className="cursor-pointer font-bold">تقرير العامل</summary>
      <p className="mt-2">الكاش: {formatCurrency(Number(reportForDay.actual_cash))} · الشبكة: {formatCurrency(Number(reportForDay.actual_card))}</p>
      <a href={reportForDay.imageUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary block text-center mt-2">عرض صورة التقرير</a>
      {correctionsReady&&!reportCorrection&&<button type="button" className="btn-secondary w-full mt-2"
       onClick={()=>{setCorrectedCard(String(reportForDay.actual_card));setReportCorrection(true);}}>تصحيح تقرير العامل</button>}
      {reportCorrection&&<div className="space-y-2 mt-3">
       <label className="form-label">الشبكة المصححة<input type="number" min="0" step=".01" value={correctedCard} onChange={e=>setCorrectedCard(e.target.value)}/></label>
       <label className="form-label">سبب التصحيح<textarea value={correctionReason} onChange={e=>setCorrectionReason(e.target.value)}/></label>
       <button className="btn-primary" type="button" disabled={busy||correctionReason.trim().length<5} onClick={()=>void saveReportCorrection()}>حفظ التصحيح</button>
       <button className="btn-secondary" type="button" onClick={()=>setReportCorrection(false)}>إلغاء</button>
      </div>}
      {corrections.map(c=><p key={c.id} className="text-xs txt-muted mt-2">تصحيح {c.version}: {c.reason}</p>)}
     </details>}
    </section>:<section className="card"><p className="txt-muted">يوم {selected} لم ينتهِ بعد. يمكن مراجعته ولكن لا يعتمد قبل 12 صباحًا بتوقيت الرياض.</p></section>):
    <section className="card space-y-3">
     <h3 className="section-title">{current.status==="approved"?"أرشيف اليوم المعتمد":"بانتظار الاعتماد — مراجعة الفرق المالي"}</h3>
     {reportForDay&&<div className="space-y-2"><p>الشبكة حسب العامل: {formatCurrency(Number(reportForDay.actual_card))}</p><a className="btn-secondary block text-center" href={reportForDay.imageUrl} target="_blank" rel="noopener noreferrer">عرض صورة موازنة العامل</a></div>}
     {current.historical_approved&&<p className="txt-muted text-sm">اعتماد تاريخي حسب السجلات المرحّلة.</p>}
     {settlement?<><p>المحصّل نقدًا: {formatCurrency(settlement.recorded_cash)} · النقد المؤكّد عند الاعتماد: {formatCurrency(settlement.actual_cash)}</p>
      <p>المحصّل عبر الشبكة: {formatCurrency(settlement.recorded_card)} · إجمالي جهاز الشبكة: {formatCurrency(settlement.terminal_card)}</p>
      {settlement.expected_cash!=null&&Number(settlement.expected_cash)!==Number(settlement.recorded_cash)&&
       <p className="txt-muted text-sm">هذه الموازنة مؤرشفة بحسبة الصندوق السابقة. النقد المتوقع وقت الاعتماد {formatCurrency(settlement.expected_cash)}.</p>}
      <p>فرق النقد: {formatCurrency(settlement.cash_difference)} · فرق الشبكة: {formatCurrency(settlement.card_difference)}</p>
      {settlement.difference_reason&&<p>سبب الفرق: {settlement.difference_reason}</p>}
</>:null}
     {current.status==="awaiting_owner"&&canApproveVariance&&
      <button className="btn-primary w-full" type="button" disabled={busy} onClick={()=>void managerApproveDifference()}>اعتماد فرق اليوم كمدير</button>}
    </section>}
  </div>}
  <section className="card space-y-3" aria-label="تقويم الموازنات">
   <div className="modern-section-head"><h3 className="subsection-title mb-0">تقويم الموازنات</h3><input aria-label="شهر التقويم" type="month" value={calendarMonth} max={riyadhDayKey(now).slice(0,7)} onChange={e=>{if(/^\d{4}-\d{2}$/.test(e.target.value))setCalendarMonth(e.target.value)}} className="max-w-40"/></div>
   <p className="txt-muted text-xs">✓ معتمد · ! بانتظار الاعتماد · ○ غير معتمد · — لا يوجد سجل</p>
   <div className="modern-calendar" dir="rtl">
    {["أحد","اثن","ثلا","أرب","خمي","جمع","سبت"].map(d=><span className="modern-weekday" key={d}>{d}</span>)}
    {Array.from({length:new Date(calendarMonth+"-01T12:00:00Z").getUTCDay()},(_,i)=><span key={"blank"+i}/>)}
    {Array.from({length:new Date(Date.UTC(Number(calendarMonth.slice(0,4)),Number(calendarMonth.slice(5,7)),0)).getUTCDate()},(_,i)=>{
    const date=calendarMonth+"-"+String(i+1).padStart(2,"0"),d=days.find(x=>x.business_date===date);
    return <button type="button" key={date} data-status={d?.status==="open"&&d.reported?"awaiting_owner":d?.status||"missing"} aria-pressed={selected===date} aria-label={date+" "+(d?.status==="approved"?"معتمد":d?.status==="awaiting_owner"||d?.reported?"بانتظار الاعتماد":d?"غير معتمد":"لا يوجد سجل")} disabled={!d||busy||!!reportCorrection} onClick={()=>selectDay(date)}>{i+1}<small>{d?.status==="approved"?"✓":d?.status==="awaiting_owner"||d?.reported?"!":d?"○":"—"}</small></button>;
   })}</div>
  </section>
  <section className="card" data-testid="settlement-archive">
   <details>
    <summary className="cursor-pointer flex flex-wrap items-center justify-between gap-3 py-1">
     <span className="font-bold">الأيام المعتمدة — الأرشيف</span>
     <span className="txt-muted text-sm">{archivedCount} يوم · {archiveMonths.length} شهر</span>
    </summary>
    <div className="mt-4 space-y-3">
     {archiveMonths.length===0?<p className="txt-muted text-sm">لا توجد أيام معتمدة في الأرشيف.</p>:
      archiveMonths.map(month=><details key={month.month} className="rounded-xl border p-3"
       data-testid="settlement-archive-month" onToggle={e=>{const open=e.currentTarget.open;setOpenedArchive(old=>open?(old.includes(month.month)?old:[...old,month.month]):old.filter(x=>x!==month.month));}} style={{borderColor:"var(--border)"}}>
       <summary className="cursor-pointer flex flex-wrap justify-between items-center gap-2 font-semibold">
        <span>{month.label}</span>
        <span className="txt-muted text-sm">{month.days.length} يوم</span>
       </summary>
       {openedArchive.includes(month.month)&&<ArchiveMonthSummary month={month.month} approvedDays={month.days.map(d=>d.business_date)}/>}
       <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3 modern-archive-grid">
        {month.days.map(day=><button type="button" key={day.business_date}
         className={selected===day.business_date?"btn-primary text-right p-3":"btn-secondary text-right p-3"}
         data-testid="settlement-archive-day"
         aria-pressed={selected===day.business_date}
         disabled={busy||reportCorrection} onClick={()=>selectDay(day.business_date)}>
         <span className="flex items-center justify-between gap-2">
          <span>{arabicDate(day.business_date)}</span>
          <span className="text-xs">✓ معتمد</span>
         </span>
        </button>)}
       </div>
      </details>)}
    </div>
   </details>
  </section>
  {lateDay&&<ArchivedVehicleDialog day={lateDay.date} openDay={lateDay.open} onClose={()=>setLateDay(null)} onSaved={async receipt=>{await reloadDay();window.dispatchEvent(new Event("carwash:data-changed"));setLateDay(null);setLateNotice("تم حفظ السيارة في يوم "+receipt.day+" الساعة 11:59 مساءً."+ (lateDay.open?" اليوم باقٍ مفتوحًا للمراجعة والاعتماد.":(receipt.month_reapproved?" تم تحديث الشهر المعتمد وإصدار نسخة جديدة.":" تم تحديث الحسابات دون تغيير حالة الاعتماد.")+" فرق مستحقات الفريق "+formatCurrency(receipt.crew_delta)+"."));}}/>}
  {error&&<div className="card"><p role="alert" className="txt-danger">{error}</p></div>}
  {filter&&<Modal title="تفاصيل القيود اليومية" onClose={()=>setFilter(null)}>
   {filtered.length===0&&<p className="txt-muted">لا توجد عمليات مطابقة لهذا العرض.</p>}
   {filtered.map(e=><div key={e.id} className="flex items-center gap-2 border-b py-2" style={e.collection_source==="oil_invoice"?{background:"#fff4e8",borderColor:"#e5b990",borderRadius:10,paddingInline:8}:undefined}>
    <button type="button" className="flex-1 min-w-0 text-start" onClick={()=>{setFilter(null);setDetail(e);}}>
     <strong><RegistrationOriginMark source={origins[e.id]}/>{e.car_type} · {e.service_type}{e.collection_source==="oil_invoice"&&<small className="block font-bold" style={{color:"#a3541f"}}>فاتورة الزيت</small>}</strong><span className="block txt-muted text-xs">{[Number(e.cash_paid)>0&&"نقد "+formatCurrency(e.cash_paid),Number(e.card_paid)>0&&"شبكة "+formatCurrency(e.card_paid),filter==="crew"&&"مستحق الفريق "+formatCurrency(vehicleCrewWage(e.cash_paid,e.card_paid))].filter(Boolean).join(" · ")}</span>
    </button>
   </div>)}
  </Modal>}
  {detail&&<Modal title="تفاصيل عملية السيارة" onClose={()=>setDetail(null)}>
   <div className="space-y-3" dir="rtl">
    <div className="rounded-xl p-4 tone-emerald text-center">
     <span className="block text-sm"><RegistrationOriginMark source={origins[detail.id]}/>{detail.car_type} · {detail.service_type}</span>
     <strong className="block text-2xl mt-1" dir="ltr">{formatCurrency(Number(detail.cash_paid)+Number(detail.card_paid))}</strong>
     <span className="block text-xs mt-1">{new Date(detail.occurred_at).toLocaleString("ar-SA-u-ca-gregory-nu-latn",{timeZone:"Asia/Riyadh",day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"})}</span>
    </div>
    <div className="rounded-xl border divide-y px-3" style={{borderColor:"var(--border)"}}>
     {detail.collection_source==="oil_invoice"&&<p className="font-bold" style={{color:"#a3541f"}}>فاتورة الزيت — تحصيل نقدي</p>}
     {Number(detail.cash_paid)>0&&<div className="flex justify-between py-3"><span>نقد</span><strong dir="ltr">{formatCurrency(detail.cash_paid)}</strong></div>}
     {Number(detail.card_paid)>0&&<div className="flex justify-between py-3"><span>شبكة</span><strong dir="ltr">{formatCurrency(detail.card_paid)}</strong></div>}
     {Number(detail.discount_amount||0)>0&&<div className="flex justify-between py-3"><span>خصم</span><strong dir="ltr">{formatCurrency(detail.discount_amount||0)}</strong></div>}
    </div>
    <VehicleCorrectionNote changes={vehicleCorrections[detail.id]} expanded/>
    {detail.notes?.trim()&&<div className="rounded-xl border p-3 text-sm"><span className="txt-muted block text-xs">ملاحظات</span>{detail.notes}</div>}
   </div>
   {current?.status==="open"&&<button type="button" className="btn-secondary w-full mt-3" onClick={()=>{setCorrecting(detail.id);setDetail(null);}}>تصحيح طريقة الدفع</button>}
   {current?.status==="open"&&<button type="button" className="btn-secondary w-full mt-3" onClick={()=>{startEdit(detail);setDetail(null);}}>تصحيح العملية قبل الاعتماد</button>}
   {canApproveVariance&&<button type="button" className="btn-secondary w-full mt-3 txt-danger" data-testid="delete-vehicle-detail" onClick={()=>{setDeleting(detail);setDetail(null);}}>حذف السيارة</button>}
  </Modal>}
  {correcting&&<PaymentCorrectionDialog entryId={correcting} onClose={()=>setCorrecting(null)} onSaved={async()=>{setCorrecting(null);await reloadDay();window.dispatchEvent(new Event("carwash:data-changed"));setLateNotice("تم تصحيح طريقة الدفع مع الحفاظ على إجمالي التحصيل.");}}/>}
  {deleting&&<DeleteVehicleDialog entry={deleting} onClose={()=>setDeleting(null)} onSaved={async receipt=>{await reloadDay();window.dispatchEvent(new Event("carwash:data-changed"));setDeleting(null);setLateNotice("تم حذف السيارة من يوم "+receipt.day+" وتحديث الحسابات"+(receipt.month_reapproved?" والشهر المعتمد":"")+". فرق مستحقات الفريق "+formatCurrency(receipt.crew_delta)+".");}}/>}
  {editing&&<Modal title="تصحيح مالي موثق" onClose={()=>setEditing(null)}>
   <div className="space-y-3">
    <label className="form-label">كاش<input type="number" min="0" step=".01" value={editCash} onChange={e=>setEditCash(e.target.value)} /></label>
    <label className="form-label">شبكة<input type="number" min="0" step=".01" value={editCard} onChange={e=>setEditCard(e.target.value)} /></label>
    <label className="form-label">ملاحظات<input value={editNotes} onChange={e=>setEditNotes(e.target.value)} /></label>
    <button className="btn-primary" type="button" disabled={busy} onClick={()=>void correct()}>حفظ التصحيح وسجل التدقيق</button>
   </div>
  </Modal>}
 </div>;
}
