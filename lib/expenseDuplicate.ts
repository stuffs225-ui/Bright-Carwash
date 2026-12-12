import {canonicalExpenseType} from "./expenseCategories";
import {riyadhDate} from "./expenseDates";
import type {Expense} from "./types";
const normalized=(s:string)=>s.normalize("NFKC").replace(/[أإآ]/g,"ا").replace(/ة/g,"ه").replace(/[\u064b-\u065fـ]/g,"").replace(/\s+/g," ").trim();
/** Advisory only: same day, category and halala amount; no inferred duplicate deletion. */
export function possibleDuplicateExpenses(rows:readonly Expense[],candidate:{expenseType:string;amount:number;date:string;notes:string}){
 const type=normalized(canonicalExpenseType(candidate.expenseType));
 const notes=normalized(candidate.notes);
 return rows.filter(row=>{
  if(row.crew_business_date||row.salary_worker_id||!Number.isFinite(Number(row.amount)))return false;
  const stamp=new Date(row.occurred_at);if(!Number.isFinite(stamp.getTime()))return false;
  if(riyadhDate(stamp)!==candidate.date||normalized(canonicalExpenseType(row.expense_type))!==type||Math.round(Number(row.amount)*100)!==Math.round(candidate.amount*100))return false;
  const previous=normalized(row.notes||"");
  return !notes||!previous||previous===notes;
 });
}
