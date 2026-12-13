import {NextResponse} from "next/server";
import {createHash} from "node:crypto";
import {resolveCarwashActor} from "@/lib/carwashActiveActor";
import {NO_STORE} from "@/lib/carwashCapability";
import {readRegistrationOrigins} from "@/lib/readRegistrationOrigins";
import {readVehicleCorrections} from "@/lib/readVehicleCorrections";
import type {OriginEntry} from "@/lib/registrationOrigin";
import {riyadhDayKey} from "@/lib/carwashCalendarDay";
import {todayOperationsSummary,type CarwashStatus,type TodayEntry} from "@/lib/carwashTodayOperations";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(status:number,error:string)=>NextResponse.json({error},{status,headers:NO_STORE});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
type Admin = NonNullable<Awaited<ReturnType<typeof resolveCarwashActor>>>["admin"];
type ReceiptEntry=TodayEntry&{client_mutation_id?:string|null};
function matches(rows:ReceiptEntry[],requested:Set<string>){return rows.flatMap(r=>r.client_mutation_id&&requested.has(r.client_mutation_id)?[r.client_mutation_id]:[]);}
function operations(today:string,rows:ReceiptEntry[],statuses:ReadonlyMap<string,CarwashStatus>,requested:Set<string>,truncated=false,archived=false,acceptsLocal=!archived){
 return {ok:true,today,archived,acceptsLocal,matchedRegistrationIds:matches(rows,requested),...todayOperationsSummary(rows,statuses),truncated,updatedAt:new Date().toISOString()};
}
async function readToday(admin:Admin,today:string,requested:Set<string>){
 const current=await admin.from("carwash_days").select("status")
  .eq("business_date",today).maybeSingle();
 if(current.error)throw Error("تعذر قراءة حالة اليوم");
 if(current.data?.status==="approved")
  return operations(today,[],new Map(),requested,false,true,false);
 const rows:ReceiptEntry[]=[];
 let truncated=false;
 for(let from=0;from<5000;from+=500){
  const {data,error}=await admin.from("entries")
   .select("id,car_type,cash_paid,card_paid,client_mutation_id").eq("business_date",today)
   .is("deleted_at",null).order("id",{ascending:true}).range(from,from+499);
  if(error)throw Error("تعذر قراءة ملخص سيارات اليوم");
  rows.push(...(data||[]));
  if((data||[]).length<500)break;
  if(from>=4500)truncated=true;
 }
 const statuses=new Map<string,CarwashStatus>();
 for(let i=0;i<rows.length;i+=150){
  const batch=rows.slice(i,i+150).map(x=>x.id);
  const {data,error}=await admin.from("carwash_entry_readiness")
   .select("entry_id,status").in("entry_id",batch);
  if(error)throw Error("تعذر قراءة حالات سيارات اليوم");
  for(const x of data||[]){
   if(x.status==="washing"||x.status==="ready"||x.status==="delivered")
    statuses.set(x.entry_id,x.status);
  }
 }
 return operations(today,rows,statuses,requested,truncated,false,!current.data||current.data.status==="open");
}
export async function POST(request:Request){
 try{
  if(Number(request.headers.get("content-length")||"0")>65536)return reply(400,"الطلب كبير");
  const body=await request.json().catch(()=>null);
  const auth=await resolveCarwashActor(request,body?.token);
  if(!auth)return reply(403,"رابط العامل أو جلسة المدير غير نشطة");
  const {admin,actor,userId,linkId}=auth;
  const operation=body?.op??"list";
  const registrationIds=body?.registrationIds??[];
  if(!Array.isArray(registrationIds)||registrationIds.length>1000||registrationIds.some((x:unknown)=>typeof x!=="string"||!uuid.test(x)))return reply(400,"معرفات التسجيل غير صحيحة");
  const requested=new Set<string>(registrationIds);
  const today=riyadhDayKey(new Date());
  if(operation==="today_summary")return NextResponse.json(await readToday(admin,today,requested),{headers:NO_STORE});
  if(operation==="deliver_all"){
   if(body.day!==today)return reply(409,"تغيّر يوم العمل. حدّث القائمة وحاول مجددًا.");
   const {data,error}=await admin.rpc("carwash_deliver_all_today",{
    p_actor:actor,p_user:userId,p_link:linkId,p_day:today
   });
   if(error)return reply(409,"تعذر تسليم سيارات اليوم");
   return NextResponse.json({ok:true,delivered:data},{headers:NO_STORE});
  }
  if(operation==="registration_sources"){
   // Historical days are manager-only. Return just source labels, never link/account IDs.
   if(actor!=="manager")return reply(403,"صلاحية المدير مطلوبة");
   if(typeof body?.day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(body.day))return reply(400,"التاريخ غير صالح");
   const rows:OriginEntry[]=[];
   for(let from=0;from<5000;from+=500){
    const {data,error}=await admin.from("entries").select("id,legacy_ref,created_by,device_id,client_mutation_id").eq("business_date",body.day).is("deleted_at",null).order("id").range(from,from+499);
    if(error)return reply(503,"تعذر قراءة مصادر التسجيل");
    rows.push(...(data||[]));if((data||[]).length<500)break;
   }
   const [sources,corrections]=await Promise.all([readRegistrationOrigins(admin,rows),readVehicleCorrections(admin,rows.map(r=>r.id))]);
   const withPhoto=new Set<string>();
   for(let i=0;i<rows.length;i+=150){
    const {data,error}=await admin.from("carwash_entry_readiness").select("entry_id,photo_path").in("entry_id",rows.slice(i,i+150).map(r=>r.id));
    if(error)return reply(503,"تعذر التحقق من مرفقات السيارات");
    for(const item of data||[])if(item.photo_path)withPhoto.add(item.entry_id);
   }
   // Advisory only: older registrations may legitimately have no photo.
   const photoMissing=rows.filter(row=>!!row.client_mutation_id&&!row.legacy_ref&&!withPhoto.has(row.id)).map(row=>row.id);
   return NextResponse.json({ok:true,sources,corrections,photoMissing,photoCoverageLimited:rows.length===5000},{headers:NO_STORE});
  }
  if(operation==="daily_list"){
   const rows:Array<{id:string;car_type:string;service_type:string;occurred_at:string;business_date:string;cash_paid:number;card_paid:number;discount_amount:number;customer_phone:string|null;whatsapp_consent:boolean;client_mutation_id?:string|null;collection_source?:string|null;legacy_ref?:string|null;created_by?:string|null;device_id?:string|null;updated_at:string;addon_ids:unknown;one_time_base_price:number|null;one_time_service_name:string|null;one_time_addons:unknown}>=[];
   for(let from=0;from<5000;from+=500){const {data,error}=await admin.from("entries").select("id,car_type,service_type,occurred_at,business_date,cash_paid,card_paid,discount_amount,customer_phone,whatsapp_consent,client_mutation_id,collection_source,legacy_ref,created_by,device_id,updated_at,addon_ids,one_time_base_price,one_time_service_name,one_time_addons").eq("business_date",today).is("deleted_at",null).order("occurred_at",{ascending:false}).order("id",{ascending:false}).range(from,from+499);if(error)return reply(503,"تعذر قراءة سيارات اليوم");rows.push(...(data||[]));if((data||[]).length<500)break;}
   const photos=new Map<string,string>();for(let i=0;i<rows.length;i+=150){const {data,error}=await admin.from("carwash_entry_readiness").select("entry_id,photo_path").in("entry_id",rows.slice(i,i+150).map(r=>r.id));if(error)return reply(503,"تعذر قراءة الصور");for(const r of data||[])if(r.photo_path)photos.set(r.entry_id,createHash("sha256").update(r.photo_path).digest("hex"));}
   const current=await admin.from("carwash_days").select("status").eq("business_date",today).maybeSingle();if(current.error)return reply(503,"تعذر قراءة اليوم");
   const cfg=await admin.from("settings").select("value").eq("key","whatsapp_ready_text").maybeSingle();
   const [sources,corrections]=await Promise.all([readRegistrationOrigins(admin,rows),readVehicleCorrections(admin,rows.map(r=>r.id))]);
   return NextResponse.json({ok:true,readyMessage:typeof cfg.data?.value==="string"?cfg.data.value:undefined,truncated:rows.length===5000,matchedRegistrationIds:matches(rows,requested),openDates:current.data?.status==="open"?[today]:[],todaySummary:operations(today,rows,new Map(),requested,rows.length===5000,current.data?.status==="approved",!current.data||current.data.status==="open"),cars:rows.map(r=>({id:r.id,carType:r.car_type,serviceType:r.service_type,date:r.business_date,occurredAt:r.occurred_at,cash:Number(r.cash_paid),card:Number(r.card_paid),discount:Number(r.discount_amount),collectionSource:r.collection_source,registrationOrigin:sources[r.id]||"unknown",updatedAt:r.updated_at,oilAllowed:Number(r.discount_amount)===0&&Array.isArray(r.addon_ids)&&r.addon_ids.length===0&&r.one_time_base_price==null&&!r.one_time_service_name&&(!r.one_time_addons||Array.isArray(r.one_time_addons)&&r.one_time_addons.length===0),corrections:corrections[r.id]||[],phone:r.whatsapp_consent?r.customer_phone:null,consent:r.whatsapp_consent,photoAvailable:photos.has(r.id),photoRevision:photos.get(r.id)}))},{headers:NO_STORE});
  }
  if(operation==="list"){
   const {data:days,error:daysError}=await admin.from("carwash_days")
    .select("business_date,status").in("status",["open","awaiting_owner"])
    .order("business_date",{ascending:false}).limit(120);
   if(daysError)return reply(503,"تعذر قراءة الأيام");
   const dates=(days||[]).map(x=>x.business_date);
   const openDates=(days||[]).filter(x=>x.status==="open").map(x=>x.business_date);
   if(!dates.length)return NextResponse.json({ok:true,cars:[],openDates,matchedRegistrationIds:[],todaySummary:await readToday(admin,today,requested)},{headers:NO_STORE});
   const {data:cars,error:carError}=await admin.from("entries")
    .select("id,car_type,service_type,occurred_at,business_date,cash_paid,card_paid,discount_amount,customer_phone,whatsapp_consent,notes,client_mutation_id")
    .is("deleted_at",null).in("business_date",dates)
    .order("occurred_at",{ascending:false}).limit(250);
   if(carError)return reply(503,"تعذر قراءة السيارات النشطة");
   const ids=(cars||[]).map(x=>x.id);
   const stateQuery=ids.length?admin.from("carwash_entry_readiness")
    .select("entry_id,status,ready_at,delivered_at,photo_path,share_requested_at")
    .in("entry_id",ids):{data:[],error:null};
   const [stateResult,cfg]=await Promise.all([
    stateQuery,admin.from("settings").select("value").eq("key","whatsapp_ready_text").maybeSingle()
   ]);
   if(stateResult.error)return reply(503,"تعذر قراءة حالات الجاهزية");
   const statuses=new Map((stateResult.data||[]).map(r=>[r.entry_id,r]));
   const truncated=(cars||[]).length===250;
   // The list already covers today's rows unless it reached the response cap.
   const todaySummary=truncated||!dates.includes(today)?await readToday(admin,today,requested):
    operations(today,(cars||[]).filter(r=>r.business_date===today),
     new Map([...statuses].map(([id,row])=>[id,row.status as CarwashStatus])),requested,false,false,openDates.includes(today));
   const message=typeof cfg.data?.value==="string"&&cfg.data.value.trim()
    ?cfg.data.value.trim():"مرحبًا، سيارتك جاهزة للاستلام من مغسلة سيارتك اللامعة. شكرًا لزيارتك ونتشرف بخدمتك دائمًا.";
   return NextResponse.json({ok:true,readyMessage:message,truncated,todaySummary,openDates,matchedRegistrationIds:matches(cars||[],requested),
    cars:(cars||[]).map(r=>{
     const st=statuses.get(r.id);
     return {
      id:r.id,carType:r.car_type,serviceType:r.service_type,
      date:r.business_date,occurredAt:r.occurred_at,
      cash:Number(r.cash_paid),card:Number(r.card_paid),
      discount:Number(r.discount_amount),
      phone:r.whatsapp_consent?r.customer_phone:null,
      consent:r.whatsapp_consent===true,
      status:st?.status||"washing",
      readyAt:st?.ready_at||null,deliveredAt:st?.delivered_at||null,
      photoAvailable:!!st?.photo_path,shareRequestedAt:st?.share_requested_at||null
     };
    })
   },{headers:NO_STORE});
  }
  if(typeof body?.entryId!=="string"||!uuid.test(body.entryId))
   return reply(400,"معرف السيارة غير صالح");
  if(operation==="ready"||operation==="delivered"||operation==="share_opened"){
   const {data,error}=await admin.rpc("carwash_readiness_action",{
    p_entry_id:body.entryId,p_action:operation,p_actor_type:actor,
    p_actor_user:userId,p_actor_link:linkId,p_photo_path:null
   });
   if(error)return reply(409,"تعذر تحديث الحالة: "+error.message.slice(0,140));
   return NextResponse.json(data,{headers:NO_STORE});
  }
  if(operation==="photo"){
   const {data:entry,error}=await admin.from("entries")
    .select("id,business_date,deleted_at").eq("id",body.entryId).maybeSingle();
   if(error||!entry||entry.deleted_at||!entry.business_date)return reply(404,"السيارة غير متاحة");
   const day=await admin.from("carwash_days").select("status")
    .eq("business_date",entry.business_date).maybeSingle();
   if(day.error||!day.data||day.data.status==="approved")return reply(403,"هذه السيارة في يوم معتمد");
   const photo=await admin.from("carwash_entry_readiness").select("photo_path")
    .eq("entry_id",body.entryId).maybeSingle();
   if(photo.error||!photo.data?.photo_path)return reply(404,"لا توجد صورة محفوظة");
   const url=await admin.storage.from("carwash-ready-photos")
    .createSignedUrl(photo.data.photo_path,90);
   if(url.error||!url.data?.signedUrl)return reply(503,"تعذر فتح الصورة");
   return NextResponse.json({ok:true,url:url.data.signedUrl,expiresIn:90},{headers:NO_STORE});
  }
  return reply(400,"إجراء غير معروف");
 }catch{return reply(503,"تعذر تنفيذ إجراء الجاهزية");}
}
