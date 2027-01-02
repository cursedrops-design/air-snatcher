# Air Snatcher development agent rules

These instructions apply to coding agents working in this repository.

## Product and deployment guardrails

- This project deploys to Cloudflare Pages with Pages Functions and D1. Do not introduce a separate Worker dashboard, external application server, paid API, R2/S3 storage, or a new production host without explicit approval.
- Preserve existing authentication, Firebase account flows, wallets, D1 data, role/workspace separation, and current visual language unless the task explicitly asks to change them.
- Work on a feature branch and open a pull request. Never push directly to `main`.
- Keep changes narrow. Inspect the current implementation before editing; do not replace whole files when a targeted change is possible.
- Never claim a feature is live or verified based only on code changes. Distinguish PR checks, merge, Cloudflare deployment, and browser/API verification.
- Do not put API keys, cookies, credentials, private user data, or scraped personal data in source control, logs, fixtures, or PR descriptions.

## Tool-assisted workflow

Use the relevant tools below only when they are installed in the active coding-agent environment. Read each tool's current upstream instructions before invoking it. Do not silently install packages, execute remote install scripts, enable lifecycle hooks, or add runtime dependencies.

### UI/UX

- **Impeccable**: use for focused critique/audit/polish of a named page or component. Preserve established Air Snatcher colors, navigation, responsive behavior, and user flows. Do not apply a generic redesign across the site.
- **UIUX Pro Max**: use as a design-system research aid when a new component/page genuinely needs design decisions. Existing project styles and documented brand rules take precedence.
- **Hallmark**: use as a secondary visual-quality / anti-generic-design review. Resolve conflicts in favor of accessibility, consistency, and the existing product design system.

### Code

- **Ponytail**: use its minimal-change / review guidance for implementation tasks. Do not let it override repository constraints, required tests, or explicit product requirements.

### Diagrams

- **Diagram Design**: use for architecture, data-flow, state-machine, and workflow diagrams in documentation. Keep diagrams aligned with the actual Pages + Pages Functions + D1 architecture; label proposed components as proposed, not implemented.

### Content

- **Humanizer**: use only to improve naturalness and clarity. It must preserve factual meaning, product/legal claims, numbers, and user-provided requirements. Never invent testimonials, metrics, guarantees, or endorsements.

### Research

- **REA**: use for authorized analysis of public websites or explicitly supplied code. Do not attempt to access private accounts, bypass access controls, or copy protected content.
- **Last 30 Days**: use for time-bounded trend/competitor research. Record dates and source links; treat social posts and scraped material as unverified until corroborated. Never place provider credentials or browser cookies in the repository.

### Scraping

- **Scrapling**: development/research utility only. Do not add it to the Cloudflare Pages production bundle or deploy a Python scraping service. Respect robots.txt, site terms, rate limits, privacy, and copyright. Do not collect personal or sensitive data.

### AI knowledge platform

- **Onyx**: optional, separately operated knowledge platform—not a Pages feature and not a production dependency. Do not deploy or connect it to customer data, private repositories, credentials, or production systems without explicit approval, a security review, and a separately approved hosting/model plan.

## Required task sequence

1. Identify the exact page, route, function, and data model affected.
2. Read the relevant existing code and tests before proposing edits.
3. Use one primary tool per task; add a second review tool only when it provides a distinct check. Avoid stacking overlapping design tools.
4. Make the smallest complete change and add/update relevant tests.
5. Run the repository's available syntax, unit, and build checks.
6. Review the diff for regressions, secrets, new dependencies, and unrelated formatting.
7. Open a PR with scope, tests, deployment implications, and any manual verification still required.

## Tool upstream repositories

- Impeccable: https://github.com/pbakaus/impeccable
- UIUX Pro Max: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill
- Hallmark: https://github.com/Nutlope/hallmark
- Ponytail: https://github.com/DietrichGebert/ponytail
- Diagram Design: https://github.com/cathrynlavery/diagram-design
- Humanizer: https://github.com/blader/humanizer
- REA: https://github.com/morluto/rea
- Last 30 Days: https://github.com/mvanhorn/last30days-skill
- Scrapling: https://github.com/D4Vinci/Scrapling
- Onyx: https://github.com/onyx-dot-app/onyx
