/* Generic, token-free offline shell. Uses the SAME /locales/*.json files
 * as the online registration UI. Never persists a shared worker token. */
"use strict";
function confirmRegistration(copy){
 if(document.querySelector('[data-registration-confirm]'))return Promise.resolve(false);
 return new Promise(resolve=>{
  const previous=document.activeElement;
  const dialog=document.createElement("dialog");
  dialog.setAttribute("data-registration-confirm","");
  dialog.setAttribute("aria-labelledby","registration-confirm-title");
  dialog.setAttribute("aria-modal","true");dialog.dir=copy.dir;
  dialog.style.cssText="position:fixed;inset:0;margin:auto;width:min(96vw,480px);max-height:96dvh;overflow:auto;padding:12px;box-sizing:border-box;border:1px solid var(--border,#dbe3ed);border-radius:24px;background:var(--surface,#fff);color:var(--text,#172337);box-shadow:0 24px 80px #0004;font:inherit;text-align:start";
  const style=document.createElement("style");style.textContent="dialog[data-registration-confirm]::backdrop{background:rgba(15,23,42,.52);backdrop-filter:blur(3px)}";dialog.append(style);
  const mark=document.createElement("div");mark.textContent="✓";mark.style.cssText="margin:0 auto 12px;width:48px;height:48px;display:grid;place-items:center;border-radius:16px;background:#e3f2eb;color:#257553;font-size:28px;font-weight:800";
  const heading=document.createElement("h2");heading.id="registration-confirm-title";heading.textContent=copy.title;heading.style.cssText="font-size:16px;font-weight:800;text-align:center;margin:0 0 8px";dialog.append(heading);
  const hero=document.createElement("div");hero.style.cssText="padding:16px;border-radius:16px;background:var(--surface-2,var(--surface2,#f0f5f9));text-align:center;margin-bottom:12px";
  const label=document.createElement("div");label.textContent=copy.totalLabel;label.style.cssText="font-size:13px;opacity:.8";
  const total=document.createElement("strong");total.dir="ltr";total.textContent=copy.total;total.style.cssText="display:block;font-size:36px;font-weight:850;margin-top:5px;color:var(--text,#172337)";hero.append(label,total);if(copy.rows.length!==1){hero.dataset.testid="confirmation-total";dialog.append(hero);}
  for(const [label,value,method] of copy.rows){
   const line=document.createElement("div");line.dataset.testid="confirmation-payment-row";
   if(method)line.dataset.method=method;
   const color=method==="cash"?"var(--cash,#287957)":method==="card"?"var(--card,#7950ac)":method==="oil"?"#a3541f":"var(--tone-blue-fg,#456182)";
   const bg=method==="cash"?"var(--tone-green-bg,#eaf6ef)":method==="card"?"var(--tone-purple-bg,#f3eefb)":method==="oil"?"#fff4e8":"var(--tone-blue-bg,#edf2f8)";
   line.style.cssText="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 10px;margin-top:8px;border-radius:14px;background:"+bg+";color:"+color;
   const name=document.createElement("span");name.style.cssText="display:flex;align-items:center;gap:8px;font-size:16px;font-weight:750;min-width:0";
   if(method){
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 36 30");svg.setAttribute("aria-hidden","true");svg.setAttribute("fill","none");svg.setAttribute("stroke","currentColor");svg.setAttribute("stroke-width","2");svg.setAttribute("stroke-linecap","round");svg.setAttribute("stroke-linejoin","round");svg.style.cssText="width:40px;height:36px;flex:none";
    const paths={"cash":["M5 20v4h27V10h-4","M2 5h27v16H2z","M7 13h1m15 0h1","M19.1 13a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 0 1 7.2 0"],"card":["M3 5h30v20H3z","M3 11h30","M7 15h6v4H7zM23 20h5"],"oil":["M3 13h13l4 5v7H3zM6 13V8h7v5M20 18l5-5h4M27 4h7v16l-2-1-2 1-2-1-2 1V4zM28 8h4m-4 4h4","M11 16c-4 5 4 7 4 3 0-1-2-3-2-4z"]};
    for(const d of paths[method]){const p=document.createElementNS("http://www.w3.org/2000/svg","path");p.setAttribute("d",d);svg.append(p);}
    name.append(svg);
   }
   name.append(document.createTextNode(label));const amount=document.createElement("strong");amount.dir="ltr";amount.textContent=value;amount.style.cssText="font-size:23px;font-weight:850;white-space:nowrap";if(copy.rows.length===1){amount.textContent=copy.total;amount.setAttribute("aria-label",copy.totalLabel+" "+copy.total);}line.append(name,amount);dialog.append(line);
  }
  let photo="";
  const photoPanel=document.createElement("div"),photoInput=document.createElement("input"),photoPreview=document.createElement("img"),photoLabel=document.createElement("label");
  photoPanel.style.cssText="margin-top:8px";photoInput.type="file";photoInput.accept="image/*";photoInput.setAttribute("capture","environment");photoInput.dataset.testid="registration-photo-file";
  photoLabel.textContent=copy.dir==="rtl"?"⚠ صوّر السيارة أولًا":copy.photoPrompt||"⚠ Take a photo first";photoLabel.style.cssText="display:block;padding:14px;background:#243b53;color:#fff;font-weight:800;border-radius:14px;min-height:54px";photoLabel.append(photoInput);
  photoPreview.hidden=true;photoPreview.style.cssText="width:100%;height:clamp(180px,64dvh,640px);object-fit:cover;border-radius:10px";photoPreview.dataset.testid="registration-captured-photo";
  photoPanel.append(photoPreview,photoLabel);dialog.append(photoPanel);
  const actions=document.createElement("div");actions.style.cssText="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px";
  const cancel=document.createElement("button"),accept=document.createElement("button");
  cancel.type=accept.type="button";cancel.textContent=copy.cancel;accept.textContent=copy.accept;
  cancel.dataset.testid="registration-cancel";accept.dataset.testid="registration-confirm";
  cancel.style.cssText="margin:0;width:100%;min-height:52px;border-radius:13px;border:1px solid var(--border,#dbe3ed);background:var(--surface-2,var(--surface2,#f3f6fa));color:var(--text,#172337);font:inherit;font-weight:700";
  accept.style.cssText="margin:0;width:100%;min-height:52px;border-radius:13px;border:0;background:var(--brand,var(--blue,#456182));color:#fff;font:inherit;font-weight:800";
  accept.dataset.photoRequired="true";accept.style.opacity=".72";
  let imageEpoch=0;
  photoInput.onchange=()=>{const epoch=++imageEpoch;const file=photoInput.files?.[0];photo="";accept.dataset.photoRequired="true";accept.style.opacity=".72";photoPreview.hidden=true;if(!file)return;const reader=new FileReader(),img=new Image();img.onload=()=>{try{const scale=Math.min(1,768/Math.max(img.width,img.height)),canvas=document.createElement("canvas");canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);let value=canvas.toDataURL("image/jpeg",.65);if(value.length>180000)value=canvas.toDataURL("image/jpeg",.35);if(epoch!==imageEpoch)return;if(!value.startsWith("data:image/jpeg;base64,")||value.length>180000)return;photo=value;delete photoLabel.dataset.photoAttention;photoLabel.style.outline="none";photoPreview.src=value;photoPreview.hidden=false;accept.dataset.photoRequired="false";accept.style.opacity="1";}catch{photo="";accept.dataset.photoRequired="true";}};reader.onload=()=>{if(epoch===imageEpoch&&typeof reader.result==="string")img.src=reader.result;};reader.readAsDataURL(file);};
  actions.append(accept,cancel);dialog.append(actions);
  let settled=false;
  const finish=(ok)=>{if(settled)return;if(ok&&!photo){photoLabel.dataset.photoAttention="true";photoLabel.style.outline="2px solid #c65b32";photoLabel.style.outlineOffset="3px";photoLabel.scrollIntoView({block:"nearest",behavior:"auto"});if(!matchMedia("(prefers-reduced-motion: reduce)").matches)photoLabel.animate([{transform:"translateX(0)"},{transform:"translateX(-6px)"},{transform:"translateX(6px)"},{transform:"translateX(0)"}],{duration:320});return;}settled=true;if(ok){try{copy.onAccept?.();}catch{}}if(ok)copy.onPhoto(photo);dialog.remove();if(previous instanceof HTMLElement)previous.focus({preventScroll:true});resolve(ok);};
  cancel.onclick=()=>finish(false);accept.onclick=()=>finish(true);
  dialog.addEventListener("cancel",e=>{e.preventDefault();finish(false);});
  dialog.addEventListener("close",()=>finish(false));
  dialog.addEventListener("click",e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)finish(false);}});
  document.body.append(dialog);
  try{dialog.showModal();cancel.focus({preventScroll:true});}catch{finish(false);}
 });
}


(async()=>{
 const DB="bright-carwash-worker-encrypted-outbox-v1";
 const $=id=>document.getElementById(id);
 const token=location.pathname.match(/^\/w\/([a-f0-9]{64})$/)?.[1]||"";
 let offlineManager=null;
 try{offlineManager=JSON.parse(localStorage.getItem("bright_carwash_manager_offline_id_v1")||"null");}
 catch{}
 const managerValid=location.pathname==="/" && offlineManager &&
  /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(offlineManager.userId) &&
  Date.now()-Number(offlineManager.verifiedAt)>=0 &&
  Date.now()-Number(offlineManager.verifiedAt)<14*86400000;
 const managerNamespace=managerValid?offlineManager.userId.toLowerCase().replace(/-/g,"").padEnd(64,"0"):"";
 const namespace=token||managerNamespace;
 const workerMode=!!token;
 const preferenceKey="bright_worker_preferences_v1",defaults={sound:true,sunlight:false,accent:"slate",large:false};let prefs={...defaults},audioContext=null,settingsOpen=false,formReady=false;
 try{if(workerMode){const raw=localStorage.getItem(preferenceKey);const p=raw?JSON.parse(raw):{sunlight:localStorage.getItem("bright_sunlight_v1")==="1"};prefs={sound:p?.sound!==false,sunlight:p?.sunlight===true,accent:["teal","violet"].includes(p?.accent)?p.accent:"slate",large:p?.large===true};}}catch{}
 async function prepareSound(){try{if(!prefs.sound&&!settingsOpen)return;const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;audioContext??=new Audio();if(audioContext.state!=="running")await audioContext.resume();}catch{}}
 function playSound(){try{if(!audioContext||audioContext.state!=="running")return;const c=audioContext,t=c.currentTime,osc=c.createOscillator(),gain=c.createGain();osc.frequency.setValueAtTime(660,t);osc.frequency.setValueAtTime(880,t+.08);gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(.08,t+.015);gain.gain.exponentialRampToValueAtTime(.0001,t+.16);osc.connect(gain);gain.connect(c.destination);osc.start(t);osc.stop(t+.18);osc.onended=()=>{osc.disconnect();gain.disconnect();};}catch{}}
 const settingsCopy={ar:["الإعدادات","إعداداتي","تفضيلات هذا الجهاز فقط","صوت النجاح","وضع الشمس","لون الواجهة","خط أكبر","تجربة الصوت","استعادة الإعدادات","العودة للتسجيل","تشغيل","إيقاف","تم الحفظ","تعذر الحفظ","أزرق رمادي","أخضر هادئ","بنفسجي هادئ"],en:["Settings","My settings","Preferences on this device only","Success sound","Sunlight mode","Interface color","Larger text","Test sound","Reset settings","Back to registration","On","Off","Saved","Could not save","Slate blue","Soft teal","Soft violet"],"ha-NG":["Saituna","Saitunana","Saitunan wannan na’ura kawai","Sautin nasara","Yanayin rana","Launin shafi","Babban rubutu","Gwada sauti","Mayar da saituna","Komawa rajista","Kunna","Kashe","An ajiye","Ba a ajiye ba","Shuɗi","Kore","Shunayya"]};
 function drawSettings(){if(!workerMode||!$("worker-settings-tab"))return;const c=settingsCopy[lang]||settingsCopy.en;const root=document.documentElement;root.dataset.workerAccent=prefs.accent;root.dataset.workerSun=String(prefs.sunlight);root.dataset.workerLarge=String(prefs.large);$("worker-settings-tab").textContent=c[0];$("worker-settings-heading").textContent=c[1];$("worker-settings-intro").textContent=c[2];for(const [id,key,index] of [["worker-sound","sound",3],["worker-sun","sunlight",4],["worker-large","large",6]]){const el=$(id);el.textContent=c[index]+" — "+c[prefs[key]?10:11];el.setAttribute("aria-label",c[index]);el.setAttribute("aria-checked",String(prefs[key]));}$("worker-accent-label").textContent=c[5];$("worker-accent").value=prefs.accent;Array.from($("worker-accent").options).forEach((el,i)=>el.textContent=c[14+i]);$("worker-test-sound").textContent=c[7];$("worker-reset").textContent=c[8];$("worker-settings-back").textContent=c[9];}
 function savePrefs(){let ok=true;try{localStorage.setItem(preferenceKey,JSON.stringify(prefs));}catch{ok=false;}drawSettings();$("worker-settings-status").textContent=(settingsCopy[lang]||settingsCopy.en)[ok?12:13];}
 function showSettings(value){settingsOpen=value;$("worker-settings-panel").hidden=!value;$("form").hidden=value||!formReady;}
 if(workerMode&&$("worker-settings-tab")){$("worker-settings-tab").hidden=false;$("worker-settings-tab").onclick=()=>showSettings(!settingsOpen);$("worker-settings-back").onclick=()=>showSettings(false);$("worker-sound").onclick=()=>{prefs.sound=!prefs.sound;if(prefs.sound)prepareSound();savePrefs();};$("worker-sun").onclick=()=>{prefs.sunlight=!prefs.sunlight;savePrefs();};$("worker-large").onclick=()=>{prefs.large=!prefs.large;savePrefs();};$("worker-accent").onchange=()=>{prefs.accent=$("worker-accent").value;savePrefs();};$("worker-test-sound").onclick=()=>{void prepareSound().then(()=>playSound());};$("worker-reset").onclick=()=>{prefs={...defaults};savePrefs();};}
 const supported=["ha-NG","en","ar"];
 const LOCALE_KEY="bright_carwash_worker_lang_v1";
 let lang="en";
 try{lang=workerMode?localStorage.getItem(LOCALE_KEY)||"":"ar";}catch{}
 if(workerMode&&!supported.includes(lang)){
  try{lang=document.cookie.match(/(?:^|; )carwash_worker_lang=(ha-NG|en|ar)(?:;|$)/)?.[1]||"en";}catch{lang="en";}
 }
 if(!supported.includes(lang))lang=workerMode?"en":"ar";
 const localeFiles=new Map(),ui={};
 let strings={},lastNotice=null,hash="",db=null,catalog=null;
 let method=null,carType="",manualMode=false,saving=false;
 const carKeys={"سيارة صغيرة":"car.small","سيارة كبيرة":"car.large","شاحنة":"car.truck",
  "باص صغير":"car.smallBus","باص كبير":"car.largeBus","سيدان":"car.sedan","SUV":"car.suv"};
 const serviceKeys={"غسيل كامل":"service.full","غسيل خارجي":"service.exterior","غسيل بستم":"service.piston"};
 const addonKeys={"تعطير":"addon.perfume","واكس":"addon.wax","تنظيف إضافي":"addon.clean"};
 const t=(key,vars={})=>(strings[key]||key).replace(/\{(\w+)\}/g,(_,k)=>String(vars[k]??""));
 const text=(map,key,fallback)=>map[key]?t(map[key]):lang==="ar"?key:t(fallback);
 const money=n=>new Intl.NumberFormat("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})
  .format(Number(n)||0)+(workerMode?" SAR":" ر.س");
 const notify=(key,error=false,vars={})=>{
  lastNotice={key,error,vars};
  const status=$("status"),err=$("error");
  if(status)status.textContent=error?"":t(key,vars);
  if(err)err.textContent=error?t(key,vars):"";
 };
 function redrawLabels(){
  // Changing language must never reset a manually split cash/POS payment.
  document.documentElement.lang=lang;
  document.documentElement.dir=lang==="ar"?"rtl":"ltr";
  if(workerMode)document.title=t("reg.title");
  for(const el of document.querySelectorAll("[data-i18n]")){
   const key=el.getAttribute("data-i18n");
   el.textContent=t(key);
  }
  for(const el of document.querySelectorAll("[data-i18n-placeholder]"))
   el.placeholder=t(el.getAttribute("data-i18n-placeholder"));
  for(const btn of document.querySelectorAll("[data-locale]"))
   btn.setAttribute("aria-pressed",String(btn.getAttribute("data-locale")===lang));
  drawSettings();
  if(lastNotice)notify(lastNotice.key,lastNotice.error,lastNotice.vars);
  drawPresets();drawAddons();update();
  if($("count"))void refresh().catch(()=>{});
 }
 async function changeLang(next,save=true){
  if(!workerMode)next="ar";
  if(!supported.includes(next))next="en";
  if(!localeFiles.has(next)){
   const res=await fetch("/locales/"+next+".json",{cache:"force-cache"});
   if(!res.ok)throw Error("Locale unavailable");
   localeFiles.set(next,await res.json());
  }
  lang=next;strings=localeFiles.get(next);
  if(workerMode&&save){try{localStorage.setItem(LOCALE_KEY,lang);}catch{}
   try{document.cookie="carwash_worker_lang="+lang+"; Path=/w; Max-Age=31536000; SameSite=Lax";}catch{}
  }
  redrawLabels();
  document.documentElement.removeAttribute("data-worker-locale-pending");
 }
 for(const btn of document.querySelectorAll("[data-locale]"))
  btn.addEventListener("click",()=>{void changeLang(btn.dataset.locale).catch(()=>notify("error.generic",true));});
 try{await changeLang(lang,false);}catch{
  // A damaged locale cache must not block secure queue recovery.
  try{await changeLang(workerMode?"ha-NG":"ar",false);}catch{}
  document.documentElement.removeAttribute("data-worker-locale-pending");
 }
 const reqResult=req=>new Promise((resolve,reject)=>{
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });
 const txDone=tx=>new Promise((resolve,reject)=>{
  tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });
 const openDb=()=>new Promise((resolve,reject)=>{
  // Version 2 is shared with lib/workerOfflineQueue.ts, including encrypted drafts.
  const req=indexedDB.open(DB,2);
  req.onupgradeneeded=()=>{
   const d=req.result;
   if(!d.objectStoreNames.contains("keys"))d.createObjectStore("keys",{keyPath:"id"});
   if(!d.objectStoreNames.contains("records"))d.createObjectStore("records",{keyPath:"id"});
   if(!d.objectStoreNames.contains("catalogs"))d.createObjectStore("catalogs",{keyPath:"hash"});
   if(!d.objectStoreNames.contains("drafts"))d.createObjectStore("drafts",{keyPath:"hash"});
  };
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });
 if(!namespace||!crypto.subtle||typeof indexedDB==="undefined"){
  notify("offline.access",true);return;
 }
 hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(namespace))))
  .map(n=>n.toString(16).padStart(2,"0")).join("");
 try{db=await openDb();}catch{notify("offline.browser",true);return;}
 const row=await reqResult(db.transaction("catalogs","readonly").objectStore("catalogs").get(hash)).catch(()=>null);
 if(!row||Date.now()-row.savedAt>14*86400000){notify("offline.none",true);return;}
 catalog=row.catalog;
 const presets=catalog.presets||[],addons=catalog.addons||[];
 if(!presets.length){notify("offline.none",true);return;}
 const selectedPreset=()=>presets.find(p=>p.id===$("preset").value);
 const available=()=>workerMode?presets.filter(p=>p.car_type===carType):presets;
 const allServices=[...new Set(presets.map(p=>p.service_type))];
 function drawPresets(){
  if(!catalog)return;
  const list=available(),select=$("preset"),prev=select.value;
  select.replaceChildren();
  for(const p of list){
   const opt=document.createElement("option");opt.value=p.id;
   opt.textContent=text(carKeys,p.car_type,"service.custom")+" — "+
    text(serviceKeys,p.service_type,"service.custom")+" ("+money(p.amount)+")";
   select.append(opt);
  }
  if(list.some(p=>p.id===prev))select.value=prev;
  select.required=list.length>0&&!manualMode;
  select.disabled=list.length===0;
  const manual=$("manual-service");
  if(manual){
   const old=manual.value;manual.replaceChildren();
   for(const service of allServices){
    const opt=document.createElement("option");opt.value=service;
    opt.textContent=text(serviceKeys,service,"service.custom");manual.append(opt);
   }
   if(allServices.includes(old))manual.value=old;
   else if(selectedPreset())manual.value=selectedPreset().service_type;
  }
 }
 function drawAddons(){
  if(!catalog)return;
  const parent=$("addons");
  const chosen=new Set([...parent.querySelectorAll("[data-addon]:checked")].map(x=>x.dataset.addon));
  parent.replaceChildren();
  for(const a of addons){
   const label=document.createElement("label"),box=document.createElement("input");
   box.type="checkbox";box.dataset.addon=a.id;box.checked=chosen.has(a.id);
   box.addEventListener("change",update);
   label.append(box,document.createTextNode(" "+text(addonKeys,a.name,"addon.other")+" — "+money(a.price)));
   parent.append(label);
  }
 }
 const manualPrice=()=>Number($("manual-price")?.value||0);
 const price=()=>{
  if(method==="oil")return 20;
  const base=manualMode?manualPrice():Number(selectedPreset()?.amount||0);
  const extra=addons.filter(a=>document.querySelector('[data-addon="'+a.id+'"]')?.checked)
    .reduce((sum,a)=>sum+Number(a.price),0);
  return Math.round((base+extra)*100)/100;
 };
 function update(){
  if(!catalog)return;
  const total=price();
  $("total").textContent=money(Math.max(0,total));
  if(method==="cash"||method==="oil"){$("cash").value=String(total);$("card").value="0";}
  else if(method==="card"){$("cash").value="0";$("card").value=String(total);}
  else{$("cash").value="0";$("card").value="0";}
  $("save").disabled=saving||total<=0||(workerMode&&!carType)||(!selectedPreset()&&!manualMode)||(manualMode&&catalog.manualServiceEnabled===false);
 }
 function clearPaymentAttention(){const panel=$("payment-method");delete panel.dataset.paymentAttention;panel.style.outline="none";$("payment-prompt")?.remove();}
 function resetPayment(){method=null;clearPaymentAttention();$("addons").hidden=false;for(const button of $("payment-method").querySelectorAll("button"))button.setAttribute("aria-pressed","false");}
 function setManual(active){
  manualMode=active;
  const box=$("manual-box"),toggle=$("manual-toggle");
  if(box)box.hidden=!active;
  if(toggle){toggle.hidden=!workerMode||(!selectedPreset()&&active);
   toggle.textContent=t(active?"reg.official":"reg.manual");}
  if($("manual-price")&&active&&selectedPreset())
   $("manual-price").value=String(selectedPreset().amount);
  if($("manual-price")&&!active)$("manual-price").value="";
  if($("manual-service")&&selectedPreset())$("manual-service").value=selectedPreset().service_type;
  $("preset").required=!active;
  update();
 }
 function chooseType(type){
  if(carType!==type)resetPayment();
  carType=type;
  for(const btn of document.querySelectorAll("[data-car]"))
   btn.setAttribute("aria-pressed",String(btn.dataset.car===type));
  $("service-panel").hidden=!type;
  manualMode=false;
  drawPresets();
  const noOfficial=available().length===0;
  setManual(noOfficial);
  if(noOfficial&&catalog.manualServiceEnabled===false){
   $("save").disabled=true;notify("error.customDisabled",true);
  }else{update();}
 }
 for(const button of document.querySelectorAll("[data-car]"))
  button.addEventListener("click",()=>chooseType(button.dataset.car));
 if(!workerMode)$("service-panel")?.removeAttribute("hidden");
 if($("manual-toggle"))$("manual-toggle").addEventListener("click",()=>{
  if(catalog.manualServiceEnabled===false)return notify("error.customDisabled",true);
  setManual(!manualMode);
 });
 $("preset").addEventListener("change",()=>{
  resetPayment();
  if($("manual-service")&&selectedPreset())$("manual-service").value=selectedPreset().service_type;
  if(manualMode&&$("manual-price")&&selectedPreset())
   $("manual-price").value=String(selectedPreset().amount);
  update();
  if(selectedPreset())$("payment-method").scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
 });
 if($("manual-price"))$("manual-price").addEventListener("input",update);
 for(const button of $("payment-method").querySelectorAll("button")){
  button.addEventListener("click",()=>{
   if(button.dataset.method==="oil"){if(!selectedPreset())return notify("reg.oilChoose",true);setManual(false);for(const box of $("addons").querySelectorAll("input"))box.checked=false;}
   method=button.dataset.method;clearPaymentAttention();
   $("addons").hidden=method==="oil";

   for(const item of $("payment-method").querySelectorAll("button"))
    item.setAttribute("aria-pressed",String(item===button));
   update();
  });
 }
 async function refresh(){
  if(!db||!hash)return;
  const rows=await reqResult(db.transaction("records","readonly").objectStore("records").getAll());
  if($("count"))$("count").textContent="";
 }
 async function deviceKey(){
  const candidate=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  const tx=db.transaction("keys","readwrite"),done=txDone(tx);
  const row=await reqResult(tx.objectStore("keys").get("device"));
  if(!row)tx.objectStore("keys").put({id:"device",key:candidate});
  await done;return row?.key||candidate;
 }
 let syncing=false,retryAfter=0;
 async function replay(){
  if(!workerMode||saving||syncing||!navigator.onLine||document.hidden||Date.now()<retryAfter)return;
  syncing=true;
  try{
   const rows=await reqResult(db.transaction("records","readonly").objectStore("records").getAll());
   const key=await deviceKey();
   for(const row of rows.filter(x=>x.linkHash===hash).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id))){
    const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(row.iv)},key,new Uint8Array(row.cipher));
    const {photoDataUrl,...payload}=JSON.parse(new TextDecoder().decode(plain));
    const response=await fetch("/api/worker-links/record",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...payload,token}),cache:"no-store",signal:typeof AbortSignal.timeout==="function"?AbortSignal.timeout(15000):undefined});
    const receipt=await response.json().catch(()=>null);
    if(response.ok&&receipt?.ok===true&&typeof receipt.id==="string"&&receipt.id){
     if(photoDataUrl){try{
      if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photoDataUrl)||photoDataUrl.length>180000)throw Error("Invalid photo");
      const bytes=Uint8Array.from(atob(photoDataUrl.slice(23)),c=>c.charCodeAt(0));
      const form=new FormData();form.append("entryId",receipt.id);form.append("token",token);form.append("registrationMutationId",payload.mutationId);form.append("photo",new Blob([bytes],{type:"image/jpeg"}),"carwash-registration.jpg");
      const upload=await fetch("/api/worker-links/photo",{method:"POST",body:form,credentials:"same-origin",cache:"no-store",signal:typeof AbortSignal.timeout==="function"?AbortSignal.timeout(15000):undefined});
      if(!upload.ok){notify("ready.imageError",true);retryAfter=Math.max(retryAfter,Date.now()+(upload.status===429?65000:upload.status>=500?15000:60000));continue;}else if((await upload.json().catch(()=>null))?.ok!==true){retryAfter=Math.max(retryAfter,Date.now()+15000);continue;}
     }catch{retryAfter=Math.max(retryAfter,Date.now()+15000);continue;}}
     const tx=db.transaction("records","readwrite"),done=txDone(tx);tx.objectStore("records").delete(row.id);await done;continue;
    }
    if(response.status===429){retryAfter=Date.now()+65000;break;}
    if(response.status>=500||response.ok){retryAfter=Date.now()+10000;break;}
    notify("error.rejected",true);retryAfter=Date.now()+60000;
   }
  }catch{retryAfter=Date.now()+10000;}finally{syncing=false;}
 }
 function resume(){
  if(workerMode){void replay();return;}
  if(navigator.onLine&&!saving&&!$("notes").value&&!$("phone").value&&!manualMode)location.reload();
 }
 window.addEventListener("online",resume);
 window.addEventListener("pageshow",()=>{if(workerMode)void replay();});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)resume();});
 if(workerMode)window.setInterval(()=>void replay(),10000);
 try{void navigator.storage?.persist?.().catch(()=>{});}catch{}
 $("form").addEventListener("submit",async event=>{
  event.preventDefault();if(saving)return;if(!method){const panel=$("payment-method");panel.dataset.paymentAttention="true";panel.style.outline="2px solid #c65b32";panel.style.outlineOffset="4px";panel.style.borderRadius="12px";if(!$("payment-prompt")){const message=document.createElement("p");message.id="payment-prompt";message.setAttribute("role","alert");message.style.cssText="color:#a33c18;font-weight:800;margin:6px 0";message.textContent=lang==="ar"?"⚠ اختر طريقة الدفع":lang==="en"?"⚠ Select payment method":"⚠ Zaɓi hanyar biya";panel.before(message);}panel.scrollIntoView({block:"center",behavior:"auto"});if(!matchMedia("(prefers-reduced-motion: reduce)").matches)panel.animate([{transform:"translateX(0)"},{transform:"translateX(-5px)"},{transform:"translateX(5px)"},{transform:"translateX(0)"}],{duration:300});return;}
  const base=manualMode?manualPrice():Number(selectedPreset()?.amount||0);
  const oil=method==="oil";
  if(oil&&(!selectedPreset()||manualMode))return notify("reg.oilChoose",true);
  const net=price(),cash=oil?20:Number($("cash").value),card=oil?0:Number($("card").value);
  const discountValue=0;
  if(workerMode&&!carType){notify("offline.noService",true);return;}
  if(manualMode&&catalog.manualServiceEnabled===false){notify("error.customDisabled",true);return;}
  if(manualMode&&(!Number.isFinite(base)||base<=0||base>5000||!$("manual-service")?.value)){
   notify("error.servicePrice",true);return;
  }
  if((!manualMode&&!selectedPreset())||!Number.isFinite(net)||net<=0||
   ![cash,card,discountValue].every(Number.isFinite)||cash<0||card<0||
   Math.round((cash+card)*100)!==Math.round(net*100)){
   notify("offline.invalid",true);return;
  }
  let phone=$("phone").value.trim().replace(/[\s-]/g,"");
  if(/^05[0-9]{8}$/.test(phone))phone="+966"+phone.slice(1);
  if(phone&&!/^\+9665[0-9]{8}$/.test(phone)){notify("error.phone",true);return;}
  const addonsSelected=Array.from($("addons").querySelectorAll("input:checked")).map(x=>x.dataset.addon);
  if(prefs.sound)prepareSound();
  let photoDataUrl="";
  if(!await confirmRegistration({onAccept:()=>{if(prefs.sound)void prepareSound();},onPhoto:value=>{photoDataUrl=value;},photoPrompt:lang==="ha-NG"?"⚠ Ɗauki hoton mota da farko":"⚠ Take a photo first",dir:lang==="ar"?"rtl":"ltr",title:t("reg.confirmTitle"),totalLabel:t("reg.total"),total:money(net),rows:[[oil?t("reg.oil"):method==="card"?t("reg.pos"):t("reg.cash"),money(net),method]],cancel:t("reg.cancelConfirm"),accept:t("reg.acceptConfirm")}))return;
  if(!photoDataUrl)return;
  const payload={photoDataUrl,
   presetId:manualMode?"":$("preset").value,
   addons:oil?[]:addonsSelected,cash,card,discount:discountValue,...(oil?{collectionSource:"oil_invoice"}:{}),notes:$("notes").value.trim(),
   display:{carType:manualMode?carType:selectedPreset()?.car_type||carType,serviceType:manualMode?$("manual-service").value:selectedPreset()?.service_type||""},
   customerPhone:phone||null,whatsappConsent:!!phone,
   mutationId:crypto.randomUUID(),recordedAt:new Date().toISOString(),
   ...(manualMode?{oneTime:{enabled:true,carType,service:$("manual-service").value,
    price:Math.round(base*100)/100,addons:[],reason:"Manual price entered offline"}}:{})
  };
  saving=true;$("save").disabled=true;
  try{
   const key=await deviceKey(),iv=crypto.getRandomValues(new Uint8Array(12));
   const cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},key,
    new TextEncoder().encode(JSON.stringify(payload))));
   const tx=db.transaction("records","readwrite"),done=txDone(tx);
   const records=tx.objectStore("records");
   const count=await reqResult(records.count());
   if(count>=1000){tx.abort();await done.catch(()=>{});throw Error("Queue full");}
   records.add({id:payload.mutationId,linkHash:hash,createdAt:new Date().toISOString(),
    iv:Array.from(iv),cipher:Array.from(cipher)});
   await done;
   if(prefs.sound)playSound();
   try{if(typeof navigator.vibrate==="function")navigator.vibrate(30);}catch{}
   $("notes").value="";$("phone").value="";
   if(workerMode){carType="";$("service-panel").hidden=true;
    for(const btn of document.querySelectorAll("[data-car]"))btn.setAttribute("aria-pressed","false");}
   resetPayment();
   setManual(false);update();
   await refresh();notify("reg.success");
  }catch(err){notify(err?.message==="Queue full"?"offline.limit":"offline.failure",true);}
  finally{saving=false;update();if(workerMode&&navigator.onLine)void replay();}
 });
 formReady=true;$("form").hidden=settingsOpen;drawPresets();drawAddons();update();await refresh();
 if(workerMode)void replay();
})().catch(()=>{
 document.documentElement.removeAttribute("data-worker-locale-pending");
 const err=document.getElementById("error");
 if(err)err.textContent=document.documentElement.lang==="ar"
  ?"تعذر فتح التسجيل دون إنترنت. افتح رابط العامل عند عودة الشبكة."
  :document.documentElement.lang==="en"
   ?"Offline registration unavailable. Reopen the link online."
   :"Ba a iya buɗe rajistar offline ba. Sake buɗe hanyar idan intanet ta dawo.";
});
