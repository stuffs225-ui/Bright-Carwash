import {describe,it,expect} from "vitest";
import {historicalOpenDayTimestamp} from "./historicalOpenDay";
describe("historical open day clock",()=>{
 const now=new Date("2026-12-10T21:30:00Z");
 it("uses previous Riyadh day at 23:59",()=>expect(historicalOpenDayTimestamp("2026-12-10",now)).toBe("2026-12-10T20:59:00.000Z"));
 it("rejects current, future, invalid and normalized dates",()=>{
  for(const day of ["2026-12-11","2026-12-12","2026-02-30","2026-1-1","",null])expect(historicalOpenDayTimestamp(day,now)).toBeNull();
 });
});
