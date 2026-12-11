export type DailyRevenue={day:string;amount:number};
const dayMs=86400000;
function stamp(day:string){return Date.parse(day+"T00:00:00Z");}
export function previousDay(day:string,offset:number){return new Date(stamp(day)-offset*dayMs).toISOString().slice(0,10);}
export function revenueTrend(rows:readonly DailyRevenue[],start:string,today:string,buckets=8){
 const first=stamp(start),end=stamp(today)+dayMs;
 if(!Number.isFinite(first)||!Number.isFinite(end)||end<=first)return {points:[],previous:null,change:null};
 const days=Math.round((end-first)/dayMs),width=Math.max(1,Math.ceil(days/buckets)),points=Array(Math.ceil(days/width)).fill(0) as number[];
 let previous=0,current=0,previousRows=0;
 for(const r of rows){const date=stamp(r.day);if(!Number.isFinite(date)||!Number.isFinite(r.amount))continue;
  if(date>=first&&date<end){points[Math.floor((date-first)/dayMs/width)]+=r.amount;current+=r.amount;}
  else if(date>=first-days*dayMs&&date<first){previous+=r.amount;previousRows++;}
 }
 return {points,previous:previousRows?previous:null,change:previousRows&&previous>0?(current-previous)/previous*100:null};
}
export function sparklinePath(points:readonly number[]){
 if(points.length<2)return "";
 const min=Math.min(0,...points),max=Math.max(...points,min+1),span=max-min;
 return points.map((v,i)=>(i?"L":"M")+(i*120/(points.length-1)).toFixed(2)+","+(34-(v-min)*28/span).toFixed(2)).join(" ");
}
