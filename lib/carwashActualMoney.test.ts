import {describe,it,expect} from "vitest";
import {parseEnteredMoney,hasValidActuals} from "./carwashActualMoney";
describe("actual money entry",()=>{
 it.each([""," ","\t"])("blank is missing: %j",v=>expect(parseEnteredMoney(v)).toBeNull());
 it.each([["0",0],["12.05",1205],["1.2",120],["10000000",1000000000]])("valid amount %s",(v,n)=>expect(parseEnteredMoney(String(v))).toBe(n));
 it.each(["-1","1.001","1e3","Infinity","NaN","0x10","10000000.01"])("rejects invalid amount %s",v=>expect(()=>parseEnteredMoney(v)).toThrow());
 it("requires all actuals and accepts explicit zero",()=>{expect(hasValidActuals(["0","0","0"])).toBe(true);expect(hasValidActuals(["0","","0"])).toBe(false);});
});
