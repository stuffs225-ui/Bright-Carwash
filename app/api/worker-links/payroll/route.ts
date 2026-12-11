import {NextResponse} from "next/server";
import {resolveCarwashActor} from "@/lib/carwashActiveActor";
import {NO_STORE} from "@/lib/carwashCapability";
import {HIDDEN_CREW_BONUS_ID} from "@/lib/crewBonusVisibility";

export const runtime="nodejs";
export const dynamic="force-dynamic";

export async function POST(request:Request){
 const reply=(status:number,data:object)=>NextResponse.json(data,{status,headers:NO_STORE});
 try{
  if(Number(request.headers.get("content-length")||"0")>2048)return reply(400,{error:"invalid"});
  const body=await request.json().catch(()=>null);
  if(!body||typeof body!=="object")return reply(400,{error:"invalid"});
  const actor=await resolveCarwashActor(request,body.token);
  if(!actor)return reply(403,{error:"forbidden"});
  if(body.closePeriod!==undefined){
   if(actor.actor!=="manager"||!actor.userId||typeof body.closePeriod!=="string"||!/^\d{4}-(0[1-9]|1[0-2])$/.test(body.closePeriod))return reply(403,{error:"forbidden"});
   const closed=await actor.admin.rpc("carwash_close_payroll_month",{p_period:body.closePeriod,p_actor:actor.userId});
   if(closed.error)return reply(409,{error:"close_not_available"});
   return reply(200,{ok:true});
  }
  const {data,error}=await actor.admin.rpc("carwash_crew_statement");
  if(error)return reply(503,{error:"unavailable"});
  if(data){
   const [months,snapshots]=await Promise.all([
    actor.admin.from("accounting_months").select("period,status,version").order("period",{ascending:false}).limit(500),
    actor.admin.from("settings").select("key,value").like("key","payroll_close_v3:%").limit(1000)
   ]);
   if(!months.error&&!snapshots.error){
    data.closeStatus=months.data||[];
    data.closedMonths=(snapshots.data||[]).map(x=>x.value).filter(x=>x&&typeof x==="object").map(({closedBy,...x})=>x);
   }
  }
  // The statement is shared with staff; private payout references are manager-only.
  if(actor.actor==="manager"&&data&&Array.isArray(data.payments)){
   const ids=data.payments.filter((p:{id:string})=>typeof p.id==="string"&&!p.id.startsWith("legacy:")).map((p:{id:string})=>p.id);
   const notes=new Map<string,string>();
   for(let i=0;i<ids.length;i+=100){
    const result=await actor.admin.from("carwash_crew_payroll_payments").select("id,note").in("id",ids.slice(i,i+100)).is("deleted_at",null);
    if(result.error)return reply(503,{error:"unavailable"});
    for(const row of result.data||[])notes.set(row.id,row.note);
   }
   const audit=await actor.admin.from("audit_events").select("id,occurred_at,before_row,after_row").eq("table_name","crew_financial_correction").order("id",{ascending:false}).limit(100);
   const corrections=(audit.data||[]).filter(x=>x.after_row?.params?.id!==HIDDEN_CREW_BONUS_ID).map(x=>({id:String(x.id),at:x.occurred_at,kind:x.after_row?.params?.kind,reason:x.after_row?.params?.reason,void:x.after_row?.params?.void,period:x.after_row?.receipt?.period,before:x.before_row?.row,after:x.after_row?.row}));
   return reply(200,{statement:{...data,corrections,correctionsReady:!audit.error,payments:data.payments.map((p:{id:string})=>({...p,note:notes.get(p.id)??""}))}});
  }
  return reply(200,{statement:data});
 }catch{
  return reply(503,{error:"unavailable"});
 }
}
