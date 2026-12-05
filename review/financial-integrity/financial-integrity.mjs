// Review-only independent domain helpers. No I/O, credentials, production data, or automatic deployment.
// Money is integer halalas; actual values are explicitly entered. Integration needs verified source and staging.
function money(value,name="amount") {
  if (!Number.isSafeInteger(value)||value<0) throw new RangeError(`Invalid ${name}`);
  return value;
}

export function parseActualSAR(value) {
  if (value===null||typeof value==="string"&&value.trim()==="") return null;
  if (typeof value!=="string"||!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) throw new RangeError("Enter a nonnegative amount with at most two decimal places");
  const [whole,fraction=""]=value.trim().split(".");
  return money(Number(whole)*100+Number(fraction.padEnd(2,"0")),"actual");
}

export function reconcileSales({recordedCash,recordedCard,actualCash,terminalCard}) {
  money(recordedCash,"recorded cash"); money(recordedCard,"recorded card");
  if(actualCash!==null)money(actualCash,"actual cash");
  if(terminalCard!==null)money(terminalCard,"terminal total");
  return {recordedCash,recordedCard,total:money(recordedCash+recordedCard),expectedCash:recordedCash,cashDifference:actualCash===null?null:actualCash-recordedCash,cardDifference:terminalCard===null?null:terminalCard-recordedCard,actualsComplete:actualCash!==null&&terminalCard!==null};
}

export function crewAccrual({businessDate,gross,eligible},startsOn) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(businessDate)||!/^\d{4}-\d{2}-\d{2}$/.test(startsOn)) throw new RangeError("Use Riyadh business dates");
  money(gross,"gross");
  if (typeof eligible!=="boolean") throw new TypeError("Explicit eligibility required");
  if(businessDate<startsOn||!eligible)return 0;
  return gross===1500?500:1000;
}

export function summarizeCrewMonth({month,openingBalance,accruals,payments}) {
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!Number.isSafeInteger(openingBalance))throw new RangeError("Invalid month or opening balance");
  const sumUnique=(rows,kind)=>{
    const seen=new Map(); let total=0,cash=0,bank=0;
    for(const row of rows){
      if(typeof row.id!=="string"||!row.id||!/^\d{4}-\d{2}-\d{2}$/.test(row.businessDate))throw new TypeError("Stable source ID and business date required");
      const a=kind==="accrual"?money(row.amount):money(row.cash), b=kind==="accrual"?0:money(row.bank);
      const key=JSON.stringify([row.businessDate,a,b]);
      if(seen.has(row.id)){if(seen.get(row.id)!==key)throw new Error("Conflicting duplicate ledger ID");continue;}
      seen.set(row.id,key);
      if(row.businessDate.slice(0,7)!==month)continue;
      total=money(total+a+b); if(kind==="payment"){cash=money(cash+a);bank=money(bank+b);}
    }
    return {total,cash,bank};
  };
  const earned=sumUnique(accruals,"accrual").total, paid=sumUnique(payments,"payment");
  const closingBalance=openingBalance+earned-paid.total;
  if(!Number.isSafeInteger(closingBalance))throw new RangeError("Balance overflow");
  return {openingBalance,earned,paid:paid.total,cashPaid:paid.cash,bankPaid:paid.bank,closingBalance,profitExpense:earned};
}

export function backupEvidence({saved,coverageChecked,restoreSucceeded,savedHash,restoredHash}) {
  const validHash=x=>typeof x==="string"&&/^[0-9a-f]{64}$/i.test(x);
  const validTime=x=>typeof x==="string"&&Number.isFinite(Date.parse(x));
  const restoredLatest=validTime(saved)&&validTime(restoreSucceeded)&&Date.parse(restoreSucceeded)>=Date.parse(saved)&&validHash(savedHash)&&validHash(restoredHash)&&savedHash.toLowerCase()===restoredHash.toLowerCase();
  return {lastSaved:validTime(saved)?saved:null,lastCoverageCheck:validTime(coverageChecked)?coverageChecked:null,lastSuccessfulRestore:validTime(restoreSucceeded)?restoreSucceeded:null,restoredLatest};
}
