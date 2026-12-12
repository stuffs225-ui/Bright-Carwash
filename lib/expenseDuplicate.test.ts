import {describe,it,expect} from "vitest";
import {possibleDuplicateExpenses} from "./expenseDuplicate";
import type {Expense} from "./types";
const row=(id:string,notes:string,amount=150,occurred_at="2026-12-12T10:00:00+03:00"):Expense=>({id,notes,amount,occurred_at,expense_type:"مواد استهلاكية"});
describe("duplicate expense advisory",()=>{
 it("finds only same day category amount and matching/unspecified notes",()=>{
  const candidate={expenseType:"مواد استهلاكية",amount:150,date:"2026-12-12",notes:"وايت ماء"};
  const rows=[row("same","وايت ماء"),row("blank",""),row("other","صابون"),row("amount","وايت ماء",151),row("day","وايت ماء",150,"2026-12-11T10:00:00+03:00"),{...row("wage","وايت ماء"),salary_worker_id:"worker"}];
  expect(possibleDuplicateExpenses(rows,candidate).map(x=>x.id)).toEqual(["same","blank"]);
 });
});
