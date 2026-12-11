// Calendar-month presentation only. The authoritative balance remains the existing payroll RPC.
export type PayrollStatement={
 closeStatus?:{period:string;status:string;version:number}[];
 closedMonths?:PayrollCloseSnapshot[];
 corrections?:{id:string;at:string;kind:string;reason:string;void:boolean;period:string;before?:unknown;after?:unknown}[];
 correctionsReady?:boolean;
 startsOn:string; opening:number; earned:number; paid:number; balance:number;
 wages?:number; bonusTotal?:number; bonuses?:{id:string;date:string;amount:number;reason:string;at:string;paid?:number}[];
 days:{date:string;cars:number;earned:number;status:string}[];
 payments:{id:string;date:string;cash:number;bank:number;at:string;note?:string}[];
};
const cents=(n:number)=>Math.round(Number(n)*100);
const amount=(n:number)=>n/100;
export function riyadhPayrollMonth(now:Date=new Date()):string{
 const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Riyadh",year:"numeric",month:"2-digit"}).formatToParts(now);
 return parts.find(p=>p.type==="year")!.value+"-"+parts.find(p=>p.type==="month")!.value;
}
export function payrollMonths(statement:PayrollStatement,current:string){
 const keys=new Set<string>([current]);
 const start=statement.startsOn.slice(0,7);
 if(start<=current)keys.add(start);
 for(const row of [...statement.days,...statement.payments,...(statement.bonuses??[])]){
  const key=row.date.slice(0,7);
  if(key>=start&&key<=current)keys.add(key);
 }
 let carry=cents(statement.opening);
 const months=[...keys].sort().map(key=>{
  const days=statement.days.filter(d=>d.date.slice(0,7)===key).sort((a,b)=>b.date.localeCompare(a.date));
  const payments=statement.payments.filter(p=>p.date.slice(0,7)===key).sort((a,b)=>b.date.localeCompare(a.date)||b.at.localeCompare(a.at));
  const bonuses=(statement.bonuses??[]).filter(b=>b.date.slice(0,7)===key).sort((a,b)=>b.date.localeCompare(a.date)||b.at.localeCompare(a.at));
  const wages=days.reduce((s,d)=>s+cents(d.earned),0),bonus=bonuses.reduce((s,b)=>s+cents(b.amount),0);
  const cash=payments.reduce((s,p)=>s+cents(p.cash),0),bank=payments.reduce((s,p)=>s+cents(p.bank),0);
  const opening=carry;
  carry+=wages+bonus-cash-bank;
  return {key,days,payments,bonuses,opening:amount(opening),wages:amount(wages),bonus:amount(bonus),earned:amount(wages+bonus),cash:amount(cash),bank:amount(bank),paid:amount(cash+bank),balance:amount(carry)};
 });
 return {months:months.reverse(),reconciled:carry===cents(statement.balance)};
}

export type PayrollCloseSnapshot={period:string;version:number;opening:number;earned:number;paid:number;cash:number;bank:number;balance:number;closedAt:string;days?:{date:string;cars:number;earned:number}[];payments?:{id:string;date:string;cash:number;bank:number}[];bonuses?:{id:string;date:string;amount:number}[]};
export type PayrollMonth=ReturnType<typeof payrollMonths>["months"][number];
export function closeSnapshotMatches(snapshot:PayrollCloseSnapshot,month:PayrollMonth){
 if(!(["opening","earned","paid","cash","bank","balance"] as const).every(k=>cents(snapshot[k])===cents(month[k])))return false;
 const dayKey=(d:{date:string;cars:number;earned:number})=>[d.date,d.cars,cents(d.earned)].join("|");
 const payKey=(p:{id:string;date:string;cash:number;bank:number})=>[p.id,p.date,cents(p.cash),cents(p.bank)].join("|");
 const bonusKey=(b:{id:string;date:string;amount:number})=>[b.id,b.date,cents(b.amount)].join("|");
 const same=(a:string[],b:string[])=>JSON.stringify(a.sort())===JSON.stringify(b.sort());
 return !!snapshot.days&&!!snapshot.payments&&!!snapshot.bonuses&&same(snapshot.days.map(dayKey),month.days.map(dayKey))&&same(snapshot.payments.map(payKey),month.payments.map(payKey))&&same(snapshot.bonuses.map(bonusKey),month.bonuses.map(bonusKey));
}
