import type {SVGProps} from "react";

// Small inline vector illustrations: no extra requests, filters or animation.
export function VehicleIllustration({type,...props}:{type:string}&SVGProps<SVGSVGElement>){
 const truck=type==="شاحنة",suv=type==="سيارة كبيرة";
 const body=suv?"M7 35v-9l10-4 8-14Q27 5 32 5h34q4 0 6 3l8 15 8 5v9H7Z":"M7 35v-6q0-4 6-5l15-4L40 8q3-3 8-3h12q5 0 8 4l11 14 7 3q4 2 4 7v4H7Z";
 return <svg viewBox="0 0 96 52" fill="none" aria-hidden="true" focusable="false" {...props}>
  <ellipse cx="48" cy="45" rx="42" ry="3" fill="currentColor" opacity=".10"/>
  <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
  {truck?<><rect x="7" y="6" width="48" height="29" rx="4" fill="currentColor" fillOpacity=".13"/>
   <path d="M55 15h17q3 0 5 4l9 12v7H55V15Z" fill="currentColor" fillOpacity=".23"/>
   <path d="M61 19h11l7 10H61V19Z" fill="currentColor" fillOpacity=".52"/>
   <path d="M12 12h38M12 18h38M12 24h38" opacity=".35"/>
   <path d="M10 38h76M55 32h9m15 0h5"/>
   <rect x="8" y="33" width="7" height="4" rx="1" fill="currentColor" stroke="none"/>
   </>:<>
   <path d={body} fill="currentColor" fillOpacity=".19"/>
   <path d={suv?"M22 22l7-12h18v12H22Zm29-12h14l8 12H51V10Z":"M34 21l9-10q2-2 5-2h6v12H34Zm24-12h3q3 0 5 3l8 9H58V9Z"} fill="currentColor" fillOpacity=".48" strokeWidth="1.2"/>
   <path d={suv?"M49 24v12M72 25v10M33 27h8m16 0h7":"M55 24v12M43 27h6m14 0h6"} opacity=".65"/>
   <path d="M10 32h8m61 0h8" strokeWidth="3" opacity=".8"/>
   <path d="M35 35h28" opacity=".55"/>
   {suv&&<path d="M29 4h36M19 37h60" opacity=".75"/>}
   </>}
  </g>
  {[truck?23:25,truck?72:73].map(cx=><g key={cx}><circle cx={cx} cy="38" r="8.3" fill="var(--vehicle-wheel,#17263d)" stroke="currentColor" strokeWidth="1.2"/><circle cx={cx} cy="38" r="4.5" fill="#a9b8cc"/><path d={`M${cx-3} 38h6M${cx} 35v6`} stroke="#52667c" strokeWidth="1.1" strokeLinecap="round"/><circle cx={cx} cy="38" r="1.3" fill="#e5eaf0"/></g>)}
 </svg>;
}
