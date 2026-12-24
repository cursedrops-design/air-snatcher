# Air Snatcher — Development Status & Product Rules

Last reviewed: 24 December 2026  
Production app: https://air-snatcher.pages.dev/  
Repository: https://github.com/cursedrops-design/air-snatcher

## How to read the checkmarks

- [x] **Implemented in the repository** — the feature and its code path exist.
- [x] **Automated checks added** — a relevant test or CI check exists; this does not mean every production user journey has been manually verified.
- [ ] **Production end-to-end verification** — only mark this after a successful deployed test with real authenticated User and Primary Owner accounts.

A repository checkmark is not a claim that a live feature is fully working. Production sign-off requires successful GitHub Actions, a successful Cloudflare Pages deployment, healthy D1/Firebase configuration and real browser testing.

## Latest audit verification

- [x] GitHub validation workflow passed on commit `12fe145`.
- [x] Full production syntax/feature workflow passed on commit `1d47e57`, including AI provider failover tests, membership price/FX tests, public SEO/sitemap checks, desktop/mobile Playwright QA and the deployed Pages/Firebase/D1 smoke test.
- [x] Cloudflare Pages reported a successful deployment for latest commit `12fe145` to preview URL: https://167713c6.air-snatcher.pages.dev/
- [ ] Manual browser Console/Network inspection of the latest preview and a real AI request with production secrets/flags.
- [ ] External Search Console indexing and measured Lighthouse/Core Web Vitals review.

## Product features developed

### 1. Accounts, identity and access
- [x] Firebase email/password authentication and public Firebase configuration endpoint.
- [x] Standard User, Staff/Super Admin and Primary Super Admin role separation.
- [x] Server-side authentication and role checks for protected API routes.
- [x] User onboarding, policy acceptance, profile and account settings.
- [x] Email verification before changing the account email.
- [x] Account closure request, owner review and account suspension workflow.
- [ ] Production sign-in and every role-specific route manually re-verified for this audit.

### 2. User workspace and campaign operations
- [x] User dashboard with campaign, content, publishing, analytics, reports, history, plans, account and support areas.
- [x] Campaign creation, editing, duplication and campaign-linked tasks.
- [x] Task workstreams, priorities, assignee labels, due dates and review deadlines.
- [x] Campaign planning milestones, workload and deadline visibility.
- [x] Content planner, saved drafts, reusable templates and content library.
- [x] Calendar agenda, recurrence, bulk queue actions and campaign date guardrails.
- [x] CSV/reporting support and campaign-linked activity.
- [ ] Full authenticated User journey re-tested on the current production deployment.

### 3. Brand–creator marketplace
- [x] Brand campaign creation with social platforms, requirements, deliverables, deadlines and compensation information.
- [x] Creator discovery, public portfolio, creator profile and applications.
- [x] Brand review, shortlist/acceptance, creator submissions and review/approval decisions.
- [x] Accepted-collaboration private project conversation and in-app notifications.
- [x] Primary Super Admin marketplace oversight and moderation.
- [x] Brand-to-creator direct payment model: brands and creators arrange payment directly; Air Snatcher records workflow references and confirmations.
- [x] No payment gateway, escrow or automatic creator payout is represented as connected.
- [ ] Full real brand + creator browser workflow re-tested in production.

### 4. Social accounts and publishing
- [x] OAuth/account connection framework for supported providers, encrypted server-side tokens and account health.
- [x] YouTube and Twitch account connection; Bluesky App Password connection; Mastodon per-instance OAuth.
- [x] Creator public profile links and manual proof-link support for platforms without API publishing.
- [x] YouTube video upload in its dedicated flow; Bluesky and Mastodon publishing/scheduling.
- [x] Multi-account composer, platform/account copy overrides and YouTube channel-specific metadata.
- [x] Scheduled queue, recurrence, retries, provider pause handling and delivery history.
- [x] User and owner publishing analytics and schedule monitoring.
- [x] No permanent media-library or R2/S3 proof-storage dependency.
- [x] Facebook/Instagram OAuth, publishing and insights are retired; public proof links remain supported.
- [ ] Current production provider credentials, scopes and real publishing permissions re-verified.

### 5. Earn Center, creator rewards and proof review
- [x] Creator task discovery and eligibility based on supported connected accounts or approved public profile links.
- [x] Task start, public proof URL submission and Primary Super Admin review.
- [x] Reward/coin ledger and wallet workflows.
- [x] Owner controls for campaigns, task status, approvals, reports and moderation.
- [x] API-side checks; client-side hiding is not the only access control.
- [ ] Live end-to-end proof submission, owner notification and reward approval re-tested.

### 6. Membership, country pricing and payment instructions
- [x] Global membership checkout request flow with country, plan, currency and billing period.
- [x] Country/currency catalogue and country-wise local price overrides.
- [x] Free daily exchange-rate refresh with source/fetched-time metadata; manual rate overrides are protected from automatic refresh.
- [x] Global base price and country-specific local price handling in minor currency units.
- [x] Owner request inbox, request notifications, per-request encrypted payment instructions, receipt/UTR submission and owner review.
- [x] Membership activation only after Primary Owner verifies the payment.
- [x] Price display regression tests for INR/USD formatting and major/minor conversion.
- [x] Price display logic is frozen by project rule: do not change it without explicit user permission.
- [ ] Real Owner and User membership request, instruction send, proof submit, approve and entitlement checks re-tested in production.

### 7. AI Creator Assistant
- [x] Same-language response behaviour for English, Hindi and Hinglish.
- [x] Creator post, caption, campaign brief, hooks, hashtags and structured thumbnail concepts.
- [x] Cloudflare Workers AI text/image route guarded by explicit free-plan confirmation.
- [x] Gemini free-tier structured-output fallback.
- [x] Secondary Gemini model fallback when the primary model is rate-limited or temporarily unavailable.
- [x] No authenticated Pollinations credit endpoint, paid provider or paid image API is used by the current backend route.
- [x] No Air Snatcher per-user or app-global daily request cap is intended; usage counters are operational only.
- [ ] Production AI request, language quality, 429 fallback and image-generation paths re-tested with the deployed bindings/secrets.

**AI limit that must remain explicit:** free providers still have their own project/account quotas, rate limits and capacity limits. Failover can improve availability but cannot honestly promise unlimited successful generation for every user at every moment while remaining strictly $0. The app must fail safely rather than silently switch to a paid service.

### 8. Notifications, support, audit and privacy
- [x] In-app notifications for important workflow events.
- [x] User notification preferences for general announcements; important security/transactional notices remain enabled.
- [x] Private support conversations and owner replies.
- [x] User activity/security history and Primary Super Admin audit trail.
- [x] Personal JSON data export with sensitive credentials excluded.
- [x] OAuth tokens encrypted at rest and never returned to browser clients.
- [x] Public creator pages do not expose account email addresses or OAuth tokens.
- [ ] Production access-control and privacy checks re-run with real accounts.

### 9. Public website, content and SEO
- [x] Public homepage, About, Contact, Resources, campaign guide and legal information pages.
- [x] Canonical URLs, page titles, meta descriptions, Open Graph/Twitter metadata and one-H1 structure on public pages.
- [x] Homepage Organization, WebSite and SoftwareApplication structured data.
- [x] Authenticated workspace and owner/admin pages excluded from search indexes with X-Robots-Tag headers.
- [x] robots.txt and XML sitemap.
- [x] Sitemap index corrected to valid sitemap-index XML and referenced from robots.txt.
- [x] Homepage and About copy aligned with the actual creator–brand collaboration marketplace.
- [x] Campaign planning guide rewritten for creator marketing and brand collaboration intent.
- [x] Automated public SEO/sitemap integrity check added to GitHub Actions.
- [ ] Search Console indexing, live canonical responses and live sitemap fetch verified externally.

### 10. Speed, reliability and deployment checks
- [x] Cloudflare Pages + Pages Functions + D1 + Firebase architecture retained.
- [x] Static asset cache headers and baseline security response headers added through Pages `_headers`.
- [x] Automated API/module syntax checks and feature regression checks.
- [x] Browser QA and deployed smoke-test scripts exist for public pages, Firebase config, D1 health and unauthenticated API boundaries.
- [ ] Current production deployment confirmed on Cloudflare Pages.
- [ ] Production browser console/network audit completed with real User and Primary Owner sessions.
- [ ] Lighthouse/Core Web Vitals measurements collected from the deployed site.

## Permanent product and development rules

- [x] **$0-only:** do not introduce paid APIs, paid model fallbacks, automatic billing, credit purchases or surprise charges.
- [x] **One app only:** use the existing Air Snatcher Cloudflare Pages project, Pages Functions and D1 database. Do not create a separate API server or replacement database.
- [x] **Preserve production data:** only reviewed additive D1 migrations; never reset or re-run the original schema as a production reset.
- [x] **No fake engagement:** never design campaigns that buy, fabricate or incentivise artificial likes, follows, views, comments or metrics. Respect each platform's policies.
- [x] **Owner authority:** only trusted owner actions can send private payment instructions, verify payment, approve/reject sensitive requests or assign elevated roles.
- [x] **User consent:** no automatic publishing or scheduling without the User's explicit action.
- [x] **Payment safety:** membership activates only after payment is independently verified by the Primary Owner. Do not expose receiving details before request-specific instructions are sent.
- [x] **Currency safety:** country/currency mapping must be country-aware; FX refresh must not overwrite manually entered country prices or manual exchange-rate overrides.
- [x] **Price-display freeze:** keep the tested major/minor conversion and INR formatting untouched unless the user explicitly authorises a change.
- [x] **Privacy:** keep tokens and private payment instructions server-side/encrypted; do not store permanent media proofs in external object storage.
- [x] **Honest status:** distinguish code committed, CI passed, Pages deployed, D1 healthy and real browser workflow verified. Never call a feature live-working based only on a code commit.
- [x] **Performance:** prefer small, targeted changes; preserve existing workflows and avoid adding heavy dependencies without measured benefit.

## Known non-goals / external prerequisites

- No escrow, payment gateway or automatic creator payouts.
- No Meta OAuth, Facebook/Instagram publishing or insights integration.
- No scheduled YouTube video upload until a safe durable media workflow is deliberately designed.
- Social provider OAuth credentials, Firebase settings, D1 bindings, encryption secrets and free-tier AI flags must be correctly configured in the existing Cloudflare Pages production environment.
- Third-party free-tier quotas and outages cannot be eliminated by application code.
