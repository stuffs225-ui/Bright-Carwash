"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "@/lib/supabaseClient";
import {formatCurrency} from "@/lib/business";
import {Modal} from "./Modal";
type Preset={id:string;car_type:string;service_type:string;amount:number};
type Payload={p_id:string;p_day:string;p_preset:string;p_cash:number;p_card:number;p_reason:string};
export function ArchivedVehicleDialog({day,onClose,onSaved}:{day:string;onClose:()=>void;onSaved:()=>void}){
 const [presets,setPresets]=useState<Preset[]>([]);
 const [preset,setPreset]=useState("");
 const [cash,setCash]=useState("");
 const [card,setCard]=useState("");
 const [reason,setReason]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const pending=useRef<Payload|null>(null);
 const inflight=useRef(false);
 const [uncertain,setUncertain]=useState(false);
 useEffect(()=>{let live=true;void (async()=>{
  const {data,error}=await supabase.from("entry_presets").select("id,car_type,service_type,amount").eq("active",true).order("sort_order");
  if(!live)return;
  if(error)setError("تعذر تحميل الخدمات: "+error.message);
  else setPresets(data||[]);
 })();return()=>{live=false;};},[]);
 function close(){if(!inflight.current&&!pending.current)onClose();}
 async function save(){
  if(inflight.current)return;
  const a=Number(cash),b=Number(card);
  if(!pending.current&&(!preset||!cash.trim()||!card.trim()||!Number.isFinite(a)||!Number.isFinite(b)||a<0||b<0||Math.abs(Math.round(a*100)-a*100)>1e-7||Math.abs(Math.round(b*100)-b*100)>1e-7||a+b<=0||a+b>5000||reason.trim().length<5)){
   setError("اختر الخدمة وأدخل الكاش والشبكة وسبب الإضافة.");return;
  }
  if(!navigator.onLine){setError("اتصل بالإنترنت لحفظ إضافة اليوم المعتمد.");return;}
  const payload=pending.current||{p_id:crypto.randomUUID(),p_day:day,p_preset:preset,p_cash:a,p_card:b,p_reason:reason.trim()};
  pending.current=payload;inflight.current=true;setBusy(true);setError("");
  try{
   const {data,error,status}=await supabase.rpc("carwash_add_archived_vehicle",payload);
   if(error){
    if(status>=400&&status<500){pending.current=null;setUncertain(false);}
    throw Error(error.message);
   }
   if(!data?.ok)throw Error("لم يتأكد الحفظ؛ أعد المحاولة بنفس الطلب.");
   pending.current=null;setUncertain(false);onSaved();
  }catch(e){setUncertain(!!pending.current);setError(e instanceof Error?e.message:"تعذر الحفظ؛ أعد المحاولة بنفس الطلب.");}
  finally{inflight.current=false;setBusy(false);}
 }
 return <Modal title="إضافة سيارة ليوم معتمد" onClose={close}>
  <form className="space-y-3" onSubmit={e=>{e.preventDefault();void save();}}>
   <p className="txt-muted text-sm">التاريخ {day} — 11:59 مساءً بتوقيت الرياض. يُحفظ وقت التسجيل الحقيقي في سجل التدقيق.</p>
   <label className="form-label">نوع السيارة والخدمة
    <select disabled={busy||uncertain} value={preset} onChange={e=>{
     setPreset(e.target.value);const p=presets.find(x=>x.id===e.target.value);
     setCash(p?String(p.amount):"");setCard(p?"0":"");
    }} required><option value="">اختر الخدمة</option>{presets.map(p=><option value={p.id} key={p.id}>{p.car_type} — {p.service_type} — {formatCurrency(p.amount)}</option>)}</select>
   </label>
   <div className="grid grid-cols-2 gap-2">
    <label className="form-label">نقد<input type="number" inputMode="decimal" min="0" step=".01" required disabled={busy||uncertain} value={cash} onChange={e=>setCash(e.target.value)}/></label>
    <label className="form-label">شبكة<input type="number" inputMode="decimal" min="0" step=".01" required disabled={busy||uncertain} value={card} onChange={e=>setCard(e.target.value)}/></label>
   </div>
   <p>إجمالي السيارة: <strong>{formatCurrency(Number(cash||0)+Number(card||0))}</strong></p>
   <label className="form-label">سبب الإضافة المتأخرة<textarea required minLength={5} maxLength={500} disabled={busy||uncertain} value={reason} onChange={e=>setReason(e.target.value)}/></label>
   <p className="txt-muted text-xs">سيُحدّث تحصيل اليوم دون تعديل النقد المعدود أو تقرير الشبكة السابق. الشهر المالي المعتمد يتطلب إعادة فتحه بالإجراء المالي المخصص.</p>
   {error&&<p className="txt-danger text-sm" role="alert">{error}</p>}
   <button type="submit" className="btn-primary w-full" disabled={busy}>{busy?"جارٍ الحفظ":uncertain?"إعادة محاولة نفس الطلب":"إضافة السيارة"}</button>
  </form>
 </Modal>;
}
