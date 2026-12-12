"use client";
import {workerText,workerMoney,workerTime,type WorkerLocale} from "@/lib/workerI18n";
import type {CorrectionValue,VehicleCorrection} from "@/lib/vehicleCorrections";
const copy={
 ar:{worker:"عدّلها العامل",manager:"عدّلها المدير",unknown:"تم التعديل",from:"من",to:"إلى",more:"تعديلات",history:"سجل التعديلات"},
 en:{worker:"Edited by worker",manager:"Edited by manager",unknown:"Edited",from:"from",to:"to",more:"edits",history:"Edit history"},
 "ha-NG":{worker:"Ma'aikaci ya gyara",manager:"Manaja ya gyara",unknown:"An gyara",from:"daga",to:"zuwa",more:"gyare-gyare",history:"Tarihin gyare-gyare"}
};
export function correctionLabel(v:CorrectionValue,locale:WorkerLocale){
 const method=workerText(locale,v.method==="oil"?"reg.oil":v.method==="card"?"reg.pos":v.method==="mixed"?"reg.mixed":"reg.cash");
 const amount=locale==="ar"?new Intl.NumberFormat("ar-SA-u-nu-latn",{maximumFractionDigits:2}).format(v.cash+v.card)+" ر.س":workerMoney(v.cash+v.card);
 return amount+" · "+method;
}
export function VehicleCorrectionNote({changes,locale="ar",expanded=false}:{changes?:VehicleCorrection[];locale?:WorkerLocale;expanded?:boolean}){
 if(!changes?.length)return null;
 const t=copy[locale];
 const visible=expanded?changes.slice().reverse():changes.slice(-1);
 return <div className="text-xs txt-muted space-y-1 mt-1" data-testid="vehicle-correction-note">
  {expanded&&<strong>{t.history}</strong>}
  {visible.map(c=><div key={c.id}><span style={{color:"#a3541f"}} aria-hidden="true">✎ </span>{t[c.actor]}: {t.from} {correctionLabel(c.before,locale)} {t.to} {correctionLabel(c.after,locale)}{expanded&&<span className="ms-1">· {workerTime(c.at,locale)}</span>}</div>)}
  {!expanded&&changes.length>1&&<span>({changes.length} {t.more})</span>}
 </div>;
}
