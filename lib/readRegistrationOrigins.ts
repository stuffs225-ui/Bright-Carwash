import "server-only";
import type {createAdminClient} from "./supabaseAdmin";
import {registrationOrigin,type RegistrationOrigin,type OriginEntry} from "./registrationOrigin";
type Admin=ReturnType<typeof createAdminClient>;
export async function readRegistrationOrigins(admin:Admin,rows:readonly OriginEntry[]){
 const result:Record<string,RegistrationOrigin>={};
 for(const row of rows)result[row.id]="unknown";
 // Imported history has no trusted registration link. Skip it rather than guessing.
 const candidates=rows.filter(r=>!r.legacy_ref);
 for(let i=0;i<candidates.length;i+=150){
  const batch=candidates.slice(i,i+150),ids=batch.map(r=>r.id);
  const receipts=await admin.from("carwash_worker_link_submissions").select("entry_id").in("entry_id",ids);
  if(receipts.error)continue; // Missing evidence is not proof of a manager registration.
  const workerIds=new Set((receipts.data||[]).map(r=>r.entry_id));
  for(const id of workerIds)result[id]="worker";
  const remaining=batch.filter(r=>!workerIds.has(r.id)&&r.created_by&&!r.device_id&&r.client_mutation_id);
  if(!remaining.length)continue;
  const [audit,members]=await Promise.all([
   admin.from("audit_events").select("row_id,actor_id").eq("table_name","entries").eq("action","INSERT").in("row_id",remaining.map(r=>r.id)),
   admin.from("app_members").select("user_id,role").in("user_id",[...new Set(remaining.map(r=>r.created_by!))])
  ]);
  if(audit.error||members.error)continue;
  const managers=new Set((members.data||[]).filter(r=>r.role==="owner"||r.role==="manager").map(r=>r.user_id));
  const actors=new Map<string,Set<string>>();
  for(const a of audit.data||[]){const set=actors.get(a.row_id)||new Set<string>();if(a.actor_id)set.add(a.actor_id);actors.set(a.row_id,set);}
  for(const row of remaining){const set=actors.get(row.id);const actor=set?.size===1?[...set][0]:null;result[row.id]=registrationOrigin(row,false,actor,managers.has(row.created_by!));}
 }
 return result;
}
