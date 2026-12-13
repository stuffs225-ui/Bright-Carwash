"use client";
import {isVisibleCrewBonus} from "@/lib/crewBonusVisibility";

import {useEffect,useState} from "react";
import {payrollMonths,riyadhPayrollMonth,closeSnapshotMatches,type PayrollStatement} from "@/lib/payrollMonths";
import {workerDate,workerMoney,workerText,type WorkerLocale} from "@/lib/workerI18n";
type Month=ReturnType<typeof payrollMonths>["months"][number];
export function WorkerMonthlyPayroll({statement,locale}:{statement:PayrollStatement;locale:WorkerLocale}){
 const t=(key:Parameters<typeof workerText>[1])=>workerText(locale,key);
 const [current,setCurrent]=useState(()=>riyadhPayrollMonth());
 const [selected,setSelected]=useState<string|null>(null);
 useEffect(()=>{
  const update=()=>setCurrent(riyadhPayrollMonth());
  update();const timer=window.setInterval(update,15000);
  document.addEventListener("visibilitychange",update);
  return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",update);};
 },[]);
 const {months,reconciled}=payrollMonths(statement,current);
 const active=months.find(m=>m.key===current)!;
 const now=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Riyadh",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const day=now.find(p=>p.type==="year")?.value+"-"+now.find(p=>p.type==="month")?.value+"-"+now.find(p=>p.type==="day")?.value;
 const todayEarned=active.days.filter(d=>d.date===day).reduce((sum,d)=>sum+Number(d.earned),0);
 const archive=months.filter(m=>m.key!==current);
 const name=(key:string)=>new Intl.DateTimeFormat(locale==="ar"?"ar-SA-u-ca-gregory-nu-latn":locale==="ha-NG"?"ha-NG":"en-GB",{timeZone:"Asia/Riyadh",month:"long",year:"numeric",calendar:"gregory"}).format(new Date(key+"-01T12:00:00+03:00"));
 const money=(n:number)=><strong dir="ltr" className="block">{workerMoney(n)}</strong>;
 const details=(m:Month)=><div className="space-y-3 mt-3">
  <div className="grid grid-cols-2 gap-2">
   <div className="modern-mini-stat"><span>{t("payroll.monthWages")}</span>{money(m.wages)}</div>
   <div className="modern-mini-stat"><span>{t("payroll.monthBonuses")}</span>{money(m.bonus)}</div>
   <div className="modern-mini-stat"><span>{t("payroll.cash")}</span>{money(m.cash)}</div>
   <div className="modern-mini-stat"><span>{t("payroll.bank")}</span>{money(m.bank)}</div>
  </div>
  {reconciled&&<div className="grid grid-cols-2 gap-2">{m.opening!==0&&<div className="modern-mini-stat"><span>{t("payroll.carry")}</span>{money(m.opening)}</div>}<div className="modern-mini-stat"><span>{t("payroll.monthEndBalance")}</span>{money(m.balance)}</div></div>}
  <details className="rounded-xl border p-3"><summary className="font-bold cursor-pointer">{t("payroll.history")} ({m.payments.length})</summary>
   {m.payments.length===0?<p className="txt-muted mt-2">{t("payroll.empty")}</p>:<ul className="divide-y mt-2">{m.payments.map(p=><li key={p.id} className="py-2"><div className="flex justify-between gap-2"><span>{workerDate(p.date,locale)}</span>{money(Number(p.cash)+Number(p.bank))}</div><div className="text-sm txt-muted">{[Number(p.cash)>0&&t("payroll.cash")+" "+workerMoney(p.cash),Number(p.bank)>0&&t("payroll.bank")+" "+workerMoney(p.bank)].filter(Boolean).join(" · ")}</div></li>)}</ul>}
  </details>
  <details className="rounded-xl border p-3"><summary className="font-bold cursor-pointer">{t("payroll.daily")} ({m.days.length})</summary>
   {m.days.length===0?<p className="txt-muted mt-2">{t("payroll.empty")}</p>:<ul className="divide-y mt-2">{m.days.map(d=><li key={d.date} className="py-2 flex justify-between gap-2"><span>{workerDate(d.date,locale)}<small className="block txt-muted">{workerText(locale,"days.carUnit",{n:d.cars})}{d.status!=="approved"?" · "+t("payroll.open"):""}</small></span>{money(d.earned)}</li>)}</ul>}
  </details>
  {m.bonuses.filter(isVisibleCrewBonus).length>0&&<details className="rounded-xl border p-3"><summary className="font-bold cursor-pointer">{t("payroll.monthBonuses")} ({m.bonuses.filter(isVisibleCrewBonus).length})</summary><ul className="divide-y mt-2">{m.bonuses.filter(isVisibleCrewBonus).map(b=><li key={b.id} className="py-2 flex justify-between gap-2"><span>{workerDate(b.date,locale)}</span>{money(b.amount)}</li>)}</ul></details>}
 </div>;
 return <div className="space-y-3" data-testid="worker-monthly-payroll">
  <h3 className="font-bold">{t("payroll.currentMonth")} · {name(current)}</h3>
  <div className="modern-mini-stat"><span>{locale==="ar"?"أجور الغسيل المسجلة اليوم":locale==="en"?"Recorded wash wages today":"Kuɗin wanki na yau"}</span>{money(todayEarned)}</div>
  <div className="grid grid-cols-2 gap-2">
   <div className="modern-mini-stat"><span>{t("payroll.monthEarned")}</span>{money(active.earned)}</div>
   <div className="modern-mini-stat"><span>{t("payroll.monthPaid")}</span>{money(active.paid)}</div>
  </div>
  <div className="modern-payroll-balance" data-negative={statement.balance<0}><span>{t("payroll.totalOutstanding")}</span>{money(statement.balance)}<small>{t("payroll.carryNote")}</small></div>
  {!reconciled&&<p role="status" className="txt-muted text-sm">{t("payroll.monthReconcile")}</p>}
  <details className="rounded-xl border p-3"><summary className="font-bold cursor-pointer">{t("payroll.monthDetails")}</summary>{details(active)}</details>
  {archive.length>0&&<section className="space-y-2" aria-label={t("payroll.monthArchive")}><h3 className="font-bold">{t("payroll.monthArchive")}</h3>
   <p className="txt-muted text-xs">{t("payroll.archiveNote")}</p>
   {archive.map(m=><div className="rounded-xl border p-3" key={m.key}><button type="button" className="w-full flex justify-between gap-2 items-center text-start" aria-expanded={selected===m.key} onClick={()=>setSelected(s=>s===m.key?null:m.key)}><span><strong>{name(m.key)}</strong>{statement.closeStatus?.some(x=>x.period===m.key&&x.status==="approved"&&statement.closedMonths?.some(s=>s.period===m.key&&s.version===x.version&&closeSnapshotMatches(s,m)))&&<small className="block txt-cash">{locale==="ar"?"كشف معتمد":locale==="en"?"Approved statement":"An amince da bayanin"}</small>}<small className="block txt-muted">{t("payroll.monthPaid")}: {workerMoney(m.paid)}</small></span><span aria-hidden="true">{selected===m.key?"−":"+"}</span></button>{selected===m.key&&details(m)}</div>)}
  </section>}
 </div>;
}
