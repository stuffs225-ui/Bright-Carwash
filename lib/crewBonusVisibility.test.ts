import {describe,it,expect} from "vitest";
import {HIDDEN_CREW_BONUS_ID,isVisibleCrewBonus} from "./crewBonusVisibility";
describe("historical bonus display exception",()=>{it("hides only the specified correction record, not another bonus with the same amount",()=>{const rows=[{id:HIDDEN_CREW_BONUS_ID,amount:290},{id:"new",amount:290},{id:"other",amount:150}];expect(rows.filter(isVisibleCrewBonus).map(x=>x.id)).toEqual(["new","other"]);expect(rows.reduce((sum,x)=>sum+x.amount,0)).toBe(730);});});
