# Private customer master (off by default)

This optional same-origin endpoint is independent of hearing approvals, workspace-wide hearing read privileges, and Google Sheets. Turning it on does **not** migrate legacy records or change any hearing users, cases, settings or grants. Customer rows and case-specific access are in a separate Neon schema. The app role cannot list or manipulate raw customer tables or its own grants. No app/admin grant UI is included.

## Operations

1. Keep the endpoint off. Backup only through approved facilities. Verify isolated `jibunden_interview` database, application-role ownership restrictions, current staff login, and pre/post hearing ACL counts.
2. As the migration owner, run `migration.customer-master.sql`; never with the runtime role. Verify runtime may only execute the two customer functions, has no DDL or broad table privileges, and automatic hearing grants do not create customer grants.
3. As the authorized owner, verify the case and individual Google subject out of band. Explicitly assign customer access with `INSERT INTO jibunden_customer.access_grants(proposal_id,google_sub,can_write) VALUES ($case,$verified_sub,false)` (bind values, never add them to source). An admin viewing customer data also needs an explicit grant for the case. Revoke case access by deleting the specific grant; suspending the staff subject denies even with an existing grant.
4. Test the synthetic case with separate approved editor, reader, unassigned staff/admin and signed-out sessions. No preview or production test should copy a real customer record. Enable `JIBUNDEN_CUSTOMER_MASTER=enforce` only after review; production hearing auth must also already be enforcing.
5. Disable the switch to stop API access without dropping data or hearing grants. Any rollback of migrated customer data must follow approved retention/deletion, not merely disable the feature.

## UI / export integration contract

Mount the standalone client by adding a `data-jibunden-customer-master` element and deferring `/prototypes/appliance-interview/customer-master-client.js`. The main page must emit `jibunden:staff-session-clearing` before any login/logout/account-switch request, and subsequently `jibunden:staff-session-changed` once the request finishes. The client never writes any app state or browser storage. Its same-origin tab notification carries only lifecycle events.

- Internal assigned screen: `GET /api/customer-master?id=…`. The optional address is accepted/stored solely for the private workflow. Update through same-origin JSON `PUT /api/customer-master?id=…` with `{revision,recipientName,address}` (explicit null to clear address). Send the private GET response header `X-Customer-Write-Context` unchanged on that PUT; it is bound to the current signed session and case. On 409 reload and compare; never silently overwrite. Do not persist the payload in localStorage, history/state, browser caches, diagnostics, or public quotes.
- An individually delivered customer slide may request `GET /api/customer-master?id=…&view=recipient-slide` when authenticated and assigned. It returns just `recipientName` and transport status. The output template must never use the address, proposal title, or uncontrolled notes as substitutes; missing access/data means generate unnamed or block output, not fall back to legacy customer values.
- The shared projection must **never** call or copy the private endpoint or name. Use a fresh allowlist object of typed simulation numbers/enums, not a cloned form, state, or arbitrary comments. Keep legacy Sheets reads, copies, public projections, and slide exporters disabled where these guarantees are not yet verified. If legacy PII was already disclosed, this endpoint cannot retract it; fixing old storage/permissions is a separate workstream.
- No roster, requests, case names, or credential values belong in this public repository. Access checks use the verified session subject only. Never pass subject, name, or address in URLs; only the internal case ID and fixed view key.

Synthetic verification: from a clean disposable install add `@electric-sql/pglite` as a test-only dependency without modifying tracked package files; run `node --test scripts/test-private-customer-master.mjs`. Production DB and browser rollout are separate gates.
