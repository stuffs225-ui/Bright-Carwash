"use client";
import {CorrectionProgress} from "./CorrectionProgress";
import {useEffect,useRef,useState} from "react";
import {supabase} from "@/lib/supabaseClient";
import {formatCurrency} from "@/lib/business";
import type {Entry} from "@/lib/types";
import {Modal} from "./Modal";
import {CorrectionReasonHint} from "./CorrectionReasonHint";
type Impact={entry_id:string;day:string;day_status:string;period:string;month_status:string;month_version:number;cars:number;cash:number;card:number;remove_cash:number;remove_card:number;crew_delta:number;settlement_exists:boolean;cash_difference_after:number|null;card_difference_after:number|null};
type Receipt={ok:true;day:string;period:string;month_reapproved:boolean;crew_delta:number};
type Payload={p_entry:string;p_request:string;p_reason:string;p_confirmed_impact:Impact};
export function DeleteVehicleDialog({entry,onClose,onSaved}:{entry:Pick<Entry,"id"|"car_type"|"service_type"|"cash_paid"|"card_paid">;onClose:()=>void;onSaved:(receipt:Receipt)=>Promise<void>|void}){
 const [impact,setImpact]=useState<Impact|null>(null),[reason,setReason]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
 const pending=useRef<Payload|null>(null),lock=useRef(false);
 async function preview(){
  if(lock.current)return;lock.current=true;setBusy(true);setError("");setImpact(null);
  try{const {data,error}=await supabase.rpc("carwash_vehicle_delete_impact",{p_entry:entry.id});if(error||data?.entry_id!==entry.id)throw Error(error?.message||"تعذر قراءة أثر الحذف");setImpact(data);}
  catch(e){setError(e instanceof Error?e.message:"تعذر قراءة أثر الحذف");}
  finally{lock.current=false;setBusy(false);}
 }
 useEffect(()=>{void preview();},[entry.id]);
 async function save(){
  if(lock.current||!impact)return;
  if(!pending.current&&reason.trim().length<5){setError("سبب الحذف يجب أن يكون 5 أحرف على الأقل.");return;}
  const payload=pending.current??{p_entry:entry.id,p_request:crypto.randomUUID(),p_reason:reason.trim(),p_confirmed_impact:impact};
  pending.current=payload;lock.current=true;setBusy(true);setError("");
  try{
   const {data,error,status}=await supabase.rpc("carwash_delete_vehicle",payload);
   if(error){if(status>=400&&status<500&&status!==429){pending.current=null;setUncertain(false);setImpact(null);}throw Error(error.message);}
   if(!data?.ok)throw Error("لم يتأكد الحذف؛ أعد المحاولة بنفس الطلب");
   pending.current=null;setUncertain(false);await onSaved(data);
  }catch(e){setUncertain(!!pending.current);setError(e instanceof Error?e.message:"لم يتأكد الحذف");}
  finally{lock.current=false;setBusy(false);}
 }
 return <Modal title="حذف سيارة من السجل" onClose={()=>{if(!lock.current&&!pending.current)onClose();}}>
  <form className="space-y-3" onSubmit={e=>{e.preventDefault();void save();}}>
   <p>{entry.car_type} · {entry.service_type} — {formatCurrency(Number(entry.cash_paid)+Number(entry.card_paid))}</p>
   {impact&&<>
    <p className="txt-warning">{impact.day_status==="open"?"سيتم حذف السيارة من التحصيل وتحديث المستحقات.":"تنبيه: تعديل استثنائي على يوم معتمد أو بانتظار الاعتماد. استخدمه عند الضرورة فقط."}</p>
    <p>اليوم: {impact.day} · الشهر: {impact.period} ({impact.month_status==="approved"?"معتمد؛ سيصدر تقرير محدث":"غير معتمد"})</p>
    <p>السيارات: {impact.cars} ← {impact.cars-1}</p>
    <p>نقص الكاش: {formatCurrency(impact.remove_cash)} · نقص الشبكة: {formatCurrency(impact.remove_card)}</p>
    <p>تعديل استحقاق الفريق: {formatCurrency(impact.crew_delta)} (لا يغير ما سبق صرفه)</p>
    {impact.settlement_exists&&<p>فرق الموازنة بعد الحذف: نقد {formatCurrency(impact.cash_difference_after??0)}، شبكة {formatCurrency(impact.card_difference_after??0)}. مبالغ العد السابقة محفوظة.</p>}
    <p className="txt-muted text-xs">تبقى العملية الأصلية محفوظة في سجل التدقيق ولا تُحذف ماديًا.</p>
    <label className="form-label">سبب الحذف<textarea required minLength={5} maxLength={500} disabled={busy||uncertain} value={reason} onChange={e=>setReason(e.target.value)}/><CorrectionReasonHint value={reason}/></label>
   </>}
   <CorrectionProgress reviewed={!!impact} busy={busy} committing={busy&&!!impact} uncertain={uncertain}/>
   {error&&<p role="alert" className="txt-danger">{error}</p>}
   {!impact&&!busy&&<button type="button" className="btn-secondary w-full" onClick={()=>void preview()}>إعادة مراجعة الأثر</button>}
   {impact&&<button type="submit" className="btn-primary w-full" disabled={busy}>{busy?"جارٍ المعالجة":uncertain?"إعادة محاولة نفس الحذف":"أوافق — حذف السيارة وتحديث الحسابات"}</button>}
  </form>
 </Modal>;
}
