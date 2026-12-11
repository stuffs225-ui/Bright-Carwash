import {NextResponse} from "next/server";
import {managerAccess,requestIsSameOrigin,NO_STORE} from "@/lib/carwashCapability";
import {ANALYTICS_ASSUMPTIONS_KEY,validAnalyticsAssumptions} from "@/lib/analyticsAssumptions";
import {fixedExpenseEligible} from "@/lib/executiveAnalytics";
export const dynamic="force-dynamic";
const reply=(status:number,data:object)=>NextResponse.json(data,{status,headers:NO_STORE});
export async function GET(request:Request){
 try{const access=await managerAccess(request);if(!access)return reply(403,{error:"forbidden"});const row=await access.admin.from("settings").select("value").eq("key",ANALYTICS_ASSUMPTIONS_KEY).maybeSingle();if(row.error)return reply(503,{error:"unavailable"});const config=row.data?validAnalyticsAssumptions(row.data.value):{materials:{},plans:[]};if(!config)return reply(409,{error:"invalid_saved_config"});return reply(200,{config});}catch{return reply(503,{error:"unavailable"});}
}
export async function POST(request:Request){
 try{
  if(!requestIsSameOrigin(request))return reply(403,{error:"forbidden"});
  if(Number(request.headers.get("content-length")||"0")>65536)return reply(413,{error:"too_large"});
  const access=await managerAccess(request);if(!access)return reply(403,{error:"forbidden"});
  const raw=await request.text();if(raw.length>65536)return reply(413,{error:"too_large"});
  const config=validAnalyticsAssumptions(JSON.parse(raw));if(!config)return reply(400,{error:"invalid"});
  if(config.plans.length){
   const rows=await access.admin.from("expenses").select("id,expense_type,notes,recognition_kind").in("id",config.plans.map(p=>p.id)).is("deleted_at",null);
   if(rows.error||rows.data?.length!==config.plans.length||rows.data.some(e=>!fixedExpenseEligible(e)))return reply(409,{error:"invalid_expense"});
  }
  // Management assumptions only: never modify an expense, wage, sale, or settlement.
  const result=await access.admin.from("settings").upsert({key:ANALYTICS_ASSUMPTIONS_KEY,value:config},{onConflict:"key"});
  if(result.error)return reply(503,{error:"unavailable"});
  return reply(200,{ok:true});
 }catch{return reply(503,{error:"unavailable"});}
}
