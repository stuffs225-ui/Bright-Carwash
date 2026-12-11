"use client";
import {useMemo,useState} from "react";
import {ChevronLeft} from "lucide-react";
import {Modal} from "./Modal";
import type {Expense} from "@/lib/types";
import {AR_GREGORIAN_LOCALE,formatCurrency} from "@/lib/business";
import {expenseCategoryDetails,expenseMonthKey} from "@/lib/expenseCategoryDetails";
const monthLabel=(key:string)=>new Date(key+"-01T12:00:00+03:00").toLocaleDateString(AR_GREGORIAN_LOCALE,{timeZone:"Asia/Riyadh",month:"long",year:"numeric"});
const dateLabel=(stamp:string)=>new Date(stamp).toLocaleDateString(AR_GREGORIAN_LOCALE,{timeZone:"Asia/Riyadh",day:"numeric",month:"long",year:"numeric"});
const sources:Record<string,string>={cash:"كاش",network:"شبكة",bank:"تحويل",other:"مصدر آخر"};
function ExpenseRows({rows}:{rows:Expense[]}){
 const [limit,setLimit]=useState(20);
 return <div className="space-y-2">
  {rows.length===0&&<p className="txt-muted text-sm">لا توجد مصروفات من هذا النوع في الفترة المحددة.</p>}
  {rows.slice(0,limit).map(e=>{const source=(e as Expense&{payment_source?:string|null}).payment_source;return <div className="expense-record-card flex justify-between gap-3" key={e.id} data-testid="category-expense-record">
   <div className="min-w-0"><strong className="block break-words">{e.notes?.trim()||"لا يوجد وصف مسجل"}</strong><p className="txt-muted text-xs">{dateLabel(e.occurred_at)}{source&&sources[source]?" · "+sources[source]:""}</p></div>
   <strong className="txt-expense shrink-0" dir="ltr">{formatCurrency(e.amount)}</strong>
  </div>;})}
  {rows.length>limit&&<button className="btn-secondary w-full" type="button" onClick={()=>setLimit(n=>n+20)}>عرض المزيد ({rows.length-limit})</button>}
 </div>;
}
export function ExpenseCategoryDetail({category,initialMonth,expenses,onClose}:{category:string;initialMonth:string;expenses:Expense[];onClose:()=>void}){
 const [mode,setMode]=useState<"month"|"year">("month");
 const [month,setMonth]=useState(initialMonth),[year,setYear]=useState(initialMonth.slice(0,4)),[openMonth,setOpenMonth]=useState<string|null>(null);
 const months=useMemo(()=>[...new Set([initialMonth,...expenses.map(expenseMonthKey)])].filter(Boolean).sort().reverse(),[expenses,initialMonth]);
 const years=[...new Set(months.map(m=>m.slice(0,4)))];
 const period=mode==="month"?month:year;
 const result=useMemo(()=>expenseCategoryDetails(expenses,category,period),[expenses,category,period]);
 return <Modal title={"تفاصيل "+category} onClose={onClose}>
  <div className="space-y-3" data-testid="expense-category-detail">
   <div className="grid grid-cols-2 gap-2">
    <button type="button" className={mode==="month"?"btn-primary":"btn-secondary"} aria-pressed={mode==="month"} onClick={()=>{setMode("month");setOpenMonth(null);}}>خلال الشهر</button>
    <button type="button" className={mode==="year"?"btn-primary":"btn-secondary"} aria-pressed={mode==="year"} onClick={()=>{setYear(month.slice(0,4));setMode("year");setOpenMonth(null);}}>خلال السنة</button>
   </div>
   {mode==="month"?<select aria-label="شهر تفاصيل المصروف" value={month} onChange={e=>setMonth(e.target.value)}>{months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select>:<select aria-label="سنة تفاصيل المصروف" value={year} onChange={e=>{setYear(e.target.value);setOpenMonth(null);}}>{years.map(y=><option key={y} value={y}>{y}</option>)}</select>}
   <div className="grid grid-cols-2 gap-2">
    <div className="modern-mini-stat"><span>إجمالي {mode==="month"?"الشهر":"السنة"}</span><strong dir="ltr" data-testid="category-expense-total">{formatCurrency(result.total)}</strong></div>
    <div className="modern-mini-stat"><span>عدد العمليات</span><strong data-testid="category-expense-count">{result.rows.length}</strong></div>
   </div>
   {mode==="month"?<ExpenseRows key={period} rows={result.rows}/>:result.months.length===0?<p className="txt-muted">لا توجد مصروفات من هذا النوع في هذه السنة.</p>:result.months.map(m=><div className="rounded-xl border p-3" key={m.key}>
    <button type="button" className="w-full flex items-center justify-between text-start gap-2" data-testid="category-month" data-month={m.key} aria-expanded={openMonth===m.key} onClick={()=>setOpenMonth(old=>old===m.key?null:m.key)}>
     <span><strong>{monthLabel(m.key)}</strong><small className="block txt-muted">{m.rows.length} عملية</small></span><strong dir="ltr">{formatCurrency(m.total)}</strong><ChevronLeft size={18} aria-hidden="true" className={openMonth===m.key?"rotate-[-90deg]":""}/>
    </button>
    {openMonth===m.key&&<div className="mt-3"><ExpenseRows rows={m.rows}/></div>}
   </div>)}
   <p className="text-xs txt-muted">التفاصيل مأخوذة من سجل المصروفات نفسه، وأي تعديل يتم من سجل المصروفات.</p>
  </div>
 </Modal>;
}
