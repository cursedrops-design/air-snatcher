import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const backend=readFileSync("functions/_shared/api-router.js","utf8");
const rootRoutes=readFileSync("functions/api/[[route]].js","utf8");
const admin=readFileSync("primary-admin.html","utf8");
const dashboard=readFileSync("dashboard.html","utf8");
const login=readFileSync("login.html","utf8");
const userRoutes=readFileSync("functions/api/user/[[route]].js","utf8");
const shell=readFileSync("workspace-shell.js","utf8");
const unifiedCss=readFileSync("air-snatcher-unified.css","utf8");

const allowlist=backend.slice(backend.indexOf('if(!["me"'),backend.indexOf("try{",backend.indexOf('if(!["me"')));
assert.match(backend,/export async function onRequest\(context\)/,"Shared Pages API catch-all must export onRequest for every HTTP method");
assert.match(backend,/export const onRequestGet = dispatchApiRequest[\s\S]*?export const onRequestOptions = dispatchApiRequest/,"Shared API router must explicitly dispatch GET, POST, PUT, PATCH, DELETE, OPTIONS and HEAD");
assert.match(rootRoutes,/export \{ onRequest, onRequestGet, onRequestPost, onRequestPut, onRequestPatch, onRequestDelete, onRequestOptions, onRequestHead \} from "\.\.\/_shared\/api-router\.js"/,"Root Pages route must re-export all HTTP methods from the shared implementation");
assert.match(userRoutes,/export \{ onRequest, onRequestGet, onRequestPost, onRequestPut, onRequestPatch, onRequestDelete, onRequestOptions, onRequestHead \}/,"User API route must continue to export all supported HTTP methods");
const pagesRoutes=JSON.parse(readFileSync("_routes.json","utf8"));
assert.equal(pagesRoutes.version,1,"Pages routing configuration must use schema version 1");
assert.ok(pagesRoutes.include.includes("/api/*"),"Every API path must be explicitly routed through Pages Functions");
assert.deepEqual(pagesRoutes.exclude,[],"No API path may be excluded from Pages Functions");
assert.ok(!backend.includes("Method not allowed." ) || backend.includes('if(request.method!=="GET")'),"Shared API router must retain explicit method guards");
assert.match(backend,/request\.method==="OPTIONS"[\s\S]*?Access-Control-Allow-Methods/,"Shared Pages API must answer OPTIONS preflight requests");
// Nested route entrypoints must not import another Pages route module.
assert.match(backend,/const configuredPrimaryOwner=[\s\S]*?String\(user\.role\|\|""\)\.trim\(\)\.toUpperCase\(\)==="PRIMARY_SUPER_ADMIN"/,"Persisted Primary Super Admin role must be recognized by Owner authorization");
assert.match(backend,/const primaryOwner=!!owner\|\|String\(user\.role\|\|""\)\.trim\(\)\.toUpperCase\(\)==="PRIMARY_SUPER_ADMIN"[\s\S]*?is_primary_super_admin:primaryOwner/,"/api/me must expose the same canonical Primary Owner role used by protected APIs");
assert.match(backend,/lower\(email\)=\? AND \?=1[\s\S]*?identity\.emailVerified\?1:0/,"Active Primary Owner records may be resolved through the verified Firebase email when the Firebase UID changed");
assert.match(backend,/if\(route==="admin\/theme-schedule"\)[\s\S]*?if\(!ownerAccess\)return json\(\{error:"Only the authenticated Primary Super Admin can manage User Panel theme schedules\."/,"Theme schedule changes must remain protected by Primary Owner authorization");

for(const route of [
 "primary-admin/request-inbox","primary-admin/team","primary-admin/usage","primary-admin/plans","primary-admin/user-plan-limits","primary-admin/user-plan-limits",
 "primary-admin/payment-settings","primary-admin/users","primary-admin/campaigns","primary-admin/campaign-reports",
 "primary-admin/campaign-report","primary-admin/campaign-analytics","primary-admin/support-tickets",
 "primary-admin/scheduled-posts","primary-admin/account-closure-requests","primary-admin/announcements",
 "primary-admin/post-approvals","primary-admin/membership-enquiries","primary-admin/audit"
]){
 assert.ok(allowlist.includes('"'+route+'"'),route+" must be included in the unified Pages API allowlist");
}
assert.match(backend,/if\(route==="primary-admin\/request-inbox"\)[\s\S]*?if\(request\.method==="GET"\)/,"Owner request inbox must implement GET");
assert.match(backend,/if\(route==="primary-admin\/team"\)[\s\S]*?if\(request\.method==="GET"\)/,"Owner team endpoint must implement GET");
assert.match(backend,/if\(route==="primary-admin\/usage"&&request\.method==="GET"\)/,"Owner usage endpoint must implement GET");
assert.match(backend,/if\(route==="primary-admin\/plans"&&request\.method==="GET"\)/,"Owner plans endpoint must implement GET");
assert.match(backend,/if\(route==="primary-admin\/users"&&request\.method==="GET"\)/,"Owner users endpoint must implement GET");
assert.match(backend,/if\(route==="primary-admin\/campaign-analytics"\)[\s\S]*?request\.method!=="GET"/,"Campaign analytics endpoint must implement GET");
assert.match(backend,/if\(route==="admin\/theme-schedule"\)[\s\S]*?if\(request\.method==="GET"\)/,"Theme schedule endpoint must implement GET");
assert.doesNotMatch(backend,/OWNER_PREVIEW_READ_ONLY|Primary Owner preview is read-only in the User workspace|STANDARD_USER_REQUIRED/,"Owner preview and workspace-role blockers must not exist in the backend");
assert.doesNotMatch(dashboard,/ownerView|owner-preview-notice|air_snatcher_owner_session|PRIMARY OWNER PREVIEW/,"The User Panel must not contain a Primary Owner preview mode or read-only controls");
assert.doesNotMatch(admin,/ownerPreviewLink|owner_view=1|seasonalThemePreview|air_snatcher_owner_session/,"The Primary Admin panel must not launch the obsolete User Panel preview");
assert.doesNotMatch(shell,/ownerInboxBlocked|Owner request inbox is paused|will not keep retrying automatically/,"Owner notifications must not permanently stop after a routing error");
assert.match(shell,/noticeButton\.addEventListener\("click",async\(\)=>\{[\s\S]*?await refreshNotifications\(\)/,"Opening Notifications must only refresh the inbox and preserve unread state");
assert.doesNotMatch(shell,/noticeButton\.addEventListener\("click",async\(\)=>\{[\s\S]*?await markAllNotificationsRead\(\)/,"Opening Notifications must not mark all visible items as read");
assert.match(shell,/workspacePath==="\/brand-portfolio"&&new URLSearchParams\(location\.search\)\.get\("workspace"\)==="owner"/,"Brand Portfolio must use Owner workspace only for the explicit Owner route");
assert.match(shell,/if\(!inPanel&&!onNotificationButton\)closeNotificationMenu\(\)/,"Clicking outside the Notifications panel must close it");
assert.match(shell,/closeAllWorkspaceMenus\(\)\}\);f\.append\(a\)/,"Selecting any side-navigation link must close the drawer and notification panel");
assert.match(shell,/if\(e\.key==="Escape"\)\{closeAllWorkspaceMenus\(\)/,"Escape must close workspace menus and dropdowns");
assert.match(backend,/if\(body\.all===true\)\{[\s\S]*?primary_admin_request_reads/,"Owner notification read state must support marking all visible items read");
assert.match(backend,/notification_created:true/,"Saving an Owner entitlement must confirm a User notification was created");
assert.match(backend,/VIP plan activated/,"Approving a VIP payment must create a User-visible activation notification");
assert.match(unifiedCss,/\.as-workspace-utility,\.owner-content>header,\.owner-content>\.owner-hero\{position:relative!important;z-index:10003!important\}/,"Owner status banners must stay above the navigation flyout");
const ownerDispatcherStart=backend.indexOf('if(route.startsWith("primary-admin/")||route==="admin/theme-schedule"||route==="admin/manual-coins"||route==="brand-portfolio"){');
const ownerDispatcherEnd=backend.indexOf('return json({error:"Method not allowed.",code:"PRIMARY_ADMIN_METHOD_NOT_HANDLED",route,method:request.method},405);',ownerDispatcherStart);
assert.ok(ownerDispatcherStart>=0&&ownerDispatcherEnd>ownerDispatcherStart&&backend.indexOf("const permissionByRoute=",ownerDispatcherStart)<ownerDispatcherEnd,"All Primary Admin GET/POST/PUT/PATCH handlers must remain inside the authenticated Owner dispatcher before its final 405 fallback");
assert.match(backend,/const permissionByRoute=[\s\S]*?if\(route==="primary-admin\/payment-settings"\)/,"All Primary Admin endpoint handlers must remain inside the authenticated Owner dispatcher");
assert.match(backend,/if\(!ownerAccess&&route!=="brand-portfolio"\)/,"User-owned Brand Portfolio API access must bypass staff-only permissions while remaining inside the authenticated route dispatcher");
assert.match(backend,/const canSeeAll=!!ownerAccess/,"Primary Owner must retain read access to all User-owned brand portfolios");

assert.ok(backend.includes('route=url.pathname.replace(/^\\/api(?:\\/|$)/i,"").replace(/\\/+$/,"").toLowerCase()'),"API route parsing must normalize the /api prefix, trailing slashes and route casing");
assert.ok(allowlist.includes('"primary-admin/payment-settings"'),"Payment settings route must be in the Pages API allowlist");
assert.ok(allowlist.includes('"primary-admin/manual-coins"'),"Primary Admin manual coin route must be in the Pages API allowlist");
assert.ok(allowlist.includes('"membership-payment-settings"'),"User membership payment settings GET route must be in the Pages API allowlist");
assert.ok(allowlist.includes('"campaign-report"'),"User campaign report route must be in the Pages API allowlist");


assert.match(backend,/if\(route==="admin\/manual-coins"\|\|route==="primary-admin\/manual-coins"\)/,"Manual coin route must support the Primary Admin endpoint");
assert.match(backend,/if\(route==="primary-admin\/payment-settings"\)[\s\S]*?if\(request\.method==="GET"\)[\s\S]*?if\(request\.method==="PUT"\)/,"Payment settings must support authenticated fetch and save");
assert.match(backend,/if\(route==="primary-admin\/plans"&&request\.method==="GET"\)\{\s*await ensureVipMembershipSchema\(db\)/,"Plan fetch must initialize persisted default limits before reading");
assert.match(backend,/if\(route==="primary-admin\/user-plan-limits"&&\(request\.method==="GET"\|\|request\.method==="PUT"\)\)/,"Per-user plan limits must support authenticated fetch and save");
assert.match(backend,/user_plan_limit_overrides/,"Per-user plan overrides must be stored independently of the global plan catalogue");
assert.match(backend,/userLimitOverride/,"Per-user campaign and task overrides must be enforced by user-facing APIs");
assert.doesNotMatch(admin,/id="planList"|data-edit-plan|Edit plan settings/,"The old bottom plan list and Edit plan settings links must be removed");
assert.match(backend,/if\(route==="primary-admin\/user-plan-limits"&&\(request\.method==="GET"\|\|request\.method==="PUT"\)\)/,"Per-user plan limits must support authenticated fetch and save");
assert.match(backend,/user_plan_limit_overrides/,"Per-user plan overrides must be stored independently of the global plan catalogue");
assert.match(backend,/userLimitOverride/,"Per-user campaign and task overrides must be enforced by user-facing APIs");
assert.doesNotMatch(admin,/id="planList"|data-edit-plan|Edit plan settings/,"The old bottom plan list and Edit plan settings links must be removed");
assert.match(backend,/if\(route==="primary-admin\/plan"&&request\.method==="PUT"\)\{\s*await ensureVipMembershipSchema\(db\)/,"Plan save must initialize schema before writing");
assert.match(backend,/INSERT INTO plan_catalog\(plan_key,display_name,limits_json,active,updated_at\) VALUES\(\?,\?,\?,\?,CURRENT_TIMESTAMP\) ON CONFLICT\(plan_key\) DO UPDATE/,"Plan save must upsert even if a catalog row is missing");
assert.match(backend,/Plan settings could not be verified after saving/,"Plan save must verify the D1 value before returning success");
assert.match(backend,/INSERT INTO vip_payment_settings\(id,upi_id,upi_qr_url,account_holder_name,bank_name,account_number,ifsc_code,swift_code,updated_by,updated_at\) VALUES\(1,/,"Payment receiving details must use a D1 upsert");
assert.match(backend,/Payment receiving details could not be verified after saving/,"Payment settings must be read back from D1 before success");
assert.match(admin,/const raw=await r\.text\(\);let d=null/,"Owner API must safely parse empty and invalid JSON responses");
assert.match(admin,/The Owner API returned an empty or invalid JSON response/,"Owner API must report empty responses with the HTTP status");
assert.match(admin,/The server did not confirm this user's saved settings/,"Per-user plan form must require a verified save response");
assert.match(admin,/The server did not confirm the saved receiving details/,"Payment form must require a verified save response");
assert.match(backend,/if\(body\.action==="lookup"\)return json\(\{success:true,user:/,"Manual coin lookup must return a structured user and wallet JSON response");
assert.match(backend,/return json\(\{success:true,user:\{id:target\.id,email:target\.email,display_name:target\.display_name\},action,amount,balance_before:before,balance_after:after,transaction_id:transactionId\}\)/,"Manual coin apply must return the confirmed post-update balance");




assert.match(backend,/const assignedRole=await db\.prepare\("SELECT role,permissions_json,status FROM staff_role_assignments WHERE user_id=\?"\)[\s\S]*?const assignedPrimaryOwner=String\(assignedRole\?\.role\|\|""\)\.trim\(\)\.toUpperCase\(\)==="PRIMARY_SUPER_ADMIN"&&String\(assignedRole\?\.status\|\|""\)\.trim\(\)\.toUpperCase\(\)==="ACTIVE"[\s\S]*?const ownerAccess=\(configuredPrimaryOwner\|\|ownerRole\|\|String\(ownerRecord\?\.status\|\|""\)\.toUpperCase\(\)==="ACTIVE"\|\|assignedPrimaryOwner\)/,"Primary Owner access must recognize configured email, persisted owner role, active owner assignment, or active PRIMARY_SUPER_ADMIN team role");
assert.ok(admin.includes('api("primary-admin/manual-coins"'),"Owner coin UI must call the Primary Admin route");
assert.ok(admin.includes('api("primary-admin/payment-settings"'),"Owner payment UI must call the payment settings route");
assert.match(admin,/new AbortController\(\),timer=setTimeout\(\(\)=>controller\.abort\(\),25000\)/,"Primary Owner API requests must time out instead of leaving sections stuck indefinitely");
assert.match(admin,/error\.status=r\.status;error\.code=d\.code/,"Primary Owner API errors must preserve HTTP status and backend error codes");
assert.match(admin,/Plan choices and User accounts loaded\. Select a User account/,"Plan loader must expose a successful loaded state");
assert.match(admin,/Could not load plan choices:/,"Plan loader must expose API failures instead of remaining stuck");
assert.match(admin,/Saved and reloaded from the database for User ID/,"Per-user plan save must confirm persisted values were fetched back");
assert.match(admin,/Payment receiving details saved and verified from the database/,"Payment save must verify the saved settings by reading them back");

assert.match(dashboard,/getIdToken\(!!forceRefresh\)/,"User workspace API must support forced Firebase token refresh");
assert.match(dashboard,/r\.status===401[\s\S]*?send\(true\)/,"User workspace API must retry once with a refreshed token after 401");
assert.match(dashboard,/credentials:"same-origin",cache:"no-store"/,"User workspace API must use same-origin credentials and bypass stale caches");
assert.ok(dashboard.includes("25000"),"User workspace requests must allow enough time for D1-backed operations");

assert.match(login,/getIdToken\(!!forceRefresh\)/,"Login and redirect API must support forced Firebase token refresh");
assert.match(login,/r\.status===401[\s\S]*?send\(true\)/,"Login API must retry once with a refreshed token after 401");
assert.match(login,/credentials:"same-origin",cache:"no-store"/,"Login API must bypass stale cached responses");
console.log("Primary Admin coin permissions, plan loading/saving, and payment receiving routes passed.");
