"use client";
import {useEffect,useMemo,useState} from "react";
import {supabase} from "@/lib/supabaseClient";
import type {AnalyticsAssumptions} from "@/lib/analyticsAssumptions";
import type {Entry,Expense} from "@/lib/types";
import {formatCurrency} from "@/lib/business";
import {riyadhDayKey} from "@/lib/carwashCalendarDay";
import {summarize,equalComparison,shiftDay,monthLast,monthForecast,hourlyActivity,periodRanks,expenseGroups,allocatedExpenses,fixedExpenseEligible,serviceMargins,breakEven,type Allocation} from "@/lib/executiveAnalytics";
const fmt=formatCurrency;
const days=["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
function Stat({label,value}:{label:string;value:string|number}){return <div className="modern-mini-stat"><span>{label}</span><strong dir="ltr">{value}</strong></div>}
export type DashboardSection="overview"|"performance"|"profitability"|"reports";
export function ExecutiveAnalytics({section,entries,expenses,today,onOpenDay}:{section:DashboardSection;entries:Entry[];expenses:Expense[];today:string;onOpenDay?:(d:string)=>void}){
 const [period,setPeriod]=useState("week"),[month,setMonth]=useState(today.slice(0,7)),[rank,setRank]=useState<"day"|"month">("day");
 const [materials,setMaterials]=useState<Record<string,number>>({});
 const [rent,setRent]=useState(""),[allocationStart,setAllocationStart]=useState(today.slice(0,7)),[allocationMonths,setAllocationMonths]=useState("12"),[plans,setPlans]=useState<Allocation[]>([]);
 const [assumptionsReady,setAssumptionsReady]=useState(false),[configMessage,setConfigMessage]=useState(""),[configBusy,setConfigBusy]=useState(false);
 useEffect(()=>{let live=true;void(async()=>{try{const {data:{session}}=await supabase.auth.getSession();if(!session)throw Error();const r=await fetch("/api/manager-analytics-assumptions",{headers:{authorization:"Bearer "+session.access_token},cache:"no-store"});if(!r.ok)throw Error();const data=await r.json();if(live){setMaterials(data.config.materials);setPlans(data.config.plans);setAssumptionsReady(true);}}catch{if(live)setConfigMessage("تعذر تحميل الافتراضات المحفوظة. يمكنك المحاكاة فقط حتى يتوفر الاتصال.");}})();return()=>{live=false;};},[]);
 async function saveAssumptions(){if(configBusy||!assumptionsReady)return;setConfigBusy(true);try{const {data:{session}}=await supabase.auth.getSession();if(!session)throw Error();const config:AnalyticsAssumptions={materials,plans};const r=await fetch("/api/manager-analytics-assumptions",{method:"POST",headers:{authorization:"Bearer "+session.access_token,"content-type":"application/json"},body:JSON.stringify(config),cache:"no-store"});if(!r.ok)throw Error();setConfigMessage("تم حفظ افتراضات التحليل. لم تتغير القيود المالية.");}catch{setConfigMessage("تعذر الحفظ. تحقق من القيم والقيود المختارة.");}finally{setConfigBusy(false);}}
 const [fixed,setFixed]=useState(""),[price,setPrice]=useState(""),[variable,setVariable]=useState(""),[workdays,setWorkdays]=useState("30");
 const start=period==="today"?today:period==="week"?shiftDay(today,-6):period==="year"?today.slice(0,4)+"-01-01":today.slice(0,7)+"-01";
 const mEnd=month===today.slice(0,7)?today:monthLast(month);
 // Each dependency invalidates only its own calculation; typing a material cost
 // no longer recalculates all historical comparisons or peak-hour analysis.
 const comparison=useMemo(()=>equalComparison(entries,expenses,start,today),[entries,expenses,start,today]);
 const todayTotals=useMemo(()=>summarize(entries,expenses,today,today),[entries,expenses,today]);
 const forecast=useMemo(()=>monthForecast(entries,expenses,today),[entries,expenses,today]);
 const heat=useMemo(()=>hourlyActivity(entries,shiftDay(today,-29),today),[entries,today]);
 const ranks=useMemo(()=>periodRanks(entries,expenses,today,rank),[entries,expenses,today,rank]);
 const income=useMemo(()=>summarize(entries,expenses,month+"-01",mEnd),[entries,expenses,month,mEnd]);
 const groups=useMemo(()=>expenseGroups(expenses,month),[expenses,month]);
 const margins=useMemo(()=>serviceMargins(entries,month+"-01",mEnd,materials),[entries,month,mEnd,materials]);
 const adjusted=useMemo(()=>allocatedExpenses(expenses,month,plans),[expenses,month,plans]);
 const data={comparison,today:todayTotals,forecast,heat,ranks,income,groups,margins,adjusted};
 const heatMax=Math.max(1,...data.heat.flat());
 const breakResult=[fixed,price,variable,workdays].every(v=>v.trim()!=="")?breakEven(Number(fixed),Number(price),Number(variable),Number(workdays)):null;
 const rents=useMemo(()=>expenses.filter(fixedExpenseEligible),[expenses]);
 const prevMonth=shiftDay(month+"-01",-1).slice(0,7);
 const previousIncome=useMemo(()=>summarize(entries,expenses,prevMonth+"-01",monthLast(prevMonth)),[entries,expenses,prevMonth]);
 if(section==="reports")return null;
 return <section className="card space-y-4 v3-executive carwash-inner-panel" data-testid="executive-analytics">
  <h2 className="section-title">{section==="overview"?"ملخص اليوم":section==="performance"?"الأداء والتحليلات":"الربحية والتكاليف"}</h2>
  {section==="overview"&&<>
  <div className="grid grid-cols-2 gap-2"><Stat label="إيرادات اليوم" value={fmt(data.today.revenue)}/><Stat label="السيارات" value={data.today.cars}/><Stat label="نقد" value={fmt(data.today.cash)}/><Stat label="شبكة" value={fmt(data.today.card)}/><Stat label="متوسط السيارة" value={fmt(data.today.avg)}/><Stat label="المصروفات المسجلة" value={fmt(data.today.expenses)}/></div>
  {onOpenDay&&<button className="btn-secondary w-full" onClick={()=>onOpenDay(today)}>فتح يوم العمل</button>}
  </>}
  {section==="performance"&&<>
  <details className="rounded-xl border p-3" open><summary className="font-bold cursor-pointer">مقارنة الفترات</summary><div className="space-y-2 mt-3"><select aria-label="فترة المقارنة" value={period} onChange={e=>setPeriod(e.target.value)}><option value="today">اليوم مقابل أمس</option><option value="week">آخر 7 أيام</option><option value="month">الشهر حتى اليوم</option><option value="year">السنة حتى اليوم</option></select><p className="text-xs txt-muted">{start} — {today} مقابل {data.comparison.priorStart} — {data.comparison.priorEnd} (اليوم الحالي غير مكتمل)</p>
   {(["revenue","cars","expenses","net"] as const).map(key=><div className="grid grid-cols-3 gap-2 border-b py-2 text-sm" key={key}><span>{{revenue:"الإيرادات",cars:"السيارات",expenses:"المصروفات",net:"النتيجة المسجلة"}[key]}</span><strong>{key==="cars"?data.comparison.current[key]:fmt(data.comparison.current[key])}</strong><span className="txt-muted">{key==="cars"?data.comparison.prior[key]:fmt(data.comparison.prior[key])}</span></div>)}</div></details>
  <details className="rounded-xl border p-3"><summary className="font-bold cursor-pointer">ساعات الذروة — آخر 30 يومًا</summary><p className="text-xs txt-muted mt-2">حسب وقت تسجيل العملية، لا وقت وصول السيارة. تستبعد إضافات 23:59 المتأخرة.</p><div className="overflow-x-auto mt-2"><table className="text-xs" style={{minWidth:640}}><thead><tr><th>اليوم</th>{Array.from({length:24},(_,h)=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.heat.map((row,i)=><tr key={i}><th>{days[i]}</th>{row.map((n,h)=><td key={h} title={days[i]+" "+h+":00 — "+n+" سيارة"} className="text-center p-1" style={{background:"rgba(46,139,109,"+(n/heatMax*0.55)+")"}}>{n||"·"}</td>)}</tr>)}</tbody></table></div></details>
  <div className="rounded-xl border p-3 space-y-2"><h3 className="font-bold">توقع إيرادات نهاية الشهر</h3><Stat label="التوقع (غير مضمون)" value={data.forecast.estimate===null?"بيانات غير كافية":fmt(data.forecast.estimate)}/><p className="text-xs txt-muted">متوسط الأيام التقويمية المكتملة × أيام الشهر؛ يتطلب 3 أيام مكتملة، ولا يمثل إيرادًا محققًا.</p></div>
  <details className="rounded-xl border p-3"><summary className="font-bold cursor-pointer">أفضل وأقل الفترات إيرادًا</summary><select aria-label="نوع ترتيب الفترات" value={rank} onChange={e=>setRank(e.target.value as "day"|"month")}><option value="day">الأيام المسجلة المكتملة</option><option value="month">الشهور المكتملة</option></select>{data.ranks.length?<div className="grid grid-cols-2 gap-2 mt-2"><Stat label={"الأعلى: "+data.ranks[0].key} value={fmt(data.ranks[0].revenue)}/><Stat label={"الأقل: "+data.ranks[data.ranks.length-1].key} value={fmt(data.ranks[data.ranks.length-1].revenue)}/></div>:<p className="txt-muted">لا توجد فترات مكتملة.</p>}</details>
  </>}
  {section==="profitability"&&<>
  <label className="form-label">شهر التحليل المالي<input type="month" value={month} max={today.slice(0,7)} onChange={e=>{if(e.target.value)setMonth(e.target.value);}}/></label>
  <details className="rounded-xl border p-3" open><summary className="font-bold cursor-pointer">قائمة الدخل الشهرية والتكلفة لكل سيارة</summary>
  <div className="grid grid-cols-2 gap-2"><Stat label="الإيراد المسجل" value={fmt(data.income.revenue)}/><Stat label="المصروفات المسجلة" value={fmt(data.income.expenses)}/><Stat label="النتيجة المسجلة" value={fmt(data.income.net)}/><Stat label="المصروف لكل سيارة" value={data.income.costPerCar===null?"غير متاح":fmt(data.income.costPerCar)}/></div>
  <p className="text-sm mt-2">تكلفة السيارة في الشهر السابق ({prevMonth}): {previousIncome.costPerCar===null?"غير متاح":fmt(previousIncome.costPerCar)}</p><p className="text-xs txt-muted mt-2">كشف إداري من القيود الحالية، وليس قائمة دخل مدققة. لا يخصم الأجور مرة أخرى؛ الدفعات والسلف القديمة تحتاج مراجعة قبل تصنيفها كمصروفات تشغيل.</p>
  <ul className="divide-y">{data.groups.map(x=><li key={x.name} className="flex justify-between py-2 text-sm"><span>{x.name}</span><strong>{fmt(x.amount)}</strong></li>)}</ul>
  <h3 className="font-bold mt-3">توزيع المصروفات الثابتة المدفوعة على فترة التغطية</h3><p className="text-xs txt-muted">محاكاة عرض فقط: اختر قيدًا أصليًا وحدد فترة العقد، يستبعد القيد من شهر الدفع ويضيف الحصة الشهرية؛ لا يغير السجل أو التحصيل.</p>
  <select aria-label="قيد المصروف الثابت" value={rent} onChange={e=>setRent(e.target.value)}><option value="">اختر قيد الإيجار</option>{rents.map(e=><option key={e.id} value={e.id}>{riyadhDayKey(e.occurred_at)} — {fmt(e.amount)} — {e.notes||""}</option>)}</select>
  <div className="grid grid-cols-2 gap-2"><label className="form-label">بداية التغطية<input type="month" value={allocationStart} onChange={e=>setAllocationStart(e.target.value)}/></label><label className="form-label">عدد الشهور<input type="number" min="1" max="60" value={allocationMonths} onChange={e=>setAllocationMonths(e.target.value)}/></label></div>
  <button className="btn-secondary" disabled={!rent||!allocationStart||!Number.isInteger(Number(allocationMonths))||Number(allocationMonths)<1||Number(allocationMonths)>60} onClick={()=>setPlans(old=>[...old.filter(p=>p.id!==rent),{id:rent,start:allocationStart,months:Number(allocationMonths)}])}>إضافة أو تعديل التوزيع</button>
  {plans.map(p=><div className="flex flex-wrap justify-between gap-2 py-2 border-b" key={p.id}><span className="text-sm">{rents.find(x=>x.id===p.id)?.expense_type||"قيد يحتاج مراجعة"} · {fmt(Number(rents.find(x=>x.id===p.id)?.amount||0))} · {p.start} / {p.months} شهر</span><button className="btn-secondary" onClick={()=>setPlans(old=>old.filter(x=>x.id!==p.id))}>إزالة</button></div>)}
  {plans.length>0&&data.adjusted.invalid===0&&<div className="grid grid-cols-2 gap-2 mt-2"><Stat label="حصة المصروفات الثابتة لهذا الشهر" value={fmt(data.adjusted.allocated)}/><Stat label="المصروف المعدل تقديريًا" value={fmt(data.adjusted.adjusted)}/><Stat label="النتيجة التقديرية" value={fmt(data.income.revenue-data.adjusted.adjusted)}/></div>}
  </details>
  <details className="rounded-xl border p-3"><summary className="font-bold cursor-pointer">ربحية الخدمات — {month}</summary><p className="text-xs txt-muted mt-2">هامش مساهمة تقديري: الإيراد ناقص أجور الغسيل المحسوبة وفق القاعدة الحالية وتكلفة المواد المباشرة التي تدخلها لكل سيارة. لا يشمل الإيجار والمكافآت والتكاليف العامة. لا يصنف الخدمات ذات بيانات ناقصة كربح فعلي.</p>
  {data.margins.map(x=><div key={x.name} className="border-b py-3 space-y-2"><strong>{x.name}</strong><p className="text-sm">{x.cars} سيارة · {fmt(x.revenue)} · أجور معلومة {x.knownWages}/{x.cars}</p><label className="form-label">مواد وتكاليف مباشرة لكل سيارة (ر.س)<input type="number" min="0" step=".01" value={materials[x.name]??""} onChange={e=>{const v=e.target.value;setMaterials(old=>{const n={...old};if(v===""||Number(v)<0)delete n[x.name];else n[x.name]=Number(v);return n;});}}/></label><div className="grid grid-cols-2 gap-2"><Stat label="هامش المساهمة" value={x.contribution===null?"بيانات ناقصة":fmt(x.contribution)}/><Stat label="المساهمة لكل سيارة" value={x.contribution===null?"غير متاح":fmt(x.contribution/x.cars)}/></div></div>)}
  </details>
  <details className="rounded-xl border p-3"><summary className="font-bold cursor-pointer">نقطة التعادل</summary><p className="text-xs txt-muted mt-2">أدخل التكاليف الثابتة والمتغيرة المتحققة. لا يعاد تسجيل أي مصروف.</p><div className="grid grid-cols-2 gap-2">{[{name:"الثابت شهريًا",value:fixed,set:setFixed},{name:"متوسط السعر",value:price,set:setPrice},{name:"المتغير لكل سيارة",value:variable,set:setVariable},{name:"أيام العمل",value:workdays,set:setWorkdays}].map(x=><label className="form-label" key={x.name}>{x.name}<input type="number" min="0" step=".01" value={x.value} onChange={e=>x.set(e.target.value)}/></label>)}</div><div className="grid grid-cols-2 gap-2"><Stat label="سيارات في الشهر" value={breakResult?.monthly??"غير متاح"}/><Stat label="سيارات في اليوم" value={breakResult?.daily??"غير متاح"}/></div></details>
  {data.adjusted.invalid>0&&<p className="txt-muted text-sm">توجد قيود توزيع غير صالحة؛ راجعها قبل اعتماد أي نتيجة تقديرية.</p>}
  <button className="btn-secondary w-full" disabled={!assumptionsReady||configBusy} onClick={()=>void saveAssumptions()}>حفظ افتراضات التحليل فقط</button>
  {configMessage&&<p role="status" className="text-sm txt-muted">{configMessage}</p>}
  </>}
 </section>;
}
