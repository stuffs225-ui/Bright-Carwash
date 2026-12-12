"use client";
import {Modal} from "./Modal";
import {confirmRegistration} from "@/lib/registrationConfirmation";
import {possibleDuplicateExpenses} from "@/lib/expenseDuplicate";
import {ExpenseCategoryDetail} from "./ExpenseCategoryDetail";
import {Droplets,Package,Wrench,Receipt,Plus} from "lucide-react";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {supabase} from "@/lib/supabaseClient";
import {fetchAllRows} from "@/lib/fetchAll";
import {AR_GREGORIAN_LOCALE,formatCurrency} from "@/lib/business";
import {showToast} from "@/lib/toast";
import type {Expense} from "@/lib/types";
import {canonicalExpenseType,EXPENSE_QUICK_CHOICES} from "@/lib/expenseCategories";
import {materialPurchaseInsights,quickMaterialId} from "@/lib/materialPurchaseInsights";
import {ArabicDateField} from "./ArabicDateField";
import {enqueue} from "@/lib/offlineQueue";
import {isNetworkError} from "@/lib/offlineSync";
import {riyadhDate,expenseEffectiveTimestamp,lateExpenseMonth} from "@/lib/expenseDates";
import {riyadhDayKey} from "@/lib/carwashCalendarDay";

const isWage=(type:string)=>/راتب|رواتب/.test(type);
const expenseDay=(timestamp:string)=>new Date(timestamp).toLocaleDateString("en-GB",{timeZone:"Asia/Riyadh"});
const monthKey=(stamp:string)=>riyadhDayKey(new Date(stamp)).slice(0,7);
type PaySource="cash"|"network"|"bank"|"other";
const TEMPLATE_KEY="carwash_expense_supplier_templates_v1";
type SupplierTemplate={supplier:string;category:string};
const RECEIPT_BUCKET="carwash-pos-evidence";
const receiptExtensions:Record<string,string>={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
const SOURCE_LABELS:{value:PaySource;label:string}[]=[
 {value:"cash",label:"كاش"},
 {value:"network",label:"شبكة"},
 {value:"bank",label:"تحويل"},
 {value:"other",label:"مصدر آخر"}
];

export function ExpensesTab(){
 const [expenseTypes,setExpenseTypes]=useState<{name:string;color:string}[]>([]);
 const [expenses,setExpenses]=useState<Expense[]>([]);
 const [selectedMonth,setSelectedMonth]=useState("");
 const [detailCategory,setDetailCategory]=useState<string|null>(null);
 const [expenseType,setExpenseType]=useState("");
 const [amount,setAmount]=useState("");
 const [autoMaterial,setAutoMaterial]=useState<ReturnType<typeof quickMaterialId>>();
 const [notes,setNotes]=useState("");
 const [expenseDate,setExpenseDate]=useState(riyadhDate);
 const [paymentSource,setPaymentSource]=useState<PaySource|"">("cash");
 const [supplier,setSupplier]=useState("");
 const [templates,setTemplates]=useState<SupplierTemplate[]>([]);
 const [receipt,setReceipt]=useState<File|null>(null);
 const receiptInput=useRef<HTMLInputElement>(null);
 const uploadedReceipt=useRef<{file:File;path:string}|null>(null);
 useEffect(()=>{
  try{
   const saved:unknown=JSON.parse(localStorage.getItem(TEMPLATE_KEY)||"[]");
   if(Array.isArray(saved))setTemplates(saved.filter(row=>row&&typeof row.supplier==="string"
    &&typeof row.category==="string").slice(0,12));
  }catch{}
 },[]);
 function rememberTemplates(next:SupplierTemplate[]){
  try{localStorage.setItem(TEMPLATE_KEY,JSON.stringify(next));setTemplates(next);}
  catch{showToast("تعذر حفظ القالب على هذا الجهاز.","error");}
 }
 function saveSupplierTemplate(){
  const name=supplier.trim();
  if(!name||!expenseType||isWage(expenseType))return;
  rememberTemplates([{supplier:name,category:expenseType},
   ...templates.filter(t=>t.supplier!==name||t.category!==expenseType)].slice(0,12));
 }
 function selectSupplierTemplate(template:SupplierTemplate){
  setExpenseType(template.category);setSupplier(template.supplier);
  setAmount("");setAutoMaterial(undefined);setPaymentSource("");setNotes("");setCustomLabel("");setShowOtherType(false);
 }
 const [customLabel,setCustomLabel]=useState("");
 const [showOtherType,setShowOtherType]=useState(false);
 const [submitting,setSubmitting]=useState(false);
 const submitLock=useRef(false);
 const [showExpenseForm,setShowExpenseForm]=useState(false);
 const [categoryFilter,setCategoryFilter]=useState("");
 const [loaded,setLoaded]=useState(false);
 const [editingId,setEditingId]=useState<string|null>(null);
 const [search,setSearch]=useState("");
 const [visibleCount,setVisibleCount]=useState(20);
 const loadTypes=useCallback(async()=>{
  const {data}=await supabase.from("expense_types").select("name,color").eq("active",true).order("sort_order");
  setExpenseTypes(data||[]);
 },[]);
 const loadExpenses=useCallback(async()=>{
  const data=await fetchAllRows<Expense>((from,to)=>
   supabase.from("expenses").select("*").is("deleted_at",null)
    .order("occurred_at",{ascending:false}).range(from,to));
  setExpenses(data);setLoaded(true);
 },[]);
 useEffect(()=>{
  void loadTypes();void loadExpenses();
  const changes=supabase.channel("expenses-simple-changes")
   .on("postgres_changes",{event:"*",schema:"public",table:"expenses"},()=>void loadExpenses())
   .subscribe();
  const onChange=()=>void loadExpenses();
  window.addEventListener("carwash:data-changed",onChange);
  return()=>{supabase.removeChannel(changes);window.removeEventListener("carwash:data-changed",onChange);};
 },[loadExpenses,loadTypes]);
 const summary=useMemo(()=>{
  const groups=new Map<string,{name:string;total:number;entries:Expense[];types:Record<string,number>}>();
  for(const exp of expenses){
   const month=monthKey(exp.occurred_at);
   let current=groups.get(month);
   if(!current){
    current={name:new Date(exp.occurred_at).toLocaleDateString(AR_GREGORIAN_LOCALE,{
     timeZone:"Asia/Riyadh",month:"long",year:"numeric"}),total:0,entries:[],types:{}};
    groups.set(month,current);
   }
   const type=canonicalExpenseType(exp.expense_type,exp.notes);
   current.total+=Number(exp.amount);
   current.types[type]=(current.types[type]||0)+Number(exp.amount);
   current.entries.push(exp);
  }
  return groups;
 },[expenses]);
 const months=useMemo(()=>[...summary.keys()].sort().reverse(),[summary]);
 const activeMonth=selectedMonth&&summary.has(selectedMonth)?selectedMonth:months[0]||"";
 const current=summary.get(activeMonth);
 const records=(current?.entries||[]).filter(e=>(!categoryFilter||canonicalExpenseType(e.expense_type,e.notes)===categoryFilter)&&(!search.trim()||[e.expense_type,e.notes||"",String(e.amount)].join(" ").toLowerCase().includes(search.trim().toLowerCase())));
 const insights=useMemo(()=>materialPurchaseInsights(expenses,expenseDate),[expenses,expenseDate]);
 const suggested=autoMaterial?insights.find(item=>item.id===autoMaterial)?.suggestedPrice:null;
 const comparison=expenseType&&canonicalExpenseType(expenseType)==="مواد استهلاكية"?insights.find(item=>item.id===quickMaterialId(notes)):undefined;
 const comparedAmount=Number(amount);const previousCost=comparison?.comparableCost??null;
 const costDelta=previousCost!==null&&Number.isFinite(comparedAmount)&&comparedAmount>0?Math.round((comparedAmount-previousCost)*100)/100:null;
 useEffect(()=>{
  if(autoMaterial)setAmount(suggested==null?"":String(suggested));
 },[autoMaterial,suggested]);
 const selectedQuick=EXPENSE_QUICK_CHOICES.find(q=>q.category===expenseType&&q.note===notes);
 function selectQuick(choice:typeof EXPENSE_QUICK_CHOICES[number]){
  setExpenseType(choice.category);
  setNotes(choice.note);
  setCustomLabel("");
  setShowOtherType(false);
  const material=quickMaterialId(choice.note);
  const suggestion=material?insights.find(item=>item.id===material)?.suggestedPrice:null;
  setAutoMaterial(material);setSupplier("");setAmount(suggestion==null?"":String(suggestion));setPaymentSource("");
 }
 function resetForm(){
  setShowExpenseForm(false);
  setExpenseType("");setAmount("");setAutoMaterial(undefined);setNotes("");setCustomLabel("");
  setExpenseDate(riyadhDate());setPaymentSource("cash");setShowOtherType(false);
  setSupplier("");setReceipt(null);uploadedReceipt.current=null;
  if(receiptInput.current)receiptInput.current.value="";
 }
 async function submit(e:React.FormEvent){
  e.preventDefault();
  if(submitLock.current)return;
  const value=Number(amount);
  if(!paymentSource){showToast("اختر طريقة دفع المصروف.","warning");return;}
  if(!expenseType){showToast("اختر المصروف.","warning");return;}
  if(isWage(expenseType)){
   showToast("الرواتب والدفعات من صفحة العمال والرواتب لمنع التكرار.","warning");return;
  }
  if(!Number.isFinite(value)||value<=0||Math.abs(Math.round(value*100)/100-value)>0.000001){
   showToast("أدخل مبلغًا صحيحًا.","warning");return;
  }
  if(lateExpenseMonth(expenseDate)&&notes.trim().length<5){
   showToast("لمصروف شهر سابق، اكتب السبب في تفاصيل المصروف.","warning");return;
  }
  if(canonicalExpenseType(expenseType)==="مصروفات أخرى"&&!customLabel.trim()&&!notes.trim()&&!supplier.trim()){
   showToast("اكتب وصف المصروف.","warning");return;
  }
  const fullNotes=canonicalExpenseType(expenseType)==="مصروفات أخرى"&&customLabel.trim()
   ?customLabel.trim()+(notes.trim()?" — "+notes.trim():""):notes.trim();
  const payload={
   expense_type:expenseType,amount:value,notes:[supplier.trim(),fullNotes].filter(Boolean).join(" — ")||null,
   occurred_at:expenseEffectiveTimestamp(expenseDate),
   client_recorded_at:new Date().toISOString(),
   salary_worker_id:null,salary_payment_source:null,
   payment_source:paymentSource,recognition_kind:"operating",
   client_mutation_id:crypto.randomUUID()
  };
  submitLock.current=true;setSubmitting(true);
  try{
   const source=SOURCE_LABELS.find(item=>item.value===paymentSource)?.label||paymentSource;
   const duplicates=possibleDuplicateExpenses(expenses,{expenseType,amount:value,date:expenseDate,notes:payload.notes||""});
   const rows:Parameters<typeof confirmRegistration>[0]["rows"]=[
    ["نوع المصروف",canonicalExpenseType(expenseType,fullNotes)],
    ["طريقة الدفع",source,paymentSource==="cash"?"cash":paymentSource==="network"?"card":undefined],
    ["تاريخ المصروف",expenseDate],
    ...(duplicates.length?[["تنبيه: مصروف مشابه",`${duplicates.length} عملية في اليوم نفسه بنفس الفئة والمبلغ. تحقق قبل الحفظ.`] as [string,string]]:[]),
    ...(supplier.trim()?[["المورد",supplier.trim()] as [string,string]]:[]),
    ...(fullNotes?[["التفاصيل",fullNotes] as [string,string]]:[]),
    ...(receipt?[["الإيصال","صورة مرفقة"] as [string,string]]:[])
   ];
   if(!await confirmRegistration({variant:"expense",dir:"rtl",title:"تأكيد تسجيل المصروف",totalLabel:"مبلغ المصروف",total:formatCurrency(value),rows,cancel:"رجوع للتعديل",accept:"تأكيد الحفظ"}))return;
   let receiptPath=uploadedReceipt.current?.file===receipt?uploadedReceipt.current.path:null;
   if(receipt&&!receiptPath){
    if(!navigator.onLine){showToast("اتصل بالإنترنت لرفع صورة الإيصال.","warning");return;}
    const extension=receiptExtensions[receipt.type];
    if(!extension||!receipt.size||receipt.size>4*1024*1024){
     showToast("اختر صورة JPEG أو PNG أو WebP حتى ٤ ميغابايت.","warning");return;
    }
    const path="expense/"+crypto.randomUUID()+"."+extension;
    const {error}=await supabase.storage.from(RECEIPT_BUCKET).upload(path,receipt,{contentType:receipt.type});
    if(error){showToast("تعذر رفع صورة الإيصال.","error");return;}
    uploadedReceipt.current={file:receipt,path};
    receiptPath=path;
   }
   const row=receiptPath?{...payload,receipt_path:receiptPath}:payload;
   if(!navigator.onLine){
    enqueue("expenses",row);
    showToast("حُفظ المصروف على الجهاز؛ سيُزامن تلقائيًا عند عودة الإنترنت.","warning");
    resetForm();return;
   }
   const {error}=await supabase.from("expenses").insert(row);
   if(error){
    if(isNetworkError(error)){
     enqueue("expenses",row);
     showToast("حُفظ المصروف على الجهاز وسيُزامن عند عودة الإنترنت.","warning");
     resetForm();return;
    }
    showToast("تعذر حفظ المصروف: "+error.message,"error");return;
   }
   showToast("تم تسجيل المصروف.");
   setSelectedMonth(expenseDate.slice(0,7));
   resetForm();
   window.dispatchEvent(new Event("carwash:data-changed"));
  }finally{submitLock.current=false;setSubmitting(false);}
 }
 async function removeExpense(exp:Expense){
  if(exp.crew_business_date||exp.salary_worker_id){
   showToast("هذا القيد مرتبط بالأجور؛ لا يُحذف من سجل المصروفات.","warning");return;
  }
  if(!confirm("إلغاء هذا المصروف؟ سيبقى أثر التعديل محفوظًا."))return;
  const {error}=await supabase.from("expenses")
   .update({deleted_at:new Date().toISOString()}).eq("id",exp.id);
  if(error){showToast("تعذر إلغاء المصروف: "+error.message,"error");return;}
  showToast("تم إلغاء المصروف.");setEditingId(null);void loadExpenses();
 }
 async function updateExpense(exp:Expense,patch:{expense_type:string;amount:number;notes:string}){
  if(exp.crew_business_date||exp.salary_worker_id||isWage(patch.expense_type)){
   showToast("القيود المرتبطة بالأجور تعدّل من حسابات العمال فقط.","warning");return;
  }
  if(!Number.isFinite(patch.amount)||patch.amount<=0||
    Math.abs(Math.round(patch.amount*100)/100-patch.amount)>0.000001){
   showToast("المبلغ غير صحيح.","warning");return;
  }
  const {error}=await supabase.from("expenses")
   .update({expense_type:patch.expense_type,amount:patch.amount,notes:patch.notes||null})
   .eq("id",exp.id);
  if(error){showToast("تعذر التعديل: "+error.message,"error");return;}
  setEditingId(null);showToast("تم تعديل المصروف.");void loadExpenses();
 }
 return <div className="space-y-3">
  <section className="card modern-section-head">
   <div><span className="txt-muted text-xs">إجمالي الفترة المختارة</span><strong className="modern-big-number" dir="ltr">{loaded?formatCurrency(current?.total||0):"—"}</strong></div>
   <button type="button" className="btn-primary modern-icon-button" onClick={()=>setShowExpenseForm(true)}><Plus size={18}/> إضافة مصروف</button>
  </section>
  {detailCategory&&activeMonth&&<ExpenseCategoryDetail key={detailCategory+activeMonth} category={detailCategory} initialMonth={activeMonth} expenses={expenses} onClose={()=>setDetailCategory(null)}/>}
  {showExpenseForm&&<Modal title="تسجيل مصروف" onClose={()=>{if(!submitting)setShowExpenseForm(false);}}>
   <form className="space-y-4" onSubmit={e=>void submit(e)}>
    <div>
     <p className="form-label">نوع المصروف</p>
     <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {EXPENSE_QUICK_CHOICES.map(q=><button type="button" key={q.name}
       className={selectedQuick===q?"btn-primary p-3":"btn-secondary p-3"}
       aria-pressed={selectedQuick===q}
       onClick={()=>selectQuick(q)}><ExpenseCategoryIcon name={q.name}/><span>{q.name}</span></button>)}
     </div>
    </div>
    {templates.length>0&&<div className="space-y-2">
     <p className="form-label">قوالب الموردين على هذا الجهاز</p>
     <div className="flex flex-wrap gap-2">
      {templates.map(t=><div key={JSON.stringify(t)} className="flex items-center gap-1">
       <button type="button" className="btn-secondary text-sm" onClick={()=>selectSupplierTemplate(t)}>
        {t.supplier} · {canonicalExpenseType(t.category)}</button>
       <button type="button" className="btn-secondary px-2" aria-label={"إزالة قالب "+t.supplier}
        onClick={()=>rememberTemplates(templates.filter(item=>item!==t))}>×</button>
      </div>)}
     </div>
    </div>}
    <details className="rounded-xl border p-3" style={{borderColor:"var(--border)"}}>
     <summary className="font-semibold cursor-pointer">فئة أخرى من القائمة</summary>
     <label className="form-label mt-3">الفئة
      <select value={expenseType} onChange={e=>{
       setExpenseType(e.target.value);setNotes("");setCustomLabel("");setSupplier("");setPaymentSource("");
       setAmount("");setAutoMaterial(undefined);setShowOtherType(true);
      }}>
       <option value="">اختر فئة</option>
       {expenseTypes.filter(x=>!isWage(x.name)).map(x=>
        <option key={x.name} value={x.name}>{x.name}</option>)}
      </select>
     </label>
    </details>
    {(canonicalExpenseType(expenseType)==="مصروفات أخرى"||showOtherType&&expenseType==="اخرى")&&
     <label className="form-label">وصف المصروف
      <input maxLength={120} value={customLabel} onChange={e=>setCustomLabel(e.target.value)}
       placeholder="مثلاً رسوم أو مشتريات أخرى"/>
     </label>}
    <label className="form-label">المبلغ (ر.س)
     <input type="number" inputMode="decimal" min=".01" step=".01" placeholder="0.00"
      required value={amount} onChange={e=>{setAutoMaterial(undefined);setAmount(e.target.value);}}/>
     {suggested!=null&&<span className="txt-muted text-xs">سعر مقترح من مشتريات سابقة · قابل للتعديل</span>}
     {previousCost!==null&&<span className="block rounded-lg border p-2 text-xs" data-testid="purchase-price-comparison" style={{borderColor:"var(--border)",background:"var(--surface-2)"}}>آخر مبلغ شراء منفرد: <strong dir="ltr">{formatCurrency(previousCost)}</strong> · {comparison?.comparableDay}{costDelta!==null&&<span className="block mt-1" style={{color:costDelta>0?"var(--expense)":"var(--text)"}}>الفرق: {costDelta>0?"+":""}{formatCurrency(costDelta)}</span>}<span className="block txt-muted">مقارنة مبلغ الفاتورة، وليست مقارنة سعر الوحدة؛ تحقق من تطابق الكمية.</span></span>}
    </label>
      <label className="form-label">طريقة دفع المصروف
       <select value={paymentSource} onChange={e=>setPaymentSource(e.target.value as PaySource|"")}>
        <option value="">اختر طريقة الدفع</option>
        {SOURCE_LABELS.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}
       </select>
      </label>
    <details className="rounded-xl border p-3" style={{borderColor:"var(--border)"}}>
     <summary className="font-semibold cursor-pointer">المورد وصورة الإيصال</summary>
     <label className="form-label mt-3">اسم المورد (اختياري)
      <input value={supplier} maxLength={100} onChange={e=>setSupplier(e.target.value)}/>
     </label>
     <button type="button" className="btn-secondary" disabled={!supplier.trim()||!expenseType||isWage(expenseType)}
      onClick={saveSupplierTemplate}>حفظ قالب المورد</button>
     <label className="form-label mt-3">صورة الإيصال (اختيارية)
      <input ref={receiptInput} type="file" accept="image/jpeg,image/png,image/webp"
       onChange={e=>{uploadedReceipt.current=null;setReceipt(e.currentTarget.files?.[0]||null);}}/>
     </label>
    </details>
    <details className="rounded-xl border p-3" style={{borderColor:"var(--border)"}}>
     <summary className="font-semibold cursor-pointer">التاريخ والملاحظات</summary>
     <div className="space-y-3 mt-3">
      <label className="form-label">تاريخ المصروف
       <ArabicDateField value={expenseDate} onChange={setExpenseDate}
        ariaLabel="تاريخ المصروف" max={riyadhDate()}/>
      </label>
      {lateExpenseMonth(expenseDate)&&<p className="txt-warning text-sm">
       هذا المصروف يخص شهرًا سابقًا؛ اكتب السبب أدناه.
      </p>}
      <label className="form-label">ملاحظات
       <input value={notes} maxLength={500} onChange={e=>setNotes(e.target.value)}
        placeholder="اختياري"/>
      </label>
     </div>
    </details>
    <button type="submit" className="btn-primary w-full py-3 text-lg"
     disabled={submitting||!expenseType||isWage(expenseType)}>
     {submitting?"جارٍ الحفظ...":"حفظ المصروف"}
    </button>
   </form>
  </Modal>}
  <section className="card space-y-3">
   <div className="flex flex-wrap items-center justify-between gap-2">
    <h2 className="section-title mb-0">مصروفات الشهر</h2>
    <select className="max-w-40" aria-label="شهر المصروفات"
     value={activeMonth} onChange={e=>{setSelectedMonth(e.target.value);setVisibleCount(20);}}>
     {months.length===0?<option value="">هذا الشهر</option>:months.map(k=>
      <option key={k} value={k}>{summary.get(k)?.name||k}</option>)}
    </select>
   </div>
   {!loaded?<p className="txt-muted">جارٍ تحميل المصروفات...</p>:<div className="grid grid-cols-2 gap-2">
    <div className="rounded-xl tone-red p-3">
     <span className="text-xs block">الإجمالي</span>
     <strong className="text-xl" dir="ltr">{formatCurrency(current?.total||0)}</strong>
    </div>
    <div className="rounded-xl tone-slate p-3">
     <span className="text-xs block">عدد المصروفات</span>
     <strong className="text-xl">{current?.entries.length||0}</strong>
    </div>
   </div>}
   <details className="rounded-xl border p-3" style={{borderColor:"var(--border)"}}>
    <summary className="expense-section-summary"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h4"/></svg><span>توزيع المصروفات حسب النوع<small>اضغط على النوع لعرض عملياته</small></span><span className="expense-chevron">⌄</span></summary>
    <div className="space-y-2 mt-3">
     {Object.entries(current?.types||{}).sort((a,b)=>b[1]-a[1]).map(([name,value])=>
      <button key={name} type="button" className="expense-type-row w-full text-start rounded-lg focus-visible:outline focus-visible:outline-2" data-testid="expense-category-row" aria-label={"تفاصيل "+name} onClick={()=>setDetailCategory(name)}>
       <span className="flex items-center justify-between gap-2"><span>{name}</span><span className="flex items-center gap-2"><strong dir="ltr">{formatCurrency(value)}</strong><span aria-hidden="true">‹</span></span></span>
       <span className="expense-type-track block"><span style={{width:Math.max(0,Math.min(100,(current?.total||0)>0?value/current!.total*100:0))+"%"}}/></span>
      </button>)}
     {!current&&<p className="txt-muted">لا توجد مصروفات لهذا الشهر.</p>}
    </div>
   </details>
   <details className="rounded-xl border p-3" style={{borderColor:"var(--border)"}}>
    <summary className="expense-section-summary"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M8 13l3 3 5-6"/></svg><span>سجل المصروفات<small>{current?.entries.length||0} عملية مسجلة</small></span><span className="expense-chevron">⌄</span></summary>
    <div className="space-y-3 mt-3">
     <select aria-label="فلترة نوع المصروف" value={categoryFilter} onChange={e=>{setCategoryFilter(e.target.value);setVisibleCount(20);}}><option value="">كل الفئات</option>{Object.keys(current?.types||{}).map(name=><option key={name}>{name}</option>)}</select>
     {(current?.entries.length||0)>0&&<input type="search" aria-label="البحث في المصروفات"
      placeholder="بحث عن مصروف..." value={search}
      onChange={e=>{setSearch(e.target.value);setVisibleCount(20);}}/>}
     {records.length===0?<p className="txt-muted">لا توجد مصروفات.</p>:
      records.slice(0,visibleCount).map((exp,index)=><div key={exp.id}>{(index===0||expenseDay(records[index-1].occurred_at)!==expenseDay(exp.occurred_at))&&<div className="modern-date-heading">{expenseDay(exp.occurred_at)}</div>}<ExpenseItem expense={exp}
       types={expenseTypes.filter(x=>!isWage(x.name)).map(x=>x.name)}
       editing={editingId===exp.id}
       onEdit={()=>setEditingId(exp.id)} onCancel={()=>setEditingId(null)}
       onSave={patch=>void updateExpense(exp,patch)}
       onDelete={()=>void removeExpense(exp)}/></div>)}
     {records.length>visibleCount&&<button type="button" className="btn-secondary w-full"
      onClick={()=>setVisibleCount(n=>n+20)}>عرض المزيد ({records.length-visibleCount})</button>}
    </div>
   </details>
  </section>
 </div>;
}

function ExpenseItem({expense,types,editing,onEdit,onCancel,onSave,onDelete}:{
 expense:Expense;types:string[];editing:boolean;onEdit:()=>void;onCancel:()=>void;
 onSave:(patch:{expense_type:string;amount:number;notes:string})=>void;onDelete:()=>void
}){
 const [type,setType]=useState(expense.expense_type);
 const [amount,setAmount]=useState(String(expense.amount));
 const [notes,setNotes]=useState(expense.notes||"");
 const locked=!!expense.crew_business_date||!!expense.salary_worker_id;
 const [receiptUrl,setReceiptUrl]=useState("");
 async function viewReceipt(){
  if(!expense.receipt_path)return;
  const {data,error}=await supabase.storage.from(RECEIPT_BUCKET).createSignedUrl(expense.receipt_path,120);
  if(error||!data?.signedUrl){showToast("تعذر عرض الإيصال.","error");return;}
  setReceiptUrl(data.signedUrl);
 }
 return <div className="expense-record-card space-y-2">
  {!editing?<div className="flex justify-between items-start gap-3">
   <div className="min-w-0">
    <strong className="modern-icon-button"><ExpenseCategoryIcon name={canonicalExpenseType(expense.expense_type,expense.notes)}/>{canonicalExpenseType(expense.expense_type,expense.notes)}</strong>
    <p className="txt-muted text-xs">{expenseDay(expense.occurred_at)}</p>
    {expense.notes&&<p className="txt-muted text-sm break-words">{expense.notes}</p>}
    {expense.receipt_path&&<button type="button" className="link-inline text-sm" onClick={()=>void viewReceipt()}>عرض الإيصال</button>}
    {receiptUrl&&<img src={receiptUrl} alt="إيصال المصروف" className="mt-2 max-h-52 rounded" referrerPolicy="no-referrer"/>}
   </div>
   <div className="text-end shrink-0">
    <strong className="txt-expense block" dir="ltr">{formatCurrency(expense.amount)}</strong>
    {locked?<span className="txt-muted text-xs">قيد أجور مرتبط</span>:
    <div className="flex gap-3 justify-end mt-1 text-xs">
     <button type="button" className="link-inline" onClick={onEdit}>تعديل</button>
     <button type="button" className="txt-danger" onClick={onDelete}>إلغاء</button>
    </div>}
   </div>
  </div>:<form className="space-y-3 p-3 rounded-xl"
   style={{background:"var(--surface-2)"}} onSubmit={e=>{
    e.preventDefault();onSave({expense_type:type,amount:Number(amount),notes});
   }}>
   <label className="form-label">فئة المصروف
    <select value={type} onChange={e=>setType(e.target.value)}>
     {(!types.includes(type)?[type,...types]:types).map(t=><option key={t} value={t}>{t}</option>)}
    </select>
   </label>
   <label className="form-label">المبلغ
    <input type="number" inputMode="decimal" min=".01" step=".01"
     value={amount} onChange={e=>setAmount(e.target.value)} required/>
   </label>
   <label className="form-label">ملاحظات
    <input value={notes} onChange={e=>setNotes(e.target.value)}/>
   </label>
   <div className="grid grid-cols-2 gap-2">
    <button type="submit" className="btn-primary">حفظ التعديل</button>
    <button type="button" className="btn-secondary" onClick={onCancel}>رجوع</button>
   </div>
  </form>}
 </div>;
}

function ExpenseCategoryIcon({name}:{name:string}){const Icon=/ماء|مياه|مويا|وايت/.test(name)?Droplets:/صيانة|إصلاح/.test(name)?Wrench:/مواد|صابون|شامبو/.test(name)?Package:Receipt;return <Icon size={17} aria-hidden="true" className="modern-category-icon"/>;}
