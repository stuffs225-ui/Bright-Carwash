"use client";
import {confirmRegistration} from "@/lib/registrationConfirmation";

import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {storeWorkerCatalog,loadWorkerCatalog,queueWorkerRecord,queueWorkerRecords,listWorkerRecords,deleteWorkerRecord,countWorkerRecords,requestWorkerStoragePersistence,type WorkerSubmission} from "@/lib/workerOfflineQueue";
import {normalizeSaudiMobile} from "@/lib/phone";
import {supabase} from "@/lib/supabaseClient";
import {RECENT_SERVICE_STORAGE_KEY,parseRecentByCar,recommendedForCar,recentPresetForCar,type RecentByCar}
 from "@/lib/carwashQuickService";
import {CrewPayroll} from "@/app/components/CrewPayroll";
import {WorkerDailySummary} from "@/app/components/WorkerDailySummary";
import {BulkCarRegistration,bulkRegistrationLabel} from "./BulkCarRegistration";
import {ReadyCarsPanel} from "./ReadyCarsPanel";
import {VehicleIllustration} from "./VehicleIllustration";
import {NavIcon} from "./NavIcon";
import {PaymentIcon} from "./PaymentIcon";
import {workerText,workerCarName,workerServiceName,workerAddonName,workerMessage,workerMoney,readWorkerLocale,persistWorkerLocale,workerDirection,type WorkerLocale,type WorkerKey} from "@/lib/workerI18n";

type Preset={id:string;car_type:string;service_type:string;amount:number;sort_order?:number};
type Addon={id:string;name:string;price:number};
type Catalog={label:string;presets:Preset[];addons:Addon[];
 discountLimit?:number;manualServiceEnabled?:boolean;manualAddonEnabled?:boolean;fastRecentEnabled?:boolean};
const sar=(value:number)=>new Intl.NumberFormat("ar-SA-u-nu-latn",{maximumFractionDigits:2,minimumFractionDigits:2}).format(value)+" ر.س";
const rounded=(n:number)=>Math.round(n*100)/100;

export function CarRegistrationScreen({token="",manager=false,managerUserId="",active=true,onReady,onOpenDay}:{
 token?:string;manager?:boolean;managerUserId?:string;active?:boolean;onReady?:()=>void;onOpenDay?:(day:string)=>void
}){
 // Stable per-manager namespace, not an authorization credential.
 // Outbox records are encrypted using a random non-extractable device key.
 const outboxKey=manager
  ? (/^[0-9a-f-]{36}$/i.test(managerUserId)?managerUserId.toLowerCase().replace(/-/g,"").padEnd(64,"0"):"")
  :token;
 const [catalog,setCatalog]=useState<Catalog|null>(null);
 const [language,setLanguage]=useState<WorkerLocale>("en");
 const locale:WorkerLocale=manager?"ar":language;
 const tt=(key:WorkerKey,vars?:Record<string,string|number>)=>workerText(locale,key,vars);
 const money=(value:number)=>manager?sar(value):workerMoney(value);
 useEffect(()=>{
  if(manager)return;
  const saved=readWorkerLocale();
  setLanguage(saved);
  document.documentElement.lang=saved;
  document.documentElement.dir=workerDirection(saved);
  document.documentElement.removeAttribute("data-worker-lang-pending");
 },[manager]);
 useEffect(()=>{
  if(manager)return;
  document.title=workerText(locale,"reg.title");
 },[locale,manager]);
 function selectLanguage(lang:WorkerLocale){
  if(manager)return;
  setLanguage(lang);persistWorkerLocale(lang);
  document.documentElement.lang=lang;
  document.documentElement.dir=workerDirection(lang);
 }
 const [invalid,setInvalid]=useState("");
 const [busy,setBusy]=useState(false);
 const [bulk,setBulk]=useState(false);
 const [loading,setLoading]=useState(true);
 const [presetId,setPresetId]=useState("");
 const [carType,setCarType]=useState("");
 const [recentByCar,setRecentByCar]=useState<RecentByCar>({});
 useEffect(()=>{
  try{setRecentByCar(parseRecentByCar(localStorage.getItem(RECENT_SERVICE_STORAGE_KEY)));}
  catch{setRecentByCar({});}
 },[]);
 const [showServiceChoices,setShowServiceChoices]=useState(false);
 const [showMoreServices,setShowMoreServices]=useState(false);
 const [manualMode,setManualMode]=useState(false);
 const [manualService,setManualService]=useState("");
 const [manualPrice,setManualPrice]=useState("");
 const [priceReason,setPriceReason]=useState("");

 const [selectedAddons,setSelectedAddons]=useState<string[]>([]);
 const [method,setMethod]=useState<"cash"|"card"|"mixed"|"oil">("cash");
 const [queued,setQueued]=useState(0);
 const [cash,setCash]=useState("");
 const [card,setCard]=useState("");
 const [customerPhone,setCustomerPhone]=useState("");
 const [notes,setNotes]=useState("");
 const [status,setStatus]=useState("");
 const [summaryVersion,setSummaryVersion]=useState(0);
 const [error,setError]=useState("");
 const paymentSection=useRef<HTMLDivElement>(null);
 function revealPayment(){if(manager)return;requestAnimationFrame(()=>{paymentSection.current?.scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});});}
 const syncActive=useRef(false);
 const savingNow=useRef(false);
 const retryAfter=useRef(0);
 const queueCount=useRef(0);
 const [view,setView]=useState<"register"|"payroll">("register");
 const [payrollUnread,setPayrollUnread]=useState(false);
 const notifyPayroll=useCallback(()=>setPayrollUnread(true),[]);
 const safeToken=manager||/^[a-f0-9]{64}$/.test(token);
 useEffect(()=>{if(!loading)onReady?.();},[loading,onReady]);

 useEffect(()=>{
  let cancelled=false;
  async function load(){
   setLoading(true);
   try{
    const headers:Record<string,string>={"content-type":"application/json"};
    if(manager){
     const {data:{session}}=await supabase.auth.getSession();
     if(!session)throw Error("جلسة المدير غير متاحة");
     headers.authorization="Bearer "+session.access_token;
    }
    const res=await fetch("/api/worker-links/catalog",{
     method:"POST",headers,body:JSON.stringify(manager?{}:{token}),cache:"no-store"
    });
    const info=await res.json().catch(()=>({}));
    if(!res.ok){if([400,401,403,410].includes(res.status)){if(!cancelled)setInvalid(info.error||"الرابط غير صالح");return;}throw Error(info.error||"تعذر تحميل البيانات");}
    if(!cancelled){
     setCatalog(info);
     if(info.presets?.length){
      let lastPayment:string|null=null;
      try{lastPayment=localStorage.getItem("carwash_last_payment_v1");}catch{}
      setPresetId("");setCarType("");setShowServiceChoices(false);
      if(lastPayment==="cash"||lastPayment==="card"||lastPayment==="mixed")setMethod(lastPayment);
     }
     if(outboxKey)void storeWorkerCatalog(outboxKey,info).catch(()=>setError(tt("error.localSave")));
    }
   }catch(e){
    const fallback=outboxKey?await loadWorkerCatalog(outboxKey).catch(()=>null):null;
    if(!cancelled){
     if(fallback){setCatalog(fallback);}
     else setInvalid(e instanceof Error?e.message:"تعذر فتح الرابط");
    }
   }
   finally{if(!cancelled)setLoading(false);}
  }
  void load();return()=>{cancelled=true;};
 },[token,manager,outboxKey]);

 useEffect(()=>{
  if(manager)return;
  document.documentElement.classList.add("touch-mode");
  return()=>document.documentElement.classList.remove("touch-mode");
 },[]);
 useEffect(()=>{
  if(manager||!safeToken||!("serviceWorker" in navigator))return;
  void navigator.serviceWorker.register("/sw.js",{scope:"/"}).catch(()=>{});
 },[safeToken,manager]);

 const replay=useCallback(async()=>{
  if(!outboxKey||syncActive.current||!navigator.onLine||Date.now()<retryAfter.current)return;
  syncActive.current=true;
  let sent=0,blocked=0;
  try{
   const rows=await listWorkerRecords(outboxKey);
   queueCount.current=rows.length;setQueued(rows.length);
   let bearer="";
   if(manager&&rows.length){
    const {data:{session}}=await supabase.auth.getSession();
    if(!session)return;
    bearer=session.access_token;
   }
   for(const row of rows){
    try{
     const response=await fetch("/api/worker-links/record",{
      method:"POST",headers:{"content-type":"application/json",...(manager?{authorization:"Bearer "+bearer}:{})},
      body:JSON.stringify({...row.payload,...(manager?{}:{token})}),cache:"no-store",
      signal:typeof AbortSignal.timeout==="function"?AbortSignal.timeout(15000):undefined
     });
     const receipt=await response.json().catch(()=>null);
     if(response.ok&&receipt?.ok===true&&typeof receipt.id==="string"&&receipt.id){
      await deleteWorkerRecord(row.id);sent++;continue;
     }
     if(response.status===429){retryAfter.current=Date.now()+65000;break;}
     if(response.status>=500||response.ok){retryAfter.current=Date.now()+10000;break;}
     blocked++;
    }catch{retryAfter.current=Date.now()+10000;break;}
   }
   const remaining=(await listWorkerRecords(outboxKey)).length;
   queueCount.current=remaining;setQueued(remaining);
   if(blocked){retryAfter.current=Math.max(retryAfter.current,Date.now()+60000);setError(workerText(locale,"error.rejected"));}
   if(sent){setSummaryVersion(v=>v+1);window.dispatchEvent(new Event("carwash:data-changed"));}
  }catch{setError(workerText(locale,"error.localRead"));retryAfter.current=Date.now()+30000;}
  finally{syncActive.current=false;}
 },[token,manager,outboxKey,locale]);
 useEffect(()=>{
  if(!outboxKey)return;
  let live=true;
  void requestWorkerStoragePersistence();
  const run=()=>{if(live&&!document.hidden)void replay();};
  void listWorkerRecords(outboxKey).then(rows=>{if(live){queueCount.current=rows.length;setQueued(rows.length);run();}}).catch(()=>{if(live)setError(workerText(locale,"error.localRead"));});
  const tick=window.setInterval(()=>{if(queueCount.current>0)run();else if(!document.hidden&&navigator.onLine)void countWorkerRecords(outboxKey).then(n=>{if(live&&n>0)run();}).catch(()=>{});},10000);
  window.addEventListener("online",run);window.addEventListener("pageshow",run);window.addEventListener("focus",run);
  document.addEventListener("visibilitychange",run);
  return()=>{live=false;window.clearInterval(tick);window.removeEventListener("online",run);window.removeEventListener("pageshow",run);window.removeEventListener("focus",run);document.removeEventListener("visibilitychange",run);};
 },[outboxKey,replay,locale]);

 const preset=catalog?.presets.find(p=>p.id===presetId);
 const carChoices=[{name:"سيارة صغيرة"},{name:"سيارة كبيرة"},{name:"شاحنة"}] as const;
 const otherCarTypes=Array.from(new Set((catalog?.presets||[]).map(p=>p.car_type)))
  .filter(name=>!carChoices.some(c=>c.name===name));
 const filteredPresets=recommendedForCar(catalog?.presets||[],carType,recentByCar);
 const quickPresets=carChoices.flatMap(({name})=>
  recommendedForCar(catalog?.presets||[],name,recentByCar).slice(0,1));
 const serviceSuggestions=Array.from(new Set((catalog?.presets||[]).map(p=>p.service_type)));
 function chooseCarType(name:string,chosenPreset?:string){
  setShowServiceChoices(chosenPreset===undefined);
  if(chosenPreset===undefined&&name===carType)return;
  const last=catalog?.fastRecentEnabled===false?null:
   recentPresetForCar(catalog?.presets||[],name,recentByCar);
  setCarType(name);setPresetId(chosenPreset??last?.id??"");
  setManualMode(false);setShowMoreServices(false);
  setManualPrice("");setManualService("");setPriceReason("");setSelectedAddons([]);
 }
 function rememberServiceChoice(){
  if(manualMode||!preset)return;
  const next={...recentByCar,[carType]:preset.id};
  setRecentByCar(next);
  try{localStorage.setItem(RECENT_SERVICE_STORAGE_KEY,JSON.stringify(next));}catch{}
 }
 const manualServiceAllowed=manager||catalog?.manualServiceEnabled!==false;
 const useException=manualMode;
 const totalAddons=useMemo(()=>(catalog?.addons||[])
  .filter(a=>selectedAddons.includes(a.id)).reduce((v,a)=>v+Number(a.price),0),
 [catalog,selectedAddons]);
 const manualExtras=0;
 const discountNumber=0;
 const basePrice=manualMode?Number(manualPrice||0):Number(preset?.amount||0);
 const oil=method==="oil";
 const price=oil?20:rounded(basePrice+totalAddons+manualExtras-discountNumber);
 useEffect(()=>{
  if(!preset&&!manualMode)return;
  if(method==="cash"||oil){setCash(String(price));setCard("0");}
  else if(method==="card"){setCash("0");setCard(String(price));}
  else{
   const half=rounded(price/2);
   setCash(String(half));setCard(String(rounded(price-half)));
  }
 },[price,method,presetId]);

 const paymentMismatch=method==="mixed"&&(!Number.isFinite(Number(cash))||!Number.isFinite(Number(card))||Number(cash)<0||Number(card)<0||rounded(Number(cash)+Number(card))!==price);
 async function submit(e:React.FormEvent){
  e.preventDefault();setError("");setStatus("");
  if(!catalog||busy||savingNow.current||(!preset&&!manualMode))return;
  if(oil&&(!preset||manualMode)){setError(tt("reg.oilChoose"));return;}
  if(manualMode&&!manualServiceAllowed){setError("السعر الاستثنائي معطل في الإعدادات");return;}
  if(useException&&priceReason.trim().length<3){setError("اكتب سبب الخدمة أو السعر الاستثنائي");return;}
  if(manualMode&&(manualService.trim().length<2||!Number.isFinite(basePrice)||basePrice<=0||basePrice>5000)){
   setError("اسم الخدمة أو سعرها الاستثنائي غير صحيح");return;
  }
  const c=oil?20:Number(cash),d=oil?0:Number(card),discountValue=0;
  if(!Number.isFinite(c)||!Number.isFinite(d)||c<0||d<0||
     rounded(c+d)!==price){
   setError("راجع مبلغ الكاش والشبكة؛ مجموع الدفع يجب أن يطابق السعر النهائي.");return;
  }
  const phone=customerPhone.trim()?normalizeSaudiMobile(customerPhone):null;
  if(customerPhone.trim()&&!phone){setError("رقم جوال العميل غير صحيح. يمكنك تركه فارغًا.");return;}
  const basis={
   presetId,addons:oil?[]:[...selectedAddons],cash:c,card:d,discount:discountValue,
   ...(oil?{collectionSource:"oil_invoice" as const}:{}),
   display:{carType:carType||preset?.car_type||"",serviceType:manualMode?manualService.trim():preset?.service_type||""},
   notes,customerPhone:phone,whatsappConsent:!!phone,
   ...(useException?{oneTime:{enabled:true as const,carType:carType||preset?.car_type||"",
    service:manualMode?manualService.trim():preset?.service_type||"",
    price:rounded(basePrice),addons:[],reason:priceReason.trim()}}:{})
  };
  if(!await confirmRegistration({dir:workerDirection(locale),title:tt("reg.confirmTitle"),totalLabel:tt("reg.total"),total:money(price),rows:[[oil?tt("reg.oil"):tt("reg.cash"),money(c),oil?"oil":"cash"],[tt("reg.pos"),money(d),"card"]],cancel:tt("reg.cancelConfirm"),accept:tt("reg.acceptConfirm")}))return;
  const id=crypto.randomUUID(); // Each confirmed car receives its own immutable idempotency key.
  const payload:WorkerSubmission={...basis,mutationId:id,recordedAt:new Date().toISOString()};
  savingNow.current=true;setBusy(true);
  try{
   await queueWorkerRecord(outboxKey,payload);
   queueCount.current+=1;setQueued(queueCount.current);
   rememberServiceChoice();
   setStatus("تم تسجيل السيارة بنجاح.");
   setNotes("");setSelectedAddons([]);
   setManualMode(false);setPriceReason("");setCarType("");setPresetId("");setShowServiceChoices(false);
   setManualService("");setManualPrice("");setCustomerPhone("");if(oil)setMethod("cash");
   if(navigator.onLine)void replay();
   window.scrollTo({top:0,behavior:"smooth"});
  }catch(e){
   setError(tt("error.localSave"));
  }finally{savingNow.current=false;setBusy(false);}
 }
 return <main className="worker-screen min-h-screen px-3 sm:px-4 py-6 max-w-3xl mx-auto space-y-4"
  dir={workerDirection(locale)} lang={locale}>
  <header className="card flex flex-wrap items-center justify-between gap-2" style={manager?undefined:{padding:10}}>
   <h1 style={manager?undefined:{fontSize:"1rem"}} className={manager?"section-title compact-manager-heading mb-0":"section-title mb-0"}>{manager?<span className="inline-heading-icon"><NavIcon name="car"/> تسجيل السيارات — الإدارة</span>:tt("reg.title")}</h1>
   {!manager&&<div className="flex gap-1 rounded-xl border p-1 text-xs" dir="ltr"
    role="group" aria-label="Language">
    {(["ha-NG","en","ar"] as const).map(choice=><button key={choice} type="button"
     className={locale===choice?"btn-primary px-2 py-2":"btn-secondary px-2 py-2"}
     aria-pressed={locale===choice} onClick={()=>selectLanguage(choice)}>
     {choice==="ha-NG"?"Hausa":choice==="en"?"English":"العربية"}
    </button>)}
   </div>}
  </header>
  {!manager&&safeToken&&!invalid&&!loading&&<nav className="carwash-inner-tabs" aria-label={tt("reg.title")}>
   <button type="button" className={view==="register"?"active":""} aria-current={view==="register"?"page":undefined}
    onClick={()=>setView("register")}>{tt("reg.title")}</button>
   <button type="button" className={view==="payroll"?"active":""} aria-current={view==="payroll"?"page":undefined}
    onClick={()=>{setView("payroll");setPayrollUnread(false);}}>{tt("payroll.title")}{payrollUnread&&<span className="ms-1 txt-cash" aria-label={locale==="ar"?"عملية جديدة":locale==="en"?"New activity":"Sabon aiki"}> ●</span>}</button>
  </nav>}
  {!manager&&safeToken&&!invalid&&!loading&&<div hidden={view!=="payroll"}><CrewPayroll token={token} locale={locale} refreshKey={summaryVersion} onNewActivity={notifyPayroll}/></div>}
  <div hidden={view==="payroll"&&!invalid} className="space-y-4">
  {!loading&&!invalid&&catalog&&(manager||bulk)&&<button type="button" className="btn-secondary"
   aria-pressed={bulk} disabled={busy} onClick={()=>setBulk(value=>!value)}>{bulkRegistrationLabel(locale,bulk)}</button>}
  {loading?<section className="card text-center">{tt("reg.loading")}</section>:
   invalid?<section className="card"><p className="txt-danger">{workerMessage(locale,invalid,"error.invalidLink")}</p>
    <p className="txt-muted text-sm mt-2">{tt("reg.invalid")}</p></section>:
  bulk&&catalog?<BulkCarRegistration presets={catalog.presets} locale={locale} format={money} save={async payloads=>{
   setBusy(true);
   try{
    await queueWorkerRecords(outboxKey,payloads);
    queueCount.current+=payloads.length;setQueued(queueCount.current);
    if(navigator.onLine)void replay();
   }finally{setBusy(false);}
  }}/>:<form onSubmit={submit} noValidate={!manager} className="card space-y-4 modern-registration">
   {status&&<p className="rounded-lg p-3 text-sm modern-success" style={{background:"var(--tone-green-bg)",color:"var(--tone-green-fg)"} } role="status">{workerMessage(locale,status,"reg.success")}</p>}
   {error&&<p className="txt-danger text-sm" role="alert">{workerMessage(locale,error)}</p>}
   {manager&&quickPresets.length>0&&<div className="space-y-2" data-testid="quick-vehicle-services">
    <h2 className="form-label">{tt("reg.quickServices")}</h2>
    <div className="grid grid-cols-2 gap-2">
     {quickPresets.map(item=><button type="button" key={item.id}
      className={(presetId===item.id&&!manualMode?"btn-primary":"btn-secondary")+" modern-quick-service text-start"}
      aria-pressed={presetId===item.id&&!manualMode}
      onClick={()=>chooseCarType(item.car_type,item.id)}>
      <span className="block text-sm">{workerCarName(locale,item.car_type)} · {workerServiceName(locale,item.service_type)}</span>
      <strong dir="ltr">{money(Number(item.amount))}</strong>
     </button>)}
    </div>
   </div>}
   <div className="space-y-3">
    <div className="flex items-center justify-between gap-2"><h2 className="form-label">{tt("reg.vehicle")}</h2>{!manager&&catalog&&<button type="button" className="btn-secondary text-xs" style={{minHeight:44,padding:"6px 10px"}} disabled={busy} onClick={()=>setBulk(true)}>{bulkRegistrationLabel(locale,false)}</button>}</div>
    <div className="grid grid-cols-3 gap-2" data-testid="car-type-choices">
     {carChoices.map(choice=><button type="button" key={choice.name}
      aria-pressed={carType===choice.name}
      className={(carType===choice.name?"btn-primary":"btn-secondary")+" vehicle-type-choice"}
      onClick={()=>chooseCarType(choice.name)}>
      <VehicleIllustration type={choice.name} className="vehicle-type-art"/>
      <span className="block text-sm font-bold">{workerCarName(locale,choice.name)}</span>
     </button>)}
    </div>
    {otherCarTypes.length>0&&<details className="rounded-lg border p-2" style={{borderColor:"var(--border)"}}>
     <summary className="cursor-pointer text-sm">{tt("reg.other")}</summary>
     <div className="carwash-quick-choices mt-2">
      {otherCarTypes.map(name=><button type="button" key={name}
       className={carType===name?"active":""} onClick={()=>chooseCarType(name)}>{workerCarName(locale,name)}</button>)}
     </div>
    </details>}
   </div>
   {carType&&showServiceChoices&&<div className="space-y-3" data-testid="service-choices">
    <h2 className="form-label">{tt("reg.wash")}</h2>
    {filteredPresets.length>0?<div className="grid grid-cols-2 gap-2">
     {filteredPresets.slice(0,showMoreServices?100:6).map(p=><button type="button" key={p.id}
      className={!manualMode&&presetId===p.id?"btn-primary p-3 text-start":"btn-secondary p-3 text-start"}
      aria-pressed={!manualMode&&presetId===p.id}
      onClick={()=>{setPresetId(p.id);setManualMode(false);setManualService("");setManualPrice("");
       try{localStorage.setItem("carwash_last_preset_v1",p.id);}catch{}revealPayment();}}>
      <span className="block font-bold">{recentByCar[carType]===p.id?"⭐ ":""}{workerServiceName(locale,p.service_type)}</span>
      <strong className="block text-lg" dir="ltr">{money(Number(p.amount))}</strong>
     </button>)}
    </div>:<div className="grid grid-cols-2 gap-2">
     {serviceSuggestions.map(service=><button key={service} type="button"
      className={manualMode&&manualService===service?"btn-primary p-3":"btn-secondary p-3"}
      onClick={()=>{setPresetId("");setManualService(service);setManualPrice("");
       setPriceReason("تسعير يدوي للخدمة");setManualMode(true);}}>
      {workerServiceName(locale,service)}
     </button>)}
    </div>}
    {filteredPresets.length>6&&<button type="button" className="btn-secondary w-full"
     onClick={()=>setShowMoreServices(v=>!v)}>{showMoreServices?tt("reg.less"):tt("reg.more")}</button>}
    {manualServiceAllowed&&preset&&<button type="button" className="btn-secondary w-full"
     aria-expanded={manualMode} onClick={()=>{
      if(manualMode){setManualMode(false);setManualService("");setManualPrice("");}
      else{setManualMode(true);setManualService(preset?.service_type||"");
       setManualPrice(String(preset?.amount||""));setPriceReason("تعديل السعر يدويًا");}
     }}>{manualMode&&preset?tt("reg.official"):tt("reg.manual")}</button>}
    {manualMode&&<div className="rounded-xl border p-3 space-y-3" style={{borderColor:"var(--border)"}}>
     <label className="form-label">{tt("reg.service")}
      <input maxLength={80}
       value={!manager&&preset?.service_type===manualService
        ?workerServiceName(locale,manualService):manualService}
       onChange={e=>setManualService(e.target.value)}/>
     </label>
     <label className="form-label">{manager?"السعر لهذه السيارة (ر.س)":tt("reg.manualPrice")}
      <input type="number" inputMode="decimal" min=".01" max="5000" step=".01"
       value={manualPrice} onChange={e=>setManualPrice(e.target.value)} onKeyDown={e=>{if(!manager&&e.key==="Enter"){e.preventDefault();e.currentTarget.blur();revealPayment();}}}/>
     </label>
    </div>}
   </div>}
   {!oil&&(preset||manualMode)&&(catalog?.addons.length||0)>0&&<details className="border rounded-lg p-3">
    <summary className="cursor-pointer font-semibold">{tt("reg.addons")}
     {selectedAddons.length>0&&<span className="ms-2 txt-muted">({selectedAddons.length})</span>}
    </summary>
    <div className="space-y-2 pt-3">
    {catalog?.addons.map(a=><label key={a.id} className="flex items-center justify-between gap-2 p-3 border rounded-lg">
     <span><input type="checkbox" checked={selectedAddons.includes(a.id)}
      onChange={e=>setSelectedAddons(v=>e.target.checked?[...v,a.id]:v.filter(z=>z!==a.id))}/> {workerAddonName(locale,a.name)}</span>
     <span>{money(Number(a.price))}</span>
    </label>)}
   </div></details>}

   {useException&&<details className="border rounded-lg p-3">
    <summary className="cursor-pointer text-sm">{tt("reg.reason")}</summary>
    <input type="text" className="w-full mt-2" maxLength={300} required value={!manager&&["تعديل السعر يدويًا","تسعير يدوي للخدمة"].includes(priceReason)?tt("reg.manual"):priceReason}
     onChange={e=>setPriceReason(e.target.value)} placeholder={tt("reg.reasonHint")}/>
   </details>}
   {(preset||manualMode)&&<>
   <div className="space-y-2" ref={paymentSection} style={{scrollMarginTop:16}} data-testid="payment-section">
    <p className="form-label">{tt("reg.payment")}</p>
    <div className="payment-choice-grid" style={{gridTemplateColumns:"repeat(2,minmax(0,1fr))"}} data-testid="payment-method-choices" role="group" aria-label={tt("reg.payment")}>
     {(["cash","card","mixed","oil"] as const).map(x=>
      <button type="button" key={x} className="payment-choice" style={x==="oil"?{"--pay-ink":"var(--tone-blue-fg)","--pay-bg":"var(--tone-blue-bg)"} as React.CSSProperties:undefined} data-method={x} aria-pressed={method===x}
       onClick={()=>{
        if(x==="oil"){if(!preset){setError(tt("reg.oilChoose"));return;}setManualMode(false);setSelectedAddons([]);setPriceReason("");setError("");}
        setMethod(x);
        try{localStorage.setItem("carwash_last_payment_v1",x==="oil"?"cash":x);}catch{}
       }}>
       <PaymentIcon method={x}/>
       <span>{x==="cash"?tt("reg.cash"):x==="card"?tt("reg.pos"):x==="oil"?tt("reg.oil"):tt("reg.mixed")}</span>
       <svg className="payment-selected-mark" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m3 8 3 3 7-7"/></svg>
      </button>)}
    </div>
   </div>
   {oil&&<p className="txt-muted text-sm" data-testid="oil-invoice-hint">{tt("reg.oilHint")}</p>}
   {method==="mixed"&&<div className="grid grid-cols-2 gap-3 mixed-payment-fields">
    <label className="form-label">{tt("reg.cashAmount")}
     <input aria-invalid={paymentMismatch} aria-describedby={paymentMismatch?"payment-error":undefined} style={paymentMismatch?{borderColor:"#d92d20",borderWidth:2}:undefined} type="number" inputMode="decimal" min="0" step=".01" value={cash}
      onChange={e=>setCash(e.target.value)}/>
    </label>
    <label className="form-label">{tt("reg.posAmount")}
     <input aria-invalid={paymentMismatch} aria-describedby={paymentMismatch?"payment-error":undefined} style={paymentMismatch?{borderColor:"#d92d20",borderWidth:2}:undefined} type="number" inputMode="decimal" min="0" step=".01" value={card}
      onChange={e=>setCard(e.target.value)}/>
    </label>
   </div>}
   {paymentMismatch&&<p id="payment-error" className="txt-danger text-sm" role="alert">{tt("reg.mismatch",{amount:money(price)})}</p>}
   {(totalAddons+manualExtras)>0&&<div className="rounded-xl p-3 flex justify-between gap-2 text-sm" style={{background:"var(--surface-3)"}}><span>{tt("reg.extras")}</span><strong>{money(totalAddons+manualExtras)}</strong></div>}
   </>}
   <details className="border rounded-lg p-3">
    <summary className="cursor-pointer font-semibold">{tt("reg.info")}</summary>
    <div className="space-y-3 pt-3">
     <label className="form-label">{tt("reg.notes")}
      <input type="text" maxLength={500} value={notes} onChange={e=>setNotes(e.target.value)}
       placeholder={tt("reg.notesHint")}/>
     </label>
     <label className="form-label">{tt("reg.phone")}
      <input type="tel" inputMode="tel" value={customerPhone} onChange={e=>setCustomerPhone(e.target.value)}
       placeholder="05XXXXXXXX"/>
     </label>

    </div>
   </details>
   <div className="modern-action-dock" style={manager?undefined:{position:"static"}} data-testid="registration-action-dock">
    <div className="modern-dock-total"><span>{tt("reg.total")}</span><strong dir="ltr">{preset||manualMode?money(Math.max(0,price)):"—"}</strong></div>
    <button className="btn-primary" type="submit" disabled={busy||(!preset&&!manualMode)||price<=0}>{busy?tt("reg.saving"):tt("reg.save")}</button>
   </div>

  </form>}
  {safeToken&&!invalid&&<ReadyCarsPanel active={active} token={manager?undefined:token} manager={manager} locale={locale} refreshKey={summaryVersion} outboxKey={outboxKey} queued={queued} presets={catalog?.presets}/> }
  {safeToken&&!invalid&&<WorkerDailySummary active={active} token={manager?undefined:token}
   manager={manager} locale={locale} refreshKey={summaryVersion} queued={queued} outboxKey={outboxKey} onOpenDay={onOpenDay}/>}
  </div>
 </main>;
}
