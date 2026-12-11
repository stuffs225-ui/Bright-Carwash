"use client";
import {confirmRegistration} from "@/lib/registrationConfirmation";
import {PaymentIcon} from "./PaymentIcon";
import {useRef,useState} from "react";
import {workerCarName,workerServiceName,workerText,type WorkerLocale} from "@/lib/workerI18n";
import type {WorkerCatalog,WorkerSubmission} from "@/lib/workerOfflineQueue";

type Row={key:number;car:string;preset:string;cash:string;card:string;notes:string;oil:boolean};
const copy={
 ar:{title:"تسجيل مجموعة سيارات",single:"تسجيل سيارة واحدة",row:"السيارة",add:"إضافة سطر",remove:"حذف",save:"حفظ المجموعة",choose:"اختر",invalid:"راجع الخدمة ومبالغ الدفع في كل سطر.",failed:"تعذر حفظ المجموعة على الجهاز. جرّب مرة أخرى."},
 en:{title:"Register several cars",single:"Register one car",row:"Car",add:"Add row",remove:"Remove",save:"Save group",choose:"Select",invalid:"Check the service and payment amounts on each row.",failed:"Could not save the group on this device. Try again."},
 "ha-NG":{title:"Rajista motoci da yawa",single:"Rajistar mota ɗaya",row:"Mota",add:"Ƙara layi",remove:"Cire",save:"Ajiye duka",choose:"Zaɓa",invalid:"Duba sabis da kuɗin kowane layi.",failed:"An kasa ajiye motoci. Sake gwadawa."}
};
export function bulkRegistrationLabel(locale:WorkerLocale,bulk:boolean){
 return bulk?copy[locale].single:copy[locale].title;
}
const blank:Omit<Row,"key">={car:"",preset:"",cash:"",card:"",notes:"",oil:false};
const cents=(raw:string)=>{
 const n=Number(raw);
 return Number.isFinite(n)&&n>=0&&Math.abs(n*100-Math.round(n*100))<0.000001?Math.round(n*100):NaN;
};
export function BulkCarRegistration({presets,locale,format,save}:{
 presets:WorkerCatalog["presets"];locale:WorkerLocale;format:(value:number)=>string;
 save:(payloads:WorkerSubmission[])=>Promise<void>;
}){
 const labels=copy[locale], t=(key:Parameters<typeof workerText>[1])=>workerText(locale,key);
 const seq=useRef(1), locked=useRef(false);
 const [rows,setRows]=useState<Row[]>([{...blank,key:0}]);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const vehicles=[...new Set(presets.map(p=>p.car_type))];
 const pricing=new Map(presets.map(p=>[p.id,p]));
 const changes=(key:number,patch:Partial<Row>)=>setRows(old=>old.map(row=>row.key===key?{...row,...patch}:row));
 const valid=rows.every(row=>{
  const preset=pricing.get(row.preset);
  return preset?.car_type===row.car&&(row.oil?cents(row.cash)===2000&&cents(row.card)===0:(cents(row.cash)===0||cents(row.card)===0)&&cents(row.cash)+cents(row.card)===cents(String(preset.amount))&&Number(preset.amount)>0);
 });
 const total=rows.reduce((sum,row)=>sum+(cents(row.cash)||0)+(cents(row.card)||0),0)/100;
 async function submit(e:React.FormEvent){
  e.preventDefault();
  if(locked.current)return;
  if(!valid){setError(labels.invalid);return;}
  if(!await confirmRegistration({dir:locale==="ar"?"rtl":"ltr",title:workerText(locale,"reg.groupConfirmTitle",{n:rows.length}),totalLabel:t("reg.total"),total:format(total),rows:[[t("reg.cash"),format(rows.reduce((sum,row)=>sum+(row.oil?0:cents(row.cash)),0)/100),"cash"],[t("reg.pos"),format(rows.reduce((sum,row)=>sum+cents(row.card),0)/100),"card"],...(rows.some(row=>row.oil)?[[t("reg.oil"),format(rows.filter(row=>row.oil).length*20),"oil"] as [string,string,"oil"]]:[])],cancel:t("reg.cancelConfirm"),accept:t("reg.acceptConfirm")}))return;
  locked.current=true;setBusy(true);setError("");
  try{
   const recordedAt=new Date().toISOString();
   await save(rows.map(row=>({
    mutationId:crypto.randomUUID(),recordedAt,presetId:row.preset,addons:[],
    display:{carType:row.car,serviceType:pricing.get(row.preset)?.service_type||""},
    cash:cents(row.cash)/100,card:cents(row.card)/100,discount:0,...(row.oil?{collectionSource:"oil_invoice" as const}:{}),
    notes:row.notes,customerPhone:null,whatsappConsent:false
   })));
   setRows([{...blank,key:seq.current++}]);
  }catch{setError(labels.failed);}
  finally{locked.current=false;setBusy(false);}
 }
 return <form onSubmit={submit} className="card space-y-3 modern-registration" data-testid="bulk-registration">
  <h2 className="section-title">{labels.title}</h2>
  {rows.map((row,i)=><fieldset key={row.key} disabled={busy} className="rounded-xl border p-3 space-y-2">
   <legend className="px-2 font-bold">{labels.row} {i+1}</legend>
   <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
    <label className="form-label">{t("reg.vehicle")}<select required value={row.car}
     onChange={e=>changes(row.key,{car:e.target.value,preset:"",cash:"",card:"",oil:false})}>
     <option value="">{labels.choose}</option>{vehicles.map(car=><option key={car} value={car}>{workerCarName(locale,car)}</option>)}
    </select></label>
    <label className="form-label">{t("reg.service")}<select required disabled={!row.car} value={row.preset}
     onChange={e=>{const id=e.target.value,p=pricing.get(id);changes(row.key,{preset:id,cash:p?String(p.amount):"",card:"",oil:false});}}>
     <option value="">{labels.choose}</option>{presets.filter(p=>p.car_type===row.car).map(p=><option key={p.id} value={p.id}>{workerServiceName(locale,p.service_type)} · {format(p.amount)}</option>)}
    </select></label>
   </div>
   {row.preset&&<div className="payment-choice-grid" style={{gridTemplateColumns:"repeat(2,minmax(0,1fr))"}} role="group" aria-label={t("reg.payment")} data-testid="bulk-payment-choices">
    {(["cash","card","oil"] as const).map(method=>{
     const selected=method==="oil"?row.oil:!row.oil&&(method==="card"?Number(row.card)>0:Number(row.cash)>0);
     return <button type="button" key={method} className="payment-choice" data-method={method} aria-pressed={selected} style={method==="oil"?{"--pay-ink":"#a3541f","--pay-bg":"#ffe8d2",gridColumn:"1 / -1",background:selected?"#ffe8d2":"#fff4e8",color:"#a3541f",borderColor:selected?"#a3541f":"#e5b990",minHeight:64,flexDirection:"row"} as React.CSSProperties:undefined}
      onClick={()=>{const amount=String(pricing.get(row.preset)?.amount||0);changes(row.key,{oil:method==="oil",cash:method==="oil"?"20":method==="cash"?amount:"0",card:method==="card"?amount:"0"});}}>
       <PaymentIcon method={method}/><span>{t(method==="cash"?"reg.cash":method==="card"?"reg.pos":"reg.oil")}</span>
     </button>;
    })}
   </div>}
   <details><summary className="cursor-pointer text-sm">{t("reg.notes")}</summary><input aria-label={t("reg.notes")} maxLength={500} value={row.notes} onChange={e=>changes(row.key,{notes:e.target.value})}/></details>
   {rows.length>1&&<button type="button" className="btn-secondary" onClick={()=>setRows(old=>old.filter(x=>x.key!==row.key))}>{labels.remove}</button>}
  </fieldset>)}
  {error&&<p role="alert" className="txt-danger">{error}</p>}
  <div className="flex flex-wrap items-center justify-between gap-2">
   <button type="button" className="btn-secondary" disabled={busy||rows.length>=30} onClick={()=>{
    const key=seq.current++,last=rows[rows.length-1];
    setRows(old=>[...old,{...blank,car:last.car,preset:last.preset,cash:last.cash,card:last.card,oil:last.oil,key}]);
   }}>{labels.add}</button>
   <strong>{t("reg.total")} · {format(total)}</strong>
  </div>
  <div className="modern-action-dock"><div className="modern-dock-total"><span>{t("reg.total")}</span><strong dir="ltr">{format(total)}</strong></div><button type="submit" disabled={busy||!valid} className="btn-primary">{busy?t("reg.saving"):labels.save+" ("+rows.length+")"}</button></div>
 </form>;
}
