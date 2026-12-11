import {toHalalas,fromHalalas} from "./moneyUnits";
/** Carwash day = 00:00:00..23:59:59 Asia/Riyadh; never device timezone. */
export const CREW_PAYROLL_START="2026-12-03";
const TZ="Asia/Riyadh";
const dayFormatter=new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"});
export function riyadhDayKey(value:Date|string):string{
 const date=typeof value==="string"?new Date(value):value;
 if(Number.isNaN(date.getTime()))throw Error("Invalid date");
 const fields=dayFormatter.formatToParts(date);
 const part=(type:string)=>fields.find(f=>f.type===type)?.value||"";
 return part("year")+"-"+part("month")+"-"+part("day");
}
export function dayIsFinished(day:string,now:Date=new Date()):boolean{
 return day < riyadhDayKey(now);
}
export type CalendarDay={business_date:string;status:"open"|"awaiting_owner"|"approved"};
export type CalendarEntry={
 id:string;business_date?:string|null;occurred_at:string;
 car_type?:string;cash_paid:number;card_paid:number;discount_amount?:number|null;pending?:boolean;
};
export function visibleWorkerCalendarEntries(entries:CalendarEntry[],days:CalendarDay[]):CalendarEntry[]{
 const unapproved=new Set(days.filter(d=>d.status!=="approved").map(d=>d.business_date));
 return entries.filter(e=>unapproved.has(e.business_date||riyadhDayKey(e.occurred_at)));
}
export function crewBonusEligible(carType:string|undefined){return carType==="سيارة صغيرة"||carType==="سيارة كبيرة"||carType==="شاحنة";}
export function vehicleCrewWage(cash:number,card:number){
 return toHalalas(cash)+toHalalas(card)===1500?5:10;
}
export function registeredCrewWage(entry:Pick<CalendarEntry,"business_date"|"cash_paid"|"card_paid">){
 return entry.business_date&&entry.business_date>=CREW_PAYROLL_START
  ?vehicleCrewWage(entry.cash_paid,entry.card_paid):0;
}
export function calendarDayTotals(entries:CalendarEntry[]){
 const sum=(key:"cash_paid"|"card_paid")=>fromHalalas(entries.reduce(
  (a,e)=>a+toHalalas(Number(e[key]||0)),0));
 return {cars:entries.length,cash:sum("cash_paid"),card:sum("card_paid"),
  collectiveTens:entries.filter(e=>(e.business_date||riyadhDayKey(e.occurred_at))>=CREW_PAYROLL_START)
   .reduce((total,e)=>total+vehicleCrewWage(e.cash_paid,e.card_paid),0),pending:entries.filter(e=>e.pending).length};
}
