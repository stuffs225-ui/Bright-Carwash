"use client";
import {isVisibleCrewBonus} from "@/lib/crewBonusVisibility";
import {Modal} from "./Modal";
import {useCallback,useEffect,useRef,useState} from "react";
import {supabase} from "@/lib/supabaseClient";
import {CrewCorrectionDialog,type CrewCorrectionItem} from "./CrewCorrectionDialog";
import {workerDate,workerMoney,workerText,type WorkerLocale} from "@/lib/workerI18n";

import {WorkerMonthlyPayroll} from "./WorkerMonthlyPayroll";
import type {PayrollStatement as Statement} from "@/lib/payrollMonths";

export function CrewPayroll({token,locale="ar",manager=false,refreshKey=0,readOnly=false}:{
 token?:string;locale?:WorkerLocale;manager?:boolean;refreshKey?:number;readOnly?:boolean;
}){
 const t=(key:Parameters<typeof workerText>[1])=>workerText(locale,key);
 const [statement,setStatement]=useState<Statement|null>();
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [showPay,setShowPay]=useState(false);
 const [opening,setOpening]=useState("");
 const [cash,setCash]=useState("");
 const [bank,setBank]=useState("");
 const [note,setNote]=useState("");
 const [limit,setLimit]=useState(7);
 const [correction,setCorrection]=useState<CrewCorrectionItem|null>(null);
 const requestId=useRef<{id:string;payload:string}>();
 const saving=useRef(false);
 const refresh=useCallback(async()=>{
  try{
   const headers:Record<string,string>={"content-type":"application/json"};
   if(manager){
    const {data:{session}}=await supabase.auth.getSession();
    if(!session)throw Error();
    headers.authorization="Bearer "+session.access_token;
   }
   const res=await fetch("/api/worker-links/payroll",{method:"POST",headers,
    body:JSON.stringify(token?{token}:{}),cache:"no-store"});
   if(!res.ok){
    if(res.status===403)setStatement(undefined);
    throw Error();
   }
   const result=await res.json();
   setStatement(result.statement);
   setError("");
  }catch{setError(workerText(locale,"payroll.loadError"));}
 },[token,manager,locale]);
 useEffect(()=>{void refresh();},[refresh,refreshKey]);
 useEffect(()=>{
  const update=()=>{if(!document.hidden&&navigator.onLine)void refresh();};
  const timer=window.setInterval(update,20000);
  document.addEventListener("visibilitychange",update);
  window.addEventListener("online",update);
  window.addEventListener("carwash:data-changed",update);
  return()=>{
   clearInterval(timer);
   document.removeEventListener("visibilitychange",update);
   window.removeEventListener("online",update);
   window.removeEventListener("carwash:data-changed",update);
  };
 },[refresh]);
 const bonusLabels=locale==="ar"?{wages:"أجور السيارات",bonus:"مكافآت الفريق",ledger:"سجل المكافآت ضمن المستحقات"}:locale==="en"?{wages:"Vehicle wages",bonus:"Team bonuses",ledger:"Bonus accrual history"}:{wages:"Kuɗin aikin mota",bonus:"Karin kuɗin ƙungiya",ledger:"Tarihin karin kuɗi"};
 const lastPayout=statement?.payments[0]?.date||statement?.startsOn;
 const suggested=lastPayout
  ? new Date(Date.parse(lastPayout+"T00:00:00Z")+7*86400000).toISOString().slice(0,10)
  : null;
 const total=Math.round((Number(cash)+Number(bank))*100)/100;
 async function save(){
  if(saving.current||readOnly)return;
  saving.current=true;setBusy(true);setError("");setNotice("");
  try{
   if(!statement){
    const {error:rpcError}=await supabase.rpc("carwash_setup_crew_payroll",{p_opening:Number(opening)});
    if(rpcError)throw rpcError;
    setNotice("تم بدء كشف أجور الفريق.");
    window.dispatchEvent(new Event("carwash:data-changed"));
   }else{
    const inputs={p_cash:Number(cash),p_bank:Number(bank),p_note:note.trim()};
    const payload=JSON.stringify(inputs);
    if(!requestId.current||requestId.current.payload!==payload)
     requestId.current={id:crypto.randomUUID(),payload};
    const {error:rpcError}=await supabase.rpc("carwash_pay_crew_balance",{p_id:requestId.current.id,...inputs});
    if(rpcError)throw rpcError;
    requestId.current=undefined;setCash("");setBank("");setNote("");
    setNotice("تم تسجيل الصرف.");setShowPay(false);
    window.dispatchEvent(new Event("carwash:data-changed"));
   }
   await refresh();
  }catch(e){
   const message=(e as {message?:string})?.message||"";
   setError(message.includes("must be open")?"يوم الصرف مقفل أو بانتظار الاعتماد.":
    message.includes("exceeds crew balance")?"المبلغ يتجاوز الرصيد المتاح. حدّث الكشف وحاول مرة أخرى.":
    "تعذر تأكيد العملية. راجع الكشف وأعد المحاولة بنفس المبلغ عند الحاجة.");
  }finally{saving.current=false;setBusy(false);}
 }
 return <section className="card space-y-4" aria-labelledby="crew-payroll-title">
  <div className="flex justify-between items-center gap-2">
   <h2 id="crew-payroll-title" className="section-title mb-0">{t("payroll.title")}</h2>
   <button type="button" className="btn-secondary" disabled={busy} onClick={()=>void refresh()}>{t("payroll.refresh")}</button>
  </div>
  {error&&<p className="txt-danger" role="alert">{error}</p>}
  {notice&&<p role="status" className="txt-cash">{notice}</p>}
  {statement===undefined&&!error&&<p role="status">{t("reg.loading")}</p>}
  {statement===null&&<p className="txt-muted">{t("payroll.unconfigured")}</p>}
  {manager&&!readOnly&&statement===null&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();void save();}}>
   <p className="text-sm">أدخل الرصيد المستحق للفريق حتى نهاية أمس، بعد خصم كل ما تم صرفه. سيبدأ احتساب السيارات آليًا من اليوم.</p>
   <label className="form-label">الرصيد الافتتاحي (ر.س)
    <input required type="number" min="0" max="100000" step="0.01" inputMode="decimal"
     value={opening} onChange={e=>setOpening(e.target.value)}/>
   </label>
   <button className="btn-primary" disabled={busy||opening===""}>اعتماد الرصيد وبدء الكشف</button>
  </form>}
  {statement&&!manager&&<WorkerMonthlyPayroll statement={statement} locale={locale}/>}
  {statement&&manager&&<>
   {Number(statement.opening)!==0&&<p className="txt-muted text-sm">{t("payroll.since")} {workerDate(statement.startsOn,locale)} · {t("payroll.opening")} {workerMoney(statement.opening)}</p>}
   <div className="modern-payroll-balance" data-negative={statement.balance<0}>
    <span>{statement.balance<0&&locale==="ar"?"زيادة في الصرف":t("payroll.balance")}</span>
    <strong dir="ltr">{workerMoney(statement.balance)}</strong>
    {statement.balance<0&&locale==="ar"&&<small>المصروف أكبر من الرصيد الافتتاحي والاستحقاقات؛ راجع سجل الصرف.</small>}
   </div>
   <div className="grid grid-cols-2 gap-2">{([["payroll.earned",statement.earned],["payroll.paid",statement.paid]] as const).map(([key,value])=><div key={key} className="modern-mini-stat"><span>{t(key)}</span><strong dir="ltr">{workerMoney(value)}</strong></div>)}</div>
   <div className="grid grid-cols-2 gap-2 text-sm">
    <div className="rounded-xl border p-3">{bonusLabels.wages}<strong className="block" dir="ltr">{workerMoney(statement.wages??statement.earned)}</strong></div>
    <div className="rounded-xl border p-3">{bonusLabels.bonus}<strong className="block" dir="ltr">{workerMoney(statement.bonusTotal??0)}</strong></div>
   </div>
   {manager&&!readOnly&&statement.balance>0&&<button type="button" className="btn-primary w-full" onClick={()=>setShowPay(true)}>صرف مستحقات الفريق</button>}
   {manager&&!readOnly&&showPay&&<Modal title="صرف مستحقات الفريق" onClose={()=>{if(!busy)setShowPay(false);}}><form className="space-y-3" onSubmit={e=>{e.preventDefault();void save();}}>
    <div className="flex justify-between gap-2 items-center">
     <h3 className="font-bold">صرف أجور الفريق والمكافآت</h3>
     <button className="btn-secondary" type="button" disabled={busy} onClick={()=>{setCash(String(statement.balance));setBank("");}}>كامل الرصيد نقدًا</button>
    </div>
    {suggested&&<p className="txt-muted text-sm">موعد الصرف الأسبوعي المقترح {workerDate(suggested,locale)}. تقدر تصرف في أي يوم حساب مفتوح.</p>}
    <div className="grid grid-cols-2 gap-2">
     <label className="form-label">نقدًا<input type="number" min="0" step="0.01" inputMode="decimal" value={cash} onChange={e=>setCash(e.target.value)}/></label>
     <label className="form-label">تحويل<input type="number" min="0" step="0.01" inputMode="decimal" value={bank} onChange={e=>setBank(e.target.value)}/></label>
    </div>
    <label className="form-label">مرجع الصرف (اختياري)<input maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label>
    <div className="modern-mini-stat"><span>الرصيد قبل الصرف: {workerMoney(statement.balance)}</span><strong>بعد الصرف: {workerMoney(Math.round((statement.balance-total)*100)/100)}</strong></div>
    {error&&<p role="alert" className="txt-danger text-sm">{error}</p>}
    <button className="btn-primary w-full" disabled={busy||total<=0||total>statement.balance}>{busy?"جارٍ تأكيد الصرف…":"تسجيل صرف "+workerMoney(total)}</button>
   </form></Modal>}
   {manager&&!readOnly&&<details className="rounded-xl border p-3 modern-disclosure" open><summary className="expense-section-summary">سجل الفريق الزمني</summary><div className="modern-timeline mt-3">{[
    ...statement.days.map(d=>({id:"day:"+d.date,date:d.date,at:d.date,label:"أجور السيارات",amount:d.earned,item:null as CrewCorrectionItem|null})),
    ...(statement.bonuses||[]).filter(isVisibleCrewBonus).map(b=>({id:"bonus:"+b.id,date:b.date,at:b.at,label:"مكافأة",amount:b.amount,item:{kind:"bonus",id:b.id,date:b.date,cash:b.amount,bank:0,note:b.reason,paid:b.paid} as CrewCorrectionItem})),
    ...statement.payments.map(p=>({id:"pay:"+p.id,date:p.date,at:p.at,label:"صرف",amount:-(p.cash+p.bank),item:p.id.startsWith("legacy:")?null:{kind:"payment",id:p.id,date:p.date,cash:p.cash,bank:p.bank,note:p.note} as CrewCorrectionItem}))
   ].sort((a,b)=>b.date.localeCompare(a.date)||b.at.localeCompare(a.at)).slice(0,limit).map(row=><div key={row.id} className="modern-ledger-row"><span className="modern-ledger-dot" data-out={row.amount<0}/><span className="flex-1">{row.label}<small>{workerDate(row.date,locale)}</small></span><strong dir="ltr">{row.amount>0?"+":""}{workerMoney(row.amount)}</strong>{row.item&&<button type="button" className="btn-secondary text-xs" onClick={()=>setCorrection(row.item)}>تفاصيل</button>}</div>)}</div></details>}
   <div className="grid gap-3 sm:grid-cols-2">
    <section className="rounded-xl border p-3">
     <h3 className="font-bold mb-2">{t("payroll.daily")}</h3>
     {statement.days.length===0&&<p className="txt-muted text-sm">{t("payroll.empty")}</p>}
     <ul className="divide-y">
      {statement.days.slice(0,limit).map(day=><li key={day.date} className="py-2 flex justify-between gap-2 text-sm">
       <span>{workerDate(day.date,locale)} <span className="block txt-muted">{workerText(locale,"days.carUnit",{n:day.cars})}
        {day.status!=="approved"&&" · "+t("payroll.open")}</span></span>
       <strong dir="ltr">{workerMoney(day.earned)}</strong>
      </li>)}
     </ul>
    </section>
    <section className="rounded-xl border p-3">
     <h3 className="font-bold mb-2">{t("payroll.history")}</h3>
     {statement.payments.length===0&&<p className="txt-muted text-sm">{t("payroll.empty")}</p>}
     <ul className="divide-y">
      {statement.payments.slice(0,limit).map(payment=><li key={payment.id} className="py-2 flex justify-between gap-2 text-sm">
       {manager&&!payment.id.startsWith("legacy:")?<button type="button" className="w-full flex justify-between gap-2 text-start" data-testid="crew-payment-detail" onClick={()=>setCorrection({kind:"payment",id:payment.id,date:payment.date,cash:payment.cash,bank:payment.bank,note:payment.note})}><span>{workerDate(payment.date,locale)}<span className="block txt-muted">{[payment.cash>0&&t("payroll.cash")+" "+workerMoney(payment.cash),payment.bank>0&&t("payroll.bank")+" "+workerMoney(payment.bank)].filter(Boolean).join(" · ")}</span></span><strong dir="ltr">{workerMoney(payment.cash+payment.bank)}</strong></button>:<><span>{workerDate(payment.date,locale)}<span className="block txt-muted">{[payment.cash>0&&t("payroll.cash")+" "+workerMoney(payment.cash),payment.bank>0&&t("payroll.bank")+" "+workerMoney(payment.bank)].filter(Boolean).join(" · ")}</span></span><strong dir="ltr">{workerMoney(payment.cash+payment.bank)}</strong></>}
      </li>)}
     </ul>
    </section>
   </div>
   {!!statement.bonuses?.filter(isVisibleCrewBonus).length&&<section className="rounded-xl border p-3">
    <h3 className="font-bold mb-2">{bonusLabels.ledger}</h3>
    <ul className="divide-y">{(statement.bonuses||[]).filter(isVisibleCrewBonus).slice(0,limit).map(b=><li key={b.id} className="py-2 flex justify-between gap-2 text-sm">
     {manager?<button type="button" className="flex-1 text-start" data-testid="crew-bonus-detail" onClick={()=>setCorrection({kind:"bonus",id:b.id,date:b.date,cash:b.amount,bank:0,note:b.reason,paid:b.paid})}>{workerDate(b.date,locale)} · {bonusLabels.bonus}<span className="block txt-muted">{b.reason}</span></button>:<span>{workerDate(b.date,locale)} · {bonusLabels.bonus}<span className="block txt-muted">{b.reason}</span></span>}
     <span className="text-end"><strong dir="ltr">{workerMoney(b.amount)}</strong>{locale==="ar"&&b.paid!==undefined&&<span className="block txt-muted text-xs">{b.paid>=b.amount?"مصروفة":b.paid>0?"مصروفة جزئيًا: "+workerMoney(b.paid):"غير مصروفة"}</span>}</span>
    </li>)}</ul>
   </section>}
   {(manager&&!readOnly?statement.days.length+statement.payments.length+(statement.bonuses?.filter(isVisibleCrewBonus).length??0):Math.max(statement.days.length,statement.payments.length,statement.bonuses?.filter(isVisibleCrewBonus).length??0))>limit&&
    <button type="button" className="btn-secondary" onClick={()=>setLimit(n=>n+14)}>{t("payroll.more")}</button>}
  </>}
  {manager&&correction&&<CrewCorrectionDialog item={correction} onClose={()=>setCorrection(null)} onSaved={async()=>{await refresh();setCorrection(null);setNotice("تم تصحيح القيد وتحديث الرصيد.");window.dispatchEvent(new Event("carwash:data-changed"));}}/>}
 </section>;
}
