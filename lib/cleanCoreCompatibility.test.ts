import {describe,it,expect} from "vitest";
import {riyadhDayKey} from "./carwashCalendarDay";
import {riyadhDate} from "./expenseDates";
import {riyadhPayrollMonth,payrollMonths,type PayrollStatement} from "./payrollMonths";
import {toHalalas,fromHalalas} from "./moneyUnits";
import {formatCurrency} from "./business";
describe("Clean Core compatibility",()=>{
 it.each(["2026-12-31T20:59:59Z","2026-12-31T21:00:00Z","2027-01-01T00:00:00+03:00"])("uses one Riyadh calendar at %s",stamp=>{const d=new Date(stamp);expect(riyadhDate(d)).toEqual(riyadhDayKey(d));expect(riyadhPayrollMonth(d)).toEqual(riyadhDayKey(d).slice(0,7));});
 it("preserves numeric presentation and split collection in halalas",()=>{expect(fromHalalas(toHalalas(40.10)+toHalalas(59.90))).toBe(100);expect(formatCurrency(100)).toBe(new Intl.NumberFormat("en-US",{style:"currency",currency:"SAR",minimumFractionDigits:2,maximumFractionDigits:2}).format(100));});
 it("retains authoritative payroll reconciliation without mutating source arrays",()=>{const s:PayrollStatement={startsOn:"2026-12-03",opening:0,earned:1130,paid:1120,balance:10,days:[{date:"2026-12-10",cars:84,earned:840,status:"approved"}],payments:[{id:"b",date:"2026-12-10",cash:150,bank:0,at:"2026-12-10T11:00:00Z"},{id:"a",date:"2026-12-10",cash:0,bank:970,at:"2026-12-10T12:00:00Z"}],bonuses:[{id:"settlement",date:"2026-12-10",amount:290,reason:"historical",at:"2026-12-10T09:00:00Z"}]};const before=JSON.stringify(s);const result=payrollMonths(s,"2026-12");expect(result.reconciled).toBe(true);expect(result.months[0]).toMatchObject({balance:10,earned:1130,paid:1120});expect(JSON.stringify(s)).toBe(before);});
});
