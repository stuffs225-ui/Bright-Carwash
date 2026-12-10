import {readFileSync} from "node:fs";
import {describe,it,expect} from "vitest";
import {riyadhDayKey} from "./carwashCalendarDay";
const sql=readFileSync(new URL("../review/financial-integrity/archived-vehicle.candidate.sql",import.meta.url),"utf8");
describe("archived vehicle release contract",()=>{
 it("assigns 23:59 in Riyadh and does not use actual payment count as a sales amount",()=>{
  expect(riyadhDayKey("2026-12-06T20:59:00Z")).toBe("2026-12-06");
  expect(sql).toContain("interval '23 hours 59 minutes'");
  expect(sql).toContain("cash_difference=actual_cash-v_cash");
  expect(sql).not.toMatch(/set\s+actual_cash\s*=/);
 });
 it("keeps the approval, blocks unauthenticated direct inserts, and deduplicates",()=>{
  expect(sql).toContain("v_day.status not in ('approved','awaiting_owner')");
  expect(sql).toContain("a.tx=txid_current()");
  expect(sql).toContain("v_old.client_mutation_id is distinct from v_key");
  expect(sql).not.toContain("update public.carwash_days set");
  expect(sql).toContain("v_impact is distinct from p_confirmed_impact");
  expect(sql).toContain("perform public.reopen_carwash_month");
  expect(sql).toContain("from public.approve_carwash_month");
  expect(sql).toContain("v_crew_after-v_crew_before<>v_delta");
  expect(sql).toContain("update public.entries set deleted_at=now()");
  expect(sql).toContain("after_w-before_w<>delta");
  expect(sql).not.toMatch(/delete from public\.entries/i);
 });
});
