# Company migration and old-system decommission plan

Status: planning/runbook only. This document does not schedule a migration, send email, change DNS, disable production services, or delete data.

## Agreed operating policy

- The new company name, official sender email, and new official website URL must be confirmed before customer notices are sent. The new URL must use the new company identity and must be verified (DNS, HTTPS certificate, and working login) before it is announced as the official destination.
- Notify existing users and brands by email before the migration. Each notice must state the migration date/time with timezone, estimated service interruption/duration, new company name, new official website URL, new official contact email, and support route. Do not invent dates or downtime estimates; the owner must set them after a tested migration rehearsal.
- Migrate the required user, brand, account, and business records to the new system, preserving stable identifiers and relationships wherever compatible. Verify counts and integrity before switching traffic.
- After the migration is verified and the owner authorizes cutover, manually cancel all old-system campaigns. Brands will create fresh campaigns in the new system; do not silently carry old campaigns forward or auto-create replacements.
- At cutover, disable the old application's write/API/authentication paths and stop old integrations. The old public domain may serve only a minimal migration notice or redirect to the verified new URL for a short transition, if the owner chooses; it must not expose the old application or data.
- Start a 30-day retention countdown at the verified cutover/shutdown timestamp. After 30 full days, permanently delete the old system's remaining database and copies only after the owner confirms that the new system is stable and required records are present. This is a controlled decommission step, not an unattended destructive timer.
- Revoke old credentials, sessions, OAuth grants, API keys, webhook secrets, and service access as part of cutover or immediately after their replacements are verified. Rotate any credential that may have been shared with the old environment.
- Remove old DNS routes, Pages deployments, Pages Functions, D1 bindings, scheduled jobs, and repository/environment secrets only after the replacement routes are confirmed and the owner approves the shutdown checklist.

## Pre-migration verification gates

1. Confirm the new legal/company display name, sender email, support email, new domain, and the person authorized to approve the cutover.
2. Verify new-domain ownership, DNS, HTTPS, redirects, email sender authentication/deliverability, and all public links.
3. Inventory data stores and integrations: D1 tables, Firebase Authentication identities, social OAuth connections/tokens, campaign and brand records, user profiles, wallet/coin ledgers, membership/payment request history, proof/attachment locations, audit records, and any external provider state.
4. Take an encrypted, access-controlled backup of the source data and record its timestamp and integrity checks. Keep secrets out of email, source control, and migration logs.
5. Rehearse migration against a non-production copy. Record source/target row counts, stable-ID mapping, foreign-key/orphan checks, and ledger reconciliation results.
6. Verify sign-in on the new system. Firebase passwords and sessions must not be assumed portable; use a supported identity migration or a secure password-reset/re-authentication flow. Social OAuth grants may require users to reconnect if provider app ownership, redirect URIs, scopes, or client IDs change.
7. Confirm campaign cancellation procedure and notify brands that they must create new campaigns in the new system.
8. Prepare rollback criteria and a time-bounded rollback procedure before cutover.

## Cutover checklist

- Owner explicitly approves the final cutover.
- Pause writes briefly and take the final source snapshot.
- Run the rehearsed migration and verify critical entities and relationships.
- Reconcile balances/ledger entries and payment/membership history; never infer wallet balances from UI totals.
- Verify a sample of user and brand logins, permissions, connected accounts, and essential workflows.
- Manually cancel old campaigns and verify the new system has no unintended copied campaigns.
- Switch the official domain and links only after the new system passes checks.
- Send the completion email with the verified new website link and actual completion time.
- Disable old application writes, API routes, authentication entry points, and integrations.
- Record the exact UTC cutover/shutdown timestamp; this starts the 30-day retention period.

## Day-30 deletion gate

Permanent deletion requires all of the following:

- At least 30 full days have elapsed since verified cutover/shutdown.
- The new system is stable and the owner has confirmed the migration results.
- Required business, financial, legal, and security records have been retained in the new system or another approved archive in accordance with applicable retention obligations.
- The owner explicitly approves deletion.
- A deletion inventory covers the old D1 database, exports/backups, file/attachment locations, logs, caches, provider credentials, and any copies held by connected services. Deletion must include scheduled/retained backups where the provider allows it; document any provider retention window that cannot be shortened.
- Confirm that deletion will not affect the new system, its database, its credentials, or its backups. Use exact old-resource identifiers; never run broad account-wide deletion commands.
- Record a minimal decommission audit (date, resources removed, approver, and verification) without retaining personal data or secrets.

## Important limitations and safety rules

- Do not delete or overwrite the existing production D1 database as part of ordinary deployment. The new system must have its own explicitly identified target resources before any migration is attempted.
- Do not email passwords, access tokens, API keys, private keys, or payment secrets.
- Do not claim that Firebase passwords, OAuth tokens, uploaded proofs, or provider-side records transferred until each has been verified.
- Email delivery requires a configured, tested sender/provider and domain authentication. No mail provider or sender identity is selected by this runbook.
- The new company name, new domain, new sender address, migration date/time, estimated downtime, and support contact remain owner-provided inputs. No placeholders should be sent to customers.
- This runbook is not a legal retention determination. Financial, tax, dispute, privacy, and statutory records may need to be retained even after the old application is deleted.
