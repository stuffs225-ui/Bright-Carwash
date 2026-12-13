import {workerText,type WorkerLocale} from "@/lib/workerI18n";
import {MetricCard} from "./MetricCard";

type Props={
 cars:number;
 cash:number;
 card:number;
 crew:number;
 locale?:WorkerLocale;
 carsLabel?:string;
 onCars?:()=>void;
 carsSelected?:boolean;
 onTotal?:()=>void;
 onCash?:()=>void;
 onCard?:()=>void;
 onCrew?:()=>void;
 cashDifference?:boolean;
 cardDifference?:boolean;
};

const numbers=new Intl.NumberFormat("en-US",{maximumFractionDigits:2});

export function CollectionSummary({
 cars,cash,card,crew,locale="ar",carsLabel,onCars,carsSelected,onTotal,
 onCash,onCard,onCrew,cashDifference=false,cardDifference=false,
}:Props){
 const money=(amount:number)=>numbers.format(amount)+(locale==="ar"?" ر.س":" SAR");
 return <div className="collection-summary space-y-2" data-testid="collection-summary">
  <style>{`.collection-summary-main>.metric-card:first-child .metric-value{font-size:clamp(1.65rem,6vw,2.25rem)}`}</style>
  <div className="collection-summary-main grid grid-cols-2 gap-2">
   <MetricCard label={carsLabel??workerText(locale,"days.cars")} value={numbers.format(cars)}
    tone="blue" onClick={onCars} pressed={carsSelected}/>
   <MetricCard label={workerText(locale,"days.collected")} value={money(cash+card)}
    tone="emerald" onClick={onTotal}/>
  </div>
  <div className="collection-summary-breakdown grid grid-cols-3 gap-2">
   <MetricCard label={cashDifference?"⚠ المحصّل نقدًا · يوجد فرق":workerText(locale,"days.cash")}
    value={money(cash)} tone={cashDifference?"red":"green"} onClick={onCash}/>
   <MetricCard label={cardDifference?"⚠ المحصّل عبر الشبكة · يوجد فرق":workerText(locale,"days.pos")}
    value={money(card)} tone={cardDifference?"red":"purple"} onClick={onCard}/>
   <MetricCard label={workerText(locale,"days.crew")} value={money(crew)} tone="amber" onClick={onCrew}/>
  </div>
 </div>;
}
