export function CorrectionReasonHint({value}:{value:string}){
 const count=value.trim().length;
 return <span className={count<5?"txt-danger block text-xs mt-1":"txt-muted block text-xs mt-1"} aria-live="polite" data-testid="correction-reason-hint">{count<5?`سبب العملية مطلوب: 5 أحرف على الأقل. أضف ${5-count} أحرف لإكماله (${count}/5).`:"سبب العملية مكتمل."}</span>;
}
