// Presentation-only exception for the owner's historical reconciliation entry.
 // Never filter by amount: another 290 SAR bonus must remain visible.
export const HIDDEN_CREW_BONUS_ID="848b723d-6041-43a5-b56c-c079c8710098";
export function isVisibleCrewBonus(row:{id:string}):boolean{return row.id!==HIDDEN_CREW_BONUS_ID;}
