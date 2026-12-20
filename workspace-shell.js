(function(){
"use strict";
if(document.documentElement.dataset.asShell==="1")return;
document.documentElement.dataset.asShell="1";
const owner=!!document.querySelector(".owner-sidebar");
const existing=[...document.querySelectorAll(owner?".owner-nav":".workspace-nav-list .navlink,.navbtn")];
const defaults=[
["Dashboard & Rewards",[["Overview","/dashboard.html#overview"],["Creator rewards","/rewards.html"],["Wallet & coins","/rewards.html#tab-wallet"],["Creator feedback","/creator-feedback.html"],["VIP Plans","/dashboard.html#plans"]]],
["Campaigns & Marketplace",[["Campaigns","/dashboard.html#campaigns"],["Earn Center","/earn-center.html"],["Creator marketplace","/marketplace.html"]]],
["Publishing Studio",[["Content planner","/dashboard.html#contentPlanner"],["Publishing studio","/dashboard.html#multiAccountPublishPanel"],["Publishing schedule","/dashboard.html#scheduledPublishingPanel"],["Publishing history","/dashboard.html#publishingHistory"]]],
["Analytics & Reports",[["Analytics","/dashboard.html#advancedAnalytics"],["Reports","/dashboard.html#campaignReportPanel"]]],
["Settings & Support",[["Social accounts","/connect-accounts.html?manage=1"],["Account settings","/dashboard.html#account"],["Support / Help Centre","/dashboard.html#supportCentre"]]]
];
const ownerDefaults=[
["Overview & Announcements",[["Overview","/primary-admin.html#overview"],["Announcements","/primary-admin.html#announcements"],["Audit log","/primary-admin.html#auditLog"]]],
["Campaign & Earn Oversight",[["Campaign management","/primary-admin.html#campaignManagement"],["Earn Center oversight","/earn-center-admin.html"],["Creator marketplace","/marketplace-admin.html"],["Campaign analytics","/primary-admin.html#campaignAnalytics"]]],
["Access, Plans & Controls",[["User Theme & Seasons","/primary-admin.html#themeSeasons"],["Team & permissions","/primary-admin.html#team"],["Plans","/primary-admin.html#plans"],["Usage controls","/social-api-usage.html"],["Social API · ₹0 protection","/social-api-usage.html"]]],
["Support & Requests",[["Request inbox","/primary-admin.html#requests"],["Support inbox","/primary-admin.html#support"]]]
];
const groups=owner?ownerDefaults:defaults;
const findLink=(label,href)=>{const key=label.toLowerCase();const a=existing.find(x=>(x.textContent||"").trim().toLowerCase()===key)||existing.find(x=>(x.textContent||"").trim().toLowerCase().includes(key));const target=a?.getAttribute("href")||href,pathMatch=!!target&&!target.startsWith("#")&&new URL(target,location.href).pathname===location.pathname&&(!new URL(target,location.href).hash||new URL(target,location.href).hash===location.hash);return a?{label:a.textContent.trim(),href:target,active:a.classList.contains("active")||a.getAttribute("aria-current")==="page"||pathMatch,original:a}:{label,href,active:pathMatch,original:null}};
const rail=document.createElement("aside");rail.className="as-compact-rail "+(owner?"as-owner":"as-user");rail.setAttribute("aria-label",owner?"Primary Owner navigation":"Creator & Brand Workspace navigation");
rail.innerHTML='<a class="as-rail-brand" href="'+(owner?"/primary-admin.html":"/dashboard.html#overview")+'" aria-label="AIR SNATCHER"><img src="/as-logo.webp" alt="AIR SNATCHER"></a><nav class="as-rail-nav"></nav><button class="as-rail-expand" type="button" aria-label="Expand or collapse navigation">☰</button>';
rail.style.setProperty("--as-rail-width","248px");const nav=rail.querySelector("nav"),paths=["M3 10.5 12 3l9 7.5M5.5 9v11h13V9M9 20v-6h6v6","M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z","M4 20l2-6L17 3l4 4-11 11-6 2M14 6l4 4","M4 4h16v16H4zM8 8h8M8 12h8M8 16h5","M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1m-8.6 8.6-2.1 2.1"];
groups.forEach((group,index)=>{
const button=document.createElement("button");button.type="button";button.className="as-rail-button";button.title=group[0];button.setAttribute("aria-label",group[0]);button.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[index]+'"/></svg><span class="as-rail-label"></span>';button.querySelector(".as-rail-label").textContent=group[0];
const fly=document.createElement("section");fly.className="as-rail-flyout";fly.setAttribute("aria-label",group[0]);fly.innerHTML="<h2></h2>";fly.querySelector("h2").textContent=group[0];
let activeGroup=false;group[1].forEach(([label,href])=>{const item=findLink(label,href);if(item.active)activeGroup=true;const a=document.createElement("a");a.href=item.href;a.textContent=item.label;if(item.active){a.classList.add("active");a.setAttribute("aria-current","page")}a.addEventListener("click",event=>{const original=item.original||existing.find(x=>(x.getAttribute("href")||"")===item.href)||existing.find(x=>(x.textContent||"").trim().toLowerCase()===label.toLowerCase());if(original){event.preventDefault();original.click();if(item.href.includes("#"))history.replaceState(null,"",new URL(item.href,location.href).pathname+new URL(item.href,location.href).hash);fly.querySelectorAll("a").forEach(x=>{x.classList.remove("active");x.removeAttribute("aria-current")});a.classList.add("active");a.setAttribute("aria-current","page")}});fly.append(a)});if(activeGroup)button.classList.add("active");
button.addEventListener("click",()=>{fly.style.top=Math.max(8,button.getBoundingClientRect().top)+"px";document.querySelectorAll(".as-rail-flyout.open").forEach(x=>x.classList.remove("open"));fly.classList.toggle("open")});
button.addEventListener("mouseenter",()=>{fly.style.top=Math.max(8,button.getBoundingClientRect().top)+"px";document.querySelectorAll(".as-rail-flyout.open").forEach(x=>x.classList.remove("open"));fly.classList.add("open")});
nav.append(button,fly);
});
const expand=rail.querySelector(".as-rail-expand");expand.textContent="Collapse";expand.setAttribute("aria-expanded","true");expand.addEventListener("click",()=>{const collapsed=rail.classList.toggle("collapsed");expand.textContent=collapsed?"Expand":"Collapse";expand.setAttribute("aria-expanded",String(!collapsed));rail.style.setProperty("--as-rail-width",collapsed?"68px":"248px")});
document.addEventListener("click",e=>{if(!rail.contains(e.target))rail.querySelectorAll(".as-rail-flyout.open").forEach(x=>x.classList.remove("open"))});
document.addEventListener("keydown",e=>{if(e.key==="Escape")rail.querySelectorAll(".as-rail-flyout.open").forEach(x=>x.classList.remove("open"))});
document.body.prepend(rail);
const main=document.querySelector("main,.owner-content,.shell,.max-w-7xl")||document.body;
const header=main.querySelector("header");
const title=header?.querySelector("h1")?.textContent?.trim()||document.title.split("|")[0].trim();
const utility=document.createElement("div");utility.className="as-workspace-utility";
const wallet=document.querySelector("#balance,#marketCoinBalance,#walletBalance,#coinBalance,#topBalance,#sideBalance,#statBalance");
const badge=document.querySelector("#notificationBadge,#ownerRequestInboxBadge");
utility.innerHTML='<strong class="as-utility-title"></strong><span class="as-utility-notifications">Notifications</span><span class="as-utility-wallet">Wallet · —</span><button class="as-utility-assistant" type="button">✦ AI Creator Assistant</button><a class="as-utility-profile" href="'+(owner?"/primary-admin.html":"/rewards.html")+'">'+(owner?"Owner profile":"Creator Hub / Profile")+'</a>';
utility.querySelector(".as-utility-title").textContent=title;
if(wallet){const out=utility.querySelector(".as-utility-wallet");const sync=()=>out.textContent="Wallet · "+wallet.textContent.replace(/^Wallet:\s*/,"");sync();new MutationObserver(sync).observe(wallet,{subtree:true,childList:true,characterData:true})}
if(badge){const out=utility.querySelector(".as-utility-notifications");const sync=()=>out.textContent="Notifications · "+(badge.textContent||"0").trim();sync();new MutationObserver(sync).observe(badge,{subtree:true,childList:true,characterData:true})}
if(!owner&&!wallet){(async()=>{try{const config=await fetch("/api/config",{cache:"no-store"}).then(x=>x.json());if(!config.firebase?.apiKey)return;const [appModule,authModule]=await Promise.all([import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js"),import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js")]);const app=appModule.getApps()[0]||appModule.initializeApp(config.firebase);const auth=authModule.getAuth(app);const user=auth.currentUser||await new Promise(resolve=>{const stop=authModule.onAuthStateChanged(auth,u=>{stop();resolve(u)})});if(!user)return;const token=await user.getIdToken(),headers={Authorization:"Bearer "+token},[response,notificationResponse]=await Promise.all([fetch("/api/rewards/wallet",{headers,cache:"no-store"}),fetch("/api/earn/notifications",{headers,cache:"no-store"})]);if(response.ok){const data=await response.json(),balance=Number(data.wallet?.balance??data.balance??0);utility.querySelector(".as-utility-wallet").textContent="Wallet · "+balance.toLocaleString()+" coins"}if(notificationResponse.ok){const notices=await notificationResponse.json();utility.querySelector(".as-utility-notifications").textContent="Notifications · "+Number(notices.unread_count||0)}}catch{}})()}
utility.querySelector("button").addEventListener("click",()=>{const trigger=document.querySelector("#earnAiAssistantTrigger,#aiAssistantTrigger,#asAiLauncher,[data-open-ai-assistant]");if(trigger)trigger.click();else window.dispatchEvent(new CustomEvent("air-snatcher:open-ai-assistant"))});
main.insertBefore(utility,header||main.firstChild);
document.querySelectorAll('a[href="/dashboard.html"],a[href="/dashboard.html#overview"]').forEach(a=>{if(/back to dashboard|dashboard/i.test(a.textContent||""))a.classList.add("as-hide-redundant")});
})();