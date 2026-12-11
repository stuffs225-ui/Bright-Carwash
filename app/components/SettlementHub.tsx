"use client";
import {useState} from "react";
import {DaySettlementTab} from "./DaySettlementTab";
import {AccountingMonthsTab} from "./AccountingMonthsTab";
export function SettlementHub({active=true}:{active?:boolean}){
 const [section,setSection]=useState<"daily"|"monthly">("daily");
 const [monthlyOpened,setMonthlyOpened]=useState(false);
 return <div className="space-y-4">
  <nav className="carwash-inner-tabs crew-section-tabs two-section-tabs" aria-label="اعتماد الموازنة">
   <button type="button" className={section==="daily"?"active":""}
     aria-current={section==="daily"?"page":undefined}
     onClick={()=>setSection("daily")}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-14 5h3m4 0h3"/></svg><span>الموازنة اليومية</span></button>
   <button type="button" className={section==="monthly"?"active":""}
     aria-current={section==="monthly"?"page":undefined}
     onClick={()=>{setMonthlyOpened(true);setSection("monthly");}}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M7 14h2m3 0h2m3 0h1M7 17h2m3 0h2"/></svg><span>الموازنة الشهرية</span></button>
  </nav>
  <div hidden={section!=="daily"}><DaySettlementTab canApproveVariance active={active&&section==="daily"}/></div>
  {monthlyOpened&&<div hidden={section!=="monthly"}><AccountingMonthsTab/></div>}
 </div>;
}
