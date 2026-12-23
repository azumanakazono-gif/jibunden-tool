# Private ledger owner-pull spike
Do not apply this staging migration in production yet. Do not deploy Apps Script as a new web app.

A bound Apps Script owner trigger initiates requests to the application (never the reverse). The sheet stays private. The worker can claim one signed, already-authorized job and deliver one result for its specific lease. It shares the legacy script lock. No caller is allowed to enumerate or read someone else's jobs. A failed or timed-out lease is not silently rerun; route handlers must reconcile or use their existing proposal idempotency semantics first.

Before activation:
1. Integrate the worker API and the authenticated single-account queue clients; display pending saves until verified.
2. Configure an isolated synthetic workbook and verify owner authorization, stale leases, retry/duplicate behavior and read/write roundtrip.
3. Request authorization for an outbound Google trigger only, with no public Google deployment and no change to the existing legacy URLs. Verify worker delivery and rollback before enabling any production route. Keep JIBUNDEN_LEDGER_TRANSPORT unset until this is done.
4. Add short queue retention and operator recovery checks before using real data. Never put customer name, address, or documents in the queue.

Index-only synthetic trial: stage the migration and the bound trigger in a separate
synthetic file, pin that exact file with JIBUNDEN_OWNER_TRIAL_WORKBOOK_ID, and
keep the trial disabled outside this isolated verification. The trial route
returns “pending” rather than reporting a save; this build deliberately does
not make the new general UI ready under owner-pull. No calculator or payment
writes are sent through this trial, and it does not change old deployments.
