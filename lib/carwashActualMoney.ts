/** Strict entered money validation; blank is never zero. Integer halalas. */
export function parseEnteredMoney(value:string):number|null{
 const trimmed=value.trim();
 if(trimmed==="")return null;
 if(!/^\d+(?:\.\d{1,2})?$/.test(trimmed))throw new RangeError("Invalid amount");
 const [whole,fraction=""]=trimmed.split(".");
 const halalas=Number(whole)*100+Number(fraction.padEnd(2,"0"));
 if(!Number.isSafeInteger(halalas)||halalas<0||halalas>1000000000)throw new RangeError("Invalid amount");
 return halalas;
}
export function hasValidActuals(values:string[]):boolean{
 try{return values.every(v=>parseEnteredMoney(v)!==null);}catch{return false;}
}
