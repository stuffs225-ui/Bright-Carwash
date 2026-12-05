/** Crew-level provision only; individual worker distribution remains OWNER-UNAPPROVED. */
export type CarwashSize = "small" | "large";
export type CrewEntitlement = { size: CarwashSize; quantity: number };

/** Crew-wide amount per registered paid car; never a per-worker earning. */
export const CREW_RATE_PER_CAR = 10 as const;
export function crewProvisionForCarCount(carCount: number): number {
  if (!Number.isInteger(carCount) || carCount < 0) throw new Error("Invalid paid car count");
  return carCount * CREW_RATE_PER_CAR;
}


export const APPROVED_CREW_RATE_PER_CAR: Readonly<Record<CarwashSize, number>> = Object.freeze({
  small: 10, large: 10,
});

export function provisionalCrewEntitlement(cars: CrewEntitlement[]): number {
  return cars.reduce((sum, car) => {
    if (!Number.isInteger(car.quantity) || car.quantity < 0) throw new Error("Invalid car count");
    const rate = APPROVED_CREW_RATE_PER_CAR[car.size];
    if (typeof rate !== "number") throw new Error("Unapproved car size for worker entitlement");
    return sum + rate * car.quantity;
  }, 0);
}

/** Separate from wages already accrued: manager-issued discretionary bonus. */
export function shiftBonusAmount(raw: number): number {
  if (!Number.isFinite(raw) || raw < 0 || Math.abs(Math.round(raw * 100) - raw * 100) > 1e-7) {
    throw new Error("Invalid manager bonus");
  }
  return raw;
}

/** Legacy registration/shift screens: same rate as the active payroll rule
 * for dated registered car entries. Missing dates retain the old estimate;
 * never use this presentation helper to create payroll ledger records.
 */
export type DatedCrewCar={business_date?:string|null;occurred_at?:string|null;cash_paid:number;card_paid:number;gross?:number};
const crewDayFormatter=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Riyadh",year:"numeric",month:"2-digit",day:"2-digit"});
export function crewProvisionForRegisteredCar(car:DatedCrewCar,legacyRate=10):number{
 let day=car.business_date||null;
 if(!day&&car.occurred_at){
  const dt=new Date(car.occurred_at);
  if(Number.isFinite(dt.getTime())){
   const parts=crewDayFormatter.formatToParts(dt);
   day=["year","month","day"].map(k=>parts.find(p=>p.type===k)?.value||"").join("-");
  }
 }
 if(!day||day<"2026-12-03")return legacyRate;
 const gross=car.gross==null?Math.round(Number(car.cash_paid)*100)+Math.round(Number(car.card_paid)*100):Math.round(Number(car.gross)*100);
 if(!Number.isSafeInteger(gross)||gross<0)throw Error("Invalid registered car total");
 return gross===1500?5:10;
}
