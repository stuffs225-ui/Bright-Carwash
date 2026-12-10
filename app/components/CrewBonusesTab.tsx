"use client";

import {useCallback,useEffect,useRef,useState} from "react";
import {supabase} from "@/lib/supabaseClient";
import {showToast} from "@/lib/toast";
import {formatCurrency} from "@/lib/business";
import {riyadhDate} from "@/lib/expenseDates";
import {ArabicDateField,arabicDate} from "./ArabicDateField";

type CrewBonus = {id:string;shift_date:string;amount:number;reason:string;created_at:string;deleted_at:string|null};

/** Manager gives extra collective crew bonus; not a cash wage payment. */
export function CrewBonusesTab() {
  const [day,setDay]=useState(riyadhDate);
  const [amount,setAmount]=useState("");
  const [reason,setReason]=useState("");
  const [items,setItems]=useState<CrewBonus[]>([]);
  const [loading,setLoading]=useState(false);
  const [paidById,setPaidById]=useState<Record<string,number>|null>(null);
  const [error,setError]=useState("");
  const saving=useRef(false);
  const pending=useRef<{id:string;day:string;amount:number;reason:string}|null>(null);
  const refresh=useCallback(async()=>{
    const {data,error}=await supabase.from("crew_shift_bonuses")
      .select("id,shift_date,amount,reason,created_at,deleted_at")
      .order("created_at",{ascending:false}).limit(100);
    if(error) { setError("تعذر قراءة مكافآت الفريق: "+error.message);return; }
    setItems((data||[]) as CrewBonus[]);setError("");setPaidById(null);
    const {data:{session}}=await supabase.auth.getSession();
    if(!session)return;
    try{const response=await fetch("/api/worker-links/payroll",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+session.access_token},body:"{}",cache:"no-store"});
     if(!response.ok)return;
     const {statement}=await response.json();
     if(!Array.isArray(statement?.bonuses)||statement.bonuses.some((b:{paid?:number})=>typeof b.paid!=="number"))return;
     setPaidById(Object.fromEntries(statement.bonuses.map((b:{id:string;paid:number})=>[b.id,b.paid])));
    }catch{/* Fail closed: hide cancellation until payment status verified. */}
  },[]);
  useEffect(()=>{void refresh();},[refresh]);
  async function add(e:React.FormEvent){
    e.preventDefault();
    if(saving.current)return;
    const value=Number(amount);
    if(!Number.isFinite(value)||value<=0||Math.round(value*100)!==Math.round(value*10000)/100){
      showToast("اكتب مكافأة مالية صحيحة.", "warning");return;
    }
    if(reason.trim().length<5){showToast("اكتب سببًا واضحًا للمكافأة.","warning");return;}
    saving.current=true;setLoading(true);
    try{
     const {data:{user}}=await supabase.auth.getUser();
     if(!user)throw Error("تحقق من تسجيل الدخول.");
     const p=pending.current??{id:crypto.randomUUID(),day,amount:value,reason:reason.trim()};
     if(p.day!==day||p.amount!==value||p.reason!==reason.trim())throw Error("أعد المحاولة بنفس بيانات المكافأة السابقة قبل إدخال مكافأة أخرى.");
     pending.current=p;
     const {error}=await supabase.from("crew_shift_bonuses").insert({
      id:p.id,shift_date:p.day,amount:p.amount,reason:p.reason,created_by:user.id,
     });
     if(error){
      const {data:existing,error:readError}=await supabase.from("crew_shift_bonuses").select("id,shift_date,amount,reason,created_by,deleted_at").eq("id",p.id).maybeSingle();
      if(readError||!existing||existing.deleted_at||existing.created_by!==user.id||existing.shift_date!==p.day||Number(existing.amount)!==p.amount||existing.reason!==p.reason){
       if(!readError&&!existing&&error.code&&/^23|^22|^P0|^42501/.test(error.code)&&error.code!=="23505")pending.current=null;
       throw Error(error.message);
      }
     }
     pending.current=null;
     setAmount("");setReason("");showToast("تم حفظ المكافأة وإضافتها لرصيد مستحقات الفريق وفق تاريخ بدء الكشف.");
     window.dispatchEvent(new Event("carwash:data-changed"));void refresh();
    }catch(e){showToast(e instanceof Error?e.message:"تعذر تأكيد الحفظ؛ أعد المحاولة بنفس البيانات.","error");}
    finally{saving.current=false;setLoading(false);}
  }
  async function voidBonus(id:string){
    if(paidById?.[id]!==0)return;
    if(!confirm("إلغاء هذه المكافأة غير المصروفة؟ سيبقى سجل التغيير محفوظًا."))return;
    const {error}=await supabase.from("crew_shift_bonuses")
      .update({deleted_at:new Date().toISOString()}).eq("id",id);
    if(error){showToast(error.message,"error");return;}
    showToast("تم إلغاء المكافأة مع تحديث رصيد مستحقات الفريق.");window.dispatchEvent(new Event("carwash:data-changed"));void refresh();
  }
  return <div className="space-y-6">
    <section className="card">
      <h2 className="section-title">مكافأة للفريق</h2>
      <p className="txt-muted text-sm">تضاف المكافأة إلى رصيد الأجور المستحقة من تاريخ بدء كشف الفريق، وتُصرف مع الأجور دون تسجيل دفعة ثانية.</p>
      <form className="space-y-4 mt-4" onSubmit={add}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="form-label">تاريخ الوردية
            <ArabicDateField value={day} onChange={setDay} ariaLabel="تاريخ الوردية" max={riyadhDate()}/>
          </label>
          <label className="form-label">مكافأة الفريق (ر.س)
            <input type="number" min="0.01" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)} />
          </label>
        </div>
        <label className="form-label">السبب
          <textarea required rows={2} value={reason} onChange={e=>setReason(e.target.value)} placeholder="مثلاً التزام الفريق وجودة الخدمة" />
        </label>
        <button className="btn-primary w-full" disabled={loading} type="submit">إضافة مكافأة الوردية</button>
      </form>
    </section>
    <details className="card">
      <summary className="font-bold cursor-pointer">سجل المكافآت الإضافية ({items.filter(x=>!x.deleted_at).length})</summary>
      {error&&<p className="txt-danger text-sm">{error}</p>}
      {items.filter(x=>!x.deleted_at).length===0
        ? <p className="txt-muted">لا توجد مكافآت مسجلة.</p>
        : <div className="space-y-3">{items.filter(x=>!x.deleted_at).map(x=><div key={x.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
          <span>{arabicDate(x.shift_date)} — {formatCurrency(x.amount)} — {x.reason}</span>
          {paidById?.[x.id]===0?<button type="button" className="btn-secondary" onClick={()=>void voidBonus(x.id)}>إلغاء مع حفظ الأثر</button>:
           <span className="txt-muted text-xs">{(paidById?.[x.id]??0)>=Number(x.amount)?"مصروفة":(paidById?.[x.id]??0)>0?"مصروفة جزئيًا — لا يمكن الإلغاء":"حالة الصرف غير متحققة — الإلغاء غير متاح"}</span>}
        </div>)}</div>}
    </details>
  </div>;
}
