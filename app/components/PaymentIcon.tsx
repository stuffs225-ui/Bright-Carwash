export type PaymentMethod="cash"|"card"|"mixed";
export function PaymentIcon({method}:{method:PaymentMethod}){
 return <svg aria-hidden="true" focusable="false" viewBox="0 0 36 30" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
  {method==="cash"?<>
   <path d="M5 20v4h27V10h-4" opacity=".55"/>
   <rect x="2" y="5" width="27" height="16" rx="3" fill="currentColor" fillOpacity=".07"/>
   <circle cx="15.5" cy="13" r="3.6"/><path d="M7 13h1m15 0h1"/>
  </>:method==="card"?<>
   <rect x="2.5" y="5" width="31" height="20" rx="4" fill="currentColor" fillOpacity=".07"/>
   <path d="M3 11h30"/><rect x="7" y="15" width="6" height="4" rx="1"/><path d="M23 20h5"/>
  </>:<>
   <rect x="2" y="3" width="24" height="14" rx="3" fill="currentColor" fillOpacity=".05"/>
   <circle cx="14" cy="10" r="3"/><path d="M6 10h1m14 0h1"/>
   <rect x="12" y="13" width="22" height="14" rx="3" fill="var(--pay-bg,var(--surface))"/>
   <path d="M12 18h22m-16 5h4m5 0h3"/>
  </>}
 </svg>;
}
