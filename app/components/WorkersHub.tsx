"use client";
import {useState} from "react";
import {ReorderableTabs} from "./ReorderableTabs";
import {NavIcon,type NavIconName} from "./NavIcon";
import {CrewPayroll} from "./CrewPayroll";
import {WorkersTab} from "./WorkersTab";
import {CrewBonusesTab} from "./CrewBonusesTab";

type Section="workers"|"bonuses"|"payroll";
export function WorkersHub(){
 const [view,setView]=useState<Section>("workers");
 return <div className="space-y-3" dir="rtl">
  <ReorderableTabs items={[{"id":"workers","label":"العمال والحسابات"},{"id":"payroll","label":"أجور الفريق"},{"id":"bonuses","label":"مكافآت الفريق"}].map(t=>({id:t.id as "workers"|"payroll"|"bonuses",label:t.label,icon:<NavIcon name={t.id as NavIconName}/>}))} active={view} onSelect={setView} storageKey="bright_carwash_workers_tab_order_v1" label="العمال والرواتب" className="carwash-inner-tabs crew-section-tabs" testId="crew-section-tabs"/>
  <div className="carwash-inner-panel" hidden={view!=="workers"}><WorkersTab/></div>
  {view==="payroll"&&<div className="carwash-inner-panel"><CrewPayroll manager/></div>}
  {view==="bonuses"&&<div className="carwash-inner-panel"><CrewBonusesTab/></div>}
  <details className="rounded-xl border p-3 text-sm" style={{borderColor:"var(--border)"}}>
   <summary className="cursor-pointer txt-muted">كيف تُحسب مستحقات الفريق؟</summary>
   <p className="mt-2">يُحسب للفريق 5 ر.س للسيارة بقيمة 15 ر.س، و10 ر.س لبقية السيارات، وتُسجّل المستحقات على مستوى الفريق. تسجَّل الدفعة عند الصرف من تبويب أجور الفريق.</p>
  </details>
 </div>;
}
