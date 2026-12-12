/** Price suggestions are display-only; official presets and the existing permitted
 * exception path remain the financial authority. Historical aggregate snapshot,
 * 2026-12-12, active non-oil registrations (no customer-level data). */
import type {QuickPreset} from "./carwashQuickService";
export const SMALL="سيارة صغيرة",LARGE="سيارة كبيرة";
export const COMMON_PRICES=[10,15,20,25,30,35,40,45,50] as const;
export const HISTORICAL_PRICES=[1,2,3,5,6,7,8,9,10,13,14,15,17,18,19,20,22,23,24,25,26,27,28,30,32,33,34,35,40,44,45,47,50,54,55,60,70,75,80,90,100,110,130] as const;
export function isFixedCar(type:string){return type===SMALL||type===LARGE;}
const full="غسيل كامل",exterior="غسيل خارجي",piston="غسيل بستم";
const historicalServices:Record<string,Record<number,string>>={
 [SMALL]:Object.fromEntries([
 ...[1,2,3,6,19,20,22,23,24,25,26,27,28,30,32,35,44,45,47,50,55,60,75,80,90,130].map(n=>[n,full]),
 ...[5,7,8,9,10,13,14,15,17,18].map(n=>[n,exterior]),
 ...[40,70,110].map(n=>[n,piston])
 ]),
 [LARGE]:Object.fromEntries([
 ...[19,25,28,30,32,33,34,35,40].map(n=>[n,full]),
 ...[15,20].map(n=>[n,exterior]),
 ...[45,50,54,55,60,80].map(n=>[n,piston])
 ])
};
export type FixedPriceChoice<T extends QuickPreset=QuickPreset>={amount:number;service:string;preset:T|null;alternatives:T[]};
const valid=(amount:number)=>Number.isFinite(amount)&&amount>0&&amount<=5000&&Math.abs(Math.round(amount*100)-amount*100)<.00001;
export function sharedPriceAmounts(presets:readonly QuickPreset[]):number[]{
 return [...new Set<number>([...HISTORICAL_PRICES,...COMMON_PRICES,...presets.map(p=>Number(p.amount)).filter(valid)])].sort((a,b)=>a-b);
}
export function priceChoice<T extends QuickPreset>(presets:readonly T[],carType:string,amount:number):FixedPriceChoice<T>{
 const known=historicalServices[carType]?.[amount];
 const alternatives=presets.filter(p=>p.car_type===carType&&Number(p.amount)===amount).sort((a,b)=>Number(b.service_type===known)-Number(a.service_type===known)||Number(a.sort_order??9999)-Number(b.sort_order??9999)||a.id.localeCompare(b.id));
 const preset=alternatives[0]??null;
 // For a cross-size amount never observed on this size, use the observed service
 // on the other size; no invented official preset or price change.
 const service=preset?.service_type||known||historicalServices[carType===SMALL?LARGE:SMALL]?.[amount]||(amount<=15?exterior:amount>=50?piston:full);
 return {amount,service,preset,alternatives};
}
export function defaultPrice<T extends QuickPreset>(presets:readonly T[],carType:string,manualAllowed:boolean):FixedPriceChoice<T>|null{
 if(!isFixedCar(carType))return null;
 const preferred=priceChoice(presets,carType,carType===SMALL?25:30);
 if(preferred.preset||manualAllowed)return preferred;
 const first=presets.filter(p=>p.car_type===carType).sort((a,b)=>Number(a.sort_order??9999)-Number(b.sort_order??9999))[0];
 return first?priceChoice(presets,carType,Number(first.amount)):null;
}
export function officialOilPreset<T extends QuickPreset>(presets:readonly T[],carType:string):T|null{
 return presets.find(p=>p.car_type===carType&&Number(p.amount)===20)||defaultPrice(presets,carType,false)?.preset||presets.find(p=>p.car_type===carType)||null;
}
