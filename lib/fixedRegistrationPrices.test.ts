import {describe,it,expect} from "vitest";
import {SMALL,LARGE,COMMON_PRICES,HISTORICAL_PRICES,sharedPriceAmounts,priceChoice,defaultPrice,officialOilPreset} from "./fixedRegistrationPrices";
const small={id:"a",car_type:SMALL,service_type:"غسيل كامل",amount:25};
const large={id:"b",car_type:LARGE,service_type:"غسيل كامل",amount:30};
const p=[small,large];
describe("fixed registration prices",()=>{
 it("uses one ascending set regardless of selected vehicle, retaining every observed amount and new catalog prices",()=>{
  const all=sharedPriceAmounts([...p,{...small,amount:42.5}]);
  expect(all).toEqual([...all].sort((a,b)=>a-b));expect(all).toContain(42.5);
  for(const n of [...HISTORICAL_PRICES,...COMMON_PRICES])expect(all).toContain(n);
 });
 it("defaults to historically most frequent official services",()=>{
  expect(defaultPrice(p,SMALL,true)?.preset).toBe(small);expect(defaultPrice(p,LARGE,true)?.preset).toBe(large);
 });
 it("uses current exact preset, never borrows a different vehicle's ID",()=>{
  expect(priceChoice(p,LARGE,25)).toMatchObject({amount:25,preset:null,service:"غسيل كامل"});
  expect(priceChoice(p,SMALL,40).service).toBe("غسيل بستم");
  expect(priceChoice(p,LARGE,40).service).toBe("غسيل كامل");
  expect(priceChoice(p,SMALL,50).service).toBe("غسيل كامل");
  expect(priceChoice(p,LARGE,50).service).toBe("غسيل بستم");
 });
 it("respects catalog changes and disabled manual pricing",()=>{
  const changed={...small,amount:22,service_type:"غسيل خارجي"};
  expect(priceChoice([changed],SMALL,22).service).toBe(changed.service_type);
  expect(defaultPrice([changed],SMALL,false)?.preset).toBe(changed);
  expect(defaultPrice([],SMALL,false)).toBeNull();
 });
 it("oil always has an official preset belonging to the selected type",()=>{
  expect(officialOilPreset(p,LARGE)).toBe(large);expect(officialOilPreset([small],LARGE)).toBeNull();
 });
});
