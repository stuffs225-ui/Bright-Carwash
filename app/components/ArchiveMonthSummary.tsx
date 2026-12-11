"use client";
import {useEffect,useState} from "react";
import {supabase} from "@/lib/supabaseClient";
import {fetchAllRows} from "@/lib/fetchAll";
import {formatCurrency} from "@/lib/business";
type Row={business_date:string;cash_paid:number;card_paid:number};
export function ArchiveMonthSummary({month,approvedDays}:{month:string;approvedDays:string[]}){
 const dates=approvedDays.join(",");
 const [summary,setSummary]=useState<{cars:number;cash:number;card:number}|null>(null),[error,setError]=useState(false);
 useEffect(()=>{
  let alive=true,version=0;
  const load=async()=>{const request=++version;setSummary(null);setError(false);try{
   const [year,m]=month.split("-").map(Number),end=new Date(Date.UTC(year,m,1)).toISOString().slice(0,10);
   const rows=await fetchAllRows<Row>((from,to)=>supabase.from("entries").select("business_date,cash_paid,card_paid").gte("business_date",month+"-01").lt("business_date",end).is("deleted_at",null).order("id").range(from,to));
   const allowed=new Set(dates.split(","));let cars=0,cash=0,card=0;
   for(const row of rows){if(!allowed.has(row.business_date))continue;cars++;cash+=Number(row.cash_paid);card+=Number(row.card_paid);}
   if(alive&&request===version)setSummary({cars,cash,card});
  }catch{if(alive&&request===version)setError(true);}};
  void load();window.addEventListener("carwash:data-changed",load);return()=>{alive=false;window.removeEventListener("carwash:data-changed",load);};
 },[month,dates]);
 return <div className="modern-mini-stat mt-3"><span>تحصيل السيارات في الأيام المعتمدة من هذا الشهر</span>{error?<small>تعذر تحميل الملخص؛ أعد فتح الشهر.</small>:summary?<><strong dir="ltr">{formatCurrency(summary.cash+summary.card)}</strong><small>{summary.cars} سيارة · نقد {formatCurrency(summary.cash)} · شبكة {formatCurrency(summary.card)}</small></>:<small role="status">جارٍ قراءة السجلات…</small>}</div>;
}
