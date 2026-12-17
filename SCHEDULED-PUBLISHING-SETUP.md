# AIR SNATCHER scheduled publishing setup

The scheduler uses the existing Cloudflare Pages project and existing D1 database. It does not create a Worker or a second database.

## Required Cloudflare Pages production secrets

In Cloudflare Dashboard, open **Workers & Pages → air-snatcher → Settings → Variables and Secrets**. Add these as encrypted production secrets:

- `CAMPAIGN_SCHEDULER_SECRET`: a newly generated random secret with at least 32 characters.
- `FIREBASE_SERVICE_ACCOUNT_EMAIL`: the `client_email` value from a Firebase service-account JSON key for the same Firebase project used by AIR SNATCHER.
- `FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY`: the `private_key` value from that JSON key. Paste the full PEM key; preserve the BEGIN/END lines. The runtime also accepts escaped newline sequences.

Generate the service-account key from the Firebase project used by AIR SNATCHER. Grant it only the minimum Firebase Authentication permissions needed to mint custom authentication tokens. Never put the private key in the repository, frontend, GitHub Actions, or a chat message.

After adding or changing Pages production secrets, trigger a new Pages deployment so the Functions runtime receives them.

## Required GitHub Actions secret

In GitHub, open **cursedrops-design/air-snatcher → Settings → Secrets and variables → Actions → New repository secret**:

- Name: `CAMPAIGN_SCHEDULER_SECRET`
- Value: the exact same random value configured in Cloudflare Pages.

Do not share this secret with users or place it in source code.

## Operation

- GitHub Actions requests due jobs every five minutes. GitHub may delay scheduled workflows, so execution is not guaranteed at the exact minute.
- The endpoint requires the shared secret and processes at most three due queue entries per run.
- Each post is sent through the existing authenticated multi-account publishing endpoint. That rechecks the account owner, active User role, accepted policy, connected account, campaign, provider permissions, and current free-quota/rate-limit protections.
- Failed or partially successful runs are not automatically retried. In the User dashboard, **Retry failed accounts** can requeue only target accounts that do not have a provider-confirmed successful result recorded in publishing history. Confirmed successful accounts are excluded from the retry. If a provider accepted a post but the scheduler lost the response before recording it, the result is ambiguous and a duplicate is still possible; the retry control displays this warning and requires confirmation. Review publishing history before retrying.
- This queue supports text/link publishing to Facebook Pages, Bluesky and Mastodon, plus Instagram photo posts when the user supplies a public HTTPS image URL. The image itself is hosted at that URL; Air Snatcher stores only the URL and revalidates it before queuing. The image must remain publicly accessible when the scheduled job runs.
- Instagram schedules are checked server-side for the connected account's `instagram_basic` and `instagram_content_publish` permissions. The normal Meta free-quota and rate-limit protections remain in force.
- YouTube video scheduling is handled separately in the dedicated dashboard panel: the browser submits the selected video to the Pages API, which streams it to YouTube's resumable upload endpoint and does not save a permanent media copy in AIR SNATCHER. For a scheduled upload, YouTube receives the video as Private with its native `publishAt` value and publishes it at the chosen time. The existing YouTube quota reservation applies. Twitch does not provide general-purpose post publishing.
- If the secrets are missing, the workflow safely does no publishing. No paid API fallback is used.
