import {readFileSync} from "node:fs";
import {describe,it,expect} from "vitest";
const day=readFileSync(new URL("../app/components/DaySettlementTab.tsx",import.meta.url),"utf8");
const ready=readFileSync(new URL("../app/components/ReadyCarsPanel.tsx",import.meta.url),"utf8");
describe("manager visible cancellation",()=>{
 it("provides explicit direct actions in archived and current-day lists",()=>{
 expect(day).toContain('data-testid="delete-vehicle-row"');
 expect(day).toContain('data-testid="delete-vehicle-filter"');
 expect(day).not.toContain('current?.status==="open"&&canApproveVariance&&dayDataReady&&<button');
 expect(ready).toContain('{manager&&<button type="button" className="btn-secondary txt-danger w-full" data-testid="manager-delete-car"');
 expect(ready).toContain('{manager&&deleting&&<DeleteVehicleDialog');
 });
});
