"use client";
import {useState} from "react";
import {CrewPayroll} from "./CrewPayroll";
import {WorkersTab} from "./WorkersTab";
import {CrewBonusesTab} from "./CrewBonusesTab";

type Section="workers"|"bonuses"|"payroll";
export function WorkersHub(){
 const [view,setView]=useState<Section>("workers");
 return <div className="space-y-3" dir="rtl">
  <nav className="carwash-inner-tabs crew-section-tabs" aria-label="العمال والرواتب" data-testid="crew-section-tabs">
   {([{id:"workers",label:"العمال والحسابات",icon:"workers"},{id:"payroll",label:"أجور الفريق",icon:"payroll"},{id:"bonuses",label:"مكافآت الفريق",icon:"bonus"}] as const).map(tab=><button key={tab.id} type="button" className={view===tab.id?"active":""} aria-current={view===tab.id?"page":undefined} onClick={()=>setView(tab.id)}>
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
     {tab.icon==="workers"?<><circle cx="9" cy="7" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5v1"/></>:tab.icon==="payroll"?<><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="12" cy="12" r="3"/><path d="M6 12h1m10 0h1"/></>:<><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8C5 8 5 3 8 3c2 0 4 5 4 5zm0 0c7 0 7-5 4-5-2 0-4 5-4 5z"/></>}
    </svg><span>{tab.label}</span>
   </button>)}
  </nav>
  <div hidden={view!=="workers"}><WorkersTab/></div>
  {view==="payroll"&&<CrewPayroll manager/>}
  {view==="bonuses"&&<CrewBonusesTab/>}
  <details className="rounded-xl border p-3 text-sm" style={{borderColor:"var(--border)"}}>
   <summary className="cursor-pointer txt-muted">كيف تُحسب مستحقات الفريق؟</summary>
   <p className="mt-2">يُحسب للفريق 5 ر.س للسيارة بقيمة 15 ر.س، و10 ر.س لبقية السيارات، وتُسجّل المستحقات على مستوى الفريق. تسجَّل الدفعة عند الصرف من تبويب أجور الفريق.</p>
  </details>
 </div>;
}
