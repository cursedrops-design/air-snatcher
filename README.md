# Air Snatcher website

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

## Important
The legal pages are starter drafts, not legal advice. Review and adapt them to the actual deployed data collection, cookies, business entity and applicable laws before launch.

## Backend foundation (Cloudflare Pages + D1 + Firebase)

The Pages Function is in `functions/api/[[route]].js`. It provides:
- `GET /api/config` — returns the public Firebase web configuration.
- `POST /api/bootstrap` — verifies the Firebase ID token and creates a normal user profile if one does not exist.
- `GET /api/me` — verifies the Firebase ID token and returns the signed-in user's profile.

### Required Cloudflare setup
1. Create a Cloudflare D1 database for Air Snatcher and execute `schema.sql`.
2. In the Pages project, add a D1 binding named `AIR_SNATCHER_DB` pointing to that database.
3. Add these Pages environment variables (Production, and Preview only if needed): `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID`, `FIREBASE_MESSAGING_SENDER_ID`, and optionally `FIREBASE_STORAGE_BUCKET`.
4. Set the Firebase project ID to the exact project that issues the sign-in tokens. Enable Email/Password and Google providers in Firebase Authentication if those methods are intended.

The Firebase web config values are public client configuration, not server secrets. Never put Firebase Admin private keys or service-account credentials in browser code. The first account is created with role `USER`; no user can self-assign administrator access. Assign `SUPER_ADMIN` only through a trusted, authenticated administrative process.

The login/dashboard API is not operational until the D1 binding and Firebase variables above are configured in Cloudflare.
