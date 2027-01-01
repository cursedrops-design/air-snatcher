# Air Snatcher — Universal Brand Marketing Network

## Product vision

Air Snatcher is a marketplace-neutral operating layer between brands and the marketplaces/creator networks they choose. A brand manages its portfolio of products, goals, budgets, campaigns, creator relationships, approvals and performance from one workspace. It can use Air Snatcher's own creator marketplace and connect external marketplaces through approved integrations.

The product must not claim that every marketplace is connected. A connector is available only when Air Snatcher has a documented, permitted integration path (official API, approved OAuth app, partner API, or an explicitly limited manual workflow).

## Differentiation

The defensible product combination is:

1. **Product Marketing Passport** — a reusable, versioned record per product: positioning, audience, approved claims, assets/URLs, markets, language, restrictions, disclosure requirements, budget and campaign history.
2. **Marketplace-neutral campaign orchestration** — one campaign brief can be adapted into marketplace-specific work packages while retaining a single source of truth for goals, approvals, budget and reporting.
3. **Marketplace choice and routing** — brands compare eligible connected marketplaces using transparent signals (audience fit, geography, format support, estimated cost if known, delivery history and integration capability). No fabricated reach, price or ROI estimates.
4. **Unified creator and partner workflow** — applications, shortlists, contracts/terms, deliverables, proof links, review notes and direct-payment references are linked to the product and campaign.
5. **Cross-marketplace measurement** — normalize only metrics actually supplied by a source; show source, timestamp, attribution method and missing-data warnings. Never present incomparable metrics as directly equivalent.
6. **Open partner API** — brands, agencies and marketplaces can integrate using scoped API clients, webhooks, tenant isolation, audit trails and plan entitlements.

## Operating model

Brand → Product Portfolio → Campaign Brief → Marketplace Selection → Marketplace Work Packages → Creator/Partner Delivery → Brand Review → Results & Attribution → Reusable Learning.

A brand may choose:
- Air Snatcher's first-party creator marketplace.
- External marketplaces that Air Snatcher has officially integrated.
- A brand-owned integration using credentials the brand is authorised to provide, but only for supported connector types.

A marketplace may apply to become a partner. Owner approval is required before it is marked as an active, usable connector.

## Roles and tenancy

- **Primary Owner:** approves partners, controls connector availability, plan entitlements, platform-wide limits, pricing, abuse controls and audit review.
- **Brand owner/admin:** manages only its own organisation, brands, products, campaigns, team and API clients.
- **Brand team member:** receives role-scoped access to assigned brands/campaigns.
- **Agency:** manages multiple client workspaces only with explicit client authorisation; client data remains isolated.
- **Marketplace partner:** manages only its own integration metadata and permitted event exchange; cannot browse unrelated brands or creators.
- **Creator:** sees only campaigns they are eligible for, have applied to, or are participating in.

## API product

API access is sold by Air Snatcher as a subscription entitlement; this is separate from paying a third-party API provider. The platform must remain $0-infrastructure-first and must not silently call paid APIs or introduce paid services. External marketplace API charges, if any, must be disclosed and approved before enabling that connector.

API client scopes (examples):
- `products:read`, `products:write`
- `campaigns:read`, `campaigns:write`
- `marketplaces:read`, `marketplaces:connect`
- `creators:read`, `applications:read`, `applications:review`
- `deliverables:read`, `deliverables:review`
- `analytics:read`
- `webhooks:manage`

Security requirements:
- Separate clients per organisation/integration; hashed secrets shown only once.
- Scope allowlists, tenant/organisation ownership checks on every request, key revocation and rotation.
- Plan-derived quotas enforced server-side with atomic D1 usage accounting; fail closed when entitlement/quota state is unknown.
- Rate limits per key and organisation, daily/monthly usage ledger, request IDs, minimal audit metadata and abuse controls.
- Never expose private OAuth tokens, payment instructions, creator private contact data or another tenant's records.
- High-risk operations (budget commitments, creator acceptance, payment confirmation, destructive actions) require appropriate role permissions and explicit confirmation.
- Signed webhooks with replay protection, delivery history and secret rotation.

## Membership and monetisation

The existing VIP/plan catalogue remains the source of truth. Do not invent or hardcode new membership prices or quota values in feature code. Add a reviewed entitlement map so each plan can configure:
- API requests per minute/day/month.
- Active API clients and team seats.
- Product and campaign counts.
- Connected marketplace count.
- Webhook endpoints and delivery volume.
- Analytics retention/export features.
- Enterprise overrides and add-on packages.

Owner controls all commercial values. A paid API plan means Air Snatcher charges its customer for access; it does not authorise Air Snatcher to spend money on external APIs. No automatic top-ups, hidden overages or paid-provider fallback.

## $0 operating constraints

- Retain the existing Cloudflare Pages + Pages Functions + D1 + Firebase architecture.
- No separate paid server, paid API provider, paid AI fallback, R2/S3, or automatic third-party billing.
- Prefer official free APIs, public documented endpoints where permitted, and partner-provided credentials.
- Every connector has a cost/terms record: free/paid, rate limit, required review, supported operations, data returned and last verification.
- If a connector requires payment or approval not yet obtained, show it as unavailable/pending rather than simulating success.
- Free-tier capacity is not unlimited. Apply quotas, backpressure, caching where permitted and transparent degraded states.

## Delivery phases

### Phase 0 — Product and data-contract foundation
- Freeze the product model, tenancy boundaries, permission matrix, API scope catalogue and plan-entitlement contract.
- Audit existing brand/marketplace, membership and API-key implementations before schema changes.
- Additive migrations only; preserve all existing D1 records and workflows.

### Phase 1 — Owner Network Control Centre
- Partner applications and review queue.
- Marketplace connector directory with status: proposed, awaiting approval, sandbox, active, paused, retired.
- Connector capability/cost/terms metadata.
- API client approvals, scopes, plan quotas, usage and audit views.
- Existing Owner menu/theme/layout must be preserved except the requested navigation entry.

### Phase 2 — Brand Portfolio Workspace
- Organisation and multi-brand workspaces.
- Product Marketing Passports.
- Team roles and client-authorised agency access.
- Marketplace comparison and connection setup.

### Phase 3 — Campaign Orchestration
- One product brief → marketplace-specific work packages.
- Campaign status synchronization where connector permissions allow.
- Unified application, creator, deliverable and review workflows.
- Human approval for external actions and spend.

### Phase 4 — Public Partner API and Webhooks
- Versioned REST API, scoped keys, plan-based quota enforcement, docs and test console.
- Signed webhooks, retries, replay protection and event logs.
- Partner onboarding and sandbox credentials.

### Phase 5 — Unified Intelligence
- Cross-marketplace performance normalization with provenance.
- Transparent attribution methods and confidence/missing-data labels.
- Recommendations based only on observed, permitted data.

## Acceptance criteria

- Existing Creator, Staff and Owner workspaces remain separated.
- Existing marketplace campaign/application/submission workflows continue to work.
- No tenant can read or mutate another tenant's data by changing IDs.
- No API endpoint trusts client-supplied plan names or quotas.
- Plan limits are read from the server-side entitlement source and enforced atomically.
- Every external connector accurately declares its permission, cost, rate limit and supported operations.
- No fake integration, fake creator metric, fake delivery, fake ROI or automatic publishing is introduced.
- No existing plan pricing/FX logic is changed without explicit approval.
- All database changes are additive and have regression tests.
- A feature is not called live until CI, Pages deployment, D1 health and real authenticated browser tests are confirmed.

## Current implementation boundary

This document is the approved product blueprint, not a claim that the above phases are already implemented. The existing Air Snatcher marketplace and existing Developer API key-management UI are foundations, not proof that external marketplace integrations or the complete enterprise API are live.
