"use client";
import {PaymentIcon} from "./PaymentIcon";
import {workerText,type WorkerLocale} from "@/lib/workerI18n";
export type NewPaymentMethod="cash"|"card"|"oil";
export function PaymentMethodChoices({value,onChange,locale="ar",disabled=false,oilAllowed=true,compact=false,testId="payment-method-choices"}:{value:NewPaymentMethod|null;onChange:(method:NewPaymentMethod)=>void;locale?:WorkerLocale;disabled?:boolean;oilAllowed?:boolean;compact?:boolean;testId?:string}){
 const t=(k:Parameters<typeof workerText>[1])=>workerText(locale,k);
 return <div className="payment-choice-grid" style={{gridTemplateColumns:compact?"repeat(3,minmax(0,1fr))":"repeat(2,minmax(0,1fr))",gap:compact?5:8}} data-testid={testId} role="group" aria-label={t("reg.payment")}>
  {(["cash","card","oil"] as const).map(method=><button type="button" key={method} className="payment-choice" data-method={method} aria-pressed={value===method} disabled={disabled||method==="oil"&&!oilAllowed}
   style={method==="oil"?{"--pay-ink":"#a3541f","--pay-bg":"#ffe8d2",gridColumn:compact?"auto":"1 / -1",background:value==="oil"?"#ffe8d2":"#fff4e8",color:"#a3541f",borderColor:value==="oil"?"#a3541f":"#e5b990",minHeight:compact?54:64,flexDirection:compact?"column":"row",...(compact?{padding:"4px 2px",gap:2,fontSize:12}:{} )} as React.CSSProperties:compact?{minHeight:54,padding:"4px 2px",gap:2,fontSize:12}:undefined}
   onClick={()=>onChange(method)}>
   <PaymentIcon method={method}/><span>{t(method==="cash"?"reg.cash":method==="card"?"reg.pos":"reg.oil")}</span>
   <svg className="payment-selected-mark" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m3 8 3 3 7-7"/></svg>
  </button>)}
 </div>;
}
