export function CorrectionProgress({reviewed,busy,committing,uncertain=false}:{reviewed:boolean;busy:boolean;committing:boolean;uncertain?:boolean}){
 const stage=committing?2:reviewed?1:0;
 return <div className="modern-correction-progress" aria-label="مرحلة التصحيح">
  {["مراجعة الأثر","تأكيد المدير","تحديث الحسابات"].map((label,i)=><div key={label} data-current={stage===i} data-done={i<stage}><span aria-hidden="true">{i<stage?"✓":i+1}</span><small>{label}</small></div>)}
  {(busy||uncertain)&&<p role="status">{uncertain?"لم يتأكد وصول النتيجة — أعد نفس الطلب":committing?"جارٍ انتظار تأكيد الخادم":"جارٍ قراءة أثر العملية"}</p>}
 </div>;
}
