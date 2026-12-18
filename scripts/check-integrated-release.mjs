import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root=process.cwd();
const htmlFiles=fs.readdirSync(root).filter(name=>name.endsWith(".html"));
let checked=0;
for(const file of htmlFiles){
  const html=fs.readFileSync(path.join(root,file),"utf8");
  const re=/<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while((match=re.exec(html))){
    if(!/\btype\s*=\s*["']module["']/i.test(match[1])||/\bsrc\s*=/.test(match[1]))continue;
    const temp=path.join(os.tmpdir(),"air-snatcher-"+process.pid+"-"+checked+".mjs");
    checked++;
    fs.writeFileSync(temp,match[2]);
    const result=spawnSync(process.execPath,["--check",temp],{encoding:"utf8"});
    fs.rmSync(temp,{force:true});
    if(result.status!==0){
      process.stderr.write("Module syntax failed: "+file+"\n"+(result.stderr||result.stdout));
      process.exit(1);
    }
  }
}
const social=fs.readFileSync("functions/api/social-auth/[[route]].js","utf8");
const rewards=fs.readFileSync("functions/api/rewards/[[route]].js","utf8");
const userRewards=fs.readFileSync("rewards.html","utf8");
const ownerRewards=fs.readFileSync("rewards-admin.html","utf8");
const expected=["YouTube","Facebook","Instagram","TikTok","X","Reddit","Bluesky","Twitch","Mastodon"];
const declared=rewards.match(/const platforms=\[([^\]]+)\]/)?.[1]||"";
const ownerOptions={YouTube:"<option>YouTube</option>",Facebook:"<option value=\"Facebook\">Facebook (manual proof)</option>",Instagram:"<option value=\"Instagram\">Instagram (manual proof)</option>",TikTok:"<option value=\"TikTok\">TikTok (manual proof)</option>",X:"<option value=\"X\">X (manual proof)</option>",Reddit:"<option value=\"Reddit\">Reddit (manual proof)</option>",Bluesky:"<option>Bluesky</option>",Twitch:"<option>Twitch</option>",Mastodon:"<option>Mastodon</option>"};
for(const platform of expected){
  if(!declared.includes('"'+platform+'"'))throw new Error("Rewards API missing supported platform: "+platform);
  if(!ownerRewards.includes(ownerOptions[platform]))throw new Error("Owner task form missing supported platform: "+platform);
}
if(!social.includes("JOIN social_oauth_tokens t ON t.account_id=a.id"))throw new Error("Social account status must be based on saved OAuth tokens.");
if(!rewards.includes("JOIN social_oauth_tokens t ON t.account_id=a.id"))throw new Error("Rewards API must read authorised social accounts.");
if(!rewards.includes("FROM reward_social_accounts")||rewards.includes("AND EXISTS (SELECT 1 FROM social_accounts sa JOIN social_oauth_tokens st"))throw new Error("Task discovery must support manual creator profile links without OAuth.");
if(!rewards.includes('Add your public "+task.platform+" profile link'))throw new Error("Task start must require a public creator profile link or supported OAuth account.");
if(!rewards.includes("proof_url TEXT NOT NULL DEFAULT")||!rewards.includes("safeDestination(s.platform,proofUrl)"))throw new Error("Reward submissions must store and validate platform proof URLs.");
if(!userRewards.includes('id="proofUrl"')||!ownerRewards.includes("Open creator proof"))throw new Error("Creator proof must be submitted by users and visible to owner reviewers.");
if(/<option>X<\/option>|<option>Reddit<\/option>/.test(ownerRewards))throw new Error("Retired X/Reddit options must not be offered for new reward tasks.");
if(/DROP\s+TABLE|DELETE\s+FROM\s+users/i.test(rewards))throw new Error("Destructive user-data SQL detected in rewards API.");
if(!userRewards.includes('id="socialProfileForm"')||!userRewards.includes("data-edit-profile")||!rewards.includes("ON CONFLICT(user_id,platform) DO UPDATE")||!rewards.includes('Add your public "+task.platform+" profile link') )throw new Error("Creator Hub must save manual social profile links for campaign proof.");
if(!social.includes('const PROVIDERS=["youtube","twitch","bluesky","mastodon"]')||!social.includes("Facebook and Instagram integrations are no longer supported")||social.includes("META_APP_ID"))throw new Error("Meta OAuth must be retired from the account connection backend.");
const schema=fs.readFileSync("schema.sql","utf8");
if(schema.includes("\\n"))throw new Error("D1 schema contains escaped newline text.");
const schemaTest=spawnSync("python3",["-c","import sqlite3,sys; s=sys.stdin.read(); db=sqlite3.connect(':memory:'); db.executescript(s); db.executescript(s); cols={r[1] for r in db.execute('PRAGMA table_info(users)')}; assert {'id','email','password_hash','plan_key','role','status'} <= cols"],{input:schema,encoding:"utf8"});
if(schemaTest.status!==0)throw new Error("Fresh/repeated D1 schema validation failed.\\n"+(schemaTest.stderr||schemaTest.stdout));

const login=fs.readFileSync("login.html","utf8");
const dashboard=fs.readFileSync("dashboard.html","utf8");
const publicHome=fs.readFileSync("index.html","utf8");
const socialAuth=fs.readFileSync("functions/api/social-auth/[[route]].js","utf8");
const legacyAdmin=fs.readFileSync("admin.html","utf8");
const quotaDashboard=fs.readFileSync("social-api-usage.html","utf8");
const connectPage=fs.readFileSync("connect-accounts.html","utf8");
if(!connectPage.includes('const PROVIDERS=["youtube","twitch","bluesky","mastodon"]')||connectPage.includes('facebook:"Facebook"')||connectPage.includes('instagram:"Instagram"'))throw new Error("Meta Connect options must not appear in the account connection screen.");
if(!quotaDashboard.includes('{id:"meta",name:"Meta · Facebook + Instagram"')){}else throw new Error("Meta quota controls must be removed from the owner dashboard.");
const creatorProfile=fs.readFileSync("functions/api/creator-profile/[[route]].js","utf8");
if(!creatorProfile.includes("reward_social_accounts")||!creatorProfile.includes("'MANUAL' AS connection_type"))throw new Error("Public creator portfolios must display manual social profile links.");

const primaryAdmin=fs.readFileSync("primary-admin.html","utf8");
const accountApi=fs.readFileSync("functions/api/[[route]].js","utf8");
if(!login.includes('url:location.origin+"/login.html"'))throw new Error("User password recovery must return to the login page.");
if(!primaryAdmin.includes('id="ownerForgotPassword"')||!primaryAdmin.includes('id="ownerEmailForm"')||!primaryAdmin.includes('id="ownerPasswordForm"'))throw new Error("Primary Super Admin must have separate password recovery, Change Email and Change Password controls.");
if(!primaryAdmin.includes('url:location.origin+"/primary-admin.html"')||!primaryAdmin.includes("verifyBeforeUpdateEmail")||!primaryAdmin.includes("reauthenticateWithCredential"))throw new Error("Primary Super Admin recovery and email change must use verified Firebase flows.");
if(!dashboard.includes('url:location.origin+"/login.html"')||!dashboard.includes("verifyBeforeUpdateEmail"))throw new Error("User Change Email must send a verified update and return to login.");
if(!legacyAdmin.includes('url:location.origin+"/admin.html"'))throw new Error("Staff password reset must return to its admin sign-in page.");
if(!accountApi.includes('UPDATE users SET email=?')||!accountApi.includes('UPDATE primary_admins SET email=?'))throw new Error("Verified email changes must sync to existing User and Primary Admin D1 records.");

if(!login.includes("sendPasswordResetEmail")||!login.includes('id="forgotBtn"'))throw new Error("Login must expose the Firebase password-reset flow.");
if(!dashboard.includes("verifyBeforeUpdateEmail")||!dashboard.includes("reauthenticateWithCredential")||!dashboard.includes("reauthenticateWithPopup"))throw new Error("Change Email must reauthenticate and verify the new address before updating.");
if(!dashboard.includes("updatePassword")||!dashboard.includes('id="changePasswordForm"'))throw new Error("Change Password must be available separately from Change Email.");
if(!primaryAdmin.includes('Open submitted proof')||!primaryAdmin.includes('s.proof_note')||!primaryAdmin.includes('Reason for rejecting this proof (required):'))throw new Error("Primary Owner review queue must expose submitted proof evidence and require a reason for rejection.");
if(!dashboard.includes('data-edit-campaign="')||!dashboard.includes('data-delete-campaign="')||!dashboard.includes('data-campaign-status="')||dashboard.includes('class="hidden text-sm font-semibold text-stone-600">Edit</button>')||dashboard.includes('class="hidden text-sm font-semibold text-red-700">Delete</button>')||!dashboard.includes('data-duplicate-campaign="')||!dashboard.includes('include_tasks:includeTasks')||!dashboard.includes('include_content:includeContent')||!dashboard.includes('Publishing history and media files are never copied.')||!dashboard.includes('no post is published.'))throw new Error("User campaign management must expose edit/delete/status actions and safe Draft duplication with explicit task/content choices and no copied publishing history or media files.");
if(!dashboard.includes('id="campaignAnalyticsPanel"')||!dashboard.includes('id="analyticsReferralVisits"')||!dashboard.includes('id="analyticsPostClicks"')||!dashboard.includes('function renderCampaignAnalytics()'))throw new Error("Campaign analytics dashboard must show tracked referral visits, post clicks and task completion.");
if(!dashboard.includes('id="multiAccountPublishPanel"')||!dashboard.includes('id="multiAccountPublishForm"')||!dashboard.includes("Create once, publish everywhere")||!dashboard.includes('id="multiAccountVideo"')||!dashboard.includes('id="multiOverrideBluesky"')||!dashboard.includes("Publish to all selected accounts")||!socialAuth.includes("payload.platform_overrides")||!socialAuth.includes('["title","description","privacy","publish_at","campaign_id"]'))throw new Error("Unified multi-account composer must select multiple connected accounts, support one-click fan-out, YouTube video and per-platform content overrides.");
if(!socialAuth.includes('action==="bluesky"&&parts[1]==="publish"')||!socialAuth.includes("com.atproto.server.refreshSession")||!socialAuth.includes("com.atproto.repo.createRecord")||!socialAuth.includes("pauseBlueskyForRateLimit"))throw new Error("Bluesky publishing must refresh sessions, publish official AT Protocol records and pause on 429.");
if(!socialAuth.includes("Bluesky connections are paused by the Primary Super Admin")||!socialAuth.includes("Bluesky publishing is paused by the Primary Super Admin")||!socialAuth.includes("bluesky:!!env.SOCIAL_TOKEN_ENCRYPTION_KEY")||!socialAuth.includes('["twitch","mastodon","bluesky"]'))throw new Error("Bluesky account connection and publishing must be gated by the owner-controlled free-access policy.");
if(!socialAuth.includes("Bluesky scheduling is paused by the Primary Super Admin")||!socialAuth.includes("publishingAvailable=blueskyEnabled"))throw new Error("Bluesky schedules and account status must respect the owner-controlled access switch.");
if(!quotaDashboard.includes("AT Protocol App Password")||!quotaDashboard.includes("Retry-After monitored")||!quotaDashboard.includes("Enable monitored free access")||quotaDashboard.includes("Bluesky OAuth is not implemented")||!quotaDashboard.includes("Token encryption key missing"))throw new Error("Primary owner quota dashboard must expose accurate Bluesky free-access controls and encryption readiness.");
if(!connectPage.includes("ownerPaused")||!connectPage.includes("Paused by Primary Super Admin")||!connectPage.includes("add.disabled=ownerPaused||!p.configured"))throw new Error("Social account connection UI must show owner pause and require token encryption readiness.");
if(!socialAuth.includes("Scheduled posts currently support Bluesky and Mastodon."))throw new Error("Scheduled publishing validation must list only OAuth-supported scheduled providers.");
if(!dashboard.includes('id="blueskyPublishForm"')||!dashboard.includes("/api/social-auth/bluesky/publish"))throw new Error("Bluesky publishing UI must be connected to its authenticated API.");
if(!dashboard.includes('id="facebookPublishForm"')||!dashboard.includes("/api/social-auth/facebook/publish")||!dashboard.includes("/api/social-auth/facebook/pages?account_id="))throw new Error("Facebook publishing UI must load managed Pages and call the authenticated publishing API.");
for(const branch of ['Facebook Page access is available only to standard User accounts.','Facebook insights are available only to standard User accounts.','Facebook publishing is available only to standard User accounts.'])if(!socialAuth.includes(branch))throw new Error("Facebook social API endpoints must enforce standard User-only access.");
if(!socialAuth.includes('scopes:"read:accounts read:statuses write:statuses"')||!socialAuth.includes('authUrl.searchParams.set("scope","read:accounts read:statuses write:statuses")'))throw new Error("Mastodon OAuth must request account read and status write permissions.");
if(!socialAuth.includes('action==="mastodon"&&parts[1]==="publish"')||!socialAuth.includes('scopes.includes("write:statuses")')||!socialAuth.includes('providerFetch(db,"mastodon"'))throw new Error("Mastodon publishing must enforce write:statuses and use provider quota/rate-limit protection.");
if(!socialAuth.includes('Mastodon publishing is available only to standard User accounts.')||!socialAuth.includes('Only active campaigns can publish social posts.')||!socialAuth.includes('"mastodon",accountId'))throw new Error("Mastodon publishing must enforce User access, campaign ownership and campaign post recording.");
if(!dashboard.includes("/connect-accounts.html?manage=1#provider-")||!connectPage.includes('group.id="provider-"+p.provider')||!connectPage.includes("requestedProvider")||!connectPage.includes("scrollIntoView"))throw new Error("Social account health cards must offer a direct provider-specific reconnect path.");
if(!socialAuth.includes("async function freshProviderAccessToken")||!socialAuth.includes('grant_type:"refresh_token"')||!socialAuth.includes("fb_exchange_token")||!socialAuth.includes("SOCIAL_RECONNECT_REQUIRED")||!socialAuth.includes("TOKEN_REFRESH_TEMPORARY")||!socialAuth.includes('tokenStatus==="REFRESHABLE"')||!dashboard.includes("Token health:"))throw new Error("Social account tokens must refresh safely for YouTube/Twitch and expose expiry/reconnect health without leaking credentials.");
if(!socialAuth.includes('verification_status:"VERIFIED"')||!socialAuth.includes('publishing_available:publishingAvailable')||!socialAuth.includes('publishing_reason:publishingReason')||!socialAuth.includes('scope:undefined')||!socialAuth.includes('has_refresh_token:undefined'))throw new Error("Social account status must expose verified connection and publishing readiness/reason while withholding raw OAuth scopes and refresh-token metadata.");
if(!dashboard.includes('id="socialAccountStatusPanel"')||!dashboard.includes('id="mastodonPublishForm"')||!dashboard.includes('/api/social-auth/mastodon/publish')||!dashboard.includes('id="refreshSocialAccountStatus"'))throw new Error("Dashboard must show social account verification and provide Mastodon publishing.");
if(!socialAuth.includes('action==="twitch"&&parts[1]==="insights"')||!socialAuth.includes('https://api.twitch.tv/helix/streams?user_id=')||!socialAuth.includes('Twitch does not provide a general-purpose API'))throw new Error("Twitch channel insights must use the official Helix streams API and accurately disclose publishing limitations.");
if(!dashboard.includes('id="twitchInsightsPanel"')||!dashboard.includes('/api/social-auth/twitch/insights')||!dashboard.includes('id="twitchInsightsRefresh"'))throw new Error("Dashboard must provide connected Twitch live-channel insights.");
if(!socialAuth.includes('https://www.googleapis.com/auth/youtube.upload')||!socialAuth.includes('action==="youtube"&&parts[1]==="publish"')||!socialAuth.includes('1600')||!socialAuth.includes('quotaUnits=1'))throw new Error("YouTube publishing must request upload permission and reserve the official 1,600-unit video upload cost.");
if(!dashboard.includes('id="youtubePublishForm"')||!dashboard.includes('/api/social-auth/youtube/publish')||!dashboard.includes('id="youtubePublishCampaign"'))throw new Error("Dashboard must provide authenticated YouTube video upload and campaign association.");
if(!socialAuth.includes('ALTER TABLE social_publish_history ADD COLUMN schedule_id TEXT')||!socialAuth.includes('payload.schedule_id=job.id')||!socialAuth.includes('WHERE user_id=? AND schedule_id=? AND published=1')||!socialAuth.includes('status IN (\'FAILED\',\'PARTIAL\')')||!dashboard.includes('data-retry-schedule')||!dashboard.includes('/retry'))throw new Error("Failed scheduled posts must support safe account-level retries using schedule-linked publishing history.");
if(!socialAuth.includes('action==="campaign"&&parts[1]==="history"')||!socialAuth.includes('FROM campaign_social_posts p LEFT JOIN campaigns')||!socialAuth.includes('FROM social_publish_history h')||!dashboard.includes('View Original on ')||!dashboard.includes('id="socialPublishingHistoryPanel"'))throw new Error("Publishing history must combine all direct provider posts and multi-account attempts using only metadata and original platform URLs.");
if(!socialAuth.includes('action==="youtube"&&parts[1]==="scheduled"')||!socialAuth.includes('part:"snippet,status"')||!socialAuth.includes('providerFetch(db,"youtube"')||!dashboard.includes('id="youtubeScheduledTracker"')||!dashboard.includes('/api/social-auth/youtube/scheduled')||!dashboard.includes('id="refreshYoutubeScheduled"'))throw new Error("YouTube scheduled video tracker must read live YouTube status with quota protection and expose it in the user dashboard.");
if(!socialAuth.includes('form.get("publish_at")')||!socialAuth.includes("status:{privacyStatus:privacy,...(publishAt?{publishAt}: {})}")||!socialAuth.includes('publishAt?"SCHEDULED":"PUBLISHED"')||!dashboard.includes('name="publish_at_local"')||!dashboard.includes('payload.set("publish_at",publishAt.toISOString())'))throw new Error("YouTube scheduled publishing must use the official native publishAt field, enforce private uploads, and expose a future-time control.");
if(!socialAuth.includes('instagram_content_publish')||!socialAuth.includes('instagram_basic')||!socialAuth.includes('/me/permissions'))throw new Error("Instagram OAuth must request and verify actual professional-account publishing permissions.");
if(!socialAuth.includes('action==="instagram"&&parts[1]==="publish"')||!socialAuth.includes('/media_publish')||!socialAuth.includes('providerFetch(db,"instagram"'))throw new Error("Instagram publishing must use the official media container and publish endpoints through Meta quota protection.");
if(!socialAuth.includes('Instagram publishing is available only to standard User accounts.')||!socialAuth.includes('Only active campaigns can publish social posts.')||!socialAuth.includes('"instagram",accountId'))throw new Error("Instagram publishing must enforce User access, account ownership and campaign association.");
if(!socialAuth.includes('Instagram photo publishing permissions are granted.')||!socialAuth.includes('publishing_available:publishingAvailable'))throw new Error("Instagram publishing readiness must reflect granted permissions.");
if(!dashboard.includes('id="instagramPublishForm"')||!dashboard.includes('/api/social-auth/instagram/publish')||!dashboard.includes('id="instagramPublishCampaign"')||!dashboard.includes('Check & publish photo'))throw new Error("Dashboard must provide Instagram photo publishing and media processing.");
if(!socialAuth.includes('const allowed=new Set(["bluesky","mastodon"])')||!socialAuth.includes("Facebook and Instagram integrations have been retired"))throw new Error("Scheduled publishing must exclude retired Meta integrations.");
if(!dashboard.includes('id="multiAccountImageUrl"')||!dashboard.includes('image_url:$("multiAccountImageUrl").value')||!dashboard.includes("payload.image_url")||!dashboard.includes("Open Instagram photo"))throw new Error("Multi-account publishing and scheduled-post editing must preserve Instagram photo URLs.");
if(!socialAuth.includes("platform_overrides")||!socialAuth.includes("priorPayload.platform_overrides")||!socialAuth.includes("const rawOverrides=body.platform_overrides")||!dashboard.includes("platform_overrides,account_overrides,scheduled_at:scheduledAt"))throw new Error("Scheduled multi-account publishing must preserve per-platform and per-account overrides through queue creation and updates.");
if(!socialAuth.includes("schedule_id,provider,account_id,account_name,published,post_url,error,http_status,created_at")||!socialAuth.includes("results:bySchedule.get(String(row.id))||[]")||!dashboard.includes("Account publishing results")||!dashboard.includes("Open published post"))throw new Error("Scheduled publishing calendar must show account-level outcomes, failure details and links to confirmed published posts.");
if(!dashboard.includes('data-schedule-view="day"')||!dashboard.includes('data-schedule-view="week"')||!dashboard.includes('data-schedule-view="month"')||!dashboard.includes("scheduleCalendarBounds")||!dashboard.includes("scheduleCalendarToday"))throw new Error("Scheduled publishing calendar must provide daily, weekly and monthly navigation with a Today shortcut.");
if(!dashboard.includes("data-schedule-editor")||!dashboard.includes('name="override_')||!dashboard.includes("Save changes")||!socialAuth.includes("rawOverrides[provider]")||!socialAuth.includes("platformOverrides[provider]=value"))throw new Error("Scheduled post editor must update shared and per-platform captions with server-side validation.");
if(!dashboard.includes("historyProviderFilter")||!dashboard.includes("historyAccountFilter")||!dashboard.includes("historyStatusFilter")||!dashboard.includes("historyDateFrom")||!dashboard.includes("historyDateTo")||!dashboard.includes("exportPublishingHistory")||!dashboard.includes("filteredPublishingHistory"))throw new Error("Publishing history must support platform, account, status, date and search filters plus filtered CSV export.");
if(!dashboard.includes('["youtube","bluesky","mastodon"]')||!dashboard.includes("Optional public media URL")||!dashboard.includes("Choose platforms and accounts"))throw new Error("Unified publisher must expose only active OAuth-backed providers and generic optional media.");



if(legacyAdmin.includes("<option>X</option>")||legacyAdmin.includes("<option>Reddit</option>"))throw new Error("Retired X/Reddit task options must not be offered.");
if(publicHome.includes(">X</span>")||publicHome.includes("Reddit</span>"))throw new Error("Retired X/Reddit platforms must not appear on the public homepage.");
if(login.includes("<span>X</span>"))throw new Error("Retired X platform must not appear on login.");
if(!login.includes("Bluesky")||!publicHome.includes("Bluesky"))throw new Error("Bluesky must be visible among supported platforms.");
if(!dashboard.includes('id="campaignPlatform"')||!dashboard.includes('<option value="Bluesky">Bluesky</option>')||dashboard.includes("Bluesky · Coming soon"))throw new Error("Bluesky must be enabled in the unified campaign platform selector.");


if(!accountApi.includes('ACCOUNT_EMAIL_CHANGED')||!accountApi.includes('verified_by:"FIREBASE"')||!accountApi.includes('previous_email:previousEmail')||!accountApi.includes('new_email:identity.email'))throw new Error("Verified email changes must be written to the Primary Admin audit log with before/after values.");
if(!accountApi.includes('const existingOwner=await db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? LIMIT 1")')||!accountApi.includes('(!existingOwner&&identity.email!==configuredEmail)'))throw new Error("An already-activated Primary Super Admin must remain recoverable after changing their verified email without weakening initial owner bootstrap.");
if(!primaryAdmin.includes('value="ACCOUNT_EMAIL_CHANGED"')||!primaryAdmin.includes('ACCOUNT_EMAIL_CHANGED:"Verified account email changed"'))throw new Error("Primary Admin audit UI must filter and label verified account email changes.");
const campaignPage=fs.readFileSync("campaign.html","utf8");
if(!accountApi.includes('/report$/i.test(route)')||!accountApi.includes('primary-admin/campaign-reports')||!accountApi.includes('CAMPAIGN_REPORT_REVIEWED')||!accountApi.includes('CAMPAIGN_REPORT_ACTIONED'))throw new Error("Campaign reports must support public submission, owner-only review and audited moderation actions.");
if(!campaignPage.includes('id="reportCampaignForm"')||!campaignPage.includes('/report')||!primaryAdmin.includes('id="ownerCampaignReportsSection"')||!primaryAdmin.includes('Pause campaign & action report'))throw new Error("Campaign reporting must be available on public campaign pages and in the Primary Owner moderation inbox.");
for(const file of ["functions/api/[[route]].js","functions/api/social-auth/[[route]].js","functions/api/rewards/[[route]].js","scripts/smoke-deployed-site.mjs"]){
  const result=spawnSync(process.execPath,["--check",file],{encoding:"utf8"});
  if(result.status!==0)throw new Error("Backend syntax failed: "+file+"\n"+(result.stderr||result.stdout));
}
const privacyPolicy=fs.readFileSync("privacy-policy.html","utf8");
const termsPolicy=fs.readFileSync("terms.html","utf8");
if(!privacyPolicy.includes("Google API Services User Data Policy")||!privacyPolicy.includes("Limited Use requirements")||!privacyPolicy.includes("youtube.readonly")||!privacyPolicy.includes("youtube.upload"))throw new Error("Privacy policy must disclose Google sign-in/YouTube API data use and Limited Use commitments.");
if(/connect YouTube, Facebook, Instagram, X, Twitch or Reddit/i.test(privacyPolicy)||/YouTube, Facebook, Instagram, X, Twitch or Reddit/i.test(termsPolicy))throw new Error("Legal pages must not list retired X/Reddit integrations.");
if(!termsPolicy.includes("Bluesky")||!termsPolicy.includes("Mastodon"))throw new Error("Terms must list currently supported social providers.");
if(!social.includes('scope:"openid email https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.upload"'))throw new Error("YouTube OAuth scopes changed; update and review the public-launch checklist.");
const schedulerWorkflow=fs.readFileSync(".github/workflows/campaign-scheduler.yml","utf8");
const schedulerRoute=fs.readFileSync("functions/api/social-auth/[[route]].js","utf8");
if(!schedulerWorkflow.includes('cron: "*/5 * * * *"')||!schedulerWorkflow.includes("CAMPAIGN_SCHEDULER_SECRET")||!schedulerWorkflow.includes("/api/social-auth/scheduler/run"))throw new Error("Scheduled publisher workflow must run on its five-minute cadence and call the authenticated Pages scheduler.");
if(!schedulerRoute.includes('action==="scheduler"&&parts[1]==="run"&&request.method==="POST"')||!schedulerRoute.includes("configured.length<32")||!schedulerRoute.includes("constantTimeTextEqual(supplied,configured)")||!schedulerRoute.includes("FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY"))throw new Error("Scheduler must require a strong shared secret and Firebase service-account credentials.");
if(!schedulerRoute.includes("status='QUEUED' AND scheduled_at<=?")||!schedulerRoute.includes("LIMIT 2")||!schedulerRoute.includes("status='PROCESSING',attempts=attempts+1")||!schedulerRoute.includes("lease_until=?"))throw new Error("Scheduler must claim only due queued jobs with a bounded batch and processing lease.");
if(!schedulerRoute.includes("filter(item=>Number(item.status)===429)")||!schedulerRoute.includes("const limitedProviders="))throw new Error("Scheduler must detect provider HTTP 429 responses inside multi-account HTTP 207 results and defer only after a confirmed provider pause.");
if(!schedulerRoute.includes("An expired lease is not automatically republished")||!schedulerRoute.includes("Reset time is unknown; this post remains deferred until recovery is confirmed.")||!schedulerRoute.includes("Provider quota/rate-limit pause:"))throw new Error("Scheduler must avoid blind duplicate retries and keep unknown quota resets paused.");
if(!schedulerRoute.includes("WHERE user_id=? AND schedule_id=? AND published=1")||!schedulerRoute.includes("const retryTargets=targets.filter(item=>!completed.has"))throw new Error("Schedule retry must exclude accounts with confirmed successful publishing history.");
console.log("Integrated release checks passed: "+htmlFiles.length+" HTML pages scanned, "+checked+" module scripts syntax-checked, OAuth/rewards platform consistency verified, no destructive rewards SQL detected.");
