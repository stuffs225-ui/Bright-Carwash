/** Backup runtime health is independent of function completion callbacks:
 * a hard timeout cannot write a failure status into the database. */
export type BackupHealth="not_created"|"fresh"|"overdue"|"invalid_timestamp";
export function evaluateBackupHealth(lastSavedAt:string|null|undefined,now=Date.now()):{
 state:BackupHealth;ageHours:number|null
}{
 if(!lastSavedAt)return {state:"not_created",ageHours:null};
 const saved=Date.parse(lastSavedAt);
 if(!Number.isFinite(saved)||saved>now+5*60_000)
  return {state:"invalid_timestamp",ageHours:null};
 const age=(now-saved)/3600000;
 return {state:age>36?"overdue":"fresh",ageHours:Math.max(0,Math.round(age))};
}

/** A saved archive, an integrity check, and a proven isolated restore are distinct.
 * A marker from an older archive must never certify the latest one.
 * No side effects: these facts must come from independently recorded evidence.
 */
export type BackupRestoreProof = {
 restoredAt: string;
 archiveSha256: string;
 isolated: boolean;
 schemaAndPoliciesMatch: boolean;
 financialTotalsMatch: boolean;
 requiredMediaRestored: boolean;
};
export function evaluateBackupEvidence(input: {
 savedAt?: string | null;
 savedSha256?: string | null;
 verifiedAt?: string | null;
 verifiedSha256?: string | null;
 coverageChecked?: boolean;
 mediaComplete?: boolean;
 restore?: BackupRestoreProof | null;
}, now=Date.now()) {
 const timestamp=(v:string|null|undefined)=>{
  if(!v)return null;
  const t=Date.parse(v);
  return Number.isFinite(t)&&t<=now+300000?t:null;
 };
 const hash=(v:string|null|undefined)=>typeof v==="string"&&/^[0-9a-f]{64}$/i.test(v)?v.toLowerCase():null;
 const saved=timestamp(input.savedAt),verified=timestamp(input.verifiedAt),restored=timestamp(input.restore?.restoredAt);
 const currentHash=hash(input.savedSha256);
 const integrityVerified=saved!==null&&verified!==null&&verified>=saved&&currentHash!==null&&currentHash===hash(input.verifiedSha256)&&input.coverageChecked===true;
 const restoreProven=integrityVerified&&input.mediaComplete===true&&restored!==null&&restored>=saved!&&currentHash===hash(input.restore?.archiveSha256)&&input.restore?.isolated===true&&input.restore?.schemaAndPoliciesMatch===true&&input.restore?.financialTotalsMatch===true&&input.restore?.requiredMediaRestored===true;
 return {saved:saved!==null,integrityVerified,restoreProven,
  lastSavedAt:saved===null?null:input.savedAt!,
  lastVerifiedAt:verified===null?null:input.verifiedAt!,
  lastRestoreAt:restored===null?null:input.restore!.restoredAt};
}
