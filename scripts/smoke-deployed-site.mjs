const base=(process.env.SMOKE_BASE_URL||"").replace(/\/+$/,"");
if(!base)throw new Error("SMOKE_BASE_URL is required.");
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function get(path){
 const response=await fetch(base+path,{cache:"no-store",signal:AbortSignal.timeout(5000)});
 const body=await response.text();
 if(!response.ok)throw new Error(path+" returned HTTP "+response.status+": "+body.slice(0,180));
 return {response,body};
}
let healthy=false,lastError="";
for(let attempt=1;attempt<=8;attempt++){
 try{
  const {body}=await get("/api/health");
  const health=JSON.parse(body);
  if(health.ok===true&&health.database==="connected"){healthy=true;break}
  lastError="Health payload did not confirm D1 connectivity.";
 }catch(error){lastError=error.message}
 if(attempt<8)await sleep(5000);
}
if(!healthy)throw new Error("Deployed API/D1 smoke test failed after retries: "+lastError);
const previewGuard=await fetch(base+"/api/link-preview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:"http://127.0.0.1/"})});
if(previewGuard.status!==400)throw new Error("Social link preview must reject non-public or non-HTTPS URLs; received HTTP "+previewGuard.status+".");
const previewGuardBody=await previewGuard.json().catch(()=>({}));if(!previewGuardBody.error)throw new Error("Social link preview rejected an unsafe URL without a safe error response.");
const livePreviewResponse=await fetch(base+"/api/link-preview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:"https://www.youtube.com/watch?v=jNQXAC9IVRw"}),signal:AbortSignal.timeout(15000)});
const livePreview=await livePreviewResponse.json().catch(()=>({}));
if(!livePreviewResponse.ok||!livePreview.preview_available||!livePreview.title||!livePreview.image_url)throw new Error("Deployed YouTube link preview did not return a real title and thumbnail: "+JSON.stringify(livePreview).slice(0,240));
const configResult=await get("/api/config");
const config=JSON.parse(configResult.body);
const cacheControl=String(configResult.response.headers.get("cache-control")||"").toLowerCase();
const pragma=String(configResult.response.headers.get("pragma")||"").toLowerCase();
if(!cacheControl.includes("no-store"))throw new Error("Production /api/config success response must include Cache-Control: no-store.");
if(!cacheControl.includes("no-cache")||!pragma.includes("no-cache"))throw new Error("Production /api/config must explicitly prevent stale cached Firebase config.");
for(const key of ["apiKey","authDomain","projectId","appId"]){
 if(!config.firebase?.[key])throw new Error("Production Firebase configuration is missing "+key+".");
}
for(const path of [
 "/api/campaigns",
 "/api/primary-admin/request-inbox",
 "/api/primary-admin/campaign-reports",
 "/api/primary-admin/campaigns",
 "/api/primary-admin/support-tickets",
 "/api/primary-admin/campaign-report",
 "/api/primary-admin/post-approvals",
 "/api/primary-admin/account-closure-requests",
 "/api/primary-admin/announcements",
 "/api/primary-admin/audit",
 "/api/primary-admin/campaign-analytics",
 "/api/primary-admin/scheduled-posts",
 "/api/primary-admin/team",
 "/api/primary-admin/usage",
 "/api/primary-admin/users",
 "/api/primary-admin/plans",
 "/api/primary-admin/membership-enquiries",
 "/api/primary-admin/payment-settings",
 "/api/admin/theme-schedule",
 "/api/marketplace/brand-profile",
 "/api/marketplace/admin/brand-profiles",
 "/api/marketplace/campaigns",
 "/api/marketplace/admin/campaigns",
 "/api/earn/campaigns",
 "/api/earn/admin/overview"
]){
 const response=await fetch(base+path,{method:"GET",cache:"no-store",signal:AbortSignal.timeout(5000)});
 if(response.status!==401)throw new Error(path+" must reject unauthenticated access with HTTP 401; received "+response.status+".");
 const body=await response.json().catch(()=>({}));
 if(!body.error)throw new Error(path+" returned HTTP 401 without a safe authentication error.");
}
const ownerToken=String(process.env.SMOKE_OWNER_TOKEN||"").trim();
if(ownerToken){
 for(const path of [
  "/api/primary-admin/request-inbox","/api/primary-admin/campaign-analytics","/api/primary-admin/campaign-report?from=2026-01-01&to=2026-12-31",
  "/api/primary-admin/team","/api/primary-admin/usage","/api/primary-admin/support-tickets","/api/primary-admin/audit",
  "/api/primary-admin/scheduled-posts","/api/primary-admin/campaign-reports","/api/primary-admin/post-approvals",
  "/api/primary-admin/campaigns","/api/primary-admin/account-closure-requests","/api/primary-admin/plans",
  "/api/primary-admin/announcements","/api/primary-admin/users","/api/primary-admin/membership-enquiries",
  "/api/primary-admin/payment-settings","/api/admin/theme-schedule"
 ]){
  const response=await fetch(base+path,{method:"GET",headers:{Authorization:"Bearer "+ownerToken},cache:"no-store",signal:AbortSignal.timeout(10000)});
  const body=await response.text();
  if(!response.ok)throw new Error("Authenticated Primary Owner GET "+path+" returned HTTP "+response.status+": "+body.slice(0,240));
  try{JSON.parse(body)}catch{throw new Error("Authenticated Primary Owner GET "+path+" did not return valid JSON.")}
 }
 console.log("Authenticated Primary Owner GET routes passed.");
}else{
 console.log("Authenticated Primary Owner GET checks skipped: SMOKE_OWNER_TOKEN is not configured.");
}
for(const page of ["/","/login.html","/dashboard.html","/primary-admin.html","/admin.html","/connect-accounts.html","/rewards.html","/rewards-admin.html","/marketplace.html","/marketplace-admin.html","/creator.html","/earn-center.html","/earn-center-admin.html"]){
 const {response}=await get(page);
 if(!response.ok)throw new Error(page+" did not return a successful response.");
}
console.log("Deployed smoke test passed: public pages, Firebase config, connected D1 and unauthenticated User/Primary Admin API access controls are verified at "+base+".");
