# Air Snatcher website

See [Development Status & Product Rules](DEVELOPMENT-STATUS.md) for the feature checklist, current verification boundaries and permanent product rules.

Static public website files for Cloudflare Pages.

## Files
- `index.html` — public homepage
- `login.html` — Firebase authentication page (existing API/auth flow retained)
- `site-settings.js` — central public contact/company settings
- `about.html`, `contact.html` — company information and contact pages
- `privacy-policy.html`, `terms.html`, `cookie-policy.html`, `disclaimer.html` — starter legal pages
- `as-logo.webp` — site logo

## Updating contact details
Edit `site-settings.js`. The primary, support and business email currently use `cursedrops@gmail.com`. Phone, address and social URLs are blank until confirmed.

## Deployment
Upload/replace these files in the existing GitHub repository on the `main` branch. Cloudflare Pages should deploy from the connected branch automatically.

## Advanced scheduled publishing

Saved drafts and templates can be submitted to the Primary Super Admin for review. The owner can approve or reject with a review note; the decision is recorded in the activity log. Approval is a governance checkpoint only and never triggers publishing automatically. Users still choose when and where to publish.

Approved requests now return their saved content only to the requesting User. The Primary Super Admin approval queue also resolves each request's linked campaign name and start/end dates, so reviewers can assess content against its campaign window without relying on an internal campaign ID. Campaign workspaces also display a six-stage publishing milestone view: campaign brief, content production, approval, publishing readiness, delivery and campaign wrap-up. Readiness is derived from the User's existing campaign metadata, drafts, approval records, scheduled-post records and task deadlines. It highlights overdue review/work items and failed scheduled posts, recommends the next operational step, and never auto-approves, publishes, changes campaign status or marks work complete. Primary Super Admin campaign oversight includes a task completion percentage alongside aggregate deadline risks.

Campaign workspaces now support operational task planning with workstreams (content, design, review, publishing, analytics or other), priority (low/normal/high/urgent), a free-text assignee label, a work due date and a separate review deadline. The assignee label is descriptive only and does not create an account or grant access. Task lists sort urgent/high-priority work first, expose overdue work and review deadlines, and include the additional planning fields in CSV exports. Primary Super Admin campaign oversight shows aggregate high/urgent, overdue-work and overdue-review counts without exposing task descriptions. Existing task records receive additive defaults through lazy D1 column migrations; no existing task rows or campaign records are reset.

The User dashboard includes a campaign content planner with per-campaign draft, pending-review, approved, queued, published/partial, template and rejected counts. It flags three planning gaps (no saved draft, no review request, no scheduled post), supports filters for all campaigns, active campaigns or campaigns with gaps, and provides shortcuts to open the campaign composer or load its latest saved/approved content. Planner data is read-only and is assembled from existing library, approval and schedule records; no media is copied and no automatic publishing occurs. The approval history shows a dedicated “Load approved content into composer” action for approved items; it restores shared copy, link/image URL, platform and account overrides, selected account IDs, YouTube channel settings and campaign association. The User must review the composer and choose whether to publish or schedule; loading an approval never publishes or schedules automatically. The approval API parses the saved content server-side and remains scoped to the authenticated User.

Saved content preserves chosen account IDs, account-specific copy for supported providers, and per-YouTube-channel title/description customizations. Loading a reusable template lets the User change the active campaign association before scheduling or publishing, so the same approved content framework can be reused across campaigns without copying uploaded media.

The campaign-aware calendar also includes an active-campaign workload summary with queued/paused/processing counts, the next upcoming scheduled post, and campaign end-date warnings (deadline passed or within seven days). Scheduled agenda cards show the linked campaign deadline when available. This is an informational planning aid and does not change campaign status or automatically move posts. The scheduling form previews the selected campaign's start/end window, queued workload and proposed recurring date range. Posts before a campaign start date or after its end date trigger a server-enforced confirmation step; the User can cancel or explicitly continue. The backend checks every recurrence occurrence against the linked campaign dates, so bypassing the browser warning cannot silently schedule outside the campaign window. Campaign deadlines are never changed automatically. The same campaign-window confirmation also applies when bulk-moving or duplicating queued posts. Date comparisons use each schedule's saved IANA timezone (and the current schedule request's selected timezone), avoiding UTC-midnight shifts around campaign boundaries. The confirmation is separate from the existing same-account 10-minute conflict confirmation, so both can be reviewed in one operation.

The scheduled publishing calendar is campaign-aware: users can assign a schedule to an active campaign, filter the daily/weekly/monthly agenda by a specific campaign or unassigned posts, and see the campaign name on each scheduled item. The schedule API returns campaign metadata through a user-owned join, and calendar history is capped at 500 recent records. Campaign associations remain optional; existing queued records are not rewritten.

Campaign duplication now supports optional copying of creator task structure and campaign-linked saved drafts/templates. New copies always start as DRAFT, campaign dates reset, copied tasks restart as TODO without due dates, and no publishing history or uploaded media is copied. Plan campaign/task limits and campaign usage controls are enforced before creation; copied content is linked to the new campaign.

A persistent User content library stores up to 100 drafts and 100 reusable templates per account. Items save shared text, links, optional public media URLs, YouTube text settings, supported-platform overrides, campaign association and selected connected-account IDs; uploaded media files are never stored. Users can load a draft/template into the unified composer, change its campaign association, review currently connected accounts and then publish or schedule through the existing provider-safe workflows.

Bulk queue management is available from the User calendar for up to 20 selected queued posts: replace the common caption and shared links across the selection (platform/account-specific overrides are retained), duplicate the selected batch, move it to a new first publish time (preserving gaps between posts), or cancel it. Bulk move and duplicate enforce the same 5-minute/90-day horizon and 30-queued-post cap, and check same-account conflicts within 10 minutes. Conflicts require explicit confirmation. Bulk actions are ownership-scoped and audited; completed, failed, processing, and already-cancelled posts cannot be changed in bulk. from the User calendar for up to 20 selected queued posts: duplicate the selected batch, move it to a new first publish time (preserving gaps between posts), or cancel it. Bulk move and duplicate enforce the same 5-minute/90-day horizon and 30-queued-post cap, and check same-account conflicts within 10 minutes. Conflicts require explicit confirmation. Bulk actions are ownership-scoped and audited; completed, failed, processing, and already-cancelled posts cannot be changed in bulk.

The User scheduler supports one-time, daily, weekly, and monthly batches. Recurrence is expanded at creation into independent queue entries (up to 20, within the existing 90-day scheduling horizon), so every occurrence uses the existing scheduler, per-account delivery tracking, and safe retry rules. Local date arithmetic is performed in the browser's detected IANA timezone and each occurrence is stored as an ISO UTC instant; monthly dates are clamped to the last valid day of shorter months.

The API stores the timezone and recurrence batch metadata in each schedule payload, enforces the existing 30-queued-post limit, and checks selected accounts for queued posts within a 10-minute window. Conflicts require explicit user confirmation; they are never silently merged or overwritten. No media copies are retained.

## Important
The legal pages are starter drafts, not legal advice. Review and adapt them to the actual deployed data collection, cookies, business entity and applicable laws before launch.

## Backend foundation (Cloudflare Pages + D1 + Firebase)

The Pages Function is in `functions/api/[[route]].js`. It provides:
- `GET /api/config` — returns the public Firebase web configuration.
- `POST /api/bootstrap` — verifies the Firebase ID token and creates a normal user profile if one does not exist.
- `GET /api/me` — verifies the Firebase ID token and returns the signed-in user's profile.

### Required Cloudflare setup
1. Keep the existing Air Snatcher D1 database and its `AIR_SNATCHER_DB` binding in the existing Pages project. Do not create a replacement database or re-run `schema.sql` against populated production data; runtime changes must remain additive.
2. In the Pages project, add a D1 binding named `AIR_SNATCHER_DB` pointing to that database.
3. Add these Pages environment variables (Production, and Preview only if needed): `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID`, `FIREBASE_MESSAGING_SENDER_ID`, and optionally `FIREBASE_STORAGE_BUCKET`.
4. Set the Firebase project ID to the exact project that issues the sign-in tokens. Enable Email/Password and Google providers in Firebase Authentication if those methods are intended.

The Firebase web config values are public client configuration, not server secrets. Never put Firebase Admin private keys or service-account credentials in browser code. The first account is created with role `USER`; no user can self-assign administrator access. Assign `SUPER_ADMIN` only through a trusted, authenticated administrative process.

The login/dashboard API is not operational until the D1 binding and Firebase variables above are configured in Cloudflare.


## Social account and manual creator profile onboarding

Standard User accounts must accept the current Terms/Privacy policy before entering the User workspace. Social OAuth connections are optional and are offered only for currently supported providers. Creators can add public social profile URLs manually in Creator Hub; Facebook and Instagram are manual-profile and proof-link platforms only, with no Meta OAuth, publishing or insights integration. Campaign tasks can be started after a matching public profile link is added, and creators submit a public post URL for Primary Super Admin review. Primary Super Admin and staff workspaces remain separate. The gate is enforced by the authenticated API, not only by a client-side redirect.

The OAuth implementation is additive and creates its own D1 tables at runtime. Existing users, campaigns, owner records and existing D1 data are not reset. OAuth accounts remain available for supported publishing/insights providers. Creator profile links are stored separately in `reward_social_accounts`; they are public URLs, not proof of ownership or API authorisation. Campaign task rewards are awarded only after the creator submits a public post/proof URL and the Primary Super Admin approves it. OAuth access/refresh tokens are encrypted before storage using `SOCIAL_TOKEN_ENCRYPTION_KEY`; never expose this key or provider client secrets to browser code.

### Cloudflare Pages environment secrets

Configure these for Production (and Preview separately if you intend to test on preview URLs):

- `SOCIAL_TOKEN_ENCRYPTION_KEY` — a high-entropy secret of at least 32 characters.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` — YouTube channel access through Google OAuth.
- Facebook and Instagram integrations have been retired. Do not configure Meta credentials for this release.
- `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`.
  
Register this exact OAuth callback URL in each provider's developer console:

`https://air-snatcher.pages.dev/api/social-auth/callback`

For a Cloudflare Pages preview, register that preview origin's matching callback URL as well. Do not enable a provider until its credentials, redirect URI, requested scopes and app review requirements are configured. Provider availability is automatically shown as unavailable until the required credentials and token-encryption secret exist.

### Provider limitations

- YouTube connects the channel selected by the Google account's OAuth consent.
- Twitch connects the account explicitly authorised on that provider's consent screen.
- Mastodon uses per-instance OAuth app registration; users enter their own public HTTPS server domain.
- Bluesky connects with a dedicated Bluesky App Password (never the user's main password). The password is used only to verify the account; the resulting access and refresh session tokens are encrypted at rest. Session refresh and publishing use the official AT Protocol endpoints, with rate-limit pauses enforced from `Retry-After`.
- A shared email address does not enumerate accounts on other platforms. Users must authorise each provider separately.
- Tokens remain server-side and are not returned by the API. Disconnecting removes the saved account and encrypted token from Air Snatcher; users can also revoke access in the provider's own security settings. The connection manager also displays token-expiry health and publishing-permission readiness, with a reconnect action when the saved authorisation needs attention. The account-status API returns only the health/readiness result and does not expose raw OAuth scopes or provider account identifiers; token values remain server-side.


## Integrated production release notes

- The User workspace, Primary Super Admin workspace, campaign API, social OAuth API and creator rewards API share the existing Firebase identity and D1 user records.
- Creator reward accounts are read from authorised `social_accounts` rows joined to encrypted-token records. A task is only shown and can only be started when the user has authorised that exact platform.
- Creator campaign task platforms include YouTube, Facebook, Instagram, TikTok, X, Reddit, Bluesky, Twitch and Mastodon. Facebook, Instagram, TikTok, X and Reddit use manual public-link proof and admin review; they are not OAuth/API integrations.
- Direct publishing is available where officially supported: YouTube video upload, Bluesky posts and Mastodon statuses. Twitch provides channel insights, not general-purpose post publishing. Facebook and Instagram OAuth, publishing and insights integrations are retired.
- Multi-account and scheduled publishing supports Bluesky and Mastodon; YouTube video publishing remains in its dedicated panel. YouTube video upload remains in its dedicated panel because scheduled video media requires a separate durable media-storage workflow. The unified User composer supports shared captions, per-platform overrides and per-account overrides; queued posts can be edited, rescheduled, cancelled or retried for accounts without confirmed successful results. Creating, editing, cancelling, retrying and processing scheduled posts, plus immediate multi-account publish attempts, are recorded in the User's activity/security history without storing media files. Provider-pause deferrals and confirmed resumes are also recorded there. Scheduled publishing now creates an IMPORTANT in-app notification for published, partial, failed, deferred and resumed outcomes; these transactional notices are not disabled by the general-announcement preference. The User dashboard includes publishing analytics for overall attempts, published/failed totals, success rate, platform performance, daily activity and schedule statuses, plus connected-account performance and campaign-wise publishing reports (including unassigned campaign activity). Account insights show recorded success/failure counts, latest activity and the latest recorded error; campaign reports include per-platform attempt breakdowns. The Primary Super Admin analytics page adds cross-user account-level and campaign-level delivery summaries for eligible standard User accounts. The Primary Super Admin schedule monitor adds cross-user account delivery totals, success rate and provider breakdowns; the detailed post monitor remains read-only. Daily, weekly and monthly agenda views include status filtering and per-account delivery links/errors, while the Primary Super Admin monitor remains read-only and includes each account's delivery result. Publishing history stores captions/metadata, result states and provider post URLs only; uploaded media is sent to providers and is not retained as a permanent AIR SNATCHER media library. Scheduled runs use the existing authenticated GitHub Actions schedule (every five minutes, processing up to two due queue items per run) and may be delayed; the scheduler secret and existing Pages environment credentials must be configured. Provider HTTP 429 responses with a persisted official Retry-After/reset pause defer the queued post until that reset; an unknown reset keeps it deferred indefinitely. Once the pause expires or the Primary Super Admin verifies and clears it, the scheduler resumes the queued post. The User calendar and Primary Super Admin monitor label these jobs PAUSED without changing the database's existing schedule-status constraint. If the scheduler secret is missing, the workflow now fails visibly instead of silently leaving posts queued. When a batch has already published successfully to some accounts before a provider pause, those confirmed-success accounts are removed from the pending target list and retained in the original target snapshot/history; only unconfirmed accounts are automatically resumed, preventing known-success duplicates.
- Multi-account publishing supports shared copy and supported-provider overrides; YouTube channels can have separate titles and descriptions per channel.
- Creator Hub includes an editable creator portfolio, a shareable public portfolio page, optional social-channel visibility, creator discovery, private collaboration requests, an opt-in leaderboard and a creator verification workflow reviewed by the Primary Super Admin.
- Accepted creator collaborations include a private project conversation with persistent text messages, participant-only access, hourly send limits and in-app notifications for invitations, status changes and new messages.
- User notification preferences let each standard User opt out of general platform announcements; important account and security notices remain enabled. The user's announcement preference and its update timestamp are included in the personal JSON data export.
- Users can submit and cancel pending account-closure requests from Account Settings. The Primary Super Admin reviews each request; approval suspends account access while retaining transaction, security and audit records. Closure request history is included in the user's personal data export.
- Verified email changes synchronize the User identity and Primary Super Admin email records atomically in D1 and write an audit event; the Firebase verification link must be completed before the backend identity is updated. Preferences are stored per user in D1 and default to enabled for existing accounts.
- User support requests now use private multi-message threads. Existing one-time owner replies are migrated into conversation history on first access; users can reply until a request is resolved, and the Primary Super Admin can continue the conversation while updating its status. Primary Super Admin replies and support-status changes are recorded in both the owner audit trail and the affected User's own activity history using minimal event metadata; account-closure decisions are recorded in both histories without copying private review notes into the User event.
- Creator verification submissions notify active Primary Super Admin accounts; approval or rejection sends the creator an in-app notification. Creator public social-channel privacy is enforced by both public portfolio API paths.
- User Account Settings includes a personal JSON data export covering profile, campaigns and tasks, social connection metadata, publishing history and queued/scheduled post metadata, wallet and reward activity, Creator Hub messages, notifications and preferences, support conversations, account-closure history, accepted policy version, membership enquiries, payment receipt metadata and the User's own account activity/security audit history. The User activity history also records Primary Super Admin support updates, closure decisions, membership enquiry decisions, verified payment records, plan activations, entitlement changes and account status changes, with sensitive owner-only review notes and payment references excluded from User-visible event metadata. The Account Settings page also displays the latest 30 account activity/security events with a manual refresh; event details and private credentials are not rendered. The audit trail records profile edits, announcement preference changes and account-closure request cancellations, without storing profile field values in event details. Support ticket creation and user replies are also recorded with ticket references and minimal metadata; message bodies are not duplicated into the audit log. Export deliberately excludes OAuth tokens, password hashes, private credentials and stored media files.
- Creator portfolio visibility, leaderboard participation and connected-channel display are independently controlled by the creator. Public pages never expose account email addresses or OAuth tokens.
- Provider API access remains free-only. Missing usage/reset signals, unknown quota state or exhausted free limits fail closed; no paid fallback or automatic recharge is used.
- Production deployment is not considered complete until GitHub Actions checks pass, Cloudflare Pages reports a successful deployment, `/api/health` confirms the D1 binding, Firebase sign-in works on the production domain, and a real user can complete the signup → login → campaign → authorised social account → task → verified reward flow.
- Do not re-run the original `schema.sql` against a populated production database as a reset procedure. Use only reviewed additive migrations and preserve the existing `AIR_SNATCHER_DB` binding and `SOCIAL_TOKEN_ENCRYPTION_KEY`.



## Global Creator Campaign Marketplace

The existing Cloudflare Pages app now includes a same-site creator marketplace:
- `marketplace.html` — discover open brand campaigns, apply with a creator pitch/profile link, track decisions and submit published-work URLs.
- Brand workspace — create campaigns, define platforms/deliverables/compensation, review applicants, shortlist/accept creators and approve or request changes to submitted work.
- `marketplace-admin.html` — Primary Super Admin oversight to review all marketplace campaigns and pause or close campaigns, with moderation recorded in the activity log.
- `functions/api/marketplace/[[route]].js` — Firebase-authenticated Pages Function endpoints; all marketplace data is stored in additive D1 tables (`marketplace_campaigns`, `marketplace_applications`, `marketplace_submissions`). Existing user and campaign data is not reset.
- Active standard User accounts can act as creators and brands in the same workspace. Owner/staff identities are excluded from the standard marketplace.
- Campaign compensation is informational; creators and brands arrange payouts directly. No payment gateway or escrow is connected.
- Facebook and Instagram account connection/API routes are disabled. Campaigns can still accept public proof URLs for those networks without Meta OAuth or Meta API calls.

Run `node scripts/check-marketplace.mjs` for marketplace release checks. The integrated workflow also syntax-checks both marketplace pages and smoke-tests the marketplace pages plus the unauthenticated API boundary.
