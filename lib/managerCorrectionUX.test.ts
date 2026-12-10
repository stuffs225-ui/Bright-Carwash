import {readFileSync} from "node:fs";
import {describe,it,expect} from "vitest";
const read=(p:string)=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
describe("manager validation and worker hub",()=>{
 it("explains minimum reason length in all correction dialogs",()=>{
  for(const name of ["DeleteVehicleDialog","CrewCorrectionDialog","ArchivedVehicleDialog"])expect(read("app/components/"+name+".tsx")).toContain("<CorrectionReasonHint value={reason}/>");
  expect(read("app/components/CorrectionReasonHint.tsx")).toContain("5-count");
 });
 it("uses the scoped archived worker RPC and three equal tabs",()=>{
  expect(read("app/components/WorkersTab.tsx")).toContain('rpc("carwash_remove_archived_worker"');
  expect(read("app/components/WorkersTab.tsx")).not.toContain('.from("workers").delete()');
  expect(read("app/globals.css")).toContain(".carwash-inner-tabs.crew-section-tabs{grid-template-columns:repeat(3,minmax(0,1fr))");
 });
});
