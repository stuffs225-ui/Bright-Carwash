"use client";
import {confirmRegistration} from "@/lib/registrationConfirmation";
import {registrationPhotoFile,registrationPhotoFailure} from "@/lib/registrationCamera";
import {COMMON_PRICES,isFixedCar,sharedPriceAmounts,priceChoice,defaultPrice,officialOilPreset,type FixedPriceChoice} from "@/lib/fixedRegistrationPrices";
import {announceCommittedCars,registrationHaptic,choiceHaptic,prepareRegistrationSound,registrationSuccessSound} from "@/lib/registrationFeedback";

import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {storeWorkerCatalog,loadWorkerCatalog,queueWorkerRecord,queueWorkerRecords,listWorkerRecords,deleteWorkerRecord,countWorkerRecords,requestWorkerStoragePersistence,managerRegistrationNamespace,type WorkerSubmission} from "@/lib/workerOfflineQueue";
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
import {WorkerSettings} from "./WorkerSettings";
import {DEFAULT_WORKER_PREFS,readWorkerPreferences,saveWorkerPreferences,type WorkerPreferences} from "@/lib/workerPreferences";
import {PaymentMethodChoices,type NewPaymentMethod} from "./PaymentMethodChoices";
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
  ? managerRegistrationNamespace(managerUserId)
  :token;
 const [preferences,setPreferences]=useState<WorkerPreferences>(DEFAULT_WORKER_PREFS);
 const {sound,sunlight,accent,large}=manager?DEFAULT_WORKER_PREFS:preferences;
 useEffect(()=>{if(!manager)setPreferences(readWorkerPreferences());},[manager]);
 function updatePreferences(next:WorkerPreferences){setPreferences(next);return saveWorkerPreferences(next);}
 useEffect(()=>{if(manager)return;const root=document.documentElement;root.dataset.workerAccent=accent;root.dataset.workerSun=String(sunlight);root.dataset.workerLarge=String(large);return()=>{delete root.dataset.workerAccent;delete root.dataset.workerSun;delete root.dataset.workerLarge;};},[manager,accent,sunlight,large]);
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
 const [quickException,setQuickException]=useState(false);
 const [advancedPrice,setAdvancedPrice]=useState(false);
 const [manualService,setManualService]=useState("");
 const [manualPrice,setManualPrice]=useState("");
 const [priceReason,setPriceReason]=useState("");

 const [selectedAddons,setSelectedAddons]=useState<string[]>([]);
 const [method,setMethod]=useState<NewPaymentMethod|null>(null);
 const [paymentAttention,setPaymentAttention]=useState(false);
 const [queued,setQueued]=useState(0);
 const [customerPhone,setCustomerPhone]=useState("");
 const [notes,setNotes]=useState("");
 const [status,setStatus]=useState("");
 const [catalogReload,setCatalogReload]=useState(0);
 const [catalogNeedsConnection,setCatalogNeedsConnection]=useState(false);
 const [connected,setConnected]=useState(true);
 useEffect(()=>{const update=()=>setConnected(navigator.onLine);update();window.addEventListener("online",update);window.addEventListener("offline",update);return()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update);};},[]);
 useEffect(()=>{if(!catalogNeedsConnection)return;const retry=()=>setCatalogReload(v=>v+1);window.addEventListener("online",retry);return()=>window.removeEventListener("online",retry);},[catalogNeedsConnection]);
 const [summaryVersion,setSummaryVersion]=useState(0);
 const [error,setError]=useState("");
 const [photoNotice,setPhotoNotice]=useState("");
 const paymentSection=useRef<HTMLDivElement>(null);
 function revealPayment(){requestAnimationFrame(()=>{paymentSection.current?.scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});});}
 const syncActive=useRef(false);
 const savingNow=useRef(false);
 const retryAfter=useRef(0);
 const queueCount=useRef(0);
 const [view,setView]=useState<"register"|"payroll"|"settings">("register");
 const [payrollUnread,setPayrollUnread]=useState(false);
 const notifyPayroll=useCallback(()=>setPayrollUnread(true),[]);
 const safeToken=manager||/^[a-f0-9]{64}$/.test(token);
 useEffect(()=>{if(!loading)onReady?.();},[loading,onReady]);

 useEffect(()=>{
  let cancelled=false;
  async function load(){
   setLoading(true);setInvalid("");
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
    if(!res.ok){if([400,401,403,410].includes(res.status)){if(!cancelled){setInvalid(info.error||"الرابط غير صالح");setCatalogNeedsConnection(false);}return;}throw Error(info.error||"تعذر تحميل البيانات");}
    if(!cancelled){
     setCatalog(info);setCatalogNeedsConnection(false);
     if(info.presets?.length){
      setPresetId("");setCarType("");setShowServiceChoices(false);setMethod(null);setPaymentAttention(false);
     }
     if(outboxKey)void storeWorkerCatalog(outboxKey,info).catch(()=>setError(tt("error.localSave")));
    }
   }catch(e){
    const fallback=outboxKey?await loadWorkerCatalog(outboxKey).catch(()=>null):null;
    if(!cancelled){
     if(fallback){setCatalog(fallback);setCatalogNeedsConnection(false);}
     else{setCatalogNeedsConnection(true);setInvalid("لا توجد أسعار محفوظة. اتصل بالإنترنت ثم أعد المحاولة.");}
    }
   }
   finally{if(!cancelled)setLoading(false);}
  }
  void load();return()=>{cancelled=true;};
 },[token,manager,outboxKey,catalogReload]);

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
  let sent=0,blocked=0,blockedReason="";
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
     const {photoDataUrl,...financialPayload}=row.payload;
     const response=await fetch("/api/worker-links/record",{
      method:"POST",headers:{"content-type":"application/json",...(manager?{authorization:"Bearer "+bearer}:{})},
      body:JSON.stringify({...financialPayload,...(manager?{}:{token})}),cache:"no-store",
      signal:typeof AbortSignal.timeout==="function"?AbortSignal.timeout(15000):undefined
     });
     const receipt=await response.json().catch(()=>null);
     if(response.ok&&receipt?.ok===true&&typeof receipt.id==="string"&&receipt.id){
      if(photoDataUrl){
       // The financial receipt is authoritative; retry the same immutable registration reference.
       try{
        const form=new FormData();form.append("entryId",receipt.id);if(!manager)form.append("token",token);form.append("registrationMutationId",row.payload.mutationId);form.append("photo",registrationPhotoFile(photoDataUrl));
        const upload=await fetch("/api/worker-links/photo",{method:"POST",body:form,headers:manager?{authorization:"Bearer "+bearer}:undefined,cache:"no-store",credentials:"same-origin",signal:typeof AbortSignal.timeout==="function"?AbortSignal.timeout(15000):undefined});
        if(!upload.ok){setPhotoNotice(registrationPhotoFailure(locale));retryAfter.current=Math.max(retryAfter.current,Date.now()+(upload.status===429?65000:upload.status>=500?15000:60000));continue;}
        else {const result=await upload.json().catch(()=>null);if(result?.ok!==true){retryAfter.current=Math.max(retryAfter.current,Date.now()+15000);continue;}}
       }catch{retryAfter.current=Math.max(retryAfter.current,Date.now()+15000);continue;}
      }
      await deleteWorkerRecord(row.id);sent++;continue;
     }
     if(response.status===429){retryAfter.current=Date.now()+65000;break;}
     if(response.status>=500||response.ok){retryAfter.current=Date.now()+10000;break;}
     blocked++;blockedReason=typeof receipt?.error==="string"?receipt.error:"";
    }catch{retryAfter.current=Date.now()+10000;break;}
   }
   const remaining=(await listWorkerRecords(outboxKey)).length;
   queueCount.current=remaining;setQueued(remaining);
   if(blocked){retryAfter.current=Math.max(retryAfter.current,Date.now()+60000);setError(blockedReason||workerText(locale,"error.rejected"));}
   if(remaining===0){setPhotoNotice("");if(sent)setStatus(old=>old==="حُفظت السيارة على الجهاز؛ بانتظار تأكيد التسجيل."?"تم تسجيل السيارة بنجاح.":old);}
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
 const serviceSuggestions=Array.from(new Set((catalog?.presets||[]).map(p=>p.service_type)));
 const fixedGrid=isFixedCar(carType);
 const allPrices=sharedPriceAmounts(catalog?.presets||[]);
 const extraPrices=allPrices.filter(n=>!(COMMON_PRICES as readonly number[]).includes(n));
 const priceCopy=locale==="ar"?{heading:"اختر السعر",other:"أسعار أخرى",custom:"تعديل الخدمة أو السعر",oil:"فاتورة الزيت: 20 ر.س ثابتة",unavailable:"السعر غير متاح"}:locale==="en"?{heading:"Choose price",other:"Other prices",custom:"Edit service or price",oil:"Oil invoice: fixed SAR 20",unavailable:"Price unavailable"}:{heading:"Zaɓi farashi",other:"Sauran farashi",custom:"Gyara aiki ko farashi",oil:"Rasidin mai: SAR 20",unavailable:"Ba a samun farashin"};
 function selectFixed(choice:FixedPriceChoice<Preset>){
   choiceHaptic();
  setPresetId(choice.preset?.id||"");setManualMode(!choice.preset);setQuickException(!choice.preset);setAdvancedPrice(false);
  setManualService(choice.preset?"":choice.service);setManualPrice(choice.preset?"":String(choice.amount));
  setPriceReason(choice.preset?"":"اختيار من قائمة الأسعار الموحدة");setError("");
 }
 function chooseCarType(name:string,chosenPreset?:string){
  setShowServiceChoices(chosenPreset===undefined);
  if(chosenPreset===undefined&&name===carType)return;
  setCarType(name);setMethod(null);setPaymentAttention(false);setShowMoreServices(false);setSelectedAddons([]);setAdvancedPrice(false);setQuickException(false);
  if(isFixedCar(name)&&chosenPreset===undefined){
   const available=catalog?.presets||[];
   const suggested=defaultPrice(available,name,manager||catalog?.manualServiceEnabled!==false);
   if(suggested){selectFixed(suggested);return;}
  }
  const last=catalog?.fastRecentEnabled===false?null:recentPresetForCar(catalog?.presets||[],name,recentByCar);
  setPresetId(chosenPreset??last?.id??"");
  setManualMode(false);setManualPrice("");setManualService("");setPriceReason("");
 }
 function rememberServiceChoice(){
  if(fixedGrid||manualMode||!preset)return;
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
 async function submit(e:React.FormEvent){
  e.preventDefault();setError("");setStatus("");
  if(!catalog||busy||savingNow.current||(!preset&&!manualMode)||price<=0)return;
  if(!method){setPaymentAttention(true);revealPayment();const panel=paymentSection.current;if(panel&&!window.matchMedia("(prefers-reduced-motion: reduce)").matches){panel.animate([{transform:"translateX(0)"},{transform:"translateX(-5px)"},{transform:"translateX(5px)"},{transform:"translateX(0)"}],{duration:300});}return;}
  if(oil&&(!preset||manualMode)){setError(tt("reg.oilChoose"));return;}
  if(manualMode&&!manualServiceAllowed){setError("السعر الاستثنائي معطل في الإعدادات");return;}
  if(useException&&priceReason.trim().length<3){setError("اكتب سبب الخدمة أو السعر الاستثنائي");return;}
  if(manualMode&&(manualService.trim().length<2||!Number.isFinite(basePrice)||basePrice<=0||basePrice>5000)){
   setError("اسم الخدمة أو سعرها الاستثنائي غير صحيح");return;
  }
  const c=method==="card"?0:price,d=method==="card"?price:0,discountValue=0;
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
  if(sound)prepareRegistrationSound();
  let photoDataUrl="";
  if(!await confirmRegistration({onAccept:()=>{if(sound)void prepareRegistrationSound();},camera:{locale,onPhoto:data=>{photoDataUrl=data;}},dir:workerDirection(locale),title:tt("reg.confirmTitle"),totalLabel:tt("reg.total"),total:money(price),rows:[[oil?tt("reg.oil"):method==="card"?tt("reg.pos"):tt("reg.cash"),money(price),method]],cancel:tt("reg.cancelConfirm"),accept:tt("reg.acceptConfirm")}))return;
  if(!photoDataUrl)return;
  const id=crypto.randomUUID(); // Each confirmed car receives its own immutable idempotency key.
  const payload:WorkerSubmission={...basis,mutationId:id,recordedAt:new Date().toISOString(),...(photoDataUrl?{photoDataUrl}:{})};
  savingNow.current=true;setBusy(true);
  try{
   await queueWorkerRecord(outboxKey,payload);
   announceCommittedCars(outboxKey,[payload]);registrationHaptic();if(sound)registrationSuccessSound();setSummaryVersion(v=>v+1);
   queueCount.current+=1;setQueued(queueCount.current);
   rememberServiceChoice();
   setStatus("حُفظت السيارة على الجهاز؛ بانتظار تأكيد التسجيل.");
   setNotes("");setSelectedAddons([]);
   setManualMode(false);setQuickException(false);setAdvancedPrice(false);setPriceReason("");setCarType("");setPresetId("");setShowServiceChoices(false);
   setManualService("");setManualPrice("");setCustomerPhone("");setMethod(null);setPaymentAttention(false);
   if(navigator.onLine)void replay();
   window.scrollTo({top:0,behavior:"smooth"});
  }catch(e){
   setError(tt("error.localSave"));
  }finally{savingNow.current=false;setBusy(false);}
 }
 return <main className="worker-screen min-h-screen px-3 sm:px-4 py-6 max-w-3xl mx-auto space-y-4"
  dir={workerDirection(locale)} lang={locale} data-sunlight={sunlight} data-worker-accent={accent}>
  {!manager&&<style>{`html[data-worker-accent=teal]{--primary:#3b726c;--primary-strong:#2e5b56;--brand:#3b726c;--tone-blue-bg:#e6f0ee;--tone-blue-fg:#315e59;--on-primary:#fff}html[data-worker-accent=violet]{--primary:#68588e;--primary-strong:#514371;--brand:#68588e;--tone-blue-bg:#f0ebf8;--tone-blue-fg:#514371;--on-primary:#fff}html[data-worker-large=true] .worker-screen{font-size:1.1rem}html[data-worker-large=true] .worker-screen .text-xs{font-size:.84rem}html[data-worker-large=true] .worker-screen .text-sm{font-size:1rem}html[data-worker-sun=true]{--bg:#fff;--surface:#fff;--surface-2:#f3f5f7;--surface-3:#e8edf3;--text:#111827;--text-2:#263548;--muted:#334155;--border:#64748b;--border-strong:#475569;--primary:#354f73;--primary-strong:#243b53;--brand:#354f73;--tone-blue-bg:#edf2f7;--tone-blue-fg:#354f73;--tone-green-bg:#ecfdf5;--tone-green-fg:#047857;--tone-purple-bg:#faf5ff;--tone-purple-fg:#7e22ce;--cash:#047857;--card:#7e22ce;--on-primary:#fff}html[data-worker-sun=true] .worker-screen{background:#fff;color:#111827}`}</style>}
  {sunlight&&<style>{`[data-sunlight=true] .modern-registration{--text:#111827;--text-2:#263548;--border:#64748b;--surface:#fff;--surface-2:#fff;background:#fff;color:#111827;}[data-sunlight=true] .modern-registration button[aria-pressed=false]{border:2px solid #64748b;font-weight:800;}[data-sunlight=true] .modern-registration button[aria-pressed=true]{outline:3px solid #172337;outline-offset:1px;}[data-sunlight=true] .modern-registration .txt-muted{color:#263548!important;}`}</style>}
  <header className="card flex flex-wrap items-center justify-between gap-2" style={{padding:10}}>
   <h1 style={{fontSize:"1rem"}} className={manager?"section-title compact-manager-heading mb-0":"section-title mb-0"}>{manager?<span className="inline-heading-icon"><NavIcon name="car"/> تسجيل السيارات — الإدارة</span>:tt("reg.title")}</h1>
   {!manager&&<div className="flex gap-1 rounded-xl border p-1 text-xs" dir="ltr"
    role="group" aria-label="Language">
    {(["ha-NG","en","ar"] as const).map(choice=><button key={choice} type="button"
     className={locale===choice?"btn-primary px-2 py-2":"btn-secondary px-2 py-2"}
     aria-pressed={locale===choice} onClick={()=>selectLanguage(choice)}>
     {choice==="ha-NG"?"Hausa":choice==="en"?"English":"العربية"}
    </button>)}
   </div>}

  </header>
  {(!connected||queued>0)&&<section className="card text-sm" data-testid="worker-sync-status" role="status" style={{borderColor:"#c58b45"}}>{!connected&&<p className="txt-warning">{tt("reg.offline")}</p>}{queued>0&&<p className="font-bold">{tt("reg.pendingCount",{n:queued})}</p>}</section>}
  {!manager&&safeToken&&!invalid&&!loading&&<nav className="carwash-inner-tabs" data-testid="worker-main-tabs" style={{gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:5,padding:5}} aria-label={tt("reg.title")}>
   <button type="button" className={view==="register"?"active":""} aria-current={view==="register"?"page":undefined}
    onClick={()=>setView("register")}>{tt("reg.title")}</button>
   <button type="button" className={view==="payroll"?"active":""} aria-current={view==="payroll"?"page":undefined}
    onClick={()=>{setView("payroll");setPayrollUnread(false);}}>{tt("payroll.title")}{payrollUnread&&<span className="ms-1 txt-cash" aria-label={locale==="ar"?"عملية جديدة":locale==="en"?"New activity":"Sabon aiki"}> ●</span>}</button>
   <button type="button" data-testid="worker-settings-tab" className={view==="settings"?"active":""} aria-current={view==="settings"?"page":undefined} disabled={busy} onClick={()=>setView("settings")}>{locale==="ar"?"الإعدادات":locale==="en"?"Settings":"Saituna"}</button>
  </nav>}
  {!manager&&safeToken&&!invalid&&!loading&&<div hidden={view!=="payroll"}><CrewPayroll token={token} locale={locale} refreshKey={summaryVersion} onNewActivity={notifyPayroll}/></div>}
  {!manager&&safeToken&&!invalid&&!loading&&view==="settings"&&<WorkerSettings locale={locale} value={preferences} onChange={updatePreferences}/>}
  <div hidden={view!=="register"&&!invalid} className="space-y-4">
  {!loading&&!invalid&&catalog&&bulk&&<button type="button" className="btn-secondary"
   aria-pressed={bulk} disabled={busy} onClick={()=>setBulk(value=>!value)}>{bulkRegistrationLabel(locale,bulk)}</button>}
  {loading?<section className="card text-center">{tt("reg.loading")}</section>:
   invalid?<section className="card"><p className="txt-danger">{workerMessage(locale,invalid,"error.invalidLink")}</p>
    <p className="txt-muted text-sm mt-2">{catalogNeedsConnection?tt("reg.noCatalog"):tt("reg.invalid")}</p>{catalogNeedsConnection&&<button type="button" className="btn-primary w-full mt-3" onClick={()=>setCatalogReload(v=>v+1)}>{tt("reg.retryConnection")}</button>}</section>:
  bulk&&catalog?<BulkCarRegistration presets={catalog.presets} locale={locale} format={money} onStart={()=>{if(sound)prepareRegistrationSound();}} save={async payloads=>{
   setBusy(true);
   try{
    await queueWorkerRecords(outboxKey,payloads);
    announceCommittedCars(outboxKey,payloads);registrationHaptic();if(sound)registrationSuccessSound();setSummaryVersion(v=>v+1);
    queueCount.current+=payloads.length;setQueued(queueCount.current);setStatus("حُفظت السيارة على الجهاز؛ بانتظار تأكيد التسجيل.");
    if(navigator.onLine)void replay();
   }finally{setBusy(false);}
  }}/>:<form onSubmit={submit} noValidate={!manager} className="card space-y-4 modern-registration">
   {status&&<p data-testid="registration-status" className="rounded-lg p-3 text-sm" style={{background:status==="تم تسجيل السيارة بنجاح."?"var(--tone-green-bg)":"var(--surface-2)",color:status==="تم تسجيل السيارة بنجاح."?"var(--tone-green-fg)":"var(--text)"}} role="status">{workerMessage(locale,status,"reg.success")}</p>}
   {photoNotice&&<p className="txt-warning text-xs" role="status">{photoNotice}</p>}
   {error&&<p className="txt-danger text-sm" role="alert">{workerMessage(locale,error)}</p>}
   <div className="space-y-3">
    <div className="flex items-center justify-between gap-2"><h2 className="form-label">{tt("reg.vehicle")}</h2>{catalog&&<button type="button" className="btn-secondary text-xs" style={{minHeight:44,padding:"6px 10px"}} disabled={busy} onClick={()=>setBulk(true)}>{bulkRegistrationLabel(locale,false)}</button>}</div>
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
   {fixedGrid&&showServiceChoices&&<div className="space-y-2" data-testid="service-choices">
    <div className="flex items-center justify-between gap-2"><h2 className="form-label">{priceCopy.heading}</h2>{oil&&<span className="text-xs" style={{color:"#a3541f"}}>{priceCopy.oil}</span>}</div>
    {(() => {const selected=oil?20:basePrice;const tile=(amount:number)=>{const choice=priceChoice(catalog?.presets||[],carType,amount);const selectedChoice=amount===selected&&!!(preset||manualMode);const disabled=busy||oil||(!choice.preset&&!manualServiceAllowed);return <button type="button" key={amount} data-price={amount} aria-pressed={selectedChoice} disabled={disabled} title={disabled&&!oil?priceCopy.unavailable:undefined} className={selectedChoice?"btn-primary":"btn-secondary"} style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:1,padding:"4px 2px",minHeight:48,minWidth:0}} onClick={()=>selectFixed(choice)}><strong dir="ltr" style={{fontSize:"1.14rem",lineHeight:1.15}}>{amount}</strong><span style={{fontSize:11,lineHeight:1.2,textAlign:"center"}}>{workerServiceName(locale,oil&&amount===20&&preset?preset.service_type:choice.service)}</span></button>;};return <><div className="grid grid-cols-3 gap-1.5" data-testid="fixed-price-grid">{COMMON_PRICES.map(tile)}</div><details className="rounded-lg border p-2" open={showMoreServices||undefined} onToggle={e=>setShowMoreServices(e.currentTarget.open)}><summary className="cursor-pointer text-xs font-semibold">{priceCopy.other} ({extraPrices.length})</summary><div className="grid grid-cols-3 gap-1.5 mt-2" data-testid="historical-price-grid">{extraPrices.map(tile)}</div></details></>;})()}
    {!oil&&(()=>{const choices=priceChoice(catalog?.presets||[],carType,basePrice).alternatives;if(choices.length<2)return null;return <div className="flex flex-wrap gap-1">{choices.map(p=><button key={p.id} type="button" className={p.id===presetId?"btn-primary text-xs":"btn-secondary text-xs"} onClick={()=>selectFixed({amount:Number(p.amount),service:p.service_type,preset:p,alternatives:choices})}>{workerServiceName(locale,p.service_type)}</button>)}</div>;})()}
   </div>}
   {carType&&!fixedGrid&&showServiceChoices&&<div className="space-y-3" data-testid="service-choices">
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
       value={manualPrice} onChange={e=>setManualPrice(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();e.currentTarget.blur();revealPayment();}}}/>
     </label>
    </div>}
   </div>}
   {fixedGrid&&!oil&&manualServiceAllowed&&(preset||manualMode)&&<details className="border rounded-lg p-2" open={advancedPrice||undefined} onToggle={e=>setAdvancedPrice(e.currentTarget.open)}>
    <summary className="cursor-pointer text-xs font-semibold">{priceCopy.custom}</summary>
    <div className="space-y-2 mt-2"><button type="button" className="btn-secondary w-full text-xs" onClick={()=>{if(manualMode&&!quickException&&preset){selectFixed(priceChoice(catalog?.presets||[],carType,Number(preset.amount)));return;}setManualService(manualMode?manualService:preset?.service_type||"");setManualPrice(String(basePrice||""));setPriceReason("تعديل السعر يدويًا");setManualMode(true);setQuickException(false);}}>{manualMode&&!quickException&&preset?tt("reg.official"):tt("reg.manual")}</button>
    {manualMode&&!quickException&&<><label className="form-label">{tt("reg.service")}<input maxLength={80} value={manualService} onChange={e=>setManualService(e.target.value)}/></label><label className="form-label">{tt("reg.manualPrice")}<input type="number" inputMode="decimal" min=".01" max="5000" step=".01" value={manualPrice} onChange={e=>setManualPrice(e.target.value)}/></label></>}
    </div>
   </details>}
   {!oil&&(preset||manualMode)&&(catalog?.addons.length||0)>0&&<details className="border rounded-lg p-2">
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

   {useException&&!quickException&&<details className="border rounded-lg p-2">
    <summary className="cursor-pointer text-sm">{tt("reg.reason")}</summary>
    <input type="text" className="w-full mt-2" maxLength={300} required value={!manager&&["تعديل السعر يدويًا","تسعير يدوي للخدمة"].includes(priceReason)?tt("reg.manual"):priceReason}
     onChange={e=>setPriceReason(e.target.value)} placeholder={tt("reg.reasonHint")}/>
   </details>}
   {(preset||manualMode)&&<>
   <div className="space-y-2" ref={paymentSection} style={{scrollMarginTop:16,borderRadius:12,outline:paymentAttention&&!method?"2px solid #c65b32":"2px solid transparent",outlineOffset:4,background:paymentAttention&&!method?"#fff4ed":undefined}} data-payment-attention={paymentAttention&&!method} data-testid="payment-section">
    <p className="form-label">{tt("reg.payment")}{!method&&<span className="ms-2 text-xs" style={{color:paymentAttention?"#a33c18":"var(--text-2)",fontWeight:paymentAttention?800:500}} role={paymentAttention?"alert":undefined} data-testid="payment-required">{paymentAttention?"⚠ ":""}{locale==="ar"?"اختر طريقة الدفع":locale==="en"?"Select payment method":"Zaɓi hanyar biya"}</span>}</p>
    <PaymentMethodChoices compact={fixedGrid} value={method} locale={locale} disabled={busy} oilAllowed={!!preset||!!(fixedGrid&&officialOilPreset(catalog?.presets||[],carType))} onChange={x=>{
     if(x==="oil"){const chosen=preset||officialOilPreset(catalog?.presets||[],carType);if(!chosen){setError(tt("reg.oilChoose"));return;}setPresetId(chosen.id);setManualMode(false);setQuickException(false);setAdvancedPrice(false);setSelectedAddons([]);setPriceReason("");setError("");}
     choiceHaptic();setMethod(x);setPaymentAttention(false);setError("");
    }}/>
   </div>
   {oil&&<p className="txt-muted text-sm" data-testid="oil-invoice-hint">{tt("reg.oilHint")}</p>}
   {(totalAddons+manualExtras)>0&&<div className="rounded-xl p-3 flex justify-between gap-2 text-sm" style={{background:"var(--surface-3)"}}><span>{tt("reg.extras")}</span><strong>{money(totalAddons+manualExtras)}</strong></div>}
   </>}
   <details className="border rounded-lg p-2">
    <summary className="cursor-pointer text-xs font-semibold">{tt("reg.info")}</summary>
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
   <div className="modern-action-dock" style={{position:"static"}} data-testid="registration-action-dock">
    <div className="modern-dock-total"><span>{tt("reg.total")}</span><strong dir="ltr">{preset||manualMode?money(Math.max(0,price)):"—"}</strong></div>
    <button className="btn-primary" type="submit" data-payment-required={!method} disabled={busy||(!preset&&!manualMode)||price<=0}>{busy?tt("reg.saving"):tt("reg.save")}</button>
   </div>

  </form>}
  {safeToken&&!invalid&&<ReadyCarsPanel active={active} token={manager?undefined:token} manager={manager} locale={locale} refreshKey={summaryVersion} outboxKey={outboxKey} queued={queued} presets={catalog?.presets}/> }
  {safeToken&&!invalid&&<WorkerDailySummary active={active} token={manager?undefined:token}
   manager={manager} locale={locale} refreshKey={summaryVersion} queued={queued} outboxKey={outboxKey} onOpenDay={onOpenDay}/>}
  </div>
 </main>;
}
