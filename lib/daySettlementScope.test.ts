import {readFileSync} from "node:fs";
import {describe,it,expect} from "vitest";
const source=readFileSync(new URL("../app/components/DaySettlementTab.tsx",import.meta.url),"utf8");
describe("daily settlement scope",()=>{
 it("does not expose direct treasury or legacy crew payout entry",()=>{
  expect(source).not.toContain("carwash_cash_movements");
  expect(source).not.toContain("carwash_record_crew_payout");
  expect(source).not.toContain("تسجيل حركة كاش منفصلة");
 });
 it("keeps sales-only expected cash and the actual cash/card controls",()=>{
  expect(source).toContain("const cashDiff=cashActual.trim()?toMoney(Number(cashActual)-totals.cash):null;");
  expect(source).toContain("p_actual_cash:actual,p_terminal_card:network");
  expect(source).toContain("سبب فرق الموازنة");
 });
 it("hides the device list without relaxing close checks",()=>{
  expect(source).not.toContain("أجهزة اليوم المسجلة");
  expect(source).toContain("unsealedDevices:incomplete.length");
  expect(source).toContain("if(incomplete.length)");
 });
});
