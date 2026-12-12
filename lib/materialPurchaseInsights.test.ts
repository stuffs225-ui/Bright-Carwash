import {describe,expect,it} from "vitest";
import {materialPurchaseInsights,quickMaterialId} from "./materialPurchaseInsights";
import type {Expense} from "./types";

const expense=(day:string,amount:number,notes:string,expense_type="مواد استهلاكية"):Expense=>({
 id:day+notes,amount,notes,expense_type,occurred_at:day+"T09:00:00Z"
});

describe("material purchase estimates",()=>{
 it("suggests a recurring price and projects the next refill from the latest actual purchase",()=>{
  const rows=[
   expense("2026-11-12",150,"وايت مويا"),expense("2026-11-22",150,"سحب من الصراف وايت مويه"),
   expense("2026-12-02",150,"وايت ماء"),expense("2026-12-03",300,"وايت مويا حساب قديم")
  ];
  expect(quickMaterialId("وايت ماء")).toBe("water");
  expect(materialPurchaseInsights(rows,"2026-12-05")[0]).toMatchObject({
   suggestedPrice:150,avgCost:150,purchases:3,latestDay:"2026-12-02",typicalDays:10,
   expectedDay:"2026-12-12",daysRemaining:7
  });
 });
 it("tracks named materials in shared invoices without assigning their total to any individual material",()=>{
  const rows=[expense("2026-11-01",200,"صابون واكس + فيري"),expense("2026-12-01",250,"صابون واكس + فيري")];
  expect(materialPurchaseInsights(rows,"2026-12-05")).toHaveLength(3);
  for(const item of materialPurchaseInsights(rows,"2026-12-05"))expect(item).toMatchObject({
   purchases:2,individualPurchases:0,latestDay:"2026-12-01",latestCost:null,avgCost:null,suggestedPrice:null,
   typicalDays:null,expectedDay:null
  });
 });
 it("uses a confirmed refill but excludes the cost when its receipt includes previous balances",()=>{
  const rows=[expense("2026-11-11",150,"وايت مويا"),expense("2026-11-21",150,"وايت مويا"),
   expense("2026-12-01",300,"وايت مويا حساب قديم وجديد")];
  expect(materialPurchaseInsights(rows,"2026-12-02")[0]).toMatchObject({
   latestDay:"2026-12-01",latestCost:null,typicalDays:10,suggestedPrice:150
  });
 });
 it("does not fill an unstable price or learn from purchases dated after the form date",()=>{
  const rows=[expense("2026-12-01",80,"وايت ماء"),expense("2026-12-02",150,"وايت ماء"),
   expense("2026-12-04",150,"وايت ماء")];
  expect(materialPurchaseInsights(rows,"2026-12-02")[0]).toMatchObject({suggestedPrice:null,purchases:2});
  expect(materialPurchaseInsights(rows,"2026-12-05")[0].suggestedPrice).toBe(150);
 });
 it("uses the latest individual purchase by timestamp, excluding combined bills and future dates",()=>{
  const rows=[expense("2026-12-02",100,"وايت ماء"),{...expense("2026-12-02",125,"وايت مويا"),occurred_at:"2026-12-02T11:00:00Z"},expense("2026-12-03",300,"وايت مويا حساب قديم وجديد"),expense("2026-12-05",999,"وايت ماء")];
  expect(materialPurchaseInsights(rows,"2026-12-04")[0]).toMatchObject({comparableDay:"2026-12-02",comparableCost:125,latestCost:null});
 });
});
