"use client";
import {useEffect,useRef,useState} from "react";
import {supabase} from "@/lib/supabaseClient";
import {formatCurrency} from "@/lib/business";
import {confirmRegistration} from "@/lib/registrationConfirmation";
import {PaymentMethodChoices,type NewPaymentMethod} from "./PaymentMethodChoices";
import {Modal} from "./Modal";
type Row={id:string;car_type:string;service_type:string;cash_paid:number;card_paid:number;collection_source:string;business_date:string|null;updated_at:string;discount_amount:number;addon_ids:unknown;one_time_base_price:number|null;one_time_service_name:string|null};
const label=(m:string)=>m==="cash"?"كاش":m==="card"?"شبكة":m==="oil"?"فاتورة الزيت":"دفع مختلط سابق";
const oldMethod=(r:Row)=>r.collection_source==="oil_invoice"?"oil":Number(r.cash_paid)>0&&Number(r.card_paid)>0?"mixed":Number(r.card_paid)>0?"card":"cash";
export function PaymentCorrectionDialog({entryId,onClose,onSaved}:{entryId:string;onClose:()=>void;onSaved:()=>Promise<void>|void}){
 const [row,setRow]=useState<Row|null>(null),[method,setMethod]=useState<NewPaymentMethod|null>(null),[reason,setReason]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[openDay,setOpenDay]=useState(false);
 const lock=useRef(false);
 async function read(){
  setLoading(true);setError("");setRow(null);setOpenDay(false);
  try{
   const {data,error}=await supabase.from("entries").select("id,car_type,service_type,cash_paid,card_paid,collection_source,business_date,updated_at,discount_amount,addon_ids,one_time_base_price,one_time_service_name").eq("id",entryId).is("deleted_at",null).maybeSingle();
   if(error||!data)throw Error(error?.message||"لم نجد العملية.");
   const r=data as Row;
   const day=await supabase.from("carwash_days").select("status").eq("business_date",r.business_date).maybeSingle();
   if(day.error)throw Error("تعذر التحقق من حالة اليومية.");
   setRow(r);setOpenDay(day.data?.status==="open");const old=oldMethod(r);setMethod(old==="mixed"?null:old as NewPaymentMethod);
  }catch(e){setError(e instanceof Error?e.message:"تعذر تحميل العملية");}
  finally{setLoading(false);}
 }
 useEffect(()=>{void read();},[entryId]);
 const total=row?Math.round((Number(row.cash_paid)+Number(row.card_paid))*100)/100:0;
 const oilAllowed=!!row&&total===20&&Number(row.discount_amount||0)===0&&Array.isArray(row.addon_ids)&&row.addon_ids.length===0&&row.one_time_base_price==null&&!row.one_time_service_name;
 async function save(){
  if(lock.current||!row||!openDay||!method||method===oldMethod(row)||reason.trim().length<5||method==="oil"&&!oilAllowed)return;
  lock.current=true;setBusy(true);setError("");
  try{
   if(!await confirmRegistration({variant:"financial",dir:"rtl",title:"تأكيد تصحيح طريقة الدفع",totalLabel:"الإجمالي ثابت",total:formatCurrency(total),rows:[["التاريخ",row.business_date||""],["قبل التصحيح",label(oldMethod(row))],["بعد التصحيح",label(method),method],["السبب",reason.trim()]],cancel:"رجوع",accept:"اعتماد التصحيح"}))return;
   const {data,error}=await supabase.rpc("carwash_correct_payment",{p_entry:row.id,p_expected_updated_at:row.updated_at,p_method:method,p_reason:reason.trim()});
   if(error||!data?.ok)throw Error(error?.message||"لم يتأكد حفظ التصحيح؛ أعد قراءة العملية.");
   await onSaved();
  }catch(e){setError(e instanceof Error?e.message:"تعذر التصحيح");}
  finally{lock.current=false;setBusy(false);}
 }
 return <Modal title="تصحيح طريقة الدفع" onClose={()=>{if(!lock.current)onClose();}}>
  <div className="space-y-3">
   {loading&&<p role="status">جارٍ تحميل العملية...</p>}
   {row&&<><p>{row.car_type} · {row.service_type} · {row.business_date}</p><div className="rounded-xl tone-emerald p-3 text-center"><span className="block text-xs">المبلغ لا يتغير</span><strong className="text-2xl">{formatCurrency(total)}</strong></div>
    <p className="text-sm">الطريقة الحالية: <strong>{label(oldMethod(row))}</strong></p>
    {!openDay?<p className="txt-warning">هذه اليومية ليست مفتوحة. لا يمكن تغيير طريقة الدفع من هذا المسار؛ يجب استخدام مسار تصحيح معتمد يحفظ نسخة الموازنة.</p>:<>
     <PaymentMethodChoices value={method} onChange={setMethod} disabled={busy} oilAllowed={oilAllowed} testId="correction-payment-choices"/>
     {!oilAllowed&&<p className="txt-muted text-xs">فاتورة الزيت متاحة فقط لغسلة عادية بقيمة 20 ريال دون خصم أو إضافات.</p>}
     <label className="form-label">سبب التصحيح<textarea value={reason} minLength={5} maxLength={250} disabled={busy} onChange={e=>setReason(e.target.value)}/></label>
     <p className="txt-muted text-xs">لا يغير التصحيح عدد السيارات أو إجمالي التحصيل أو استحقاق الفريق. تحفظ القيم السابقة واللاحقة في سجل التدقيق.</p>
     <button type="button" className="btn-primary w-full" disabled={busy||!method||method===oldMethod(row)||reason.trim().length<5} onClick={()=>void save()}>مراجعة التصحيح</button>
    </>}
   </>}
   {error&&<><p role="alert" className="txt-danger">{error}</p><button type="button" className="btn-secondary w-full" disabled={busy||loading} onClick={()=>void read()}>إعادة قراءة العملية</button></>}
  </div>
 </Modal>;
}
