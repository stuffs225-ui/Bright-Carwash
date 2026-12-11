import type {Expense} from "./types";
import {toHalalas,fromHalalas} from "./moneyUnits";
import {canonicalExpenseType} from "./expenseCategories";
import {riyadhDayKey} from "./carwashCalendarDay";
export const expenseMonthKey=(e:Pick<Expense,"occurred_at">)=>riyadhDayKey(e.occurred_at).slice(0,7);
export function expenseTotal(rows:readonly Pick<Expense,"amount">[]){return fromHalalas(rows.reduce((s,e)=>s+toHalalas(e.amount),0));}
export function expenseCategoryDetails(rows:readonly Expense[],category:string,period:string){
 const matches=rows.filter(e=>expenseMonthKey(e).startsWith(period)&&canonicalExpenseType(e.expense_type,e.notes)===category).sort((a,b)=>Date.parse(b.occurred_at)-Date.parse(a.occurred_at)||a.id.localeCompare(b.id));
 const groups=new Map<string,Expense[]>();
 for(const e of matches){const k=expenseMonthKey(e);const group=groups.get(k)||[];group.push(e);groups.set(k,group);}
 return {total:expenseTotal(matches),rows:matches,months:[...groups.entries()].sort(([a],[b])=>b.localeCompare(a)).map(([key,rows])=>({key,rows,total:expenseTotal(rows)}))};
}
