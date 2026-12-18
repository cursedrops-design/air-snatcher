# AIR SNATCHER — Integrated Rebuild

## Purpose
Consolidate the existing AIR SNATCHER source, uploaded assets, accumulated product requirements, and feature work into one coherent Cloudflare Pages application. This rebuild is developed on `rebuild/integrated-platform-dec-2026`; production `main` is not replaced until release checks pass.

## Source of truth and deployment
- Repository: `cursedrops-design/air-snatcher`
- Runtime: the existing Cloudflare Pages project `air-snatcher` and its Pages Functions.
- Database: the existing D1 database through the existing `AIR_SNATCHER_DB` binding. Never reset, recreate, or replace it.
- Authentication: existing Firebase Authentication integration, with server-side authorization enforced by Pages Functions and D1.
- Preserve current public URLs, uploaded logo/assets, legal pages, existing user data, and all existing working features.

## Product areas to consolidate
1. Public B2B marketing website: campaigns, audience engagement, customer acquisition, measurement, resources, company/legal pages. Do not advertise coins, signup bonuses, or reward farming on the public homepage.
2. User workspace: secure account creation/sign-in, profile and editable unique username, account settings, campaign planning, campaign tasks, content drafts, approvals, scheduled publishing, social account connections, analytics, reports, help and support.
3. Primary Super Admin: separate protected entry and workspace; user and campaign oversight; campaign/task/content governance; social provider and quota monitoring; platform settings, branding and themes; audit logs; support; controlled account and wallet/reward administration where retained.
4. Super Admin: future role only. It must be permission-scoped by the Primary Super Admin and must never inherit unrestricted owner access.
5. Social integrations: YouTube, Facebook, Instagram, Twitch, Bluesky, Mastodon and supported future providers. OAuth identity, callback, token storage, account verification, permissions, publishing and status reporting must be consistent and fail safely.
6. Publishing: user-controlled drafts and schedules, explicit review/approval gates where configured, due-job scheduler, retry/idempotency handling, clear delivery states, and no silent or unintended publishing.
7. Measurement: campaign activity, visits, clicks, publishing delivery, task/review health, daily/weekly trends, equal-period comparisons, exportable reports and owner watchlists.
8. Existing engagement/rewards functionality: preserve compatible user, admin and D1 functionality, but keep it out of public B2B marketing messaging. One central user wallet if the feature remains enabled; server-side verification and one-time awards only.
9. Security and account lifecycle: separate forgot-password and change-email flows; verified new email before identity change; retain user ID, username, campaigns, wallet and history; role separation; secure sessions; server-side permission checks; no SQL/query console for users or staff.
10. Provider quota policy: use official free access only. Pause requests when free quota/rate limits are exhausted; resume only when reset or Retry-After is confirmed. Never use paid fallback, pay-per-use or auto-recharge.

## Rebuild rules
- Consolidate behavior rather than blindly concatenating duplicate files or scripts.
- Preserve the existing D1 schema and use additive, backward-compatible migrations only.
- Do not expose secrets in frontend code, commits, logs, or chat.
- Do not claim a provider integration is live unless its OAuth configuration and end-to-end flow are verified.
- Do not claim deployment success based on GitHub CI alone; Cloudflare Pages deployment and live production smoke checks are separate release gates.
- Keep changes isolated on this rebuild branch until the integrated release is ready.

## Release gates
- HTML and JavaScript syntax checks across all pages and Pages Functions.
- D1 schema compatibility against a copy/fixture, with no destructive migration.
- Authentication and role authorization checks for User, Primary Super Admin, and permission-scoped Super Admin.
- OAuth start/callback/account verification checks for each configured provider; publishing remains disabled when provider policy/quota does not permit it.
- Scheduled publishing idempotency, authorization, retry and quota-pause checks.
- Campaign analytics and report consistency checks.
- Public page, Firebase config, API health and existing D1 binding smoke checks.
- Cloudflare Pages production deployment confirmation followed by live smoke tests.
