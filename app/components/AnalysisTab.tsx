"use client";

import {ExecutiveAnalytics,type DashboardSection} from "./ExecutiveAnalytics";
import {ReorderableTabs} from "./ReorderableTabs";
import {LayoutDashboard,ChartNoAxesCombined,Wallet,FileChartColumn} from "lucide-react";
import {revenueTrend,sparklinePath,previousDay} from "@/lib/revenueTrend";
import "@/lib/chartRegistry";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bar, Doughnut, Line } from "react-chartjs-2";
import { supabase } from "@/lib/supabaseClient";
import { fetchAllRows } from "@/lib/fetchAll";
import { describeError } from "@/lib/errors";
import { formatCurrency, toDateKey } from "@/lib/business";
import {registeredCrewWage,riyadhDayKey} from "@/lib/carwashCalendarDay";
import { showToast } from "@/lib/toast";
import { buildReportMarkdown, downloadMarkdown, exportReportToExcel, type ReportInput } from "@/lib/exportReport";
import { computeDiagnostics } from "@/lib/diagnostics";
import { loadPresets } from "@/lib/presets";
import type { Entry, EntryPreset, Expense } from "@/lib/types";
import { MetricCard, type Tone } from "./MetricCard";
import {CollectionSummary} from "./CollectionSummary";
import {AlertsTab} from "./AlertsTab";
import { Modal } from "./Modal";
import {canonicalExpenseType} from "@/lib/expenseCategories";
import {arabicDate} from "./ArabicDateField";
import {operatingResult,netProfitMarginPercent,displaySar,displayPercent,OPERATING_RESULT_NOTE} from "@/lib/financialPresentation";
import {ArabicDateField} from "./ArabicDateField";

const PALETTE = ["#648098", "#9382ad", "#438c76", "#ba7777", "#bd965f", "#57949e", "#b28199", "#7884a9", "#849b67", "#9f82a7"];
type HistoryRow<T> = T & { id:string;updated_at:string;deleted_at:string|null };
const ENTRY_COLUMNS="id,car_type,service_type,cash_paid,card_paid,gross,payment_method,notes,occurred_at,worker_name,discount_amount,list_price,business_date,updated_at,deleted_at";
const EXPENSE_COLUMNS="id,expense_type,amount,notes,occurred_at,crew_business_date,recognition_kind,updated_at,deleted_at";
function crewAccrual(entries:Entry[]){
 return entries.reduce((total,entry)=>total+registeredCrewWage(entry),0);
}
function mergeHistory<T>(previous:HistoryRow<T>[], changes:HistoryRow<T>[]):HistoryRow<T>[] {
  const merged=new Map(previous.map(row=>[row.id,row]));
  for(const row of changes){
    if(row.deleted_at)merged.delete(row.id);
    else merged.set(row.id,row);
  }
  return Array.from(merged.values());
}
function latestUpdate<T>(rows:HistoryRow<T>[], previous=0){
  return rows.reduce((latest,row)=>Math.max(latest,Date.parse(row.updated_at)||0),previous);
}

type DailyRow = { date: string; cars: number; cash: number; card: number; revenue: number; expenses: number; net: number };
type Granularity = "daily" | "weekly" | "monthly";

function toInputDate(date:Date){return riyadhDayKey(date);}

function breakdownToArray(obj: Record<string, number>) {
  return Object.entries(obj)
    .map(([label, value]) => ({ label, value: Number(value.toFixed(2)) }))
    .sort((a, b) => b.value - a.value);
}

function emptyDay(date: string): DailyRow {
  return { date, cars: 0, cash: 0, card: 0, revenue: 0, expenses: 0, net: 0 };
}

function bucketByGranularity(daily: DailyRow[], granularity: Granularity): DailyRow[] {
  if (granularity === "daily") return daily;
  const map = new Map<string, DailyRow>();
  daily.forEach((d) => {
    let key: string;
    if (granularity === "weekly") {
      const dt = new Date(`${d.date}T12:00:00Z`);
      const weekStart = new Date(dt);
      weekStart.setUTCDate(dt.getUTCDate()-dt.getUTCDay());
      key = weekStart.toISOString().slice(0,10);
    } else {
      key = d.date.slice(0, 7);
    }
    const row = map.get(key) || emptyDay(key);
    row.cars += d.cars;
    row.cash += d.cash;
    row.card += d.card;
    row.revenue += d.revenue;
    row.expenses += d.expenses;
    row.net += d.net;
    map.set(key, row);
  });
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function AnalysisTab({onOpenDay}:{onOpenDay?:(day:string)=>void}={}) {
  const [dashboardSection,setDashboardSection]=useState<DashboardSection>("overview");
  const [todayKey,setTodayKey]=useState(()=>riyadhDayKey(new Date()));
  const now = new Date(todayKey+"T12:00:00+03:00");
  useEffect(()=>{const update=()=>setTodayKey(riyadhDayKey(new Date()));const id=window.setInterval(update,15000);document.addEventListener("visibilitychange",update);return()=>{window.clearInterval(id);document.removeEventListener("visibilitychange",update);};},[]);
  const [startDate, setStartDate] = useState(riyadhDayKey(now).slice(0,7)+"-01");
  const [endDate, setEndDate] = useState(toInputDate(now));
  const [carTypeFilter, setCarTypeFilter] = useState("");
  const [serviceTypeFilter, setServiceTypeFilter] = useState("");
  const [carTypeOptions, setCarTypeOptions] = useState<string[]>([]);
  const [serviceTypeOptions, setServiceTypeOptions] = useState<string[]>([]);
  const [appliedFilter,setAppliedFilter]=useState({start:startDate,end:endDate,car:"",service:""});
  const refreshInFlight=useRef(false);
  const refreshAgain=useRef(false);
  const history=useRef<{entries:HistoryRow<Entry>[];expenses:HistoryRow<Expense>[];
    entriesAt:number;expensesAt:number}|null>(null);
  const needsFullRefresh=useRef(false);
  const [allEntries, setAllEntries] = useState<Entry[]>([]);
  const [allExpenses, setAllExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [historyReady,setHistoryReady]=useState(false);
  const [historyError,setHistoryError]=useState(false);
  const [updatedAt,setUpdatedAt]=useState<string|null>(null);
  const [showDaily, setShowDaily] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [kpiDetails, setKpiDetails] = useState<"cars"|"revenue"|"expenses"|"net"|"cash"|"card"|"avgTicket"|"avgCars"|null>(null);
  const [granularity, setGranularity] = useState<Granularity>("daily");
  const [activePeriod, setActivePeriod] = useState<"today" | "week" | "month" | "year" | null>(null);
  const [activePeriodDay,setActivePeriodDay]=useState<string|null>(null);
  const [activePeriodMonth,setActivePeriodMonth]=useState<string|null>(null);
  const [historyScope,setHistoryScope]=useState<"filtered"|"all"|null>(null);
  const [expandedEntry,setExpandedEntry]=useState<string|null>(null);
  const [presets, setPresets] = useState<EntryPreset[]>([]);

  // Fetch the complete history once, then reuse that in-memory snapshot for
  // every report and filter. The manager never waits for a second query when
  // switching tabs or date ranges. The first page supplies the exact row count.
  async function fetchHistory<T extends {id:string}>(table:"entries"|"expenses",columns:string):Promise<T[]>{
    const page=(from:number,to:number)=>supabase.from(table).select(columns)
      .is("deleted_at",null).order("occurred_at",{ascending:true}).order("id",{ascending:true}).range(from,to);
    try{
      const first=await supabase.from(table).select(columns,{count:"exact"})
        .is("deleted_at",null).order("occurred_at",{ascending:true}).order("id",{ascending:true}).range(0,999);
      if(first.error||first.count===null)throw first.error||Error("History count unavailable");
      const result=(first.data||[]) as unknown as T[];
      for(let offset=1000;offset<first.count;offset+=3000){
        const offsets=[offset,offset+1000,offset+2000].filter(n=>n<first.count!);
        const batch=await Promise.all(offsets.map(n=>page(n,n+999)));
        for(const part of batch){if(part.error)throw part.error;result.push(...((part.data||[]) as unknown as T[]));}
      }
      if(result.length!==first.count||new Set(result.map(row=>row.id)).size!==result.length)
        throw Error("History changed during pagination");
      return result;
    }catch{
      return fetchAllRows<T>(async(from,to)=>{
        const result=await page(from,to);
        return {data:(result.data||[]) as unknown as T[],error:result.error};
      });
    }
  }

  const loadHistory=useCallback(async(full=false)=>{
    if(full)needsFullRefresh.current=true;
    if(refreshInFlight.current){refreshAgain.current=true;return;}
    refreshInFlight.current=true;
    async function readChanges<T>(table:"entries"|"expenses",columns:string,watermark:number){
      if(!watermark)return fetchHistory<HistoryRow<T>>(table,columns);
      // Overlap the latest server timestamp to include rows committed during the previous read.
      const since=new Date(Math.max(0,watermark-30000)).toISOString();
      return fetchAllRows<HistoryRow<T>>(async(from,to)=>{
        const result=await supabase.from(table).select(columns).gte("updated_at",since)
          .order("updated_at").order("id").range(from,to);
        return {data:(result.data||[]) as unknown as HistoryRow<T>[],error:result.error};
      });
    }
    try{
      do{
        refreshAgain.current=false;
        const previous=needsFullRefresh.current?null:history.current;
        needsFullRefresh.current=false;
        try{
          const [entryChanges,expenseChanges]=await Promise.all([
            readChanges<Entry>("entries",ENTRY_COLUMNS,previous?.entriesAt||0),
            readChanges<Expense>("expenses",EXPENSE_COLUMNS,previous?.expensesAt||0)
          ]);
          const sameChanges=<T extends {id:string}>(old:HistoryRow<T>[],changes:HistoryRow<T>[])=>{const map=new Map(old.map(x=>[x.id,x]));return changes.every(x=>x.deleted_at?!map.has(x.id):JSON.stringify(map.get(x.id))===JSON.stringify(x));};
          const entries=previous&&sameChanges(previous.entries,entryChanges)?previous.entries:previous?mergeHistory(previous.entries,entryChanges):entryChanges;
          const expenses=previous&&sameChanges(previous.expenses,expenseChanges)?previous.expenses:previous?mergeHistory(previous.expenses,expenseChanges):expenseChanges;
          history.current={entries,expenses,entriesAt:latestUpdate(entryChanges,previous?.entriesAt),
            expensesAt:latestUpdate(expenseChanges,previous?.expensesAt)};
          setAllEntries(entries);setAllExpenses(expenses);setUpdatedAt(new Date().toISOString());
          setHistoryReady(true);setHistoryError(false);setLoading(false);
        }catch(err){
          setHistoryError(true);setLoading(false);
          if(previous||history.current)showToast("تعذر تحديث الأرقام المالية: "+describeError(err),"error");
        }
      }while(refreshAgain.current);
    }finally{refreshInFlight.current=false;}
  },[]);

  const {entries,expenses}=useMemo(()=>{
    const start=new Date(appliedFilter.start+"T00:00:00+03:00").getTime();
    const end=new Date(appliedFilter.end+"T23:59:59.999+03:00").getTime();
    const inRange=(row:{occurred_at:string})=>{const t=Date.parse(row.occurred_at);return t>=start&&t<=end;};
    return {
      entries:allEntries.filter(e=>inRange(e)&&(!appliedFilter.car||e.car_type===appliedFilter.car)&&(!appliedFilter.service||e.service_type===appliedFilter.service)),
      expenses:allExpenses.filter(inRange)
    };
  },[allEntries,allExpenses,appliedFilter]);

  useEffect(() => {
    void loadHistory();
    loadPresets().then(setPresets);

    supabase
      .from("car_types")
      .select("name")
      .eq("active", true)
      .order("sort_order")
      .then(({ data }) => setCarTypeOptions((data || []).map((c) => c.name)));
    supabase
      .from("service_types")
      .select("name")
      .eq("active", true)
      .order("sort_order")
      .then(({ data }) => setServiceTypeOptions((data || []).map((s) => s.name)));

    let refreshTimer:ReturnType<typeof setTimeout>|undefined;
    const scheduleRefresh=(full=false)=>{
      if(full)needsFullRefresh.current=true;
      if(refreshTimer!==undefined)clearTimeout(refreshTimer);
      refreshTimer=setTimeout(()=>{refreshTimer=undefined;void loadHistory();},250);
    };
    const afterChange=()=>scheduleRefresh();
    const channel = supabase
      .channel("analysis-history-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "entries" }, event=>scheduleRefresh(event.eventType==="DELETE"))
      .on("postgres_changes", { event: "*", schema: "public", table: "expenses" }, event=>scheduleRefresh(event.eventType==="DELETE"))
      .subscribe(status=>{if(status==="SUBSCRIBED"&&history.current)scheduleRefresh();});
    window.addEventListener("carwash:data-changed",afterChange);
    window.addEventListener("online",afterChange);
    return () => {
      if(refreshTimer!==undefined)clearTimeout(refreshTimer);
      window.removeEventListener("carwash:data-changed",afterChange);
      window.removeEventListener("online",afterChange);
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function runFilter(start = startDate, end = endDate, car = carTypeFilter, service = serviceTypeFilter) {
    setAppliedFilter({start,end,car,service});
  }

  function applyPreset(days: number) {
    const e=riyadhDayKey(new Date());
    const start=new Date(e+"T12:00:00Z");
    start.setUTCDate(start.getUTCDate()-days+1);
    const s=start.toISOString().slice(0,10);
    setStartDate(s);
    setEndDate(e);
    runFilter(s, e);
  }

  function applyCurrentMonth() {
    const e=riyadhDayKey(new Date());
    const s=e.slice(0,7)+"-01";
    setStartDate(s);
    setEndDate(e);
    runFilter(s, e);
  }

  function applyLastMonth() {
    const current=riyadhDayKey(new Date()).slice(0,7);
    const d=new Date(current+"-01T12:00:00Z");d.setUTCDate(0);
    const e=d.toISOString().slice(0,10);
    const s=e.slice(0,7)+"-01";
    setStartDate(s);
    setEndDate(e);
    runFilter(s, e);
  }

  function applyCurrentQuarter() {
    const e=riyadhDayKey(new Date());
    const y=Number(e.slice(0,4)),m=Number(e.slice(5,7));
    const s=y+"-"+String(Math.floor((m-1)/3)*3+1).padStart(2,"0")+"-01";
    setStartDate(s);
    setEndDate(e);
    runFilter(s, e);
  }

  function applyLastYear() {
    const y=Number(riyadhDayKey(new Date()).slice(0,4))-1;
    const s=y+"-01-01",e=y+"-12-31";
    setStartDate(s);
    setEndDate(e);
    runFilter(s, e);
  }

  // ---------------- نظرة سريعة (اليوم / الأسبوع / الشهر / السنة) — مستقلة عن الفلتر ----------------
  const quickGlance = useMemo(() => {
    const todayKey=riyadhDayKey(now);
    const todayStart = new Date(todayKey+"T00:00:00+03:00");
    const localNoon=new Date(todayKey+"T12:00:00Z");
    localNoon.setUTCDate(localNoon.getUTCDate()-localNoon.getUTCDay());
    const weekStart=new Date(localNoon.toISOString().slice(0,10)+"T00:00:00+03:00");
    const monthStart = new Date(todayKey.slice(0,7)+"-01T00:00:00+03:00");
    const yearStart = new Date(todayKey.slice(0,4)+"-01-01T00:00:00+03:00");

    function sumSince(since: Date) {
      let revenue = 0, cars = 0, expensesTotal = 0;
      allEntries.forEach((e) => {
        if (new Date(e.occurred_at) >= since) {
          revenue += Number(e.gross);
          cars += 1;
        }
      });
      allExpenses.forEach((x) => {
        if (new Date(x.occurred_at) >= since) expensesTotal += Number(x.amount);
      });
      return { revenue, cars, expenses: expensesTotal, net: revenue - expensesTotal, since };
    }

    return {
      today: sumSince(todayStart),
      week: sumSince(weekStart),
      month: sumSince(monthStart),
      year: sumSince(yearStart),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allEntries, allExpenses,todayKey]);

  const trendToday=riyadhDayKey(now);
  const trends=useMemo(()=>{
   const daily=new Map<string,number>();
   for(const entry of allEntries){const day=riyadhDayKey(new Date(entry.occurred_at));daily.set(day,(daily.get(day)||0)+Number(entry.gross));}
   const rows=Array.from(daily,([day,amount])=>({day,amount}));
   return {today:{...revenueTrend(rows,trendToday,trendToday),points:revenueTrend(rows,previousDay(trendToday,6),trendToday).points},week:revenueTrend(rows,riyadhDayKey(quickGlance.week.since),trendToday),month:revenueTrend(rows,riyadhDayKey(quickGlance.month.since),trendToday),year:revenueTrend(rows,riyadhDayKey(quickGlance.year.since),trendToday)};
  },[allEntries,quickGlance,trendToday]);
  type RevenueKey="today"|"week"|"month"|"year";
  const defaults:RevenueKey[]=["today","week","month","year"];
  const [revenueOrder,setRevenueOrder]=useState<RevenueKey[]>(defaults);
  const [hiddenRevenue,setHiddenRevenue]=useState<RevenueKey[]>([]);
  const [showRevenueSettings,setShowRevenueSettings]=useState(false);
  useEffect(()=>{try{const p=JSON.parse(localStorage.getItem("bright_revenue_layout_v1")||"null");if(Array.isArray(p?.order)&&p.order.length===4&&new Set(p.order).size===4&&p.order.every((x:RevenueKey)=>defaults.includes(x)))setRevenueOrder(p.order);if(Array.isArray(p?.hidden)){const h=defaults.filter(x=>p.hidden.includes(x));if(h.length<4)setHiddenRevenue(h);}}catch{}},[]);
  function saveLayout(order:RevenueKey[],hidden:RevenueKey[]){setRevenueOrder(order);setHiddenRevenue(hidden);try{localStorage.setItem("bright_revenue_layout_v1",JSON.stringify({order,hidden}));}catch{}}
  function moveRevenue(index:number,delta:number){const next=[...revenueOrder],to=index+delta;if(to<0||to>=next.length)return;[next[index],next[to]]=[next[to],next[index]];saveLayout(next,hiddenRevenue);}
  const roi = useMemo(() => {
    const yearly = netProfitMarginPercent(quickGlance.year.revenue,quickGlance.year.expenses);
    const monthly = netProfitMarginPercent(quickGlance.month.revenue,quickGlance.month.expenses);
    return { yearly, monthly };
  }, [quickGlance]);

  // ---------------- سجل شهري كامل منذ بداية التشغيل ----------------
  const monthlyHistory = useMemo(() => {
    const map = new Map<string, { month: string; cars: number; revenue: number; expenses: number }>();
    allEntries.forEach((e) => {
      const d = new Date(e.occurred_at);
      const key = riyadhDayKey(d).slice(0,7);
      const row = map.get(key) || { month: key, cars: 0, revenue: 0, expenses: 0 };
      row.cars += 1;
      row.revenue += Number(e.gross);
      map.set(key, row);
    });
    allExpenses.forEach((x) => {
      const d = new Date(x.occurred_at);
      const key = riyadhDayKey(d).slice(0,7);
      const row = map.get(key) || { month: key, cars: 0, revenue: 0, expenses: 0 };
      row.expenses += Number(x.amount);
      map.set(key, row);
    });
    return Array.from(map.values())
      .sort((a, b) => b.month.localeCompare(a.month))
      .map((r) => ({ ...r, net: r.revenue - r.expenses }));
  }, [allEntries, allExpenses]);

  const last12Months = useMemo(() => [...monthlyHistory].slice(0, 12).reverse(), [monthlyHistory]);

  // ---------------- تحليل الفترة المفلترة ----------------
  const analysis = useMemo(() => {
    const daily = new Map<string, DailyRow>();
    const carTypes: Record<string, number> = {};
    const serviceTypes: Record<string, number> = {};
    const expenseTypes: Record<string, number> = {};
    let cars = 0, revenue = 0, cash = 0, card = 0, expenseTotal = 0;

    entries.forEach((entry) => {
      const key = riyadhDayKey(entry.occurred_at);
      if (!daily.has(key)) daily.set(key, emptyDay(key));
      const row = daily.get(key)!;
      row.cars += 1;
      row.cash += Number(entry.cash_paid);
      row.card += Number(entry.card_paid);
      row.revenue += Number(entry.gross);
      cars += 1;
      cash += Number(entry.cash_paid);
      card += Number(entry.card_paid);
      revenue += Number(entry.gross);
      carTypes[entry.car_type] = (carTypes[entry.car_type] || 0) + Number(entry.gross);
      serviceTypes[entry.service_type] = (serviceTypes[entry.service_type] || 0) + Number(entry.gross);
    });

    expenses.forEach((exp) => {
      const key = riyadhDayKey(exp.occurred_at);
      if (!daily.has(key)) daily.set(key, emptyDay(key));
      const row = daily.get(key)!;
      row.expenses += Number(exp.amount);
      expenseTotal += Number(exp.amount);
      const category=canonicalExpenseType(exp.expense_type,exp.notes);
      expenseTypes[category]=(expenseTypes[category]||0)+Number(exp.amount);
    });

    daily.forEach((row) => (row.net = row.revenue - row.expenses));
    const dailyArray = Array.from(daily.values()).sort((a, b) => a.date.localeCompare(b.date));
    const activeDays = dailyArray.filter((d) => d.cars > 0).length;

    return {
      metrics: {
        cars,
        revenue,
        cash,
        card,
        expenses: expenseTotal,
        net: revenue - expenseTotal,
        avgTicket: cars ? revenue / cars : 0,
        avgCarsPerActiveDay: activeDays ? cars / activeDays : 0,
      },
      daily: dailyArray,
      carTypes: breakdownToArray(carTypes),
      serviceTypes: breakdownToArray(serviceTypes),
      expenseTypes: breakdownToArray(expenseTypes),
      paymentMethods: [
        { label: "كاش", value: Number(cash.toFixed(2)) },
        { label: "بطاقة", value: Number(card.toFixed(2)) },
      ],
    };
  }, [entries, expenses]);

  const bucketedTrend = useMemo(() => bucketByGranularity(analysis.daily, granularity), [analysis.daily, granularity]);

  const m = analysis.metrics;

  function buildReport(): ReportInput {
    return {
      startDate,
      endDate,
      daily: analysis.daily,
      carTypes: analysis.carTypes,
      serviceTypes: analysis.serviceTypes,
      expenseTypes: analysis.expenseTypes,
      metrics: {
        cars: m.cars,
        revenue: m.revenue,
        cash: m.cash,
        card: m.card,
        expenses: m.expenses,
        net: m.net,
        avgTicket: m.avgTicket,
      },
      diagnostics: computeDiagnostics(entries, expenses, presets, startDate, endDate),
    };
  }

  async function handleExportExcel() {
    await exportReportToExcel(`تقرير-${startDate}-الى-${endDate}`, buildReport());
  }

  function handleExportMarkdown() {
    downloadMarkdown(`تقرير-${startDate}-الى-${endDate}`, buildReportMarkdown(buildReport()));
  }

  function handleExportPdf() {
    window.print();
  }

  const periodLabels: Record<string, string> = { today: "اليوم", week: "هذا الأسبوع", month: "هذا الشهر", year: "هذي السنة" };
  const periodEntries = useMemo(() => {
    if(historyScope==="filtered")return entries;
    if(historyScope==="all")return allEntries;
    if (!activePeriod) return [];
    const since = quickGlance[activePeriod].since;
    return allEntries
      .filter((e) => new Date(e.occurred_at) >= since)
      .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  }, [activePeriod, quickGlance, allEntries,historyScope,entries]);

  const periodExpenses=useMemo(()=>{
   if(historyScope==="filtered")return expenses;
   if(historyScope==="all")return allExpenses;
   if(!activePeriod)return [];
   const since=quickGlance[activePeriod].since;
   return allExpenses.filter(e=>new Date(e.occurred_at)>=since);
  },[activePeriod,quickGlance,allExpenses,historyScope,expenses]);
  const periodDays=useMemo(()=>{
   const map=new Map<string,{date:string;cars:Entry[];expenses:Expense[];cash:number;card:number;revenue:number;spent:number}>();
   function day(date:string){
    let row=map.get(date);
    if(!row){row={date,cars:[],expenses:[],cash:0,card:0,revenue:0,spent:0};map.set(date,row);}
    return row;
   }
   for(const entry of periodEntries){
    const row=day(riyadhDayKey(new Date(entry.occurred_at)));
    row.cars.push(entry);row.cash+=Number(entry.cash_paid);
    row.card+=Number(entry.card_paid);row.revenue+=Number(entry.gross);
   }
   for(const expense of periodExpenses){
    const row=day(riyadhDayKey(new Date(expense.occurred_at)));
    row.expenses.push(expense);row.spent+=Number(expense.amount);
   }
   return [...map.values()].sort((a,b)=>b.date.localeCompare(a.date));
  },[periodEntries,periodExpenses]);
  const selectedDays=periodDays.filter(d=>activePeriodDay?d.date===activePeriodDay:activePeriodMonth?d.date.startsWith(activePeriodMonth):true);
  const monthlyGroups=Array.from(new Set(periodDays.map(d=>d.date.slice(0,7)))).map(month=>({month,days:periodDays.filter(d=>d.date.startsWith(month))}));
  const totalsFor=(days:typeof periodDays)=>days.reduce((s,d)=>({cars:s.cars+d.cars.length,cash:s.cash+d.cash,card:s.card+d.card,revenue:s.revenue+d.revenue,spent:s.spent+d.spent,crew:s.crew+crewAccrual(d.cars)}),{cars:0,cash:0,card:0,revenue:0,spent:0,crew:0});
  const monthName=(key:string)=>new Date(key+"-01T12:00:00+03:00").toLocaleDateString("ar-SA-u-ca-gregory-nu-latn",{month:"long",year:"numeric",timeZone:"Asia/Riyadh"});
  function closePeriod(){setActivePeriod(null);setActivePeriodDay(null);setActivePeriodMonth(null);setHistoryScope(null);setExpandedEntry(null);}
  function openDayHistory(date:string){setHistoryScope("all");setActivePeriodDay(date);setActivePeriodMonth(null);}
  function openMonthHistory(month:string){setHistoryScope("all");setActivePeriodMonth(month);setActivePeriodDay(null);}
  const periodSummary=(days:typeof periodDays,label:string)=>{
   const s=totalsFor(days);
   return <section className="rounded-xl border p-3 space-y-2" data-testid="period-summary"><h3 className="font-bold">{label}</h3><div className="period-overview"><span>إجمالي الإيرادات</span><strong dir="ltr">{formatCurrency(s.revenue)}</strong><small>{s.cars} سيارة · {days.length} يوم مسجل</small></div><div className="period-day-grid">
   <span>نقد<strong dir="ltr">{formatCurrency(s.cash)}</strong></span><span>شبكة<strong dir="ltr">{formatCurrency(s.card)}</strong></span><span>مستحقات الفريق<strong dir="ltr">{formatCurrency(s.crew)}</strong></span><span>المصروفات المسجلة<strong dir="ltr">{formatCurrency(s.spent)}</strong></span></div>
   <div className="period-day-foot"><span>النتيجة المالية المسجلة</span><strong>{operatingResult(s.revenue,s.spent).label} {displaySar(s.revenue-s.spent)}</strong></div></section>;
  };
  if(!historyReady||loading)return <section className="card text-center py-6" role="status"><p>{historyError?"تعذر تحميل الأرقام المالية.":"جارٍ تجهيز الأرقام المالية..."}</p>{!historyError&&<div className="modern-skeleton-grid" aria-hidden="true">{[1,2,3,4].map(n=><span key={n}/>)}</div>}{historyError&&<button type="button" className="btn-secondary mt-3" onClick={()=>{setLoading(true);setHistoryError(false);void loadHistory();}}>إعادة المحاولة</button>}</section>;
  return (
    <div className="space-y-4 dashboard-hub" dir="rtl">
      <ReorderableTabs<DashboardSection> items={[{id:"overview",label:"نظرة عامة",icon:<LayoutDashboard/>},{id:"performance",label:"الأداء والتحليلات",icon:<ChartNoAxesCombined/>},{id:"profitability",label:"الربحية والتكاليف",icon:<Wallet/>},{id:"reports",label:"التقارير والسجل",icon:<FileChartColumn/>}]} active={dashboardSection} onSelect={setDashboardSection} storageKey="bright_carwash_dashboard_tab_order_v1" label="أقسام اللوحة الرئيسية" className="carwash-inner-tabs crew-section-tabs dashboard-section-tabs no-print" testId="dashboard-section-tabs"/>
      {historyError&&<p className="txt-warning text-xs" role="status">تعذر التحديث؛ المعروض آخر بيانات ناجحة.</p>}
      {historyError&&<button className="btn-secondary" onClick={()=>void loadHistory()}>إعادة التحديث</button>}
      {dashboardSection==="overview"&&<div className="carwash-inner-panel space-y-4" data-testid="dashboard-overview">
      <div className="modern-section-head"><h2 className="section-title mb-0">الإيرادات</h2><button type="button" className="btn-secondary text-xs" aria-expanded={showRevenueSettings} onClick={()=>setShowRevenueSettings(v=>!v)}>تخصيص البطاقات</button></div>
      {showRevenueSettings&&<div className="card space-y-2">{revenueOrder.map((key,i)=><div key={key} className="flex items-center gap-2"><label className="flex-1"><input type="checkbox" checked={!hiddenRevenue.includes(key)} disabled={!hiddenRevenue.includes(key)&&hiddenRevenue.length===3} onChange={()=>saveLayout(revenueOrder,hiddenRevenue.includes(key)?hiddenRevenue.filter(x=>x!==key):[...hiddenRevenue,key])}/> {periodLabels[key]}</label><button type="button" className="btn-secondary" disabled={!i} onClick={()=>moveRevenue(i,-1)} aria-label={"تقديم "+periodLabels[key]}>↑</button><button type="button" className="btn-secondary" disabled={i===3} onClick={()=>moveRevenue(i,1)} aria-label={"تأخير "+periodLabels[key]}>↓</button></div>)}<button type="button" className="btn-secondary" onClick={()=>saveLayout(defaults,[])}>استعادة البطاقات</button></div>}
      <section className="revenue-grid modern-revenue-grid" aria-label="الإيرادات حسب الفترة">
       {revenueOrder.filter(key=>!hiddenRevenue.includes(key)).map(key=><QuickCard key={key} label={"إيرادات "+({today:"اليوم",week:"الأسبوع",month:"الشهر",year:"السنة"}[key])} net={quickGlance[key].revenue} sub={quickGlance[key].cars+" سيارة"} tone={({today:"blue",week:"emerald",month:"purple",year:"indigo"} as const)[key]} onClick={()=>setActivePeriod(key)} points={trends[key].points} change={trends[key].change} trendLabel={key==="today"?"آخر 7 أيام":"الفترة الحالية"}/>)}
      </section>

      <details className="card modern-disclosure"><summary className="expense-section-summary"><span>تنبيهات التشغيل والموازنات</span><span className="expense-chevron">⌄</span></summary><div className="mt-3"><AlertsTab isOwner/></div></details>
      </div>}
      {dashboardSection==="profitability"&&<div className="carwash-inner-panel space-y-3" data-testid="dashboard-margin">
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="metric-card tone-cyan">
          <span className="metric-label">هامش النتيجة المسجلة — سنوي</span>
          <strong dir="ltr" className={`metric-value ${roi.yearly!==null&&roi.yearly<0?"txt-expense":""}`}>{displayPercent(roi.yearly)}</strong>
          <span className="text-xs txt-muted mt-1">كم ريالًا يتبقى من كل 100 ريال إيراد بعد المصروفات المسجلة.</span>
        </div>
        <div className="metric-card tone-amber">
          <span className="metric-label">هامش النتيجة المسجلة — شهري</span>
          <strong dir="ltr" className={`metric-value ${roi.monthly!==null&&roi.monthly<0?"txt-expense":""}`}>{displayPercent(roi.monthly)}</strong>
          <span className="text-xs txt-muted mt-1">كم ريالًا يتبقى من كل 100 ريال إيراد بعد المصروفات المسجلة.</span>
        </div>
      </section>

      <details className="card text-sm"><summary className="font-bold cursor-pointer">ماذا يعني هامش النتيجة المسجلة؟</summary><p className="mt-2">إذا كانت الإيرادات 1,000 ريال والمصروفات المسجلة 700 ريال، فالنتيجة 300 ريال والهامش 30%. أي يتبقى 30 ريالًا من كل 100 ريال إيراد. الهامش السالب يعني أن المصروفات المسجلة تجاوزت الإيرادات. إذا لم توجد إيرادات فالنسبة غير متاحة.</p><p className="txt-muted mt-2">{OPERATING_RESULT_NOTE} هذا مؤشر للنتيجة المسجلة، وليس صافي ربح نهائيًا، ولا يغير النقد المحصل.</p></details>
      </div>}
      <ExecutiveAnalytics section={dashboardSection} entries={allEntries} expenses={allExpenses} today={trendToday} onOpenDay={onOpenDay}/>
      {dashboardSection==="reports"&&<div className="carwash-inner-panel space-y-4" data-testid="dashboard-reports">
      {/* فلاتر */}
      <section className="card no-print">
        <div className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-5">
          <div>
            <h2 className="section-title mb-1">تحليل البيانات</h2>
  
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 w-full xl:w-auto">
            <div>
              <label className="form-label">من تاريخ</label>
              <ArabicDateField value={startDate} onChange={setStartDate} ariaLabel="تاريخ البداية" />
            </div>
            <div>
              <label className="form-label">إلى تاريخ</label>
              <ArabicDateField value={endDate} onChange={setEndDate} ariaLabel="تاريخ النهاية" />
            </div>
            <button type="button" disabled={loading} className="btn-primary h-fit self-end" onClick={() => runFilter()}>تطبيق</button>
            <button type="button" className="btn-secondary h-fit self-end" onClick={applyCurrentMonth}>هذا الشهر</button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
          <div>
            <label className="form-label">نوع السيارة</label>
            <div className="select-wrapper">
              <select value={carTypeFilter} onChange={(e) => { setCarTypeFilter(e.target.value); runFilter(undefined, undefined, e.target.value, undefined); }}>
                <option value="">الكل</option>
                {carTypeOptions.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="form-label">نوع الخدمة</label>
            <div className="select-wrapper">
              <select value={serviceTypeFilter} onChange={(e) => { setServiceTypeFilter(e.target.value); runFilter(undefined, undefined, undefined, e.target.value); }}>
                <option value="">الكل</option>
                {serviceTypeOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mt-4">
          <button type="button" className="analysis-preset" onClick={() => applyPreset(1)}>اليوم</button>
          <button type="button" className="analysis-preset" onClick={()=>{const start=riyadhDayKey(quickGlance.week.since),end=riyadhDayKey(now);setStartDate(start);setEndDate(end);runFilter(start,end);}}>هذا الأسبوع</button>
          <button type="button" className="analysis-preset" onClick={()=>{const start=riyadhDayKey(quickGlance.year.since),end=riyadhDayKey(now);setStartDate(start);setEndDate(end);runFilter(start,end);}}>هذه السنة</button>
          <button type="button" className="analysis-preset" onClick={() => applyPreset(7)}>آخر 7 أيام</button>
          <button type="button" className="analysis-preset" onClick={() => applyPreset(30)}>آخر 30 يوم</button>
          <button type="button" className="analysis-preset" onClick={() => applyPreset(90)}>آخر 90 يوم</button>
          <button type="button" className="analysis-preset" onClick={applyLastMonth}>الشهر الماضي</button>
          <button type="button" className="analysis-preset" onClick={applyCurrentQuarter}>الربع الحالي</button>
          <button type="button" className="analysis-preset" onClick={applyLastYear}>السنة الماضية</button>
        </div>

        <div className="flex flex-wrap gap-2 mt-4">
          <button type="button" className="btn-secondary" onClick={handleExportExcel}>⬇ تصدير Excel</button>
          <button type="button" className="btn-secondary" onClick={handleExportMarkdown}>⬇ تصدير تقرير (Markdown)</button>
          <button type="button" className="btn-secondary" onClick={handleExportPdf}>🖨 طباعة / PDF</button>
        </div>
      </section>

      <div id="printable-report" className="space-y-6">
        <CollectionSummary cars={m.cars} cash={m.cash} card={m.card} crew={crewAccrual(entries)}
         onCars={()=>setKpiDetails("cars")} onTotal={()=>setKpiDetails("revenue")}
         onCash={()=>setKpiDetails("cash")} onCard={()=>setKpiDetails("card")}/>
        <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <MetricCard label="المصروفات" value={formatCurrency(m.expenses)} tone="red" onClick={()=>setKpiDetails("expenses")} hint="تفاصيل المصروفات" />
          <MetricCard label="النتيجة المالية المسجلة" value={`${operatingResult(m.revenue,m.expenses).label} ${displaySar(m.net)}`} tone={m.net<0?"red":"indigo"} onClick={()=>setKpiDetails("net")} hint="تفاصيل الإيرادات والمصروفات" />
          <MetricCard label="متوسط الإيراد للسيارة" value={formatCurrency(m.avgTicket)} tone="amber" onClick={()=>setKpiDetails("avgTicket")} hint="حساب المتوسط ومصدره" />
          <MetricCard label="متوسط السيارات / يوم عمل" value={m.avgCarsPerActiveDay.toFixed(2)} tone="slate" onClick={()=>setKpiDetails("avgCars")} hint="تفاصيل أيام العمل" />
        </section>

        <section className="card">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <h3 className="subsection-title mb-0">اتجاه الأداء</h3>
            <div className="flex gap-2 no-print">
              {(["daily", "weekly", "monthly"] as Granularity[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  className={granularity === g ? "btn-primary" : "btn-secondary"}
                  onClick={() => setGranularity(g)}
                >
                  {g === "daily" ? "يومي" : g === "weekly" ? "أسبوعي" : "شهري"}
                </button>
              ))}
            </div>
          </div>
          <div className="chart-box chart-box-lg">
            <Line
              data={{
                labels: bucketedTrend.map((d) => d.date),
                datasets: [
                  { label: "الإيرادات", data: bucketedTrend.map((d) => d.revenue), borderColor: "#059669", backgroundColor: "rgba(5,150,105,.12)", tension: 0.32, borderWidth: 2.5, pointRadius: 2, pointHoverRadius: 5, pointBackgroundColor: "#fff", pointBorderWidth: 2 },
                  { label: "المصروفات", data: bucketedTrend.map((d) => d.expenses), borderColor: "#dc2626", backgroundColor: "rgba(220,38,38,.10)", tension: 0.32, borderWidth: 2.5, pointRadius: 2, pointHoverRadius: 5, pointBackgroundColor: "#fff", pointBorderWidth: 2 },
                  { label: "النتيجة المالية المسجلة", data: bucketedTrend.map((d) => d.net), borderColor: "#2563eb", backgroundColor: "rgba(37,99,235,.10)", tension: 0.32, borderWidth: 2.5, pointRadius: 2, pointHoverRadius: 5, pointBackgroundColor: "#fff", pointBorderWidth: 2 },
                ],
              }}
              options={{ responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, plugins: { legend: { position: "bottom", labels:{usePointStyle:true,boxWidth:8,padding:16,font:{size:11}} },tooltip:{padding:12,cornerRadius:10} },scales:{x:{grid:{display:false},ticks:{maxTicksLimit:6,font:{size:10}}},y:{border:{display:false},grid:{color:"rgba(148,163,184,.18)"},ticks:{maxTicksLimit:6,font:{size:10}}}} }}
            />
          </div>
        </section>

        <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="card">
            <h3 className="subsection-title">الإيراد حسب نوع السيارة</h3>
            <div className="chart-box"><BreakdownBar rows={analysis.carTypes} color="#2563eb" /></div>
          </div>
          <div className="card">
            <h3 className="subsection-title">الإيراد حسب نوع الخدمة</h3>
            <div className="chart-box"><BreakdownBar rows={analysis.serviceTypes} color="#7c3aed" /></div>
          </div>
          <div className="card">
            <h3 className="subsection-title">طريقة الدفع</h3>
            <div className="chart-box"><BreakdownDoughnut rows={analysis.paymentMethods} /></div>
          </div>
          <div className="card">
            <h3 className="subsection-title">المصروفات حسب النوع</h3>
            <div className="chart-box"><BreakdownDoughnut rows={analysis.expenseTypes} /></div>
          </div>
        </section>

        <section className="card overflow-hidden p-0">
          <button type="button" className={`accordion-button no-print ${showDaily ? "active" : ""}`} onClick={() => setShowDaily((v) => !v)}>
            <span>التفاصيل اليومية</span>
            <span>⌄</span>
          </button>
          <div className="accordion-content" style={{ maxHeight: showDaily ? "5000px" : undefined }}>
            <div className="p-4 overflow-x-auto">
              <table className="app-table">
                <thead>
                  <tr><th>التاريخ</th><th>السيارات</th><th>كاش</th><th>بطاقة</th><th>الإيراد</th><th>المصروفات</th><th>النتيجة المسجلة</th></tr>
                </thead>
                <tbody>
                  {analysis.daily.length === 0 ? (
                    <tr><td colSpan={7} className="text-center txt-muted py-5">لا توجد بيانات في الفترة المحددة.</td></tr>
                  ) : (
                    [...analysis.daily].reverse().map((d) => (
                      <tr key={d.date}>
                        <td data-label="التاريخ"><button type="button" className="btn-secondary" onClick={()=>openDayHistory(d.date)}>{arabicDate(d.date)} ‹</button></td>
                        <td data-label="السيارات">{d.cars}</td>
                        <td data-label="كاش">{formatCurrency(d.cash)}</td>
                        <td data-label="بطاقة">{formatCurrency(d.card)}</td>
                        <td data-label="الإيراد" className="txt-cash">{formatCurrency(d.revenue)}</td>
                        <td data-label="المصروفات" className="txt-expense">{formatCurrency(d.expenses)}</td>
                        <td data-label="النتيجة المسجلة" className={`txt-net ${d.net < 0 ? "is-negative" : ""}`}>{operatingResult(d.revenue,d.expenses).label+" "+displaySar(d.net)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      {/* السجل الشهري الكامل منذ بداية التشغيل — مستقل عن الفلتر */}
      <section className="card overflow-hidden p-0 no-print">
        <button type="button" className={`accordion-button ${showHistory ? "active" : ""}`} onClick={() => setShowHistory((v) => !v)}>
          <span>السجل الشهري الكامل (منذ البداية)</span>
          <span>⌄</span>
        </button>
        <div className="accordion-content" style={{ maxHeight: showHistory ? "6000px" : undefined }}>
          <div className="p-4">
            <div className="chart-box chart-box-lg mb-6">
              <Bar
                data={{
                  labels: last12Months.map((r) => r.month),
                  datasets: [
                    { label: "الإيرادات", data: last12Months.map((r) => r.revenue), backgroundColor: "#059669" },
                    { label: "المصروفات", data: last12Months.map((r) => r.expenses), backgroundColor: "#dc2626" },
                    { label: "النتيجة المسجلة", data: last12Months.map((r) => r.net), backgroundColor: "#2563eb" },
                  ],
                }}
                options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position:"bottom",labels:{usePointStyle:true,boxWidth:8} },tooltip:{padding:12,cornerRadius:10} }, scales: { x:{grid:{display:false},ticks:{font:{size:11}}}, y: { beginAtZero: true,border:{display:false},grid:{color:"rgba(148,163,184,.18)"},ticks:{maxTicksLimit:5} } } }}
              />
            </div>
            <div className="overflow-x-auto">
              <table className="app-table">
                <thead>
                  <tr><th>الشهر</th><th>السيارات</th><th>الإيراد</th><th>المصروفات</th><th>النتيجة المسجلة</th></tr>
                </thead>
                <tbody>
                  {monthlyHistory.map((r) => (
                    <tr key={r.month}>
                      <td data-label="الشهر"><button type="button" className="btn-secondary" onClick={()=>openMonthHistory(r.month)}>{monthName(r.month)} ‹</button></td>
                      <td data-label="السيارات">{r.cars}</td>
                      <td data-label="الإيراد" className="txt-cash">{formatCurrency(r.revenue)}</td>
                      <td data-label="المصروفات" className="txt-expense">{formatCurrency(r.expenses)}</td>
                      <td data-label="النتيجة المسجلة" className={`txt-net ${r.net < 0 ? "is-negative" : ""}`}>{operatingResult(r.revenue,r.expenses).label+" "+displaySar(r.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      </div>}
      {kpiDetails && (
        <Modal title={({
          cars:"تفاصيل عدد السيارات",revenue:"تفاصيل إجمالي التحصيل",expenses:"تفاصيل المصروفات",
          net:"تفاصيل النتيجة المالية المسجلة",cash:"تفاصيل التحصيل النقدي",card:"تفاصيل الشبكة",
          avgTicket:"متوسط الفاتورة",avgCars:"متوسط السيارات لكل يوم عمل"
        } as const)[kpiDetails]} onClose={()=>setKpiDetails(null)}>
          <p className="font-bold mb-3">
            {kpiDetails==="net"
              ? `الإيراد ${formatCurrency(m.revenue)} − المصروفات ${formatCurrency(m.expenses)} = ${formatCurrency(m.net)}`
              :kpiDetails==="avgTicket"
                ? `${formatCurrency(m.revenue)} ÷ ${m.cars} سيارة = ${formatCurrency(m.avgTicket)}`
                :kpiDetails==="avgCars"
                  ? `${m.cars} سيارة ÷ أيام العمل الفعلية = ${m.avgCarsPerActiveDay.toFixed(2)}`
                  :kpiDetails==="expenses"?formatCurrency(m.expenses)
                    :kpiDetails==="cash"?formatCurrency(m.cash)
                      :kpiDetails==="card"?formatCurrency(m.card)
                        :kpiDetails==="revenue"?formatCurrency(m.revenue):`${m.cars} سيارة`}
          </p>
          {(kpiDetails==="expenses"||kpiDetails==="net") && <>
            <h4 className="font-semibold mb-2">تفاصيل المصروفات</h4>
            <div className="space-y-2 mb-4">{expenses.length===0?<p className="txt-muted">لا توجد مصروفات.</p>:
              expenses.map((e,i)=><div key={e.id||i} className="border-b py-2 flex justify-between gap-2">
                <span>{new Date(e.occurred_at).toLocaleDateString("en-GB",{timeZone:"Asia/Riyadh"})} · {e.expense_type} · {e.notes||"—"}</span>
                <strong>{formatCurrency(e.amount)}</strong>
              </div>)}</div>
          </>}
          {kpiDetails!=="expenses" && <>
            <h4 className="font-semibold mb-2">تفاصيل السيارات والتحصيل</h4>
            <div className="space-y-2">{entries.filter(e=>
              kpiDetails==="cash"?Number(e.cash_paid)>0:
              kpiDetails==="card"?Number(e.card_paid)>0:true
            ).map((e,i)=><div key={e.id} className="border-b py-2">
              <div className="flex justify-between gap-2">
                <span>#{i+1} · {e.car_type} · {e.service_type}</span>
                <strong>{formatCurrency(kpiDetails==="cash"?e.cash_paid:kpiDetails==="card"?e.card_paid:e.gross)}</strong>
              </div>
              <p className="txt-muted text-sm">{new Date(e.occurred_at).toLocaleString("en-GB",{timeZone:"Asia/Riyadh"})} · كاش {formatCurrency(e.cash_paid)} · شبكة {formatCurrency(e.card_paid)} · خصم {formatCurrency(e.discount_amount||0)}</p>
            </div>)}</div>
          </>}
        </Modal>
      )}

      {(activePeriod||historyScope) && (
       <Modal title={activePeriodDay?arabicDate(activePeriodDay):activePeriodMonth?monthName(activePeriodMonth):activePeriod?`تفاصيل ${periodLabels[activePeriod]} — الإيرادات والمصروفات`:"تفاصيل الفترة"} onClose={closePeriod}>
        {!activePeriodDay?<div className="space-y-2">
         {activePeriodMonth&&activePeriod==="year"&&<button type="button" className="btn-secondary" onClick={()=>setActivePeriodMonth(null)}>الرجوع إلى الشهور</button>}
         {periodSummary(selectedDays,activePeriodMonth?"ملخص الشهر":activePeriod==="year"?"ملخص السنة":activePeriod==="week"?"ملخص الأسبوع":activePeriod==="month"?"ملخص الشهر":"ملخص اليوم")}
         {selectedDays.length===0?<p className="txt-muted">لا توجد عمليات في هذه الفترة.</p>:activePeriod==="year"&&!activePeriodMonth?monthlyGroups.map(group=>{const s=totalsFor(group.days);return <button key={group.month} type="button" className="period-day-card" onClick={()=>setActivePeriodMonth(group.month)}><span className="period-day-head"><span><strong>{monthName(group.month)}</strong><small>{s.cars} سيارة</small></span><strong dir="ltr">{formatCurrency(s.revenue)}</strong></span><span className="period-day-grid"><span>نقد<strong>{formatCurrency(s.cash)}</strong></span><span>شبكة<strong>{formatCurrency(s.card)}</strong></span><span>المصروفات<strong>{formatCurrency(s.spent)}</strong></span><span>مستحقات الفريق<strong>{formatCurrency(s.crew)}</strong></span></span><span>عرض أيام الشهر ‹</span></button>;}):
          selectedDays.map(day=><button key={day.date} type="button"
           className="period-day-card"
           onClick={()=>{setActivePeriodDay(day.date);setExpandedEntry(null);}}>
           <span className="period-day-head"><span><strong>{arabicDate(day.date)}</strong><small>{day.cars.length} سيارة</small></span><strong className="period-day-revenue" dir="ltr">{formatCurrency(day.cash+day.card)}</strong></span>
           <span className="period-day-grid">
            <span>نقد<strong dir="ltr">{formatCurrency(day.cash)}</strong></span>
            <span>شبكة<strong dir="ltr">{formatCurrency(day.card)}</strong></span>
            <span>مستحقات الفريق<strong dir="ltr">{formatCurrency(crewAccrual(day.cars))}</strong></span>
            <span>المصروفات<strong dir="ltr">{formatCurrency(day.spent)}</strong></span>
           </span>
           <span className="period-day-foot"><span>{operatingResult(day.revenue,day.spent).label} <bdi>{displaySar(day.revenue-day.spent)}</bdi></span><span>عرض العمليات ‹</span></span>
          </button>)}
        </div>:
        <div className="space-y-3">
         <button type="button" className="btn-secondary"
          onClick={()=>{if(historyScope&&!activePeriod&&!activePeriodMonth){closePeriod();return;}setActivePeriodDay(null);setExpandedEntry(null);}}>{historyScope&&!activePeriod&&!activePeriodMonth?"الرجوع إلى التحليلات":"الرجوع إلى أيام الفترة"}</button>
         {periodSummary(selectedDays,"ملخص اليوم")}
         {onOpenDay&&<button type="button" className="btn-primary w-full" onClick={()=>{const date=activePeriodDay;closePeriod();onOpenDay(date);}}>فتح اليومية وإدارة السيارات</button>}
         <h3 className="subsection-title">السيارات المسجلة</h3>
         {(periodDays.find(d=>d.date===activePeriodDay)?.cars||[]).map(entry=>
          <details key={entry.id} className="rounded-xl border p-3" style={{borderColor:"var(--border)"}}>
           <summary className="cursor-pointer flex justify-between gap-2 font-bold">
            <span>{entry.car_type} — {entry.service_type}</span>
            <span>{formatCurrency(entry.gross)}</span>
           </summary>
           <p className="txt-muted text-sm mt-2">الوقت: {new Date(entry.occurred_at).toLocaleTimeString("ar-SA-u-nu-latn",{timeZone:"Asia/Riyadh",hour:"2-digit",minute:"2-digit"})}</p>
           <p className="txt-muted text-sm">{[Number(entry.cash_paid)>0&&"نقد "+formatCurrency(entry.cash_paid),Number(entry.card_paid)>0&&"شبكة "+formatCurrency(entry.card_paid),Number(entry.discount_amount||0)>0&&"خصم "+formatCurrency(Number(entry.discount_amount))].filter(Boolean).join(" · ")}</p>
           <p className="txt-muted text-xs mt-2">المرجع: {entry.id} {entry.notes?" — "+entry.notes:""}</p>
           {onOpenDay&&<button type="button" className="btn-secondary mt-2" onClick={()=>{const date=activePeriodDay;closePeriod();onOpenDay(date);}}>فتح اليومية لتعديل السيارة</button>}
          </details>)}
          <p className="font-semibold mt-3">المصروفات الأصلية</p>
          {(periodDays.find(d=>d.date===activePeriodDay)?.expenses||[]).map(expense=>
           <details key={expense.id} className="rounded-xl border p-3" style={{borderColor:"var(--border)"}}>
            <summary className="cursor-pointer flex justify-between gap-2 font-bold">
             <span>{canonicalExpenseType(expense.expense_type,expense.notes)}</span>
             <span>{formatCurrency(expense.amount)}</span>
            </summary>
            <p className="txt-muted text-sm mt-2">{new Date(expense.occurred_at).toLocaleString("ar-SA-u-nu-latn",{timeZone:"Asia/Riyadh"})}</p>
            <p className="txt-muted text-sm">الفئة الأصلية: {expense.expense_type} · الملاحظة: {expense.notes||"—"}</p>
            <p className="txt-muted text-xs">المرجع: {expense.id}</p>
           </details>)}
        </div>}
       </Modal>
      )}
    </div>
  );
}

function QuickCard({
 label,net,sub,tone,onClick,result=false,points=[],change=null,trendLabel=""
}:{
 label:string;net:number;sub:string;tone:Tone;onClick:()=>void;result?:boolean;points?:number[];change?:number|null;trendLabel?:string
}){
 const status=operatingResult(net,0);
 return <button type="button" onClick={onClick}
  aria-label={`${label}: ${result?status.label+" ":""}${displaySar(net)}. ${sub}`}
  className={`metric-card revenue-card tone-${tone} w-full`}>
  <span className="revenue-card-head"><span className="metric-label">{label}</span><span aria-hidden="true">‹</span></span>
  <strong dir="ltr" className={`metric-value ${net<0?"txt-expense":""}`}>
   {result?status.label+" ":""}{displaySar(net)}
  </strong>
  {points.length>1&&<svg className="modern-sparkline" viewBox="0 0 120 38" preserveAspectRatio="none" role="img" aria-label={trendLabel}><path d={sparklinePath(points)} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round"/></svg>}
  {change!==null&&<span className="modern-comparison">{change>0?"+":""}{change.toFixed(1)}% مقابل مدة سابقة مساوية بالأيام (اليوم حتى الآن)</span>}
  <span className="revenue-card-foot"><span>{sub}</span><span>التفاصيل</span></span>
 </button>;
}

function BreakdownBar({ rows, color }: { rows: { label: string; value: number }[]; color: string }) {
  return (
    <Bar
      data={{ labels: rows.map((r) => r.label), datasets: [{ label: "القيمة", data: rows.map((r) => r.value), backgroundColor: color, borderColor: color, borderWidth: 0, borderRadius: 7, maxBarThickness: 38 }] }}
      options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position:"bottom",labels:{usePointStyle:true,boxWidth:8} },tooltip:{padding:12,cornerRadius:10} }, scales: { x:{grid:{display:false},ticks:{font:{size:11}}}, y: { beginAtZero: true,border:{display:false},grid:{color:"rgba(148,163,184,.18)"},ticks:{maxTicksLimit:5} } } }}
    />
  );
}

function BreakdownDoughnut({ rows }: { rows: { label: string; value: number }[] }) {
  return (
    <Doughnut
      data={{
        labels: rows.map((r) => r.label),
        datasets: [{ data: rows.map((r) => r.value), backgroundColor: rows.map((_, i) => PALETTE[i % PALETTE.length]), borderColor: "#fff", borderWidth: 3, borderRadius: 6, spacing: 2 }],
      }}
      options={{ responsive: true, maintainAspectRatio: false, cutout:"70%", plugins: { legend: { position: "bottom", labels:{usePointStyle:true,boxWidth:8,padding:14,font:{size:11}} },tooltip:{padding:12,cornerRadius:10} } }}
    />
  );
}
