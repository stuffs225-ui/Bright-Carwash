import {readFileSync} from "node:fs";
import {describe,it,expect} from "vitest";
const day=readFileSync(new URL("../app/components/DaySettlementTab.tsx",import.meta.url),"utf8");
const ready=readFileSync(new URL("../app/components/ReadyCarsPanel.tsx",import.meta.url),"utf8");
describe("manager cancellation inside details only",()=>{
 it("keeps cancellation inside the daily operation details for every day status",()=>{
  expect(day).not.toContain('delete-vehicle-row');
  expect(day).not.toContain('delete-vehicle-filter');
  expect(day.indexOf('data-testid="delete-vehicle-detail"')).toBeGreaterThan(day.indexOf('{detail&&<Modal'));
  expect(day).toContain('{canApproveVariance&&<button type="button" className="btn-secondary w-full mt-3 txt-danger" data-testid="delete-vehicle-detail"');
  expect(day.match(/>حذف السيارة<\/button>/g)).toHaveLength(1);
 });
 it("opens a manager-only details dialog from current-day cards without an external delete action",()=>{
  expect(ready).not.toContain('data-testid="manager-delete-car"');
  expect(ready).toContain('data-testid={manager?"manager-car-details":"worker-car-details"}');
  expect(ready).toContain('{!manager&&detail&&token&&<WorkerVehicleCorrectionDialog');
  expect(ready).toContain('{manager&&detail&&<Modal');
  expect(ready.indexOf('data-testid="manager-delete-car-detail"')).toBeGreaterThan(ready.indexOf('{manager&&detail&&<Modal'));
  expect(ready).toContain('{manager&&deleting&&<DeleteVehicleDialog');
  expect(ready.match(/>حذف السيارة<\/button>/g)).toHaveLength(1);
 });
});
