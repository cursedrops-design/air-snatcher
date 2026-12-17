# AIR SNATCHER — Google OAuth public-launch checklist

Production site: https://air-snatcher.pages.dev/

## What the current code requests

- Firebase Google sign-in: `login.html` uses Firebase Authentication's `GoogleAuthProvider` without adding extra Google API scopes. This flow is for account authentication.
- YouTube connection: `functions/api/social-auth/[[route]].js` requests `openid`, `email`, `https://www.googleapis.com/auth/youtube.readonly` (identify/read the user's own channel) and `https://www.googleapis.com/auth/youtube.upload` (upload only when the user initiates publishing).
- Do not add broader YouTube scopes unless a reviewed feature genuinely needs them. The current code does not request the broad `youtube` or `youtube.force-ssl` scopes.

## Why the 403 happens

The message that the app is being tested and only developer-approved testers can access it means the relevant Google OAuth consent configuration is in **Testing**. A code deployment alone cannot change that Google Cloud setting.

Google's production-readiness guidance calls for separate Google Cloud projects for testing and production. Keep the existing Firebase/D1/Cloudflare Pages application and database intact. Create a dedicated Google Cloud production OAuth project/client; configure Firebase's Google provider and YouTube OAuth credentials to use the intended production web client as appropriate. Firebase's Google provider web client ID/secret must match the OAuth web client configured for that provider.

## Google Cloud / Firebase console work

1. Identify which Google OAuth client produces the 403: Firebase Google sign-in or the separate YouTube “Connect account” flow.
2. Create a dedicated Google Cloud **production** project for Air Snatcher OAuth. Keep the existing project for development/testing.
3. Configure OAuth audience as **External** for a public consumer app. Set the app name, support email, developer contact email, home page, privacy policy and terms URLs:
   - Home: https://air-snatcher.pages.dev/
   - Privacy: https://air-snatcher.pages.dev/privacy-policy.html
   - Terms: https://air-snatcher.pages.dev/terms.html
   - Support: cursedrops@gmail.com
4. Verify every domain used by the home page, policy pages, JavaScript origins and redirect URIs in Google Search Console. Add only domains the operator can prove ownership of. If Google does not accept the shared `pages.dev` hostname for verification, use a custom domain owned by the operator before submitting.
5. Add the production website as an authorized JavaScript origin: `https://air-snatcher.pages.dev`.
6. Register the YouTube OAuth callback exactly as: `https://air-snatcher.pages.dev/api/social-auth/callback`.
7. In Firebase Authentication → Sign-in method → Google, verify the provider is enabled and its Web client ID and secret match the intended production OAuth web client. Keep the Firebase project's authorized domains configured for the live site. Do not replace Firebase project settings or the existing Firebase API configuration blindly.
8. In Google Auth Platform → Data Access, declare only scopes actually requested by the production clients: `openid`, `email`, `youtube.readonly`, and `youtube.upload`. Confirm the scope classification Google displays.
9. Publish the app from Testing to In production when the production project, branding, domains and policy links are correct. **Publishing is not the same as verification approval.** If Google identifies sensitive/restricted scopes, submit the scope verification request and wait for Google's approval before representing the app as verified.
10. Submit the requested scope justifications and an unlisted demonstration video showing the actual user consent flow, connected YouTube channel display and a user-initiated upload. Respond to any Google reviewer follow-up.

## Suggested scope justifications

- `openid` and `email`: authenticate a person and associate their Air Snatcher account with the Google identity they choose.
- `youtube.readonly`: display the YouTube channel the user explicitly connects and confirm which channel will be used for publishing.
- `youtube.upload`: upload a video to that user's channel only after the user completes the upload form and explicitly submits the publishing action. Air Snatcher does not upload in the background without the user's action.

## Existing Cloudflare Pages production variables

The Pages Functions code reads `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for YouTube OAuth. After creating and validating the production OAuth web client, update those two existing **Production** variables in the existing `air-snatcher` Pages project. Never put the client secret in browser code, Git, a public document or chat. Do not change `AIR_SNATCHER_DB`, Firebase API keys or the social-token encryption secret as part of this OAuth audience change.

For Firebase Google sign-in, update the Google provider's web client ID/secret in Firebase Authentication if the provider is being moved to a separate production OAuth client. Follow Firebase's provider configuration requirements; changing the YouTube Pages variables does not automatically change Firebase sign-in.

## All supported social platforms — public-user readiness

This is not a Google-login-only requirement. The same public-launch review must be completed for every platform integration below. AIR SNATCHER user login and a user's optional social-account connections are separate systems: a person may sign in to AIR SNATCHER with email/password or Google, then independently connect one or more social identities. Each connection is authorized by that platform for the specific account the user chooses.

A provider's developer/test mode, app review, business verification, redirect allowlist or permission approval is generally configured at the provider application's level, not individually for each AIR SNATCHER user. Once the provider app is approved and publicly available, every eligible user can initiate their own authorization. Each additional account must still complete its own provider consent/authorization flow; never reuse another account's token or bypass account ownership checks.

| Platform | Current integration in code | Public-launch work required |
|---|---|---|
| YouTube | Google OAuth web client; `youtube.readonly` and `youtube.upload` | Complete Google OAuth branding/domain/scope verification as required; publish the production OAuth app; validate YouTube Data API project and quota compliance. Each YouTube channel is connected through its own Google account consent. |
| Facebook | Meta OAuth using `META_APP_ID` / `META_APP_SECRET`; profile, Page list/read, insights and Page publishing permissions | Put the Meta app in Live mode; complete Meta Business Verification and App Review for every permission marked as requiring review/advanced access; configure privacy/data-deletion URLs and valid OAuth redirect URI; confirm the app is eligible for public users. A personal Facebook profile may authenticate, but Page publishing/insights require a Facebook Page and the necessary Page permissions. |
| Instagram | Same Meta app; Instagram Basic and Content Publishing permissions | Complete the relevant Meta App Review/Advanced Access and business verification; ensure Instagram API product/setup and permissions are approved. The implemented account lookup requires an Instagram Business or Creator account linked to a Facebook Page; ordinary personal Instagram profiles are not supported by this publishing flow. |
| Twitch | Twitch OAuth client; `user:read:email` | Register the production application in the Twitch developer console, set the exact callback URL `https://air-snatcher.pages.dev/api/social-auth/callback`, use the production client ID/secret, and comply with Twitch developer agreement and app review requirements if Twitch requests them. Each Twitch identity authorizes separately. |
| Bluesky | Direct AT Protocol login using a user-created App Password; no central OAuth client or platform-wide test-user allowlist in this flow | Public users can connect their own handle with an App Password. Explain how to create/revoke an App Password and do not ask for the user's main password. App Password is submitted only for the connection operation and must not be stored in plaintext. This is not the same OAuth consent-screen process used by Google/Meta/Twitch. |
| Mastodon | Dynamic OAuth app registration on the user's selected Mastodon server | Each server registers the Air Snatcher client dynamically and the user authorizes it on that server. Public availability depends on that server's registration policy, instance rules and rate limits; there is no single global Mastodon app-review switch. Show a clear error if a particular server refuses app registration. |

### Provider credentials and exact callback

- Google / YouTube: existing Pages production variables `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
- Facebook / Instagram: existing Pages production variables `META_APP_ID`, `META_APP_SECRET`.
- Twitch: existing Pages production variables `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`.
- All OAuth callbacks above use `https://air-snatcher.pages.dev/api/social-auth/callback`. Register this exact URI in each provider console where applicable.
- Mastodon dynamically registers against the chosen instance; Bluesky uses its direct AT Protocol flow.
- Never put client secrets in Git, browser code, public docs, or chat. Do not change D1 bindings, delete the existing database, or rotate the token-encryption key as part of app-review setup.

### Multi-account / personal-account acceptance tests

For every supported provider:
1. Sign in to one normal AIR SNATCHER User account using email/password; connect a provider identity.
2. Connect a second, different identity on the same provider using that second identity's own authorization or App Password.
3. Confirm both identities appear as separate rows in the user's account list and can be individually disconnected.
4. Sign in to a second AIR SNATCHER User account and verify that it cannot see, use, disconnect or publish through the first user's connected identities.
5. Confirm a provider identity already owned by another AIR SNATCHER user cannot be linked to the second user.
6. Reconnect an expired/revoked identity and verify the new permissions are stored only for that account.
7. Repeat using Google sign-in for AIR SNATCHER and email/password sign-in for AIR SNATCHER. Social authorization must behave the same after either login method.
8. Test with a non-developer, non-allowlisted account only after the provider app has actually been approved/published for public use.

A code deployment cannot switch Meta/Twitch/Google app modes or grant provider review approvals. Do not claim a provider is public-ready until its own console status and a real non-developer account test confirm it.

## Verification and launch tests

- Test Google sign-in with a Google account not on the old test-user allowlist.
- Test YouTube connect and confirm the consent screen names Air Snatcher and requests only the declared scopes.
- Test channel display and a user-initiated upload using an account you control.
- Confirm the OAuth callback returns to the live site and tokens remain server-side/encrypted.
- Check Google OAuth verification status and reviewer messages in Cloud Console.
- Do not announce Google OAuth as publicly verified until Google marks the relevant branding and requested scopes as approved.

## Official references

- Google production readiness and project separation: https://developers.google.com/identity/protocols/oauth2/production-readiness/policy-compliance
- Google sensitive-scope verification: https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification
- Firebase Google sign-in provider configuration: https://firebase.google.com/docs/auth/web/google-signin
- YouTube Data API OAuth scopes: https://developers.google.com/youtube/data/guides/authentication
