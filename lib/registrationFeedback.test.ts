import {describe,it,expect,vi} from "vitest";
import {announceCommittedCars,subscribeCommittedCars,registrationHaptic} from "./registrationFeedback";
import type {WorkerSubmission} from "./workerOfflineQueue";
describe("durable registration feedback",()=>{
 it("publishes only to the matching local namespace and unsubscribes",()=>{
  const a=vi.fn(),b=vi.fn();const off=subscribeCommittedCars("a",a),offB=subscribeCommittedCars("b",b);
  const p={mutationId:"id",recordedAt:"2026-12-12T10:00:00Z"} as WorkerSubmission;
  announceCommittedCars("a",[p]);expect(a).toHaveBeenCalledWith([{id:"id",payload:p,createdAt:p.recordedAt}]);expect(b).not.toHaveBeenCalled();
  off();announceCommittedCars("a",[p]);expect(a).toHaveBeenCalledTimes(1);offB();
 });
 it("optional haptic never throws on unsupported platforms",()=>{expect(()=>registrationHaptic()).not.toThrow();});
});
