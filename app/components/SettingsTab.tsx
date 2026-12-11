"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {GripVertical} from "lucide-react";
import { formatCurrency } from "@/lib/business";
import { showToast } from "@/lib/toast";
import { DEFAULT_SETTINGS, loadSettings, updateSetting, type AppSettings } from "@/lib/settings";
import { createPreset, deletePreset, loadAllPresets, updatePreset } from "@/lib/presets";
import { supabase } from "@/lib/supabaseClient";
import { addLookup, loadLookup, renameLookup, setLookupActive, type LookupRow, type LookupTable } from "@/lib/lookups";
import type { EntryPreset } from "@/lib/types";
import {CarwashPolicySettings} from "./CarwashPolicySettings";
import {PriceHistorySuggestions} from "./PriceHistorySuggestions";
import {Modal} from "./Modal";

export function SettingsTab({section="general"}:{section?:"general"|"services"|"backup"}) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);

  const [dailyTarget, setDailyTarget] = useState("");
  const [backupStatus,setBackupStatus]=useState<{lastSavedAt:string|null;lastSentAt:string|null;lastVerifiedAt?:string|null;lastFailedAt?:string|null;lastVerifiedMatchesChecksum?:boolean;latestArchive:string|null;archivedFilesShown:number;offsiteConfigured:boolean;checksumAvailable:boolean;encryptionConfigured:boolean;coverageVerified:boolean;coverageKnown:boolean;coveredTableCount:number;expectedTableCount:number;missingTables:string[];backupHealth:string;backupAgeHours:number|null}|null>(null);
  const [backupError,setBackupError]=useState("");
  const [backupVerifying,setBackupVerifying]=useState(false);
  const [backupCreating,setBackupCreating]=useState(false);
  const [backupRefresh,setBackupRefresh]=useState(0);
  const [backupVerifyResult,setBackupVerifyResult]=useState<{
   ok:boolean;verifiedAt:string;validatedTableCount:number;
   validatedArchivedRows:{cars:number;expenses:number};
   encryptedArchiveReadBackVerified:boolean;restorationToSeparateDatabaseTested:boolean;
  }|null>(null);

  const [presets, setPresets] = useState<EntryPreset[]>([]);

  const hydrate = useCallback((s: AppSettings) => {
    setSettings(s);
    setDailyTarget(String(s.daily_expense_target));
  }, []);

  useEffect(() => {
    if(section==="general")void loadSettings().then(hydrate);
    if(section==="services")void loadAllPresets().then(setPresets).catch(e=>showToast("تعذر قراءة الأسعار: "+e.message,"error"));
  }, [hydrate,section]);

  async function save(patch: Partial<AppSettings>) {
    setSaving(true);
    const next = { ...settings, ...patch };
    for (const key of Object.keys(patch) as (keyof AppSettings)[]) {
      const result = await updateSetting(key, next[key]);
      if (result.error) { showToast("فشل حفظ الإعداد: " + result.error.message, "error"); setSaving(false); return; }
    }
    setSettings(next);
    setSaving(false);
    showToast("تم الحفظ.");
  }

  async function createDailyBackup(){
    if(backupCreating)return;
    setBackupCreating(true);setBackupError("");
    try{
      const {data:{session}}=await supabase.auth.getSession();
      if(!session)throw Error("جلسة المدير غير متاحة");
      const response=await fetch("/api/backup",{
        method:"POST",headers:{authorization:"Bearer "+session.access_token},cache:"no-store"
      });
      if(!response.ok)throw Error("تعذر إكمال نسخ اليوم أو فحصه.");
      setBackupVerifyResult(null);
      showToast("تم حفظ نسخة اليوم والتحقق من قراءتها.");
    }catch(e){setBackupError(e instanceof Error?e.message:"تعذر تشغيل النسخ.");}
    finally{setBackupRefresh(v=>v+1);setBackupCreating(false);}
  }
  async function verifyBackup(){
    setBackupVerifying(true);setBackupError("");
    try{
      const {data:{session}}=await supabase.auth.getSession();
      if(!session)throw Error("جلسة المدير غير متاحة");
      const response=await fetch("/api/backup/verify",{
        headers:{authorization:"Bearer "+session.access_token},cache:"no-store"
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw Error(data.error||"تعذر التحقق من الملف");
      setBackupVerifyResult(data);
      showToast("تم فحص سلامة النسخة المشفرة دون تعديل البيانات الحقيقية.");
    }catch(e){setBackupError(e instanceof Error?e.message:"فشل فحص النسخة المشفرة");}
    finally{setBackupVerifying(false);}
  }
  useEffect(()=>{
    if(section!=="backup")return;
    let mounted=true;
    async function loadBackup(){
      try{
        const {data:{session}}=await supabase.auth.getSession();
        if(!session)throw Error("جلسة الإدارة غير متاحة");
        const response=await fetch("/api/backup/status",{
          headers:{authorization:"Bearer "+session.access_token},cache:"no-store"
        });
        const json=await response.json().catch(()=>({}));
        if(!response.ok)throw Error(json.error||"تعذر قراءة حالة النسخ");
        if(mounted)setBackupStatus(json);
      }catch(e){
        if(mounted)setBackupError(e instanceof Error?e.message:"تعذر تحميل حالة النسخ");
      }
    }
    void loadBackup();
    return()=>{mounted=false;};
  },[section,backupRefresh]);

  return (
    <div className="space-y-6">
      {section === "general" && (
        <div className="space-y-6">
          <Section title="مخصص العمال الجماعي" hint="٥ ريالات للفريق للسيارة بقيمة ١٥ ريالًا، و١٠ ريالات لبقية السيارات.">
            <p className="txt-muted text-sm">مكافأة ريالين عن السيارات التي تتجاوز 15 سيارة مجمّدة مؤقتًا، ولن تُحتسب أو تُدفع آليًا. يمكن للمدير إضافة مكافأة منفصلة للوردية من سجل المكافآت.</p>
          </Section>

          <Section title="هدف التعادل اليومي" hint="عدد السيارات اللي تغطي مصروف اليوم. اتركه صفراً ليُحسب تلقائياً من آخر 90 يوم.">
            <Field label="مصروف اليوم المستهدف (0 = تلقائي)">
              <input type="number" min="0" step="0.01" value={dailyTarget} onChange={(e) => setDailyTarget(e.target.value)} />
            </Field>
            <SaveButton disabled={saving} onClick={() => save({ daily_expense_target: Number(dailyTarget) || 0 })} />
          </Section>
        </div>
      )}

      {section === "general" && <><CarwashPolicySettings/><LookupSection table="expense_types" title="أنواع المصروفات" /></>}

      {section === "services" && (
        <div className="space-y-6">
          <PresetsSection presets={presets} onChanged={() => loadAllPresets().then(setPresets).catch(e=>showToast(e.message,"error"))} />
          <PriceHistorySuggestions/>
          <CarwashAddonsSettings />
          <LookupSection table="car_types" title="أنواع السيارات" />
          <LookupSection table="service_types" title="أنواع الخدمات" />
        </div>
      )}

      {section === "backup" && (
        <div className="space-y-4">
          <Section title="حالة النسخ المشفر — تلقائي يوميًا">
            <p className="txt-muted text-sm">النسخ التلقائي يوميًا الساعة ٦ صباحًا بتوقيت الرياض.</p>
            {backupError&&<p role="alert" className="txt-warning text-sm">{backupError}</p>}
            {!backupStatus&&!backupError&&<p className="txt-muted">جارٍ جلب آخر حالة...</p>}
            {backupStatus&&<div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
              <div className="rounded-xl p-3" style={{background:"var(--surface-3)"}}>
                <strong>آخر نسخة محفوظة</strong>
                <p className="txt-muted mt-1 text-sm">{backupStatus.lastSavedAt?new Date(backupStatus.lastSavedAt).toLocaleString("ar-SA-u-ca-gregory-nu-latn",{timeZone:"Asia/Riyadh"}):"لم تُسجَّل نسخة مكتملة بعد"}</p>
              </div>
              <div className="rounded-xl p-3" style={{background:"var(--surface-3)"}}>
                <strong>ملفات النسخ الموجودة</strong>
                <p className="txt-muted mt-1">{backupStatus.archivedFilesShown} ملف ضمن آخر 10 نتائج</p>
              </div>
              <div className="rounded-xl p-3" style={{background:"var(--surface-3)"}}>
                <strong>مفتاح التشفير</strong>
                <p className="txt-muted mt-1">{backupStatus.encryptionConfigured?"مهيّأ على الخادم":"غير مهيّأ"}</p>
              </div>
              <div className="rounded-xl p-3" style={{background:"var(--surface-3)"}}>
                <strong>نسخة خارجية بالبريد</strong>
                <p className="txt-muted mt-1">{backupStatus.lastSentAt?"آخر إرسال: "+new Date(backupStatus.lastSentAt).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn"):"غير مفعلة أو لم يتم إرسالها"}</p>
              </div>
            </div>}
            {backupStatus?.lastFailedAt&&(!backupStatus.lastSavedAt||
             new Date(backupStatus.lastFailedAt)>new Date(backupStatus.lastSavedAt))&&
             <p className="txt-danger text-sm mt-3" role="alert">
              تعذر النسخ مؤخرًا: {new Date(backupStatus.lastFailedAt).toLocaleString("ar-SA-u-ca-gregory-nu-latn",{timeZone:"Asia/Riyadh"})}. راجع إعدادات النسخ واتصال الخادم.
             </p>}
            {backupStatus&&backupStatus.backupHealth!=="fresh"&&<p className="txt-danger text-sm mt-3" role="alert">
             ⚠️ النسخ الاحتياطية غير حديثة أو لم تُسجَّل نسخة صالحة بعد. لا تعتمد على آخر نسخة قبل التحقق منها.
             {typeof backupStatus.backupAgeHours==="number"?" مضى "+backupStatus.backupAgeHours+" ساعة على آخر نجاح.":""}
            </p>}
            {backupStatus&&!backupStatus.coverageVerified&&<p className="txt-warning text-sm mt-3" role="alert">
             {backupStatus.coverageKnown
              ?"تنبيه: النسخة الأخيرة لا تتضمن جميع الجداول الأساسية ("+backupStatus.missingTables.length+" ناقصة). لا تعتمد عليها للاستعادة الكاملة."
              :"لم يتم توثيق شمول آخر نسخة لجميع الجداول الحديثة؛ يلزم إنشاء نسخة جديدة والتحقق منها."}
            </p>}
            {backupStatus?.coverageVerified&&<p className="txt-cash text-sm mt-3">
             تغطية الجداول المحفوظة: {backupStatus.coveredTableCount} من {backupStatus.expectedTableCount}. يتطلب إثبات الاستعادة اختبارًا مستقلًا.
            </p>}
            {backupStatus&&<div className="modern-mini-stat"><span>الاستعادة الفعلية في قاعدة مستقلة</span><strong>غير مثبتة في هذا الكشف</strong><small>الحفظ وفحص الملف المشفر لا يساويان تجربة استعادة حقيقية.</small></div>}
            {backupStatus?.lastVerifiedAt&&<p className="txt-muted text-sm mt-3">
             آخر تحقق من سلامة الملف المشفر: {new Date(backupStatus.lastVerifiedAt).toLocaleString("ar-SA-u-ca-gregory-nu-latn",{timeZone:"Asia/Riyadh"})}
             {backupStatus.lastVerifiedMatchesChecksum?" (بصمة مطابقة)":" (أُنشئت نسخة أحدث؛ يلزم إعادة التحقق)"}
            </p>}
            <div className="mt-4 space-y-2">
              <button type="button" className="btn-primary w-full"
               disabled={backupCreating||backupVerifying} onClick={()=>void createDailyBackup()}>
               {backupCreating?"جارٍ نسخ البيانات وفحصها…":"تشغيل نسخة اليوم"}
              </button>
              <button type="button" className="btn-secondary w-full"
               disabled={backupVerifying||backupCreating} onClick={()=>void verifyBackup()}>
               {backupVerifying?"جارٍ فحص تشفير النسخة وعلاقاتها...":"فحص النسخة الحالية واستعداد الاستعادة"}
              </button>
              {backupVerifyResult?.ok&&<div className="rounded-xl border p-3" style={{borderColor:"var(--border)"}}>
               <p className="font-semibold">✓ نجح فحص التشفير والتحقق من العلاقات داخل الأرشيف</p>
               <p className="txt-muted text-sm">آخر فحص: {new Date(backupVerifyResult.verifiedAt).toLocaleString("ar-SA-u-ca-gregory-nu-latn",{timeZone:"Asia/Riyadh"})}</p>
               <p className="txt-muted text-sm">{backupVerifyResult.validatedTableCount} جدولًا · {backupVerifyResult.validatedArchivedRows.cars} سيارة · {backupVerifyResult.validatedArchivedRows.expenses} مصروفًا وقت النسخ.</p>
               <p className="txt-warning text-xs">هذا فحص استعادة منطقي داخل الذاكرة، وليس استعادة فعلية للنسخة الحقيقية داخل قاعدة مستقلة.</p>
              </div>}
            </div>
            <p className="txt-warning text-xs mt-3">النسخة داخل Supabase ليست بديلاً عن نسخة مستقلة خارج الخدمة. التدقيق المشفر لا يغني عن تجربة الاستعادة في قاعدة منفصلة.</p>
          </Section>
        </div>
      )}
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card">
      <h2 className="section-title mb-1">{title}</h2>
      {hint && <p className="txt-muted text-sm mb-4">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="form-label">{label}</label>
      {children}
    </div>
  );
}

function SaveButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="btn-primary mt-4" onClick={onClick} disabled={disabled}>
      حفظ
    </button>
  );
}

function PresetsSection({ presets, onChanged }: { presets: EntryPreset[]; onChanged: () => void }) {
  const [carType, setCarType] = useState("");
  const [serviceType, setServiceType] = useState("");
  const [amount, setAmount] = useState("");
  const [editingPreset,setEditingPreset]=useState<EntryPreset|null>(null);
  const [editCar,setEditCar]=useState("");
  const [editService,setEditService]=useState("");
  const [editAmount,setEditAmount]=useState("");
  const activePresets=presets.filter(p=>p.active!==false);
  const [moving,setMoving]=useState(false);
  const moveLock=useRef(false);
  const dragPreset=useRef<{id:string;x:number;y:number}|null>(null);
  const disabledPresets=presets.filter(p=>p.active===false);
  async function restore(id:string){
    const result=await updatePreset(id,{active:true});
    if(result.error){showToast("تعذر تفعيل السعر: "+result.error.message,"error");return;}
    showToast("تمت إعادة تفعيل السعر للتسجيلات الجديدة.");onChanged();
  }

  function openEdit(p:EntryPreset){
    setEditingPreset(p);setEditCar(p.car_type);
    setEditService(p.service_type);setEditAmount(String(p.amount));
  }
  async function saveEdit(e:React.FormEvent){
    e.preventDefault();
    if(!editingPreset)return;
    const value=Number(editAmount),car=editCar.trim(),service=editService.trim();
    if(car.length<2||service.length<2||car.length>80||service.length>80||
      !Number.isFinite(value)||value<=0||value>5000||
      Math.abs(value*100-Math.round(value*100))>0.00001){
      showToast("راجع نوع السيارة والخدمة والسعر (من 0.01 إلى 5000).","warning");return;
    }
    if(presets.some(p=>p.id!==editingPreset.id&&p.car_type===car&&p.service_type===service&&Number(p.amount)===value)){
      showToast("هذا الزر موجود مسبقًا.", "warning");return;
    }
    const result=await updatePreset(editingPreset.id,{car_type:car,service_type:service,amount:value});
    if(result.error){showToast("تعذر تعديل السعر: "+result.error.message,"error");return;}
    setEditingPreset(null);showToast("تم تعديل السعر للتسجيلات الجديدة؛ الأسعار التاريخية محفوظة.");
    onChanged();
  }

  async function add() {
    if (!carType.trim() || !serviceType.trim() || Number(amount) <= 0) {
      showToast("عبّي نوع السيارة والخدمة ومبلغاً أكبر من صفر.", "warning");
      return;
    }
    const n=Number(amount);
    if(!Number.isFinite(n)||Math.abs(Math.round(n*100)-n*100)>0.000001||n>5000){
      showToast("السعر يجب أن يحتوي منزلتين عشريتين بحد أقصى.","warning");return;
    }
    if(presets.some(p=>p.car_type===carType.trim()&&p.service_type===serviceType.trim()&&Number(p.amount)===n)){
      showToast("هذا الخيار موجود مسبقًا؛ يمكنك تعديل ترتيبه.","warning");return;
    }
    const result=await createPreset({
      car_type: carType.trim(),service_type: serviceType.trim(),
      amount:n,sort_order: Math.max(0,...presets.map(p=>Number(p.sort_order)||0))+1,
    });
    if(result.error){showToast("لم يحفظ السعر: "+result.error.message,"error");return;}
    setCarType(""); setServiceType(""); setAmount("");
    showToast("تمت إضافة الزر مع الاحتفاظ بكل الأسعار التاريخية.");
    onChanged();
  }

  async function remove(id: string) {
    if (!confirm("تعطيل هذا السعر للتسجيلات الجديدة فقط؟ لن تتغير أي عملية سابقة.")) return;
    const result=await deletePreset(id);
    if(result.error){showToast(result.error.message,"error");return;}
    showToast("تم تعطيل السعر؛ السجلات القديمة محفوظة.");
    onChanged();
  }
  async function swapPresets(id:string,otherId:string){
    if(moveLock.current||id===otherId)return;
    const current=activePresets.find(p=>p.id===id),other=activePresets.find(p=>p.id===otherId);
    if(!current||!other||current.car_type!==other.car_type){showToast("يمكن تغيير الترتيب داخل نوع السيارة نفسه فقط.","warning");return;}
    const rank=Number(current.sort_order),otherRank=Number(other.sort_order);
    if(rank===otherRank){showToast("الترتيب متساوٍ؛ راجع ترتيب الأسعار.","warning");return;}
    moveLock.current=true;setMoving(true);
    try{
     const first=await updatePreset(current.id,{sort_order:otherRank});
     if(first.error){showToast(first.error.message,"error");return;}
     const second=await updatePreset(other.id,{sort_order:rank});
     if(second.error){await updatePreset(current.id,{sort_order:rank});showToast("تعذر إعادة الترتيب؛ راجع الإعدادات.","error");return;}
     showToast("تم تعديل ترتيب الاختيارات لهذا النوع من السيارات.");
    }catch{showToast("تعذر تأكيد الترتيب؛ راجع الإعدادات.","error");}
    finally{moveLock.current=false;setMoving(false);onChanged();}
  }
  async function move(id:string,direction:-1|1){
   const current=activePresets.find(p=>p.id===id);if(!current)return;
   const group=activePresets.filter(p=>p.car_type===current.car_type).sort((a,b)=>a.sort_order-b.sort_order);
   const other=group[group.findIndex(p=>p.id===id)+direction];
   if(other)await swapPresets(id,other.id);
  }

  return (
    <Section title="أسعار التسجيل السريع وترتيبها" hint="الأسعار النشطة فقط تظهر للعامل. أول أربعة خيارات لكل نوع سيارة تظهر مباشرة، والباقي في المزيد.">
      <div className="overflow-x-auto mb-4">
        <table className="app-table">
          <thead>
            <tr><th>السيارة</th><th>الخدمة</th><th>السعر</th><th>إجراءات</th></tr>
          </thead>
          <tbody>
            {activePresets.length === 0 ? (
              <tr><td colSpan={4} className="text-center txt-muted py-5">لا توجد أزرار.</td></tr>
            ) : (
              activePresets.map((p) => (
                <tr key={p.id} data-preset-id={p.id}>
                  <td data-label="السيارة">{p.car_type}</td>
                  <td data-label="الخدمة">{p.service_type}</td>
                  <td data-label="السعر">{formatCurrency(p.amount)}</td>
                  <td className="flex gap-1.5">
                    <button type="button" className="action-button modern-drag-handle" title="اسحب إلى خدمة من النوع نفسه" aria-label="سحب لترتيب الخدمة" disabled={moving}
                     onPointerDown={e=>{if(!e.isPrimary)return;dragPreset.current={id:p.id,x:e.clientX,y:e.clientY};e.currentTarget.setPointerCapture(e.pointerId);}}
                     onPointerCancel={()=>{dragPreset.current=null;}}
                     onPointerUp={e=>{const from=dragPreset.current;dragPreset.current=null;if(!from||Math.hypot(e.clientX-from.x,e.clientY-from.y)<10)return;const target=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-preset-id]")?.dataset.presetId;if(target)void swapPresets(from.id,target);}}><GripVertical size={18}/></button>
                    <button type="button" className="action-button edit-button" disabled={moving} onClick={()=>openEdit(p)}>تعديل</button>
                    <button type="button" className="action-button" aria-label="تقديم السعر" disabled={moving} onClick={()=>void move(p.id,-1)}>↑</button>
                     <button type="button" className="action-button" aria-label="تأخير السعر" disabled={moving} onClick={()=>void move(p.id,1)}>↓</button>
                     <button type="button" className="action-button delete-button" disabled={moving} onClick={() => void remove(p.id)}>تعطيل</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {disabledPresets.length>0&&<details className="rounded-xl border p-3 mb-4"
       style={{borderColor:"var(--border)"}}>
       <summary className="font-semibold cursor-pointer">الأسعار المعطلة ({disabledPresets.length})</summary>
       <div className="space-y-2 mt-3">
        {disabledPresets.map(p=><div key={p.id} className="flex justify-between items-center gap-2 border-b py-2">
         <div className="text-sm min-w-0">
          <strong className="block">{p.car_type} · {p.service_type}</strong>
          <span className="txt-muted">{formatCurrency(p.amount)}</span>
         </div>
         <button type="button" className="btn-secondary text-sm" onClick={()=>void restore(p.id)}>إعادة التفعيل</button>
        </div>)}
       </div>
      </details>}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Field label="نوع السيارة"><input type="text" value={carType} onChange={(e) => setCarType(e.target.value)} /></Field>
        <Field label="نوع الخدمة"><input type="text" value={serviceType} onChange={(e) => setServiceType(e.target.value)} /></Field>
        <Field label="السعر"><input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      </div>
      <button type="button" className="btn-primary mt-4" onClick={add}>إضافة زر</button>
      {editingPreset&&<Modal title="تعديل زر التسجيل السريع" onClose={()=>setEditingPreset(null)}>
       <form className="space-y-3" onSubmit={e=>void saveEdit(e)}>
        <p className="txt-muted text-sm">التعديل يؤثر على التسجيلات الجديدة، ولا يغيّر فواتير أو أيام سابقة.</p>
        <label className="form-label">نوع السيارة
         <input maxLength={80} required value={editCar} onChange={e=>setEditCar(e.target.value)}/></label>
        <label className="form-label">الخدمة
         <input maxLength={80} required value={editService} onChange={e=>setEditService(e.target.value)}/></label>
        <label className="form-label">السعر (ر.س)
         <input required type="number" min="0.01" max="5000" step="0.01" inputMode="decimal"
          value={editAmount} onChange={e=>setEditAmount(e.target.value)}/></label>
        <button type="submit" className="btn-primary w-full">حفظ السعر الجديد</button>
       </form>
      </Modal>}
    </Section>
  );
}

function LookupSection({ table, title }: { table: LookupTable; title: string }) {
  const [rows, setRows] = useState<LookupRow[]>([]);
  const [newName, setNewName] = useState("");

  const reload = useCallback(() => { loadLookup(table).then(setRows); }, [table]);
  useEffect(reload, [reload]);

  async function add() {
    if (!newName.trim()) return;
    await addLookup(table, newName, rows.length + 1);
    setNewName("");
    showToast("تمت الإضافة.");
    reload();
  }

  async function toggle(row: LookupRow) {
    await setLookupActive(table, row.id, !row.active);
    reload();
  }

  async function rename(row: LookupRow) {
    const name = prompt("الاسم الجديد:", row.name);
    if (!name || name.trim() === row.name) return;
    await renameLookup(table, row.id, name);
    showToast("تم التعديل. ملاحظة: السجلات القديمة تحتفظ بالاسم السابق.", "warning");
    reload();
  }

  return (
    <Section title={title} hint="التعطيل يخفي الخيار من نماذج الإدخال بدون المساس بالسجلات القديمة.">
      <div className="overflow-x-auto">
        <table className="app-table">
          <thead>
            <tr><th>الاسم</th><th>الحالة</th><th>إجراءات</th></tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={3} className="text-center txt-muted py-5">لا توجد عناصر.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td data-label="الاسم">{r.name}</td>
                  <td data-label="الحالة" className={r.active ? "txt-cash" : "txt-muted"}>
                    {r.active ? "مفعّل" : "معطّل"}
                  </td>
                  <td className="flex gap-1.5">
                    <button type="button" className="action-button edit-button" onClick={() => rename(r)}>تعديل</button>
                    <button type="button" className="action-button delete-button" onClick={() => toggle(r)}>
                      {r.active ? "تعطيل" : "تفعيل"}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-2 items-end mt-4">
        <div className="flex-1" style={{ minWidth: 200 }}>
          <Field label="إضافة عنصر جديد">
            <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} />
          </Field>
        </div>
        <button type="button" className="btn-primary" onClick={add}>إضافة</button>
      </div>
    </Section>
  );
}


// Add-ons are a fixed approved price catalog. Worker clients can read active
// items only. Audited owner changes do not rewrite historical cash receipts.
function CarwashAddonsSettings(){
  type AddonRow={id:string;name:string;price:number;active:boolean};
  const [rows,setRows]=useState<AddonRow[]>([]);
  type Proposal={id:string;name:string;evidence:string;status:string};
  const [proposals,setProposals]=useState<Proposal[]>([]);
  const [name,setName]=useState("");
  const [price,setPrice]=useState("");
  const [busy,setBusy]=useState(false);
  const refresh=useCallback(async()=>{
    const {data,error}=await supabase.from("carwash_addons")
      .select("id,name,price,active").order("name");
    if(error){showToast("تعذر قراءة الإضافات: "+error.message,"error");return;}
    setRows((data||[]) as AddonRow[]);
    const pending=await supabase.from("carwash_addon_proposals")
      .select("id,name,evidence,status").eq("status","needs_review").order("created_at");
    if(!pending.error)setProposals((pending.data||[]) as Proposal[]);
  },[]);
  useEffect(()=>{void refresh();},[refresh]);
  async function add(){
    const amount=Number(price);
    if(!name.trim()||!Number.isFinite(amount)||amount<0||Math.round(amount*100)!==amount*100){
      showToast("اكتب اسم الإضافة وسعرًا صحيحًا.","warning");return;
    }
    setBusy(true);
    const {data,error}=await supabase.from("carwash_addons")
      .insert({name:name.trim(),price:amount,active:true}).select("id").single();
    setBusy(false);
    if(error){showToast(error.message,"error");return;}
    const matching=proposals.find(p=>p.name===name.trim());
    if(matching&&data?.id){
      const {data:{user}}=await supabase.auth.getUser();
      await supabase.from("carwash_addon_proposals").update({
       status:"approved",reviewed_at:new Date().toISOString(),
       reviewed_by:user?.id||null,approved_addon_id:data.id
      }).eq("id",matching.id);
    }
    setName("");setPrice("");void refresh();
    showToast("تمت إضافة خدمة إضافية معتمدة.");
  }
  async function toggle(item:AddonRow){
    if(!confirm((item.active?"تعطيل":"تفعيل")+" الإضافة؟"))return;
    const {error}=await supabase.from("carwash_addons").update({active:!item.active}).eq("id",item.id);
    if(error){showToast(error.message,"error");return;}
    void refresh();
  }
  async function reprice(item:AddonRow){
    const input=prompt("السعر الجديد (ر.س):",String(item.price));
    if(input===null)return;
    const value=Number(input);
    if(!Number.isFinite(value)||value<0||Math.abs(Math.round(value*100)-value*100)>0.00001){
      showToast("السعر الجديد غير صالح.","warning");return;
    }
    const {error}=await supabase.from("carwash_addons").update({price:value}).eq("id",item.id);
    if(error){showToast(error.message,"error");return;}
    showToast("تغير سعر الإضافة للتسجيلات الجديدة فقط؛ السجلات التاريخية محفوظة.");void refresh();
  }
  return <Section title="الخدمات الإضافية وأسعارها" hint="خدمات اختيارية تُضاف إلى أسعار الغسيل الثابتة. الأسعار المعتمدة فقط تظهر للعامل.">
    <div className="space-y-3">
      {proposals.length>0&&<div className="rounded-xl border p-3 space-y-2" style={{borderColor:"var(--border)"}}>
       <h3 className="font-bold">اقتراحات تحتاج تسعير المدير</h3>
       <p className="txt-muted text-sm">ظهور اسم في المشتريات لا يعني إثبات بيعه؛ لا نفعّل الإضافة أو نعتمد سعرًا من دون مراجعتك.</p>
       {proposals.map(p=><div key={p.id} className="border-b pb-2 space-y-1">
        <strong>{p.name}</strong><p className="txt-muted text-xs">{p.evidence}</p>
        <div className="flex flex-wrap gap-2">
         <button type="button" className="btn-secondary" onClick={()=>{setName(p.name);setPrice("");}}>
          اختيار للاعتماد مع إدخال السعر
         </button>
         <button type="button" className="btn-secondary" onClick={async()=>{
          if(!confirm("تجاهل اقتراح "+p.name+" دون إنشاء خدمة؟"))return;
          const {data:{user}}=await supabase.auth.getUser();
          const {error}=await supabase.from("carwash_addon_proposals").update({
           status:"dismissed",reviewed_at:new Date().toISOString(),reviewed_by:user?.id||null
          }).eq("id",p.id);
          if(error)showToast(error.message,"error");else void refresh();
         }}>تجاهل الاقتراح</button>
        </div>
       </div>)}
      </div>}
      {rows.map(item=><div key={item.id} className="flex flex-wrap justify-between items-center gap-2 border-b py-3">
        <span className="font-semibold">{item.name} · {formatCurrency(item.price)} · {item.active?"مفعّلة":"موقفة"}</span>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" onClick={()=>void reprice(item)}>تعديل السعر</button>
          <button type="button" className="btn-secondary" onClick={()=>void toggle(item)}>{item.active?"تعطيل":"تفعيل"}</button>
        </div>
      </div>)}
      <label className="form-label">اسم الإضافة<input type="text" value={name} onChange={e=>setName(e.target.value)} /></label>
      <label className="form-label">سعر الإضافة (ر.س)<input type="number" min="0" step="0.01" value={price} onChange={e=>setPrice(e.target.value)} /></label>
      <button className="btn-primary" type="button" disabled={busy} onClick={()=>void add()}>إضافة خدمة إضافية</button>
    </div>
  </Section>;
}
