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
for(const path of ["app/globals.css","public/sw.js","public/worker-offline.js","public/offline-worker.html","public/offline-manager.html","app/api/worker-links/record/route.ts","app/api/worker-links/payroll/route.ts","app/components/DaySettlementTab.tsx"]){
 assert.equal(readFileSync(path,"utf8"),git(["show",base+":"+path]),"Protected source changed: "+path);
}
assert.equal(git(["diff","--name-only",base,"HEAD","--","supabase/migrations","review/financial-integrity"]).trim(),"","SQL history changed");
console.log("Clean Core guard: no remaining executable references to retired components; protected sources unchanged.");
