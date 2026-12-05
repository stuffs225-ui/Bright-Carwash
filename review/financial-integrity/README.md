# Financial integrity review branch (NOT production)
This branch carries targeted changes to byte-matched original worker report and service worker files plus independent candidate domain helpers. It starts from an available historical Git base, not the complete deployed source. A SHA-1 comparison of the deployment source tree found 159 matching paths, 40 differing paths and 7 missing paths out of 206; never deploy this branch as a production replacement. The original source of every differing/missing path must be recovered and verified before cherry-picking the narrow changes.

## Run
- `npm ci --ignore-scripts` then `npm test`
- `node --test review/financial-integrity/financial-integrity.node-check.mjs`
- Candidate SQL and rollback are deliberately outside automatic migrations. Apply only to an isolated restored database after checking caller compatibility, permissions, and transactions. Never blindly run on production.

## Release gates
1. Verify deployment source and commit provenance; preserve original pricing, roles, offline queue and existing financial rows.
2. Restore a verified encrypted backup into an isolated database. Compare schema, counts, amounts, and attachment coverage. Record successful restore separately from save and checksum verification.
3. Integrate strict actual input and sales-only reconciliation in all manager/worker/API/report callers. Retain existing server calculation and legacy payout protection if confirmed. Test concurrent retries, month-end prior accrual payments, real device delivery, failed closure rollback, and separate worker/manager sessions.
4. Confirm old-tab/new-build recovery and measure mobile performance. These changes only protect explicit amounts and static cache handling; they do not prove end-to-end synchronization, mobile WhatsApp or complete application readiness.
5. Preserve baseline data, stage with isolated credentials, verify and approve release. No production deployment, migration or historical corrections are included here.
