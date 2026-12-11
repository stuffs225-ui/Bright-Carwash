import {describe,it,expect} from "vitest";
import {expenseCategoryDetails} from "./expenseCategoryDetails";
import type {Expense} from "./types";
const row=(id:string,expense_type:string,amount:number,occurred_at:string):Expense=>({id,expense_type,amount,occurred_at,notes:id});
const rows=[row("a","اخرى",80.10,"2026-12-02T10:00:00+03:00"),row("b","مصروفات أخرى",49.90,"2026-11-30T21:00:00Z"),row("c","كهرباء",105,"2026-12-01T12:00:00+03:00"),row("d","اخرى",20,"2026-11-03T12:00:00+03:00"),row("e","اخرى",7,"2025-12-02T12:00:00+03:00")];
describe("expense category drilldown",()=>{
 it("matches the existing normalized category and Riyadh month, preserving decimal amounts and source rows",()=>{const data=expenseCategoryDetails(rows,"مصروفات أخرى","2026-12");expect(data.total).toBe(130);expect(data.rows.map(r=>r.id)).toEqual(["a","b"]);expect(rows).toHaveLength(5);});
 it("groups the year by months without another category or year",()=>{const data=expenseCategoryDetails(rows,"مصروفات أخرى","2026");expect(data.total).toBe(150);expect(data.months.map(m=>[m.key,m.total])).toEqual([["2026-12",130],["2026-11",20]]);});
 it("keeps empty periods empty",()=>expect(expenseCategoryDetails(rows,"كهرباء","2025")).toEqual({total:0,rows:[],months:[]}));
});
