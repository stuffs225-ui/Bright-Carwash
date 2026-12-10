"use client";
import {useState} from "react";
import {CrewPayroll} from "./CrewPayroll";
import {WorkersTab} from "./WorkersTab";
import {CrewBonusesTab} from "./CrewBonusesTab";

type Section="workers"|"bonuses"|"payroll";
export function WorkersHub(){
 const [view,setView]=useState<Section>("workers");
 return <div className="space-y-3" dir="rtl">
  <nav className="carwash-inner-tabs" aria-label="العمال والرواتب">
   <button type="button" className={view==="workers"?"active":""}
    aria-current={view==="workers"?"page":undefined}
    onClick={()=>setView("workers")}>العمال والحسابات</button>
   <button type="button" className={view==="payroll"?"active":""}
    aria-current={view==="payroll"?"page":undefined}
    onClick={()=>setView("payroll")}>أجور الفريق</button>
   <button type="button" className={view==="bonuses"?"active":""}
    aria-current={view==="bonuses"?"page":undefined}
    onClick={()=>setView("bonuses")}>مكافآت الفريق</button>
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
