"use client";
import {AppearanceInitializer} from "./components/AppearanceSettings";
import {startTransition,useCallback,useEffect,useState} from "react";
import dynamic from "next/dynamic";
import {AuthGate,type AppIdentity} from "./components/AuthGate";
import {ErrorBoundary} from "./components/ErrorBoundary";
import {ReorderableTabs} from "./components/ReorderableTabs";
import {NavIcon} from "./components/NavIcon";
const SectionLoading=()=> <section role="status" className="card py-8 text-center text-sm txt-muted">جارٍ فتح الصفحة...</section>;
const CarRegistrationScreen=dynamic(()=>import("./components/CarRegistrationScreen").then(m=>m.CarRegistrationScreen),{ssr:false,loading:SectionLoading});
const AnalysisTab=dynamic(()=>import("./components/AnalysisTab").then(m=>m.AnalysisTab),{ssr:false,loading:SectionLoading});
const ExpensesHub=dynamic(()=>import("./components/ExpensesHub").then(m=>m.ExpensesHub),{ssr:false,loading:SectionLoading});
const WorkersHub=dynamic(()=>import("./components/WorkersHub").then(m=>m.WorkersHub),{ssr:false,loading:SectionLoading});
const SettlementHub=dynamic(()=>import("./components/SettlementHub").then(m=>m.SettlementHub),{ssr:false,loading:SectionLoading});
const SettingsHub=dynamic(()=>import("./components/SettingsHub").then(m=>m.SettingsHub),{ssr:false,loading:SectionLoading});
const OfflineStatusBadge=dynamic(()=>import("./components/OfflineStatusBadge").then(m=>m.OfflineStatusBadge),{ssr:false});
const ServiceWorkerRegister=dynamic(()=>import("./components/ServiceWorkerRegister").then(m=>m.ServiceWorkerRegister),{ssr:false});
const ErrorMonitor=dynamic(()=>import("./components/ErrorMonitor").then(m=>m.ErrorMonitor),{ssr:false});
type Tab="car"|"dashboard"|"expenses"|"workers"|"settlement"|"settings";
const pages:{key:Tab;label:string}[]=[
 {key:"car",label:"تسجيل سيارة"},
 {key:"dashboard",label:"اللوحة الرئيسية"},
 {key:"expenses",label:"المصروفات"},
 {key:"workers",label:"العمال والرواتب"},
 {key:"settlement",label:"اعتماد الموازنة"},
 {key:"settings",label:"الإعدادات"}
];
const STORE="bright_carwash_manager_last_tab_v3";
const preloadOrder:Tab[]=["car","dashboard","expenses","workers","settlement","settings"];
const valid=(v:string|null):v is Tab=>pages.some(x=>x.key===v);
function CarwashApp({identity}:{identity:AppIdentity}){
 const [settlementLink,setSettlementLink]=useState(0);
 const [tab,setTab]=useState<Tab>("car");
 const [restored,setRestored]=useState(false);
 const [registrationReady,setRegistrationReady]=useState(false);
 const [mounted,setMounted]=useState<ReadonlySet<Tab>>(()=>new Set());
 const mount=useCallback((next:Tab)=>{
  setMounted(previous=>previous.has(next)?previous:new Set([...previous,next]));
 },[]);
 const enter=useCallback((next:Tab)=>{setTab(next);mount(next);},[mount]);
 const onRegistrationReady=useCallback(()=>setRegistrationReady(true),[]);
 useEffect(()=>{
  const direct=new URLSearchParams(window.location.search).get("tab");
  let saved:string|null=null;
  try{saved=localStorage.getItem(STORE);}catch{}
  const initial=valid(direct)?direct:valid(saved)?saved:"car";
  enter(initial);
  setRestored(true);
  function pop(){
   const direct=new URLSearchParams(window.location.search).get("tab");
   if(direct==="settlement"&&new URLSearchParams(window.location.search).has("day"))setSettlementLink(v=>v+1);
   enter(valid(direct)?direct:initial);
  }
  window.addEventListener("popstate",pop);
  return()=>window.removeEventListener("popstate",pop);
 },[enter]);
 useEffect(()=>{
  if(!restored||(tab==="car"&&!registrationReady))return;
  const connection=(navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection;
  if(connection?.saveData||["slow-2g","2g"].includes(connection?.effectiveType||""))return;
  const next=preloadOrder.find(page=>!mounted.has(page));
  if(!next)return;
  let timer:number|undefined;
  let idle:number|undefined;
  const schedule=()=>{
   if(document.hidden||!navigator.onLine||timer!==undefined||idle!==undefined)return;
   timer=window.setTimeout(()=>{
    timer=undefined;
    const warm=()=>{
     idle=undefined;
     if(!document.hidden&&navigator.onLine)startTransition(()=>mount(next));
    };
    if(typeof window.requestIdleCallback==="function")idle=window.requestIdleCallback(warm,{timeout:900});
    else warm();
   },350);
  };
  schedule();
  window.addEventListener("online",schedule);
  document.addEventListener("visibilitychange",schedule);
  return()=>{
   if(timer!==undefined)window.clearTimeout(timer);
   if(idle!==undefined)window.cancelIdleCallback(idle);
   window.removeEventListener("online",schedule);
   document.removeEventListener("visibilitychange",schedule);
  };
 },[mounted,mount,registrationReady,restored,tab]);
 const navigate=useCallback((next:Tab,day?:string)=>{
  if(next===tab&&!day)return;
  enter(next);
  try{localStorage.setItem(STORE,next);}catch{}
  const url=new URL(window.location.href);
  url.searchParams.set("tab",next);
  for(const key of ["section","day","worker","quickAdd"])url.searchParams.delete(key);
  if(day){url.searchParams.set("day",day);setSettlementLink(v=>v+1);}
  window.history.pushState({tab:next},"",url.pathname+url.search+url.hash);
 },[enter,tab]);
 return <ErrorBoundary>
  <ErrorMonitor/>
  <AppearanceInitializer/>
  <div className="app-shell" dir="rtl">
   <header className="app-header carwash-compact-header">
    <h1 className="text-2xl sm:text-3xl font-extrabold">مغسلة سيارتك اللامعة</h1>

   </header>
   <ReorderableTabs items={pages.map(p=>({id:p.key,label:p.label,icon:<NavIcon name={p.key}/>}))} active={tab} onSelect={navigate} storageKey={"bright_carwash_main_tab_order_v1:"+identity.userId} label="الصفحات الرئيسية" className="carwash-main-tabs" testId="manager-main-tabs"/>
   <main className="content-section-wrapper">
    {mounted.has("car")&&<div hidden={tab!=="car"}><CarRegistrationScreen manager managerUserId={identity.userId}
     active={tab==="car"} onReady={onRegistrationReady} onOpenDay={day=>navigate("settlement",day)}/></div>}
    {mounted.has("dashboard")&&<div hidden={tab!=="dashboard"}><AnalysisTab onOpenDay={day=>navigate("settlement",day)}/></div>}
    {mounted.has("expenses")&&<div hidden={tab!=="expenses"}><ExpensesHub/></div>}
    {mounted.has("workers")&&<div hidden={tab!=="workers"}><WorkersHub/></div>}
    {mounted.has("settlement")&&<div hidden={tab!=="settlement"}><SettlementHub key={settlementLink} active={tab==="settlement"}/></div>}
    {mounted.has("settings")&&<div hidden={tab!=="settings"}><SettingsHub identity={identity}/></div>}
   </main>
   <div id="toast-container"/>
   <OfflineStatusBadge/>
   <ServiceWorkerRegister/>
  </div>
 </ErrorBoundary>;
}
export default function Home(){
 return <AuthGate>{identity=><CarwashApp key={identity.userId} identity={identity}/>}</AuthGate>;
}
