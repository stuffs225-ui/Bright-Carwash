import type {RegistrationOrigin} from "@/lib/registrationOrigin";
import type {WorkerLocale} from "@/lib/workerI18n";
const labels={ar:{manager:"تسجيل المدير",worker:"تسجيل العامل",unknown:"مصدر التسجيل غير معروف"},en:{manager:"Manager registration",worker:"Worker registration",unknown:"Registration source unknown"},"ha-NG":{manager:"Rajistar manaja",worker:"Rajistar ma'aikaci",unknown:"Ba a san tushen rajista ba"}};
export function RegistrationOriginMark({source,locale="ar"}:{source?:RegistrationOrigin|null;locale?:WorkerLocale}){
 const kind=source==="manager"||source==="worker"?source:"unknown";
 const label=labels[locale]?.[kind]||labels.en[kind];
 return <span data-testid="registration-origin" data-source={kind} title={label} aria-label={label} role="img" style={{display:"inline-flex",width:20,height:20,verticalAlign:"middle",marginInlineEnd:5,alignItems:"center",justifyContent:"center",borderRadius:6,background:kind==="manager"?"#e4edf7":"var(--surface-2)",color:kind==="manager"?"#365c87":"var(--text-2)",border:"1px solid "+(kind==="manager"?"#ccdcec":"var(--border)"),flexShrink:0}}>
 <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
 {kind==="manager"?<><path d="M12 2 21 6v6c0 5-5 8-9 10-4-2-9-5-9-10V6z"/><path d="m8 12 3 3 5-6"/></>:kind==="worker"?<><circle cx="12" cy="7" r="4"/><path d="M4 21v-3a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v3"/></>:<><circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2.5-3 4"/><path d="M12 17h.01"/></>}
 </svg></span>;
}
