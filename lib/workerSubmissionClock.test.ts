import {describe,it,expect} from "vitest";
import {submissionInServerRiyadhDay,replayTimestamp} from "./workerSubmissionClock";
describe("Offline worker record date",()=>{
 const now=new Date("2026-11-07T21:10:00.000Z"); // Nov 8 Riyadh
 it("rejects silently moving old-day record into new settlement",()=>{
  expect(submissionInServerRiyadhDay("2026-11-07T20:59:59.000Z",now)).toBe(false);
 });
 it("accepts same Riyadh day",()=>{
  expect(submissionInServerRiyadhDay("2026-11-07T21:00:00.000Z",now)).toBe(true);
 });
 it("blocks impossible future stamps and invalid text",()=>{
  expect(submissionInServerRiyadhDay("2026-11-08T22:00:00.000Z",now)).toBe(false);
  expect(submissionInServerRiyadhDay("wrong",now)).toBe(false);
 });
 it("supports encrypted queued records from prior v1 without timestamps",()=>{
  expect(submissionInServerRiyadhDay(undefined,now)).toBe(true);
 });
});
describe("bounded original-date replay",()=>{const now=new Date("2026-12-12T01:00:00Z");it("retains previous Riyadh day",()=>expect(replayTimestamp("2026-12-11T20:59:00Z",now)).toBe("2026-12-11T20:59:00.000Z"));it("rejects missing, future, and stale timestamps",()=>{for(const x of [null,"bad","2026-12-12T01:01:00Z","2026-12-01T00:00:00Z"])expect(replayTimestamp(x,now)).toBeNull();});});
