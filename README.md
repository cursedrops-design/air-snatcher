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
