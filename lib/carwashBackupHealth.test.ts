import {describe,it,expect} from "vitest";
import {evaluateBackupHealth} from "./carwashBackupHealth";
describe("backup overdue alerts",()=>{
 const now=Date.parse("2026-11-15T18:00:00Z");
 it("does not confuse a killed cron with a healthy recent backup",()=>{
  expect(evaluateBackupHealth("2026-11-14T03:33:00Z",now).state).toBe("overdue");
 });
 it("allows recent encrypted backups and warns after the daily grace period",()=>{
  expect(evaluateBackupHealth("2026-11-15T03:33:00Z",now).state).toBe("fresh");
  expect(evaluateBackupHealth(null,now).state).toBe("not_created");
 });
 it("fails closed on malformed or future timestamps",()=>{
  expect(evaluateBackupHealth("bad",now).state).toBe("invalid_timestamp");
  expect(evaluateBackupHealth("2026-12-15T00:00:00Z",now).state).toBe("invalid_timestamp");
 });
});

import {evaluateBackupEvidence} from "./carwashBackupHealth";
describe("backup release evidence",()=>{
 const now=Date.parse("2026-12-06T00:00:00Z");
 const sha="a".repeat(64);
 const saved={savedAt:"2026-12-04T03:33:00Z",savedSha256:sha};
 const verified={...saved,verifiedAt:"2026-12-04T04:00:00Z",verifiedSha256:sha,coverageChecked:true,mediaComplete:true};
 const restore={restoredAt:"2026-12-04T05:00:00Z",archiveSha256:sha,isolated:true,schemaAndPoliciesMatch:true,financialTotalsMatch:true,requiredMediaRestored:true};
 it("saved is not verified or restored",()=>expect(evaluateBackupEvidence(saved,now)).toMatchObject({saved:true,integrityVerified:false,restoreProven:false}));
 it("verified is not restored",()=>expect(evaluateBackupEvidence(verified,now)).toMatchObject({integrityVerified:true,restoreProven:false}));
 it("old checksum or verification time cannot certify latest archive",()=>{
  expect(evaluateBackupEvidence({...verified,verifiedSha256:"b".repeat(64)},now).integrityVerified).toBe(false);
  expect(evaluateBackupEvidence({...verified,verifiedAt:"2026-12-03T00:00:00Z"},now).integrityVerified).toBe(false);
 });
 it("requires actual isolated restoration of all relevant layers",()=>{
  expect(evaluateBackupEvidence({...verified,restore},now).restoreProven).toBe(true);
  for(const key of ["isolated","schemaAndPoliciesMatch","financialTotalsMatch","requiredMediaRestored"] as const)
   expect(evaluateBackupEvidence({...verified,restore:{...restore,[key]:false}},now).restoreProven).toBe(false);
  expect(evaluateBackupEvidence({...verified,mediaComplete:false,restore},now).restoreProven).toBe(false);
  expect(evaluateBackupEvidence({...verified,restore:{...restore,archiveSha256:"b".repeat(64)}},now).restoreProven).toBe(false);
 });
});
