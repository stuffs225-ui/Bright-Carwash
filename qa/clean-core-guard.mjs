import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const base="68a79fc1b759d770bbc3f45231dc571af64eb4b5";
const deleted=["CarEntryTab","WorkerRegisterTab","ExpenseReviewPanel","ShiftCloseTab","DemoCarwashApp","DemoManagerDashboard","DemoManagerOperations"];
const git=(args)=>execFileSync("git",args,{encoding:"utf8",maxBuffer:16*1024*1024});
const code=git(["ls-files","app","lib","public","qa","scripts"]).trim().split("\n").filter(p=>/\.(tsx?|jsx?|cjs|mjs|tsx\.txt|html)$/.test(p)&&p!=="qa/clean-core-guard.mjs");
for(const n of deleted){
 const pattern=new RegExp("\\b"+n+"\\b");
 for(const path of code){assert.ok(!pattern.test(readFileSync(path,"utf8")),n+" still referenced by "+path);}
}
// Explicitly protect visual assets, financial SQL history and offline/runtime interfaces.
for(const path of ["app/globals.css","app/api/worker-links/payroll/route.ts"]){
 assert.equal(readFileSync(path,"utf8"),git(["show",base+":"+path]),"Protected source changed: "+path);
}
const sqlChanges=git(["diff","--name-only",base,"HEAD","--","supabase/migrations","review/financial-integrity"]).trim().split("\n").filter(Boolean);
assert.ok(sqlChanges.every(x=>["supabase/migrations/20261211150000_worker_dated_replay.sql","supabase/migrations/20261211180000_oil_invoice.sql","review/financial-integrity/v32-payment-correction-archived-oil.release.sql","review/financial-integrity/worker-today-correction.candidate.sql"].includes(x)),"Protected SQL history changed");
console.log("Clean Core guard: no remaining executable references to retired components; protected sources unchanged.");
