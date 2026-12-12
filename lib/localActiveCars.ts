import {riyadhDayKey,vehicleCrewWage} from "./carwashCalendarDay";
import type {QueuedWorkerRecord,WorkerCatalog} from "./workerOfflineQueue";
export type LocalActiveCar={id:string;carType:string;serviceType:string;date:string;occurredAt:string;cash:number;card:number;discount:number;phone:string|null;consent:boolean;status:"washing";photoAvailable:false;photoDataUrl?:string;readyAt:null;deliveredAt:null;shareRequestedAt:null;localOnly:true;collectionSource?:string};
export function localActiveCars(rows:readonly QueuedWorkerRecord[],presets:WorkerCatalog["presets"],today:string,acceptsToday:boolean,openDates:readonly string[],truncated:boolean):LocalActiveCar[]{
 const seen=new Set<string>(),out:LocalActiveCar[]=[];
 for(const row of rows){const p=row.payload;if(seen.has(row.id)||!p.recordedAt)continue;
  const stamp=new Date(p.recordedAt);if(!Number.isFinite(stamp.getTime()))continue;
  const date=riyadhDayKey(stamp);if(date===today?!acceptsToday:truncated||!openDates.includes(date))continue;
  const preset=presets.find(x=>x.id===p.presetId),carType=p.display?.carType||p.oneTime?.carType||preset?.car_type,serviceType=p.display?.serviceType||p.oneTime?.service||preset?.service_type;
  if(!carType||!serviceType)continue;
  seen.add(row.id);out.push({id:row.id,carType,serviceType,date,occurredAt:p.recordedAt,cash:p.cash,card:p.card,discount:p.discount,collectionSource:p.collectionSource,phone:p.whatsappConsent?p.customerPhone:null,consent:p.whatsappConsent,status:"washing",photoAvailable:false,photoDataUrl:p.photoDataUrl,readyAt:null,deliveredAt:null,shareRequestedAt:null,localOnly:true});
 }return out;
}
type Totals={today:string;cars:number;cash:number;card:number;crew:number;counts:{washing:number;ready:number;delivered:number};archived?:boolean};
export function addLocalActiveTotals<T extends Totals>(base:T,local:readonly LocalActiveCar[]):T{
 const rows=local.filter(r=>r.date===base.today);if(base.archived||!rows.length)return base;
 return {...base,cars:base.cars+rows.length,cash:(Math.round(base.cash*100)+rows.reduce((s,r)=>s+Math.round(r.cash*100),0))/100,card:(Math.round(base.card*100)+rows.reduce((s,r)=>s+Math.round(r.card*100),0))/100,crew:base.crew+rows.reduce((s,r)=>s+vehicleCrewWage(r.cash,r.card),0),counts:{...base.counts,washing:base.counts.washing+rows.length}};
}
