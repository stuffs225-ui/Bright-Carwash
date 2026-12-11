"use client";
import {AppearanceSettings} from "./AppearanceSettings";
import {ThemeSwitch} from "./ModeSwitch";
import {Bell,CarFront,ChevronLeft,ClipboardCheck,DatabaseBackup,Link2,Package,Settings2,Smartphone,Users} from "lucide-react";
import {useEffect,useMemo,useState} from "react";
import dynamic from "next/dynamic";
import type {AppIdentity} from "./AuthGate";
const LoadingSection=()=> <section role="status" className="card text-center py-5 txt-muted">جارٍ فتح الإعداد...</section>;
const SettingsTab=dynamic(()=>import("./SettingsTab").then(m=>m.SettingsTab),{ssr:false,loading:LoadingSection});
const WorkerDirectorySettings=dynamic(()=>import("./WorkerDirectorySettings").then(m=>m.WorkerDirectorySettings),{ssr:false,loading:LoadingSection});
const InventoryTab=dynamic(()=>import("./InventoryTab").then(m=>m.InventoryTab),{ssr:false,loading:LoadingSection});
const AccountSettings=dynamic(()=>import("./AccountSettings").then(m=>m.AccountSettings),{ssr:false,loading:LoadingSection});
const AlertsTab=dynamic(()=>import("./AlertsTab").then(m=>m.AlertsTab),{ssr:false,loading:LoadingSection});
const ReconciliationTab=dynamic(()=>import("./ReconciliationTab").then(m=>m.ReconciliationTab),{ssr:false,loading:LoadingSection});
const UsersTab=dynamic(()=>import("./UsersTab").then(m=>m.UsersTab),{ssr:false,loading:LoadingSection});
const ImportSheetSection=dynamic(()=>import("./ImportSheetSection").then(m=>m.ImportSheetSection),{ssr:false,loading:LoadingSection});

import {SystemStatusCenter} from "./SystemStatusCenter";

type Section="status"|"home"|"workers"|"services"|"operations"|"inventory"|"alerts"|"links"|"device"|"audit"|"backup";
const groups=[
 {title:"التشغيل",items:[
  {key:"services",title:"الخدمات والأسعار",description:"أسعار الغسيل والخدمات السريعة والإضافات",icon:CarFront},
  {key:"operations",title:"إعدادات التشغيل",description:"تسجيل السيارات، رسائل واتساب، وهدف التعادل",icon:Settings2},
  {key:"inventory",title:"إدارة المخزون اليدوية",description:"الجرد والوصفات لمن يحتاج تتبّع الكميات",icon:Package},
  {key:"alerts",title:"التنبيهات اليومية",description:"تنبيهات التشغيل والموازنات المعلقة",icon:Bell}
 ]},
 {title:"الفريق والوصول",items:[
  {key:"workers",title:"ملفات العمال",description:"إضافة عامل وتعديل بياناته وأرشفة ملفه",icon:Users},
  {key:"links",title:"روابط الدخول والصلاحيات",description:"إنشاء وإدارة روابط العامل والمدير",icon:Link2},
  {key:"device",title:"جهاز المدير",description:"حالة الجهاز المعتمد وإلغاء ربطه",icon:Smartphone}
 ]},
 {title:"البيانات والنسخ",items:[
  {key:"audit",title:"مراجعة البيانات",description:"الفروقات واستيراد السجلات للمراجعة",icon:ClipboardCheck},
  {key:"status",title:"حالة النظام",description:"الاتصال والمزامنة وصحة النسخ الاحتياطية",icon:Smartphone},
  {key:"backup",title:"النسخ الاحتياطية",description:"آخر نسخة مشفرة وفحص سلامتها",icon:DatabaseBackup}
 ]}
] as const;
const cards=groups.flatMap(group=>[...group.items]);
const normalizeSearch=(text:string)=>text.replace(/[إأآ]/g,"ا").replace(/ة/g,"ه").trim();
const validSection=(value:string|null):value is Section=>
 value==="home"||cards.some(x=>x.key===value);
export function SettingsHub({identity}:{identity:AppIdentity}){
 const [section,setSection]=useState<Section>("home");
 const [focusWorker,setFocusWorker]=useState<string|undefined>(undefined);
 const [quickAdd,setQuickAdd]=useState(false);
 const [search,setSearch]=useState("");
 useEffect(()=>{
  const readRoute=()=>{
   const query=new URLSearchParams(window.location.search);
   if(query.get("tab")!=="settings")return;
   const wanted=query.get("section");
   setSection(validSection(wanted)?wanted:"home");
   const id=query.get("worker")||"";
   setFocusWorker(/^[a-f0-9-]{36}$/i.test(id)?id:undefined);
   setQuickAdd(query.get("quickAdd")==="1");
  };
  readRoute();window.addEventListener("popstate",readRoute);
  return()=>window.removeEventListener("popstate",readRoute);
 },[]);
 const visible=useMemo(()=>{
  const query=normalizeSearch(search);
  return groups.map(group=>({...group,items:group.items.filter(item=>
   normalizeSearch(item.title+" "+item.description+" "+group.title).includes(query)
  )})).filter(group=>group.items.length);
 },[search]);
 function navigate(next:Section,options?:{worker?:string;quickAdd?:boolean}){
  setSection(next);setFocusWorker(options?.worker);
  setQuickAdd(Boolean(options?.quickAdd));
  try{
   const url=new URL(window.location.href);
   url.searchParams.set("tab","settings");
   if(next==="home")url.searchParams.delete("section");
   else url.searchParams.set("section",next);
   if(options?.worker)url.searchParams.set("worker",options.worker);
   else url.searchParams.delete("worker");
   if(options?.quickAdd)url.searchParams.set("quickAdd","1");
   else url.searchParams.delete("quickAdd");
   window.history.replaceState({tab:"settings"},"",url.pathname+url.search+url.hash);
  }catch{}
 }
 const current=cards.find(p=>p.key===section);
 return <div className="space-y-4" dir="rtl" data-testid="settings-control-center">
  <section className="card">
   <div className="flex items-start justify-between gap-3">
    <div>
     <h2 className="section-title mb-1">{section==="home"?"مركز إعدادات المغسلة":current?.title||"الإعدادات"}</h2>
     <p className="txt-muted text-sm">{section==="home"?"التشغيل، الوصول، وإدارة البيانات":current?.description}</p>
    </div>
    {section!=="home"&&<button type="button" className="btn-secondary shrink-0 text-sm"
     onClick={()=>navigate("home")} data-testid="settings-back">كل الإعدادات</button>}
   </div>
  </section>
  {section==="home"&&<>
   <label className="form-label px-1">ابحث عن إعداد
    <input type="search" value={search} onChange={e=>setSearch(e.target.value)}
     placeholder="الأسعار، روابط الدخول، النسخ الاحتياطية…"/>
   </label>
   {visible.map(group=><section key={group.title} className="space-y-2">
    <h3 className="px-1 text-sm font-bold txt-muted">{group.title}</h3>
    <div className="card p-0 overflow-hidden divide-y" style={{borderColor:"var(--border)"}}>
     {group.items.map(item=><button type="button" key={item.key}
      onClick={()=>navigate(item.key)} className="w-full min-h-[66px] px-3 py-3 sm:px-4 flex gap-3 items-center text-start hover:bg-[var(--surface-2)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px]">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl shrink-0 tone-blue" aria-hidden="true"><item.icon size={20}/></span>
      <span className="min-w-0 flex-1"><strong className="block text-sm">{item.title}</strong>
       <span className="block txt-muted text-xs mt-1 leading-relaxed">{item.description}</span></span>
      <ChevronLeft size={16} aria-hidden="true" className="txt-muted shrink-0"/>
     </button>)}
    </div>
   </section>)}
   {visible.length===0&&<p role="status" className="card txt-muted text-sm">لم نجد إعدادًا بهذا الاسم.</p>}
   {!search.trim()&&<section className="card space-y-3"><div className="modern-section-head"><h3 className="subsection-title mb-0">المظهر والتخصيص</h3><ThemeSwitch/></div><AppearanceSettings/></section>}
  </>}
  {section==="workers"&&<WorkerDirectorySettings focusWorkerId={focusWorker} startQuickAdd={quickAdd}/>}
  {section==="services"&&<SettingsTab section="services"/>}
  {section==="operations"&&<SettingsTab section="general"/>}
  {section==="inventory"&&<InventoryTab/>}
  {section==="alerts"&&<AlertsTab isOwner/>}
  {section==="links"&&<UsersTab/>}
  {section==="device"&&<AccountSettings identity={identity}/>}
  {section==="audit"&&<div className="space-y-4"><ReconciliationTab/><ImportSheetSection/></div>}
  {section==="status"&&<SystemStatusCenter/>}
  {section==="backup"&&<SettingsTab section="backup"/>}
 </div>;
}
