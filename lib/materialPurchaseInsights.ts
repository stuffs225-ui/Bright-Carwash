import {riyadhDayKey} from "./carwashCalendarDay";
import {canonicalExpenseType} from "./expenseCategories";
import type {Expense} from "./types";

const dayMs=86400000;
const materials=[
 {id:"water",name:"وايت ماء",match:/(?:وايت|صهريج|تنكر)\s*(?:ال)?(?:ماء|مياه|مويا|مويه|موي)/},
 {id:"soap",name:"صابون الغسيل",match:/صابون|شامبو/},
 {id:"wax",name:"واكس",match:/واكس|واكـس/},
 {id:"fairy",name:"فيري",match:/فيري/},
 {id:"mats",name:"أكياس الفرشات",match:/اكياس\s*فرشات|(?:اكياس|لفات).*فرشات|فرشات\s*(?:زبون|سيار)/},
 {id:"freshener",name:"معطرات السيارات",match:/معطر|تعليق[يه]+\s*ريح|تعليقات\s*ريح|تعلق[يه]+\s*ريح/},
 {id:"cloth",name:"فوط ومناشف",match:/فوط|فوطه|مناشف|ميكرو\s*فايبر/},
 {id:"chemical",name:"مواد التنظيف الكيميائية",match:/كاميكل|كيميكال|كميكل|كيميكل|كاوا/},
 {id:"polish",name:"ملمعات السيارات",match:/ملمع|تلميع\s*(?:داخلي|خارجي|كفرات)/},
 {id:"trash",name:"أكياس النفايات",match:/اكياس\s*(?:زبال|نفايات)/},
] as const;
type MaterialId=(typeof materials)[number]["id"];
type Purchase={day:string;date:number;stamp:number;amount:number|null};
const normalize=(s:string)=>s.normalize("NFKC").replace(/[أإآ]/g,"ا").replace(/ة/g,"ه").replace(/[\u064b-\u065fـ]/g,"").trim();
const median=(values:number[])=>{
 const sorted=[...values].sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);
 return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
};
const dayIndex=(iso:string)=>Date.parse(iso+"T00:00:00Z")/dayMs;
const isoDay=(index:number)=>new Date(index*dayMs).toISOString().slice(0,10);
const classify=(note:string)=>materials.filter(material=>material.match.test(note));

export function quickMaterialId(note:string):MaterialId|undefined{
 const matches=classify(normalize(note));
 return matches.length===1?matches[0].id:undefined;
}

export function materialPurchaseInsights(expenses:Expense[],asOf:string){
 const anchor=dayIndex(asOf),grouped=new Map<MaterialId,Purchase[]>();
 for(const expense of expenses){
  const type=canonicalExpenseType(expense.expense_type);
  if(type!=="مواد استهلاكية"&&type!=="مصروفات متعددة"&&type!=="مصروفات أخرى")continue;
  const note=normalize(expense.notes||"");
  // Payment-only and split-allocation records do not represent another refill.
  const combinedPayment=/حساب\s*(?:قديم|سابق)/.test(note);
  if(/^\[توزيع القيد|باقي\s*(?:حساب|قيمه)|(?:دفعه|سلفه)\s*(?:من|ل)|سداد\s*(?:دين|حساب)/.test(note)||
   (combinedPayment&&!/(?:و|و )جديد/.test(note)))continue;
  const matches=classify(note);
  if(!matches.length)continue;
  const amount=Number(expense.amount);
  const stamp=new Date(expense.occurred_at);
  if(!Number.isFinite(amount)||amount<=0||Number.isNaN(stamp.getTime()))continue;
  const day=riyadhDayKey(stamp),date=dayIndex(day);
  if(date>anchor)continue;
  const mixed=combinedPayment||matches.length>1||type==="مصروفات متعددة"||
   /\+|(?:اكياس|اسفنج|بنزين|كهرباء|عشاء|رز للعمال|كراتين مويا|صيان[هه]|ايجار)/.test(note.replace(/اكياس\s*(?:فرشات|زبال[هه]|نفايات)/g,""));
  for(const {id} of matches){
   const purchases=grouped.get(id)??[];
   purchases.push({day,date,stamp:stamp.getTime(),amount:mixed?null:amount});
   grouped.set(id,purchases);
  }
 }
 return materials.flatMap(material=>{
  const purchases=grouped.get(material.id);
  if(!purchases?.length)return [];
  purchases.sort((a,b)=>b.stamp-a.stamp);
  const latest=purchases[0],distinct=[...new Set(purchases.map(p=>p.date))];
  const intervals=distinct.slice(0,7).slice(1).map((date,i)=>distinct[i]-date);
  const typicalDays=intervals.length>=2?Math.round(median(intervals)):null;
  const expectedDay=typicalDays===null?null:isoDay(latest.date+typicalDays);
  const individual=purchases.filter((p):p is Purchase&{amount:number}=>p.amount!==null);
  const recent=individual.filter(p=>p.date>=anchor-180);
  const recentPrices=recent.slice(0,5);
  const usual=recentPrices[0]?.amount;
  const repeats=recentPrices.filter(p=>p.amount===usual).length;
  const suggestedPrice=usual!==undefined&&repeats>=2&&repeats/recentPrices.length>=0.6?usual:null;
  const costs=individual.slice(0,8);
  const avgCost=costs.length?costs.reduce((total,p)=>total+p.amount,0)/costs.length:null;
  const total30Days=purchases.reduce((total,p)=>p.date>anchor-30?total+(p.amount??0):total,0);
  return [{
   id:material.id,name:material.name,latestDay:latest.day,latestCost:latest.amount,
   comparableDay:individual[0]?.day??null,comparableCost:individual[0]?.amount??null,
   purchases:purchases.length,individualPurchases:individual.length,typicalDays,expectedDay,
   daysRemaining:typicalDays===null?null:latest.date+typicalDays-anchor,
   suggestedPrice,avgCost,total30Days
  }];
 });
}
