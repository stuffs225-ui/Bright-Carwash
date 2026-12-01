"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {supabase} from "@/lib/supabaseClient";
import {fetchAllRows} from "@/lib/fetchAll";
import {formatCurrency} from "@/lib/business";
import {settlementAttentionDays,settlementArchiveMonths} from "@/lib/daySettlementNavigation";
import {dayCloseChecks} from "@/lib/carwashCloseReadiness";
import {isCurrentDayRead} from "@/lib/carwashDayReadGuard";
import {dayIsFinished,riyadhDayKey,calendarDayTotals} from "@/lib/carwashCalendarDay";
import {Modal} from "./Modal";
import {arabicDate} from "./ArabicDateField";
import {MetricCard} from "./MetricCard";
import type {Entry} from "@/lib/types";

type WorkerReport={business_date:string;actual_cash:number;actual_card:number;terminal_total:number;report_object_path:string;imageUrl:string;submitted_at:string};
type Day={business_date:string;status:"open"|"awaiting_owner"|"approved";approved_at:string|null;approved_by:string|null;reported?:boolean};
type Device={device_id:string;sealed_at:string|null;last_seen_at:string};
type Settlement={business_date:string;recorded_cash:number;recorded_card:number;
 actual_cash:number;terminal_card:number;cash_difference:number;card_difference:number;
 cars:number;collective_tens:number;report_object_path:string|null;difference_reason:string|null;
 expected_cash?:number|null;cash_expenses?:number|null;cash_worker_payments?:number|null;cash_movements_net?:number|null};
function toMoney(v:number){return Math.round(v*100)/100;}
function DifferenceCard({title,system,reported,systemLabel="النظام",reportedLabel="العامل"}:{
 title:string;system:number;reported:number;systemLabel?:string;reportedLabel?:string;
}){
 const difference=toMoney(reported-system);
 const mismatch=Math.abs(difference)>=0.01;
 return <div className="rounded-xl border-2 p-3 space-y-2"
  role={mismatch?"alert":undefined}
  style={{borderColor:mismatch?"#d92d20":"var(--border)",
   background:mismatch?"var(--tone-red-bg)":"var(--surface-2)"}}>
  <div className="flex justify-between items-center gap-2">
   <strong>{title}</strong><span className={mismatch?"txt-danger":"txt-cash"}>{mismatch?"⚠️ اختلاف":"✓ مطابق"}</span>
  </div>
  <div className="grid grid-cols-2 gap-2 text-sm">
   <p>{systemLabel}: <strong>{formatCurrency(system)}</strong></p>
   <p>{reportedLabel}: <strong>{formatCurrency(reported)}</strong></p>
  </div>
  {mismatch&&<p className="font-bold txt-danger">الفرق: {formatCurrency(difference)} ({difference>0?"زيادة":"نقص"})</p>}
 </div>;
}


export function DaySettlementTab({canApproveVariance,active=true}:{canApproveVariance:boolean;active?:boolean}){
 const [now,setNow]=useState(new Date());
 const [days,setDays]=useState<Day[]>([]);
 const [selected,setSelected]=useState("");
 const initialDeepLinkHandled=useRef(false);
 const detailsRef=useRef<HTMLDivElement>(null);
 const scrollToDayRef=useRef(false);
 const varianceReviewRef=useRef<HTMLDetailsElement>(null);
 const [dayDataReady,setDayDataReady]=useState(false);
 // Ignore previous-day responses when rapidly switching between settlements.
 const dayReadVersion=useRef(0);
 const selectedDateRef=useRef("");
 const [loadingDays,setLoadingDays]=useState(true);
 const [rows,setRows]=useState<Entry[]>([]);
 const [cashExpenseRows,setCashExpenseRows]=useState<{id:string;amount:number;expense_type:string;notes:string|null}[]>([]);
 const [cashPayoutRows,setCashPayoutRows]=useState<{id:string;amount:number;notes:string|null}[]>([]);
 const [crewPayout,setCrewPayout]=useState<{cash_paid:number;bank_paid:number;note:string}|null>(null);
 const [crewCash,setCrewCash]=useState("0");
 const [crewBank,setCrewBank]=useState("0");
 const [crewNote,setCrewNote]=useState("");
 const [crewSaving,setCrewSaving]=useState(false);
 const [movements,setMovements]=useState<{id:string;amount:number;direction:string;reason:string}[]>([]);
 const [movementAmount,setMovementAmount]=useState("");
 const [movementDirection,setMovementDirection]=useState<"in"|"out">("out");
 const [movementReason,setMovementReason]=useState("");
 const [movementBusy,setMovementBusy]=useState(false);
 const [devices,setDevices]=useState<Device[]>([]);
 const [settlement,setSettlement]=useState<Settlement|null>(null);
 const [pendingDeliveries,setPendingDeliveries]=useState<number|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [detail,setDetail]=useState<Entry|null>(null);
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
 const cashExpenses=useMemo(()=>toMoney(cashExpenseRows.reduce((n,e)=>n+Number(e.amount),0)),[cashExpenseRows]);
 const cashWorkerPayouts=useMemo(()=>toMoney(cashPayoutRows.reduce((n,e)=>n+Number(e.amount),0)),[cashPayoutRows]);
 const movementNet=useMemo(()=>toMoney(movements.reduce((n,e)=>n+(e.direction==="in"?1:-1)*Number(e.amount),0)),[movements]);
 const expectedCash=toMoney(totals.cash-cashExpenses-cashWorkerPayouts-Number(crewPayout?.cash_paid||0)+movementNet);
 const cashDiff=cashActual.trim()?toMoney(Number(cashActual)-expectedCash):null;
 const cardDiff=posActual.trim()?toMoney(Number(posActual)-totals.card):null;
 const workerCardDiff=reportForDay?toMoney(Number(reportForDay.actual_card)-totals.card):null;
 const terminalWorkerDiff=reportForDay?toMoney(Number(reportForDay.terminal_total)-Number(reportForDay.actual_card)):null;
 const networkMismatch=cardDiff!==null&&cardDiff!==0||
  workerCardDiff!==null&&workerCardDiff!==0||terminalWorkerDiff!==null&&terminalWorkerDiff!==0;
 const cashMismatch=cashDiff!==null&&cashDiff!==0;
 const hasVariance=cashDiff!==null&&cardDiff!==null&&(cashMismatch||networkMismatch);
 const filtered=rows.filter(e=>filter==="all"||filter==="crew"||
  (filter==="cash"&&Number(e.cash_paid)>0)||(filter==="card"&&Number(e.card_paid)>0));
 const incomplete=devices.filter(d=>!d.sealed_at);
 const closeChecks=dayCloseChecks({
  dayFinished:dayIsFinished(selected,now),dataLoaded:dayDataReady,
  undelivered:pendingDeliveries,registeredDevices:devices.length,
  unsealedDevices:incomplete.length,actualCash:cashActual,
  actualNetwork:posActual,cashMismatch,
  cardMismatch:cardDiff!==null&&cardDiff!==0,differenceReason:reason
 });
 const pendingCloseChecks=closeChecks.filter(c=>c.state!=="passed");
 const readyToClose=pendingCloseChecks.length===0&&syncConfirmed;

 const reloadDays=useCallback(async()=>{
  if(!navigator.onLine)return;
  let data:Day[];
  try{
   data=await fetchAllRows<Day>((from,to)=>supabase.from("carwash_days")
    .select("business_date,status,approved_at,approved_by")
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
   const start=new Date(selected+"T00:00:00+03:00").toISOString();
   const end=new Date(new Date(selected+"T00:00:00+03:00").getTime()+86400000).toISOString();
   const [loaded,deviceList,proof,expenses,payouts,cashMoves,crewPayment]=await Promise.all([
    fetchAllRows<Entry>((from,to)=>supabase.from("entries").select("*")
     .eq("business_date",selected).is("deleted_at",null)
     .order("occurred_at",{ascending:false}).range(from,to)),
    supabase.from("carwash_day_devices").select("device_id,sealed_at,last_seen_at")
     .eq("business_date",selected),
    supabase.from("carwash_day_settlements").select("*")
     .eq("business_date",selected).maybeSingle(),
    supabase.from("expenses").select("id,expense_type,amount,notes")
     .is("deleted_at",null).eq("payment_source","cash")
     .gte("occurred_at",start).lt("occurred_at",end),
    supabase.from("worker_ledger").select("id,amount,notes")
     .is("deleted_at",null).eq("kind","payment").eq("payment_source","cash")
     .is("expense_id",null).gte("occurred_at",start).lt("occurred_at",end),
    supabase.from("carwash_cash_movements").select("id,amount,direction,reason")
     .is("deleted_at",null).eq("business_date",selected),
    supabase.from("carwash_crew_payouts").select("cash_paid,bank_paid,note")
     .eq("business_date",selected).maybeSingle(),
   ]);
   if(!stillSelected())return;
   if(deviceList.error||proof.error||expenses.error||payouts.error||cashMoves.error||crewPayment.error)
    throw deviceList.error||proof.error||expenses.error||payouts.error||cashMoves.error||crewPayment.error;
   setRows(loaded);setDevices((deviceList.data||[]) as Device[]);
   setCashExpenseRows((expenses.data||[]) as typeof cashExpenseRows);
   setCashPayoutRows((payouts.data||[]) as typeof cashPayoutRows);
   const crew=(crewPayment.data as {cash_paid:number;bank_paid:number;note:string}|null);
   setCrewPayout(crew||null);
   setCrewCash(String(crew?.cash_paid||0));setCrewBank(String(crew?.bank_paid||0));setCrewNote(crew?.note||"");
   setMovements((cashMoves.data||[]) as typeof movements);
   setSettlement((proof.data as Settlement)||null);
   const {data:{session}}=await supabase.auth.getSession();
   if(!session)throw Error("جلسة المدير غير متاحة");
   const summaryResponse=await fetch("/api/worker-links/summary",{
    method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+session.access_token},
    body:"{}",cache:"no-store"
   });
   if(!stillSelected())return;
   if(!summaryResponse.ok)throw Error("تعذر فحص السيارات التي لم تُسلّم");
   const summaryJson=await summaryResponse.json().catch(()=>({}));
   const pending=(Array.isArray(summaryJson.days)?summaryJson.days:[])
    .find((d:{date:string})=>d.date===selected)?.undelivered;
   if(current?.status==="open"&&typeof pending!=="number")
    throw Error("تعذر التأكد من تسليم جميع السيارات");
   setPendingDeliveries(typeof pending==="number"?pending:0);
   const response=await fetch("/api/worker-links/day-report?date="+encodeURIComponent(selected),{headers:{authorization:"Bearer "+session.access_token},cache:"no-store"});
   const json=await response.json().catch(()=>({}));
   if(!stillSelected())return;
   if(!response.ok)throw Error(json.error||"تعذر تحميل تقرير العامل");
   setWorkerReport(json.report||null);setCorrections(json.corrections||[]);setCorrectionsReady(json.correctionsReady===true);
   setDayDataReady(true);
   if(json.report){
    setCashActual(old=>old||String(json.report.actual_cash));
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
  if(busy||reportCorrection)return;
  if(selected===date){
   detailsRef.current?.scrollIntoView({behavior:"smooth",block:"start"});
   return;
  }
  scrollToDayRef.current=true;
  selectedDateRef.current=date;dayReadVersion.current++;
  setDayDataReady(false);
  setRows([]);setDevices([]);setCrewPayout(null);setMovements([]);
  setSettlement(null);setPendingDeliveries(null);setCashExpenseRows([]);setCashPayoutRows([]);
  setSelected(date);setWorkerReport(null);setManagerProof(null);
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

 async function addCashMovement(e:React.FormEvent){
  e.preventDefault();
  const value=Number(movementAmount);
  if(!selected||current?.status!=="open"||
    !Number.isFinite(value)||value<=0||toMoney(value)!==value||
    movementReason.trim().length<5){
   setError("راجع مبلغ الحركة وسببها (5 أحرف على الأقل).");return;
  }
  setMovementBusy(true);setError("");
  const {data:{user}}=await supabase.auth.getUser();
  if(!user){setMovementBusy(false);setError("جلسة المدير غير متاحة");return;}
  const {error}=await supabase.from("carwash_cash_movements").insert({
   business_date:selected,direction:movementDirection,amount:value,
   reason:movementReason.trim(),created_by:user.id
  });
  setMovementBusy(false);
  if(error){setError("لم تحفظ حركة الكاش: "+error.message);return;}
  setMovementAmount("");setMovementReason("");
  await reloadDay();
 }

 async function saveReportCorrection(){
  if(busy)return;
  setBusy(true);setError("");
  try{
   const {data:{session}}=await supabase.auth.getSession();
   if(!session)throw Error("جلسة المدير غير متاحة");
   const payload=correctionPending.current||{date:selected,cash:Number(cashActual),card:Number(correctedCard),terminal:Number(posActual),reason:correctionReason,requestId:crypto.randomUUID()};
   correctionPending.current=payload;
   const r=await fetch("/api/worker-links/day-report",{method:"PATCH",headers:{"content-type":"application/json",authorization:"Bearer "+session.access_token},body:JSON.stringify(payload)});
   if(!r.ok){if(r.status<500)correctionPending.current=null;throw Error("لم يتأكد حفظ التصحيح؛ تحقق من القيم وأعد المحاولة بنفس الزر.");}
   correctionPending.current=null;setReportCorrection(false);setCorrectionReason("");
  }catch(e){setError(e instanceof Error?e.message:"تعذر التصحيح");}
  finally{setBusy(false);}
 }
 async function saveCrewPayout(){
  if(!selected||current?.status!=="open"||crewSaving||busy)return;
  const c=Number(crewCash),b=Number(crewBank);
  if(!crewCash.trim()||!crewBank.trim()||!Number.isFinite(c)||!Number.isFinite(b)||
   c<0||b<0||toMoney(c)!==c||toMoney(b)!==b||toMoney(c+b)>totals.collectiveTens){
   setError("راجع ما استلمه الفريق؛ لا يجوز تجاوز مخصص العشرات لهذا اليوم.");return;
  }
  setCrewSaving(true);setError("");
  try{
   const {data,error}=await supabase.rpc("carwash_record_crew_payout",{
    p_date:selected,p_cash:c,p_bank:b,p_note:crewNote.trim()
   });
   if(error)throw Error(error.message);
   if(!data?.ok)throw Error("لم يتم تأكيد صرف الفريق");
   await reloadDay();
  }catch(e){setError(e instanceof Error?e.message:"تعذر توثيق صرف الفريق");}
  finally{setCrewSaving(false);}
 }
 async function closeDay(){
  if(!current||current.status!=="open"||!dayIsFinished(selected,now)||busy)return;
  if(!syncConfirmed){setError("أكّد اكتمال المزامنة على جهاز العامل أولًا.");return;}
  if(pendingDeliveries!==0){
   setError(pendingDeliveries===null?"لم يكتمل فحص تسليم السيارات.":
    "لا يمكن اعتماد اليوم: توجد "+pendingDeliveries+" سيارة لم يتم تسليمها.");
   return;
  }
  if(incomplete.length){setError("لا يمكن اعتماد اليوم قبل مزامنة جميع الأجهزة المسجلة وإغلاقها.");return;}
  const actual=Number(cashActual),network=Number(posActual);
  if(!cashActual.trim()||!posActual.trim()||
    !Number.isFinite(actual)||!Number.isFinite(network)||actual<0||network<0||
    toMoney(actual)!==actual||toMoney(network)!==network){
   setError("أدخل الكاش الفعلي وإجمالي الشبكة بأرقام صحيحة.");return;
  }
  if((cashDiff!==0||cardDiff!==0)&&reason.trim().length<5){
   setError("اكتب سبب فرق الموازنة.");return;
  }
  if(!confirm("اعتماد وإقفال يوم "+selected+"؟"))return;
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
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
     <MetricCard tone="blue" label="السيارات" value={totals.cars} onClick={()=>setFilter("all")} />
     <div className={cashMismatch?"rounded-xl border-2 p-1":""}
      style={cashMismatch?{borderColor:"#d92d20",background:"var(--tone-red-bg)"}:undefined}>
      <MetricCard tone={cashMismatch?"red":"green"} label={cashMismatch?"⚠️ كاش — يوجد فرق":"كاش"}
       value={formatCurrency(totals.cash)} onClick={()=>setFilter("cash")} />
     </div>
     <div className={networkMismatch?"rounded-xl border-2 p-1":""}
      style={networkMismatch?{borderColor:"#d92d20",background:"var(--tone-red-bg)"}:undefined}>
      <MetricCard tone={networkMismatch?"red":"purple"} label={networkMismatch?"⚠️ شبكة — يوجد فرق":"شبكة"}
       value={formatCurrency(totals.card)} onClick={()=>setFilter("card")} />
     </div>
     <MetricCard tone="emerald" label="مخصص الفريق الجماعي" value={formatCurrency(totals.collectiveTens)} onClick={()=>setFilter("crew")} />
    </div>
    {selected>="2026-11-14"&&<div className="mt-3 rounded-xl border p-3 space-y-2" style={{borderColor:"var(--border)"}}>
     <div className="flex justify-between gap-2 items-center">
      <strong>عشرات الفريق — {formatCurrency(totals.collectiveTens)}</strong>
      <span className="txt-muted text-xs">مصروف محتسب مرة واحدة</span>
     </div>
     {current.status==="open"?<>
      <div className="grid grid-cols-2 gap-2">
       <label className="form-label">استلموا من كاش المغسلة
        <input type="number" inputMode="decimal" min="0" step=".01" value={crewCash} onChange={e=>setCrewCash(e.target.value)}/></label>
       <label className="form-label">استلموا من البطاقة / البنك
        <input type="number" inputMode="decimal" min="0" step=".01" value={crewBank} onChange={e=>setCrewBank(e.target.value)}/></label>
      </div>
      <label className="form-label">ملاحظة المدير (اختيارية)
       <input maxLength={500} value={crewNote} onChange={e=>setCrewNote(e.target.value)}
        placeholder="مثال: سحب من البنك وتسليمه للفريق"/></label>
      <p className="txt-muted text-sm">المتبقي للفريق: {formatCurrency(Math.max(0,totals.collectiveTens-Number(crewCash||0)-Number(crewBank||0)))}</p>
      <button type="button" className="btn-secondary w-full" disabled={crewSaving||busy} onClick={()=>void saveCrewPayout()}>
       {crewSaving?"جارٍ الحفظ":"توثيق ما استلمه العمال"}
      </button>
     </>:<p className="text-sm">
      المدفوع من الكاش: {formatCurrency(Number(crewPayout?.cash_paid||0))} · من البطاقة: {formatCurrency(Number(crewPayout?.bank_paid||0))}
      {crewPayout?.note?" · "+crewPayout.note:""}</p>}
    </div>}
    <details className="mt-3 border rounded-xl p-3" style={{borderColor:"var(--border)"}}>
     <summary className="cursor-pointer font-semibold">العمليات ({rows.length})</summary>
     <div className="mt-3 space-y-2">{rows.map(e=>
      <button type="button" key={e.id} className="w-full flex justify-between text-start items-center border-b py-3 link-inline" onClick={()=>setDetail(e)}>
       <span>{e.car_type} · {e.service_type}</span><strong>{formatCurrency(e.cash_paid+e.card_paid)}</strong>
      </button>)}</div>
    </details>
   </section>
   {current.status==="open"?(dayIsFinished(selected,now)?
    <section className="card space-y-4">
     <h3 className="section-title">اعتماد يوم {selected}</h3>
     <div className="rounded-xl border p-3 space-y-2" style={{borderColor:"var(--border)"}}
      data-testid="day-close-checklist">
      <div className="flex items-center justify-between gap-2">
       <strong className="text-sm">فحص جاهزية الإقفال</strong>
       <span className={readyToClose?"txt-cash text-xs":"txt-warning text-xs"}>
        {closeChecks.length-pendingCloseChecks.length+(syncConfirmed?1:0)} / {closeChecks.length+1} مكتمل
       </span>
      </div>
      {readyToClose?<p className="text-sm txt-cash">✓ اكتملت فحوص الواجهة؛ سيعيد الخادم التحقق عند الاعتماد.</p>:
       pendingCloseChecks.map(check=><p key={check.id} className="text-xs txt-warning">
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
     {pendingDeliveries===null?<p className="txt-muted text-sm">جارٍ فحص تسليم السيارات...</p>:
      pendingDeliveries>0?<p role="alert" className="txt-danger font-bold">
       يجب تسليم {pendingDeliveries} سيارة قبل إقفال اليوم. افتح قائمة السيارات وسجّل «تم التسليم» أولًا.
      </p>:null}
     <div className="grid grid-cols-2 gap-2 text-sm">
      <div className="rounded-xl border p-3">الكاش المتوقع <strong className="block">{formatCurrency(expectedCash)}</strong></div>
      <div className="rounded-xl border p-3">الشبكة المسجلة <strong className="block">{formatCurrency(totals.card)}</strong></div>
     </div>
     <p className="txt-muted text-xs">صرف الفريق من الكاش {formatCurrency(Number(crewPayout?.cash_paid||0))} · المصروفات النقدية {formatCurrency(cashExpenses)} · الدفعات الأخرى {formatCurrency(cashWorkerPayouts)} · صافي حركة الصندوق {formatCurrency(movementNet)}</p>
     <label className="flex items-start gap-2 rounded-xl border p-3 text-sm">
      <input type="checkbox" className="mt-1" checked={syncConfirmed} onChange={e=>setSyncConfirmed(e.target.checked)}/>
      <span>تأكدت من اكتمال المزامنة على جوال العامل والأجهزة المستخدمة في هذا اليوم.</span>
     </label>
     <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <label className="form-label">الكاش الفعلي (ر.س)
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
     <div className="grid grid-cols-2 gap-3 text-sm">
      <div className={cashDiff!==null&&cashDiff!==0?"rounded-xl border-2 border-red-600 p-3":"rounded-xl border p-3"}>
       <span className="block txt-muted">فرق الكاش</span>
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
        if(varianceReviewRef.current){
         varianceReviewRef.current.open=true;
         varianceReviewRef.current.scrollIntoView({behavior:"smooth",block:"start"});
        }
       }}>مراجعة العمليات التي قد تفسر الفرق</button>
      <label className="form-label">سبب فرق الموازنة
       <textarea rows={2} value={reason} onChange={e=>setReason(e.target.value)}/>
      </label></>}
     {incomplete.length>0&&<p role="alert" className="txt-warning text-sm">
      يوجد {incomplete.length} جهاز لم يؤكد المزامنة. الإغلاق متوقف حتى تكتمل المزامنة.</p>}
     <label className="form-label">صورة تقرير الشبكة (اختيارية)
      <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf"
       onChange={e=>setManagerProof(e.currentTarget.files?.[0]||null)}/>
     </label>
     <button type="button" className="btn-primary w-full py-3"
      disabled={busy||crewSaving||reportCorrection||!readyToClose} onClick={()=>void closeDay()}>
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
     {settlement?<><p>الكاش المسجل: {formatCurrency(settlement.recorded_cash)} · الكاش الفعلي: {formatCurrency(settlement.actual_cash)}</p>
      <p>الشبكة المسجلة: {formatCurrency(settlement.recorded_card)} · تقرير الشبكة: {formatCurrency(settlement.terminal_card)}</p>
      <p>فرق الكاش: {formatCurrency(settlement.cash_difference)} · فرق الشبكة: {formatCurrency(settlement.card_difference)}</p>
      {settlement.difference_reason&&<p>سبب الفرق: {settlement.difference_reason}</p>}
</>:null}
     {current.status==="awaiting_owner"&&canApproveVariance&&
      <button className="btn-primary w-full" type="button" disabled={busy} onClick={()=>void managerApproveDifference()}>اعتماد فرق اليوم كمدير</button>}
    </section>}
   <details ref={varianceReviewRef} className="card space-y-3 scroll-mt-20" data-testid="cash-variance-review">
    <summary className="cursor-pointer font-bold">مراجعة الفروقات وحركة الصندوق والمصروفات</summary>
    <p className="text-xs txt-muted mt-2">
     هذه عمليات للمراجعة وليست إثباتًا لسبب الفرق. الكاش المتوقع =
     كاش السيارات − المصروفات النقدية − دفعات العمال النقدية − العشرات المصروفة من الكاش + صافي حركات الصندوق.
    </p>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
     <MetricCard tone="green" label="الكاش المحصل" value={formatCurrency(totals.cash)} onClick={()=>setFilter("cash")}/>
     <MetricCard tone="red" label="مصروفات مدفوعة كاش" value={formatCurrency(cashExpenses)}/>
     <MetricCard tone="amber" label="دفعات عمال من الكاش" value={formatCurrency(cashWorkerPayouts)}/>
     <div className={cashMismatch?"rounded-xl border-2 p-1":""}
      style={cashMismatch?{borderColor:"#d92d20",background:"var(--tone-red-bg)"}:undefined}>
      <MetricCard tone={cashMismatch?"red":"blue"} label={cashMismatch?"⚠️ الكاش المتوقع":"الكاش المتوقع في الصندوق"}
       value={formatCurrency(expectedCash)}/>
     </div>
    </div>
    <div className="space-y-2">
     {cashExpenseRows.map(e=><p key={e.id} className="border-b py-2 text-sm">{e.expense_type} · {e.notes||"—"} — <strong>{formatCurrency(e.amount)}</strong></p>)}
     {cashPayoutRows.map(e=><p key={e.id} className="border-b py-2 text-sm">دفعة عامل · {e.notes||"—"} — <strong>{formatCurrency(e.amount)}</strong></p>)}
     {movements.map(e=><p key={e.id} className="border-b py-2 text-sm">{e.direction==="in"?"كاش وارد":"كاش خارج"} · {e.reason} — <strong>{formatCurrency(e.amount)}</strong></p>)}
    </div>
    {current.status==="open"&&<form className="grid grid-cols-1 sm:grid-cols-2 gap-3" onSubmit={e=>void addCashMovement(e)}>
     <label className="form-label">نوع حركة الصندوق
      <select value={movementDirection} onChange={e=>setMovementDirection(e.target.value as "in"|"out")}>
       <option value="in">كاش وارد إلى الصندوق</option>
       <option value="out">سحب / إيداع خارج الصندوق</option>
      </select>
     </label>
     <label className="form-label">مبلغ الحركة (ر.س)
      <input type="number" min=".01" step=".01" inputMode="decimal"
       value={movementAmount} onChange={e=>setMovementAmount(e.target.value)} required/>
     </label>
     <label className="form-label sm:col-span-2">سبب حركة الكاش
      <input value={movementReason} maxLength={250} onChange={e=>setMovementReason(e.target.value)}
       placeholder="مثل إيداع كاش في البنك" required/>
     </label>
     <button className="btn-secondary sm:col-span-2" disabled={movementBusy||busy}
      type="submit">{movementBusy?"جارٍ الحفظ":"تسجيل حركة كاش منفصلة"}</button>
    </form>}
   </details>
   <details className="card">
    <summary className="cursor-pointer font-bold">أجهزة اليوم المسجلة ({devices.length}) · {incomplete.length} غير مغلق</summary>
    <p className="text-xs txt-muted mt-2">يشمل العرض الأجهزة المسجلة فقط. لا يمكن التحقق من جهاز لم يُسجَّل وهو غير متصل.</p>
    {!dayDataReady?<p className="txt-muted text-sm">جارٍ التحقق من الأجهزة...</p>:
     devices.length===0?<p className="txt-muted text-sm">لم تُسجل أجهزة لهذا اليوم.</p>:devices.map(d=>
     <div key={d.device_id} className="border-b flex justify-between py-2 gap-2">
      <div className="min-w-0">
       <span className="block text-sm">جهاز {d.device_id.slice(0,8)}</span>
       <span className="txt-muted text-xs">
        آخر اتصال: {d.last_seen_at?new Date(d.last_seen_at).toLocaleString("ar-SA-u-ca-gregory-nu-latn",{timeZone:"Asia/Riyadh"}):"غير متوفر"}
       </span>
      </div>
      <strong className={d.sealed_at?"txt-cash text-sm":"txt-warning text-sm"}>
       {d.sealed_at?"مغلق ومؤكد":"بانتظار المزامنة"}
      </strong>
     </div>)}
   </details>
  </div>}
  <section className="card" data-testid="settlement-archive">
   <details>
    <summary className="cursor-pointer flex flex-wrap items-center justify-between gap-3 py-1">
     <span className="font-bold">الأيام المعتمدة — الأرشيف</span>
     <span className="txt-muted text-sm">{archivedCount} يوم · {archiveMonths.length} شهر</span>
    </summary>
    <div className="mt-4 space-y-3">
     {archiveMonths.length===0?<p className="txt-muted text-sm">لا توجد أيام معتمدة في الأرشيف.</p>:
      archiveMonths.map(month=><details key={month.month} className="rounded-xl border p-3"
       data-testid="settlement-archive-month" style={{borderColor:"var(--border)"}}>
       <summary className="cursor-pointer flex flex-wrap justify-between items-center gap-2 font-semibold">
        <span>{month.label}</span>
        <span className="txt-muted text-sm">{month.days.length} يوم</span>
       </summary>
       <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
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
  {error&&<div className="card"><p role="alert" className="txt-danger">{error}</p></div>}
  {filter&&<Modal title="تفاصيل القيود اليومية" onClose={()=>setFilter(null)}>
   {filtered.map(e=><button type="button" key={e.id} className="w-full text-start border-b py-2" onClick={()=>{setFilter(null);setDetail(e);}}>
    {e.car_type} · {e.service_type} · كاش {formatCurrency(e.cash_paid)} · شبكة {formatCurrency(e.card_paid)} · عشرات 10 ر.س
   </button>)}
  </Modal>}
  {detail&&<Modal title="تفاصيل عملية السيارة" onClose={()=>setDetail(null)}>
   <p>{detail.car_type} · {detail.service_type}</p>
   <p>الوقت بتوقيت الرياض: {new Date(detail.occurred_at).toLocaleString("ar-SA-u-ca-gregory-nu-latn",{timeZone:"Asia/Riyadh",day:"numeric",month:"long",year:"numeric",hour:"2-digit",minute:"2-digit"})}</p>
   <p>كاش {formatCurrency(detail.cash_paid)} · شبكة {formatCurrency(detail.card_paid)} · خصم {formatCurrency(detail.discount_amount||0)}</p>
   {detail.notes&&<p>الملاحظات: {detail.notes}</p>}
   {current?.status==="open"&&<button type="button" className="btn-secondary w-full mt-3" onClick={()=>{startEdit(detail);setDetail(null);}}>تصحيح العملية قبل الاعتماد</button>}
  </Modal>}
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
