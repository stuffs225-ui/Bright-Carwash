import {NextResponse} from "next/server";
import {resolveCarwashActor} from "@/lib/carwashActiveActor";
import {NO_STORE} from "@/lib/carwashCapability";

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
  const {data,error}=await actor.admin.rpc("carwash_crew_statement");
  if(error)return reply(503,{error:"unavailable"});
  // The statement is shared with staff; private payout references are manager-only.
  if(actor.actor==="manager"&&data&&Array.isArray(data.payments)){
   const ids=data.payments.filter((p:{id:string})=>typeof p.id==="string"&&!p.id.startsWith("legacy:")).map((p:{id:string})=>p.id);
   const notes=new Map<string,string>();
   for(let i=0;i<ids.length;i+=100){
    const result=await actor.admin.from("carwash_crew_payroll_payments").select("id,note").in("id",ids.slice(i,i+100)).is("deleted_at",null);
    if(result.error)return reply(503,{error:"unavailable"});
    for(const row of result.data||[])notes.set(row.id,row.note);
   }
   return reply(200,{statement:{...data,payments:data.payments.map((p:{id:string})=>({...p,note:notes.get(p.id)??""}))}});
  }
  return reply(200,{statement:data});
 }catch{
  return reply(503,{error:"unavailable"});
 }
}
