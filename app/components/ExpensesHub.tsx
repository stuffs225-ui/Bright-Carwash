"use client";
import {useState} from "react";
import {ExpensesTab} from "./ExpensesTab";
import {InventoryForecast} from "./InventoryForecast";
import {InventoryTab} from "./InventoryTab";
import {ExpenseReviewPanel} from "./ExpenseReviewPanel";
type Section="expenses"|"inventory"|"review";
export function ExpensesHub(){
 const [tab,setTab]=useState<Section>(()=>{
  if(typeof window==="undefined")return "expenses";
  const wanted=new URLSearchParams(window.location.search).get("section");
  return wanted==="inventory"?"inventory":wanted==="review"?"review":"expenses";
 });
 const [manualOpen,setManualOpen]=useState(false);
 return <div className="space-y-4" dir="rtl">
  <nav className="carwash-inner-tabs crew-section-tabs" aria-label="المصروفات والمخزون">
   <button type="button" className={tab==="expenses"?"active":""}
    aria-current={tab==="expenses"?"page":undefined}
    onClick={()=>setTab("expenses")}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h4"/></svg><span>المصروفات</span></button>
   <button type="button" className={tab==="inventory"?"active":""}
    aria-current={tab==="inventory"?"page":undefined}
    onClick={()=>setTab("inventory")}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10M7.5 5l9 4"/></svg><span>المخزون والمواد</span></button>
   <button type="button" className={tab==="review"?"active":""}
    aria-current={tab==="review"?"page":undefined}
    onClick={()=>setTab("review")}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M8 13l3 3 5-6"/></svg><span>مراجعة المصروفات</span></button>
  </nav>
  {tab==="expenses"?<ExpensesTab/>:tab==="inventory"?<>
   <InventoryForecast/>
   <details className="card" onToggle={event=>setManualOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">إدارة المخزون اليدوية</summary>
    {manualOpen&&<div className="mt-3"><InventoryTab/></div>}
   </details>
  </>:<ExpenseReviewPanel/>}
 </div>;
}
