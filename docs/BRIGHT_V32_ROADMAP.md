# Bright V3.2 — Owner-approved work (2026-12-12)
Baseline production: 3688b4b9281c3fe7e0ad53fe3e409728a3b72030. Scope: 02,03,06,07,13,14,15,19,20,21,22,23,24,25,26,27,31,32,33,34,35,36,37,38.
## Stage A — operational feedback and expense review
02 Haptic after committed local transaction, single/group and fallback (hardware support optional).
03 Publish confirmed local registrations immediately, scoped to the current access namespace; keep authoritative matched-ID reconciliation.
13 Show latest individual purchase amount/date and difference; not a unit price when historical quantities unknown.
14 Advisory on likely duplicate expense (same date/category/halalas, identical normalized or missing notes). No automatic deletion or rejection.
Status: candidate, tests and deployment verification required.
## Remaining stages
B: 06/07 financial correction and historical entry parity; verify existing correction contracts and month/day locks; preserve oil source and historical mixed entries.
C: 15/19–24 obligations, settlement review, confirmations and audit/reporting; preserve inclusive cash and expense separation.
D: 25–27 analytics, improve existing break-even/service margins/hourly analytics; distinguish estimates from actuals.
E: 31–35/38 performance, design, shared UI, encrypted expense outbox and sync health; avoid losing legacy queues.
F: 36/37 backup restore in isolated environment and security/migration audit; no fabricated historical evidence or live restore.
Do not mark work complete without evidence. No live financial data mutations in stage A. No source/hosting split changes.

Stage B candidate: shared three-tender picker for normal/group/prior-day registration and correction. Open-day reclassification requires reason and reviewed original version; fixed total, audit trigger, no approved-day bypass. Archived oil uses an additive source-specific transaction cloned from the existing guarded archived vehicle transaction; prior direct archive price flexibility retained, fixed oil SAR 20. Candidate SQL must pass synthetic tests and be verified against live schema before installation; stage B is not released yet.
