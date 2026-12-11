"use client";
import {useState} from "react";
import {ReorderableTabs} from "./ReorderableTabs";
import {NavIcon,type NavIconName} from "./NavIcon";
import {DaySettlementTab} from "./DaySettlementTab";
import {AccountingMonthsTab} from "./AccountingMonthsTab";
export function SettlementHub({active=true}:{active?:boolean}){
 const [section,setSection]=useState<"daily"|"monthly">("daily");
 const [monthlyOpened,setMonthlyOpened]=useState(false);
 return <div className="space-y-4">
  <ReorderableTabs items={[{"id":"daily","label":"الموازنة اليومية"},{"id":"monthly","label":"الموازنة الشهرية"}].map(t=>({id:t.id as "daily"|"monthly",label:t.label,icon:<NavIcon name={t.id as NavIconName}/>}))} active={section} onSelect={next=>{if(next==="monthly")setMonthlyOpened(true);setSection(next);}} storageKey="bright_carwash_settlement_tab_order_v1" label="اعتماد الموازنة" className="carwash-inner-tabs crew-section-tabs two-section-tabs" testId="settlement-section-tabs"/>
  <div className="carwash-inner-panel" hidden={section!=="daily"}><DaySettlementTab canApproveVariance active={active&&section==="daily"}/></div>
  {monthlyOpened&&<div className="carwash-inner-panel" hidden={section!=="monthly"}><AccountingMonthsTab/></div>}
 </div>;
}
