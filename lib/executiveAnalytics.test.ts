import {describe,it,expect} from "vitest";
import {summarize,equalComparison,monthForecast,hourlyActivity,allocatedExpense,allocatedExpenses,serviceMargins,breakEven,weekdayPerformance,collectionReview,revenueTarget,recordedWorkerActivity} from "./executiveAnalytics";
import type {Entry,Expense} from "./types";
const e=(date:string,gross=25):Entry=>({id:date,car_type:"سيارة صغيرة",service_type:"غسيل",gross,cash_paid:10,card_paid:gross-10,payment_method:"mixed",notes:null,worker_name:null,business_date:date,occurred_at:date+"T15:00:00+03:00"});
const rent:Expense={id:"rent",expense_type:"ايجار",amount:1200,notes:null,occurred_at:"2026-12-03T12:00:00+03:00"};
describe("V3 executive read model",()=>{
 it("keeps collection separate from expenses and split payments one car",()=>expect(summarize([e("2026-12-03")],[rent],"2026-12-01","2026-12-31")).toMatchObject({cars:1,revenue:25,cash:10,card:15,expenses:1200,net:-1175}));
 it("compares equal calendar spans",()=>expect(equalComparison([],[],"2026-12-01","2026-12-07")).toMatchObject({priorStart:"2026-11-24",priorEnd:"2026-11-30"}));
 it("requires completed days for forecast",()=>{expect(monthForecast([],[],"2026-12-03").estimate).toBeNull();expect(monthForecast([e("2026-12-01",30)],[],"2026-12-04").estimate).toBe(310);});
 it("groups local registration hour",()=>expect(hourlyActivity([e("2026-12-03")],"2026-12-01","2026-12-31")[4][15]).toBe(1));
 it("allocates exact rent without duplicating it",()=>{const p={id:"rent",start:"2026-12",months:12};expect(allocatedExpense([rent],"2026-12",p)).toMatchObject({recorded:1200,removed:1200,allocated:100,adjusted:100});expect(allocatedExpense([rent],"2027-01",p)?.adjusted).toBe(100);});
 it("deduplicates allocation sources and flags invalid assumptions",()=>{const p={id:"rent",start:"2026-12",months:12};expect(allocatedExpenses([rent],"2026-12",[p,p])).toMatchObject({adjusted:100,invalid:1});});
 it("does not invent missing cost",()=>{expect(serviceMargins([e("2026-12-03")],"2026-12-01","2026-12-31",{})[0].contribution).toBeNull();expect(serviceMargins([e("2026-12-03")],"2026-12-01","2026-12-31",{"سيارة صغيرة — غسيل":2})[0].contribution).toBe(13);});
 it("break-even uses contribution not price",()=>{expect(breakEven(9000,25,12,30)).toEqual({monthly:693,daily:24});expect(breakEven(9000,10,10,30)).toBeNull();});
});

describe("V3.3 descriptive management indicators",()=>{
 it("averages recorded weekdays without inventing missing days",()=>{const x=weekdayPerformance([e("2026-12-03",20),e("2026-12-10",30)],"2026-12-01","2026-12-12");expect(x[4]).toMatchObject({days:2,cars:2,revenue:50,averageRevenue:25});expect(x[0].averageRevenue).toBeNull();});
 it("only reviews comparable data and flags low average",()=>{const rows=["2026-11-05","2026-11-12","2026-11-19","2026-11-26"].map(d=>e(d,30));expect(collectionReview(rows,"2026-12-04")).toBeNull();expect(collectionReview([...rows,e("2026-12-03",15)],"2026-12-04")).toMatchObject({samples:4,lowAverage:true});});
 it("calculates an explicit profit goal using contribution",()=>{expect(revenueTarget(9000,30,10,30,3000)).toEqual({monthlyCars:600,dailyCars:20,dailyRevenue:600});expect(revenueTarget(9000,10,10,30,3000)).toBeNull();});
 it("does not attribute unassigned operations to a worker",()=>expect(recordedWorkerActivity([e("2026-12-03"),{...e("2026-12-03"),worker_name:"A"}],"2026-12-01","2026-12-31")).toEqual(expect.arrayContaining([{name:"غير منسوب",cars:1,revenue:25},{name:"A",cars:1,revenue:25}])));
});
