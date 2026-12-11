/** Arithmetic for stored SAR amounts; inputs are already validated by existing callers.
 * Keep strict user-input validation in carwashActualMoney.ts. */
export const toHalalas=(value:number)=>Math.round(Number(value)*100);
export const fromHalalas=(value:number)=>value/100;
