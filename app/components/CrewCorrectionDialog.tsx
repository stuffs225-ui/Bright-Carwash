"use client";
import {CorrectionProgress} from "./CorrectionProgress";
import {useRef,useState} from "react";
import {supabase} from "@/lib/supabaseClient";
import {formatCurrency} from "@/lib/business";
import {Modal} from "./Modal";
import {CorrectionReasonHint} from "./CorrectionReasonHint";
export type CrewCorrectionItem={kind:"payment"|"bonus";id:string;date:string;cash:number;bank:number;note?:string;paid?:number};
type Impact={day:string;period:string;month_status:string;month_version:number;balance_before:number;balance_after:number;allocated:number};
type Payload={p_request:string;p_kind:string;p_id:string;p_void:boolean;p_cash:number;p_bank:number;p_note:string;p_reason:string;p_confirmed:Impact};
export function CrewCorrectionDialog({item,onClose,onSaved}:{item:CrewCorrectionItem;onClose:()=>void;onSaved:()=>void|Promise<void>}){
 const [mode,setMode]=useState<"edit"|"void"|null>(null),[cash,setCash]=useState(String(item.cash)),[bank,setBank]=useState(String(item.bank)),[note,setNote]=useState(item.note||""),[reason,setReason]=useState(""),[impact,setImpact]=useState<Impact|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[uncertain,setUncertain]=useState(false);
 const lock=useRef(false),pending=useRef<Payload|null>(null);
 const money=(x:number)=>formatCurrency(x);
 const bonus=item.kind==="bonus";
 async function submit(){
  if(lock.current||!mode)return;
  const c=mode==="void"?0:Number(cash),b=mode==="void"?0:Number(bank);
  if(!pending.current&&(!Number.isFinite(c)||!Number.isFinite(b)||c<0||b<0||c+b>100000||(mode==="edit"&&c+b<=0)||reason.trim().length<5)){setError(reason.trim().length<5?"سبب التصحيح يجب أن يكون 5 أحرف على الأقل.":"راجع المبالغ المدخلة.");return;}
  lock.current=true;setBusy(true);setError("");
  const params={p_kind:item.kind,p_id:item.id,p_void:mode==="void",p_cash:c,p_bank:b,p_note:note.trim()};
  try{
   if(!impact&&!pending.current){
    const {data,error}=await supabase.rpc("crew_correction_preview",params);
    if(error||!data)throw Error(error?.message||"تعذر مراجعة الأثر");
    setImpact(data as Impact);return;
   }
   const payload=pending.current??{...params,p_request:crypto.randomUUID(),p_reason:reason.trim(),p_confirmed:impact!};
   pending.current=payload;
   const {data,error,status}=await supabase.rpc("crew_apply_correction",payload);
   if(error){if(status>=400&&status<500&&status!==429){pending.current=null;setImpact(null);setUncertain(false);}throw Error(error.message);}
   if(data?.ok!==true)throw Error("لم يتأكد الحفظ؛ أعد المحاولة بنفس الطلب.");
   pending.current=null;setUncertain(false);await onSaved();
  }catch(e){setUncertain(!!pending.current);setError(e instanceof Error?e.message:"تعذر تأكيد العملية");}
  finally{lock.current=false;setBusy(false);}
 }
 const frozen=busy||!!impact||uncertain;
 return <Modal title={bonus?"تفاصيل مكافأة الفريق":"تفاصيل صرف الفريق"} onClose={()=>{if(!lock.current&&!pending.current)onClose();}}>
  <div className="space-y-3">
   <div className="rounded-xl p-4 tone-emerald text-center"><span>{item.date}</span><strong className="block text-2xl" dir="ltr">{money(item.cash+item.bank)}</strong></div>
   {!bonus&&<>{item.cash>0&&<p>نقد: {money(item.cash)}</p>}{item.bank>0&&<p>تحويل: {money(item.bank)}</p>}</>}
   {item.note&&<p>{item.note}</p>}
   {bonus&&item.paid!==undefined&&<p>المصروف منها: {money(item.paid)}</p>}
   {!mode?<div className="grid grid-cols-2 gap-2"><button type="button" className="btn-secondary" onClick={()=>setMode("edit")}>تعديل</button><button type="button" className="btn-secondary txt-danger" onClick={()=>setMode("void")}>إلغاء مع حفظ الأثر</button></div>:
    <form className="space-y-3" onSubmit={e=>{e.preventDefault();void submit();}}>
     <strong>{mode==="void"?"إلغاء القيد":"تصحيح القيد"}</strong>
     <p className="txt-warning text-sm">هذا تصحيح محاسبي، وليس تحويلًا أو استردادًا للأموال. لا تعدّل مبلغًا صُرف فعليًا إلا عند تصحيح التسجيل. إذا زاد المصروف على الاستحقاق يظهر الفرق في الرصيد.</p>
     {mode==="edit"&&<><label className="form-label">{bonus?"المكافأة":"نقد"}<input type="number" min="0" step=".01" required value={cash} disabled={frozen} onChange={e=>setCash(e.target.value)}/></label>
      {!bonus&&<label className="form-label">تحويل<input type="number" min="0" step=".01" required value={bank} disabled={frozen} onChange={e=>setBank(e.target.value)}/></label>}
      <label className="form-label">{bonus?"سبب المكافأة":"مرجع الصرف"}<input maxLength={500} value={note} disabled={frozen} onChange={e=>setNote(e.target.value)}/></label></>}
     <label className="form-label">سبب التصحيح<textarea required minLength={5} maxLength={500} disabled={frozen} value={reason} onChange={e=>setReason(e.target.value)}/><CorrectionReasonHint value={reason}/></label>
     {impact&&<div className="rounded-xl border p-3 space-y-2" role="alert">
      <p>اليوم: {impact.day} · الشهر: {impact.period} ({impact.month_status==="approved"?"سيُحدّث ويُعاد اعتماده":"غير معتمد"})</p>
      <p>رصيد الفريق: {money(impact.balance_before)} ← <strong>{money(impact.balance_after)}</strong></p>
      <p>سيُعاد توزيع الصرف المسجل على المكافآت والأجور، مع حفظ سجل التعديل. لا تتغير مبيعات السيارات.</p>
     </div>}
     {error&&<p className="txt-danger" role="alert">{error}</p>}
     <CorrectionProgress reviewed={!!impact} busy={busy} committing={busy&&!!impact} uncertain={uncertain}/>
     {!busy&&!uncertain&&<button type="button" className="btn-secondary" onClick={()=>{setImpact(null);setError("");if(!impact)setMode(null);}}>رجوع</button>}
     <button type="submit" className="btn-primary w-full" disabled={busy}>{busy?"جارٍ المعالجة":uncertain?"إعادة محاولة نفس الطلب":impact?"أوافق — تحديث الحسابات":"مراجعة أثر التصحيح"}</button>
    </form>}
  </div>
 </Modal>;
}
