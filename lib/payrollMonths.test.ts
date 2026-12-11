import {describe,it,expect} from "vitest";
import {payrollMonths,riyadhPayrollMonth,closeSnapshotMatches,type PayrollStatement} from "./payrollMonths";
const s:PayrollStatement={startsOn:"2026-11-01",opening:20,earned:180,paid:120,balance:80,days:[{date:"2026-11-30",cars:10,earned:100,status:"approved"},{date:"2026-12-01",cars:5,earned:50,status:"open"}],bonuses:[{id:"b",date:"2026-11-30",amount:30,reason:"",at:"2026-11-30T00:00:00Z"}],payments:[{id:"p1",date:"2026-11-30",cash:50,bank:40,at:"2026-11-30T00:00:00Z"},{id:"p2",date:"2026-12-01",cash:0,bank:30,at:"2026-12-01T00:00:00Z"}]};
describe("worker payroll month archive",()=>{
 it("rolls over at Riyadh midnight not UTC",()=>{expect(riyadhPayrollMonth(new Date("2026-11-30T20:59:59Z"))).toBe("2026-11");expect(riyadhPayrollMonth(new Date("2026-11-30T21:00:00Z"))).toBe("2026-12");});
 it("separates monthly earnings and actual cash/transfer payments without erasing carry",()=>{const x=payrollMonths(s,"2026-12");expect(x.reconciled).toBe(true);expect(x.months.map(m=>[m.key,m.opening,m.earned,m.cash,m.bank,m.balance])).toEqual([["2026-12",60,50,0,30,80],["2026-11",20,130,50,40,60]]);});
 it("starts a new month with zero activity and unchanged outstanding balance",()=>{const x=payrollMonths(s,"2027-01");expect(x.months[0]).toMatchObject({key:"2027-01",earned:0,paid:0,balance:80,opening:80});});
 it("preserves overpayment and flags discrepancy rather than inventing a balance",()=>{expect(payrollMonths({...s,balance:81},"2026-12").reconciled).toBe(false);expect(payrollMonths({...s,opening:-100,balance:-40},"2026-12").months[0].balance).toBe(-40);});
});

it("flags a stale approval when the historical carry or exact payment details change",()=>{const m=payrollMonths(s,"2026-12").months[0];const snapshot={...m,period:m.key,version:1,closedAt:"2027-01-01"};expect(closeSnapshotMatches(snapshot,m)).toBe(true);expect(closeSnapshotMatches({...snapshot,balance:snapshot.balance+1},m)).toBe(false);expect(closeSnapshotMatches({...snapshot,payments:[{...m.payments[0],id:"changed"}]},m)).toBe(false);});
