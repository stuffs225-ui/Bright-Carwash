import {NextResponse} from "next/server";
import {resolveCarwashActor} from "@/lib/carwashActiveActor";
import {NO_STORE} from "@/lib/carwashCapability";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply=(status:number,error:string)=>NextResponse.json({error},{status,headers:NO_STORE});
export async function POST(request:Request){
 try{
  if(Number(request.headers.get("content-length")||0)>4096)return reply(400,"الطلب غير صالح");
  const body=await request.json().catch(()=>null);
  const actor=await resolveCarwashActor(request,body?.token);
  if(!actor||actor.actor!=="worker"||!actor.linkId)return reply(403,"رابط العامل غير نشط");
  if(!body||!uuid.test(body.entryId||"")||!uuid.test(body.requestId||"")||typeof body.expectedUpdatedAt!=="string"||!Number.isFinite(Date.parse(body.expectedUpdatedAt))||
    !["cash","card","oil"].includes(body.method)||typeof body.amount!=="number"||!Number.isFinite(body.amount)||body.amount<=0||body.amount>5000||Math.abs(body.amount*100-Math.round(body.amount*100))>1e-7)return reply(400,"بيانات التعديل غير صحيحة");
  const {data,error}=await actor.admin.rpc("carwash_worker_correct_today",{p_link:actor.linkId,p_entry:body.entryId,p_expected_updated_at:body.expectedUpdatedAt,p_method:body.method,p_amount:body.amount,p_request:body.requestId});
  if(error||data?.ok!==true)return reply(409,"لم يتم التصحيح؛ تحقق من حالة اليوم والعملية ثم أعد المحاولة");
  return NextResponse.json(data,{headers:NO_STORE});
 }catch{return reply(503,"تعذر حفظ التعديل");}
}
