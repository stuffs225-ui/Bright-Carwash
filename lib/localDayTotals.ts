import {riyadhDayKey,vehicleCrewWage,CREW_PAYROLL_START} from "./carwashCalendarDay";
import type {QueuedWorkerRecord} from "./workerOfflineQueue";
export type OperationalDay={date:string;status:"open"|"awaiting_owner";cars:number;cash:number;card:number;crew:number;undelivered:number;submitted?:boolean;oilCars?:number;oilCash?:number};
/** The matching IDs were collected from the exact rows used in the server totals.
 * A lost upload receipt therefore cannot count the same sale twice. */
export function mergeLocalDayTotals(days:readonly OperationalDay[],rows:readonly QueuedWorkerRecord[],matched:readonly string[],today:string,todayAcceptsLocal=true):OperationalDay[]{
 const result=new Map(days.map(d=>[d.date,{...d}])),seen=new Set(matched);
 for(const row of rows){
  if(seen.has(row.id)||!row.payload.recordedAt)continue;
  const stamp=new Date(row.payload.recordedAt);
  if(!Number.isFinite(stamp.getTime()))continue;
  const date=riyadhDayKey(stamp);
  let day=result.get(date);
  // Do not invent an open past day when the server may already have approved it.
  if(date===today&&!todayAcceptsLocal)continue;
  if(!day&&date===today){day={date,status:"open",cars:0,cash:0,card:0,crew:0,undelivered:0};result.set(date,day);}
  if(!day||day.status!=="open"||day.submitted)continue;
  seen.add(row.id);day.cars++;day.cash=(Math.round(day.cash*100)+Math.round(row.payload.cash*100))/100;
  day.card=(Math.round(day.card*100)+Math.round(row.payload.card*100))/100;
  if(row.payload.collectionSource==="oil_invoice"){day.oilCars=(day.oilCars??0)+1;day.oilCash=(Math.round((day.oilCash??0)*100)+Math.round(row.payload.cash*100))/100;}
  if(date>=CREW_PAYROLL_START)day.crew+=vehicleCrewWage(row.payload.cash,row.payload.card);
  day.undelivered++;
 }
 return [...result.values()].sort((a,b)=>b.date.localeCompare(a.date));
}
