export type CorrectionMethod="cash"|"card"|"oil"|"mixed";
export type CorrectionValue={cash:number;card:number;method:CorrectionMethod};
export type VehicleCorrection={id:string;at:string;actor:"worker"|"manager"|"unknown";before:CorrectionValue;after:CorrectionValue};
export type VehicleCorrections=Record<string,VehicleCorrection[]>;
export function correctionValue(cash:unknown,card:unknown,source:unknown):CorrectionValue|null{
 if(cash==null||card==null)return null;
 const c=Number(cash),p=Number(card);
 if(!Number.isFinite(c)||!Number.isFinite(p)||c<0||p<0)return null;
 return {cash:c,card:p,method:source==="oil_invoice"?"oil":c>0&&p>0?"mixed":p>0?"card":"cash"};
}
export function sameCollection(a:CorrectionValue,b:CorrectionValue){
 return a.cash===b.cash&&a.card===b.card&&a.method===b.method;
}
export function validCorrectionAmount(value:string){
 return /^\d{1,4}(\.\d{1,2})?$/.test(value.trim())&&Number(value)>0&&Number(value)<=5000;
}
