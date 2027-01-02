(function(){
"use strict";
if(document.documentElement.dataset.asShell==="1")return;
document.documentElement.dataset.asShell="1";
// Staff uses the native gold workspace navigation in admin.html.
if(location.pathname.toLowerCase().replace(/\.html$/,"")==="/admin")return;
const owner=["/primary-admin","/earn-center-admin","/marketplace-admin","/social-account-verification","/network-control","/brand-portfolio"].includes(location.pathname.toLowerCase().replace(/\.html$/,""));
const groups=owner?[
["Owner Overview · Platform Health",[["Owner dashboard · platform summary","/primary-admin.html#ownerOverview"],["Announcements · publish notices","/primary-admin.html#ownerAnnouncementsSection"],["Audit log · admin activity history","/primary-admin.html#auditSection"]]],
["Campaigns · Creator Earnings · Moderation",[["Campaign management · review brand campaigns","/primary-admin.html#ownerCampaignSection"],["Earn Center · task and proof oversight","/earn-center-admin.html"],["Marketplace · creator and brand review","/marketplace-admin.html"],["Campaign analytics · performance","/primary-admin.html#ownerCampaignAnalyticsSection"],["Campaign reports · activity summaries","/primary-admin.html#ownerCampaignReportSection"],["Abuse reports · policy violations","/primary-admin.html#ownerCampaignReportsSection"],["Publishing approvals · content review","/primary-admin.html#ownerPostApprovalsSection"],["Scheduled posts · publishing queue","/primary-admin.html#ownerScheduledPostsSection"]]],
["Users · Team · Plans · Platform Limits",[["Users · account management","/primary-admin.html#userSection"],["Team & permissions · staff access","/primary-admin.html#teamSection"],["Plans · membership catalogue","/primary-admin.html#manualCoinControlCard"],["Usage controls · free API protection","/primary-admin.html#usageSection"],["Rewards management · creator reward controls","/primary-admin.html#rewardSection"],["User Theme & Seasons · appearance","/primary-admin.html#seasonalThemeSection"]]],
["Membership · Verification · Payments",[["Membership requests · review inbox","/primary-admin.html#requestInboxSection"],["Membership enquiries · questions","/primary-admin.html#membershipEnquirySection"],["Membership payments · approve and manage","/primary-admin.html#globalMembershipPayments"],["Social account verification · creator proof","/social-account-verification.html"]]],
["Network · Brand Portfolio",[["Network Control Centre · enterprise network","/network-control.html"],["Brand Portfolio Oversight · organisation review","/brand-portfolio.html?workspace=owner"]]],
["Support · Privacy · Owner Settings",[["Support inbox · user tickets","/primary-admin.html#ownerSupportTicketsSection"],["Privacy requests · data requests","/primary-admin.html#ownerPrivacyRequestsSection"],["Owner account & security","/primary-admin.html#ownerSecuritySection"]]]
]:[
["Creator Workspace · Make & Earn",[["Creator dashboard","/dashboard.html#overview"],["Find earning tasks","/earn-center.html"],["Creator rewards & wallet","/rewards.html"],["Creator feedback","/creator-feedback.html"],["Connect social accounts","/connect-accounts.html?manage=1"],["Content planner","/dashboard.html#contentPlanner"],["Publishing studio","/dashboard.html#publishing"],["Publishing schedule","/dashboard.html#schedule"],["Publishing history","/dashboard.html#history"],["Creator analytics","/dashboard.html#analytics"],["Creator reports","/dashboard.html#reports"],["Membership plans","/dashboard.html#plans"]]],
["Brand Workspace · Manage Your Business",[["Brand portfolio & products","/brand-portfolio.html"],["Brand campaigns · review creators","/marketplace.html#brand"],["Register / manage brand","/marketplace.html#brandProfile"],["Create a brand campaign","/marketplace.html#create"]]],
["Marketplace · Discover & Collaborate",[["Discover campaigns & creators","/marketplace.html#discover"],["Saved campaigns","/marketplace.html#saved"],["My applications","/marketplace.html#applications"]]],
["Account & Help",[["Account settings","/dashboard.html#account"],["Developer Mode & API Keys","/dashboard.html#account"],["Support / Help Centre","/dashboard.html#supportCentre"]]]
];
const aliases={dashboard:"overview",advancedAnalytics:"analytics",campaignAnalytics:"analytics",campaignReportPanel:"reports",scheduledPublishingPanel:"schedule",publishingHistory:"history",socialPublishingHistoryPanel:"history",multiAccountPublishPanel:"publishing",campaignContentPlannerPanel:"publishing"};
const route=()=>{const p=location.pathname.toLowerCase(),h=(location.hash||"").slice(1);if(p.includes("connect-accounts"))return"connect";if(p.includes("marketplace"))return"marketplace";if(p.includes("earn-center"))return"earn";if(p.endsWith("rewards.html"))return h==="tab-wallet"?"wallet":"creator";if(p.includes("creator-feedback"))return"feedback";return aliases[h]||h||"overview"};
const titles={globalMembershipPayments:"Global Membership Payments",membershipEnquirySection:"Membership Enquiries",overview:"Overview",settings:"Account & Settings",campaigns:"Campaign Management",contentPlanner:"Publishing Studio",publishing:"Publishing Studio",schedule:"Publishing Schedule",history:"Publishing History",analytics:"Analytics",reports:"Reports",account:"Account Settings",supportCentre:"Support / Help Centre",plans:"VIP Plans",connect:"Social Accounts",marketplace:"Creator Marketplace",earn:"Earn Center",creator:"Creator Hub",wallet:"Wallet & Rewards",feedback:"Creator Feedback"};
const activeHref=href=>{const u=new URL(href,location.href),p=location.pathname.toLowerCase().replace(/\.html$/,""),targetPath=u.pathname.toLowerCase().replace(/\.html$/,""),h=(location.hash||"").slice(1);if(targetPath!==p)return false;if(!u.hash)return !h;return (aliases[u.hash.slice(1)]||u.hash.slice(1))===(aliases[h]||h)};
const rail=document.createElement("aside");rail.className="as-compact-rail "+(owner?"as-owner":"as-user");rail.setAttribute("aria-label","Workspace navigation");rail.innerHTML='<a class="as-rail-brand" href="'+(owner?"/primary-admin.html":"/dashboard.html#overview")+'" aria-label="AIR SNATCHER"><img src="/as-logo.webp" alt="AIR SNATCHER"><span class="as-rail-brand-copy"><strong>AIR SNATCHER</strong><small>'+(owner?"OWNER CONTROL":"CREATOR · BRAND · MARKETPLACE")+'</small></span></a><nav class="as-rail-nav"></nav><button class="as-rail-expand" type="button" aria-expanded="true">Collapse</button>';
const nav=rail.querySelector("nav");if(owner){const label=document.createElement("div");label.className="as-owner-menu-label";label.textContent="MAIN MENU";nav.before(label);}const icons=["M3 10.5 12 3l9 7.5M5.5 9v11h13V9M9 20v-6h6v6","M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z","M4 20l2-6L17 3l4 4-11 11-6 2M14 6l4 4","M4 4h16v16H4zM8 8h8M8 12h8M8 16h5","M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1m-8.6 8.6-2.1 2.1","M3 7h18v13H3z M7 7V4h10v3 M8 12h8 M8 16h5"],flyouts=[];
function closeRailFlyouts(){flyouts.forEach(f=>f.classList.remove("open"));rail.querySelectorAll(".as-rail-button").forEach(b=>b.setAttribute("aria-expanded","false"));document.body.classList.remove("as-rail-menu-open")}
 function openRailFlyout(f,b){closeAllWorkspaceMenus();f.classList.add("open");const rect=b.getBoundingClientRect(),maxTop=Math.max(8,window.innerHeight-Math.min(f.scrollHeight,window.innerHeight-16)-8);f.style.top=Math.min(Math.max(8,rect.top),maxTop)+"px";b.setAttribute("aria-expanded","true");document.body.classList.add("as-rail-menu-open") }
function closeNotificationMenu(){const p=document.querySelector(".as-global-notifications"),b=document.querySelector(".as-utility-notification-button");if(p)p.hidden=true;if(b)b.setAttribute("aria-expanded","false")}
function closeAllWorkspaceMenus(){closeRailFlyouts();closeNotificationMenu()}
groups.forEach((g,i)=>{const b=document.createElement("button");b.type="button";b.className="as-rail-button"+(g[0]==="Support & Settings"?" as-support-settings-button":"");b.dataset.group=g[0];b.title=g[0];b.setAttribute("aria-label",g[0]);b.setAttribute("aria-expanded","false");b.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[i]+'"/></svg><span class="as-rail-label"></span>';b.querySelector("span").textContent=g[0];const f=document.createElement("section");f.className="as-rail-flyout";const h=document.createElement("h2");h.textContent=g[0];f.append(h);
const groupHelp={
"Owner Overview · Platform Health":"See platform status, publish platform-wide notices and review the admin activity trail.",
"Campaigns · Creator Earnings · Moderation":"Operate brand campaigns, creator earning tasks, submissions, policy reports and publishing approvals.",
"Users · Team · Plans · Platform Limits":"Manage accounts and staff access, configure membership plans, protect free usage limits and control rewards.",
"Membership · Verification · Payments":"Review membership requests and payments, and verify creator social-account ownership.",
"Network · Brand Portfolio":"Oversee enterprise network relationships and the organisations registered on Air Snatcher.",
"Support · Privacy · Owner Settings":"Handle user support tickets, privacy requests and Owner account security.",
"Creator Workspace · Make & Earn":"For an individual creator: manage social profiles, create and publish content, complete earning tasks and track rewards.",
"Brand Workspace · Manage Your Business":"For a brand or business: manage your organisation and products, register your brand, create campaigns and review applicants.",
"Marketplace · Discover & Collaborate":"Find open collaborations, save campaigns and track the applications you have submitted.",
"Account & Help":"Manage account access and get help with platform or account issues."
};
const help=document.createElement("p");help.className="as-rail-description";help.textContent=groupHelp[g[0]]||"";if(help.textContent)f.append(help);
g[1].forEach(([label,href])=>{const a=document.createElement("a");a.href=href;a.textContent=label;if(owner){const icon=document.createElementNS("http://www.w3.org/2000/svg","svg");icon.setAttribute("viewBox","0 0 24 24");icon.setAttribute("width","18");icon.setAttribute("height","18");icon.setAttribute("fill","none");icon.setAttribute("stroke","currentColor");icon.setAttribute("stroke-width","1.5");icon.setAttribute("stroke-linecap","round");icon.setAttribute("stroke-linejoin","round");icon.setAttribute("aria-hidden","true");const paths={
"Overview":"M3 10 12 3l9 7v11h-7v-7h-4v7H3z",
"Announcements":"M3 10v5h5l11 5V5L8 10z M8 15l2 6H6l-2-6",
"Audit log":"M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5",
"Campaign management":"M3 7h7l2 3h9v10H3z M3 7V4h7l2 3h7v3",
"Earn Center oversight":"M12 3l8 4v5c0 5-4 8-8 10-4-2-8-5-8-10V7z M8 12l3 3 5-6",
"Creator marketplace":"M3 9l2-6h14l2 6 M4 10v11h16V10 M9 21v-7h6v7 M3 9c0 4 6 4 6 0 0 4 6 4 6 0 0 4 6 4 6 0",
"Campaign analytics":"M3 21h18 M6 17v-5 M12 17V7 M18 17V3",
"User Theme & Seasons":"M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 1-4c-2-1 0-4 3-4h2a9 9 0 0 0-8-10z M7 10h.1 M11 7h.1 M16 9h.1",
"Team & permissions":"M16 21v-2a5 5 0 0 0-10 0v2 M11 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M17 5a4 4 0 0 1 0 8 M19 15c2 1 3 3 3 6",
"Plans & pricing":"M3 5h9l9 9-7 7-11-11z M8 9h.1",
"Usage controls · Social API ₹0 protection":"M12 3l8 4v5c0 5-4 8-8 10-4-2-8-5-8-10V7z M9 12l2 2 4-5",
"Users & memberships":"M16 21v-2a5 5 0 0 0-10 0v2 M11 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M18 7h4 M20 5v4",
"Rewards management":"M8 3h8v7a4 4 0 0 1-8 0z M8 5H3v2c0 3 2 5 5 5 M16 5h5v2c0 3-2 5-5 5 M12 14v6 M7 21h10",
"Request inbox":"M3 4h18v16H3z M3 14h5l2 3h4l2-3h5",
"Membership enquiries":"M3 5h18v14H3z M3 7l9 7 9-7",
"Support inbox":"M3 14v-3a9 9 0 0 1 18 0v3 M3 12h4v7H3z M17 12h4v7h-4z M19 19c0 2-3 2-6 2",
"Privacy requests":"M6 10V7a6 6 0 0 1 12 0v3 M4 10h16v11H4z M12 14v3"
};const path=document.createElementNS("http://www.w3.org/2000/svg","path");path.setAttribute("d",paths[label]||"M4 4h16v16H4z");icon.append(path);icon.style.cssText="flex:none;display:inline-block;vertical-align:middle;margin-right:10px";a.prepend(icon);}a.addEventListener("click",e=>{closeAllWorkspaceMenus();const target=new URL(href,location.href),currentPath=location.pathname.toLowerCase().replace(/\.html$/,""),targetPath=target.pathname.toLowerCase().replace(/\.html$/,"");if(target.hash&&currentPath===targetPath){e.preventDefault();if(location.hash!==target.hash)history.pushState(null,"",location.pathname+target.hash);window.dispatchEvent(new HashChangeEvent("hashchange"));if(owner){const section=document.getElementById(decodeURIComponent(target.hash.slice(1)));if(section)requestAnimationFrame(()=>section.scrollIntoView({block:"start",behavior:"auto"}));}}closeAllWorkspaceMenus()});f.append(a)});const sync=()=>{let active=false;f.querySelectorAll("a").forEach(a=>{const yes=activeHref(a.href);a.classList.toggle("active",yes);if(yes){a.setAttribute("aria-current","page");active=true}else a.removeAttribute("aria-current")});b.classList.toggle("active",active)};b._sync=sync;b.addEventListener("click",()=>{const was=f.classList.contains("open");closeAllWorkspaceMenus();if(!was)openRailFlyout(f,b)});if(!owner)b.addEventListener("mouseenter",()=>{closeNotificationMenu();openRailFlyout(f,b)});let timer;[b,f].forEach(el=>{el.addEventListener("mouseenter",()=>clearTimeout(timer));el.addEventListener("mouseleave",e=>{if(e.relatedTarget&&rail.contains(e.relatedTarget))return;timer=setTimeout(()=>closeRailFlyouts(),160)})});nav.append(b,f);flyouts.push(f);sync();});
const expand=rail.querySelector(".as-rail-expand");expand.addEventListener("click",()=>{const collapsed=rail.classList.toggle("collapsed");expand.textContent=collapsed?"Expand":"Collapse";expand.setAttribute("aria-expanded",String(!collapsed));rail.style.setProperty("--as-rail-width",collapsed?"68px":"248px")});
document.body.prepend(rail);
const main=document.querySelector("main#mainContent,main,.owner-content,.shell,.max-w-7xl")||document.body,oldHeader=main.querySelector("header"),heading=oldHeader?.querySelector("h1")||document.querySelector("h1"),legacySignOut=document.querySelector("#signOut,#marketSignOut,#logout,[data-sign-out]");
const bar=document.createElement("header");bar.className="as-workspace-utility "+(owner?"as-owner-utility":"as-user-utility");bar.setAttribute("aria-label","Workspace top navigation");bar.innerHTML='<strong class="as-utility-title"></strong><div class="as-utility-actions"><button type="button" class="as-utility-notification-button" aria-expanded="false">Notifications <span class="as-utility-count">0</span></button><span class="as-utility-wallet">Wallet • 0 coins</span><button type="button" class="as-utility-assistant">+ AI Creator Assistant</button><a class="as-utility-profile" href="'+(owner?"/primary-admin.html":"/rewards.html")+'">'+(owner?"Owner profile":"Creator Hub / Profile")+'</a><button type="button" class="as-utility-signout">Sign out</button></div><section class="as-global-notifications" hidden><div class="as-global-notification-head"><b>Notifications</b><button type="button" class="as-global-refresh">Refresh</button></div><div class="as-global-notification-list">Loading notifications…</div></section>';
const titleNode=bar.querySelector(".as-utility-title"),walletNode=bar.querySelector(".as-utility-wallet"),countNode=bar.querySelector(".as-utility-count"),panel=bar.querySelector(".as-global-notifications"),list=bar.querySelector(".as-global-notification-list"),noticeButton=bar.querySelector(".as-utility-notification-button");
if(owner){walletNode?.remove();bar.querySelector(".as-utility-profile").textContent="Owner dashboard";document.body.classList.add("as-owner-workspace");}
const updateTitle=()=>{const k=route(),dynamic=["creator","feedback","connect"].includes(k)?heading?.textContent?.trim():"";titleNode.textContent=dynamic||titles[k]||heading?.textContent?.trim()||"Workspace";nav.querySelectorAll(".as-rail-button").forEach(b=>b._sync?.());if(!owner&&location.pathname.toLowerCase().endsWith("/dashboard.html")){const dashboardGroup=flyouts[0],dashboardButton=dashboardGroup?.previousElementSibling;if(dashboardButton){dashboardButton.classList.add("active");dashboardButton.setAttribute("aria-current","page");}dashboardGroup?.querySelectorAll("a").forEach(a=>{const isOverview=new URL(a.href,location.href).hash==="#overview";a.classList.toggle("active",isOverview);if(isOverview)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")})}};updateTitle();
if(oldHeader){if(route()==="feedback"){oldHeader.querySelector('a[href="/rewards.html"]')?.remove();oldHeader.querySelector('a[href="/dashboard.html"]')?.remove();oldHeader.classList.add("as-preserved-page-actions")}else oldHeader.hidden=true}if(legacySignOut)legacySignOut.classList.add("as-legacy-signout");
bar.querySelector(".as-utility-signout").addEventListener("click",async()=>{if(legacySignOut){legacySignOut.click();return}try{const c=await fetch("/api/config",{cache:"no-store"}).then(r=>r.json()),[am,um]=await Promise.all([import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js"),import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js")]),app=am.getApps()[0]||am.initializeApp(c.firebase),auth=um.getAuth(app);await um.signOut(auth);location.replace("/login.html")}catch{location.assign("/login.html")}});
bar.querySelector(".as-utility-assistant").addEventListener("click",async()=>{const button=bar.querySelector(".as-utility-assistant");let t=document.querySelector("#earnAiAssistantTrigger,#aiAssistantTrigger,#asAiLauncher,[data-open-ai-assistant]");if(t){t.click();return;}button.disabled=true;const original=button.textContent;button.textContent="Opening AI Assistant…";try{const module=await import("/ai-assistant-widget.js?v=42");await module.mountAiCreatorForCurrentUser();t=document.querySelector("#earnAiAssistantTrigger,#aiAssistantTrigger,#asAiLauncher,[data-open-ai-assistant]");if(!t)throw Error("Assistant launcher was not created.");t.click();}catch(error){console.warn("AI Assistant could not be opened from workspace navigation:",error);button.textContent=error.message==="AI Assistant is not available for this account."?"AI Assistant unavailable":"Please try AI Assistant again";setTimeout(()=>{button.textContent=original;},3000);}finally{button.disabled=false;if(button.textContent==="Opening AI Assistant…")button.textContent=original;}});
document.addEventListener("click",e=>{const inRail=rail.contains(e.target),inPanel=panel.contains(e.target),onNotificationButton=noticeButton.contains(e.target);if(!inRail)closeRailFlyouts();if(!inPanel&&!onNotificationButton)closeNotificationMenu();if(e.target.closest("[data-as-drawer-backdrop],.as-rail-backdrop,.as-drawer-backdrop"))closeAllWorkspaceMenus()});document.addEventListener("keydown",e=>{if(e.key==="Escape"){closeAllWorkspaceMenus();document.querySelectorAll("details[open]").forEach(x=>x.removeAttribute("open"))}});
noticeButton.addEventListener("click",async()=>{const opening=panel.hidden;closeRailFlyouts();if(!opening){closeNotificationMenu();return;}panel.hidden=false;noticeButton.setAttribute("aria-expanded","true");await refreshNotifications();await markAllNotificationsRead();});bar.querySelector(".as-global-refresh").addEventListener("click",event=>{event.stopPropagation();refreshNotifications(true)});
async function json(path,token,opts={}){const r=await fetch(path,{...opts,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",...(opts.headers||{})},cache:"no-store"}),d=await r.json().catch(()=>({}));if(!r.ok){const error=new Error(d.error||("Request failed ("+r.status+")"));error.status=r.status;throw error}return d}
let user=null;
async function refreshWallet(){if(owner||!walletNode)return;if(!user){walletNode.textContent="Wallet • unavailable";return}try{const d=await json("/api/rewards/wallet",await user.getIdToken()),w=d.wallet||d,balance=Number(w.balance??0);walletNode.textContent="Wallet • "+balance.toLocaleString()+" coins";window.AIR_SNATCHER_USER_STATE={...(window.AIR_SNATCHER_USER_STATE||{}),wallet:w};window.dispatchEvent(new CustomEvent("air-snatcher:wallet-updated",{detail:{wallet:w}}))}catch{if(walletNode)walletNode.textContent="Wallet · unavailable"}}
function notificationRoute(n){
 const raw=[n.type,n.category,n.title,n.subject,n.message,n.details,n.status,n.request_status,n.request_type].filter(Boolean).join(" ").toLowerCase();
 if(owner){
  const notificationType=String(n.type||"").toUpperCase();
  if(notificationType==="MARKETPLACE_BRAND")return {href:n.href||"/marketplace-admin.html#brandReview",action:"Review Marketplace"};
  if(notificationType==="PREMIUM"||/membership.?payment|vip.?membership|premium.?membership|awaiting_owner_details/.test(raw))return {href:"/primary-admin.html"+(n.id?"?membership_request="+encodeURIComponent(n.request_id||n.id):"")+"#globalMembershipPayments",action:"Review Membership Payment"};
  if(notificationType==="CREATOR_BIO_VERIFICATION")return {href:"/social-account-verification.html",action:"Review Social Account"};
  if(/audience.?verif/.test(raw))return {href:"/marketplace-admin.html#audienceQueue",action:"Review Followers"};
  if(/creator.?verif|verification/.test(raw))return {href:"/primary-admin.html#rewardSection",action:"Review Proof"};
  if(/support|ticket/.test(raw))return {href:"/primary-admin.html#ownerSupportTicketsSection",action:"Review Ticket"};
  if(/campaign|moderation/.test(raw))return {href:"/primary-admin.html#ownerCampaignSection",action:"Review Campaign"};
  if(/earn.?proof|creator.?feedback/.test(raw))return {href:n.href||"/earn-center-admin.html",action:"Review Submission"};
  return {href:n.href||"/primary-admin.html#requestInboxSection",action:"Open Request"};
 }
 if(/social profile|social account verification|ownership request/.test(raw))return {href:"/connect-accounts.html?manage=1",action:"View Social Account Status"};
 if(/membership|vip plans|payment instructions/.test(raw))return {href:"/dashboard.html?membership_payment=1#plans",action:/approved|activated|active membership/.test(raw)?"View membership":"View payment details"};
 if(/reward|coin|wallet/.test(raw))return {href:"/rewards.html#tab-wallet",action:"View Wallet"};
 if(/task|earn.?center|proof submission/.test(raw))return {href:"/earn-center.html",action:"View Task"};
 if(/campaign/.test(raw))return {href:"/dashboard.html#campaigns",action:"View Campaign"};
 if(/support|ticket/.test(raw))return {href:"/dashboard.html#supportCentre",action:"View Support"};
 return {href:n.href||"/dashboard.html#overview",action:"View Update"};
}
async function openNotification(n,article){
 const route=notificationRoute(n),token=await user.getIdToken();
 try{
  if(owner){
   await json("/api/primary-admin/request-inbox",token,{method:"POST",body:JSON.stringify({id:n.id,type:n.type})});
   n.read_at=n.read_at||new Date().toISOString();
  }else{
   await json("/api/notifications/read",token,{method:"POST",body:JSON.stringify({id:n.id})});
   n.read_at=n.read_at||new Date().toISOString();
  }
  article?.classList.add("is-read");
  article?.querySelector(".as-global-unread")?.remove();
 }catch(error){console.warn("Notification read state could not be saved:",error.message)}
 if(owner&&route.href.includes("#rewardSection")){
  const target="/primary-admin.html#rewardSection";
  if(location.pathname.endsWith("/primary-admin.html")||location.pathname==="/primary-admin.html"){
   if(location.hash!=="#rewardSection")location.hash="rewardSection";
   else window.dispatchEvent(new HashChangeEvent("hashchange"));
   document.querySelector('[data-owner-reward-tab="verifications"]')?.click();
   requestAnimationFrame(()=>window.focusCreatorVerificationRequest?.({requestId:n.id,userId:n.user_id}));
   setTimeout(()=>window.focusCreatorVerificationRequest?.({requestId:n.id,userId:n.user_id}),80);
  }else location.assign(target);
 }else{
  const target=new URL(route.href,location.href);
  if(owner&&target.pathname===location.pathname&&target.hash==="#globalMembershipPayments"){
   history.pushState(null,"",target.pathname+target.search+target.hash);
   window.dispatchEvent(new HashChangeEvent("hashchange"));
   if(target.searchParams.has("membership_request"))window.focusMembershipPayment?.(target.searchParams.get("membership_request")); 
   else requestAnimationFrame(()=>document.getElementById("globalMembershipPayments")?.scrollIntoView({behavior:"smooth",block:"start"}));
  }else if(target.origin===location.origin&&target.pathname===location.pathname&&target.hash){
   location.hash=target.hash;
  }else location.assign(target.href);
 }
}
let ownerInboxFailures=0,ownerInboxRetryAt=0,notificationRefreshBusy=false,currentNotificationRows=[];
async function markAllNotificationsRead(){
 if(!user||!currentNotificationRows.length)return;
 try{
  const token=await user.getIdToken();
  if(owner){
   await json("/api/primary-admin/request-inbox",token,{method:"POST",body:JSON.stringify({all:true,items:currentNotificationRows.map(n=>({id:n.id,type:n.type}))})});
  }else{
   try{await json("/api/notifications/read",token,{method:"POST",body:JSON.stringify({all:true})})}
   catch{await json("/api/earn/notifications/read",token,{method:"POST",body:JSON.stringify({all:true})})}
  }
  const readAt=new Date().toISOString();
  currentNotificationRows=currentNotificationRows.map(n=>({...n,read_at:n.read_at||readAt}));
  list.querySelectorAll(".as-global-notice").forEach(article=>{article.classList.remove("is-unread");article.classList.add("is-read");article.querySelector(".as-global-unread")?.remove()});
  countNode.textContent="0";
  window.AIR_SNATCHER_USER_STATE={...(window.AIR_SNATCHER_USER_STATE||{}),notifications:currentNotificationRows,unread_count:0};
  window.dispatchEvent(new CustomEvent("air-snatcher:notifications-updated",{detail:{notifications:currentNotificationRows,unread_count:0}}));
 }catch(error){console.warn("Could not mark notifications as read:",error.message)}
}
async function refreshNotifications(force=false){
 if(notificationRefreshBusy)return;
 if(owner&&force){ownerInboxFailures=0;ownerInboxRetryAt=0}
 if(owner&&Date.now()<ownerInboxRetryAt&&!force){if(!panel.hidden)list.textContent="Owner request inbox is retrying shortly after a temporary API error.";return}
 if(!user){if(!panel.hidden)list.textContent="Sign in to view notifications.";return}
 notificationRefreshBusy=true;
 if(!panel.hidden)list.textContent="Loading notifications…";
 try{
  let rows=[],unread=0;
  if(owner){
   const d=await json("/api/primary-admin/request-inbox",await user.getIdToken());
   ownerInboxFailures=0;ownerInboxRetryAt=0;
   rows=(d.items||[]).map(item=>{const type=String(item.type||"").toUpperCase();if(type==="AUDIENCE_VERIFICATION")return {...item,title:"Follower verification needs review",message:(item.display_name||"A creator")+" submitted a follower verification request. Claimed count: "+String(item.subject||"See profile details")+". Review the public profile in Marketplace Oversight.",category:type,href:"/marketplace-admin.html#audienceQueue"};if(type==="CREATOR_VERIFICATION")return {...item,title:"Creator verification needs review",message:(item.display_name||"A creator")+" submitted a verification request. Open the Primary Super Admin Creator Verification workspace to review the proof.",category:type};return {...item,title:item.subject||item.title||"Owner request",message:(item.display_name?item.display_name+" · ":"")+(item.details||item.message||"Open the relevant review workspace."),category:type};});
   unread=Number(d.unread_count??rows.filter(item=>!item.read_at).length);
  }else{
   let d;
   try{d=await json("/api/notifications",await user.getIdToken())}
   catch{d=await json("/api/earn/notifications",await user.getIdToken())}
   rows=d.notifications||[];
   unread=Number(d.unread_count||0);
  }
  countNode.textContent=String(unread);
  // Polling updates the badge in the background; rebuild notification cards only
  // when the dropdown is open so a hidden menu is never re-rendered needlessly.
  if(!panel.hidden){
   list.innerHTML="";
   if(!rows.length){list.textContent="No notifications yet."}
   else rows.forEach(n=>{
    const article=document.createElement("article"),strong=document.createElement("b"),p=document.createElement("p"),small=document.createElement("small"),action=document.createElement("a");
    const route=notificationRoute(n),isRead=!!n.read_at;
    article.className="as-global-notice"+(isRead?" is-read":" is-unread");
    article.tabIndex=0;article.setAttribute("role","button");
    article.setAttribute("aria-label",(n.title||"Notification")+". "+route.action);
    strong.textContent=owner&&n.type==="MEMBERSHIP_PAYMENT_REQUEST"&&n.status==="PROOF_SUBMITTED"?"Payment proof submitted · "+(n.display_name||"Creator"):n.title||"Update";p.textContent=n.message||"";
    small.textContent=n.created_at?new Date(n.created_at).toLocaleString():"";
    action.className="as-global-notice-action";action.href=route.href;action.textContent=(owner&&n.type==="MEMBERSHIP_PAYMENT_REQUEST"&&n.status==="PROOF_SUBMITTED"?"Review Payment Proof":route.action)+" →";action.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();openNotification(n,article)});
    if(!isRead){const dot=document.createElement("span");dot.className="as-global-unread";dot.setAttribute("aria-label","Unread");article.append(dot)}
    article.append(strong,p,small,action);article.addEventListener("click",()=>openNotification(n,article));
    article.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();openNotification(n,article)}});
    list.append(article);
   });
  }
  window.AIR_SNATCHER_USER_STATE={...(window.AIR_SNATCHER_USER_STATE||{}),notifications:rows,unread_count:unread};window.dispatchEvent(new CustomEvent("air-snatcher:notifications-updated",{detail:{notifications:rows,unread_count:unread}}));
 }catch(error){
  if(!panel.hidden)list.textContent="Notifications are temporarily unavailable. Please refresh to try again.";
  countNode.textContent="0";
  if(owner){
   ownerInboxFailures++;
   ownerInboxRetryAt=Date.now()+Math.min(60000,2000*Math.pow(2,Math.min(ownerInboxFailures-1,5)));
  }
 }finally{notificationRefreshBusy=false}
}
(async()=>{try{const c=await fetch("/api/config",{cache:"no-store"}).then(r=>r.json());if(!c.firebase?.apiKey)throw Error();const [am,um]=await Promise.all([import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js"),import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js")]),app=am.getApps()[0]||am.initializeApp(c.firebase),auth=um.getAuth(app);user=auth.currentUser||await new Promise(resolve=>{const stop=um.onAuthStateChanged(auth,u=>{stop();resolve(u)})});if(user){await Promise.allSettled([refreshWallet(),refreshNotifications()]);window.addEventListener("focus",()=>Promise.allSettled([refreshWallet(),refreshNotifications()]));document.addEventListener("visibilitychange",()=>{if(!document.hidden)Promise.allSettled([refreshWallet(),refreshNotifications()])});setInterval(()=>{if(!document.hidden)Promise.allSettled([refreshWallet(),refreshNotifications()])},owner?15000:60000)}}catch{if(walletNode)walletNode.textContent="Wallet · unavailable";list.textContent="Sign in to view notifications."}})();

const notificationStyle=document.createElement("style");
notificationStyle.textContent=".as-global-notification-list{display:grid;gap:9px}.as-global-notice{position:relative;display:grid;gap:6px;padding:13px 14px;border:1px solid #dbe3e8;border-radius:13px;background:#fff;cursor:pointer;text-align:left;transition:background .18s,border-color .18s,box-shadow .18s,transform .18s}.as-global-notice:hover,.as-global-notice:focus-visible{background:#f0fdf4;border-color:#10b981;box-shadow:0 6px 20px #064e3b14;transform:translateY(-1px);outline:2px solid transparent}.as-global-notice strong{position:relative!important;z-index:2!important;display:block!important;visibility:visible!important;opacity:1!important;color:#173b30!important;-webkit-text-fill-color:#173b30!important;font-size:13px!important;font-weight:850!important;line-height:1.5!important;overflow-wrap:anywhere!important}.as-global-notifications{color:#1e293b}.as-global-notice p{position:relative!important;z-index:2!important;display:block!important;visibility:visible!important;opacity:1!important;float:none!important;inset:auto!important;transform:none!important;clip:auto!important;width:100%!important;height:auto!important;min-height:0!important;max-height:none!important;overflow:visible!important;box-sizing:border-box!important;margin:4px 0!important;padding:0!important;background:transparent!important;color:#064e3b!important;-webkit-text-fill-color:#064e3b!important;font-size:12px!important;font-weight:600!important;line-height:1.6!important;text-align:left!important;text-shadow:none!important;white-space:pre-wrap!important;overflow-wrap:anywhere!important;word-break:break-word!important}.as-global-notice small{color:#94a3b8;font-size:10px}.as-global-notice-action{color:#047857;font-size:12px;font-weight:900}.as-global-notice.is-unread{border-left:4px solid #059669;background:#f0fdf7}.as-global-notice.is-read{opacity:.82}.as-global-unread{position:absolute;right:13px;top:13px;width:8px;height:8px;border-radius:50%;background:#059669}@media(prefers-reduced-motion:reduce){.as-global-notice{transition:none}}";
document.head.append(notificationStyle);
const utilitySpacer=document.createElement("div");utilitySpacer.className="as-workspace-utility-spacer";utilitySpacer.setAttribute("aria-hidden","true");main.insertBefore(utilitySpacer,main.firstChild);document.body.appendChild(bar);const syncUtilitySpacer=()=>{utilitySpacer.style.height=Math.ceil(bar.getBoundingClientRect().height+18)+"px"};requestAnimationFrame(syncUtilitySpacer);if(typeof ResizeObserver!=="undefined"){new ResizeObserver(syncUtilitySpacer).observe(bar)}window.addEventListener("resize",syncUtilitySpacer);window.addEventListener("hashchange",updateTitle);window.addEventListener("popstate",updateTitle);if(heading)new MutationObserver(updateTitle).observe(heading,{childList:true,subtree:true,characterData:true});
document.querySelectorAll('a[href="/dashboard.html"],a[href="/dashboard.html#overview"]').forEach(a=>{if(/back to dashboard|dashboard/i.test(a.textContent||""))a.classList.add("as-hide-redundant")});

/* Workspace palette: emerald owner, silver creator. */
const paletteStyle=document.createElement("style");
paletteStyle.textContent=`
.as-compact-rail.as-owner {
  --as-accent:#10b981;
  --as-rail-accent:#10b981;
  background:linear-gradient(180deg,#052e25 0%,#064e3b 58%,#022c22 100%);
  border-color:#059669;
  color:#ecfdf5;
}
.as-compact-rail.as-owner .as-rail-button:hover,
.as-compact-rail.as-owner .as-rail-button.active {
  background:#065f46;
  color:#d1fae5;
}
.as-compact-rail.as-owner .as-rail-flyout a:hover,
.as-compact-rail.as-owner .as-rail-flyout a.active {
  background:#d1fae5;
  color:#065f46;
}
.as-compact-rail.as-user {
  --as-accent:#aeb8c7;
  --as-rail-accent:#aeb8c7;
  background:linear-gradient(180deg,#f8fafc,#e2e8f0 58%,#cbd5e1);
  border-color:#94a3b8;
  color:#1e293b;
}
.as-compact-rail.as-user .as-rail-button:hover,
.as-compact-rail.as-user .as-rail-button.active {
  background:#cbd5e1;
  color:#0f172a;
}
.as-compact-rail.as-user .as-rail-flyout a:hover,
.as-compact-rail.as-user .as-rail-flyout a.active {
  background:#e2e8f0;
  color:#1e293b;
}
`;
paletteStyle.textContent+=`
.as-workspace-utility.as-owner-utility {background:#0b4938!important;color:#ecfdf5!important;border-color:#059669!important}
.as-workspace-utility.as-owner-utility .as-utility-title {color:#fff!important}
.as-workspace-utility.as-user-utility {background:#f1f5f9!important;color:#1e293b!important;border-color:#94a3b8!important}
.as-workspace-utility.as-user-utility .as-utility-title {color:#1e293b!important}
`;
document.head.append(paletteStyle);
// Load shared dependency-free micro-interactions on workspace pages.
if (!document.querySelector('link[data-as-premium-interactions]')) {
  const style = document.createElement("link");
  style.rel = "stylesheet";
  style.href = "/premium-interactions.css?v=2";
  style.dataset.asPremiumInteractions = "1";
  document.head.append(style);
}
if (!document.querySelector('script[data-as-premium-interactions]')) {
  const script = document.createElement("script");
  script.src = "/premium-interactions.js?v=2";
  script.defer = true;
  script.dataset.asPremiumInteractions = "1";
  document.head.append(script);
}
})();