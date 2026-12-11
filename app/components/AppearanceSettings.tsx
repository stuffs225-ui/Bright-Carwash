"use client";
import {useEffect,useState} from "react";
const KEY="bright_modern_appearance_v1";
type Preferences={scale:"normal"|"large";density:"normal"|"compact";accent:"slate"|"teal"};
const defaults:Preferences={scale:"normal",density:"normal",accent:"slate"};
function load():Preferences{try{const p=JSON.parse(localStorage.getItem(KEY)||"null");return {scale:p?.scale==="large"?"large":"normal",density:p?.density==="compact"?"compact":"normal",accent:p?.accent==="teal"?"teal":"slate"};}catch{return defaults;}}
function apply(p:Preferences){const root=document.documentElement;root.dataset.brightScale=p.scale;root.dataset.brightDensity=p.density;root.dataset.brightAccent=p.accent;}
export function AppearanceInitializer(){useEffect(()=>apply(load()),[]);return null;}
export function AppearanceSettings(){
 const [p,setP]=useState<Preferences>(defaults),[notice,setNotice]=useState("");
 useEffect(()=>setP(load()),[]);
 function update(next:Preferences){setP(next);apply(next);try{localStorage.setItem(KEY,JSON.stringify(next));setNotice("تم الحفظ على هذا الجهاز.");}catch{setNotice("تعذر حفظ التفضيل على الجهاز.");}}
 function resetOrder(){if(!confirm("إعادة ترتيب التبويبات إلى الوضع الأصلي على هذا الجهاز؟"))return;try{const keys=Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter((k):k is string=>!!k&&(/^bright_carwash_main_tab_order_v1:/.test(k)||["bright_carwash_workers_tab_order_v1","bright_carwash_expenses_tab_order_v1","bright_carwash_settlement_tab_order_v1"].includes(k)));keys.forEach(k=>localStorage.removeItem(k));window.dispatchEvent(new Event("carwash:reset-tab-order"));setNotice("تمت استعادة الترتيب الافتراضي.");}catch{setNotice("تعذر استعادة الترتيب.");}}
 return <div className="space-y-3"><div className="grid grid-cols-1 sm:grid-cols-3 gap-2"><label className="form-label">حجم الخط<select value={p.scale} onChange={e=>update({...p,scale:e.target.value as Preferences["scale"]})}><option value="normal">عادي</option><option value="large">أكبر</option></select></label><label className="form-label">كثافة العرض<select value={p.density} onChange={e=>update({...p,density:e.target.value as Preferences["density"]})}><option value="normal">مريح</option><option value="compact">مختصر</option></select></label><label className="form-label">لون الهوية<select value={p.accent} onChange={e=>update({...p,accent:e.target.value as Preferences["accent"]})}><option value="slate">أزرق رمادي</option><option value="teal">أخضر رمادي</option></select></label></div><button type="button" className="btn-secondary w-full" onClick={resetOrder}>استعادة ترتيب التبويبات الافتراضي</button>{notice&&<p role="status" className="txt-muted text-xs">{notice}</p>}</div>;
}
