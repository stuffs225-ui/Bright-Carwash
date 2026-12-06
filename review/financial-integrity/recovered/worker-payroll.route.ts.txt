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
  return reply(200,{statement:data});
 }catch{
  return reply(503,{error:"unavailable"});
 }
}
