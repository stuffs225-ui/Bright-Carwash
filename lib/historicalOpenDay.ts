import {riyadhDayKey} from "./carwashCalendarDay";
// A historical manager registration is explicit; never derive it from a stale offline timestamp.
export function historicalOpenDayTimestamp(day:unknown,now:Date):string|null{
 if(typeof day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day>=riyadhDayKey(now))return null;
 const dt=new Date(day+"T23:59:00+03:00");
 if(!Number.isFinite(dt.getTime())||riyadhDayKey(dt)!==day)return null;
 return dt.toISOString();
}
