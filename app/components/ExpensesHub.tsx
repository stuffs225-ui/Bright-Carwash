"use client";
import {useState} from "react";
import {ReorderableTabs} from "./ReorderableTabs";
import {NavIcon,type NavIconName} from "./NavIcon";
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
  <ReorderableTabs items={[{"id":"expenses","label":"المصروفات"},{"id":"inventory","label":"المخزون والمواد"},{"id":"review","label":"مراجعة المصروفات"}].map(t=>({id:t.id as "expenses"|"inventory"|"review",label:t.label,icon:<NavIcon name={t.id as NavIconName}/>}))} active={tab} onSelect={setTab} storageKey="bright_carwash_expenses_tab_order_v1" label="المصروفات والمخزون" className="carwash-inner-tabs crew-section-tabs" testId="expense-section-tabs"/>
  <div key={tab} className="carwash-inner-panel space-y-4">{tab==="expenses"?<ExpensesTab/>:tab==="inventory"?<>
   <InventoryForecast/>
   <details className="card" onToggle={event=>setManualOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">إدارة المخزون اليدوية</summary>
    {manualOpen&&<div className="mt-3"><InventoryTab/></div>}
   </details>
  </>:<ExpenseReviewPanel/>}</div>
 </div>;
}
