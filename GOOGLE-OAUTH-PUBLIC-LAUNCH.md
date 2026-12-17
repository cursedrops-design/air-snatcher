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
