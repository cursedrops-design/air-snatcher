const base=(process.env.SMOKE_BASE_URL||"").replace(/\/+$/,"");
if(!base)throw new Error("SMOKE_BASE_URL is required.");
const requireD1=process.env.SMOKE_REQUIRE_D1!=="false";
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function get(path){
 const response=await fetch(base+path,{cache:"no-store",signal:AbortSignal.timeout(5000)});
 const body=await response.text();
 if(!response.ok)throw new Error(path+" returned HTTP "+response.status+": "+body.slice(0,180));
 return {response,body};
}
let healthChecked=false,lastError="";
for(let attempt=1;attempt<=8;attempt++){
 try{
  const response=await fetch(base+"/api/health",{cache:"no-store",signal:AbortSignal.timeout(5000)});
  const body=await response.text();
  const health=JSON.parse(body);
  if(health.service!=="air-snatcher-pages")throw new Error("Unexpected Pages API health response.");
  if(health.ok===true&&health.database==="connected"&&response.ok){healthChecked=true;break}
  if(!requireD1&&response.status===503&&health.ok===false&&health.database==="unavailable"){healthChecked=true;break}
  lastError="/api/health returned HTTP "+response.status+": "+body.slice(0,180);
 }catch(error){lastError=error.message}
 if(attempt<8)await sleep(5000);
}
if(!healthChecked)throw new Error("Deployed Pages API smoke test failed after retries: "+lastError);
const {body:configBody}=await get("/api/config");
const config=JSON.parse(configBody);
for(const key of ["apiKey","authDomain","projectId","appId"]){
 if(!config.firebase?.[key])throw new Error("Firebase configuration is missing "+key+".");
}
for(const page of ["/","/login.html","/dashboard.html","/primary-admin.html","/admin.html","/connect-accounts.html","/rewards.html","/rewards-admin.html"]){
 await get(page);
}
console.log("Deployed Pages smoke test passed: public pages and Firebase config are reachable; "+(requireD1?"Pages API health confirms connected D1.":"preview Pages API responds with the expected D1-unavailable status (preview binding is not required)."));