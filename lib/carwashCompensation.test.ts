import { describe, expect, it } from "vitest";
import {provisionalCrewEntitlement,shiftBonusAmount,crewProvisionForCarCount,crewProvisionForRegisteredCar} from "./carwashCompensation";
describe("Owner-approved wash vehicle labor rates",()=>{
  it("books a crew pool of SAR 10 per small and per large car",()=>{
    expect(provisionalCrewEntitlement([{size:"small",quantity:3},{size:"large",quantity:2}])).toBe(50);
  });
  it("counts the SAR10 rate once per registered car, not per employee",()=>{
    expect(crewProvisionForCarCount(7)).toBe(70);
    expect(()=>crewProvisionForCarCount(-1)).toThrow();
  });
  it("does not imply a per-person distribution",()=>{
    expect(provisionalCrewEntitlement([])).toBe(0);
    expect(()=>provisionalCrewEntitlement([{size:"small",quantity:-1}])).toThrow();
  });
  it("allows a distinct manager bonus",()=>{
    expect(shiftBonusAmount(40)).toBe(40);
    expect(()=>shiftBonusAmount(-5)).toThrow();
  });
});

describe("dated legacy display agrees with new crew rate",()=>{
 it("uses five SAR for a 15 SAR vehicle from Riyadh cutoff",()=>{
  expect(crewProvisionForRegisteredCar({cash_paid:5,card_paid:10,business_date:"2026-12-03"})).toBe(5);
 });
 it("uses Riyadh midnight rather than UTC day",()=>{
  expect(crewProvisionForRegisteredCar({cash_paid:15,card_paid:0,occurred_at:"2026-12-02T21:00:00Z"})).toBe(5);
  expect(crewProvisionForRegisteredCar({cash_paid:15,card_paid:0,occurred_at:"2026-12-02T20:59:59Z"})).toBe(10);
 });
 it("retains pre-cutoff legacy estimate and ordinary rate",()=>{
  expect(crewProvisionForRegisteredCar({cash_paid:15,card_paid:0,business_date:"2026-12-02"})).toBe(10);
  expect(crewProvisionForRegisteredCar({cash_paid:15,card_paid:10,business_date:"2026-12-03"})).toBe(10);
 });
});
