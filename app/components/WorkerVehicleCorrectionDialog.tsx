"use client";
import {useRef,useState} from "react";
import {confirmRegistration} from "@/lib/registrationConfirmation";
import {workerCarName,workerServiceName,workerDirection,workerMoney,workerText,type WorkerLocale} from "@/lib/workerI18n";
import {correctionValue,sameCollection,validCorrectionAmount,type VehicleCorrection} from "@/lib/vehicleCorrections";
import {PaymentMethodChoices,type NewPaymentMethod} from "./PaymentMethodChoices";
import {Modal} from "./Modal";
import {correctionLabel,VehicleCorrectionNote} from "./VehicleCorrectionNote";
type Car={id:string;carType:string;serviceType:string;cash:number;card:number;collectionSource?:string|null;updatedAt?:string;oilAllowed?:boolean;corrections?:VehicleCorrection[]};
const strings={
 ar:{title:"تعديل العملية",before:"قبل التعديل",after:"بعد التعديل",amount:"المبلغ الصحيح (ر.س)",save:"حفظ التعديل",confirm:"هل أنت متأكد من تعديل العملية؟",accept:"تأكيد التعديل",cancel:"رجوع",closed:"التعديل متاح فقط لسيارات اليوم المفتوح بعد المزامنة.",error:"لم يتأكد حفظ التعديل. أغلق النافذة وحدّث العملية قبل المحاولة.",close:"إغلاق"},
 en:{title:"Edit transaction",before:"Before",after:"After",amount:"Correct amount (SAR)",save:"Save changes",confirm:"Confirm these changes?",accept:"Confirm edit",cancel:"Back",closed:"Only synced transactions from today's open day can be edited.",error:"The edit was not confirmed. Close and refresh before trying again.",close:"Close"},
 "ha-NG":{title:"Gyara rajista",before:"Kafin gyara",after:"Bayan gyara",amount:"Adadin kuɗi (SAR)",save:"Ajiye gyara",confirm:"Ka tabbatar da gyaran?",accept:"Tabbatar da gyara",cancel:"Komawa",closed:"Ana iya gyara rajistar yau kawai bayan an daidaita bayanai.",error:"Ba a tabbatar da gyaran ba. Rufe sannan a sabunta kafin sake gwadawa.",close:"Rufe"}
};
export function WorkerVehicleCorrectionDialog({car,token,locale,editable,onClose,onSaved}:{car:Car;token:string;locale:WorkerLocale;editable:boolean;onClose:()=>void;onSaved:()=>Promise<void>}){
 const t=strings[locale],before=correctionValue(car.cash,car.card,car.collectionSource)!;
 const [amount,setAmount]=useState(String(car.cash+car.card));
 const [method,setMethod]=useState<NewPaymentMethod|null>(before.method==="mixed"?null:before.method);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const lock=useRef(false),request=useRef<{key:string;id:string}|null>(null);
 const n=Number(amount),after=method?correctionValue(method==="card"?0:n,method==="card"?n:0,method==="oil"?"oil_invoice":"direct"):null;
 const valid=editable&&!!car.updatedAt&&!!method&&!!after&&validCorrectionAmount(amount)&&!sameCollection(before,after)&&(method!=="oil"||!!car.oilAllowed&&n===20);
 async function save(){
  if(lock.current||!valid||!method||!after)return;
  lock.current=true;setBusy(true);setError("");
  try{
   if(!await confirmRegistration({variant:"financial",dir:workerDirection(locale),title:t.confirm,totalLabel:t.after,total:workerMoney(n),rows:[[t.before,correctionLabel(before,locale)],[t.after,correctionLabel(after,locale),method]],cancel:t.cancel,accept:t.accept}))return;
   const key=JSON.stringify([car.id,car.updatedAt,method,n]);
   if(request.current?.key!==key)request.current={key,id:crypto.randomUUID()};
   const r=await fetch("/api/worker-links/correction",{method:"POST",headers:{"content-type":"application/json"},credentials:"same-origin",cache:"no-store",body:JSON.stringify({token,entryId:car.id,expectedUpdatedAt:car.updatedAt,method,amount:n,requestId:request.current.id})});
   const result=await r.json().catch(()=>null);
   if(!r.ok||result?.ok!==true)throw Error(t.error);
   await onSaved();
  }catch{setError(t.error);}
  finally{lock.current=false;setBusy(false);}
 }
 return <Modal title={t.title} dir={workerDirection(locale)} closeLabel={t.close} onClose={()=>{if(!lock.current)onClose();}}>
  <div className="space-y-3" dir={workerDirection(locale)} lang={locale}>
   <p className="font-bold">{workerCarName(locale,car.carType)} · {workerServiceName(locale,car.serviceType)}</p>
   <div className="rounded-xl tone-emerald p-3 text-center"><span className="block text-xs">{t.before}</span><strong className="text-xl">{correctionLabel(before,locale)}</strong></div>
   {editable&&car.updatedAt?<><label className="form-label">{t.amount}<input type="number" min=".01" max="5000" step=".01" inputMode="decimal" disabled={busy||method==="oil"} value={amount} onChange={e=>setAmount(e.target.value)}/></label>
    <PaymentMethodChoices value={method} locale={locale} disabled={busy} oilAllowed={!!car.oilAllowed} onChange={m=>{setMethod(m);if(m==="oil")setAmount("20");}} testId="worker-correction-payment"/>
    <button type="button" className="btn-primary w-full" disabled={busy||!valid} onClick={()=>void save()}>{t.save}</button>
   </>:<p className="txt-muted text-sm">{t.closed}</p>}
   <VehicleCorrectionNote changes={car.corrections} locale={locale} expanded/>
   {error&&<p role="alert" className="txt-danger text-sm">{error}</p>}
  </div>
 </Modal>;
}
