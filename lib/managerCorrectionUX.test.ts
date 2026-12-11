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

/* Reorderable manager navigation and vector vehicle art. */
.carwash-main-tabs button>svg{width:25px;height:25px;flex-shrink:0}
.carwash-main-tabs button:not(.active)>svg{color:var(--primary)}
.carwash-main-tabs button.active{--nav-knob:var(--primary)}
.reorderable-tabs button[data-reorder-id]{touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;position:relative}
.reorderable-tabs.reordering button:not(.reorder-dragging){animation:tab-wiggle .18s ease-in-out alternate infinite}
.reorderable-tabs button.reorder-dragging{z-index:5;box-shadow:0 10px 24px rgba(15,23,42,.25);outline:2px solid var(--primary);pointer-events:none;opacity:.94}
.reorderable-tabs button.reorder-target{outline:2px dashed var(--primary);outline-offset:-3px;background:var(--tone-blue-bg);color:var(--tone-blue-fg)}
.reorder-instruction{display:block;text-align:center;font-size:.74rem;padding:5px;color:var(--text-2)}
@keyframes tab-wiggle{from{transform:rotate(-1deg)}to{transform:rotate(1deg)}}
@media(prefers-reduced-motion:reduce){.reorderable-tabs.reordering button:not(.reorder-dragging){animation:none}}
.vehicle-type-choice{display:flex!important;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-width:0;padding:10px 5px!important;--vehicle-wheel:#17263d}
.vehicle-type-choice:not([aria-pressed="true"]) .vehicle-type-art{color:var(--primary)}
.vehicle-type-art{width:min(100%,88px);height:46px;display:block;flex:none}
.inline-heading-icon{display:inline-flex;align-items:center;gap:6px}
.inline-heading-icon svg{width:21px;height:21px;color:var(--primary)}
