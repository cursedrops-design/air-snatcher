import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";

const root=process.cwd();
const read=file=>fs.readFileSync(path.join(root,file),"utf8");
const assert=(condition,message)=>{if(!condition)throw new Error(message)};
const walk=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(path.join(dir,entry.name)):[path.join(dir,entry.name)]);
let checked=0;
for(const file of fs.readdirSync(root).filter(name=>name.endsWith(".html"))){
 const html=read(file),re=/<script\b([^>]*)>([\s\S]*?)<\/script>/gi;let match;
 while((match=re.exec(html))){
  if(!/\btype\s*=\s*["']module["']/i.test(match[1])||/\bsrc\s*=/.test(match[1]))continue;
  const temp=path.join(os.tmpdir(),"air-snatcher-"+process.pid+"-"+checked+++".mjs");fs.writeFileSync(temp,match[2]);
  const result=spawnSync(process.execPath,["--check",temp],{encoding:"utf8"});fs.rmSync(temp,{force:true});
  assert(result.status===0,"Module syntax failed: "+file+"\n"+(result.stderr||result.stdout));
 }
}
for(const file of walk(path.join(root,"functions")).filter(file=>file.endsWith(".js"))){
 const result=spawnSync(process.execPath,["--check",file],{encoding:"utf8"});
 assert(result.status===0,"Cloudflare function syntax failed: "+path.relative(root,file)+"\n"+(result.stderr||result.stdout));
}
const creatorHtml=read("creator.html"),creatorScripts=[...creatorHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)];
assert(creatorScripts.length>0,"Public creator portfolio script is missing.");
for(const [index,script] of creatorScripts.entries()){const temp=path.join(os.tmpdir(),"air-snatcher-creator-"+process.pid+"-"+index+".mjs");fs.writeFileSync(temp,script[1]);const result=spawnSync(process.execPath,["--check",temp],{encoding:"utf8"});fs.rmSync(temp,{force:true});assert(result.status===0,"Public creator portfolio syntax failed.\n"+(result.stderr||result.stdout));}
const schema=read("schema.sql");
assert(!schema.includes("\\n"),"D1 schema contains escaped newline text.");
const schemaTest=spawnSync("python3",["-c","import sqlite3,sys; s=sys.stdin.read(); db=sqlite3.connect(':memory:'); db.executescript(s); db.executescript(s); cols={r[1] for r in db.execute('PRAGMA table_info(users)')}; assert {'id','email','password_hash','plan_key','role','status'} <= cols"],{input:schema,encoding:"utf8"});
assert(schemaTest.status===0,"Fresh/repeated D1 schema validation failed.\n"+(schemaTest.stderr||schemaTest.stdout));

const social=read("functions/api/social-auth/[[route]].js");
const bio=read("functions/api/social-verification/[[route]].js");
const feedback=read("functions/api/creator-feedback/[[route]].js");
const marketplaceApi=read("functions/api/marketplace/[[route]].js");
const marketplacePage=read("marketplace.html");
const rewards=read("functions/api/rewards/[[route]].js");
const marketplace=read("functions/api/marketplace/[[route]].js");
const creatorProfile=read("functions/api/creator-profile/[[route]].js");
const connect=read("connect-accounts.html");
const hub=read("creator-feedback.html");
const rewardsPage=read("rewards.html");
const rewardsAdmin=read("rewards-admin.html");
const primary=read("primary-admin.html");
const creator=read("creator.html");
const dashboard=read("dashboard.html");
const aiWidget=read("ai-assistant-widget.js");
assert(dashboard.includes('<script src="https://cdn.tailwindcss.com"></script>')&&dashboard.includes("<script>\n/* Workspace navigation: restore hash targets"),"Dashboard hash navigation must run in its own inline script, not inside the external Tailwind script tag.");
const login=read("login.html");
const onboarding=read("creator-onboarding.html");
const privacy=read("privacy-policy.html");
const terms=read("terms.html");
const homepage=read("index.html");
assert(!/\bcoins?\b|\brewards?\b|signup bonus|sign up bonus|earn coins/i.test(homepage)&&/campaign/i.test(homepage)&&/brand/i.test(homepage),"Public homepage must present the B2B campaign marketplace without coin or signup-reward marketing.");
assert(!/lorem ipsum|sample campaign|demo campaign|dummy data|replace me/i.test(homepage+marketplacePage+creator),"Public marketplace surfaces must not ship sample or unfinished placeholder content.");
assert(homepage.includes("/assets/creator-campaign-hero.svg")&&read("assets/creator-campaign-hero.svg").includes("<svg")&&read("assets/campaign-visual-fallback.svg").includes("<svg"),"Homepage and campaign cards must use self-hosted artwork and an available local fallback.");
const userWorkspaceRoutes=[...dashboard.matchAll(/<a class="navlink[^"]*" href="#([^"]+)"/g)].map(m=>m[1]);
assert(userWorkspaceRoutes.length===11&&new Set(userWorkspaceRoutes).size===11,"Creator workspace must expose 11 unique section routes alongside the separate Brand and Marketplace areas.");
for(const route of userWorkspaceRoutes)assert(dashboard.includes(route+":[")||dashboard.includes('if(page==="'+route+'")'),"User workspace route must have a dedicated page definition: "+route);
const ownerRoutes=[...primary.matchAll(/<a class="owner-nav" href="#([^"]+)"/g)].map(m=>m[1]);
assert(ownerRoutes.length===20&&new Set(ownerRoutes).size===20,"Primary Owner workspace must expose 20 unique section routes grouped by responsibility.");
for(const route of ownerRoutes)assert(primary.includes('id="'+route+'"')&&primary.includes(route+':"'),"Primary Owner route must map to a dedicated section: "+route);
assert(primary.includes("primary-admin/request-inbox")&&primary.includes("function loadOwnerRequestInbox")&&primary.includes("requestInboxSection:\"requests\"")&&primary.includes("ownerRequestInboxBadge")&&read("admin.html").includes("requests.view")&&read("admin.html").includes("function loadStaffRequestInbox"),"Owner and permission-enabled staff workspaces must expose the connected pending request inbox.");
assert(read("functions/_shared/api-router.js").includes('"requests.view"')&&read("functions/_shared/api-router.js").includes('staffPermissions.includes("requests.view")'),"Request inbox permission must be accepted and enforced server-side for staff accounts.");


assert(social.includes('const PROVIDERS=["youtube","bluesky","mastodon"]'),"OAuth provider allowlist must exclude retired Meta and Twitch integrations.");
assert(social.includes('scope:"https://www.googleapis.com/auth/youtube.readonly"'),"YouTube OAuth must request only youtube.readonly.");
assert(social.includes("part=snippet,statistics&mine=true")&&social.includes("avatar_url")&&social.includes("subscriber_count"),"YouTube connection must fetch basic channel identity, avatar and subscriber count.");
assert(social.includes('if(action==="facebook"||action==="instagram"||action==="twitch"||action==="bluesky")'),"Meta, Twitch and legacy Bluesky App Password API routes must be blocked.");
assert(social.includes('row.provider==="facebook"||row.provider==="instagram"')&&social.includes("provider_retired"),"Old Meta OAuth callbacks must be retired before token exchange.");
assert(social.includes("YouTube publishing is disabled. Air Snatcher requests only the free youtube.readonly scope.")&&dashboard.includes("Read-only YouTube connection"),"YouTube upload endpoints must be blocked under the readonly-only scope.");
assert(connect.includes('const PROVIDERS=["youtube","mastodon"]')&&connect.includes('BIO_PROVIDERS=[{id:"facebook"')&&connect.includes('{id:"instagram"')&&connect.includes('{id:"reddit"')&&connect.includes('{id:"twitch"')&&connect.includes('{id:"bluesky"')&&connect.includes('{id:"x"')&&connect.includes('{id:"linkedin"'),"Connect Accounts must show approved OAuth providers plus manual profile-verification options for Facebook, Instagram, Reddit and Twitch.");
assert(connect.includes("/api/social-verification/start")&&connect.includes("/api/social-verification/verify")&&connect.includes("Copy Code")&&connect.includes("Open Profile in New Tab")&&connect.includes("Verify Account")&&connect.includes('target="_blank"'),"Bio-code connection must include all three inline verification steps and new-tab profile opening.");
assert(connect.includes('{id:"bluesky"')&&connect.includes('https://bsky.app/profile/yourname.bsky.social')&&connect.includes("/api/social-verification/start")&&!connect.includes('type="password"'),"Bluesky must remain clearly marked unavailable without disabling the connect-screen action or pretending OAuth is configured.");
assert(bio.includes('const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789"')&&bio.includes("crypto.subtle.digest")&&bio.includes("code_hash")&&bio.includes("owner/queue")&&bio.includes("owner/review")&&bio.includes("social_bio_verifications"),"Zero-API bio verification must generate six-character codes, hash them and provide an Owner review queue.");
assert(!bio.includes("graph.facebook.com")&&!bio.includes("oauth.reddit.com")&&!bio.includes("api.instagram.com"),"Bio verification must not call Meta or Reddit APIs.");
assert(bio.includes("target")||connect.includes("target=\"_blank\""),"Bio verification must support public profile ownership review.");
assert(rewards.includes('const categories=["THUMBNAIL_VOTE","CONTENT_AUDIT","COLLAB_PROOF"]'),"Coin task categories must be limited to policy-safe creator feedback.");
for(const key of ["portfolio_complete","social_accounts_2","vote_3_thumbnails","first_content_audit"])assert(rewards.includes('key:"'+key+'"'),"Creator Roadmap is missing "+key+".");
assert(rewards.includes("UPDATE reward_tasks SET active=0 WHERE upper(category) IN ('FOLLOW','LIKE','SUBSCRIBE','COMMENT','SHARE')"),"Legacy engagement-for-reward tasks must be deactivated.");
assert(rewardsAdmin.includes('value="THUMBNAIL_VOTE"')&&rewardsAdmin.includes('value="CONTENT_AUDIT"')&&rewardsAdmin.includes('value="COLLAB_PROOF"')&&!rewardsAdmin.includes('value="FOLLOW"')&&!rewardsAdmin.includes('value="LIKE"'),"Owner reward task controls must not offer fake-engagement categories.");
assert(feedback.includes("creator_thumbnail_tests")&&feedback.includes("creator_thumbnail_votes")&&feedback.includes("CONTENT_AUDIT")&&feedback.includes("COLLAB_PROOF")&&feedback.includes("coins_awarded"),"Creator Feedback API must support A/B votes, audits, collaboration proof and coin awards.");
assert(hub.includes("Thumbnail & Title A/B Testing")&&hub.includes("Content & Script Audit")&&hub.includes("Cross-Platform Shoutout & Collab Exchange")&&hub.includes("ownerQueue")&&hub.includes("bioQueue"),"Creator Feedback Hub UI must expose all three safe task types and Owner review.");
assert(feedback.includes("creator_feedback_requests")&&feedback.includes("CREATOR_REQUEST_SPEND")&&feedback.includes("INSUFFICIENT_COINS")&&feedback.includes("THUMBNAIL_AB_TEST")&&feedback.includes("SCRIPT_VIDEO_AUDIT")&&feedback.includes("SHOUTOUT_COLLAB"),"Creator Feedback must support coin-funded published creator requests with server-side costs.");
assert(hub.includes("Post Feedback / Collab Request")&&hub.includes("requestModal")&&hub.includes("requestFeed")&&hub.includes("votedCount"),"Creator Feedback Hub must expose the publish modal, live request feed and accurate vote counter.");
assert(rewardsAdmin.includes(".sidefoot{color:#374151!important}")&&rewardsAdmin.includes("color:#374151;margin:4px 0"),"Rewards admin inactive navigation and sidebar status text must remain readable on the cream theme.");
assert(rewardsPage.includes("/creator-feedback.html")&&rewardsPage.includes("0 / 4"),"Creator Hub must link to feedback tasks and show four roadmap milestones.");
assert(creatorProfile.includes("status='VERIFIED'")&&creatorProfile.includes("avatar_url,subscriber_count"),"Public creator profile API must expose only verified profiles and YouTube metrics.");
assert(creator.includes("✓ VERIFIED")&&creator.includes("subscribers"),"Public creator portfolio must display trust badges and YouTube subscriber count.");
assert(marketplace.includes("FOLLOWER_THRESHOLD_REQUIRED")&&marketplace.includes("creator_audience_verifications")&&marketplace.includes("compensation_type")&&marketplace.includes("premium_minimum_followers:10000")&&marketplace.includes("VIP membership does not bypass audience verification"),"Small and Premium campaign applications must require 500/10,000 manually verified followers without VIP bypass.");
assert(marketplace.includes("ADD COLUMN image_url TEXT NOT NULL DEFAULT")&&marketplace.includes('["authorization_basis"')&&marketplace.includes("vip_only,image_url,creator_tier,authorization_basis")&&marketplace.includes("vipOnly,imageUrl,creatorTier,authorizationBasis"),"Marketplace campaign image URLs, creator reward category and campaign authorization evidence must be migrated and persisted in D1.");
assert(marketplace.includes("imageUrl&&!validHttps(imageUrl)")&&marketplace.includes("image_url=?,creator_tier=?,status=?"),"Campaign image URLs must be validated as HTTPS on create and edit.");
assert(marketplacePage.includes('name="image_url"')&&marketplacePage.includes('image_url:fd.get("image_url")')&&marketplacePage.includes("campaign-visual-fallback.svg"),"Brand campaign creation must preview, save and gracefully fall back for campaign imagery.");
const linkPreview=read("functions/api/link-preview/[[route]].js"),accountsPage=read("connect-accounts.html"),dashboardPage=read("dashboard.html");
assert(linkPreview.includes("ALLOWED_HOSTS")&&linkPreview.includes("og:image")&&linkPreview.includes("twitter:image")&&linkPreview.includes("fetchOembed")&&linkPreview.includes("readBounded")&&linkPreview.includes("redirect:\"manual\"")&&linkPreview.includes("AbortSignal.timeout"),"Public social link previews must fetch Open Graph images safely with redirect and timeout protections.");
assert(accountsPage.includes("fetchLinkPreview")&&accountsPage.includes("Fetching public profile image and details")&&accountsPage.includes("account.profile_url||account.url")&&accountsPage.includes("fetchLinkPreview(item.profile_url)"),"Connected and manually linked social profiles must display fetched public profile artwork.");
assert(dashboardPage.includes("data-social-preview-url")&&dashboardPage.includes("/api/link-preview"),"User dashboard connected-account status cards must display native or fetched profile photos.");
assert(accountsPage.includes('image.src="/as-logo.webp"')&&creator.includes('image.src="/as-logo.webp"')&&dashboardPage.includes('img.src="/as-logo.webp"'),"Social profile image cards must fall back to the local Air Snatcher brand image when a remote thumbnail fails.");
assert(dashboardPage.includes("campaignPreviewImage")&&dashboardPage.includes("loadCampaignPostPreview")&&dashboardPage.includes("Fetching public post image and details"),"Campaign target links must render real public post images and metadata.");
assert(creator.includes("social-preview-avatar")&&creator.includes("/api/link-preview"),"Public creator portfolios must fetch missing social profile artwork.");
assert(social.includes("avatar_url:u.profile_image_url")&&social.includes("avatar_url:d.avatar"),"Twitch and Mastodon OAuth profiles must store their native avatar images.");
assert(rewards.includes("before sending a Shoutout or Collaboration request"),"Shoutout collaboration requests must require at least one connected account.");
assert(primary.includes("Creator Feedback & Social Verification")&&primary.includes("/creator-feedback.html"),"Primary Owner workspace must link to the feedback and verification review queues.");
assert(primary.includes('<body class="primary-owner-emerald">')&&!primary.includes('<body class="primary-owner-emerald staff-gold">')&&!primary.includes('document.body.classList.toggle("staff-gold",true)')&&primary.includes('document.body.classList.remove("staff-gold")')&&read("air-snatcher-unified.css").includes("body.primary-owner-emerald .owner-sidebar")&&read("air-snatcher-unified.css").includes("#062e26")&&read("air-snatcher-unified.css").includes("#064e3b")&&read("air-snatcher-unified.css").includes("body.staff-gold .owner-sidebar"),"Primary Owner must remain Emerald Green and isolated from the separate staff-gold theme.");
const staffAdmin=read("admin.html");
assert(!staffAdmin.includes('<body class="staff-gold">')&&staffAdmin.includes('<body class="staff-workspace">')&&staffAdmin.includes('const isActiveStaff=!!owner.staff_role&&owner.staff_status==="ACTIVE";')&&staffAdmin.includes('document.body.classList.remove("staff-gold");if(isActiveStaff)document.body.classList.add("staff-gold");'),"Luxury Gold must remain hidden until an active Super Admin/Staff role is assigned.");
assert(dashboard.includes("Read-only YouTube connection")&&dashboard.includes("youtube.readonly"),"Dashboard must hide YouTube publishing under readonly-only OAuth.");
assert(login.includes('location.replace("/connect-accounts.html")')&&login.includes('location.replace("/dashboard.html")')&&!login.includes('location.replace("/creator-onboarding.html")')&&connect.includes("Skip for now → Go to Dashboard")&&!connect.includes('location.assign("/creator-onboarding.html")'),"Post-login onboarding must offer only social connect/skip and then open Dashboard without a creator verification screen.");
assert(!dashboard.includes('location.replace("/creator-onboarding.html")')&&!rewardsPage.includes('location.replace("/creator-onboarding.html")')&&rewardsPage.includes('location.replace("/connect-accounts.html")'),"Dashboard and Creator Hub must not redirect users into the retired creator verification blocker.");
assert(rewards.includes('UPDATE users SET onboarding_completed=1')&&rewards.includes('onboarding_completed:1'),"Social connect/skip must persist the completed onboarding flag in D1.");
assert(!rewards.includes("Complete Creator Verification and wait for Primary Super Admin approval before using Creator Rewards")&&rewards.includes('["users","onboarding_completed","INTEGER NOT NULL DEFAULT 0"]'),"Rewards API must no longer enforce creator verification and must maintain onboarding_completed.");
assert(rewardsPage.includes("/api/rewards/onboarding")&&rewardsPage.includes('location.replace("/connect-accounts.html")')&&!rewardsPage.includes('location.replace("/creator-onboarding.html")'),"Direct Creator Hub visits must require only the social connect/skip onboarding choice.");
assert(rewardsPage.includes("fetchPublicLinkPreview")&&rewardsPage.includes("attachPublicLinkPreview")&&rewardsPage.includes("taskProofPreview")&&rewardsPage.includes("verificationProofPreview"),"Creator Hub must fetch public social profile, portfolio, verification and task proof link previews with imagery.");

assert(!login.includes("<span>Facebook</span>")&&!login.includes("<span>Instagram</span>"),"Retired Meta networks must not be presented as supported sign-in or connection options.");
assert(privacy.includes("youtube.readonly")&&!privacy.includes("youtube.upload")&&privacy.includes("zero-API bio-code"),"Privacy policy must match readonly YouTube and zero-API profile verification.");
assert(terms.includes("does not offer coins, payments or other rewards for watching videos")&&terms.includes("Shoutout Collaborations"),"Terms must prohibit artificial engagement rewards and disclose account eligibility.");

assert(login.includes("sendPasswordResetEmail")&&login.includes('id="forgotBtn"'),"Login must expose Firebase password recovery.");
assert(dashboard.includes("verifyBeforeUpdateEmail")&&dashboard.includes("reauthenticateWithCredential")&&dashboard.includes("updatePassword"),"User Change Email and Change Password must remain separate verified flows.");
assert(primary.includes('id="ownerForgotPassword"')&&primary.includes('id="ownerEmailForm"')&&primary.includes('id="ownerPasswordForm"'),"Primary Owner must retain separate recovery, Change Email and Change Password controls.");
const accountApi=read("functions/_shared/api-router.js");
assert(accountApi.includes("ACCOUNT_EMAIL_CHANGED")&&accountApi.includes("UPDATE users SET email=?")&&accountApi.includes("UPDATE primary_admins SET email=?"),"Verified email changes must sync to D1 and be audited.");
assert(accountApi.includes("CREATE TABLE IF NOT EXISTS vip_payment_settings")&&accountApi.includes("CREATE TABLE IF NOT EXISTS membership_requests")&&accountApi.includes("status IN ('pending','approved','rejected')"),"VIP receiving settings and pending payment requests must be persisted in D1.");
assert(accountApi.includes('route==="membership/payment-requests"')&&accountApi.includes('toUpperCase()==="SUBMIT_PROOF"')&&accountApi.includes("receipt_data")&&accountApi.includes("primary_admin_membership_notifications"),"Global membership checkout must persist payment requests, receipt proofs and owner notifications.");
assert(accountApi.includes('route==="primary-admin/global-membership-catalog"')&&accountApi.includes('route==="primary-admin/global-membership-requests"')&&accountApi.includes('route==="primary-admin/membership-payment-receipt"')&&accountApi.includes("entitlement_activated"),"Primary Owner must manage country pricing, methods, receipts and payment approval / entitlement activation.");
assert(primary.includes("globalMembershipPriceForm")&&!primary.includes("globalMembershipMethodForm")&&primary.includes("globalMembershipRequestList")&&primary.includes("globalMembershipNotifications")&&primary.includes("Use currently saved Global Bank Details")&&primary.includes("Send / update instructions")&&primary.includes("Approve & activate"),"Primary Owner UI must configure global prices, privately send saved receiving details per request, review requests, see notifications and approve proofs without exposing country-specific payment-method selection.");
assert(accountApi.includes('route==="primary-admin/payment-settings"')&&accountApi.includes('["approve","reject"].includes(action)')&&accountApi.includes("UPDATE users SET plan_key=?,plan_tier=?,plan_expires_at=?")&&accountApi.includes("plan_expires_at TEXT")&&accountApi.includes("VIP_MEMBERSHIP_ACTIVATED"),"Primary Owner payment configuration and dated VIP activation must be server-side.");
assert(accountApi.includes("billing_period TEXT NOT NULL DEFAULT")&&accountApi.includes("billing_period:\"MONTHLY\"")&&accountApi.includes("billing_period:\"YEARLY\"")&&accountApi.includes("?30:365"),"VIP requests must persist monthly/yearly billing and grant 30/365-day validity.");
assert(accountApi.includes("amount:5499")&&accountApi.includes("amount:25799")&&accountApi.includes("amount:139999")&&accountApi.includes("amount:349999")&&accountApi.includes("amount:70000000"),"Server-side VIP prices must match all five paid tiers.");
assert(accountApi.includes("methods:[\"UPI_QR\",\"UPI_ID\",\"NEFT_IMPS\"]")&&accountApi.includes("methods:[\"BANK_TRANSFER\"]")&&accountApi.includes("methods:[\"OFFICIAL_WIRE_OWNER\"]"),"Server-side payment locks must separate monthly, annual and enterprise checkout methods.");
assert(accountApi.includes("coin_multiplier")&&accountApi.includes("creator_slots")&&accountApi.includes("applications_monthly"),"VIP plan catalog must define campaign, creator-slot, application and coin multiplier entitlements.");
assert(accountApi.includes("connected_social_accounts:2")&&accountApi.includes("connected_social_accounts:5")&&accountApi.includes("connected_social_accounts:10")&&accountApi.includes("connected_social_accounts:25")&&accountApi.includes("connected_social_accounts:50")&&accountApi.includes("connected_social_accounts:0"),"VIP plan catalogue must define aggregate connected social-account caps for all six tiers.");
const socialAuth=read("functions/api/social-auth/[[route]].js"),socialBio=read("functions/api/social-verification/[[route]].js");
assert(socialAuth.includes("checkConnectedAccountSlot")&&socialAuth.includes("account_plan:accountPlan")&&socialAuth.includes("connected_accounts_per_platform")&&socialAuth.includes("platform_limit"),"OAuth connection callbacks must enforce configurable per-platform limits and return plan usage.");
assert(socialBio.includes("checkConnectedAccountSlot")&&socialBio.includes("account_plan:accountPlan")&&socialBio.includes("connected_accounts_per_platform")&&socialBio.includes("platform_limit"),"Zero-API profile verification must enforce the same configurable per-platform limits.");
assert(socialBio.includes("UNIQUE(user_id,platform,profile_url)")&&socialBio.includes("WHERE user_id=? AND platform=? AND profile_url=?"),"Zero-API verification must support multiple distinct profiles on the same platform without losing existing records.");
assert(socialBio.includes("ON CONFLICT(user_id,platform,profile_url)")&&connect.includes("const existingAccounts=accounts.filter(a=>a.platform===p.id)")&&connect.includes("if(atAccountLimit)action.disabled=true")&&connect.includes("existingAccounts.length>=Number(accountPlan.platform_limit??1)")&&connect.includes("platform_limit"),"Creator account UI must enforce the free one-account-per-platform baseline while preserving multi-profile storage for higher tiers.");
assert(primary.includes("Payment Receiving Details")&&primary.includes("vipPaymentSettingsForm")&&primary.includes("Approve & Activate VIP")&&primary.includes("data-vip-reject"),"Primary Owner must be able to configure receiving details and approve or reject VIP requests.");
assert(dashboard.includes("membership/global-catalog")&&dashboard.includes("membership/payment-requests")&&dashboard.includes("owner_payment_instructions")&&dashboard.includes("vipMembershipInstructions")&&dashboard.includes("vipCopyPaymentInstructions")&&dashboard.includes("vipPlanBadge")&&dashboard.includes("renderVipMembershipBadges")&&dashboard.includes("submitVipPaymentProof"),"User checkout must show Owner-sent private bank instructions, copy details, payment proof upload and membership badges.");
assert(accountApi.includes('const tiers=[["PRIME","Prime",6900]')&&dashboard.includes("membership/global-catalog")&&dashboard.includes("renderVipMembershipBadges"),"Membership cards must render D1-backed catalogue prices and entitlements instead of stale hardcoded price strings.");
assert(dashboard.includes("Select your country")&&dashboard.includes("daily reference rates")&&dashboard.includes("Rates By Exchange Rate API")&&dashboard.includes("payment_reference")&&dashboard.includes("700 KB"),"Global membership checkout must disclose daily reference FX conversion, provider attribution and payment proof collection.");
assert(dashboard.includes('api("/api/notifications")')&&dashboard.includes('api("/api/notifications/read",{method:"POST",body:JSON.stringify({all:true})})')&&dashboard.includes("right:0;left:auto")&&dashboard.includes("#4B5563"),"Notification refresh/read-all must use the D1 API and the dropdown must align correctly.");
assert(marketplaceApi.includes("applications_monthly")&&marketplaceApi.includes("creator_slots")&&marketplaceApi.includes("planLimits"),"Marketplace API must enforce the active VIP campaign, creator slot and monthly application limits.");
assert(marketplacePage.includes("marketVipBadge")&&marketplacePage.includes("VIP · "), "Marketplace must display the user's active VIP plan badge.");
assert(rewards.includes("vipCoinMultiplier")&&rewards.includes("awarded_coins"),"Verified reward payouts and roadmap rewards must apply the active VIP coin multiplier.");
assert(feedback.includes("VIP multiplier applied")&&feedback.includes("coin_multiplier"),"Creator feedback coin rewards must apply the active VIP multiplier.");
assert(marketplacePage.includes("cdn.tailwindcss.com")&&marketplacePage.includes("body>div.min-h-screen{display:flex")&&marketplacePage.includes("height:100vh")&&marketplacePage.includes("#campaignGrid"),"Marketplace must load dashboard utility styles and render a sticky, responsive sidebar with a visible campaign grid.");
assert(aiWidget.includes("position:fixed;right:0")&&aiWidget.includes("translateX(105%)")&&aiWidget.includes("asAiPanel.as-open"),"AI Creator Assistant must open as a right-side drawer.");
assert(connect.includes("function normalizeProvider")&&connect.includes("youtubeoauth")&&connect.includes("cache:\"no-store\"")&&connect.includes("history.replaceState"),"Social accounts must normalize provider aliases, fetch fresh D1 state and clean OAuth callback parameters.");
assert(hub.includes("Post Feedback / Collab Request")&&!hub.includes("No A preview")&&!hub.includes("No B preview"),"Creator Feedback must have a visible request action and no static empty media placeholders.");
assert(feedback.includes("DELETE FROM creator_thumbnail_tests WHERE id LIKE 'thumb-test-%'")&&feedback.includes('["creator_thumbnail_tests","created_at"]')&&feedback.includes("creator_thumbnail_votes")&&feedback.includes("CREATOR_FEEDBACK_REWARD"),"Creator Feedback feed must remove seeded placeholders, migrate sortable test dates and persist unique votes/rewards.");
const earnCenter=read("earn-center.html"),earnApi=read("functions/api/earn/[[route]].js");
assert(earnCenter.includes("const cards=await Promise.all(rows.map(async c=>")&&earnCenter.includes('[...cards,...failed].join("")'),"Earn Center campaign renderer must await Promise.all before joining HTML cards.");
assert(earnCenter.includes("function youtubeId(value)")&&earnCenter.includes('"shorts","embed","live","v"')&&earnCenter.includes("/api/link-preview")&&earnCenter.includes("img.youtube.com/vi/")&&earnCenter.includes("mqdefault.jpg"),"Earn Center must detect supported YouTube URLs, fetch oEmbed titles and fall back between thumbnail sizes.");
assert(earnCenter.includes("/api/link-preview")&&earnCenter.includes("targetMediaPreview")&&earnCenter.includes("data.thumbnail_url=resolveTaskThumbnail({thumbnail_url:mediaPreview.thumbnail_url"),"Earn Center must preview direct images/social links and submit the resolved fetched thumbnail URL.");
assert(earnCenter.includes("function validateCreateForm()")&&earnCenter.includes("walletBalance<budget")&&earnCenter.includes("taskBudgetValidation"),"Earn Center publish button must validate required fields and show an insufficient-wallet message.");
assert(earnApi.includes("c.thumbnail_url")&&earnApi.includes("thumbnail_url,reward_coins")&&earnApi.includes("PRAGMA table_info(earn_campaigns)")&&earnCenter.includes("thumbnail_url"),"Earn Center thumbnails must be migrated into D1 and returned for Discover, My Tasks and My campaigns.");
assert(earnApi.includes("notifyManagement(db,env")&&earnApi.includes("CAMPAIGN_PUBLISHED")&&earnApi.includes("PROOF_SUBMITTED")&&earnApi.includes("CREATOR_ACCEPTED"),"Earn Center user actions must create notifications for the user, campaign owner and management accounts.");
assert(earnApi.includes('includes("earn.view")')&&read("functions/_shared/api-router.js").includes('"earn.view"')&&read("primary-admin.html").includes('value="earn.view"')&&read("admin.html").includes("staffEarnNotifications"),"Earn Center notifications must be permission-gated and visible in the staff workspace when the Primary Owner grants earn.view.");
assert(read("earn-center-admin.html").includes("data-open-notice")&&read("earn-center-admin.html").includes("Open related item"),"Primary Owner Earn Center notifications must open their related campaign or creator submission.");

const earnAdmin=read("earn-center-admin.html"),geminiApi=read("functions/api/ai-assistant/[[route]].js");
assert(earnApi.includes("budget_on_hold")&&earnApi.includes("budget_refunded")&&earnApi.includes("lifecycle_status")&&earnApi.includes("earn_campaign_failures")&&earnApi.includes("reachablePublicTarget"),"Earn Center D1 must track held, refunded and FAILED campaign states and verify public target URLs before funding.");
assert(earnApi.includes('route==="admin/campaign-refund"')&&earnApi.includes('route==="admin/user-refund"')&&earnApi.includes('route==="admin/campaign-action"')&&earnApi.includes("admin_refund_logs"),"Primary Owner refunds and campaign force actions must use authenticated atomic D1 endpoints with an audit log.");
assert(earnApi.includes('route==="campaigns/"+')===false&&earnApi.includes('CAMPAIGN_CANCELLED')&&earnApi.includes("CAMPAIGN_REFUND_REQUESTED"),"User campaign cancellation and bug/refund requests must create user and management notifications.");
assert(earnCenter.includes("data-cancel-refund")&&earnCenter.includes("data-refund-request")&&earnCenter.includes("campaign_failures"),"User My campaigns must show cancellation/refund and report options, including failed creation attempts.");
assert(earnAdmin.includes("Manual User Coin Refund")&&earnAdmin.includes("data-manual-campaign-refund")&&earnAdmin.includes("Mark Failed & Refund")&&earnAdmin.includes("Force Close & Refund"),"Primary Owner oversight must expose per-campaign and direct user refund controls.");
assert(geminiApi.includes("GEMINI_API_KEY")&&geminiApi.includes('const GEMINI_MODEL="gemini-3.5-flash-lite"')&&geminiApi.includes('":generateContent"')&&geminiApi.includes('"x-goog-api-key":env.GEMINI_API_KEY')&&geminiApi.includes("GEMINI_FREE_TIER_CONFIRMED")&&geminiApi.includes("systemInstruction")&&geminiApi.includes("Hinglish"),"AI Creator backend must call Gemini 2.5 Flash server-side with context, multilingual instructions and free-tier guards.");
assert(aiWidget.includes("data-prompt=")&&aiWidget.includes("content_mode:")&&aiWidget.includes("platform:")&&aiWidget.includes("asAiNew"),"AI Creator quick actions, selected context and reset control must remain wired.");





assert(dashboard.includes('data-edit-campaign="')&&dashboard.includes('data-delete-campaign="')&&dashboard.includes("function renderCampaignAnalytics()"),"Existing campaign management and analytics must remain intact.");
assert(accountApi.includes("primary-admin/campaign-reports")&&accountApi.includes("CAMPAIGN_REPORT_REVIEWED"),"Primary Owner campaign report moderation must remain intact.");
assert(!/DROP\s+TABLE|DELETE\s+FROM\s+users/i.test(rewards),"Rewards migrations must not delete user records.");

const youtubeRoute=accountApi.slice(accountApi.indexOf('if(request.method==="GET"&&route==="youtube/latest")'),accountApi.indexOf('if(request.method==="GET"&&route==="youtube/latest")')+3000);
assert(youtubeRoute.includes('redirect:"manual"')&&youtubeRoute.includes("AbortSignal.timeout(10000)")&&youtubeRoute.includes("page.status>=300&&page.status<400"),"Public YouTube channel lookup must reject redirects and use a bounded timeout to prevent redirect-based SSRF.");
assert(youtubeRoute.includes("channelUrl.search||channelUrl.hash")&&youtubeRoute.includes("channelUrl.username||channelUrl.password")&&youtubeRoute.includes("validChannelPath"),"Public YouTube channel lookup must accept only canonical YouTube channel URL paths without credentials, query strings or fragments.");
assert(youtubeRoute.includes("html.length>3000000"),"Public YouTube channel lookup must reject oversized channel pages.");
// Regression guard for the live D1-backed seasonal theme endpoints and preview loader.
const seasonalTheme=read("seasonal-theme.js");
assert(accountApi.includes("site_theme_schedules")&&accountApi.includes('route==="active-theme"')&&accountApi.includes('route==="admin/theme-schedule"')&&accountApi.includes("Only the authenticated Primary Super Admin")&&primary.includes('api("admin/theme-schedule"')&&primary.includes('method:"POST"')&&seasonalTheme.includes('fetch("/api/active-theme"'),"Primary Owner theme schedules must save to D1 through the protected POST endpoint and be consumed by the public active-theme loader.");
assert(accountApi.includes('grantType==="COMPLIMENTARY"')&&accountApi.includes("COMPLIMENTARY_VIP_GRANTED")&&accountApi.includes("grantReason.length<8")&&primary.includes('value="COMPLIMENTARY"'),"Complimentary VIP must be a separate Primary Owner-only grant with a required reason and audit record.");
assert(accountApi.includes('const effectiveUserPlan=status==="ACTIVE"&&(!expiresAt||Date.parse(expiresAt)>Date.now())?planKey:"FREE"')&&accountApi.includes("An active paid plan must have an expiry date in the future."),"Pending, suspended or expired plan assignments must never leak paid access through the legacy users.plan_key fallback.");
assert(accountApi.includes('taskLimit=effectivePlan==="FREE"?2:null')&&accountApi.includes("usedTasks+1>taskLimit")&&accountApi.includes("reward_tasks rt INNER JOIN campaigns c ON c.id=rt.campaign_id")&&accountApi.includes("totalTasks?.total||0)>=taskLimit"),"Campaign launch, task creation and duplication must enforce one configured total task cap server-side.");
console.log("AIR SNATCHER integrated release checks passed: zero-cost connections, bio-code verification, safe creator rewards, eligibility gates, onboarding and existing account/campaign controls.");
