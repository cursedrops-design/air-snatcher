import { chromium } from "playwright";
const base=(process.env.E2E_BASE_URL||"https://air-snatcher.pages.dev").replace(/\/+$/,"");
const failures=[],results=[];
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const check=(ok,label)=>{(ok?results:failures).push((ok?"PASS ":"FAIL ")+label)};
async function visit(page,path){const r=await page.goto(base+path,{waitUntil:"domcontentloaded",timeout:45000});await page.waitForLoadState("networkidle",{timeout:10000}).catch(()=>{});return r}

async function login(browser,email,password,role){
 const ctx=await browser.newContext({viewport:{width:1440,height:900}}),p=await ctx.newPage(),errors=[];
 p.on("pageerror",e=>errors.push(e.stack||e.message));
 if(role==="owner"){
  await visit(p,"/primary-admin.html");
  await p.waitForFunction(()=>{const el=document.querySelector("#loginPanel");return !!el&&!el.classList.contains("hidden")},{timeout:20000}).catch(()=>{});
  const form=p.locator("#loginForm");
  await form.locator('[name="email"]').fill(email);
  await form.locator('[name="password"]').fill(password);
  await form.locator('button[type="submit"],button:not([type])').first().click();
  await p.waitForFunction(()=>{const el=document.querySelector("#adminPanel");return !!el&&!el.classList.contains("hidden")},{timeout:60000}).catch(()=>{});
  const visible=await p.locator("#adminPanel").isVisible().catch(()=>false);
  check(visible,"Primary Owner credentials open the authenticated owner workspace");
  if(visible){
  await p.locator("aside.as-compact-rail .as-rail-flyout").evaluateAll(els=>els.forEach(el=>el.classList.add("open")));const links=p.locator('aside.as-compact-rail .as-rail-flyout a[href*="/primary-admin.html#"]'),n=await links.count(),hrefs=new Set();
   check(n>=9,"Primary Owner sidebar renders its internal workspace routes");
   for(let i=0;i<n;i++){const a=links.nth(i),h=await a.getAttribute("href"),hash=(h||"").split("#").pop(),target=hash?p.locator("#"+hash):p.locator("__missing__");check(!hrefs.has(h),"Owner route is unique: "+h);hrefs.add(h);await a.evaluate(el=>el.click());await wait(180);check(await target.count()>0&&await target.isVisible(),"Owner route "+h+" opens its dedicated workspace");}
   await p.setViewportSize({width:390,height:844});await wait(250);
   check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Primary Owner workspace fits 390px viewport");
  }
 }else{
  await visit(p,"/login.html");
  await p.locator("#email").fill(email);await p.locator("#password").fill(password);
  if(await p.locator("#policyAccept").count())await p.locator("#policyAccept").check();
  await p.locator("#submitBtn").click();
  await p.waitForURL(/(dashboard|primary-admin|admin|connect-accounts|creator-onboarding)(\.html)?/,{timeout:60000}).catch(()=>{});
  await wait(2500);
  const path=new URL(p.url()).pathname;
  check(path.endsWith("/dashboard.html")||path.endsWith("/dashboard"),"User credentials reach expected dashboard (got "+path+")");
  if(path.endsWith("/dashboard.html")||path.endsWith("/dashboard")){
   await p.locator("aside.as-compact-rail .as-rail-flyout").evaluateAll(els=>els.forEach(el=>el.classList.add("open")));await p.locator("aside.as-compact-rail .as-rail-flyout").evaluateAll(els=>els.forEach(el=>el.classList.add("open")));const links=p.locator('aside.as-compact-rail .as-rail-flyout a[href*="/dashboard.html#"]'),n=await links.count(),hrefs=new Set(),titles={overview:"Overview",campaigns:"Campaign management",contentPlanner:"Content planner",publishing:"Publishing studio",schedule:"Publishing schedule",analytics:"Analytics",reports:"Reports",history:"Publishing history",plans:"VIP Plans",account:"Account settings",supportCentre:"Support / Help Centre"};
   check(n>=10,"User sidebar has 10+ workspace routes");
   for(let i=0;i<n;i++){const a=links.nth(i),h=await a.getAttribute("href"),key=(h||"").split("#").pop();check(!hrefs.has(h),"User route is unique: "+h);hrefs.add(h);await a.evaluate(el=>el.click());await wait(160);const active=await a.getAttribute("aria-current"),heading=(await p.locator("main>header h1").textContent().catch(()=>"")).trim();check(active==="page"&&heading===titles[key],"User route "+h+" opens its dedicated workspace (heading: "+heading+")");}
   await p.setViewportSize({width:390,height:844});await wait(200);check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"User workspace fits 390px viewport");
  }
 }
 check(!errors.length,role+" workspace has no uncaught JS errors"+(errors.length?": "+errors.join(" | "):""));
 await ctx.close();
}

async function mockedWorkspace(browser,role){
 const ctx=await browser.newContext({viewport:{width:1440,height:900}});
 await ctx.route("https://invalid.example/**",route=>route.abort());
 await ctx.route(base+"/assets/creator-campaign-hero.svg",route=>route.fulfill({status:200,contentType:"image/svg+xml",body:"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 20 20\"><rect width=\"20\" height=\"20\" fill=\"orange\"/></svg>"}));
 await ctx.addInitScript(r=>localStorage.setItem("e2eNextRole",r),role);
 await ctx.route("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js",route=>route.fulfill({status:200,headers:{"access-control-allow-origin":"*"},contentType:"application/javascript",body:"const apps=[];export function initializeApp(config){const app={config};apps.push(app);return app}export function getApps(){return apps}"}));
 const authModule=[
  "const listeners=[];",
  'const makeUser=role=>({uid:"e2e-"+role,email:role==="owner"?"qa-owner@example.test":"qa-user@example.test",emailVerified:true,displayName:"QA "+role,async getIdToken(){return "e2e-token"},async reload(){}});',
  "const auth={currentUser:null};",
  'export function getAuth(){const role=localStorage.getItem("e2eRole");auth.currentUser=role?makeUser(role):null;return auth}',
  "export function onAuthStateChanged(a,cb){listeners.push(cb);queueMicrotask(()=>cb(a.currentUser));return ()=>{}}",
  'export async function signInWithEmailAndPassword(a){const role=localStorage.getItem("e2eNextRole")||"user";localStorage.setItem("e2eRole",role);a.currentUser=makeUser(role);for(const cb of listeners)cb(a.currentUser);return {user:a.currentUser}}',
  'export async function signOut(a){a.currentUser=null;localStorage.removeItem("e2eRole")}',
  "export async function createUserWithEmailAndPassword(a,email){const role=localStorage.getItem(\"e2eNextRole\")||\"user\";localStorage.setItem(\"e2eRole\",role);a.currentUser=makeUser(role);return {user:a.currentUser}}",
  "export async function signInWithPopup(a){return {user:a.currentUser}}",
  "export async function updateProfile(user,profile){Object.assign(user,profile)}",
  "export async function sendPasswordResetEmail(){}",
  "export async function sendEmailVerification(){}",
  "export async function verifyBeforeUpdateEmail(){}",
  "export async function reauthenticateWithCredential(){}",
  "export async function reauthenticateWithPopup(){}",
  "export async function updatePassword(){}",
  "export async function linkWithCredential(){}",
  "export const EmailAuthProvider={credential(){return {}}};",
  "export class GoogleAuthProvider{}"
 ].join("\n");
 await ctx.route("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js",route=>route.fulfill({status:200,headers:{"access-control-allow-origin":"*"},contentType:"application/javascript",body:authModule}));
 let mockBrandProfile=null;
 let mockUserPlan={plan_key:"FREE",limits:{campaigns:5,tasks:2,creator_slots:2,applications_monthly:2,coin_multiplier:1,connected_social_accounts:2},active:true};
 await ctx.route("**/api/**",async route=>{
  const url=new URL(route.request().url()),path=url.pathname,method=route.request().method();
  let body={};try{body=route.request().postDataJSON()||{}}catch{}
  const user=role==="owner"?{id:"e2e-owner",email:"qa-owner@example.test",display_name:"QA Owner",username:"qa_owner",role:"PRIMARY_SUPER_ADMIN",status:"ACTIVE",is_primary_super_admin:true,staff_permissions:[]}:{id:"e2e-user",email:"qa-user@example.test",display_name:"QA User",username:"qa_user",role:"USER",status:"ACTIVE",plan_key:"FREE",plan_tier:"FREE",is_primary_super_admin:false};
  let data={success:true,campaigns:[],tasks:[],applications:[],submissions:[],notifications:[],tickets:[],team:[],users:[],policies:[],plans:[],reports:[],announcements:[],requests:[],enquiries:[],scheduled_posts:[],posts:[],activity:[],accounts:[],providers:[],events:[],data:[],account_plan:{used:0,limit:2,plan_key:"FREE"},metrics:{},summary:{},settings:{}};
  if(path==="/api/primary-admin/plans")data={plans:[{plan_key:"FREE",display_name:"Free",limits_json:'{"campaigns":5,"tasks":2}',active:1}]};
  else if(path==="/api/primary-admin/users"&&method==="GET")data={users:[{id:"e2e-user",email:"qa-user@example.test",display_name:"QA User",account_status:"ACTIVE",plan_key:"FREE",plan_name:"Free"}],page:1,total:1,has_more:false};
  else if(path==="/api/primary-admin/user-plan-limits"&&method==="GET")data={success:true,user:{id:"e2e-user",email:"qa-user@example.test",display_name:"QA User"},plan:{plan_key:"FREE",display_name:"Free"},limits:mockUserPlan.limits,active:mockUserPlan.active,has_override:true};
  else if(path==="/api/primary-admin/user-plan-limits"&&method==="PUT"){mockUserPlan={plan_key:body.plan_key,limits:body.limits,active:body.active};data={success:true,user_id:body.user_id,plan_key:body.plan_key,active:body.active};}
  else if(path==="/api/primary-admin/plan"&&method==="PUT")data={success:true,plan:{plan_key:body.plan_key,display_name:body.display_name,limits_json:JSON.stringify(body.limits),active:body.active?1:0}};
  else if(path==="/api/primary-admin/payment-settings"&&method==="GET")data={settings:{upi_id:"",upi_qr_url:"",account_holder_name:"",bank_name:"",account_number:"",ifsc_code:"",swift_code:""}};
  else if(path==="/api/primary-admin/payment-settings"&&method==="PUT")data={success:true,settings:body};
  else if(path==="/api/primary-admin/manual-coins"&&method==="POST"&&body.action==="lookup")data={success:true,user:{id:"e2e-user",email:"qa-user@example.test",display_name:"QA User",status:"ACTIVE"},wallet:{balance:40,held_balance:0,total_earned:40,total_spent:0}};
  else if(path==="/api/primary-admin/manual-coins"&&method==="POST"&&body.action==="apply")data={success:true,user:{id:"e2e-user",email:"qa-user@example.test",display_name:"QA User"},action:body.coin_action,amount:body.amount,balance_before:40,balance_after:body.coin_action==="ADD"?40+Number(body.amount):40-Number(body.amount),transaction_id:"e2e-coin-transaction"};
  else if(path==="/api/config")data={firebase:{apiKey:"e2e-key",authDomain:"e2e.invalid",projectId:"e2e-project",appId:"e2e-app"}};
  else if(path==="/api/me")data={user};
  else if(path==="/api/social-auth/status")data={policy_accepted:true,connected_count:1,onboarding_skipped:true};
  else if(path==="/api/rewards/onboarding")data={completed:true};
  else if(path==="/api/marketplace/campaigns")data={campaigns:[{id:"e2e-campaign",title:"QA creator campaign",brand_name:"QA Brand",description:"A test campaign used to verify creator marketplace image rendering.",image_url:"https://invalid.example/missing-campaign-image.jpg",platforms:["YouTube"],deliverables:["One short video"],compensation_type:"GIFTED",compensation_amount:0,currency:"USD",slots:2,deadline:null,requirements:"",vip_only:0,status:"OPEN"}]};
  else if(path==="/api/link-preview")data={success:true,url:"https://www.youtube.com/watch?v=e2e12345678",title:"QA public video preview",description:"A simulated public post with image metadata.",site_name:"YouTube",platform:"youtube.com",image_url:base+"/assets/creator-campaign-hero.svg",preview_available:true};
  else if(path==="/api/marketplace/mine")data={campaigns:[],applications:[],plan_key:"FREE",plan_limits:{campaigns:1,creator_slots:2,applications_monthly:2},monthly_applications:0,brand_profile:mockBrandProfile};
   else if(path==="/api/marketplace/brand-profile"&&method==="GET")data={brand_profile:mockBrandProfile};
   else if(path==="/api/marketplace/brand-profile"&&method==="POST"){mockBrandProfile={...body,status:"PENDING",review_note:"",user_id:user.id};data={success:true,brand_profile:mockBrandProfile};}
   else if(path==="/api/marketplace/admin/brand-profiles"&&method==="GET")data={brand_profiles:[{user_id:"qa-brand-user123",business_name:"QA Sample Brand",website_url:"https://example.com",country_code:"IN",business_type:"E-commerce",contact_name:"QA Contact",description:"A test business profile.",status:"PENDING",account_name:"QA Brand Account",account_email:"brand@example.test",review_note:""}]};
   else if(path.startsWith("/api/marketplace/admin/brand-profiles/")&&method==="PATCH")data={success:true,status:body.status,review_note:body.note||""};
  else if(path==="/api/marketplace/admin/health")data={database:"READY",schema:"READY",payout_encryption:"READY",algorithm:"AES-256-GCM",minimum_followers:2000,payment_sla_hours:48};
  else if(path==="/api/marketplace/admin/audience-verifications")data={verifications:[]};
  else if(path==="/api/marketplace/admin/payments")data={payments:[]};
  await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(data)});
 });
 const p=await ctx.newPage(),errors=[],notificationReadRequests=[];p.on("pageerror",e=>errors.push(e.stack||e.message));p.on("request",req=>{if(req.method()==="POST"&&/\/api\/(?:notifications\/read|earn\/notifications\/read|primary-admin\/request-inbox)$/.test(req.url()))notificationReadRequests.push(req.url())});
 if(role==="user"){
  await visit(p,"/login.html");await p.locator("#email").fill("qa-user@example.test");await p.locator("#password").fill("qa-password-123");
  await p.locator("#policyAccept").check();await p.locator("#submitBtn").click();
  await p.waitForFunction(()=>/\/dashboard(?:\.html)?(?:$|[?#])/.test(location.pathname+location.search+location.hash),null,{timeout:60000});
  await p.waitForFunction(()=>{const el=document.querySelector("#workspace");return !!el&&!el.classList.contains("hidden")},{timeout:60000});
  const aiNav=p.locator('[data-open-ai-creator]'),aiTopbar=p.locator(".as-utility-assistant"),aiLauncher=p.locator("#asAiLauncher"),aiPanel=p.locator("#asAiPanel");check(await aiNav.count()===0&&await aiTopbar.count()===1&&await aiTopbar.isVisible()&&await aiLauncher.count()===1&&!await aiLauncher.isVisible(),"AI Creator appears once in the unified top bar; the legacy launcher is hidden");check(await aiTopbar.evaluate(el=>!!el.closest(".as-workspace-utility")&&!!document.querySelector(".as-utility-notification-button")),"AI Creator button shares the unified top bar with notifications");await aiTopbar.click();check(await aiPanel.evaluate(el=>el.classList.contains("as-open")&&getComputedStyle(el).right==="0px"&&el.getBoundingClientRect().width>300),"AI Creator opens as a full-height right-side chat drawer");const aiContext=(await p.locator("#asAiContextTitle").textContent()).trim(),aiWelcome=(await p.locator("#asAiMessages .as-ai-msg.assistant").first().textContent()).trim();check(aiContext.startsWith("Context:")&&aiWelcome.includes("What are you trying to do here"),"AI assistant identifies the current workspace and asks what the user needs help with");await p.locator("#asAiClose").click();check(await aiPanel.evaluate(el=>!el.classList.contains("as-open")),"AI Creator drawer closes cleanly");await p.locator("aside.as-compact-rail .as-rail-flyout").evaluateAll(els=>els.forEach(el=>el.classList.add("open")));const links=p.locator('aside.as-compact-rail .as-rail-flyout a[href*="/dashboard.html#"]'),n=await links.count(),titles={overview:"Overview",campaigns:"Campaign management",contentPlanner:"Content planner",publishing:"Publishing studio",schedule:"Publishing schedule",analytics:"Analytics",reports:"Reports",history:"Publishing history",plans:"VIP Plans",account:"Account settings",supportCentre:"Support / Help Centre"};
  check(n>=11,"Simulated User workspace renders 11+ internal routes");
  for(let i=0;i<n;i++){const a=links.nth(i),h=await a.getAttribute("href"),key=(h||"").split("#").pop();if(!titles[key])continue;await a.evaluate(el=>el.click());await wait(160);const active=await a.getAttribute("aria-current"),heading=(await p.locator("main>header h1").textContent().catch(()=>"")).trim();check(active==="page"&&heading===titles[key],"Simulated User section "+h+" opens independently (heading: "+heading+")");}
  await p.setViewportSize({width:390,height:844});await wait(200);check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Simulated User workspace fits 390px viewport");
  await p.setViewportSize({width:1440,height:900});await visit(p,"/primary-admin.html");await wait(900);const ownerGate=await p.locator("#loginPanel").isVisible().catch(()=>false),ownerPanel=await p.locator("#adminPanel").isVisible().catch(()=>false);check(ownerGate&&!ownerPanel,"User role is denied entry to the Primary Owner workspace");
  await visit(p,"/brand-portfolio.html");await p.waitForSelector("aside.as-compact-rail",{timeout:15000}).catch(()=>{});const brandRail=await p.locator("aside.as-compact-rail").getAttribute("class").catch(()=>"");check(brandRail.includes("as-user")&&!brandRail.includes("as-owner"),"User Brand Portfolio stays in the Creator workspace (rail: "+brandRail+"; URL: "+p.url()+")");await visit(p,"/marketplace.html");await p.waitForSelector("#campaignGrid .campaign",{timeout:30000}).catch(()=>{});const marketAi=p.locator(".as-utility-assistant");check(await marketAi.count()===1&&await marketAi.isVisible()&&await p.locator("#asAiPanel").count()===1,"Marketplace page shows one unified AI Creator button and side drawer");const campaignImg=p.locator("#campaignGrid .campaign-cover").first();await campaignImg.waitFor({state:"attached",timeout:10000}).catch(()=>{});await p.waitForFunction(()=>{const img=document.querySelector("#campaignGrid .campaign-cover");return !!img&&img.src.endsWith("/assets/campaign-visual-fallback.svg")&&img.complete&&img.naturalWidth>0},{timeout:20000}).catch(()=>{});check(await campaignImg.count()===1&&await campaignImg.evaluate(img=>img.complete&&img.naturalWidth>0&&img.src.endsWith("/assets/campaign-visual-fallback.svg")).catch(()=>false),"Marketplace image failure loads the self-hosted visual fallback");
  await p.locator('[data-tab="brandProfile"]').click();await p.locator("#brandProfileForm").waitFor({state:"visible",timeout:10000});check(await p.locator("#brandProfileForm").isVisible(),"User marketplace exposes the Brand registration form");
  await p.locator('#brandProfileForm [name="business_name"]').fill("QA Parent Group");await p.locator('#brandProfileForm [name="primary_brand_name"]').fill("QA Sample Brand");await p.locator('#brandProfileForm [name="website_url"]').fill("https://example.com");await p.locator('#brandProfileForm [name="primary_brand_website"]').fill("https://brand.example.com");await p.locator('#brandProfileForm [name="country_code"]').fill("IN");await p.locator('#brandProfileForm [name="business_type"]').fill("E-commerce");await p.locator('#brandProfileForm [name="contact_name"]').fill("QA Contact");await p.locator('#brandProfileForm [name="description"]').fill("A sample business profile for marketplace browser testing.");
  await p.locator("#brandProfileSubmit").click();await p.waitForFunction(()=>document.querySelector("#brandProfileStatus")?.textContent?.includes("PENDING"),null,{timeout:10000}).catch(()=>{});
  check((await p.locator("#brandProfileStatus").textContent()).includes("PENDING"),"Brand registration saves and displays pending Primary Super Admin review");
  await p.locator('[data-tab="create"]').click();check(await p.locator("#brandApprovalGate").isVisible()&&await p.locator("#createBtn").isDisabled(),"Campaign publishing remains locked until the brand profile is approved");
  await visit(p,"/dashboard.html");await p.locator("aside.as-compact-rail .as-rail-flyout").evaluateAll(els=>els.forEach(el=>el.classList.add("open")));await p.locator('aside.as-compact-rail .as-rail-flyout a[href*="/dashboard.html#campaigns"]').evaluate(el=>el.click());await p.locator("#openCampaignCreator").click();await p.locator('#campaignForm [name="post_url"]').fill("https://www.youtube.com/watch?v=e2e12345678");await p.waitForFunction(()=>document.querySelector("#campaignPreviewMetaTitle")?.textContent==="QA public video preview",null,{timeout:15000}).catch(()=>{});const postPreview=p.locator("#campaignPreviewCard");const previewStatus=await p.locator("#campaignPreviewStatus").textContent().catch(()=>"missing"),previewTitle=await p.locator("#campaignPreviewMetaTitle").textContent().catch(()=>"missing");check(await postPreview.isVisible().catch(()=>false)&&previewTitle==="QA public video preview"&&await p.locator("#campaignPreviewImage").evaluate(img=>img.src.includes("/assets/creator-campaign-hero.svg")&&img.complete&&img.naturalWidth>0).catch(()=>false),"Campaign post link fetches and renders real metadata and preview artwork (status: "+previewStatus+"; title: "+previewTitle+")");
  await visit(p,"/earn-center.html");await p.waitForFunction(()=>document.querySelector("h1")?.textContent?.includes("Earn Center"),null,{timeout:30000});
  check(await p.locator("#campaignGrid").isVisible()&&await p.locator("#available").isVisible(),"Earn Center User page renders task discovery and wallet balances");
  notificationReadRequests.length=0;await p.locator(".as-utility-notification-button").click();check(await p.locator(".as-global-notifications").isVisible(),"Unified top bar notification dropdown opens in Earn Center");check(notificationReadRequests.length===0,"Opening the notification dropdown does not mark notifications as read");
  await p.locator(".as-utility-notification-button").click();check(await p.locator(".as-global-notifications").isHidden(),"Unified top bar notification dropdown closes cleanly");
  for(const [tabId,section] of [["mine","#mine"],["create","#create"],["campaigns","#campaigns"],["discover","#discover"]]){await p.locator('[data-tab="'+tabId+'"]').click();await wait(180);check(await p.locator(section).isVisible(),"Earn Center User tab "+tabId+" opens its matching section");}
  await p.setViewportSize({width:390,height:844});await wait(180);check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Earn Center User page fits 390px mobile viewport");
  await p.setViewportSize({width:1440,height:900});
 }else{
  await visit(p,"/primary-admin.html");
  await p.waitForFunction(()=>{const el=document.querySelector("#loginPanel");return !!el&&!el.classList.contains("hidden")},{timeout:30000});
  await p.locator('#loginForm [name="email"]').fill("qa-owner@example.test");await p.locator('#loginForm [name="password"]').fill("qa-password-123");
  await p.locator('#loginForm button').click();
  await p.waitForFunction(()=>{const el=document.querySelector("#adminPanel");return !!el&&!el.classList.contains("hidden")},{timeout:60000});
  await p.locator("aside.as-compact-rail .as-rail-flyout").evaluateAll(els=>els.forEach(el=>el.classList.add("open")));const links=p.locator('aside.as-compact-rail .as-rail-flyout a[href*="/primary-admin.html#"]'),n=await links.count(),hrefs=new Set();
  check(n>=9,"Simulated Primary Owner workspace renders grouped internal routes");
  for(let i=0;i<n;i++){const a=links.nth(i),h=await a.getAttribute("href"),hash=(h||"").split("#").pop(),target=hash?p.locator("#"+hash):p.locator("__missing__");check(!hrefs.has(h),"Simulated Owner route is unique: "+h);hrefs.add(h);await a.evaluate(el=>el.click());await wait(160);check(await target.count()>0&&await target.isVisible(),"Simulated Owner section "+h+" opens independently");}
  p.on("dialog",dialog=>dialog.accept());
  await p.evaluate(()=>{location.hash="planSection"});await wait(180);
  await p.locator('#planForm [name="user_id"]').selectOption("e2e-user");await p.waitForFunction(()=>document.querySelector("#planNotice")?.textContent?.includes("Loaded saved values"),null,{timeout:10000});
  check((await p.locator('#planForm [name="display_name"]').inputValue())==="QA User"&&(await p.locator('#planForm [name="campaigns_limit"]').inputValue())==="5"&&(await p.locator('#planForm [name="tasks_limit"]').inputValue())==="2","Primary Owner selecting a User loads that account’s display name and saved database plan limits");
  await p.locator('#planForm [name="campaigns_limit"]').fill("7");await p.locator('#planForm button').click();await p.waitForFunction(()=>document.querySelector("#planNotice")?.textContent?.includes("Saved and reloaded from the database for User ID"),null,{timeout:10000});
  check((await p.locator('#planForm [name="campaigns_limit"]').inputValue())==="7"&&(await p.locator("#planNotice").textContent()).includes("Saved and reloaded from the database"),"Primary Owner saves and reloads only the selected User’s campaign limit");
  await p.locator('#vipPaymentSettingsForm [name="upi_id"]').fill("qa-owner@upi");await p.locator('#vipPaymentSettingsForm button[type="submit"]').click();await p.waitForFunction(()=>document.querySelector("#vipPaymentSettingsNotice")?.textContent?.includes("saved and verified"),null,{timeout:10000}).catch(()=>{});check((await p.locator("#vipPaymentSettingsNotice").textContent()).includes("saved and verified"),"Primary Owner Payment Receiving Details saves and confirms the returned record");
  await p.evaluate(()=>{location.hash="manualCoinControlCard"});await wait(180);
  await p.locator("#manualCoinUser").fill("qa-user@example.test");await p.locator("#manualCoinLookup").click();await p.waitForFunction(()=>document.querySelector("#manualCoinStatus")?.textContent?.includes("Ready to apply"),null,{timeout:10000}).catch(()=>{});check((await p.locator("#manualCoinLookupResult").textContent()).includes("40 AIR Coins"),"Primary Owner Lookup finds a standard User and reads the wallet balance");
  await p.locator("#manualCoinAmount").fill("5");await p.locator("#manualCoinReason").fill("QA regression adjustment");await p.locator("#manualCoinForm").evaluate(form=>form.requestSubmit());await p.waitForFunction(()=>document.querySelector("#manualCoinStatus")?.textContent?.includes("Updated successfully"),null,{timeout:10000}).catch(()=>{});const coinStatus=(await p.locator("#manualCoinStatus").textContent()).trim(),coinResult=(await p.locator("#manualCoinLookupResult").textContent()).trim();check(coinStatus.includes("Updated successfully")&&coinResult.includes("45 AIR Coins"),"Primary Owner Apply Coin Update validates success and displays the returned 45-coin balance");
  await visit(p,"/earn-center-admin.html");await p.waitForFunction(()=>document.querySelector("h1")?.textContent?.includes("Earn Center Oversight"),null,{timeout:30000});
  check(await p.locator("#notifications").isVisible()&&await p.locator("#campaignCount").isVisible(),"Primary Owner Earn Center page renders global notification inbox and campaign metrics");
  check(await p.locator("#markAllRead").isVisible(),"Primary Owner can access the global notification read control");
  await visit(p,"/marketplace-admin.html");await p.waitForFunction(()=>document.querySelector("main.owner-content>header h1")?.textContent?.includes("Creator marketplace")&&document.querySelector("#campaignOversight h2")?.textContent?.includes("Campaign oversight"),null,{timeout:30000});
  await p.waitForFunction(()=>document.querySelector("#systemHealth")?.textContent?.includes("Payout encryption: READY"),null,{timeout:20000});
  check(await p.locator("#systemHealth").isVisible()&&await p.locator("#audienceQueue").isVisible()&&await p.locator("#paymentQueue").isVisible(),"Primary Owner marketplace workspace renders D1/encryption readiness, follower review and payment dispute queues");
  check(await p.locator("#brandQueue").isVisible()&&await p.locator('[data-brand-review="qa-brand-user123"][data-brand-status="APPROVED"]').count()===1,"Primary Super Admin marketplace workspace renders the pending brand approval queue");
  await p.locator('[data-brand-review="qa-brand-user123"][data-brand-status="APPROVED"]').click();await p.waitForFunction(()=>document.querySelector("#notice")?.textContent?.includes("Brand profile approved"),null,{timeout:10000}).catch(()=>{});
  check((await p.locator("#notice").textContent()).includes("Brand profile approved"),"Primary Super Admin can approve a submitted brand profile");
  await p.setViewportSize({width:390,height:844});await wait(200);check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Simulated Primary Owner workspace fits 390px viewport");
  await p.setViewportSize({width:1440,height:900});await visit(p,"/dashboard.html");await p.waitForURL(/primary-admin(?:\.html)?(?:$|[?#])/, {timeout:30000});check(new URL(p.url()).pathname.endsWith("/primary-admin")||new URL(p.url()).pathname.endsWith("/primary-admin.html"),"Primary Owner role is routed away from the ordinary User dashboard");
 }
 check(!errors.length,"Simulated "+(role==="owner"?"Primary Owner":"User")+" workspace has no uncaught JS errors"+(errors.length?": "+errors.join(" | "):""));
 await ctx.close();
}

const browser=await chromium.launch({headless:true});
try{
 await mockedWorkspace(browser,"user");
 await mockedWorkspace(browser,"owner");
 for(const v of [{name:"desktop",width:1440,height:900},{name:"mobile",width:390,height:844}]){
  const ctx=await browser.newContext({viewport:{width:v.width,height:v.height}}),p=await ctx.newPage(),errors=[],server=[];
  p.on("pageerror",e=>errors.push(e.stack||e.message));p.on("response",r=>{if(r.url().startsWith(base)&&r.status()>=500)server.push(r.status()+" "+r.url())});
  for(const path of ["/","/login.html","/terms.html","/privacy-policy.html","/about.html","/contact.html","/marketplace.html","/creator.html"]){try{const r=await visit(p,path);check(r&&r.status()<400,v.name+" "+path+" HTTP success");if(path==="/"){const hero=p.locator(".hero-editorial");check(await hero.count()===1&&await hero.evaluate(img=>img.complete&&img.naturalWidth>0).catch(()=>false),v.name+" homepage self-hosted hero artwork loads")} }catch(e){check(false,v.name+" "+path+" navigation: "+e.message)}}
  await visit(p,"/login.html");check(await p.locator("#authForm").count()===1,v.name+" sign-in form renders");check(await p.locator("#email").isVisible()&&await p.locator("#password").isVisible(),v.name+" sign-in fields visible");check(await p.locator("#forgotBtn").isVisible(),v.name+" forgot-password control visible");
  check(!errors.length,v.name+" public pages have no uncaught JS errors"+(errors.length?": "+errors.join(" | "):""));check(!server.length,v.name+" public pages have no same-origin 5xx"+(server.length?": "+server.join(" | "):""));await ctx.close();
 }
 for(const path of ["/dashboard.html","/primary-admin.html"]){const ctx=await browser.newContext(),p=await ctx.newPage();await visit(p,path);await wait(2200);const got=new URL(p.url()).pathname;if(path==="/dashboard.html")check(got==="/login"||got==="/login.html","User dashboard redirects anonymous visitor to login (got "+got+")");
  else {const gate=await p.locator("#loginPanel").isVisible().catch(()=>false);check(got==="/login"||got==="/login.html"||gate,"Primary Owner route displays its secure sign-in gate (got "+got+", gate="+gate+")");if(gate){const theme=await p.evaluate(()=>({active:document.body.classList.contains("primary-owner-emerald"),header:getComputedStyle(document.querySelector(".owner-content>header")).backgroundImage,sidebar:getComputedStyle(document.querySelector(".owner-sidebar")).backgroundImage}));check(theme.active&&theme.header.includes("6, 59, 46")&&theme.sidebar.includes("6, 46, 38"),"Primary Owner sign-in uses isolated Emerald Green header and sidebar (header="+theme.header+"; sidebar="+theme.sidebar+")");}}
  await ctx.close()}
 if(process.env.E2E_USER_EMAIL&&process.env.E2E_USER_PASSWORD)await login(browser,process.env.E2E_USER_EMAIL,process.env.E2E_USER_PASSWORD,"user");else results.push("SKIP live authenticated User journeys: E2E_USER_EMAIL and E2E_USER_PASSWORD secrets are not configured");
 if(process.env.E2E_OWNER_EMAIL&&process.env.E2E_OWNER_PASSWORD)await login(browser,process.env.E2E_OWNER_EMAIL,process.env.E2E_OWNER_PASSWORD,"owner");else results.push("SKIP live authenticated Primary Owner journeys: E2E_OWNER_EMAIL and E2E_OWNER_PASSWORD secrets are not configured");
}finally{await browser.close()}
for(const x of results)console.log(x);for(const x of failures)console.error(x);if(failures.length)process.exit(1);console.log("AIR SNATCHER browser E2E completed.");