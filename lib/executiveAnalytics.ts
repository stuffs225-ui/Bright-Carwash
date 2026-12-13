import {registeredCrewWage,CREW_PAYROLL_START,riyadhDayKey} from "./carwashCalendarDay";
import {canonicalExpenseType} from "./expenseCategories";
import type {Entry,Expense} from "./types";
import {toHalalas as c,fromHalalas as money} from "./moneyUnits";
export const shiftDay=(day:string,n:number)=>{const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
export const monthLast=(month:string)=>{const d=new Date(month+"-01T12:00:00Z");d.setUTCMonth(d.getUTCMonth()+1);d.setUTCDate(0);return d.toISOString().slice(0,10);};
// Reuse the exact original recorded-income date basis. The calendar day rule
// remains authoritative for wages; the live database currently reconciles both.
const recordedDay=riyadhDayKey;
const dayCache=new WeakMap<object,string>();
function cachedDay(row:{occurred_at:string}){let day=dayCache.get(row);if(!day){day=recordedDay(row.occurred_at);dayCache.set(row,day);}return day;}
export const entryDay=(e:Entry)=>cachedDay(e);
const expenseDay=(e:Expense)=>cachedDay(e);
const hourFormatter=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Riyadh",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export type Totals={cars:number;revenue:number;cash:number;card:number;expenses:number;net:number;avg:number;costPerCar:number|null};
export function summarize(entries:Entry[],expenses:Expense[],start:string,end:string):Totals{
 const rows=entries.filter(e=>entryDay(e)>=start&&entryDay(e)<=end),costs=expenses.filter(e=>expenseDay(e)>=start&&expenseDay(e)<=end);
 const revenue=money(rows.reduce((s,e)=>s+c(e.gross),0)),cash=money(rows.reduce((s,e)=>s+c(e.cash_paid),0)),card=money(rows.reduce((s,e)=>s+c(e.card_paid),0)),spent=money(costs.reduce((s,e)=>s+c(e.amount),0));
 return {cars:rows.length,revenue,cash,card,expenses:spent,net:money(c(revenue)-c(spent)),avg:rows.length?revenue/rows.length:0,costPerCar:rows.length?spent/rows.length:null};
}
export function equalComparison(entries:Entry[],expenses:Expense[],start:string,end:string){
 const span=Math.round((Date.parse(end)-Date.parse(start))/86400000)+1;
 const priorEnd=shiftDay(start,-1),priorStart=shiftDay(start,-span);
 return {current:summarize(entries,expenses,start,end),prior:summarize(entries,expenses,priorStart,priorEnd),priorStart,priorEnd};
}
export function monthForecast(entries:Entry[],expenses:Expense[],today:string){
 const month=today.slice(0,7),start=month+"-01",end=monthLast(month),elapsed=Number(today.slice(-2))-1;
 const completed=elapsed?summarize(entries,expenses,start,shiftDay(today,-1)):null;
 const current=summarize(entries,expenses,start,today).revenue;
 return {current,elapsed,days:Number(end.slice(-2)),estimate:completed&&elapsed>=3?Math.max(current,completed.revenue/elapsed*Number(end.slice(-2))):null};
}
export function hourlyActivity(entries:Entry[],start:string,end:string){
 const cells=Array.from({length:7},()=>Array<number>(24).fill(0));
 for(const e of entries){const day=entryDay(e);if(day<start||day>end)continue;
 // Backdated late additions use 23:59; arrival hour is unknown, omit.
 const d=new Date(e.occurred_at);const parts=hourFormatter.formatToParts(d);
 const hour=Number(parts.find(p=>p.type==="hour")?.value),minute=Number(parts.find(p=>p.type==="minute")?.value);
 if(hour===23&&minute===59)continue;
 const weekday=new Date(day+"T12:00:00Z").getUTCDay();if(Number.isInteger(hour)&&hour>=0&&hour<24)cells[weekday][hour]++;
 }return cells;
}
export function periodRanks(entries:Entry[],expenses:Expense[],today:string,kind:"day"|"month"){
 const rows=new Map<string,Totals>();
 const get=(day:string)=>{const key=kind==="month"?day.slice(0,7):day;if(day>=today||(kind==="month"&&key>=today.slice(0,7)))return null;let row=rows.get(key);if(!row){row={cars:0,revenue:0,cash:0,card:0,expenses:0,net:0,avg:0,costPerCar:null};rows.set(key,row);}return row;};
 for(const e of entries){const r=get(entryDay(e));if(r){r.cars++;r.revenue+=c(e.gross);r.cash+=c(e.cash_paid);r.card+=c(e.card_paid);}}
 for(const e of expenses){const r=get(expenseDay(e));if(r)r.expenses+=c(e.amount);}
 return [...rows].map(([key,r])=>({key,...r,revenue:money(r.revenue),cash:money(r.cash),card:money(r.card),expenses:money(r.expenses),net:money(r.revenue-r.expenses),avg:r.cars?money(r.revenue)/r.cars:0,costPerCar:r.cars?money(r.expenses)/r.cars:null})).sort((a,b)=>b.revenue-a.revenue||a.key.localeCompare(b.key));
}
export function expenseGroups(expenses:Expense[],month:string){
 const map=new Map<string,number>();
 for(const e of expenses){if(expenseDay(e).slice(0,7)!==month)continue;const k=canonicalExpenseType(e.expense_type,e.notes);map.set(k,(map.get(k)||0)+c(e.amount));}
 return [...map].map(([name,value])=>({name,amount:money(value)})).sort((a,b)=>b.amount-a.amount);
}
export type Allocation={id:string;start:string;months:number};
export const fixedExpenseEligible=(e:Pick<Expense,"expense_type"|"notes"|"recognition_kind">)=>["إيجار","رسوم وتراخيص","اشتراكات","تأمين"].includes(canonicalExpenseType(e.expense_type,e.notes))&&e.recognition_kind!=="salary_accrual";
export function allocatedExpense(expenses:Expense[],month:string,plan:Allocation|null){
 const raw=expenseGroups(expenses,month).reduce((s,e)=>s+c(e.amount),0);
 const source=plan&&expenses.find(e=>e.id===plan.id&&fixedExpenseEligible(e));
 if(!plan||!source||!/^\d{4}-(0[1-9]|1[0-2])$/.test(plan.start)||!Number.isInteger(plan.months)||plan.months<1||plan.months>60||c(source.amount)<0)return null;
 const index=(m:string)=>Number(m.slice(0,4))*12+Number(m.slice(5,7))-1;
 const offset=index(month)-index(plan.start),amount=c(source.amount),share=Math.floor(amount/plan.months);
 const portion=offset>=0&&offset<plan.months?share+(offset===plan.months-1?amount-share*plan.months:0):0;
 const removed=expenseDay(source).slice(0,7)===month?amount:0;
 return {recorded:money(raw),removed:money(removed),allocated:money(portion),adjusted:money(raw-removed+portion)};
}
export function allocatedExpenses(expenses:Expense[],month:string,plans:Allocation[]){
 const recorded=expenseGroups(expenses,month).reduce((s,e)=>s+c(e.amount),0);
 const unique=new Set<string>();let removed=0,allocated=0,invalid=0;
 for(const p of plans){if(unique.has(p.id)){invalid++;continue;}unique.add(p.id);const v=allocatedExpense(expenses,month,p);if(!v){invalid++;continue;}removed+=c(v.removed);allocated+=c(v.allocated);}
 return {recorded:money(recorded),removed:money(removed),allocated:money(allocated),adjusted:money(recorded-removed+allocated),invalid};
}
export function serviceMargins(entries:Entry[],start:string,end:string,materialCosts:Record<string,number>){
 const map=new Map<string,{name:string;cars:number;revenue:number;wages:number;knownWages:number}>();
 for(const e of entries){const day=entryDay(e);if(day<start||day>end)continue;const name=e.car_type+" — "+e.service_type;
 const x=map.get(name)||{name,cars:0,revenue:0,wages:0,knownWages:0};x.cars++;x.revenue+=c(e.gross);
 if(e.business_date&&day>=CREW_PAYROLL_START){x.knownWages++;x.wages+=c(registeredCrewWage(e));}map.set(name,x);}
 return [...map.values()].map(x=>{const m=materialCosts[x.name];const complete=x.knownWages===x.cars&&Number.isFinite(m)&&m>=0;
 const direct=complete?money(x.wages+x.cars*c(m)):null;
 return {...x,revenue:money(x.revenue),wages:money(x.wages),direct,contribution:direct===null?null:money(x.revenue-c(direct))};
 }).sort((a,b)=>(b.contribution??-Infinity)-(a.contribution??-Infinity)||b.revenue-a.revenue);
}
export function breakEven(fixed:number,price:number,variable:number,days:number){
 if(![fixed,price,variable,days].every(Number.isFinite)||fixed<0||variable<0||price<=variable||days<=0)return null;
 return {monthly:Math.ceil(fixed/(price-variable)),daily:Math.ceil(fixed/(price-variable)/days)};
}

/** Descriptive statistics only: days with no recorded vehicles are not presumed closed or zero. */
export function weekdayPerformance(entries:Entry[],start:string,end:string){
 const days=new Map<string,{cars:number;revenue:number;card:number}>();
 for(const row of entries){const day=entryDay(row);if(day<start||day>end)continue;const v=days.get(day)||{cars:0,revenue:0,card:0};v.cars++;v.revenue+=c(row.gross);v.card+=c(row.card_paid);days.set(day,v);}
 const result=Array.from({length:7},(_,weekday)=>({weekday,days:0,cars:0,revenue:0,card:0}));
 for(const [day,v] of days){const x=result[new Date(day+"T12:00:00Z").getUTCDay()];x.days++;x.cars+=v.cars;x.revenue+=v.revenue;x.card+=v.card;}
 return result.map(x=>({...x,revenue:money(x.revenue),card:money(x.card),averageRevenue:x.days?money(x.revenue)/x.days:null,averageCars:x.days?x.cars/x.days:null}));
}
export function collectionReview(entries:Entry[],today:string){
 const day=shiftDay(today,-1),weekday=new Date(day+"T12:00:00Z").getUTCDay();
 const actual=summarize(entries,[],day,day),prior=weekdayPerformance(entries,shiftDay(day,-56),shiftDay(day,-1))[weekday];
 if(!actual.cars||actual.revenue<=0||prior.days<4||prior.cars===0||prior.revenue<=0)return null;
 const typical=prior.revenue/prior.cars,typicalCard=prior.card/prior.revenue,actualCard=actual.card/actual.revenue;
 return {day,samples:prior.days,actual:actual.avg,typical,actualCard,typicalCard,lowAverage:actual.avg<typical*.8,paymentShift:Math.abs(actualCard-typicalCard)>.2};
}
export function revenueTarget(fixed:number,price:number,variable:number,days:number,profit:number){
 if(!Number.isFinite(profit)||profit<0||!breakEven(fixed,price,variable,days)||!Number.isInteger(days)||days>31)return null;
 const monthlyCars=Math.ceil((fixed+profit)/(price-variable)),dailyCars=Math.ceil(monthlyCars/days);
 return {monthlyCars,dailyCars,dailyRevenue:money(c(price)*dailyCars)};
}
export function recordedWorkerActivity(entries:Entry[],start:string,end:string){
 const result=new Map<string,{name:string;cars:number;revenue:number}>();
 for(const row of entries){const day=entryDay(row);if(day<start||day>end)continue;const name=row.worker_name?.trim()||"غير منسوب";const x=result.get(name)||{name,cars:0,revenue:0};x.cars++;x.revenue+=c(row.gross);result.set(name,x);}
 return [...result.values()].map(x=>({...x,revenue:money(x.revenue)})).sort((a,b)=>b.cars-a.cars||a.name.localeCompare(b.name));
}
