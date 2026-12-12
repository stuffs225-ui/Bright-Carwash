"use client";
import {CorrectionProgress} from "./CorrectionProgress";
import {useEffect,useRef,useState} from "react";
import {supabase} from "@/lib/supabaseClient";
import {formatCurrency} from "@/lib/business";
import {Modal} from "./Modal";
import {CorrectionReasonHint} from "./CorrectionReasonHint";
import {PaymentMethodChoices,type NewPaymentMethod} from "./PaymentMethodChoices";
import {VehicleIllustration} from "./VehicleIllustration";
import {confirmRegistration} from "@/lib/registrationConfirmation";
type Preset={id:string;car_type:string;service_type:string;amount:number};
type Impact={day:string;day_status:string;period:string;month_status:string;month_version:number;cars:number;cash:number;card:number;add_cash:number;add_card:number;crew_delta:number;settlement_exists:boolean;cash_difference_after:number|null;card_difference_after:number|null};
export type ArchivedVehicleReceipt={ok:true;day:string;period:string;month_reapproved:boolean;month_version:number;crew_delta:number;settlement_exists:boolean};
type Payload={p_id:string;p_day:string;p_preset:string;p_cash:number;p_card:number;p_reason:string;p_confirmed_impact:Impact};
export function ArchivedVehicleDialog({day,openDay=false,onClose,onSaved}:{day:string;openDay?:boolean;onClose:()=>void;onSaved:(receipt:ArchivedVehicleReceipt)=>Promise<void>|void}){
 const [presets,setPresets]=useState<Preset[]>([]);
 const [preset,setPreset]=useState("");
 const [carType,setCarType]=useState("");
 const [price,setPrice]=useState("");
 const [method,setMethod]=useState<NewPaymentMethod>("cash");
 const cash=method==="card"?"0":method==="oil"?"20":price;
 const card=method==="card"?price:"0";
 const [reason,setReason]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const pending=useRef<Payload|null>(null);
 const openPending=useRef<{mutationId:string;historicalDay:string;presetId:string;cash:number;card:number;discount:number;addons:string[];notes:string;collectionSource?:"oil_invoice"}|null>(null);
 const inflight=useRef(false);
 const [uncertain,setUncertain]=useState(false);
 const [impact,setImpact]=useState<Impact|null>(null);
 const [phase,setPhase]=useState<"review"|"commit">("review");
 useEffect(()=>{let live=true;void (async()=>{
  const {data,error}=await supabase.from("entry_presets").select("id,car_type,service_type,amount").eq("active",true).order("sort_order");
  if(!live)return;
  if(error)setError("تعذر تحميل الخدمات: "+error.message);
  else setPresets(data||[]);
 })();return()=>{live=false;};},[]);
 function close(){if(!inflight.current&&!pending.current&&!openPending.current)onClose();}
 async function save(){
  if(inflight.current)return;
  const a=Number(cash),b=Number(card);
  if(!pending.current&&!openPending.current&&(!preset||!cash.trim()||!card.trim()||!Number.isFinite(a)||!Number.isFinite(b)||a<0||b<0||Math.abs(Math.round(a*100)-a*100)>1e-7||Math.abs(Math.round(b*100)-b*100)>1e-7||a+b<=0||a+b>5000||reason.trim().length<5)){
   setError(reason.trim().length<5?"سبب الإضافة يجب أن يكون 5 أحرف على الأقل.":"اختر الخدمة وأدخل الكاش والشبكة بشكل صحيح.");return;
  }
  if(!navigator.onLine){setError("اتصل بالإنترنت لحفظ إضافة اليوم السابق.");return;}
  if(openDay){
   const selected=presets.find(p=>p.id===preset);
   if(!openPending.current&&(!selected||method!=="oil"&&Math.round((a+b)*100)!==Math.round(Number(selected.amount)*100))){
    setError("مجموع الكاش والشبكة يجب أن يطابق سعر الخدمة.");return;
   }
   if(!openPending.current){
    inflight.current=true;setBusy(true);
    try{if(!await confirmRegistration({variant:"financial",dir:"rtl",title:"تأكيد إضافة سيارة ليوم سابق",totalLabel:"قيمة الغسلة",total:formatCurrency(a+b),rows:[["التاريخ",day],["طريقة الدفع",method==="oil"?"فاتورة الزيت":method==="card"?"شبكة":"كاش",method],["السبب",reason.trim()]],cancel:"رجوع",accept:"تأكيد الإضافة"}))return;}finally{inflight.current=false;setBusy(false);}
   }
   const payload=openPending.current??{mutationId:crypto.randomUUID(),historicalDay:day,presetId:preset,cash:a,card:b,discount:0,addons:[],notes:"إضافة متأخرة — "+reason.trim(),...(method==="oil"?{collectionSource:"oil_invoice" as const}:{})};
   if(payload.notes.length>500){setError("اختصر سبب الإضافة إلى 480 حرفًا.");return;}
   openPending.current=payload;inflight.current=true;setBusy(true);setPhase("commit");setError("");
   try{
    const {data:{session}}=await supabase.auth.getSession();
    if(!session)throw Error("جلسة المدير غير متاحة");
    const response=await fetch("/api/worker-links/record",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+session.access_token},credentials:"same-origin",cache:"no-store",body:JSON.stringify(payload)});
    const result=await response.json().catch(()=>({}));
    if(!response.ok){
     if(response.status>=400&&response.status<500&&response.status!==429){openPending.current=null;setUncertain(false);}
     throw Error(result.error||"تعذر حفظ السيارة");
    }
    if(result.ok!==true||!result.id)throw Error("لم يتأكد الحفظ؛ أعد المحاولة بنفس الطلب.");
    openPending.current=null;setUncertain(false);
    await onSaved({ok:true,day,period:day.slice(0,7),month_reapproved:false,month_version:0,crew_delta:0,settlement_exists:false});
   }catch(e){setUncertain(!!openPending.current);setError(e instanceof Error?e.message:"تعذر الحفظ؛ أعد المحاولة بنفس الطلب.");}
   finally{inflight.current=false;setBusy(false);}
   return;
  }
  if(!pending.current&&!impact){
   inflight.current=true;setBusy(true);setPhase("review");setError("");
   try{
    const {data,error}=await supabase.rpc("carwash_archived_vehicle_impact",{p_day:day,p_cash:a,p_card:b});
    if(error||!data||data.day!==day)throw Error(error?.message||"تعذر التحقق من أثر الإضافة");
    setImpact(data as Impact);
   }catch(e){setError(e instanceof Error?e.message:"تعذر التحقق من الأثر");}
   finally{inflight.current=false;setBusy(false);}
   return;
  }
  if(!pending.current&&!impact)return;
  const payload=pending.current||{p_id:crypto.randomUUID(),p_day:day,p_preset:preset,p_cash:a,p_card:b,p_reason:reason.trim(),p_confirmed_impact:impact!};
  pending.current=payload;inflight.current=true;setBusy(true);setPhase("commit");setError("");
  try{
   const {data,error,status}=await supabase.rpc(method==="oil"?"carwash_add_archived_oil":"carwash_add_archived_vehicle",payload);
   if(error){
    if(status>=400&&status<500&&status!==429){pending.current=null;setUncertain(false);setImpact(null);}
    throw Error(error.message);
   }
   if(!data?.ok)throw Error("لم يتأكد الحفظ؛ أعد المحاولة بنفس الطلب.");
   pending.current=null;setUncertain(false);await onSaved(data as ArchivedVehicleReceipt);
  }catch(e){setUncertain(!!pending.current);setError(e instanceof Error?e.message:"تعذر الحفظ؛ أعد المحاولة بنفس الطلب.");}
  finally{inflight.current=false;setBusy(false);}
 }
 return <Modal title={openDay?"إضافة سيارة ليوم سابق غير معتمد":"إضافة سيارة ليوم معتمد"} onClose={close}>
  <form className="space-y-3" onSubmit={e=>{e.preventDefault();void save();}}>
   <p className="txt-muted text-sm">التاريخ {day} — 11:59 مساءً بتوقيت الرياض. يُحفظ وقت التسجيل الحقيقي في سجل التدقيق.</p>
   <div className="space-y-2"><p className="form-label">نوع السيارة</p><div className="grid grid-cols-3 gap-2" data-testid="archived-car-types">{[...new Set(presets.map(p=>p.car_type))].map(name=><button type="button" key={name} disabled={busy||uncertain||!!impact} className={(carType===name?"btn-primary":"btn-secondary")+" vehicle-type-choice"} aria-pressed={carType===name} onClick={()=>{setCarType(name);setPreset("");setPrice("");setMethod("cash");}}><VehicleIllustration type={name} className="vehicle-type-art"/><span className="block text-sm">{name}</span></button>)}</div></div>
   {carType&&<div className="space-y-2"><p className="form-label">الخدمة والسعر</p><div className="grid grid-cols-2 gap-2" data-testid="archived-service-choices">{presets.filter(p=>p.car_type===carType).map(p=><button type="button" key={p.id} disabled={busy||uncertain||!!impact} aria-pressed={preset===p.id} className={preset===p.id?"btn-primary p-3 text-start":"btn-secondary p-3 text-start"} onClick={()=>{setPreset(p.id);setPrice(String(p.amount));}}><span className="block">{p.service_type}</span><strong>{formatCurrency(p.amount)}</strong></button>)}</div></div>}
   {preset&&<><PaymentMethodChoices value={method} onChange={setMethod} disabled={busy||uncertain||!!impact} testId="archived-payment-choices"/>
    {!openDay&&method!=="oil"&&<label className="form-label">السعر التاريخي لهذه السيارة (يمكن تعديله وفق سبب الإضافة)<input type="number" inputMode="decimal" min=".01" max="5000" step=".01" required disabled={busy||uncertain||!!impact} value={price} onChange={e=>setPrice(e.target.value)}/></label>}
    {method==="oil"&&<p className="text-sm" style={{color:"#a3541f"}}>فاتورة الزيت: 20 ريال نقدًا، حسب قواعد استحقاق الفريق في التاريخ المحدد.</p>}
   </>}
   <p>إجمالي السيارة: <strong>{formatCurrency(Number(cash||0)+Number(card||0))}</strong></p>
   <label className="form-label">سبب الإضافة المتأخرة<textarea required minLength={5} maxLength={500} disabled={busy||uncertain||!!impact} value={reason} onChange={e=>setReason(e.target.value)}/><CorrectionReasonHint value={reason}/></label>
   {openDay&&<p className="txt-muted text-sm">تُضاف السيارة إلى اليوم المحدد فقط، وتُحتسب أجورها وفق قواعد اليوم. راجع الموازنة ثم اعتمدها بالطريقة المعتادة.</p>}
   {impact&&<section className="rounded-xl border p-3 space-y-2" style={{borderColor:"#c27c14"}} role="alert" data-testid="archived-vehicle-impact">
    <strong className="txt-warning">⚠️ تعديل مالي استثنائي بعد الاعتماد</strong>
    <p className="text-sm">هذه العملية تؤثر على السجلات المعتمدة؛ استخدمها فقط عند نسيان تسجيل سيارة ولا تكررها دون ضرورة.</p>
    <p>اليوم: <strong>{impact.day}</strong> — {impact.day_status==="approved"?"معتمد":"بانتظار الاعتماد"}</p>
    <p>الشهر: <strong>{impact.period}</strong> — {impact.month_status==="approved"?"معتمد؛ سيعاد تحديثه واعتماده بإصدار جديد":impact.month_status==="reopened"?"معاد فتحه؛ ستحدث أرقامه دون اعتماده تلقائيًا":"غير معتمد؛ ستحدث أرقامه فقط"}</p>
    <p>عدد السيارات: {impact.cars} ← {impact.cars+1}</p>
    {method==="oil"&&<p style={{color:"#a3541f"}}>مصدر التحصيل: فاتورة الزيت</p>}
    <p>زيادة التحصيل: {formatCurrency(impact.add_cash+impact.add_card)} (نقد {formatCurrency(impact.add_cash)}، شبكة {formatCurrency(impact.add_card)})</p>
    <p>زيادة رصيد استحقاق الفريق: <strong>{formatCurrency(impact.crew_delta)}</strong> — لا تسجل دفعة صرف جديدة.</p>
    {impact.settlement_exists?<p className="text-xs">الفرق بعد الإضافة: نقد {formatCurrency(impact.cash_difference_after??0)}، شبكة {formatCurrency(impact.card_difference_after??0)}. لا تتغير مبالغ العد السابقة.</p>:<p className="text-xs">لا توجد مطابقة فعلية محفوظة لهذا اليوم؛ لن يُنشأ تقرير عد افتراضي.</p>}
    {!busy&&!uncertain&&<button type="button" className="btn-secondary w-full" onClick={()=>{setImpact(null);setError("");}}>رجوع لتعديل البيانات</button>}
   </section>}
   <CorrectionProgress reviewed={!!impact} busy={busy} committing={busy&&phase==="commit"} uncertain={uncertain}/>
   {busy&&<div role="status" aria-live="polite" className="rounded-xl border p-3 text-center" data-testid="archived-vehicle-loading">
    <span className="inline-block animate-spin rounded-full border-2 border-current border-t-transparent h-5 w-5" aria-hidden="true"/>
    <p>{phase==="review"?"جارٍ التحقق من اليومية والشهر ومستحقات الفريق…":"جارٍ حفظ السيارة وتحديث اليومية والشهر ورصيد الفريق… لا تغلق الصفحة حتى تظهر النتيجة."}</p>
   </div>}
   {error&&<p className="txt-danger text-sm" role="alert">{error}</p>}
   <button type="submit" className="btn-primary w-full" disabled={busy||!preset}>{busy?"جارٍ المعالجة":uncertain?"إعادة محاولة نفس الطلب":openDay?"إضافة السيارة":impact?"أوافق — تحديث اليومية والشهر":"مراجعة أثر الإضافة"}</button>
  </form>
 </Modal>;
}
