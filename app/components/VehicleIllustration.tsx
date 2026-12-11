import type {SVGProps} from "react";
export function VehicleIllustration({type,...props}:{type:string}&SVGProps<SVGSVGElement>){
 const truck=type==="شاحنة",suv=type==="سيارة كبيرة";
 return <svg viewBox="0 0 96 52" fill="none" aria-hidden="true" focusable="false" {...props}>
  <ellipse cx="48" cy="45" rx="40" ry="3" fill="currentColor" opacity=".12"/>
  {truck?<><rect x="9" y="8" width="47" height="29" rx="4" fill="currentColor" opacity=".2"/><rect x="9" y="8" width="47" height="29" rx="4" stroke="currentColor" strokeWidth="2.4"/><path d="M56 16h17l11 13v10H56V16Z" fill="currentColor" opacity=".16"/><path d="M56 16h17l11 13v10H56M62 20h9l8 9H62v-9ZM9 37h75" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round"/><path d="M15 15h34M15 21h34" stroke="currentColor" opacity=".45" strokeWidth="2" strokeLinecap="round"/></>:<>
   <path d={suv?"M7 34l3-13 11-3 9-12h35l13 14 10 5v13H7Z":"M7 34l4-10 16-4 13-13h22l13 15 12 5 3 11H7Z"} fill="currentColor" opacity=".19"/>
   <path d={suv?"M7 34l3-13 11-3 9-12h35l13 14 10 5v13H7Z":"M7 34l4-10 16-4 13-13h22l13 15 12 5 3 11H7Z"} stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round"/>
   <path d={suv?"M25 19l8-9h16v10H25Zm28-9h10l10 10H53V10Z":"M33 21l9-10h11v10H33Zm24-10h4l10 10H57V11Z"} fill="currentColor" opacity=".65"/>
   <path d="M15 29h7m56 0h7M43 25h6M58 25h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
  </>}
  <path d="M10 34h8m62 0h5" stroke="#f7f7ed" strokeWidth="3" strokeLinecap="round" opacity=".85"/>
  <circle cx={truck?23:25} cy="38" r="8" fill="var(--vehicle-wheel,#17263d)" stroke="currentColor" strokeWidth="1.5"/><circle cx={truck?23:25} cy="38" r="3" fill="#a9b8cc"/>
  <circle cx={truck?72:73} cy="38" r="8" fill="var(--vehicle-wheel,#17263d)" stroke="currentColor" strokeWidth="1.5"/><circle cx={truck?72:73} cy="38" r="3" fill="#a9b8cc"/>
 </svg>;
}
