const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Pragma":"no-cache"}});
const encoder=new TextEncoder();
async function digest(value){
 const bytes=await crypto.subtle.digest("SHA-256",encoder.encode(String(value||"")));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}
function normalizeEmail(value){
 const email=String(value||"").trim().toLowerCase();
 return email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?email:"";
}
export async function onRequestPost({request,env}){
 const origin=request.headers.get("Origin");
 if(origin&&origin!==new URL(request.url).origin)return json({error:"Request origin rejected."},403);
 if(request.headers.get("Sec-Fetch-Site")==="cross-site")return json({error:"Cross-site request rejected."},403);
 if(!env.AIR_SNATCHER_DB)return json({error:"Login protection is temporarily unavailable. Please try again shortly."},503);
 const body=await request.json().catch(()=>null);
 const email=normalizeEmail(body?.email),action=String(body?.action||"");
 if(!email||!["check","failure","success"].includes(action))return json({error:"A valid email and login action are required."},400);
 const db=env.AIR_SNATCHER_DB,now=Math.floor(Date.now()/1000),windowSeconds=600,lockSeconds=180;
 await db.prepare("CREATE TABLE IF NOT EXISTS login_attempt_limits (key_hash TEXT PRIMARY KEY,attempts INTEGER NOT NULL DEFAULT 0,window_started_at INTEGER NOT NULL,locked_until INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_login_attempt_limits_lock ON login_attempt_limits(locked_until)").run();
 const emailKey="account:"+await digest(email);
 const ip=String(request.headers.get("CF-Connecting-IP")||"").slice(0,80);
 const ipKey=ip?"ip:"+await digest(ip):"";
 const keys=[{key:emailKey,limit:5,label:"account"},{key:ipKey,limit:25,label:"network"}].filter(x=>x.key);
 if(action==="check"){
  const rows=await Promise.all(keys.map(x=>db.prepare("SELECT attempts,locked_until FROM login_attempt_limits WHERE key_hash=?").bind(x.key).first()));
  const locked=rows.map((row,i)=>({row,rule:keys[i]})).filter(x=>Number(x.row?.locked_until||0)>now).sort((a,b)=>Number(b.row.locked_until)-Number(a.row.locked_until))[0];
  if(locked){
   const retry=Math.max(1,Number(locked.row.locked_until)-now);
   return json({allowed:false,locked:true,retry_after_seconds:retry,error:"Too many failed login attempts. Please wait 3 minutes before trying again."},429);
  }
  return json({allowed:true});
 }
 if(action==="success"){
  await db.prepare("DELETE FROM login_attempt_limits WHERE key_hash=?").bind(emailKey).run();
  return json({recorded:true});
 }
 const results=await Promise.all(keys.map(async rule=>{
  const limit=rule.limit;
  await db.prepare(`INSERT INTO login_attempt_limits(key_hash,attempts,window_started_at,locked_until,updated_at)
   VALUES(?,1,?,0,CURRENT_TIMESTAMP)
   ON CONFLICT(key_hash) DO UPDATE SET
    attempts=CASE WHEN excluded.window_started_at-login_attempt_limits.window_started_at>=? THEN 1 ELSE login_attempt_limits.attempts+1 END,
    window_started_at=CASE WHEN excluded.window_started_at-login_attempt_limits.window_started_at>=? THEN excluded.window_started_at ELSE login_attempt_limits.window_started_at END,
    locked_until=CASE WHEN (CASE WHEN excluded.window_started_at-login_attempt_limits.window_started_at>=? THEN 1 ELSE login_attempt_limits.attempts+1 END)>=? THEN excluded.window_started_at+? ELSE login_attempt_limits.locked_until END,
    updated_at=CURRENT_TIMESTAMP`)
   .bind(rule.key,now,windowSeconds,windowSeconds,windowSeconds,limit,lockSeconds).run();
  return db.prepare("SELECT attempts,locked_until FROM login_attempt_limits WHERE key_hash=?").bind(rule.key).first();
 }));
 const locked=results.some(row=>Number(row?.locked_until||0)>now);
 const accountAttempts=Number(results[0]?.attempts||0);
 const retry=Math.max(0,...results.map(row=>Number(row?.locked_until||0)-now));
 return json({recorded:true,locked,retry_after_seconds:retry,attempts:accountAttempts},locked?429:200);
}
