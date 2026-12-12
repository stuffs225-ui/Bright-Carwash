import {describe,it,expect} from "vitest";
import {correctionValue,sameCollection,validCorrectionAmount} from "./vehicleCorrections";
describe("today collection corrections",()=>{
 it("recognizes oil as cash without losing the original classification",()=>{
  expect(correctionValue(20,0,"oil_invoice")).toEqual({cash:20,card:0,method:"oil"});
  expect(sameCollection(correctionValue(20,0,"oil_invoice")!,correctionValue(20,0,"direct")!)).toBe(false);
 });
 it("detects payment and amount changes independently",()=>{
  expect(sameCollection(correctionValue(30,0,"direct")!,correctionValue(0,30,"direct")!)).toBe(false);
  expect(sameCollection(correctionValue(30,0,"direct")!,correctionValue(25,0,"direct")!)).toBe(false);
  expect(sameCollection(correctionValue(30,0,"direct")!,correctionValue(30,0,"direct")!)).toBe(true);
 });
 it("allows only positive cent amounts within the existing limit",()=>{
  for(const v of ["","0","-1","1.001","5001","1e2","NaN"])expect(validCorrectionAmount(v)).toBe(false);
  for(const v of ["0.01","15","25.50","5000"])expect(validCorrectionAmount(v)).toBe(true);
 });
});
