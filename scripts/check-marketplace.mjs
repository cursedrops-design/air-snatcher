import fs from "node:fs";
import vm from "node:vm";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const read=p=>fs.readFileSync(p,"utf8");
for(const file of ["functions/api/marketplace/[[route]].js"]){
  const result=spawnSync(process.execPath,["--check",file],{encoding:"utf8"});
  if(result.status!==0)throw new Error("Marketplace API syntax failed: "+file+"\n"+(result.stderr||result.stdout));
}
for(const file of ["marketplace.html","marketplace-admin.html"]){
  const html=read(file),scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(m=>/type=["']module["']/i.test(m[1])&&!/\bsrc=/i.test(m[1]));
  if(!scripts.length)throw new Error("No inline module script found in "+file);
  for(let i=0;i<scripts.length;i++){
    const temp=path.join(os.tmpdir(),"air-marketplace-"+process.pid+"-"+i+".mjs");
    fs.writeFileSync(temp,scripts[i][2]);
    const result=spawnSync(process.execPath,["--check",temp],{encoding:"utf8"});
    fs.rmSync(temp,{force:true});
    if(result.status!==0)throw new Error("Marketplace page module syntax failed: "+file+"\n"+(result.stderr||result.stdout));
  }
}
const api=read("functions/api/marketplace/[[route]].js");
const marketplacePage=read("marketplace.html");
const ownerPage=read("marketplace-admin.html");
const policyStart=api.indexOf("function campaignPolicyViolation");
const policyEnd=api.indexOf("\nlet marketplaceSchemaReady",policyStart);
if(policyStart<0||policyEnd<0)throw new Error("Campaign policy filter is missing.");
const policyCheck=vm.runInNewContext("("+api.slice(policyStart,policyEnd)+")");
for(const sample of ["Buy 1,000 views for this post","Minimum 10,000 subscribers","Follow-for-follow campaign","Please like our page","Must subscribe to the channel","Require a 5-star review"])if(!policyCheck(sample,"","",[]))throw new Error("Prohibited campaign request was not blocked: "+sample);
for(const sample of ["Paid creator partnership for an original product demo","Please follow the brand style guide","Honest product feedback with clear sponsorship disclosure"])if(policyCheck(sample,"","",[]))throw new Error("Compliant creator campaign was incorrectly blocked: "+sample);

const sharedApi=read("functions/_shared/api-router.js");
const workspaceShell=read("workspace-shell.js");
const primaryAdminPage=read("primary-admin.html");
const staffAdminPage=read("admin.html");
if(!api.includes("WHERE NOT EXISTS (SELECT 1 FROM marketplace_submissions WHERE application_id=? AND status='PENDING')")||!api.includes("You already have a submission awaiting brand review."))throw new Error("Creators must have only one pending proof submission per application, with resubmission allowed after review.");

const identityBlock=api.slice(api.indexOf("async function identity"),api.indexOf("async function standardUser"));
for(const token of ['h.startsWith("Bearer ")','token.length>10000','u.disabled===true','payload.aud!==project','payload.iss!=="https://securetoken.google.com/"+project','payload.sub!==u.localId','if(!u.emailVerified)'])if(!identityBlock.includes(token))throw new Error("Marketplace Firebase identity gate is missing: "+token);
const standardBlock=api.slice(api.indexOf("async function standardUser"),api.indexOf("const safeCampaign"));
for(const token of ['user.status!=="ACTIVE"','user.role!=="USER"&&!allowOwnerRead','staff||(owner&&!allowOwnerRead)||(!owner&&allowOwnerRead)','Owner preview is read-only'])if(!standardBlock.includes(token))throw new Error("Marketplace role separation is missing: "+token);
const adminGateStart=api.indexOf('if(route.startsWith("admin/"))');
const adminGateEnd=api.indexOf('await ensureSchema(db);',adminGateStart);
const adminGate=api.slice(adminGateStart,adminGateEnd);
if(!adminGate.includes("primary_admins WHERE user_id=? AND status='ACTIVE'"))throw new Error("Marketplace moderation routes must require an active Primary Super Admin.");
if(!api.includes('request.method==="GET"&&["campaigns","mine"].includes(route)'))throw new Error("Primary Owner marketplace preview must be read-only and limited to campaign listing routes.");
const handler=api.slice(api.indexOf("export async function onRequest"));
if(handler.indexOf("const who=await identity(request,env)")<0||handler.indexOf("await ensureSchema(db)")<handler.indexOf("const who=await identity(request,env)"))throw new Error("Marketplace D1 schema setup must happen only after authenticated identity is established.");
for(const token of ["marketplace_campaigns","marketplace_applications","marketplace_submissions","accounts:lookup","emailVerified","standardUser","admin/campaigns","/apply","SHORTLISTED","ACCEPTED","APPROVED","REJECTED","MARKETPLACE_CAMPAIGN_MODERATED","marketplace_applications x WHERE x.campaign_id=c.id","No application status was changed","INSERT OR IGNORE INTO users (id,email,password_hash,display_name,role,status)","u.disabled===true","payload.aud!==project","This submission has already been reviewed","WHERE id=? AND status='PENDING'","type===\"PAID\"&&amount<=0"]){
  if(!api.includes(token))throw new Error("Marketplace API missing required security/workflow element: "+token);
if(api.includes("u.email AS creator_email"))throw new Error("Brand applicant views must not expose creator account email addresses.");
}
if(!api.includes("const status=Number.isInteger(e.status)?e.status:500;")||api.includes('return json({error:e.message||"Marketplace request failed."},e.status||500)'))throw new Error("Marketplace API must not expose raw internal error messages.");
if(api.includes("deadline=b.deadline")||api.includes("validDate("))throw new Error("Marketplace must not validate or enforce application deadlines.");
if(!api.includes("const platforms=new Set(")||!api.includes("Flipkart")||!api.includes("Pinterest")||!api.includes("LinkedIn"))throw new Error("Marketplace platform validation list is incomplete.");
if(!api.includes("Creator slots cannot be lower than the number of creators already accepted.")||!api.includes("UPDATE marketplace_campaigns SET title=?,brand_name=?,description=?,platforms_json=?"))throw new Error("Brand campaign edits must validate every campaign field and preserve accepted creator capacity.");
if(!api.includes("PAYOUT_ENCRYPTION_KEY")||!api.includes('name:"AES-GCM"')||!api.includes("marketplace_creator_payouts")||!api.includes("payout_ciphertext")||!api.includes("payout_iv"))throw new Error("Creator payout details must be encrypted at rest with AES-GCM and never stored as plaintext.");
if(!api.includes('route==="admin/health"')||!api.includes("Payout encryption self-test failed")||!ownerPage.includes("/api/marketplace/admin/health")||!ownerPage.includes("systemHealth"))throw new Error("Primary Owner marketplace workspace must verify D1 and payout encryption readiness without exposing secrets.");
if(!api.includes("minimum_followers:500")||!api.includes("premium_minimum_followers:10000")||!api.includes("verifiedFollowers>=10000")||!api.includes("VIP membership does not bypass audience verification")||!api.includes("admin/audience-verifications")||!ownerPage.includes("audienceQueue"))throw new Error("Small/Premium creator eligibility must require 500/10,000 verified followers and must not be bypassed by VIP.");
if(!api.includes("marketplace_reward_rules")||!api.includes("admin/reward-rules")||!api.includes("creator_tier TEXT NOT NULL DEFAULT 'SMALL'")||!api.includes("minimumReward")||!marketplacePage.includes('name="creator_tier"')||!ownerPage.includes('id="rewardRules"')||!ownerPage.includes('/api/marketplace/admin/reward-rules'))throw new Error("Currency-specific Small/Premium minimum rewards must be configurable by Primary Super Admin and enforced server-side.");
if(!api.includes("INSERT INTO creator_audience_verifications(user_id,profile_url,claimed_count,verified_count,status,review_note,reviewed_by,reviewed_at,updated_at)")||!api.includes("Follower verification request could not be confirmed in the shared database.")||!api.includes("request_id:saved.user_id")||!api.includes("DELETE FROM primary_admin_request_reads WHERE request_type='AUDIENCE_VERIFICATION' AND request_id=?"))throw new Error("Follower verification POST must persist to D1, confirm the saved request and reset unread alerts on resubmission.");
if(!api.includes("WHERE user_id=? AND status='PENDING'")||!api.includes("Verification decision could not be confirmed in D1.")||!api.includes('eligible:saved.status==="APPROVED"'))throw new Error("Follower verification approval must update and read back the same D1 record before confirming eligibility.");
if(!sharedApi.includes("CREATE TABLE IF NOT EXISTS creator_audience_verifications")||!sharedApi.includes('type:"AUDIENCE_VERIFICATION"')||!sharedApi.includes('Follower verification · claimed ')||sharedApi.includes('collect("AUDIENCE_VERIFICATION"')||!sharedApi.includes('"AUDIENCE_VERIFICATION","CREATOR_FEEDBACK"'))throw new Error("Primary Owner request inbox must read follower verification submissions from the same D1 table without silently swallowing query errors.");
if(!primaryAdminPage.includes('isAudienceVerification=type==="AUDIENCE_VERIFICATION"')||!primaryAdminPage.includes('Promise.allSettled([loadOwnerRequestInbox(),loadGlobalMembershipRequests()])')||!primaryAdminPage.includes('setInterval(pollOwnerMembership,15000)'))throw new Error("Primary Owner request inbox must surface and refresh follower verification requests alongside membership requests.");
if(!staffAdminPage.includes('api("primary-admin/request-inbox")')||!staffAdminPage.includes('loadStaffRequestInbox()},15000)'))throw new Error("Permissioned Staff request inbox must receive and refresh follower verification requests.");
if(!workspaceShell.includes('/marketplace-admin.html#audienceQueue')||!workspaceShell.includes('type==="AUDIENCE_VERIFICATION"')||!workspaceShell.includes('owner?15000:60000'))throw new Error("Owner notifications bell must link follower verification alerts to Marketplace Oversight and poll the shared inbox.");
if(!ownerPage.includes('Promise.all([loadBrandProfiles(),loadBrandNotifications(),loadOwnedBrands(),loadAuthorizationReviews(),loadAudience(),loadPayments()]).catch(e=>note(e.message))},15000)')||!marketplacePage.includes('loadDiscover().catch(error=>console.warn("Marketplace eligibility refresh failed:",error))},15000)'))throw new Error("Owner moderation, company brands, authorization reviews and User campaign eligibility must refresh after D1 approval.");
if(!api.includes("CREATE TABLE IF NOT EXISTS marketplace_admin_notifications")||!api.includes('route==="admin/brand-notifications"&&request.method==="GET"')||!api.includes("admin_notifications_created")||!ownerPage.includes("loadBrandNotifications")||!ownerPage.includes("data-brand-notice-read"))throw new Error("Every new brand registration must create a persistent Primary Super Admin alert and the owner queue must display and refresh it.");
if(!sharedApi.includes("MARKETPLACE_BRAND")||!sharedApi.includes("marketplace_admin_notifications")||!sharedApi.includes("New brand registration awaiting review")||!workspaceShell.includes('notificationType==="MARKETPLACE_BRAND"')||!workspaceShell.includes("/marketplace-admin.html#brandReview"))throw new Error("Company, owned-brand and third-party campaign alerts must appear in the global Owner notification bell and open the correct review workspace.");
if(!api.includes("CREATE TABLE IF NOT EXISTS marketplace_owned_brands")||!api.includes('route==="owned-brands"&&request.method==="GET"')||!api.includes('route==="owned-brands"&&request.method==="POST"')||!api.includes("admin/owned-brands")||!api.includes("Choose a company-owned brand that has been approved"))throw new Error("Parent companies must manage multiple approved owned brands and campaigns must validate ownership against D1.");
if(!marketplacePage.includes('id="ownedBrandPortfolio"')||!marketplacePage.includes('id="ownedBrandForm"')||!marketplacePage.includes('name="owned_brand_id"')||!marketplacePage.includes("syncAuthorizationFields"))throw new Error("Brand workspace must provide a simple company brand portfolio and relationship-aware campaign form.");
if(!api.includes("primary_brand_name")||!marketplacePage.includes('name="primary_brand_name"')||!ownerPage.includes("v.primary_brand_name||v.business_name"))throw new Error("Company registration must distinguish the parent company from its primary brand.");
if(!api.includes('authorizationBasis==="OFFICIAL_AFFILIATE"||String(b.compensation_type||"").toUpperCase()==="COMMISSION"')||!marketplacePage.includes("syncAllowedChannels")||!marketplacePage.includes('name="allowed_channels" required'))throw new Error("Affiliate campaigns must disclose affiliate relationships and allowed channels must follow selected platforms.");
if(!api.includes("authorization_review_status")||!api.includes('route==="admin/authorization-reviews"&&request.method==="GET"')||!api.includes("campaign-authorization")||!api.includes('authorizationReviewStatus=selfPromotion?"APPROVED":"PENDING"')||!api.includes('initialCampaignStatus=selfPromotion?"OPEN":"PAUSED"'))throw new Error("Affiliate and third-party campaigns must stay paused until Primary Super Admin verifies the permission URL.");
if((api.match(/code:"AUTHORIZATION_REVIEW_REQUIRED"/g)||[]).length<2||!api.includes("AND c.status='PAUSED'"))throw new Error("Neither brands nor owner moderation may reopen pending or rejected third-party campaigns to bypass authorization review.");
if(!ownerPage.includes('id="authorizationQueue"')||!ownerPage.includes("data-auth-review")||!ownerPage.includes("loadAuthorizationReviews"))throw new Error("Owner must have an actionable authorization review queue for affiliate and third-party campaigns.");

if(!api.includes("marketplace-brand-decision-")||!api.includes("Brand profile approved")||!api.includes("platform_notifications(id,user_id,announcement_id,title,message,category)"))throw new Error("Brand owners must receive an in-app notification when their registration is approved, rejected or suspended.");
if(!api.includes("datetime('now','+48 hours')")||!api.includes("due_at<=datetime('now')")||!api.includes("RESTRICTED_OVERDUE")||!api.includes("RESTRICTED_DISPUTE"))throw new Error("Paid creator proof approval must start a 48-hour SLA and restrict brands with overdue or disputed payments.");
if(!marketplacePage.includes("routing_number")||!marketplacePage.includes("sort_code")||!marketplacePage.includes("screenshot_url")||!marketplacePage.includes("Open screenshot proof"))throw new Error("Creator payout setup must support international routing details and both live-link and screenshot proof.");
if(!ownerPage.includes("data-payment-resolve")||!ownerPage.includes("data-audience-approve")||!ownerPage.includes("data-payment-status=\"SETTLED\""))throw new Error("Primary Owner must be able to review creator eligibility and resolve payment disputes.");
if(!marketplacePage.includes("p.transaction_reference")||!marketplacePage.includes("UTR / transaction reference")||!marketplacePage.includes("creator confirmation is pending"))throw new Error("Creator must see the brand's UTR and payment timestamp before confirming receipt.");



const page=read("marketplace.html"),owner=read("marketplace-admin.html"),dashboard=read("dashboard.html"),primary=read("primary-admin.html");
if(!api.includes("CREATE TABLE IF NOT EXISTS creator_profiles")||!api.includes("cp.public_enabled=1")||!api.includes("creator_portfolio_url"))throw new Error("Brand applicant review must link only creators who have enabled a public portfolio.");
if(!page.includes("/api/creator-profile?id=")||!page.includes("View public AIR SNATCHER portfolio"))throw new Error("Creator applications and brand review must surface public creator portfolios when available.");

if(!page.includes("data-edit-campaign")||!page.includes("Edit campaign details")||!page.includes("Save campaign"))throw new Error("Brand workspace must provide a guided campaign editing flow.");
if(!page.includes('id="marketDialog"')||!page.includes("function openDialog")||page.includes("prompt(")||page.includes("alert("))throw new Error("Marketplace user workflows must use the guided accessible dialog UI instead of browser prompts or alerts.");
for(const token of ['id="createForm"','data-apply','data-review-app','data-submit-proof','data-review-sub','/api/marketplace/campaigns','/api/marketplace/mine','/api/marketplace/submissions/']){
  if(!page.includes(token))throw new Error("Creator marketplace UI missing required workflow element: "+token);
}
for(const token of ["/api/marketplace/admin/campaigns","data-status","data-save"]){
  if(!owner.includes(token))throw new Error("Primary Owner marketplace oversight UI missing: "+token);
}
if(!dashboard.includes('href="/marketplace.html#discover"')||!dashboard.includes('href="/marketplace.html#brand"'))throw new Error("User dashboard must link separately to Marketplace discovery and Brand campaign management.");
if(!primary.includes('href="/marketplace-admin.html"'))throw new Error("Primary Super Admin panel must link to marketplace oversight.");
const connect=read("connect-accounts.html"),social=read("functions/api/social-auth/[[route]].js");
if(!connect.includes('const PROVIDERS=["youtube","mastodon"]')||!connect.includes('BIO_PROVIDERS=[{id:"facebook"')||!connect.includes('{id:"instagram"')||!connect.includes('{id:"reddit"')||!connect.includes('{id:"twitch"')||!connect.includes('{id:"bluesky"')||!connect.includes('{id:"x"')||!connect.includes('{id:"linkedin"'))throw new Error("OAuth providers must remain separate from all seven manual profile-verification options.");
if(!social.includes('if(action==="facebook"||action==="instagram"||action==="twitch"||action==="bluesky")'))throw new Error("Retired Meta, Twitch and legacy Bluesky API routes must fail closed before provider API requests.");
if(social.includes("META_APP_ID")||social.includes("META_CLIENT_SECRET"))throw new Error("Meta app credentials must not be referenced by the social API.");

const navStart=page.indexOf('<nav class="tabs" aria-label="Marketplace sections">');
if(navStart<0||page.includes('<nav class="tabs" aria-label="Marketplace sections"><nav'))throw new Error("Marketplace tabs must use one valid, non-nested navigation element.");
for(const token of ['workspace-nav-shell','workspace-nav-list','id="mainContent"','id="marketCoinBalance"','id="marketSignOut"','id="userEmail"','id="marketVipBadge"']){
 if(!page.includes(token))throw new Error("Marketplace must use the unified dashboard shell/header: missing "+token);
}
if(page.includes("Find your next collaboration.")||page.includes('class="hero"')||page.includes('← Dashboard</a>'))throw new Error("Marketplace must not render the disconnected marketing hero or isolated dashboard bar.");
for(const token of ['grid-template-columns:repeat(3,minmax(0,1fr))','@media(max-width:1050px)','@media(max-width:767px)','minmax(0,1.8fr) minmax(260px,1fr)','class="create-aside"','id="liveCampaignTitle"','id="livePlanLimits"','id="livePlatforms"']){
 if(!page.includes(token))throw new Error("Marketplace responsive workspace layout is missing: "+token);
}
for(const platform of ["YouTube","TikTok","Instagram","Facebook","Twitch","X","Reddit","Bluesky","Mastodon","Snapchat","Threads","Pinterest","LinkedIn","Amazon","Flipkart","Meesho","Myntra","Nykaa","Telegram","Discord",]){
 if(!page.includes(platform+':"')&&!page.includes(platform+":'"))throw new Error("Marketplace platform chip icon is missing for "+platform+".");
}
if(!page.includes('data-tab="discover"')||!page.includes('data-tab="applications"')||!page.includes('data-tab="brand"')||!page.includes('data-tab="create"'))throw new Error("Marketplace must expose all four workspace tabs.");

const brandAdminGate=api.slice(api.indexOf('if(route.startsWith("admin/"))'),api.indexOf("await ensureSchema(db);"));
if(!api.includes("CREATE TABLE IF NOT EXISTS marketplace_brand_profiles")||!api.includes('route==="brand-profile"&&request.method==="POST"')||!api.includes('route==="brand-profile"&&request.method==="GET"'))throw new Error("Brand profile registration must persist and read business details in D1.");
if(!api.includes('route==="admin/brand-profiles"&&request.method==="GET"')||!api.includes('admin\\/brand-profiles\\/([A-Za-z0-9_-]+)')||!brandAdminGate.includes("primary_admins WHERE user_id=? AND status='ACTIVE'"))throw new Error("Brand profile moderation must be restricted to the Primary Super Admin and support Firebase UIDs.");
if(!api.includes("BRAND_APPROVAL_REQUIRED")||!api.includes("WHERE user_id=? AND status='APPROVED'"))throw new Error("Campaign publishing must require an approved brand profile.");
if(!api.includes("An approved brand profile is required to reopen campaigns.")||!api.includes("UPDATE marketplace_campaigns SET status='PAUSED'")||!api.includes('status==="REJECTED"||status==="SUSPENDED"'))throw new Error("Rejected or suspended brands must not keep active campaigns or reopen paused campaigns.");
if(!api.includes("function campaignPolicyViolation")||!api.includes("PLATFORM_POLICY_REVIEW_REQUIRED")||!api.includes("platform_compliance_accepted")||!api.includes("DIRECT-PAYMENT-48H+PLATFORM-COMPLIANCE-v2")||!marketplacePage.includes('name="platform_compliance_accepted"'))throw new Error("Brand campaigns must require platform-compliance acceptance and reject prohibited artificial engagement or fake-review requests.");
if(!marketplacePage.includes('data-tab="brandProfile"')||!marketplacePage.includes('id="brandProfileForm"')||!marketplacePage.includes('id="brandApprovalGate"'))throw new Error("User marketplace must expose brand registration and gate campaign publishing pending approval.");
for(const currency of ["USD","INR","GBP","EUR","AUD","CAD","NZD","SGD","AED","SAR","JPY","CNY","HKD","CHF","ZAR","BRL","MXN","KRW","NGN","KES"])if(!marketplacePage.includes("<option>"+currency+"</option>"))throw new Error("Global campaign currency option is missing: "+currency);
if(!ownerPage.includes("/api/marketplace/admin/brand-profiles")||!ownerPage.includes('id="brandQueue"')||!ownerPage.includes("data-brand-review"))throw new Error("Primary Super Admin marketplace oversight must include a brand approval queue.");
const rewards=read("functions/api/rewards/[[route]].js"),onboarding=read("creator-onboarding.html"),publicCreator=read("creator.html");
for(const token of ["function validCreatorProfileUrl(value)","CREATOR_AUTO_APPROVAL_NOTE","status='APPROVED'","VALUES (?,?,?,?,'APPROVED'","verification_status='VERIFIED'","CREATOR_VERIFICATION_AUTO_APPROVED","validCreatorProfileUrl(current.proof_url)"])if(!rewards.includes(token))throw new Error("Creator Hub automatic approval is missing a required server-side control: "+token);
if(!rewards.includes("if(!who.verified)return json("))throw new Error("Creator Hub automatic approval must still require a verified sign-in email.");
if(!rewards.includes("Social account ownership is not independently certified by this link"))throw new Error("Automatic Creator Hub approval must clearly keep social ownership verification separate.");
if(!onboarding.includes('location.replace("/dashboard.html")')||onboarding.includes("Account & Creator Verification"))throw new Error("Retired creator verification interstitial must immediately route to Dashboard.");
if(publicCreator.includes("VERIFIED CREATOR")||!publicCreator.includes("CREATOR HUB APPROVED"))throw new Error("Public creator portfolio must not label link-format approval as independently verified ownership.");
const socialAuth=read("functions/api/social-auth/[[route]].js");
for(const [source,token,label] of [
 [api,"if(limit.slots>0&&slots>limit.slots)","zero creator-slot cap must mean unlimited"],
 [api,"if(limit.active>0&&Number(activeCount?.n||0)>=limit.active)","zero active-campaign cap must mean unlimited"],
 [api,"if(slotCap>0&&slots>slotCap)","zero edited creator-slot cap must mean unlimited"],
 [sharedApi,"configured===0?null:configured","zero campaign/task account cap must mean unlimited"],
 [socialAuth,"if(plan.limit>0&&plan.used>=plan.limit)","configured total connected-account cap must be enforced"],
 [socialAuth,"plan.platform_limit===0||platform_used<plan.platform_limit","zero per-platform cap must mean unlimited"]
])if(!source.includes(token))throw new Error("Plan configuration enforcement regression: "+label);
if(!primaryAdminPage.includes("0 = no numeric cap"))throw new Error("Primary Owner plan form must explain zero as no numeric cap.");
if(!sharedApi.includes('FREE:{campaigns:5,creator_slots:2,applications_monthly:2,coin_multiplier:1,tasks:2,connected_social_accounts:2}')||!api.includes('FREE:{campaigns:5,creator_slots:2,applications_monthly:2}'))throw new Error("Free plan must use the documented five-campaign default.");
console.log("Marketplace checks passed: API syntax, page modules, Firebase identity gate, creator application/submission workflow, owner moderation, navigation and separated social verification policy.");
