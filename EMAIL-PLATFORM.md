# Air Snatcher Email & Developer Mode

This Cloudflare Pages + D1 module keeps the Owner email dashboard and secure Developer API key management. It does not require a custom domain for the dashboard or API-key administration.

## Current no-domain mode

- Owner can generate, view, and revoke Developer API keys.
- API activity logs remain available.
- The email-send endpoint is intentionally paused and returns `CUSTOM_SENDING_DOMAIN_REQUIRED`.
- No Cloudflare Email Sending domain onboarding, DNS records, sender address, or email-provider secrets are required for this mode.
- A `pages.dev` website URL is not treated as a verified email-sending domain. No email delivery is claimed.

## Deployment

1. Apply `migrations/20270101_cloudflare_email_platform.sql` to the existing `AIR_SNATCHER_DB` D1 database.
2. Keep the existing Pages Functions D1 binding named `AIR_SNATCHER_DB`.
3. Deploy the Pages branch after review. No custom domain or email-provider token is needed for Developer Mode.

## Owner access

All management endpoints require the existing verified Firebase ID token in `Authorization: Bearer <firebase-id-token>`; the caller must resolve as the Primary Owner via `GET /api/me`.

## Developer Mode / API keys

- `GET /api/email/keys`
- `POST /api/email/keys` with `{"name":"My website integration"}`
- `DELETE /api/email/keys/{id}`
- `GET /api/email/logs`

A newly generated API key is returned exactly once. Only its SHA-256 hash is stored in D1. Revoke and rotate keys immediately if exposed. Never place API keys in browser JavaScript or public repositories; use them only from a trusted server.

## Email sending status

`POST /api/email/send` is retained as a reserved integration endpoint, but sending is deliberately disabled until a verified sending domain is available. Requests return HTTP 503 with `CUSTOM_SENDING_DOMAIN_REQUIRED`; they do not call an external provider or consume the daily API quota.

When a custom sending domain is available in the future, provider onboarding and sender verification can be added as a separate activation step.