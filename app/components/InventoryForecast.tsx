"use client";
import {useCallback,useEffect,useMemo,useState} from "react";
import {formatCurrency} from "@/lib/business";
import {fetchAllRows} from "@/lib/fetchAll";
import {materialPurchaseInsights} from "@/lib/materialPurchaseInsights";
import {riyadhDate} from "@/lib/expenseDates";
import {supabase} from "@/lib/supabaseClient";
import type {Expense} from "@/lib/types";

const dateLabel=(day:string)=>new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn",{
 day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Riyadh"
}).format(new Date(day+"T12:00:00+03:00"));

export function InventoryForecast(){
 const [rows,setRows]=useState<Expense[]>([]);
 const [error,setError]=useState(false);
 const [loaded,setLoaded]=useState(false);
 const load=useCallback(async()=>{
  try{
   const data=await fetchAllRows<Expense>((from,to)=>supabase.from("expenses")
    .select("id,expense_type,amount,notes,occurred_at").is("deleted_at",null)
    .order("occurred_at",{ascending:false}).order("id").range(from,to));
   setRows(data);setLoaded(true);setError(false);
  }catch{setError(true);}
 },[]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  const refresh=()=>void load();
  document.addEventListener("visibilitychange",refresh);
  window.addEventListener("carwash:data-changed",refresh);
  return()=>{document.removeEventListener("visibilitychange",refresh);window.removeEventListener("carwash:data-changed",refresh);};
 },[load]);
 const today=riyadhDate();
 const insights=useMemo(()=>materialPurchaseInsights(rows,today),[rows,today]);
 return <section className="space-y-3">
  <div className="card flex items-start justify-between gap-3">
   <div>
    <h2 className="section-title mb-1">توقع نفاد المواد</h2>
    <p className="txt-muted text-sm">تقدير من سجل المصروفات. كل شراء مسجّل يبدأ دورة جديدة. موعد الشراء مبني على الفاصل المعتاد في آخر دورات الشراء.</p>
   </div>
   <button type="button" className="btn-secondary text-sm" onClick={()=>void load()}>تحديث</button>
  </div>
  {error&&<p role="alert" className="txt-warning text-sm">تعذر تحديث سجل المشتريات.</p>}
  {!loaded&&!error&&<p role="status" className="txt-muted">جارٍ تحميل سجل المشتريات…</p>}
  {loaded&&!insights.length&&<p className="card txt-muted">ستظهر التوقعات بعد تسجيل مشتريات المواد في المصروفات.</p>}
  <div className="grid gap-3 md:grid-cols-2">
   {insights.map(item=><article key={item.id} className="card space-y-3">
    <div className="flex flex-wrap justify-between items-start gap-2">
     <h3 className="font-bold text-lg">{item.name}</h3>
     <span className={item.daysRemaining!==null&&item.daysRemaining<=2?"txt-warning text-sm":"txt-muted text-sm"}>
      {item.daysRemaining===null?"السجل غير كافٍ للتوقع":item.daysRemaining<0?"تجاوز الموعد المتوقع بـ "+(-item.daysRemaining)+" يوم":
       item.daysRemaining===0?"موعد الشراء المتوقع اليوم":"باقي تقريبًا "+item.daysRemaining+" يوم"}
     </span>
    </div>
    {item.typicalDays!==null&&item.typicalDays>0&&item.daysRemaining!==null&&<div><div className="modern-section-head text-xs"><span>مرور دورة الشراء المقدرة</span><strong>{Math.round(Math.max(0,Math.min(100,(1-item.daysRemaining/item.typicalDays)*100)))}%</strong></div><div className="expense-type-track"><span style={{width:Math.max(0,Math.min(100,(1-item.daysRemaining/item.typicalDays)*100))+"%"}}/></div><small className="txt-muted">تقدير زمني وليس قياسًا لكمية المخزون</small></div>}
    <dl className="grid grid-cols-2 gap-2 text-sm">
     <div><dt className="txt-muted">آخر شراء مسجّل</dt><dd className="font-semibold">{dateLabel(item.latestDay)}</dd></div>
     <div><dt className="txt-muted">موعد الشراء المتوقع</dt><dd className="font-semibold">{item.expectedDay?dateLabel(item.expectedDay):"—"}</dd></div>
     <div><dt className="txt-muted">آخر تكلفة</dt><dd className="font-semibold">{item.latestCost===null?"ضمن فاتورة مشتركة":formatCurrency(item.latestCost)}</dd></div>
     <div><dt className="txt-muted">متوسط آخر ٨ فواتير منفردة</dt><dd className="font-semibold">{item.avgCost===null?"—":formatCurrency(item.avgCost)}</dd></div>
     <div><dt className="txt-muted">الفاصل المعتاد</dt><dd className="font-semibold">{item.typicalDays===null?"—":item.typicalDays+" يوم"}</dd></div>
     <div><dt className="txt-muted">المشتريات المسجّلة</dt><dd className="font-semibold">{item.purchases}</dd></div>
     {item.individualPurchases>0&&<div><dt className="txt-muted">تكلفة الفواتير المنفردة خلال ٣٠ يومًا</dt>
      <dd className="font-semibold">{formatCurrency(item.total30Days)}</dd></div>}
    </dl>
   </article>)}
  </div>
 </section>;
}
