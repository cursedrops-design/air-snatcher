# Air Snatcher — Development Toolkit

This document defines how the selected external tools may support development of Air Snatcher. It is a development workflow guide, not a claim that these tools are installed, connected to ChatGPT, or running in production.

## Tool map

| Area | Tool | Intended use | Adoption boundary |
|---|---|---|---|
| Website UI/UX | [Impeccable](https://github.com/pbakaus/impeccable) | Critique, accessibility/responsive audit, focused polish | Use on one named page/component; preserve existing design decisions |
| Website UI/UX | [UIUX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | Design-system intelligence, styles, palettes, typography | Reference for new work; existing Air Snatcher system wins |
| Website UI/UX | [Hallmark](https://github.com/Nutlope/hallmark) | Secondary visual review and anti-generic-design guidance | Review aid, not a mandate to redesign |
| Web coding | [Ponytail](https://github.com/DietrichGebert/ponytail) | Minimal-change coding and code review guidance | Agent-side development aid |
| Diagrams | [Diagram Design](https://github.com/cathrynlavery/diagram-design) | Architecture, data-flow, process and state diagrams | Documentation assets only unless separately requested |
| Website content | [Humanizer](https://github.com/blader/humanizer) | Make copy more natural and readable | Must not change facts, legal meaning, claims or numbers |
| Web research | [REA](https://github.com/morluto/rea) | Reverse-engineer publicly accessible, authorized websites | No private-account access or access-control bypass |
| Web research | [Last 30 Days](https://github.com/mvanhorn/last30days-skill) | Recent trend and competitor research | Some data sources may require credentials/API access; optional sources stay optional |
| Web scraping | [Scrapling](https://github.com/D4Vinci/Scrapling) | Controlled development/research scraping | Local/temporary research only; not a production Pages dependency |
| AI knowledge platform | [Onyx](https://github.com/onyx-dot-app/onyx) | Optional knowledge search and internal assistant platform | Separate deployment with its own infrastructure/security review |

## Safe adoption order

1. Start with **Ponytail** as coding guidance and **Impeccable** for targeted UI reviews.
2. Use **UIUX Pro Max** or **Hallmark** only when the task needs additional design input; avoid loading all design systems for every change.
3. Add **Diagram Design** when a task needs an architecture or workflow diagram.
4. Use **Humanizer** after factual content is approved.
5. Use **REA** and **Last 30 Days** for research tasks, documenting dates and source links.
6. Use **Scrapling** only for lawful, rate-limited research where a normal public API or manual source is insufficient.
7. Evaluate **Onyx** separately. It is an application platform, not a lightweight coding skill.

## Installation and compatibility

These projects have different delivery formats: agent skills/plugins, developer utilities, and a full application. A GitHub repository link does not mean a tool is installed in every coding agent. Install only from the upstream project and only into a supported local agent environment after reviewing its current README, dependencies, permissions, and lifecycle hooks.

Examples documented by upstream projects include:

- Impeccable: `npx impeccable install` (then initialize within a supported coding agent).
- UIUX Pro Max: `uipro init --ai <platform>` after installing its CLI.
- Ponytail: Codex supports its plugin marketplace commands; review/trust lifecycle hooks before enabling.
- Diagram Design: `npx skills add cathrynlavery/diagram-design`.
- Last 30 Days: `npx skills add mvanhorn/last30days-skill -g`.
- Scrapling: Python package / optional MCP server; keep it outside the Pages production runtime.

Commands and supported hosts can change. Check each upstream README before running an install. This repository does not vendor their code or pin their versions.

## Air Snatcher-specific constraints

- Production remains Cloudflare Pages + Pages Functions + D1. Do not introduce a separate Worker dashboard, external server, paid API, R2/S3, or Python runtime into production as part of this toolkit.
- Do not install Onyx as a production feature or connect it to customer data without explicit approval, a security review, and a separately approved hosting/model plan.
- Do not commit API keys, cookies, tokens, scraped personal data, or private source material. Use environment secrets only where an explicitly approved integration requires them.
- Scraping must respect robots.txt, website terms, rate limits, privacy, and copyright.
- All research findings need source URLs and retrieval dates. Treat social content as unverified until corroborated.
- Preserve current authentication, accounts, wallets, D1 data, workspace separation, navigation, and existing visual identity.
- Every implementation goes through a feature branch and PR. Report tests and distinguish code merged from deployed and browser-verified.

## Current integration status

| Tool | In repository guidance | Installed in a coding agent | Used in production |
|---|---:|---:|---:|
| Impeccable | Yes | Not verified | No |
| UIUX Pro Max | Yes | Not verified | No |
| Hallmark | Yes | Not verified | No |
| Ponytail | Yes | Not verified | No |
| Diagram Design | Yes | Not verified | No |
| Humanizer | Yes | Not verified | No |
| REA | Yes | Not verified | No |
| Last 30 Days | Yes | Not verified | No |
| Scrapling | Yes | Not verified | No |
| Onyx | Yes | Not verified | No |

“Not verified” means this GitHub-connected workflow cannot install software into the user's local coding-agent environment or claim it is active there.
