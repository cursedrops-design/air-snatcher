# Air Snatcher Email Platform (Cloudflare-native)

This module adds a first-party email API for Air Snatcher and future integrations. It uses Cloudflare Email Sending REST API from Pages Functions; it does not add Resend, Mailgun, SendGrid, an external mail server, or a paid email vendor.

## Important free-plan restriction

Cloudflare Workers Free can send only to destination addresses verified in the Cloudflare account. Sending to arbitrary end users requires Workers Paid. Do not advertise unrestricted public-user sending as free. This API does not bypass Cloudflare plan restrictions; Cloudflare rejects unverified recipients on Free.

## Deployment prerequisites

1. Apply `migrations/20270101_cloudflare_email_platform.sql` to the existing `AIR_SNATCHER_DB` D1 database.
2. In Cloudflare Email Service, onboard the sending domain and complete its SPF/DKIM/DMARC DNS setup.
3. Add these Pages project secrets/variables for both production and preview as appropriate:
   - `CLOUDFLARE_ACCOUNT_ID`
   - `CLOUDFLARE_EMAIL_API_TOKEN` (token permission: Email Sending Write)
4. The existing Pages Functions D1 binding must be named `AIR_SNATCHER_DB`.
5. Configure sender settings through the owner-only API after deploying.

## Owner settings API

All management endpoints require the existing Firebase ID token in `Authorization: Bearer <firebase-id-token>`; the caller must resolve as the Primary Owner via `GET /api/me`.

- `GET /api/email/settings`
- `PUT /api/email/settings`

Example body:
```json
{
  "company_name": "Air Snatcher",
  "website_url": "https://air-snatcher.pages.dev",
  "sender_name": "Air Snatcher",
  "sender_email": "notifications@your-verified-domain.com",
  "reply_to_email": "support@your-verified-domain.com"
}
```

Company name and website URL are stored independently from code so branding can be changed later. Sender address must belong to the domain onboarded in Cloudflare Email Sending.

## Developer Mode / API keys

Owner-only endpoints:
- `GET /api/email/keys`
- `POST /api/email/keys` with `{"name":"My website integration"}`
- `DELETE /api/email/keys/{id}`

A newly generated API key is returned exactly once. Only its SHA-256 hash is stored in D1. Revoke and rotate keys immediately if exposed. Never place API keys in browser JavaScript or public repositories; call this API from your website's server.

## Send API

`POST /api/email/send`

Headers:
```
Authorization: Bearer as_mail_<your_key>
Content-Type: application/json
```

Body:
```json
{
  "to": "recipient@example.com",
  "subject": "Welcome",
  "text": "Welcome to our service.",
  "html": "<h1>Welcome</h1>"
}
```

The `text` and `html` fields are individually optional, but at least one is required. The sender is controlled by Air Snatcher settings; integrations cannot spoof a sender address. A conservative limit of 50 accepted API attempts per key per UTC day is applied. Cloudflare's own plan limits remain authoritative.

## Current scope and validation

This commit provides the D1 schema, Cloudflare REST-backed send endpoint, owner-only API-key/settings endpoints, and developer documentation. It does not claim that live sending is active: Cloudflare domain onboarding, Pages secrets, D1 migration, and an end-to-end send to a verified destination must be completed in the Cloudflare account. A visual Owner dashboard UI and full delivery-event synchronization can be added after the endpoint is verified.
