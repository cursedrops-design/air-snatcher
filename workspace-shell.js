(function(){
"use strict";
if(document.documentElement.dataset.asShell==="1")return;
document.documentElement.dataset.asShell="1";
const owner=!!document.querySelector(".owner-sidebar");
const existing=[...document.querySelectorAll(owner?".owner-nav":".workspace-nav-list .navlink")];
const defaults=[
["Dashboard & Rewards",[["Overview","/dashboard.html#overview"],["Creator rewards","/rewards.html"],["VIP Plans","/dashboard.html#plans"]]],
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
const findLink=(label,href)=>{const key=label.toLowerCase();const a=existing.find(x=>(x.textContent||"").trim().toLowerCase()==key)||existing.find(x=>(x.textContent||"").trim().toLowerCase().includes(key));return a?{label:a.textContent.trim(),href:a.getAttribute("href")||href,active:a.classList.contains("active")||a.getAttribute("aria-current")==="page"}:{label,href,active:false}};
const rail=document.createElement("aside");rail.className="as-compact-rail "+(owner?"as-owner":"as-user");rail.setAttribute("aria-label",owner?"Primary Owner navigation":"Creator & Brand Workspace navigation");
rail.innerHTML='<a class="as-rail-brand" href="'+(owner?"/primary-admin.html":"/dashboard.html#overview")+'" aria-label="AIR SNATCHER"><img src="/as-logo.webp" alt="AIR SNATCHER"></a><nav class="as-rail-nav"></nav><button class="as-rail-expand" type="button" aria-label="Expand or collapse navigation">☰</button>';
const nav=rail.querySelector("nav"),glyphs=["⌂","▦","✎","▤","⚙"];
groups.forEach((group,index)=>{
const button=document.createElement("button");button.type="button";button.className="as-rail-button";button.title=group[0];button.setAttribute("aria-label",group[0]);button.innerHTML='<span aria-hidden="true">'+glyphs[index]+'</span>';
const fly=document.createElement("section");fly.className="as-rail-flyout";fly.innerHTML="<h2></h2>";fly.querySelector("h2").textContent=group[0];
group[1].forEach(([label,href])=>{const item=findLink(label,href),a=document.createElement("a");a.href=item.href;a.textContent=item.label;if(item.active){a.classList.add("active");a.setAttribute("aria-current","page")}fly.append(a)});
button.addEventListener("click",()=>{fly.style.top=Math.max(8,button.getBoundingClientRect().top)+"px";document.querySelectorAll(".as-rail-flyout.open").forEach(x=>x.classList.remove("open"));fly.classList.toggle("open")});
button.addEventListener("mouseenter",()=>{fly.style.top=Math.max(8,button.getBoundingClientRect().top)+"px";document.querySelectorAll(".as-rail-flyout.open").forEach(x=>x.classList.remove("open"));fly.classList.add("open")});
nav.append(button,fly);
});
rail.querySelector(".as-rail-expand").addEventListener("click",()=>rail.classList.toggle("expanded"));
document.addEventListener("click",e=>{if(!rail.contains(e.target))rail.querySelectorAll(".as-rail-flyout.open").forEach(x=>x.classList.remove("open"))});
document.addEventListener("keydown",e=>{if(e.key==="Escape")rail.querySelectorAll(".as-rail-flyout.open").forEach(x=>x.classList.remove("open"))});
document.body.prepend(rail);
const main=document.querySelector("main,.owner-content,.shell,.max-w-7xl")||document.body;
const header=main.querySelector("header");
const title=header?.querySelector("h1")?.textContent?.trim()||document.title.split("|")[0].trim();
const utility=document.createElement("div");utility.className="as-workspace-utility";
const wallet=document.querySelector("#balance,#marketCoinBalance,#walletBalance,#coinBalance");
const badge=document.querySelector("#notificationBadge");
utility.innerHTML='<strong class="as-utility-title"></strong><span class="as-utility-notifications">Notifications</span><span class="as-utility-wallet">Wallet · —</span><button class="as-utility-assistant" type="button">✦ AI Creator Assistant</button><a class="as-utility-profile" href="'+(owner?"/primary-admin.html":"/rewards.html")+'">'+(owner?"Owner profile":"Creator Hub / Profile")+'</a>';
utility.querySelector(".as-utility-title").textContent=title;
if(wallet){const out=utility.querySelector(".as-utility-wallet");const sync=()=>out.textContent="Wallet · "+wallet.textContent.replace(/^Wallet:\s*/,"");sync();new MutationObserver(sync).observe(wallet,{subtree:true,childList:true,characterData:true})}
if(badge){const out=utility.querySelector(".as-utility-notifications");const sync=()=>out.textContent="Notifications · "+(badge.textContent||"0").trim();sync();new MutationObserver(sync).observe(badge,{subtree:true,childList:true,characterData:true})}
utility.querySelector("button").addEventListener("click",()=>{const trigger=document.querySelector("#earnAiAssistantTrigger,#aiAssistantTrigger,#asAiLauncher,[data-open-ai-assistant]");if(trigger)trigger.click();else window.dispatchEvent(new CustomEvent("air-snatcher:open-ai-assistant"))});
main.insertBefore(utility,header||main.firstChild);
document.querySelectorAll('a[href="/dashboard.html"],a[href="/dashboard.html#overview"]').forEach(a=>{if(/back to dashboard|dashboard/i.test(a.textContent||""))a.classList.add("as-hide-redundant")});
})();