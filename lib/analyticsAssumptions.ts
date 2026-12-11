import type {Allocation} from "./executiveAnalytics";
export type AnalyticsAssumptions={materials:Record<string,number>;plans:Allocation[]};
export const ANALYTICS_ASSUMPTIONS_KEY="v3_analytics_assumptions";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function validAnalyticsAssumptions(input:unknown):AnalyticsAssumptions|null{
 if(!input||typeof input!=="object")return null;
 const v=input as Partial<AnalyticsAssumptions>;
 if(!v.materials||typeof v.materials!=="object"||Array.isArray(v.materials)||!Array.isArray(v.plans)||v.plans.length>100)return null;
 const entries=Object.entries(v.materials);if(entries.length>250||entries.some(([k,n])=>!k.includes(" — ")||k.length>200||typeof n!=="number"||!Number.isFinite(n)||n<0||n>5000||Math.abs(n*100-Math.round(n*100))>1e-6))return null;
 const ids=new Set<string>();
 for(const p of v.plans){if(!p||typeof p.id!=="string"||!uuid.test(p.id)||ids.has(p.id)||typeof p.start!=="string"||!/^\d{4}-(0[1-9]|1[0-2])$/.test(p.start)||Number(p.start.slice(0,4))<2000||Number(p.start.slice(0,4))>2100||!Number.isInteger(p.months)||p.months<1||p.months>60)return null;ids.add(p.id);}
 return {materials:Object.fromEntries(entries),plans:v.plans.map(p=>({id:p.id,start:p.start,months:p.months}))};
}
