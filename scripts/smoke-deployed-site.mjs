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
const {body:configBody}=await get("/api/config");
const config=JSON.parse(configBody);
const schedulerResponse=await fetch(base+"/api/social-auth/scheduler/run",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}",cache:"no-store",signal:AbortSignal.timeout(5000)});
if(schedulerResponse.status!==401)throw new Error("The scheduler endpoint must reject requests without its bearer secret using HTTP 401; received "+schedulerResponse.status+".");
for(const path of ["/api/campaigns","/api/primary-admin/users"]){
 const response=await fetch(base+path,{method:"GET",cache:"no-store",signal:AbortSignal.timeout(5000)});
 if(response.status!==401)throw new Error(path+" must reject unauthenticated access with HTTP 401; received "+response.status+".");
 const body=await response.json().catch(()=>({}));
 if(!body.error)throw new Error(path+" returned HTTP 401 without a safe authentication error.");
}
for(const key of ["apiKey","authDomain","projectId","appId"]){
 if(!config.firebase?.[key])throw new Error("Production Firebase configuration is missing "+key+".");
}
for(const page of ["/","/login.html","/dashboard.html","/primary-admin.html","/admin.html","/connect-accounts.html","/rewards.html","/rewards-admin.html"]){
 const {response}=await get(page);
 if(!response.ok)throw new Error(page+" did not return a successful response.");
}
console.log("Deployed smoke test passed: public pages, Firebase config, connected D1 and unauthenticated User/Primary Admin API access controls are verified at "+base+".");
