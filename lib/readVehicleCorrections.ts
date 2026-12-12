import "server-only";
import type {createAdminClient} from "./supabaseAdmin";
import {correctionValue,sameCollection,type VehicleCorrections} from "./vehicleCorrections";
type Admin=ReturnType<typeof createAdminClient>;
export async function readVehicleCorrections(admin:Admin,ids:readonly string[]):Promise<VehicleCorrections>{
 const result:VehicleCorrections={};
 // Return only financial changes, not customer or capability information in the audit JSON.
 for(let i=0;i<ids.length;i+=100){
  const batch=ids.slice(i,i+100);
  for(let from=0;;from+=500){
   const {data,error}=await admin.from("audit_events").select("id,row_id,actor_id,occurred_at,before_row,after_row,correction_worker_link_id")
    .eq("table_name","entries").eq("action","UPDATE").in("row_id",batch).order("id",{ascending:true}).range(from,from+499);
   if(error)throw Error("تعذر قراءة سجل تعديلات السيارات");
   const managers=[...new Set((data||[]).map(a=>a.actor_id).filter(Boolean))];
   const members=managers.length?await admin.from("app_members").select("user_id,role").in("user_id",managers):{data:[],error:null};
   if(members.error)throw Error("تعذر قراءة مصدر التعديل");
   const managerIds=new Set((members.data||[]).filter(x=>x.role==="owner"||x.role==="manager").map(x=>x.user_id));
   for(const a of data||[]){
    const b=a.before_row,n=a.after_row;
    if(!b||!n||b.deleted_at||n.deleted_at)continue;
    const before=correctionValue(b.cash_paid,b.card_paid,b.collection_source),after=correctionValue(n.cash_paid,n.card_paid,n.collection_source);
    if(!before||!after||sameCollection(before,after))continue;
    (result[a.row_id]??=[]).push({id:String(a.id),at:a.occurred_at,actor:a.correction_worker_link_id?"worker":managerIds.has(a.actor_id)?"manager":"unknown",before,after});
   }
   if((data||[]).length<500)break;
   if(from>=9500)throw Error("سجل التعديلات يتطلب مراجعة إضافية");
  }
 }
 return result;
}
