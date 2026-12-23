const PROVIDERS=["youtube","bluesky","mastodon"];
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
function safePublicHttpsUrl(value,maxLength=2048){
 let u;try{u=new URL(String(value||""))}catch{return false}
 const host=u.hostname.toLowerCase(),parts=host.split("."),isIpv4=parts.length===4&&parts.every(part=>part!==""&&Number.isInteger(Number(part))&&Number(part)>=0&&Number(part)<=255);
 return u.protocol==="https:"&&!u.username&&!u.password&&u.href.length<=maxLength&&host.includes(".")&&!isIpv4&&!host.includes(":")&&host!=="localhost"&&!host.endsWith(".localhost")&&!host.endsWith(".local")&&!host.endsWith(".internal");
}
const enc=s=>new TextEncoder().encode(s);
const b64url=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
function constantTimeTextEqual(left,right){
 const a=enc(String(left||"")),b=enc(String(right||""));let diff=a.length^b.length;
 const size=Math.max(a.length,b.length);
 for(let i=0;i<size;i++)diff|=(a[i%Math.max(1,a.length)]||0)^(b[i%Math.max(1,b.length)]||0);
 return diff===0;
}
async function createFirebaseUserIdToken(uid,env){
 const email=String(env.FIREBASE_SERVICE_ACCOUNT_EMAIL||"").trim(),pem=String(env.FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY||"").replace(/\\n/g,"\n");
 if(!email||!pem.includes("BEGIN PRIVATE KEY")||!env.FIREBASE_API_KEY)throw new Error("SCHEDULER_FIREBASE_CREDENTIALS_MISSING");
 const raw=pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
 const der=Uint8Array.from(atob(raw),ch=>ch.charCodeAt(0));
 const key=await crypto.subtle.importKey("pkcs8",der,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
 const now=Math.floor(Date.now()/1000);
 const header=b64url(enc(JSON.stringify({alg:"RS256",typ:"JWT"})));
 const claims=b64url(enc(JSON.stringify({iss:email,sub:email,aud:"https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",iat:now,exp:now+3600,uid:String(uid)})));
 const input=header+"."+claims,signature=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,enc(input));
 const customToken=input+"."+b64url(signature);
 const response=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key="+encodeURIComponent(env.FIREBASE_API_KEY),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:customToken,returnSecureToken:true})});
 const result=await response.json().catch(()=>({}));
 if(!response.ok||!result.idToken)throw new Error("SCHEDULER_FIREBASE_TOKEN_EXCHANGE_FAILED");
 return result.idToken;
}

async function connectedAccountPlan(db,userId){
 for(const [column,definition] of [["plan_key","TEXT NOT NULL DEFAULT 'FREE'"],["plan_tier","TEXT NOT NULL DEFAULT 'FREE'"],["plan_expires_at","TEXT"]]){
  try{await db.prepare("ALTER TABLE users ADD COLUMN "+column+" "+definition).run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}
 }
 await db.prepare("CREATE TABLE IF NOT EXISTS plan_catalog (plan_key TEXT PRIMARY KEY,display_name TEXT NOT NULL,limits_json TEXT NOT NULL DEFAULT '{}',active INTEGER NOT NULL DEFAULT 1,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS reward_social_accounts (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,platform TEXT NOT NULL,handle TEXT NOT NULL,profile_url TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'MANUAL',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,platform))").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS social_bio_verifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,platform TEXT NOT NULL,profile_url TEXT NOT NULL,code_hash TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'STARTED',review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,platform))").run();
 const user=await db.prepare("SELECT plan_key,plan_tier,plan_expires_at FROM users WHERE id=?").bind(userId).first();
 let plan=String(user?.plan_key||user?.plan_tier||"FREE").toUpperCase();
 if(user?.plan_expires_at&&Date.parse(user.plan_expires_at)<=Date.now()){
  plan="FREE";
  await db.prepare("UPDATE users SET plan_key='FREE',plan_tier='FREE',plan_expires_at=NULL WHERE id=?").bind(userId).run();
  await db.prepare("UPDATE user_entitlements SET plan_key='FREE',status='EXPIRED',expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(userId).run().catch(()=>{});
 }
 const defaults={FREE:0,PREMIUM:5,PREMIUM_PLUS:10,ULTIMATE_PREMIUM:25,ULTRA_ULTIMATE_PREMIUM:50,PREMIUM_PLUS_PLUS:0};
 const row=await db.prepare("SELECT limits_json FROM plan_catalog WHERE plan_key=? AND active=1").bind(plan).first();
 let limits={};try{limits=JSON.parse(row?.limits_json||"{}")}catch{}
 const configured=Number(limits.connected_social_accounts);
 const limit=plan==="FREE"?0:(Number.isFinite(configured)&&configured>=0?configured:(defaults[plan]??2));
 const configuredPerPlatform=Number(limits.connected_accounts_per_platform);
 const platform_limit=Number.isFinite(configuredPerPlatform)&&configuredPerPlatform>=0?configuredPerPlatform:(plan==="FREE"?1:(limit===0?0:limit));
 const usage=await db.prepare("SELECT COUNT(*) AS total FROM (SELECT CASE WHEN trim(profile_url)<>'' THEN lower(rtrim(profile_url,'/')) ELSE lower(provider||':'||provider_user_id) END AS profile_key FROM social_accounts WHERE user_id=? UNION SELECT lower(rtrim(profile_url,'/')) AS profile_key FROM reward_social_accounts WHERE user_id=? AND status='VERIFIED' AND trim(profile_url)<>'' UNION SELECT lower(rtrim(profile_url,'/')) AS profile_key FROM social_bio_verifications WHERE user_id=? AND status IN ('STARTED','PENDING') AND trim(profile_url)<>'')").bind(userId,userId,userId).first();
 return {plan_key:plan,limit:Number.isFinite(limit)?limit:0,platform_limit,used:Number(usage?.total||0)};
}
async function checkConnectedAccountSlot(db,userId,profileUrl,platform,existing=false){
 const plan=await connectedAccountPlan(db,userId);
 if(existing)return {...plan,allowed:true};
 const normalized=String(profileUrl||"").trim().replace(/\/+$/,"").toLowerCase();
 if(normalized){
  const duplicate=await db.prepare("SELECT 1 AS found FROM social_accounts WHERE user_id=? AND lower(rtrim(profile_url,'/'))=? UNION SELECT 1 AS found FROM reward_social_accounts WHERE user_id=? AND lower(rtrim(profile_url,'/'))=? UNION SELECT 1 AS found FROM social_bio_verifications WHERE user_id=? AND lower(rtrim(profile_url,'/'))=? LIMIT 1").bind(userId,normalized,userId,normalized,userId,normalized).first();
  if(duplicate)return {...plan,allowed:true,duplicate:true};
 }
 const key=String(platform||"").trim().toLowerCase();
 if(!key)return {...plan,allowed:false};
 const usage=await db.prepare("SELECT COUNT(*) AS total FROM (SELECT id AS account_id FROM social_accounts WHERE user_id=? AND lower(COALESCE(NULLIF(platform,''),provider))=? UNION SELECT id AS account_id FROM reward_social_accounts WHERE user_id=? AND lower(platform)=? AND status='VERIFIED' UNION SELECT id AS account_id FROM social_bio_verifications WHERE user_id=? AND lower(platform)=? AND status IN ('STARTED','PENDING','VERIFIED'))").bind(userId,key,userId,key,userId,key).first();
 const platform_used=Number(usage?.total||0);
 if(plan.limit>0&&plan.used>=plan.limit)return {...plan,platform_used,allowed:false,limit_type:"total"};
 return {...plan,platform_used,allowed:plan.platform_limit===0||platform_used<plan.platform_limit};
}
async function identity(request,env){
 const h=request.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))throw new Error("AUTH_REQUIRED");
 const token=h.slice(7),key=env.FIREBASE_API_KEY,project=env.FIREBASE_PROJECT_ID;if(!key||!project)throw new Error("AUTH_UNAVAILABLE");
 const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key="+encodeURIComponent(key),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken:token})});
 if(!r.ok)throw new Error("INVALID_TOKEN");const d=await r.json(),u=d.users?.[0];if(!u||u.disabled)throw new Error("INVALID_TOKEN");
 let p;try{p=JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")))}catch{throw new Error("INVALID_TOKEN")}
 if(p.aud!==project||p.iss!=="https://securetoken.google.com/"+project||p.sub!==u.localId)throw new Error("INVALID_TOKEN");
 return {id:u.localId,email:(u.email||"").toLowerCase(),emailVerified:u.emailVerified===true,name:u.displayName||""};
}

async function ensureSocialAccountsCompatibility(db){
 const readColumns=async()=>{const r=await db.prepare("PRAGMA table_info(social_accounts)").all();return new Set((r.results||[]).map(c=>c.name));};
 let columns=await readColumns();
 const additions=[
   ["platform","TEXT NOT NULL DEFAULT ''"],
  ["provider","TEXT NOT NULL DEFAULT ''"],
  ["provider_user_id","TEXT NOT NULL DEFAULT ''"],
  ["handle","TEXT NOT NULL DEFAULT ''"],
  ["username","TEXT NOT NULL DEFAULT ''"],
  ["display_name","TEXT NOT NULL DEFAULT ''"],
  ["profile_url","TEXT NOT NULL DEFAULT ''"],
  ["connected_at","TEXT"],
  ["updated_at","TEXT"],
  ["avatar_url","TEXT NOT NULL DEFAULT ''"],
  ["subscriber_count","INTEGER"]
 ];
 for(const [name,definition] of additions){
  if(!columns.has(name)){
   try{await db.prepare("ALTER TABLE social_accounts ADD COLUMN "+name+" "+definition).run();}
   catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
   columns=await readColumns();
  }
 }
 const legacyPlatform=["platform","platform_name","network","social_platform"].find(name=>columns.has(name));
 if(legacyPlatform){
  const mapping="CASE lower(trim("+legacyPlatform+")) WHEN 'youtube' THEN 'youtube' WHEN 'facebook' THEN 'facebook' WHEN 'instagram' THEN 'instagram' WHEN 'twitch' THEN 'twitch' WHEN 'bluesky' THEN 'bluesky' WHEN 'mastodon' THEN 'mastodon' ELSE lower(trim("+legacyPlatform+")) END";
  await db.prepare("UPDATE social_accounts SET provider="+mapping+" WHERE provider IS NULL OR provider=''").run();
 }
 const legacyExternalId=["platform_user_id","external_user_id","social_user_id"].find(name=>columns.has(name));
 if(legacyExternalId) await db.prepare("UPDATE social_accounts SET provider_user_id="+legacyExternalId+" WHERE provider_user_id IS NULL OR provider_user_id=''").run();
 await db.prepare("UPDATE social_accounts SET connected_at=COALESCE(NULLIF(connected_at,''),CURRENT_TIMESTAMP),updated_at=COALESCE(NULLIF(updated_at,''),CURRENT_TIMESTAMP)").run();

 await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_accounts_user ON social_accounts(user_id,connected_at DESC)").run();
}

async function schema(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS social_onboarding_preferences (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,skipped_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS social_policy_acceptances (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,policy_version TEXT NOT NULL,accepted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS social_oauth_states (state TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,provider TEXT NOT NULL,code_verifier TEXT,expires_at INTEGER NOT NULL,instance_url TEXT,client_id TEXT,client_secret_enc TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 const stateInfo=await db.prepare("PRAGMA table_info(social_oauth_states)").all();const stateColumns=new Set((stateInfo.results||[]).map(c=>c.name));
 for(const [name,definition] of [["instance_url","TEXT"],["client_id","TEXT"],["client_secret_enc","TEXT"]])if(!stateColumns.has(name)){try{await db.prepare("ALTER TABLE social_oauth_states ADD COLUMN "+name+" "+definition).run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}}
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_oauth_states_expiry ON social_oauth_states(expires_at)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS social_accounts (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,platform TEXT NOT NULL DEFAULT '',provider TEXT NOT NULL,provider_user_id TEXT NOT NULL,username TEXT NOT NULL DEFAULT '',display_name TEXT NOT NULL DEFAULT '',profile_url TEXT NOT NULL DEFAULT '',connected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(provider,provider_user_id),UNIQUE(user_id,provider,provider_user_id))").run();
 await ensureSocialAccountsCompatibility(db);
 // Additive compatibility migration for older D1 databases where social_accounts predates connected_at.
 const socialAccountColumns=await db.prepare("PRAGMA table_info(social_accounts)").all();
 const socialColumnNames=new Set((socialAccountColumns.results||[]).map(c=>c.name));
 if(!socialColumnNames.has("connected_at")){
  try{await db.prepare("ALTER TABLE social_accounts ADD COLUMN connected_at TEXT").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
  await db.prepare("UPDATE social_accounts SET connected_at=CURRENT_TIMESTAMP WHERE connected_at IS NULL OR connected_at=''").run();
 }
 if(!socialColumnNames.has("updated_at")){
  try{await db.prepare("ALTER TABLE social_accounts ADD COLUMN updated_at TEXT").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
  await db.prepare("UPDATE social_accounts SET updated_at=CURRENT_TIMESTAMP WHERE updated_at IS NULL OR updated_at=''").run();
 }
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_accounts_user ON social_accounts(user_id,connected_at DESC)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS social_oauth_tokens (account_id TEXT PRIMARY KEY REFERENCES social_accounts(id) ON DELETE CASCADE,access_token_enc TEXT NOT NULL,refresh_token_enc TEXT,expires_at INTEGER,scope TEXT NOT NULL DEFAULT '',updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS social_publish_history (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,campaign_id TEXT,provider TEXT NOT NULL,account_id TEXT NOT NULL,account_name TEXT NOT NULL DEFAULT '',published INTEGER NOT NULL DEFAULT 0,post_url TEXT,error TEXT,http_status INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  const historyColumns=await db.prepare("PRAGMA table_info(social_publish_history)").all();
  const historyColumnNames=new Set((historyColumns.results||[]).map(column=>column.name));
  if(!historyColumnNames.has("schedule_id")){try{await db.prepare("ALTER TABLE social_publish_history ADD COLUMN schedule_id TEXT").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}}
  if(!historyColumnNames.has("message")){try{await db.prepare("ALTER TABLE social_publish_history ADD COLUMN message TEXT NOT NULL DEFAULT ''").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}}
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_publish_history_schedule ON social_publish_history(user_id,schedule_id,provider,account_id)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_publish_history_user_created ON social_publish_history(user_id,created_at DESC)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS social_publish_schedules (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,campaign_id TEXT,targets_json TEXT NOT NULL,payload_json TEXT NOT NULL,scheduled_at TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'QUEUED' CHECK(status IN ('QUEUED','CANCELLED','PROCESSING','PUBLISHED','PARTIAL','FAILED')),attempts INTEGER NOT NULL DEFAULT 0,last_error TEXT,finished_at TEXT,lease_until INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  const scheduleInfo=await db.prepare("PRAGMA table_info(social_publish_schedules)").all();
  const scheduleColumns=new Set((scheduleInfo.results||[]).map(column=>column.name));
  for(const [name,definition] of [["attempts","INTEGER NOT NULL DEFAULT 0"],["last_error","TEXT"],["finished_at","TEXT"],["lease_until","INTEGER"]]){
   if(!scheduleColumns.has(name)){try{await db.prepare("ALTER TABLE social_publish_schedules ADD COLUMN "+name+" "+definition).run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}}
  }
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_publish_schedules_due ON social_publish_schedules(status,scheduled_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_publish_schedules_user ON social_publish_schedules(user_id,scheduled_at DESC)").run();
 // Preserve every legacy social account and token. OAuth persistence below uses explicit
 // lookup/update/insert operations and does not require a legacy UNIQUE constraint.
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_accounts_provider_user_lookup ON social_accounts(provider,provider_user_id)").run();

 await db.prepare("CREATE TABLE IF NOT EXISTS social_api_quota_policies (provider TEXT PRIMARY KEY,enabled INTEGER NOT NULL DEFAULT 0,daily_limit INTEGER NOT NULL DEFAULT 0,monthly_limit INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS social_api_quota_usage (provider TEXT NOT NULL,window_type TEXT NOT NULL,window_key TEXT NOT NULL,used_units INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(provider,window_type,window_key))").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS social_api_provider_pauses (provider TEXT PRIMARY KEY,paused_until INTEGER,pause_reason TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS social_api_rate_limit_state (provider TEXT PRIMARY KEY,remaining INTEGER NOT NULL,limit_value INTEGER,reset_at INTEGER,signal TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 for(const p of ["youtube","twitch","bluesky","mastodon"]) await db.prepare("INSERT OR IGNORE INTO social_api_quota_policies(provider,enabled,daily_limit,monthly_limit) VALUES (?,0,0,0)").bind(p).run();
 // Apply the official YouTube daily allocation once only; a later owner pause must never be overridden.
 await db.prepare("CREATE TABLE IF NOT EXISTS social_api_quota_bootstrap (provider TEXT PRIMARY KEY,applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 const ytBootstrap=await db.prepare("INSERT OR IGNORE INTO social_api_quota_bootstrap(provider) VALUES ('youtube')").run();
 if(ytBootstrap.meta?.changes>0) await db.prepare("UPDATE social_api_quota_policies SET enabled=1,daily_limit=10000,monthly_limit=0,updated_at=CURRENT_TIMESTAMP WHERE provider='youtube' AND enabled=0 AND daily_limit=0 AND monthly_limit=0").run();
}
async function cryptoKey(env){const secret=env.SOCIAL_TOKEN_ENCRYPTION_KEY;if(!secret||secret.length<32)throw new Error("SOCIAL_TOKEN_ENCRYPTION_KEY must be configured with at least 32 characters.");const raw=await crypto.subtle.digest("SHA-256",enc(secret));return crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"])}
async function seal(value,env){const iv=crypto.getRandomValues(new Uint8Array(12)),key=await cryptoKey(env),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,enc(value));return b64url(iv)+"."+b64url(cipher)}
function unb64(s){s=s.replace(/-/g,"+").replace(/_/g,"/");return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
async function unseal(value,env){if(!value||!value.includes("."))throw new Error("Stored provider application credentials are unavailable.");const [iv,cipher]=value.split(".");const key=await cryptoKey(env);const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(iv)},key,unb64(cipher));return new TextDecoder().decode(plain)}
async function freshProviderAccessToken(db,env,provider,accountId,row){
 const now=Math.floor(Date.now()/1000),expires=Number(row?.expires_at||0);
 if(!row?.access_token_enc)throw new Error("TOKEN_RECONNECT_REQUIRED: The connected account token is unavailable. Reconnect this account.");
 if(!expires||expires>now+120)return unseal(row.access_token_enc,env);
 if(!["youtube","twitch"].includes(provider)||!row.refresh_token_enc)throw new Error("TOKEN_RECONNECT_REQUIRED: This platform access token has expired. Reconnect the account to continue.");
 const previousRefresh=String(row.refresh_token_enc),refresh=await unseal(previousRefresh,env),cfg=providerConfig(provider,env,"");
 if(!cfg?.id||!cfg?.secret)throw new Error("TOKEN_REFRESH_TEMPORARY: Provider refresh credentials are not configured.");
 const form=new URLSearchParams({grant_type:"refresh_token",refresh_token:refresh,client_id:cfg.id,client_secret:cfg.secret});
 let response;try{response=await fetch(cfg.token,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"},body:form.toString()})}catch{throw new Error("TOKEN_REFRESH_TEMPORARY: Could not reach the provider token service. Try again shortly.");}
 const result=await response.json().catch(()=>({}));
 if(!response.ok||!result.access_token){
  const latest=await db.prepare("SELECT access_token_enc,refresh_token_enc,expires_at FROM social_oauth_tokens WHERE account_id=?").bind(accountId).first();
  if(latest&&latest.refresh_token_enc!==previousRefresh&&Number(latest.expires_at||0)>now+120)return unseal(latest.access_token_enc,env);
  if(response.status===429||response.status>=500)throw new Error("TOKEN_REFRESH_TEMPORARY: Provider token refresh is temporarily unavailable. Try again later.");
  throw new Error("TOKEN_RECONNECT_REQUIRED: Provider rejected the saved refresh token. Reconnect this account.");
 }
 const nextRefresh=String(result.refresh_token||refresh),accessEnc=await seal(String(result.access_token),env),refreshEnc=nextRefresh===refresh?previousRefresh:await seal(nextRefresh,env),expiresAt=now+Math.max(60,Number(result.expires_in)||3600),scope=Array.isArray(result.scope)?result.scope.join(" "):String(result.scope||"");
 const updated=await db.prepare("UPDATE social_oauth_tokens SET access_token_enc=?,refresh_token_enc=?,expires_at=?,scope=CASE WHEN ?='' THEN scope ELSE ? END,updated_at=CURRENT_TIMESTAMP WHERE account_id=? AND refresh_token_enc=?").bind(accessEnc,refreshEnc,expiresAt,scope,scope,accountId,previousRefresh).run();
 if(!(updated.meta?.changes>0)){
  const latest=await db.prepare("SELECT access_token_enc,expires_at FROM social_oauth_tokens WHERE account_id=?").bind(accountId).first();
  if(latest&&Number(latest.expires_at||0)>now+60)return unseal(latest.access_token_enc,env);
  throw new Error("TOKEN_REFRESH_TEMPORARY: Another refresh is in progress. Retry the request shortly.");
 }
 return String(result.access_token);
}


function blueskyJwtExpiry(token){try{const p=JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));return Number.isFinite(p.exp)?p.exp:null}catch{return null}}
async function pauseBlueskyForRateLimit(db,response,activity){
 const now=Math.floor(Date.now()/1000),retry=response.headers.get("Retry-After");let until=null;
 if(retry){const seconds=/^\d+$/.test(retry)?Number(retry):Math.ceil((Date.parse(retry)-Date.now())/1000);if(seconds>0)until=now+Math.min(2592000,seconds);}
 const reason="Bluesky returned HTTP 429 during "+activity+". "+(until?"Requests are paused until the reported Retry-After window ends.":"No safe Retry-After reset was supplied; Bluesky requests remain paused.");
 const result=await db.prepare("UPDATE social_api_provider_pauses SET paused_until=?,pause_reason=?,updated_at=CURRENT_TIMESTAMP WHERE provider='bluesky'").bind(until,reason).run();
 if(!(result.meta?.changes>0))await db.prepare("INSERT INTO social_api_provider_pauses(provider,paused_until,pause_reason,updated_at) VALUES ('bluesky',?,?,CURRENT_TIMESTAMP)").bind(until,reason).run();
 return reason;
}

function providerConfig(p,env,redirect){
 const cfg={
 youtube:{id:env.GOOGLE_CLIENT_ID,secret:env.GOOGLE_CLIENT_SECRET,auth:"https://accounts.google.com/o/oauth2/v2/auth",token:"https://oauth2.googleapis.com/token",scope:"https://www.googleapis.com/auth/youtube.readonly",pkce:true},

 

 }[p];
 const secretRequired=true;return cfg&&cfg.id&&env.SOCIAL_TOKEN_ENCRYPTION_KEY&&env.SOCIAL_TOKEN_ENCRYPTION_KEY.length>=32&&(!secretRequired||cfg.secret)?{...cfg,redirect}:null;
}
async function getProfile(provider,access,env,db,instanceUrl=null){
 let r,d;
 if(provider==="youtube"){r=await providerFetch(db,provider,"https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true",{headers:{Authorization:"Bearer "+access}});d=await r.json();const c=d.items?.[0];if(!r.ok||!c)throw new Error("No YouTube channel was returned for this Google account.");return {id:c.id,name:c.snippet?.title||"YouTube channel",username:c.snippet?.customUrl||c.id,url:"https://www.youtube.com/channel/"+c.id,avatar_url:c.snippet?.thumbnails?.high?.url||c.snippet?.thumbnails?.medium?.url||c.snippet?.thumbnails?.default?.url||"",subscriber_count:c.statistics?.subscriberCount==null?null:Number(c.statistics.subscriberCount)};}
 if(provider==="facebook"){r=await providerFetch(db,provider,"https://graph.facebook.com/v27.0/me?fields=id,name",{headers:{Authorization:"Bearer "+access}},1,"oauth_verification");d=await r.json();if(!r.ok||!d.id)throw new Error(d.error?.message||"Facebook profile could not be read.");return {id:d.id,name:d.name||"Facebook account",username:d.name||d.id,url:"https://www.facebook.com/"+d.id};}
 if(provider==="instagram"){r=await providerFetch(db,provider,"https://graph.facebook.com/v27.0/me/accounts?fields=id,name,instagram_business_account{id,username}",{headers:{Authorization:"Bearer "+access}},1,"oauth_verification");d=await r.json();const page=(d.data||[]).find(x=>x.instagram_business_account?.id);if(!r.ok||!page)throw new Error("No Instagram professional account linked to a Facebook Page was found. Link an Instagram Business or Creator account to a Facebook Page and try again.");const ig=page.instagram_business_account;return {id:ig.id,name:ig.username||"Instagram account",username:ig.username||ig.id,url:ig.username?"https://www.instagram.com/"+ig.username+"/":""};}
 if(provider==="twitch"){r=await providerFetch(db,provider,"https://api.twitch.tv/helix/users",{headers:{Authorization:"Bearer "+access,"Client-Id":env.TWITCH_CLIENT_ID}},1,"oauth_verification");d=await r.json();const u=d.data?.[0];if(!r.ok||!u)throw new Error("Twitch profile could not be read.");return {id:u.id,name:u.display_name||u.login,username:u.login,url:"https://www.twitch.tv/"+u.login,avatar_url:u.profile_image_url||""};}
 if(provider==="mastodon"){if(!instanceUrl)throw new Error("Mastodon server information is missing.");r=await providerFetch(db,provider,instanceUrl+"/api/v1/accounts/verify_credentials",{headers:{Authorization:"Bearer "+access}},1,"oauth_verification");d=await r.json();if(!r.ok||!d.id)throw new Error("Mastodon profile could not be verified on the selected server.");const acct=d.acct||d.username||d.id;return {id:instanceUrl+"#"+d.id,name:d.display_name||acct,username:acct,url:d.url||instanceUrl+"/@"+acct.split("@")[0],avatar_url:d.avatar||""};}
 throw new Error("This social provider is not supported.");
}

function quotaProvider(provider){return provider}
function quotaKeys(provider){const d=new Date(),tz=provider==="youtube"?"America/Los_Angeles":"UTC",parts=new Intl.DateTimeFormat("en-US",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d),v=Object.fromEntries(parts.map(x=>[x.type,x.value]));return {day:v.year+"-"+v.month+"-"+v.day,month:v.year+"-"+v.month}}
function nextPacificMidnight(){const d=new Date(),parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(d),v=Object.fromEntries(parts.map(x=>[x.type,Number(x.value)])),localAsUtc=Date.UTC(v.year,v.month-1,v.day,v.hour,v.minute,v.second),offset=localAsUtc-d.getTime(),nextLocal=Date.UTC(v.year,v.month-1,v.day+1,0,0,0);return Math.floor((nextLocal-offset)/1000)}
async function checkProviderQuota(db,provider){
 const quotaKey=quotaProvider(provider);
 const p=await db.prepare("SELECT enabled,daily_limit,monthly_limit FROM social_api_quota_policies WHERE provider=?").bind(quotaKey).first();
 const signalOnly=["twitch","mastodon"].includes(quotaKey),retryAfterOnly=quotaKey==="bluesky";
 if(!p||Number(p.enabled)!==1||(!signalOnly&&!retryAfterOnly&&(Number(p.daily_limit)<=0||(provider!=="youtube"&&Number(p.monthly_limit)<=0))))return {allowed:false,reason:"Verified free quota policy is not configured. This platform is paused to prevent paid usage."};
 const now=Math.floor(Date.now()/1000),pause=await db.prepare("SELECT paused_until,pause_reason FROM social_api_provider_pauses WHERE provider=?").bind(quotaKey).first();
 if(pause&&(!pause.paused_until||Number(pause.paused_until)>now))return {allowed:false,reason:pause.pause_reason};
 if(!signalOnly&&!retryAfterOnly){
  const keys=quotaKeys(provider);
  for(const [kind,key,limit] of [["daily",keys.day,Number(p.daily_limit)],...(provider==="youtube"?[]:[["monthly",keys.month,Number(p.monthly_limit)]])]){
   const row=await db.prepare("SELECT used_units FROM social_api_quota_usage WHERE provider=? AND window_type=? AND window_key=?").bind(quotaKey,kind,key).first();
   if(Number(row?.used_units||0)>=limit)return {allowed:false,reason:"Free "+kind+" quota exhausted. Platform will resume when the quota window resets."};
  }
 }
 return {allowed:true};
}
async function providerFetch(db,provider,url,options,quotaUnits=1,purpose="publishing"){
 if(provider==="facebook"||provider==="instagram")throw new Error("Facebook and Instagram integrations have been retired from Air Snatcher.");
 const quotaKey=quotaProvider(provider),dynamic=["twitch","mastodon"].includes(quotaKey),retryAfterOnly=quotaKey==="bluesky",oauthVerification=purpose==="oauth_verification";
 if(!Number.isInteger(quotaUnits)||quotaUnits<0||(provider!=="youtube"&&quotaUnits!==1))throw new Error("Invalid provider quota reservation.");
 const p=await db.prepare("SELECT enabled,daily_limit,monthly_limit FROM social_api_quota_policies WHERE provider=?").bind(quotaKey).first();
 if(!p||(Number(p.enabled)!==1&&!(oauthVerification&&dynamic)))throw new Error("FREE_QUOTA_PAUSED: Provider is disabled until its official rate-limit policy is configured.");
 if(!dynamic&&!retryAfterOnly&&(Number(p.daily_limit)<=0||(provider!=="youtube"&&Number(p.monthly_limit)<=0)))throw new Error("FREE_QUOTA_PAUSED: Verified free quota policy is not configured.");
 const now=Math.floor(Date.now()/1000),pause=await db.prepare("SELECT paused_until,pause_reason FROM social_api_provider_pauses WHERE provider=?").bind(quotaKey).first();
 if(pause&&(!pause.paused_until||Number(pause.paused_until)>now))throw new Error("FREE_QUOTA_PAUSED: "+pause.pause_reason);
 if(pause)await db.prepare("DELETE FROM social_api_provider_pauses WHERE provider=?").bind(quotaKey).run();
 if(dynamic){
  const state=await db.prepare("SELECT remaining,reset_at FROM social_api_rate_limit_state WHERE provider=?").bind(quotaKey).first();
  if(state&&Number(state.remaining)<=0){
   const reset=Number(state.reset_at||0);
   const pauseUntil=reset>now?Math.min(reset,now+2592000):null;
   const pauseReason=reset>now?"Official provider rate limit is exhausted. Requests are paused until the reported reset.":"Official provider rate limit is exhausted and its reset time is unknown. Requests remain paused until a verified reset is available.";
   const pauseUpdate=await db.prepare("UPDATE social_api_provider_pauses SET paused_until=?,pause_reason=?,updated_at=CURRENT_TIMESTAMP WHERE provider=?").bind(pauseUntil,pauseReason,quotaKey).run();
   if(!(pauseUpdate.meta?.changes>0))await db.prepare("INSERT INTO social_api_provider_pauses(provider,paused_until,pause_reason,updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP)").bind(quotaKey,pauseUntil,pauseReason).run();
   if(reset>now)throw new Error("FREE_QUOTA_PAUSED: Official provider rate limit is exhausted until its reported reset.");
   throw new Error("FREE_QUOTA_PAUSED: Rate-limit reset is unknown; provider remains safely paused.");
  }
  if(!state){
   // One conservative discovery request is allowed to obtain the provider's official rate-limit headers.
   const init=await db.prepare("INSERT OR IGNORE INTO social_api_rate_limit_state(provider,remaining,limit_value,reset_at,signal) VALUES (?,0,NULL,NULL,'awaiting_first_official_header')").bind(quotaKey).run();
   if(!(init.meta?.changes>0))throw new Error("FREE_QUOTA_PAUSED: Another request is discovering the official rate-limit signal. Retry after its response.");
  }else{
   const storedReset=Number(state.reset_at||0);
   if(storedReset>0&&storedReset<=now){
    // The confirmed reset window elapsed. Serialize one verification request for fresh official headers.
    const probe=await db.prepare("UPDATE social_api_rate_limit_state SET remaining=0,reset_at=NULL,signal='awaiting_post_reset_verification',updated_at=CURRENT_TIMESTAMP WHERE provider=? AND remaining>0 AND reset_at<=?").bind(quotaKey,now).run();
    if(!(probe.meta?.changes>0))throw new Error("FREE_QUOTA_PAUSED: Provider reset verification is already in progress or unavailable.");
   }else{
    const reserved=await db.prepare("UPDATE social_api_rate_limit_state SET remaining=remaining-1,updated_at=CURRENT_TIMESTAMP WHERE provider=? AND remaining>0 AND (reset_at IS NULL OR reset_at>?)").bind(quotaKey,now).run();
    if(!(reserved.meta?.changes>0))throw new Error("FREE_QUOTA_PAUSED: Provider rate-limit budget is exhausted or its reset is unconfirmed.");
   }
  }
 }else if(!retryAfterOnly){
  const keys=quotaKeys(provider);
  for(const [kind,key,limit] of [["daily",keys.day,Number(p.daily_limit)],...(provider==="youtube"?[]:[["monthly",keys.month,Number(p.monthly_limit)]])]){
   await db.prepare("INSERT OR IGNORE INTO social_api_quota_usage(provider,window_type,window_key,used_units) VALUES (?,?,?,0)").bind(quotaKey,kind,key).run();
   const u=await db.prepare("SELECT used_units FROM social_api_quota_usage WHERE provider=? AND window_type=? AND window_key=?").bind(quotaKey,kind,key).first();
   if(Number(u?.used_units||0)+quotaUnits>limit)throw new Error("FREE_QUOTA_PAUSED: YouTube free quota does not have enough units for this operation.");
  }
  for(const [kind,key,limit] of [["daily",keys.day,Number(p.daily_limit)],...(provider==="youtube"?[]:[["monthly",keys.month,Number(p.monthly_limit)]])]){
   const u=await db.prepare("UPDATE social_api_quota_usage SET used_units=used_units+?,updated_at=CURRENT_TIMESTAMP WHERE provider=? AND window_type=? AND window_key=? AND used_units+?<=?").bind(quotaUnits,quotaKey,kind,key,quotaUnits,limit).run();
   if(!(u.meta?.changes>0))throw new Error("FREE_QUOTA_PAUSED: Free quota reached. Requests are paused.");
  }
 }
 let response;
 try{response=await fetch(url,options)}catch(e){
  if(dynamic)await db.prepare("UPDATE social_api_rate_limit_state SET remaining=0,reset_at=NULL,signal='network_error_reset_unknown',updated_at=CURRENT_TIMESTAMP WHERE provider=?").bind(quotaKey).run();
  throw e;
 }
 let pauseUntil=null,pauseReason="";
 const retry=response.headers.get("Retry-After");
 if(response.status===429){
  let seconds=retry&&/^[0-9]+$/.test(retry)?Number(retry):retry?Math.ceil((Date.parse(retry)-Date.now())/1000):0;
  if(seconds>0)pauseUntil=now+Math.min(2592000,seconds);
  pauseReason="Provider returned HTTP 429. "+(pauseUntil?"Paused until the confirmed Retry-After window ends.":"Paused because no safe reset time was supplied.");
 }
 const remainingRaw=response.headers.get("Ratelimit-Remaining")??response.headers.get("X-Ratelimit-Remaining");
 const resetRaw=response.headers.get("Ratelimit-Reset")??response.headers.get("X-Ratelimit-Reset");
 const remaining=remainingRaw===null?null:Number(remainingRaw);
 let reset=resetRaw===null?null:Number(resetRaw);
 if(resetRaw&&(!Number.isFinite(reset)||reset<=0)){const parsed=Date.parse(resetRaw);reset=Number.isFinite(parsed)?Math.floor(parsed/1000):null;}
 if(dynamic){
  if(remaining!==null&&Number.isFinite(remaining)&&reset!==null&&Number.isFinite(reset)){
   await db.prepare("UPDATE social_api_rate_limit_state SET remaining=?,limit_value=?,reset_at=?,signal='official_rate_limit_headers',updated_at=CURRENT_TIMESTAMP WHERE provider=?").bind(Math.max(0,Math.floor(remaining)),response.headers.get("Ratelimit-Limit")||response.headers.get("X-RateLimit-Limit")?Number(response.headers.get("Ratelimit-Limit")||response.headers.get("X-RateLimit-Limit")):null,reset,quotaKey).run();
   if(remaining<=0){pauseUntil=reset>now?Math.min(reset,now+2592000):null;pauseReason="Provider rate-limit remaining reached zero. "+(pauseUntil?"Paused until the official reset time.":"Paused because reset time is not confirmed.");}
  }else{
   pauseUntil=null;pauseReason="Provider did not return the official rate-limit remaining/reset headers. Paused fail-closed.";
   await db.prepare("UPDATE social_api_rate_limit_state SET remaining=0,reset_at=NULL,signal='missing_official_rate_limit_headers',updated_at=CURRENT_TIMESTAMP WHERE provider=?").bind(quotaKey).run();
  }
 }
 if(!dynamic&&remaining!==null&&Number.isFinite(remaining)&&remaining<=0){
  if(reset!==null&&Number.isFinite(reset)&&reset>now)pauseUntil=Math.min(reset,now+2592000);
  pauseReason="Provider rate-limit remaining reached zero. "+(pauseUntil?"Paused until the provider reset time.":"Paused because reset time was not confirmed.");
 }
 if(provider==="youtube"&&response.status===403){try{const body=await response.clone().json();const reasons=(body.error?.errors||[]).map(x=>x.reason);if(reasons.includes("quotaExceeded")||reasons.includes("dailyLimitExceeded")){pauseUntil=nextPacificMidnight();pauseReason="YouTube free daily quota exhausted. Paused until the official midnight Pacific Time quota reset.";}else if(reasons.includes("rateLimitExceeded")||reasons.includes("userRateLimitExceeded")){pauseUntil=nextPacificMidnight();pauseReason="YouTube rate limit reached. Paused until the next official midnight Pacific Time quota window.";}}catch{}}
 if(pauseReason){
  const pauseUpdate=await db.prepare("UPDATE social_api_provider_pauses SET paused_until=?,pause_reason=?,updated_at=CURRENT_TIMESTAMP WHERE provider=?").bind(pauseUntil,pauseReason,quotaKey).run();
  if(!(pauseUpdate.meta?.changes>0))await db.prepare("INSERT INTO social_api_provider_pauses(provider,paused_until,pause_reason,updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP)").bind(quotaKey,pauseUntil,pauseReason).run();
  throw new Error("FREE_QUOTA_PAUSED: "+pauseReason);
 }
 return response;
}

export async function onRequest({request,env}){
 const url=new URL(request.url),parts=url.pathname.replace(/^\/api\/social-auth\/?/,"").split("/").filter(Boolean),action=parts[0]||"";
 if(action==="facebook"||action==="instagram"||action==="twitch"||action==="bluesky")return json({error:"This provider action is disabled. Bluesky App Password fallback is disabled until the official OAuth + DPoP flow is configured; Meta and Twitch integrations are retired."},410);
 try{
  if(!env.AIR_SNATCHER_DB)return json({error:"Social account service is unavailable."},503);
  const db=env.AIR_SNATCHER_DB;await schema(db);
  if(action==="callback"&&request.method==="GET"){
   const state=url.searchParams.get("state")||"",code=url.searchParams.get("code")||"",row=await db.prepare("SELECT * FROM social_oauth_states WHERE state=? AND expires_at>?").bind(state,Math.floor(Date.now()/1000)).first();
   if(!row)return Response.redirect(url.origin+"/connect-accounts.html?error=expired",302);
   await db.prepare("DELETE FROM social_oauth_states WHERE state=?").bind(state).run();
   if(row.provider==="facebook"||row.provider==="instagram")return Response.redirect(url.origin+"/connect-accounts.html?error=provider_retired",302);
   let cfg;if(row.provider==="mastodon"){if(!row.instance_url||!row.client_id||!row.client_secret_enc)return Response.redirect(url.origin+"/connect-accounts.html?error=not_configured",302);cfg={id:row.client_id,secret:await unseal(row.client_secret_enc,env),token:row.instance_url+"/oauth/token",redirect:url.origin+"/api/social-auth/callback"};}else{cfg=providerConfig(row.provider,env,url.origin+"/api/social-auth/callback");if(!cfg)return Response.redirect(url.origin+"/connect-accounts.html?error=not_configured",302);}
   if(url.searchParams.get("error"))return Response.redirect(url.origin+"/connect-accounts.html?error=denied",302);
   const form=new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:cfg.redirect,client_id:cfg.id});
   if(cfg.secret)form.set("client_secret",cfg.secret);if(row.code_verifier)form.set("code_verifier",row.code_verifier);
   const headers={"Content-Type":"application/x-www-form-urlencoded"};
   let tr;if(row.provider==="facebook"||row.provider==="instagram"){const tokenUrl=new URL(cfg.token);for(const [k,v] of form)tokenUrl.searchParams.set(k,v);tr=await fetch(tokenUrl.toString(),{method:"GET"});}else if(row.provider==="mastodon"){tr=await fetch(cfg.token,{method:"POST",headers,body:form.toString()});}else{tr=await fetch(cfg.token,{method:"POST",headers,body:form.toString()});}const td=await tr.json().catch(()=>({}));
   if(!tr.ok||!td.access_token)return Response.redirect(url.origin+"/connect-accounts.html?error=token",302);
   if(row.provider==="facebook"||row.provider==="instagram"){
    try{const longUrl=new URL("https://graph.facebook.com/v27.0/oauth/access_token");longUrl.searchParams.set("grant_type","fb_exchange_token");longUrl.searchParams.set("client_id",cfg.id);longUrl.searchParams.set("client_secret",cfg.secret);longUrl.searchParams.set("fb_exchange_token",td.access_token);const longResponse=await fetch(longUrl.toString(),{headers:{Accept:"application/json"}}),longToken=await longResponse.json().catch(()=>({}));if(longResponse.ok&&longToken.access_token){td.access_token=longToken.access_token;td.expires_in=longToken.expires_in||td.expires_in;}}catch{}
   }
   const profile=await getProfile(row.provider,td.access_token,env,db,row.instance_url||null);
   // Older D1 schemas may enforce social_accounts.handle as NOT NULL.
   // Normalize the provider identity before either INSERT or UPDATE so no OAuth
   // provider can persist a null/empty handle.
   const profileId=String(profile?.id||"").trim();
   if(!profileId)throw new Error("The provider did not return a stable account ID. No account was saved.");
   const profileUsername=String(profile?.username||profile?.name||"").trim()||(row.provider+"_"+profileId);
   const profileName=String(profile?.name||profileUsername).trim()||profileUsername;
   const profileUrl=String(profile?.url||"").trim();
   const linkedElsewhere=await db.prepare("SELECT id FROM social_accounts WHERE provider=? AND provider_user_id=? AND user_id<>? LIMIT 1").bind(row.provider,profileId,row.user_id).first();
   if(linkedElsewhere)return Response.redirect(url.origin+"/connect-accounts.html?error=linked_elsewhere",302);
   const existing=await db.prepare("SELECT id,user_id FROM social_accounts WHERE provider=? AND provider_user_id=? AND user_id=? ORDER BY connected_at DESC LIMIT 1").bind(row.provider,profileId,row.user_id).first();
   const slot=await checkConnectedAccountSlot(db,row.user_id,profileUrl,row.provider,!!existing);
   if(!slot.allowed)return Response.redirect(url.origin+"/connect-accounts.html?error=account_limit&used="+slot.used+"&limit="+slot.limit,302);
   const id=existing?.id||crypto.randomUUID();
   if(existing){
    await db.prepare("UPDATE social_accounts SET handle=?,username=?,display_name=?,profile_url=?,avatar_url=?,subscriber_count=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(profileUsername,profileUsername,profileName,profileUrl,String(profile?.avatar_url||""),profile?.subscriber_count??null,id).run();
   }else{
    await db.prepare("INSERT INTO social_accounts (id,user_id,platform,provider,provider_user_id,handle,username,display_name,profile_url,avatar_url,subscriber_count,connected_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)").bind(id,row.user_id,row.provider,row.provider,profileId,profileUsername,profileUsername,profileName,profileUrl,String(profile?.avatar_url||""),profile?.subscriber_count??null).run();
   }
   const accessEnc=await seal(td.access_token,env),refreshEnc=td.refresh_token?await seal(td.refresh_token,env):null,expires=td.expires_in?Math.floor(Date.now()/1000)+Number(td.expires_in):null;
   let tokenScope=Array.isArray(td.scope)?td.scope.join(" "):String(td.scope||"");
   if(row.provider==="facebook"||row.provider==="instagram"){
    try{
     const permissionResponse=await providerFetch(db,row.provider,"https://graph.facebook.com/v27.0/me/permissions",{headers:{Authorization:"Bearer "+td.access_token,Accept:"application/json"}},1,"oauth_verification");
     const permissionData=await permissionResponse.json().catch(()=>({}));
     tokenScope=permissionResponse.ok?(permissionData.data||[]).filter(p=>p.status==="granted").map(p=>String(p.permission||"")).filter(Boolean).join(" "):"";
    }catch(error){if(String(error?.message||"").startsWith("FREE_QUOTA_PAUSED:"))throw error;tokenScope="";}
   }
   const tokenUpdate=await db.prepare("UPDATE social_oauth_tokens SET access_token_enc=?,refresh_token_enc=COALESCE(?,refresh_token_enc),expires_at=?,scope=?,updated_at=CURRENT_TIMESTAMP WHERE account_id=?").bind(accessEnc,refreshEnc,expires,tokenScope,id).run();
   if(!(tokenUpdate.meta?.changes>0))await db.prepare("INSERT INTO social_oauth_tokens (account_id,access_token_enc,refresh_token_enc,expires_at,scope,updated_at) VALUES (?,?,?,?,?,CURRENT_TIMESTAMP)").bind(id,accessEnc,refreshEnc,expires,tokenScope).run();
   return Response.redirect(url.origin+"/connect-accounts.html?connected="+encodeURIComponent(row.provider),302);
  }
  if(action==="scheduler"&&parts[1]==="run"&&request.method==="POST"){
   const configured=String(env.CAMPAIGN_SCHEDULER_SECRET||"");
   const supplied=(request.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
   if(configured.length<32)return json({error:"Campaign scheduler secret is not configured."},503);
   if(!constantTimeTextEqual(supplied,configured))return json({error:"Scheduler authentication failed."},401);
   // Enforce the marketplace chat retention window independently of user traffic.
   await db.prepare("CREATE TABLE IF NOT EXISTS marketplace_chat_messages (id TEXT PRIMARY KEY,application_id TEXT NOT NULL REFERENCES marketplace_applications(id) ON DELETE CASCADE,sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,body TEXT NOT NULL DEFAULT '',attachment_name TEXT NOT NULL DEFAULT '',attachment_mime TEXT NOT NULL DEFAULT '',attachment_size INTEGER NOT NULL DEFAULT 0,attachment_base64 TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("DELETE FROM marketplace_chat_messages WHERE created_at<=datetime('now','-30 days')").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,action_url TEXT NOT NULL DEFAULT '',UNIQUE(user_id,announcement_id))").run();
   try{await db.prepare("ALTER TABLE platform_notifications ADD COLUMN action_url TEXT NOT NULL DEFAULT ''").run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}
   await db.prepare("DELETE FROM platform_notifications WHERE category='MARKETPLACE_CHAT' AND created_at<=datetime('now','-30 days')").run();
   await db.prepare("DELETE FROM platform_announcements WHERE created_by='system:marketplace' AND category='MARKETPLACE_CHAT' AND created_at<=datetime('now','-30 days') AND NOT EXISTS (SELECT 1 FROM platform_notifications n WHERE n.announcement_id=platform_announcements.id)").run();
   if(!env.FIREBASE_SERVICE_ACCOUNT_EMAIL||!env.FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY)return json({error:"Firebase service-account credentials are not configured for scheduled publishing."},503);
   await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS idx_platform_notifications_user_created ON platform_notifications(user_id,created_at DESC)").run();
   const nowSeconds=Math.floor(Date.now()/1000),nowIso=new Date(nowSeconds*1000).toISOString();
   // An expired lease is not automatically republished: a provider may have accepted a post before a timeout.
   await db.prepare("UPDATE social_publish_schedules SET status='FAILED',last_error=COALESCE(last_error,'Scheduler lease expired. Check per-account publishing history before retrying to avoid duplicate posts.'),finished_at=CURRENT_TIMESTAMP,lease_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE status='PROCESSING' AND lease_until<=?").bind(nowSeconds).run();
   // Jobs deferred for a provider pause resume only after the provider's pause has expired or an owner has cleared it.
   const deferred=await db.prepare("SELECT id,targets_json,scheduled_at FROM social_publish_schedules WHERE status='QUEUED' AND last_error LIKE 'Provider quota/rate-limit pause:%' ORDER BY scheduled_at ASC LIMIT 100").all();
   for(const job of deferred.results||[]){
    let targets=[];try{targets=JSON.parse(job.targets_json||"[]")}catch{continue}
    const keys=[...new Set(targets.map(target=>quotaProvider(String(target.provider||""))))].filter(Boolean);
    let blocked=false,nextReset=0,unknownReset=false;
    for(const key of keys){const pause=await db.prepare("SELECT paused_until FROM social_api_provider_pauses WHERE provider=?").bind(key).first();if(pause){const until=Number(pause.paused_until||0);if(!until){blocked=true;unknownReset=true;break;}if(until>nowSeconds){blocked=true;nextReset=Math.max(nextReset,until);}}}
    if(!blocked){
     const resumedAt=new Date((nowSeconds+60)*1000).toISOString();
     const resumed=await db.prepare("UPDATE social_publish_schedules SET scheduled_at=?,last_error=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='QUEUED' AND last_error LIKE 'Provider quota/rate-limit pause:%'").bind(resumedAt,job.id).run();
     if(resumed.meta?.changes>0){
      const announcementId=crypto.randomUUID(),notificationId=crypto.randomUUID(),notificationTitle="Scheduled post resumed",notificationMessage="The provider pause has cleared. Your remaining scheduled account(s) have returned to the publishing queue.";
      await db.batch([
       db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),job.user_id,"SCHEDULED_POST_RESUMED","SCHEDULED_POST",job.id,JSON.stringify({scheduled_at:resumedAt,reason:"Provider reset elapsed or Primary Super Admin verified and cleared the pause."})),
       db.prepare("INSERT INTO platform_announcements (id,title,message,category,created_by,recipient_count) VALUES (?,?,?,'IMPORTANT','system:scheduler',1)").bind(announcementId,notificationTitle,notificationMessage),
       db.prepare("INSERT INTO platform_notifications (id,user_id,announcement_id,title,message,category) VALUES (?,?,?, ?,?,'IMPORTANT')").bind(notificationId,job.user_id,announcementId,notificationTitle,notificationMessage)
      ]);
     }
    }else if(!unknownReset&&nextReset>0&&job.scheduled_at!==new Date(nextReset*1000).toISOString())await db.prepare("UPDATE social_publish_schedules SET scheduled_at=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='QUEUED'").bind(new Date(nextReset*1000).toISOString(),job.id).run();
   }
   const due=await db.prepare("SELECT id,user_id,targets_json,payload_json,scheduled_at,attempts FROM social_publish_schedules WHERE status='QUEUED' AND scheduled_at<=? ORDER BY scheduled_at ASC LIMIT 2").bind(nowIso).all();
   const results=[];
   for(const job of due.results||[]){
    const claim=await db.prepare("UPDATE social_publish_schedules SET status='PROCESSING',attempts=attempts+1,lease_until=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='QUEUED'").bind(Math.floor(Date.now()/1000)+240,job.id).run();
    if(!(claim.meta?.changes>0))continue;
    try{
     const accountUser=await db.prepare("SELECT id,status,role FROM users WHERE id=?").bind(job.user_id).first();
     if(!accountUser||accountUser.status!=="ACTIVE"||accountUser.role!=="USER")throw new Error("The scheduled post owner is no longer an active User account.");
     const idToken=await createFirebaseUserIdToken(job.user_id,env),targets=JSON.parse(job.targets_json||"[]"),payload=JSON.parse(job.payload_json||"{}");
     const form=new FormData();form.set("targets",JSON.stringify(targets));payload.schedule_id=job.id;form.set("payload",JSON.stringify(payload));
     const internalRequest=new Request(new URL("/api/social-auth/campaign/publish-all",url.origin),{method:"POST",headers:{Authorization:"Bearer "+idToken},body:form});
     const publishResponse=await onRequest({request:internalRequest,env});
     const outcome=await publishResponse.json().catch(()=>({error:"Publishing returned an unreadable response."}));
     const total=Number(outcome.total_count||targets.length),success=Number(outcome.success_count||0);
     const limitedProviders=[...new Set((outcome.results||[]).filter(item=>Number(item.status)===429).map(item=>quotaProvider(String(item.provider||""))).filter(Boolean))];
     let confirmedProviderPause=false,pauseUntil=0,pauseReason="";
     // publish-all returns 207 for partial or total failures, so inspect each account result
     // rather than relying on the aggregate HTTP status to detect provider rate limits.
     for(const provider of limitedProviders){
      const pause=await db.prepare("SELECT paused_until,pause_reason FROM social_api_provider_pauses WHERE provider=?").bind(provider).first();
      if(pause){confirmedProviderPause=true;pauseReason=String(pause.pause_reason||"Provider rate limit is active.");if(!pause.paused_until){pauseUntil=0;break;}pauseUntil=Math.max(pauseUntil,Number(pause.paused_until));}
     }
     const status=confirmedProviderPause?"QUEUED":publishResponse.ok&&success===total&&total>0?"PUBLISHED":publishResponse.ok&&success>0?"PARTIAL":"FAILED";
     const errors=(outcome.results||[]).filter(item=>!item.published).map(item=>String(item.error||"Publishing failed.")).slice(0,5).join("; ");
     const safeError=confirmedProviderPause?("Provider quota/rate-limit pause: "+pauseReason+" "+(pauseUntil?"Automatically deferred until the confirmed reset.":"Reset time is unknown; this post remains deferred until recovery is confirmed.")):errors||(!publishResponse.ok?String(outcome.error||"Scheduled publishing failed.").slice(0,1000):null);
     const deferredAt=confirmedProviderPause?(pauseUntil?new Date(pauseUntil*1000).toISOString():"9999-12-31T23:59:59.000Z"):null;
     const successfulKeys=new Set((outcome.results||[]).filter(item=>item.published).map(item=>String(item.provider||"")+":"+String(item.account_id||"")));
     const nextTargets=confirmedProviderPause?targets.filter(target=>!successfulKeys.has(String(target.provider||"")+":"+String(target.account_id||""))):targets;
     const nextPayload={...payload};
     if(confirmedProviderPause&&!Array.isArray(nextPayload.original_targets))nextPayload.original_targets=targets;
     const announcementId=crypto.randomUUID(),notificationId=crypto.randomUUID();
     const notificationTitle=status==="PUBLISHED"?"Scheduled post published":status==="PARTIAL"?"Scheduled post partially published":confirmedProviderPause?"Scheduled post paused by provider limit":"Scheduled post failed";
     const notificationMessage=status==="PUBLISHED"?"Your scheduled post was published successfully to "+success+" account(s).":status==="PARTIAL"?"Your scheduled post was published to "+success+" of "+total+" selected account(s). Review publishing history for account-level results.":confirmedProviderPause?"A provider rate limit paused the remaining "+nextTargets.length+" account(s). "+(pauseUntil?"Automatic retry is deferred until the confirmed reset.":"The reset time is unknown, so the post will remain paused until recovery is confirmed."):"Your scheduled post could not be published. Review publishing history for details.";
     await db.batch([
      db.prepare("UPDATE social_publish_schedules SET status=?,targets_json=?,payload_json=?,last_error=?,scheduled_at=COALESCE(?,scheduled_at),finished_at=CASE WHEN ?='QUEUED' THEN NULL ELSE CURRENT_TIMESTAMP END,lease_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PROCESSING'").bind(status,JSON.stringify(nextTargets),JSON.stringify(nextPayload),safeError,deferredAt,status,job.id),
      db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),job.user_id,status==="PUBLISHED"?"SCHEDULED_POST_PUBLISHED":status==="PARTIAL"?"SCHEDULED_POST_PARTIAL":confirmedProviderPause?"SCHEDULED_POST_DEFERRED":"SCHEDULED_POST_FAILED","SCHEDULED_POST",job.id,JSON.stringify({success_count:success,total_count:total,attempt:Number(job.attempts||0)+1,provider_pause:confirmedProviderPause,confirmed_resume_at:pauseUntil?new Date(pauseUntil*1000).toISOString():null})),
      db.prepare("INSERT INTO platform_announcements (id,title,message,category,created_by,recipient_count) VALUES (?,?,?,'IMPORTANT','system:scheduler',1)").bind(announcementId,notificationTitle,notificationMessage),
      db.prepare("INSERT INTO platform_notifications (id,user_id,announcement_id,title,message,category) VALUES (?,?,?, ?,?,'IMPORTANT')").bind(notificationId,job.user_id,announcementId,notificationTitle,notificationMessage)
     ]);
     results.push({id:job.id,status,success_count:success,total_count:total,deferred:confirmedProviderPause,resume_at:pauseUntil?new Date(pauseUntil*1000).toISOString():null});
    }catch(error){
     const message=String(error?.message||"Scheduled publishing failed.").slice(0,1000);
     const announcementId=crypto.randomUUID(),notificationId=crypto.randomUUID(),notificationTitle="Scheduled post failed",notificationMessage="Your scheduled post could not be completed: "+message.slice(0,500)+" Review publishing history before retrying.";
     await db.batch([
      db.prepare("UPDATE social_publish_schedules SET status='FAILED',last_error=?,finished_at=CURRENT_TIMESTAMP,lease_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PROCESSING'").bind(message,job.id),
      db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),job.user_id,"SCHEDULED_POST_FAILED","SCHEDULED_POST",job.id,JSON.stringify({error:message,attempt:Number(job.attempts||0)+1})),
      db.prepare("INSERT INTO platform_announcements (id,title,message,category,created_by,recipient_count) VALUES (?,?,?,'IMPORTANT','system:scheduler',1)").bind(announcementId,notificationTitle,notificationMessage),
      db.prepare("INSERT INTO platform_notifications (id,user_id,announcement_id,title,message,category) VALUES (?,?,?, ?,?,'IMPORTANT')").bind(notificationId,job.user_id,announcementId,notificationTitle,notificationMessage)
     ]);
     results.push({id:job.id,status:"FAILED",error:message});
    }
   }
   return json({ok:true,processed:results.length,results});
  }
  const who=await identity(request,env);
  if(!who.emailVerified && action!=="policy")return json({error:"Please verify your email address before connecting social accounts or accessing this service.",code:"EMAIL_VERIFICATION_REQUIRED"},403);
  await db.prepare("INSERT OR IGNORE INTO users (id,email,password_hash,display_name,role,status) VALUES (?,?, 'FIREBASE_AUTH',?,'USER','ACTIVE')").bind(who.id,who.email,who.name).run();
  const user=await db.prepare("SELECT id,role,status FROM users WHERE id=?").bind(who.id).first();if(!user||user.status!=="ACTIVE")return json({error:"Account is unavailable."},403);
  const configuredOwnerEmails=[env.SUPER_ADMIN_EMAIL,env.OWNER_EMAIL,"cursedrops@gmail.com"].map(value=>String(value||"").trim().toLowerCase()).filter(Boolean);const configuredOwner=!!who.emailVerified&&configuredOwnerEmails.includes(String(who.email||"").trim().toLowerCase());if(configuredOwner)await db.prepare("INSERT INTO primary_admins (user_id,email,status,updated_at) VALUES (?,? ,'ACTIVE',CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,status='ACTIVE',updated_at=CURRENT_TIMESTAMP").bind(who.id,who.email).run();const owner=configuredOwner?{user_id:who.id}:await db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(who.id).first();
  const staff=await db.prepare("SELECT user_id FROM staff_role_assignments WHERE user_id=? AND status='ACTIVE'").bind(who.id).first();

  if(action==="campaign"&&parts[1]==="library"){
   if((owner||staff||user.role!=="USER")&&!(owner&&request.method==="GET"))return json({error:"Post drafts and templates are available only to standard User accounts."},403);
   await db.prepare("CREATE TABLE IF NOT EXISTS social_post_library (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,kind TEXT NOT NULL CHECK(kind IN ('DRAFT','TEMPLATE')),title TEXT NOT NULL,content_json TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_post_library_user_kind_updated ON social_post_library(user_id,kind,updated_at DESC)").run();
   if(request.method==="GET"){
    const kind=String(url.searchParams.get("kind")||"").toUpperCase();
    const rows=await db.prepare("SELECT id,kind,title,content_json,created_at,updated_at FROM social_post_library WHERE user_id=? AND (?='' OR kind=?) ORDER BY updated_at DESC LIMIT 100").bind(who.id,["DRAFT","TEMPLATE"].includes(kind)?kind:"",["DRAFT","TEMPLATE"].includes(kind)?kind:"").all();
    return json({items:(rows.results||[]).map(row=>({...row,content:(()=>{try{return JSON.parse(row.content_json)}catch{return {}}})()}))});
   }
   if(request.method==="POST"){
    const body=await request.json().catch(()=>null);
    if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"A valid library item is required."},400);
    const kind=String(body.kind||"").toUpperCase(),title=String(body.title||"").trim(),content=body.content;
    if(!["DRAFT","TEMPLATE"].includes(kind))return json({error:"Choose Draft or Template."},400);
    if(title.length<1||title.length>100)return json({error:"Title must be between 1 and 100 characters."},400);
    if(!content||typeof content!=="object"||Array.isArray(content))return json({error:"Post content is required."},400);
    const message=String(content.message||"");if(message.length>2200)return json({error:"Shared post text exceeds 2,200 characters."},400);
    const accountIds=Array.isArray(content.account_ids)?[...new Set(content.account_ids.map(String))]:[];
    if(accountIds.length>20||accountIds.some(id=>!/^[a-f0-9-]{8,80}$/i.test(id)))return json({error:"Invalid selected account list."},400);
    const clean={message,link:String(content.link||"").slice(0,2048),image_url:String(content.image_url||"").slice(0,2048),youtube_title:String(content.youtube_title||"").slice(0,100),youtube_privacy:["public","private","unlisted"].includes(content.youtube_privacy)?content.youtube_privacy:"unlisted",youtube_description:String(content.youtube_description||"").slice(0,5000),platform_overrides:content.platform_overrides&&typeof content.platform_overrides==="object"?content.platform_overrides:{},account_ids:accountIds,targets:Array.isArray(content.targets)?content.targets.slice(0,20).map(target=>({provider:String(target.provider||"").slice(0,30),account_id:String(target.account_id||"").slice(0,80),page_id:String(target.page_id||"").slice(0,120)})):[],account_overrides:content.account_overrides&&typeof content.account_overrides==="object"?content.account_overrides:{},youtube_account_overrides:content.youtube_account_overrides&&typeof content.youtube_account_overrides==="object"?content.youtube_account_overrides:{},campaign_id:String(content.campaign_id||"").slice(0,80)};
    for(const field of ["link","image_url"])if(clean[field]&&!safePublicHttpsUrl(clean[field]))return json({error:"Links and image URLs must use public HTTPS addresses."},400);
    const existing=await db.prepare("SELECT COUNT(*) AS total FROM social_post_library WHERE user_id=? AND kind=?").bind(who.id,kind).first();
    if(Number(existing?.total||0)>=100)return json({error:"You have reached the 100-item limit for "+kind.toLowerCase()+"s. Delete an old item before saving another."},409);
    const id=crypto.randomUUID();
    await db.prepare("INSERT INTO social_post_library (id,user_id,kind,title,content_json) VALUES (?,?,?,?,?)").bind(id,who.id,kind,title,JSON.stringify(clean)).run();
    await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),who.id,kind==="DRAFT"?"PUBLISHING_DRAFT_SAVED":"POST_TEMPLATE_SAVED","SOCIAL_POST_LIBRARY",id,JSON.stringify({kind,title})).run();
    return json({success:true,id,kind,title},201);
   }
   const itemId=parts[2]||"";
   if(!/^[a-f0-9-]{36}$/i.test(itemId))return json({error:"A valid library item ID is required."},400);
   const existing=await db.prepare("SELECT id,kind,title,content_json FROM social_post_library WHERE id=? AND user_id=?").bind(itemId,who.id).first();
   if(!existing)return json({error:"Draft or template not found."},404);
   if(request.method==="DELETE"){
    await db.prepare("DELETE FROM social_post_library WHERE id=? AND user_id=?").bind(itemId,who.id).run();
    await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),"who.id","SOCIAL_POST_LIBRARY_DELETED","SOCIAL_POST_LIBRARY",itemId,JSON.stringify({kind:existing.kind,title:existing.title})).run();
    return json({success:true,deleted:true});
   }
   if(request.method==="PATCH"){
    const body=await request.json().catch(()=>null);if(!body||typeof body!=="object")return json({error:"A valid update is required."},400);
    const title=String(body.title??existing.title).trim(),content=body.content??(()=>{try{return JSON.parse(existing.content_json)}catch{return {}}})();
    if(!title||title.length>100||!content||typeof content!=="object"||Array.isArray(content))return json({error:"A valid title and post content are required."},400);
    const message=String(content.message||"");if(message.length>2200)return json({error:"Shared post text exceeds 2,200 characters."},400);
    for(const field of ["link","image_url"])if(content[field]&&!safePublicHttpsUrl(String(content[field])))return json({error:"Links and image URLs must use public HTTPS addresses."},400);
    await db.prepare("UPDATE social_post_library SET title=?,content_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?").bind(title,JSON.stringify(content),itemId,who.id).run();
    await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),who.id,"SOCIAL_POST_LIBRARY_UPDATED","SOCIAL_POST_LIBRARY",itemId,JSON.stringify({kind:existing.kind,title})).run();
    return json({success:true,id:itemId,title});
   }
   return json({error:"Method not allowed."},405);
  }
  if(action==="campaign"&&parts[1]==="approvals"){
   if((owner||staff||user.role!=="USER")&&!(owner&&request.method==="GET"))return json({error:"Publishing approvals are available only to standard User accounts."},403);
   await db.prepare("CREATE TABLE IF NOT EXISTS social_post_approvals (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,library_id TEXT NOT NULL,title TEXT NOT NULL,content_json TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),reviewer_id TEXT,review_note TEXT NOT NULL DEFAULT '',submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,reviewed_at TEXT)").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_post_approvals_user_submitted ON social_post_approvals(user_id,submitted_at DESC)").run();
   if(request.method==="GET"){
    const rows=await db.prepare("SELECT id,library_id,title,content_json,status,review_note,submitted_at,reviewed_at FROM social_post_approvals WHERE user_id=? ORDER BY submitted_at DESC LIMIT 100").bind(who.id).all();
    return json({approvals:(rows.results||[]).map(row=>({...row,content:(()=>{try{return JSON.parse(row.content_json)}catch{return {}}})()}))});
   }
   if(request.method==="POST"){
    const body=await request.json().catch(()=>null),libraryId=String(body?.library_id||"");
    if(!/^[a-f0-9-]{36}$/i.test(libraryId))return json({error:"Choose a saved draft or template to submit."},400);
    const item=await db.prepare("SELECT id,kind,title,content_json FROM social_post_library WHERE id=? AND user_id=?").bind(libraryId,who.id).first();
    if(!item)return json({error:"Saved post not found."},404);
    const pending=await db.prepare("SELECT id FROM social_post_approvals WHERE library_id=? AND user_id=? AND status='PENDING'").bind(libraryId,who.id).first();
    if(pending)return json({error:"This post already has a pending review request."},409);
    const id=crypto.randomUUID();
    await db.prepare("INSERT INTO social_post_approvals (id,user_id,library_id,title,content_json) VALUES (?,?,?,?,?)").bind(id,who.id,libraryId,item.title,item.content_json).run();
    await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),who.id,"POST_APPROVAL_REQUESTED","SOCIAL_POST_APPROVAL",id,JSON.stringify({library_id:libraryId,title:item.title,kind:item.kind})).run();
    return json({success:true,id,status:"PENDING"},201);
   }
   return json({error:"Method not allowed."},405);
  }
  // Campaign multi-account publisher: fan out only to explicitly selected accounts.
  // Every target is sent through its existing provider endpoint so ownership,
  // campaign status, accepted policy, scopes, and free-quota guards remain authoritative.
  if(action==="campaign"&&parts[1]==="history"&&request.method==="GET"){
    if((owner||staff||user.role!=="USER")&&!(owner&&request.method==="GET"))return json({error:"Publishing history is available only to standard User accounts."},403);
    const rows=await db.prepare("SELECT h.id,h.campaign_id,COALESCE(c.name,'') AS campaign_name,h.provider,h.account_id,h.account_name,h.published,h.post_url,h.error,h.http_status,h.created_at,CASE WHEN h.published=1 THEN 'PUBLISHED' ELSE 'FAILED' END AS status,h.message FROM social_publish_history h LEFT JOIN campaigns c ON c.id=h.campaign_id AND c.owner_id=h.user_id WHERE h.user_id=? ORDER BY h.created_at DESC,h.rowid DESC LIMIT 100").bind(who.id).all();
    await db.prepare("CREATE TABLE IF NOT EXISTS campaign_social_posts (id TEXT PRIMARY KEY,campaign_id TEXT,owner_id TEXT NOT NULL,platform TEXT NOT NULL,account_id TEXT NOT NULL,remote_post_id TEXT NOT NULL,post_url TEXT NOT NULL DEFAULT '',message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PUBLISHED',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    const direct=await db.prepare("SELECT p.id,p.campaign_id,COALESCE(c.name,'') AS campaign_name,p.platform AS provider,p.account_id,COALESCE(a.display_name,a.username,'Connected account') AS account_name,CASE WHEN p.status='PUBLISHED' THEN 1 ELSE 0 END AS published,p.post_url,NULL AS error,NULL AS http_status,p.created_at,p.status,p.message FROM campaign_social_posts p LEFT JOIN campaigns c ON c.id=p.campaign_id AND c.owner_id=p.owner_id LEFT JOIN social_accounts a ON a.id=p.account_id AND a.user_id=p.owner_id WHERE p.owner_id=? ORDER BY p.created_at DESC LIMIT 100").bind(who.id).all();
    const history=[...(rows.results||[]),...(direct.results||[])].sort((a,b)=>String(b.created_at||"").localeCompare(String(a.created_at||""))).slice(0,100);
    return json({history});
   }
   if(action==="campaign"&&parts[1]==="analytics"&&request.method==="GET"){
    if((owner||staff||user.role!=="USER")&&!(owner&&request.method==="GET"))return json({error:"Publishing analytics are available only to standard User accounts."},403);
    await db.prepare("CREATE TABLE IF NOT EXISTS campaign_social_posts (id TEXT PRIMARY KEY,campaign_id TEXT,owner_id TEXT NOT NULL,platform TEXT NOT NULL,account_id TEXT NOT NULL,remote_post_id TEXT NOT NULL,post_url TEXT NOT NULL DEFAULT '',message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PUBLISHED',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    const [historyRows,directRows,scheduleRows]=await Promise.all([
     db.prepare("SELECT h.id,h.campaign_id,COALESCE(c.name,'') AS campaign_name,h.provider,h.account_id,h.account_name,h.published,h.post_url,h.error,h.http_status,h.created_at FROM social_publish_history h LEFT JOIN campaigns c ON c.id=h.campaign_id AND c.owner_id=h.user_id WHERE h.user_id=? ORDER BY h.created_at DESC LIMIT 1000").bind(who.id).all(),
     db.prepare("SELECT p.id,p.campaign_id,COALESCE(c.name,'') AS campaign_name,p.platform AS provider,p.account_id,COALESCE(a.display_name,a.username,'Connected account') AS account_name,p.post_url,CASE WHEN p.status='PUBLISHED' THEN 1 ELSE 0 END AS published,p.created_at,p.status,p.message FROM campaign_social_posts p LEFT JOIN campaigns c ON c.id=p.campaign_id AND c.owner_id=p.owner_id LEFT JOIN social_accounts a ON a.id=p.account_id AND a.user_id=p.owner_id WHERE p.owner_id=? ORDER BY p.created_at DESC LIMIT 1000").bind(who.id).all(),
     db.prepare("SELECT status,last_error,scheduled_at FROM social_publish_schedules WHERE user_id=? ORDER BY created_at DESC LIMIT 500").bind(who.id).all()
    ]);
    const merged=[...(historyRows.results||[]),...(directRows.results||[])],seen=new Set(),items=[];
    for(const row of merged){
     const key=[row.provider,row.account_id,row.post_url||"",row.created_at||""].join("|");
     if(seen.has(key))continue;seen.add(key);
     items.push({...row,published:Number(row.published)===1||row.status==="PUBLISHED"});
    }
    items.sort((a,b)=>String(b.created_at||"").localeCompare(String(a.created_at||"")));
    const now=Date.now(),cutoff=now-30*86400000,completed=items.filter(item=>item.published||item.error||item.status==="FAILED"),published=items.filter(item=>item.published).length,failed=completed.length-published;
    const platformMap=new Map(),accountMap=new Map(),campaignMap=new Map(),dayMap=new Map();
    for(const item of items){
     const provider=String(item.provider||"unknown"),account=String(item.account_name||item.account_id||provider),day=String(item.created_at||"").slice(0,10);
     const p=platformMap.get(provider)||{provider,total:0,published:0,failed:0};p.total++;if(item.published)p.published++;else if(item.error||item.status==="FAILED")p.failed++;platformMap.set(provider,p);
     const accountKey=provider+":"+String(item.account_id||account),a=accountMap.get(accountKey)||{provider,account_id:item.account_id||"",account_name:account,total:0,published:0,failed:0,last_activity:item.created_at||"",last_error:""};a.total++;if(item.published)a.published++;else if(item.error||item.status==="FAILED"){a.failed++;if(!a.last_error)a.last_error=String(item.error||"Publishing failed").slice(0,300);}if(String(item.created_at||"")>String(a.last_activity||""))a.last_activity=item.created_at;accountMap.set(accountKey,a);
     const campaignId=String(item.campaign_id||"unassigned"),campaignName=String(item.campaign_name||"").trim()||"Unassigned campaign",campaign=campaignMap.get(campaignId)||{campaign_id:campaignId==="unassigned"?null:campaignId,campaign_name:campaignName,total:0,published:0,failed:0,last_activity:item.created_at||"",platforms:{}};campaign.total++;if(item.published)campaign.published++;else if(item.error||item.status==="FAILED")campaign.failed++;if(String(item.created_at||"")>String(campaign.last_activity||""))campaign.last_activity=item.created_at;campaign.platforms[provider]=(campaign.platforms[provider]||0)+1;campaignMap.set(campaignId,campaign);
     if(day){const d=dayMap.get(day)||{date:day,published:0,failed:0};if(item.published)d.published++;else if(item.error||item.status==="FAILED")d.failed++;dayMap.set(day,d);}
    }
    const recent=items.filter(item=>{const t=Date.parse(item.created_at||"");return Number.isFinite(t)&&t>=cutoff});
    const recentPublished=recent.filter(item=>item.published).length,recentFailed=recent.filter(item=>!item.published&&(item.error||item.status==="FAILED")).length;
    const scheduleSummary={total:(scheduleRows.results||[]).length,QUEUED:0,PAUSED:0,PROCESSING:0,PUBLISHED:0,PARTIAL:0,FAILED:0,CANCELLED:0};
    for(const row of scheduleRows.results||[]){const paused=String(row.last_error||"").startsWith("Provider quota/rate-limit pause:");const key=paused?"PAUSED":String(row.status||"").toUpperCase();if(Object.prototype.hasOwnProperty.call(scheduleSummary,key))scheduleSummary[key]++;}
    return json({summary:{total_posts:items.length,published,failed,success_rate:completed.length?Math.round(published/completed.length*100):0,last_30_days:{total:recent.length,published:recentPublished,failed:recentFailed}},by_platform:[...platformMap.values()].sort((a,b)=>b.total-a.total),by_account:[...accountMap.values()].sort((a,b)=>b.total-a.total).slice(0,50),by_campaign:[...campaignMap.values()].map(row=>({...row,success_rate:(row.published+row.failed)?Math.round(row.published/(row.published+row.failed)*100):0,platforms:Object.entries(row.platforms).map(([provider,total])=>({provider,total})).sort((a,b)=>b.total-a.total)})).sort((a,b)=>b.total-a.total).slice(0,50),daily:[...dayMap.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-30),schedules:scheduleSummary});
   }
   if(action==="campaign"&&parts[1]==="schedules"&&request.method==="GET"){
    if((owner||staff||user.role!=="USER")&&!(owner&&request.method==="GET"))return json({error:"Scheduled publishing is available only to standard User accounts."},403);
    const rows=await db.prepare("SELECT s.id,s.campaign_id,c.name AS campaign_name,c.start_date AS campaign_start_date,c.end_date AS campaign_end_date,s.targets_json,s.payload_json,s.scheduled_at,s.status,s.attempts,s.last_error,s.finished_at,s.created_at,s.updated_at FROM social_publish_schedules s LEFT JOIN campaigns c ON c.id=s.campaign_id AND c.owner_id=s.user_id WHERE s.user_id=? ORDER BY s.scheduled_at DESC LIMIT 500").bind(who.id).all();
    const history=await db.prepare("SELECT schedule_id,provider,account_id,account_name,published,post_url,error,http_status,created_at FROM social_publish_history WHERE user_id=? AND schedule_id IS NOT NULL ORDER BY created_at DESC LIMIT 500").bind(who.id).all();
    const scheduleIds=new Set((rows.results||[]).map(row=>String(row.id))),bySchedule=new Map();
    for(const item of history.results||[]){
     const id=String(item.schedule_id||"");if(!scheduleIds.has(id))continue;
     if(!bySchedule.has(id))bySchedule.set(id,[]);
     bySchedule.get(id).push(item);
    }
    const schedules=(rows.results||[]).map(row=>({...row,results:bySchedule.get(String(row.id))||[]}));
    return json({schedules});
   }
   if(action==="campaign"&&parts[1]==="schedules"&&parts[2]==="bulk"&&request.method==="POST"){
    if(owner||staff||user.role!=="USER")return json({error:"Bulk schedule management is available only to standard User accounts."},403);
    const body=await request.json().catch(()=>null);
    if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"A valid bulk request is required."},400);
    const operation=String(body.operation||"").toLowerCase(),ids=Array.isArray(body.ids)?[...new Set(body.ids.map(value=>String(value)))]:[];
    if(!["cancel","move","duplicate","edit"].includes(operation))return json({error:"Choose edit, cancel, move, or duplicate."},400);
    if(!ids.length||ids.length>20||ids.some(id=>!/^[a-f0-9-]{36}$/i.test(id)))return json({error:"Select between 1 and 20 valid schedules."},400);
    const marks=ids.map(()=>"?").join(",");
    const selected=await db.prepare("SELECT id,targets_json,payload_json,scheduled_at,status,campaign_id FROM social_publish_schedules WHERE user_id=? AND id IN ("+marks+")").bind(who.id,...ids).all();
    const rows=selected.results||[];
    if(rows.length!==ids.length)return json({error:"One or more selected schedules do not belong to this account or no longer exist. Refresh the calendar."},409);
    if(rows.some(row=>row.status!=="QUEUED"))return json({error:"Bulk actions are limited to queued posts. Refresh and select only queued posts."},409);
    const now=Date.now(),batch=[];
    if(operation==="cancel"){
     for(const row of rows){
      batch.push(db.prepare("UPDATE social_publish_schedules SET status='CANCELLED',updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND status='QUEUED'").bind(row.id,who.id));
      batch.push(db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),who.id,"SCHEDULED_POST_BULK_CANCELLED","SCHEDULED_POST",row.id,JSON.stringify({bulk_count:rows.length})));
     }
     const results=await db.batch(batch);for(let i=0;i<results.length;i+=2)if(!(results[i]?.meta?.changes>0))return json({error:"A selected schedule changed during bulk cancellation. Refresh and review the queue."},409);
     return json({success:true,operation,updated:rows.length});
    }
    if(operation==="edit"){
     const message=String(body.message||"").trim(),link=String(body.link||"").trim(),imageUrl=String(body.image_url||"").trim();
     if(!message||message.length>2200)return json({error:"Enter a common caption of up to 2,200 characters."},400);
     if(link&&!safePublicHttpsUrl(link))return json({error:"Link must be a valid public HTTPS URL."},400);
     if(imageUrl&&!safePublicHttpsUrl(imageUrl))return json({error:"Instagram image must be a public HTTPS URL without credentials or a private/local host."},400);
     for(const row of rows){
      let targets=[],payload={};try{targets=JSON.parse(row.targets_json||"[]")}catch{}try{payload=JSON.parse(row.payload_json||"{}")}catch{}
      if(targets.some(target=>target.provider==="bluesky")&&message.length>300)return json({error:"The caption exceeds Bluesky's 300-character limit for one or more selected posts."},400);
      if(targets.some(target=>target.provider==="mastodon")&&(message.length+(link?link.length+1:0))>500)return json({error:"The caption and link exceed Mastodon's 500-character limit for one or more selected posts."},400);
      if(targets.some(target=>target.provider==="instagram")&&!imageUrl)return json({error:"An Instagram photo URL is required because one or more selected posts target Instagram."},400);
      const overrides=payload.platform_overrides||{},accountOverrides=payload.account_overrides||{};
      for(const [provider,value] of Object.entries(overrides)){
       const max=provider==="bluesky"?300:provider==="mastodon"?500:provider==="instagram"?2200:63206;
       if(String(value||"").length>max||(provider==="bluesky"&&link&&String(value).length+link.length+1>300)||(provider==="mastodon"&&link&&String(value).length+link.length+1>500))return json({error:"Existing platform-specific caption on one selected post would exceed its platform limit after this edit."},400);
      }
      for(const [accountId,value] of Object.entries(accountOverrides)){
       const target=targets.find(item=>String(item.account_id)===String(accountId));if(!target)continue;
       const provider=String(target.provider||""),max=provider==="bluesky"?300:provider==="mastodon"?500:provider==="instagram"?2200:63206;
       if(String(value||"").length>max||(provider==="bluesky"&&link&&String(value).length+link.length+1>300)||(provider==="mastodon"&&link&&String(value).length+link.length+1>500))return json({error:"Existing account-specific caption on one selected post would exceed its platform limit after this edit."},400);
      }
      const updatedPayload={...payload,message,link,image_url:imageUrl};
      batch.push(db.prepare("UPDATE social_publish_schedules SET payload_json=?,last_error=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND status='QUEUED'").bind(JSON.stringify(updatedPayload),row.id,who.id));
      batch.push(db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),who.id,"SCHEDULED_POST_BULK_EDITED","SCHEDULED_POST",row.id,JSON.stringify({bulk_count:rows.length,caption_length:message.length,link_updated:!!link,image_updated:!!imageUrl})));
     }
     const results=await db.batch(batch);for(let i=0;i<results.length;i+=2)if(!(results[i]?.meta?.changes>0))return json({error:"A selected schedule changed during bulk editing. Refresh and review the queue."},409);
     return json({success:true,operation,updated:rows.length});
    }
    const baseMs=Date.parse(String(body.base_time||""));
    if(!Number.isFinite(baseMs)||baseMs<now+5*60*1000||baseMs>now+90*24*60*60*1000)return json({error:"Choose a new base time at least 5 minutes and no more than 90 days ahead."},400);
    const ordered=[...rows].sort((a,b)=>Date.parse(a.scheduled_at)-Date.parse(b.scheduled_at)),firstMs=Date.parse(ordered[0].scheduled_at);
    const planned=ordered.map(row=>({row,stamp:baseMs+(Date.parse(row.scheduled_at)-firstMs)}));
    if(planned.some(item=>!Number.isFinite(item.stamp)||item.stamp<now+5*60*1000||item.stamp>now+90*24*60*60*1000))return json({error:"The full batch must fit between 5 minutes and 90 days from now."},400);
    const campaignIds=[...new Set(planned.map(item=>String(item.row.campaign_id||"")).filter(Boolean))],campaignRows=campaignIds.length?await db.prepare("SELECT id,name,start_date,end_date FROM campaigns WHERE owner_id=? AND id IN ("+campaignIds.map(()=>"?").join(",")+")").bind(who.id,...campaignIds).all():{results:[]},campaignById=new Map((campaignRows.results||[]).map(campaign=>[String(campaign.id),campaign]));
    const outsideCampaignWindow=planned.filter(item=>{const campaign=campaignById.get(String(item.row.campaign_id||""));if(!campaign)return false;let timezone="UTC";try{const payload=JSON.parse(item.row.payload_json||"{}");if(payload.timezone)timezone=String(payload.timezone)}catch{}let day;try{const parts=new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(item.stamp)),part=type=>parts.find(value=>value.type===type)?.value||"";day=part("year")+"-"+part("month")+"-"+part("day")}catch{day=new Date(item.stamp).toISOString().slice(0,10)}return (campaign.start_date&&day<String(campaign.start_date).slice(0,10))||(campaign.end_date&&day>String(campaign.end_date).slice(0,10));}).map(item=>({schedule_id:item.row.id,scheduled_at:new Date(item.stamp).toISOString(),campaign:campaignById.get(String(item.row.campaign_id||""))?.name||"Campaign"}));
    if(outsideCampaignWindow.length&&!body.confirm_deadline_overrun)return json({error:"The bulk move or duplicate would place one or more posts outside their campaign date windows. Review and confirm to continue.",code:"CAMPAIGN_WINDOW_CONFIRMATION_REQUIRED",outside_dates:outsideCampaignWindow},409);
    const queuedCount=await db.prepare("SELECT COUNT(*) AS total FROM social_publish_schedules WHERE user_id=? AND status='QUEUED'").bind(who.id).first();
    if(operation==="duplicate"&&Number(queuedCount?.total||0)+rows.length>30)return json({error:"Duplicating this batch would exceed the 30 queued-post limit."},409);
    const selectedIds=new Set(ids),targetKeys=new Set();
    for(const row of rows){let targets=[];try{targets=JSON.parse(row.targets_json||"[]")}catch{}for(const target of targets)targetKeys.add(String(target.account_id||""));}
    const low=Math.min(...planned.map(item=>item.stamp))-10*60*1000,high=Math.max(...planned.map(item=>item.stamp))+10*60*1000;
    const nearby=await db.prepare("SELECT id,scheduled_at,targets_json FROM social_publish_schedules WHERE user_id=? AND status='QUEUED' AND scheduled_at>=? AND scheduled_at<=?").bind(who.id,new Date(low).toISOString(),new Date(high).toISOString()).all();
    const conflicts=[];
    for(const existing of nearby.results||[]){
     if(operation==="move"&&selectedIds.has(String(existing.id)))continue;
     let targets=[];try{targets=JSON.parse(existing.targets_json||"[]")}catch{}
     if(!targets.some(target=>targetKeys.has(String(target.account_id||""))))continue;
     const stamp=Date.parse(existing.scheduled_at||"");
     if(planned.some(item=>Math.abs(item.stamp-stamp)<10*60*1000))conflicts.push({schedule_id:existing.id,scheduled_at:existing.scheduled_at});
    }
    for(let i=0;i<planned.length;i++)for(let j=i+1;j<planned.length;j++){
     if(Math.abs(planned[i].stamp-planned[j].stamp)<10*60*1000){
      let left=[],right=[];try{left=JSON.parse(planned[i].row.targets_json||"[]")}catch{}try{right=JSON.parse(planned[j].row.targets_json||"[]")}catch{}
      if(left.some(a=>right.some(b=>String(a.account_id)===String(b.account_id))))conflicts.push({schedule_id:planned[j].row.id,scheduled_at:new Date(planned[j].stamp).toISOString()});
     }
    }
    if(conflicts.length&&!body.confirm_conflicts)return json({error:"The new batch overlaps another queued post on one or more selected accounts within 10 minutes.",code:"SCHEDULE_CONFLICT",conflicts},409);
    for(const item of planned){
     const stamp=new Date(item.stamp).toISOString();
     if(operation==="move"){
      batch.push(db.prepare("UPDATE social_publish_schedules SET scheduled_at=?,last_error=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND status='QUEUED'").bind(stamp,item.row.id,who.id));
      batch.push(db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),who.id,"SCHEDULED_POST_BULK_MOVED","SCHEDULED_POST",item.row.id,JSON.stringify({scheduled_at:stamp,bulk_count:rows.length})));
     }else{
      let payload={};try{payload=JSON.parse(item.row.payload_json||"{}")}catch{}
      const copyId=crypto.randomUUID(),copyPayload={...payload,copied_from_schedule_id:item.row.id,recurrence_batch_id:null,recurrence_index:null,recurrence_total:null};
      batch.push(db.prepare("INSERT INTO social_publish_schedules (id,user_id,campaign_id,targets_json,payload_json,scheduled_at,status) VALUES (?,?,?,?,?,?,'QUEUED')").bind(copyId,who.id,item.row.campaign_id||null,item.row.targets_json,JSON.stringify(copyPayload),stamp));
      batch.push(db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),who.id,"SCHEDULED_POST_DUPLICATED","SCHEDULED_POST",copyId,JSON.stringify({copied_from:item.row.id,scheduled_at:stamp})));
     }
    }
    const results=await db.batch(batch);for(let i=0;i<results.length;i+=2)if(!(results[i]?.meta?.changes>0))return json({error:"A selected schedule changed during the bulk operation. Refresh and review the queue."},409);
    return json({success:true,operation,updated:rows.length,created:operation==="duplicate"?rows.length:0,conflicts:conflicts.length});
   }
   if(action==="campaign"&&parts[1]==="schedules"&&request.method==="POST"){
    if(owner||staff||user.role!=="USER")return json({error:"Scheduled publishing is available only to standard User accounts."},403);
    const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();
    if(!accepted)return json({error:"Accept the Air Snatcher policy before scheduling posts."},403);
    const body=await request.json().catch(()=>null);
    if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"A valid JSON request is required."},400);
    const rawTime=String(body.scheduled_at||"");
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(rawTime))return json({error:"Choose a valid date and time with a timezone."},400);
    const scheduledMs=Date.parse(rawTime),now=Date.now();
    if(!Number.isFinite(scheduledMs)||scheduledMs<now+5*60*1000||scheduledMs>now+90*24*60*60*1000)return json({error:"Schedule posts at least 5 minutes ahead and no more than 90 days ahead."},400);
    const timezone=String(body.timezone||"UTC").trim().slice(0,80);
    try{new Intl.DateTimeFormat("en-US",{timeZone:timezone}).format(new Date(scheduledMs));}catch{return json({error:"Choose a valid IANA timezone."},400);}
    const requestedTimes=Array.isArray(body.occurrences)&&body.occurrences.length?body.occurrences:[rawTime];
    if(requestedTimes.length>20)return json({error:"A recurring batch can contain up to 20 scheduled posts."},400);
    const occurrenceTimes=[],occurrenceSet=new Set();
    for(const value of requestedTimes){
     const raw=String(value||"");
     if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(raw))return json({error:"Every recurring date must include a timezone."},400);
     const stamp=Date.parse(raw);if(!Number.isFinite(stamp)||stamp<now+5*60*1000||stamp>now+90*24*60*60*1000)return json({error:"Every recurring post must be 5 minutes to 90 days in the future."},400);
     if(occurrenceSet.has(stamp))return json({error:"Recurring dates must be unique."},400);
     occurrenceSet.add(stamp);occurrenceTimes.push(stamp);
    }
    occurrenceTimes.sort((a,b)=>a-b);
    if(!Array.isArray(body.targets)||body.targets.length<1||body.targets.length>12)return json({error:"Select between 1 and 12 connected accounts."},400);
    if(body.targets.some(target=>String(target?.provider||"").toLowerCase()==="bluesky")){const blueskyPolicy=await db.prepare("SELECT enabled FROM social_api_quota_policies WHERE provider='bluesky'").first();if(Number(blueskyPolicy?.enabled)!==1)return json({error:"Bluesky scheduling is paused by the Primary Super Admin until monitored free access is enabled."},503);}
    const allowed=new Set(["bluesky","mastodon"]),seen=new Set(),targets=[];
    for(const target of body.targets){
     const provider=String(target?.provider||"").toLowerCase(),accountId=String(target?.account_id||""),pageId=String(target?.page_id||"");
     if(!allowed.has(provider)||!accountId||seen.has(provider+":"+accountId))return json({error:"A selected account is unsupported or duplicated. Scheduled posts currently support Bluesky and Mastodon."},400);
     seen.add(provider+":"+accountId);
     const account=await db.prepare("SELECT a.id,a.provider,t.scope,t.refresh_token_enc FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.id=? AND a.user_id=? AND a.provider=?").bind(accountId,who.id,provider).first();
     if(!account)return json({error:"One selected social account is no longer connected to your User account."},409);
     if(provider==="facebook"&&!pageId)return json({error:"Choose a Facebook Page for every selected Facebook account."},400);
     if(provider==="mastodon"&&!String(account.scope||"").split(/[ ,]+/).includes("write:statuses"))return json({error:"Reconnect the Mastodon account with write:statuses permission before scheduling."},403);
     if(provider==="instagram"){const scopes=String(account.scope||"").split(/[ ,]+/).filter(Boolean);if(!scopes.includes("instagram_basic")||!scopes.includes("instagram_content_publish"))return json({error:"Reconnect Instagram and approve instagram_basic plus instagram_content_publish permissions before scheduling."},403);}
     if(provider==="bluesky"&&!account.refresh_token_enc)return json({error:"Reconnect the Bluesky account before scheduling."},403);
     targets.push({provider,account_id:accountId,...(provider==="facebook"?{page_id:pageId}:{})});
    }
    const message=String(body.message||"").trim(),link=String(body.link||"").trim(),imageUrl=String(body.image_url||"").trim(),campaignId=String(body.campaign_id||"");
     const rawOverrides=body.platform_overrides&&typeof body.platform_overrides==="object"&&!Array.isArray(body.platform_overrides)?body.platform_overrides:{};
     const platformOverrides={};for(const provider of ["facebook","instagram","bluesky","mastodon"]){const value=String(rawOverrides[provider]||"").trim();if(value){const max=provider==="facebook"?63206:provider==="bluesky"?300:provider==="mastodon"?500:2200;if(value.length>max)return json({error:provider.toUpperCase()+" override exceeds its "+max+" character limit."},400);platformOverrides[provider]=value;}}
     const rawAccountOverrides=body.account_overrides&&typeof body.account_overrides==="object"&&!Array.isArray(body.account_overrides)?body.account_overrides:{};
     const selectedAccountIds=new Set(targets.map(target=>String(target.account_id||""))),accountOverrides={};
     for(const [accountId,rawValue] of Object.entries(rawAccountOverrides)){if(!selectedAccountIds.has(accountId))continue;const value=String(rawValue||"").trim();if(!value)continue;const target=targets.find(item=>String(item.account_id||"")===accountId),provider=String(target?.provider||"").toLowerCase(),max=provider==="facebook"?63206:provider==="instagram"?2200:provider==="bluesky"?300:provider==="mastodon"?500:0;if(!max)return json({error:"Per-account text customization is not supported for one selected account."},400);if(value.length>max)return json({error:provider.toUpperCase()+" account-specific text exceeds its "+max+" character limit."},400);if(provider==="bluesky"&&link&&value.length+link.length+1>300)return json({error:"Bluesky account text and link must fit within 300 characters."},400);if(provider==="mastodon"&&link&&value.length+link.length+1>500)return json({error:"Mastodon account text and link must fit within 500 characters."},400);accountOverrides[accountId]=value;}
    if(!message||message.length>2200)return json({error:"Enter post text of up to 2,200 characters."},400);
    if(targets.some(t=>t.provider==="bluesky")&&message.length>300)return json({error:"Bluesky posts must be 300 characters or fewer."},400);
    if(targets.some(t=>t.provider==="mastodon")&&(message.length+(link?link.length+1:0))>500)return json({error:"Mastodon posts must be 500 characters or fewer, including the link."},400);
    if(link&&!safePublicHttpsUrl(link))return json({error:"Link must be a valid public HTTPS URL."},400);
    if(imageUrl&&!safePublicHttpsUrl(imageUrl))return json({error:"Instagram image must be a public HTTPS URL without credentials or a private/local host."},400);
    if(targets.some(t=>t.provider==="instagram")&&!imageUrl)return json({error:"Add a public HTTPS Instagram photo URL before scheduling to Instagram."},400);
    if(campaignId){
     const campaign=await db.prepare("SELECT id,channels_json,status,start_date,end_date,name FROM campaigns WHERE id=? AND owner_id=?").bind(campaignId,who.id).first();
     if(!campaign)return json({error:"Campaign not found."},404);
     if(campaign.status!=="ACTIVE")return json({error:"Only active campaigns can have scheduled posts."},409);
     let channels=[];try{channels=JSON.parse(campaign.channels_json||"[]")}catch{}
     const selected=new Set(channels.map(x=>String(x).toLowerCase()));
     if(targets.some(t=>!selected.has(t.provider)))return json({error:"Every scheduled platform must be selected in the linked campaign."},400);
     const campaignLocalDay=stamp=>{const parts=new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(stamp)),part=type=>parts.find(item=>item.type===type)?.value||"";return part("year")+"-"+part("month")+"-"+part("day")};
     const outsideCampaignWindow=occurrenceTimes.map(stamp=>({stamp,day:campaignLocalDay(stamp)})).filter(item=>(campaign.start_date&&item.day<String(campaign.start_date).slice(0,10))||(campaign.end_date&&item.day>String(campaign.end_date).slice(0,10))).map(item=>new Date(item.stamp).toISOString());
     if(outsideCampaignWindow.length&&!body.confirm_deadline_overrun)return json({error:"One or more scheduled posts fall outside this campaign's planned date window. Review the campaign dates and confirm if you still want to continue.",code:"CAMPAIGN_WINDOW_CONFIRMATION_REQUIRED",campaign:{id:campaign.id,name:campaign.name,start_date:campaign.start_date,end_date:campaign.end_date},outside_dates:outsideCampaignWindow},409);
    }
    const pending=await db.prepare("SELECT COUNT(*) AS total FROM social_publish_schedules WHERE user_id=? AND status='QUEUED'").bind(who.id).first();
    if(Number(pending?.total||0)+occurrenceTimes.length>30)return json({error:"This batch would exceed the limit of 30 queued scheduled posts. Reduce the recurrence count or clear queued posts first."},409);
    const targetKeys=targets.map(target=>String(target.account_id));
    const queued=await db.prepare("SELECT id,scheduled_at,targets_json FROM social_publish_schedules WHERE user_id=? AND status='QUEUED' AND scheduled_at>=? AND scheduled_at<=?").bind(who.id,new Date(occurrenceTimes[0]-10*60*1000).toISOString(),new Date(occurrenceTimes[occurrenceTimes.length-1]+10*60*1000).toISOString()).all();
    const conflicts=[];
    for(const row of queued.results||[]){
     let existingTargets=[];try{existingTargets=JSON.parse(row.targets_json||"[]")}catch{}
     if(!existingTargets.some(target=>targetKeys.includes(String(target.account_id))))continue;
     const existingMs=Date.parse(row.scheduled_at||"");
     if(occurrenceTimes.some(stamp=>Math.abs(stamp-existingMs)<10*60*1000))conflicts.push({schedule_id:row.id,scheduled_at:row.scheduled_at});
    }
    if(conflicts.length&&!body.confirm_conflicts)return json({error:"Some selected accounts already have a queued post within 10 minutes of one or more selected times.",code:"SCHEDULE_CONFLICT",conflicts},409);
    const batchId=crypto.randomUUID(),statements=[];
    for(let index=0;index<occurrenceTimes.length;index++){
     const id=crypto.randomUUID(),scheduledAt=new Date(occurrenceTimes[index]).toISOString();
     const payload={message,link,image_url:imageUrl,campaign_id:campaignId||null,platform_overrides:platformOverrides,account_overrides:accountOverrides,timezone,recurrence_batch_id:batchId,recurrence_index:index+1,recurrence_total:occurrenceTimes.length};
     statements.push(db.prepare("INSERT INTO social_publish_schedules (id,user_id,campaign_id,targets_json,payload_json,scheduled_at,status) VALUES (?,?,?,?,?,?,'QUEUED')").bind(id,who.id,campaignId||null,JSON.stringify(targets),JSON.stringify(payload),scheduledAt));
     statements.push(db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),who.id,"SCHEDULED_POST_CREATED","SCHEDULED_POST",id,JSON.stringify({scheduled_at:scheduledAt,target_count:targets.length,providers:[...new Set(targets.map(target=>target.provider))],recurrence_batch_id:batchId,recurrence_index:index+1,recurrence_total:occurrenceTimes.length,timezone})));
    }
    await db.batch(statements);
    return json({success:true,batch_id:batchId,created:occurrenceTimes.length,conflicts:conflicts.length,schedules:occurrenceTimes.map((stamp,index)=>({scheduled_at:new Date(stamp).toISOString(),status:"QUEUED",recurrence_index:index+1,recurrence_total:occurrenceTimes.length}))},201);
   }
   const scheduleId=parts[2]||"";
   if(action==="campaign"&&parts[1]==="schedules"&&parts.length===3&&/^[a-f0-9-]{36}$/i.test(scheduleId)&&request.method==="PUT"){
    if(owner||staff||user.role!=="USER")return json({error:"Scheduled publishing is available only to standard User accounts."},403);
    const existing=await db.prepare("SELECT id,targets_json,campaign_id,payload_json FROM social_publish_schedules WHERE id=? AND user_id=? AND status='QUEUED'").bind(scheduleId,who.id).first();
    if(!existing)return json({error:"Queued schedule not found or it can no longer be edited."},404);
    let body;try{body=await request.json()}catch{return json({error:"Invalid schedule update."},400);}
    const message=String(body.message||"").trim(),link=String(body.link||"").trim(),imageUrl=String(body.image_url||"").trim(),scheduledMs=Date.parse(body.scheduled_at||"");
    let targets=[];try{targets=JSON.parse(existing.targets_json||"[]")}catch{}
    if(!message||message.length>2200)return json({error:"Enter post text of up to 2,200 characters."},400);
    if(targets.some(t=>t.provider==="bluesky")&&message.length>300)return json({error:"Bluesky posts must be 300 characters or fewer."},400);
    if(targets.some(t=>t.provider==="mastodon")&&(message.length+(link?link.length+1:0))>500)return json({error:"Mastodon posts must be 500 characters or fewer, including the link."},400);
    if(link&&!safePublicHttpsUrl(link))return json({error:"Link must be a valid public HTTPS URL."},400);
    if(imageUrl&&!safePublicHttpsUrl(imageUrl))return json({error:"Instagram image must be a public HTTPS URL without credentials or a private/local host."},400);
    if(targets.some(t=>t.provider==="instagram")&&!imageUrl)return json({error:"Add a public HTTPS Instagram photo URL before scheduling to Instagram."},400);
    const now=Date.now();if(!Number.isFinite(scheduledMs)||scheduledMs<now+5*60*1000||scheduledMs>now+90*24*60*60*1000)return json({error:"Choose a new time between 5 minutes and 90 days from now."},400);
    let priorPayload={};try{priorPayload=JSON.parse(existing.payload_json||"{}")}catch{}
    const rawOverrides=body.platform_overrides&&typeof body.platform_overrides==="object"&&!Array.isArray(body.platform_overrides)?body.platform_overrides:(priorPayload.platform_overrides||{});
    const platformOverrides={};for(const provider of ["facebook","instagram","bluesky","mastodon"]){
     const value=String(rawOverrides[provider]||"").trim();if(!value)continue;
     const limit=provider==="bluesky"?300:provider==="mastodon"?500:provider==="instagram"?2200:63206;
     if(value.length>limit)return json({error:provider.toUpperCase()+" caption must be "+limit+" characters or fewer."},400);
     if(provider==="bluesky"&&link&&value.length+1+link.length>300)return json({error:"Bluesky caption and link must fit within 300 characters."},400);
     if(provider==="mastodon"&&link&&value.length+1+link.length>500)return json({error:"Mastodon caption and link must fit within 500 characters."},400);
     platformOverrides[provider]=value;
    }
    const rawAccountOverrides=body.account_overrides&&typeof body.account_overrides==="object"&&!Array.isArray(body.account_overrides)?body.account_overrides:(priorPayload.account_overrides||{});
    const selectedAccountIds=new Set(targets.map(target=>String(target.account_id||""))),accountOverrides={};
    for(const [accountId,rawValue] of Object.entries(rawAccountOverrides)){if(!selectedAccountIds.has(accountId))continue;const value=String(rawValue||"").trim();if(!value)continue;const target=targets.find(item=>String(item.account_id||"")===accountId),provider=String(target?.provider||"").toLowerCase(),max=provider==="facebook"?63206:provider==="instagram"?2200:provider==="bluesky"?300:provider==="mastodon"?500:0;if(!max)return json({error:"Per-account text customization is not supported for one selected account."},400);if(value.length>max)return json({error:provider.toUpperCase()+" account-specific text exceeds its "+max+" character limit."},400);if(provider==="bluesky"&&link&&value.length+link.length+1>300)return json({error:"Bluesky account text and link must fit within 300 characters."},400);if(provider==="mastodon"&&link&&value.length+link.length+1>500)return json({error:"Mastodon account text and link must fit within 500 characters."},400);accountOverrides[accountId]=value;}
    const payload={message,link,image_url:imageUrl,campaign_id:existing.campaign_id||null,platform_overrides:platformOverrides,account_overrides:accountOverrides,...(Array.isArray(priorPayload.original_targets)?{original_targets:priorPayload.original_targets}:{})};
    const updatedAt=new Date(scheduledMs).toISOString();
    const batchResult=await db.batch([
     db.prepare("UPDATE social_publish_schedules SET payload_json=?,scheduled_at=?,last_error=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND status='QUEUED'").bind(JSON.stringify(payload),updatedAt,scheduleId,who.id),
     db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),who.id,"SCHEDULED_POST_UPDATED","SCHEDULED_POST",scheduleId,JSON.stringify({scheduled_at:updatedAt,target_count:targets.length}))
    ]);
    if(!(batchResult[0]?.meta?.changes>0))return json({error:"This schedule changed while you were editing it. Refresh and try again."},409);
    return json({success:true});
   }
   if(action==="campaign"&&parts[1]==="schedules"&&parts.length===3&&/^[a-f0-9-]{36}$/i.test(scheduleId)&&request.method==="DELETE"){
    if(owner||staff||user.role!=="USER")return json({error:"Scheduled publishing is available only to standard User accounts."},403);
    const batchResult=await db.batch([
     db.prepare("UPDATE social_publish_schedules SET status='CANCELLED',updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND status='QUEUED'").bind(scheduleId,who.id),
     db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),who.id,"SCHEDULED_POST_CANCELLED","SCHEDULED_POST",scheduleId,JSON.stringify({}))
    ]);
    if(!(batchResult[0]?.meta?.changes>0))return json({error:"Queued schedule not found or it can no longer be cancelled."},404);
    return json({success:true});
   }
   if(action==="campaign"&&parts[1]==="schedules"&&parts.length===4&&/^[a-f0-9-]{36}$/i.test(scheduleId)&&parts[3]==="retry"&&request.method==="POST"){
    if(owner||staff||user.role!=="USER")return json({error:"Scheduled publishing is available only to standard User accounts."},403);
    const existing=await db.prepare("SELECT id,targets_json,status FROM social_publish_schedules WHERE id=? AND user_id=? AND status IN ('FAILED','PARTIAL')").bind(scheduleId,who.id).first();
    if(!existing)return json({error:"Only failed or partially published schedules can be retried."},409);
    let targets=[];try{targets=JSON.parse(existing.targets_json||"[]")}catch{return json({error:"Saved schedule targets are invalid; create a new schedule instead."},409);}
    const successes=await db.prepare("SELECT provider,account_id FROM social_publish_history WHERE user_id=? AND schedule_id=? AND published=1").bind(who.id,scheduleId).all();
    const completed=new Set((successes.results||[]).map(item=>String(item.provider)+":"+String(item.account_id)));
    const retryTargets=targets.filter(item=>!completed.has(String(item.provider)+":"+String(item.account_id)));
    if(!retryTargets.length)return json({error:"Every target already has a confirmed successful post. No retry is needed."},409);
    const scheduledAt=new Date(Date.now()+5*60*1000).toISOString();
    const batchResult=await db.batch([
     db.prepare("UPDATE social_publish_schedules SET targets_json=?,status='QUEUED',scheduled_at=?,last_error=NULL,finished_at=NULL,lease_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND status IN ('FAILED','PARTIAL')").bind(JSON.stringify(retryTargets),scheduledAt,scheduleId,who.id),
     db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),who.id,"SCHEDULED_POST_RETRY_QUEUED","SCHEDULED_POST",scheduleId,JSON.stringify({retry_target_count:retryTargets.length,scheduled_at:scheduledAt}))
    ]);
    if(!(batchResult[0]?.meta?.changes>0))return json({error:"This schedule changed while retry was being prepared. Refresh and try again."},409);
    return json({success:true,retry_count:retryTargets.length,scheduled_at:scheduledAt,warning:"Only accounts without a confirmed successful result were queued. If a provider accepted a post but its confirmation was lost before history was recorded, a duplicate remains possible."});
   }

   if(action==="campaign"&&parts[1]==="publish-all"&&request.method==="POST"){
   if(owner||staff||user.role!=="USER")return json({error:"Campaign publishing is available only to standard User accounts."},403);
   const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();
   if(!accepted)return json({error:"Accept the Air Snatcher policy before publishing."},403);
   let form;try{form=await request.formData()}catch{return json({error:"Submit campaign publishing data as multipart form data."},400);}
   let targets=[],payload={};
   try{targets=JSON.parse(String(form.get("targets")||"[]"));payload=JSON.parse(String(form.get("payload")||"{}"));}catch{return json({error:"Campaign targets or publishing content are invalid."},400);}
   if(!Array.isArray(targets)||!targets.length||targets.length>12)return json({error:"Select between 1 and 12 connected social accounts."},400);
   if(!payload||typeof payload!=="object"||Array.isArray(payload))return json({error:"Publishing content is invalid."},400);
   const allowed=new Set(["youtube","bluesky","mastodon"]);
   const seen=new Set(),results=[];
   for(const target of targets){
    const provider=String(target?.provider||"").toLowerCase(),accountId=String(target?.account_id||"");
    if(!allowed.has(provider)||!accountId||seen.has(provider+":"+accountId)){
     results.push({provider:provider||"unknown",account_id:accountId||null,published:false,error:"Unsupported or duplicate publishing target."});continue;
    }
    seen.add(provider+":"+accountId);
    try{
     let body,headers={Authorization:request.headers.get("Authorization")||""};
     const accountOverrides=payload.account_overrides&&typeof payload.account_overrides==="object"&&!Array.isArray(payload.account_overrides)?payload.account_overrides:{};
     const platformOverrides=payload.platform_overrides&&typeof payload.platform_overrides==="object"&&!Array.isArray(payload.platform_overrides)?payload.platform_overrides:{};
     const override=String(accountOverrides[accountId]||"").trim()||String(platformOverrides[provider]||"").trim();
     if(provider!=="youtube"&&override){
      const limit=provider==="facebook"?63206:provider==="instagram"?2200:provider==="bluesky"?300:500;
      if(override.length>limit)throw new Error(provider.toUpperCase()+" text exceeds its "+limit+" character limit.");
      const link=String(payload.link||"");
      if(provider==="bluesky"&&override.length+(link?link.length+1:0)>300)throw new Error("Bluesky text and link must fit within 300 characters.");
      if(provider==="mastodon"&&override.length+(link?link.length+1:0)>500)throw new Error("Mastodon text and link must fit within 500 characters.");
     }
     if(provider==="youtube"){
      body=new FormData();
      for(const [key,value] of Object.entries(payload))if(["title","description","privacy","publish_at","campaign_id"].includes(key)&&value!==undefined&&value!==null)body.set(key,String(value));
      const youtubeOverrides=payload.youtube_account_overrides&&typeof payload.youtube_account_overrides==="object"&&!Array.isArray(payload.youtube_account_overrides)?payload.youtube_account_overrides:{};
      const youtubeOverride=youtubeOverrides[accountId]&&typeof youtubeOverrides[accountId]==="object"?youtubeOverrides[accountId]:{};
      const youtubeTitle=String(youtubeOverride.title||payload.title||"").trim(),youtubeDescription=String(youtubeOverride.description||payload.description||"").trim();
      if(!youtubeTitle||youtubeTitle.length>100)throw new Error("YouTube title must be between 1 and 100 characters.");
      if(youtubeDescription.length>5000)throw new Error("YouTube description must be 5,000 characters or fewer.");
      body.set("title",youtubeTitle);body.set("description",youtubeDescription);
      body.set("account_id",accountId);
      const video=form.get("video");if(video instanceof File&&video.size>0)body.set("video",video,video.name);
     }else{
      const data={...payload,account_id:accountId};
      if(override){if(provider==="instagram")data.caption=override;else data.message=override;}
      delete data.account_overrides;delete data.youtube_account_overrides;
      if(provider==="facebook"&&target.page_id)data.page_id=String(target.page_id);
      body=JSON.stringify(data);headers["Content-Type"]="application/json";
     }
     const endpoint=new URL("/api/social-auth/"+provider+"/publish",url.origin);
     const response=await fetch(endpoint.toString(),{method:"POST",headers,body});
     let result=await response.json().catch(()=>({error:"Provider returned an unreadable response."}));
     let finalStatus=response.status,finalOk=response.ok;
     if(provider==="instagram"&&response.status===202&&result.creation_id){
      const pollBody={account_id:accountId,image_url:String(payload.image_url||""),caption:override||String(payload.message||""),campaign_id:String(payload.campaign_id||""),creation_id:String(result.creation_id)};
      for(let attempt=0;attempt<6&&finalStatus===202;attempt++){
       await new Promise(resolve=>setTimeout(resolve,1500));
       const poll=await fetch(new URL("/api/social-auth/instagram/publish",url.origin).toString(),{method:"POST",headers:{Authorization:request.headers.get("Authorization")||"","Content-Type":"application/json"},body:JSON.stringify(pollBody)});
       result=await poll.json().catch(()=>({error:"Instagram returned an unreadable processing response."}));
       finalStatus=poll.status;finalOk=poll.ok;
       if(!poll.ok||!result.processing)break;
      }
     }
     results.push({provider,account_id:accountId,published:finalOk&&result.published===true,processing:finalOk&&finalStatus===202&&result.processing===true,post_url:result.post_url||null,error:finalOk?(result.processing?(result.message||"Provider is still processing the upload."):null):(result.error||"Publishing failed."),status:finalStatus});
    }catch(error){
     results.push({provider,account_id:accountId,published:false,error:String(error?.message||"Publishing request failed.")});
    }
   }
   let historyCampaignId=null;
    const requestedCampaign=String(payload.campaign_id||"");
    if(/^[a-f0-9-]{36}$/i.test(requestedCampaign)){
     const ownedCampaign=await db.prepare("SELECT id FROM campaigns WHERE id=? AND owner_id=?").bind(requestedCampaign,who.id).first();
     if(ownedCampaign)historyCampaignId=ownedCampaign.id;
    }
    for(const item of results){
     const account=await db.prepare("SELECT display_name,username FROM social_accounts WHERE id=? AND user_id=? AND provider=?").bind(String(item.account_id||""),who.id,String(item.provider||"")).first();
     const accountName=String(account?.display_name||account?.username||"").slice(0,200);
     const scheduleId=String(payload.schedule_id||"");
    const linkedSchedule=/^[a-f0-9-]{36}$/i.test(scheduleId)?await db.prepare("SELECT id FROM social_publish_schedules WHERE id=? AND user_id=? AND status='PROCESSING'").bind(scheduleId,who.id).first():null;
    const accountOverrides=payload.account_overrides&&typeof payload.account_overrides==="object"&&!Array.isArray(payload.account_overrides)?payload.account_overrides:{},platformOverrides=payload.platform_overrides&&typeof payload.platform_overrides==="object"&&!Array.isArray(payload.platform_overrides)?payload.platform_overrides:{},youtubeOverrides=payload.youtube_account_overrides&&typeof payload.youtube_account_overrides==="object"&&!Array.isArray(payload.youtube_account_overrides)?payload.youtube_account_overrides:{},youtubeOverride=youtubeOverrides[String(item.account_id||"")]&&typeof youtubeOverrides[String(item.account_id||"")]==="object"?youtubeOverrides[String(item.account_id||"")]:{},historyMessage=String(item.provider==="youtube"?(String(youtubeOverride.title||payload.title||"")+"\n"+String(youtubeOverride.description||payload.description||"")):(String(accountOverrides[String(item.account_id||"")]||"").trim()||String(platformOverrides[String(item.provider||"")]||"").trim()||String(payload.message||""))).slice(0,6000);
    await db.prepare("INSERT INTO social_publish_history (id,user_id,campaign_id,provider,account_id,account_name,published,post_url,error,http_status,schedule_id,message) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),who.id,historyCampaignId,String(item.provider||"unknown"),String(item.account_id||"").slice(0,100),accountName,item.published?1:0,item.post_url?String(item.post_url).slice(0,2048):null,item.error?String(item.error).slice(0,1000):null,Number.isInteger(item.status)?item.status:null,linkedSchedule?scheduleId:null,historyMessage).run();
    }
    const published=results.filter(x=>x.published).length;
   await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),who.id,"SOCIAL_POST_PUBLISH_ATTEMPTED","SOCIAL_PUBLISH_BATCH",crypto.randomUUID(),JSON.stringify({success_count:published,total_count:results.length,failed_count:results.length-published,providers:[...new Set(results.map(item=>String(item.provider||"unknown")))]})).run();
   return json({published:published===results.length,partial:published>0&&published<results.length,success_count:published,total_count:results.length,results},published===results.length?201:207);
  }

  if(action==="twitch"&&parts[1]==="insights"&&request.method==="GET"){
   if(owner||staff||user.role!=="USER")return json({error:"Twitch channel insights are available only to standard User accounts."},403);
   const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();if(!accepted)return json({error:"Accept the Air Snatcher policy before accessing Twitch insights."},403);
   const accountId=String(url.searchParams.get("account_id")||"");
   if(!accountId)return json({error:"Choose a connected Twitch account."},400);
   const row=await db.prepare("SELECT a.id,a.provider_user_id,a.username,a.display_name,t.access_token_enc,t.refresh_token_enc,t.expires_at FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.id=? AND a.user_id=? AND a.provider='twitch'").bind(accountId,who.id).first();
   if(!row)return json({error:"Connected Twitch account not found."},404);
   const access=await freshProviderAccessToken(db,env,"twitch",row.id,row),channelId=String(row.provider_user_id||"");
   if(!/^\d{1,30}$/.test(channelId))return json({error:"Twitch channel identity is invalid. Reconnect the account and try again."},409);
   const response=await providerFetch(db,"twitch","https://api.twitch.tv/helix/streams?user_id="+encodeURIComponent(channelId),{headers:{Authorization:"Bearer "+access,"Client-Id":env.TWITCH_CLIENT_ID}});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)return json({error:data.message||"Twitch live channel data is unavailable for this account."},502);
   const stream=(data.data||[])[0]||null;
   return json({channel:{id:channelId,username:row.username,display_name:row.display_name},is_live:!!stream,stream:stream?{title:stream.title,game_name:stream.game_name,viewer_count:Number(stream.viewer_count||0),started_at:stream.started_at,language:stream.language,thumbnail_url:stream.thumbnail_url}:null,checked_at:new Date().toISOString(),publishing_supported:false,publishing_reason:"Twitch does not provide a general-purpose API for publishing ordinary channel videos or posts. Stream broadcasting is handled by creator streaming software."});
  }
  if(action==="facebook"&&parts[1]==="pages"&&request.method==="GET"){
   if(owner||staff||user.role!=="USER")return json({error:"Facebook Page access is available only to standard User accounts."},403);
   const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();if(!accepted)return json({error:"Accept the Air Snatcher policy before accessing Facebook Pages."},403);
   const accountId=String(url.searchParams.get("account_id")||"");
   const row=await db.prepare("SELECT a.id,t.access_token_enc,t.refresh_token_enc,t.expires_at FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.id=? AND a.user_id=? AND a.provider='facebook'").bind(accountId,who.id).first();
   if(!row)return json({error:"Connect a Facebook account first."},404);
   const access=await freshProviderAccessToken(db,env,"facebook",row.id,row);
   const response=await providerFetch(db,"facebook","https://graph.facebook.com/v27.0/me/accounts?fields=id,name,category,link,tasks&limit=100",{headers:{Authorization:"Bearer "+access}});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)return json({error:data.error?.message||"Facebook Pages could not be fetched."},502);
   return json({pages:(data.data||[]).map(p=>({id:p.id,name:p.name||"Facebook Page",category:p.category||"",url:p.link||"https://www.facebook.com/"+p.id,tasks:p.tasks||[]})),has_more:!!data.paging?.next});
  }
  if(action==="facebook"&&parts[1]==="insights"&&request.method==="GET"){
   if(owner||staff||user.role!=="USER")return json({error:"Facebook insights are available only to standard User accounts."},403);
   const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();if(!accepted)return json({error:"Accept the Air Snatcher policy before accessing Facebook insights."},403);
   const accountId=String(url.searchParams.get("account_id")||""),pageId=String(url.searchParams.get("page_id")||"");
   if(!accountId||!pageId)return json({error:"Facebook account and Page are required."},400);
   const row=await db.prepare("SELECT a.id,t.access_token_enc,t.refresh_token_enc,t.expires_at FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.id=? AND a.user_id=? AND a.provider='facebook'").bind(accountId,who.id).first();
   if(!row)return json({error:"Facebook account not found."},404);
   const userToken=await freshProviderAccessToken(db,env,"facebook",row.id,row);
   const pagesResponse=await providerFetch(db,"facebook","https://graph.facebook.com/v27.0/me/accounts?fields=id,access_token&limit=100",{headers:{Authorization:"Bearer "+userToken}});
   const pagesData=await pagesResponse.json().catch(()=>({}));
   if(!pagesResponse.ok)return json({error:pagesData.error?.message||"Facebook Page access could not be verified."},502);
   const page=(pagesData.data||[]).find(p=>String(p.id)===pageId);
   if(!page?.access_token)return json({error:"This Page is not managed by the connected Facebook account."},403);
   const metrics="page_impressions,page_post_engagements";
   const response=await providerFetch(db,"facebook","https://graph.facebook.com/v27.0/"+encodeURIComponent(pageId)+"/insights?metric="+metrics+"&period=day",{headers:{Authorization:"Bearer "+page.access_token}});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)return json({error:data.error?.message||"Facebook Page insights are unavailable for this Page or permission set."},502);
   return json({page:{id:pageId},insights:data.data||[]});
  }   if(action==="instagram"&&parts[1]==="publish"&&request.method==="POST"){
    if(owner||staff||user.role!=="USER")return json({error:"Instagram publishing is available only to standard User accounts."},403);
    const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();if(!accepted)return json({error:"Accept the Air Snatcher policy before publishing."},403);
    const body=await request.json().catch(()=>null),accountId=String(body?.account_id||""),imageUrl=String(body?.image_url||"").trim(),caption=String(body?.caption||"").trim(),campaignId=String(body?.campaign_id||""),creationId=String(body?.creation_id||"").trim();
    if(!accountId)return json({error:"Choose a connected Instagram professional account."},400);
    if(!creationId&&!imageUrl)return json({error:"A public HTTPS image URL is required for an Instagram photo post."},400);
    if(caption.length>2200)return json({error:"Instagram captions must be 2,200 characters or fewer."},400);
    if(imageUrl){try{const u=new URL(imageUrl),host=u.hostname.toLowerCase(),parts=host.split("."),isIpv4=parts.length===4&&parts.every(part=>part!==""&&Number.isInteger(Number(part))&&Number(part)>=0&&Number(part)<=255);if(u.protocol!=="https:"||u.username||u.password||u.href.length>2048||!host.includes(".")||isIpv4||host==="localhost"||host.endsWith(".localhost")||host.endsWith(".local")||host.endsWith(".internal"))throw Error()}catch{return json({error:"Image URL must be a public HTTPS URL without credentials or a private/local host."},400)}}
    if(creationId&&!/^\d{5,40}$/.test(creationId))return json({error:"Instagram media container ID is invalid."},400);
    if(campaignId){
     const campaign=await db.prepare("SELECT id,channels_json,status FROM campaigns WHERE id=? AND owner_id=?").bind(campaignId,who.id).first();
     if(!campaign)return json({error:"Campaign not found."},404);
     let channels=[];try{channels=JSON.parse(campaign.channels_json||"[]")}catch{}
     if(!channels.map(x=>String(x).toLowerCase()).includes("instagram"))return json({error:"Instagram is not selected as a channel for this campaign."},400);
     if(campaign.status!=="ACTIVE")return json({error:"Only active campaigns can publish social posts."},409);
    }
    const row=await db.prepare("SELECT a.id,a.provider_user_id,a.username,t.access_token_enc,t.refresh_token_enc,t.expires_at,t.scope FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.id=? AND a.user_id=? AND a.provider='instagram'").bind(accountId,who.id).first();
    if(!row)return json({error:"Connected Instagram account not found. Reconnect the account and try again."},404);
    const scopes=String(row.scope||"").split(/[ ,]+/).filter(Boolean);
    if(!scopes.includes("instagram_basic")||!scopes.includes("instagram_content_publish"))return json({error:"This Instagram connection lacks publishing permissions. Disconnect and reconnect, then approve Instagram publishing access."},403);
    const access=await freshProviderAccessToken(db,env,"instagram",row.id,row),igId=String(row.provider_user_id||"");
    if(!/^\d{5,30}$/.test(igId))return json({error:"The connected Instagram professional account ID is invalid. Reconnect the account."},409);
    if(!creationId){
     const containerForm=new URLSearchParams({image_url:imageUrl,caption});
     const containerResponse=await providerFetch(db,"instagram","https://graph.facebook.com/v27.0/"+encodeURIComponent(igId)+"/media",{method:"POST",headers:{Authorization:"Bearer "+access,"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"},body:containerForm.toString()});
     const container=await containerResponse.json().catch(()=>({}));
     if(!containerResponse.ok||!container.id)return json({error:container.error?.message||"Instagram could not create the photo container. Check that the image is publicly accessible and meets Instagram's media requirements."},502);
     return json({processing:true,creation_id:String(container.id),message:"Instagram is processing the photo. Check its status to publish."},202);
    }
    const statusResponse=await providerFetch(db,"instagram","https://graph.facebook.com/v27.0/"+encodeURIComponent(creationId)+"?fields=id,status_code,status",{headers:{Authorization:"Bearer "+access,Accept:"application/json"}});
    const mediaStatus=await statusResponse.json().catch(()=>({}));
    if(!statusResponse.ok)return json({error:mediaStatus.error?.message||"Instagram media processing status could not be checked."},502);
    if(mediaStatus.status_code==="ERROR"||mediaStatus.status_code==="EXPIRED")return json({error:"Instagram could not process this photo. Create a new post with a valid public image URL."},409);
    if(mediaStatus.status_code!=="FINISHED")return json({processing:true,creation_id:creationId,status:mediaStatus.status_code||"IN_PROGRESS",message:"Instagram is still processing the photo. Check again shortly."},202);
    const publishForm=new URLSearchParams({creation_id:creationId});
    const publishResponse=await providerFetch(db,"instagram","https://graph.facebook.com/v27.0/"+encodeURIComponent(igId)+"/media_publish",{method:"POST",headers:{Authorization:"Bearer "+access,"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"},body:publishForm.toString()});
    const published=await publishResponse.json().catch(()=>({}));
    if(!publishResponse.ok||!published.id)return json({error:published.error?.message||"Instagram did not confirm that the photo was published."},502);
    let permalink="";
    const permalinkResponse=await providerFetch(db,"instagram","https://graph.facebook.com/v27.0/"+encodeURIComponent(String(published.id))+"?fields=id,permalink",{headers:{Authorization:"Bearer "+access,Accept:"application/json"}});
    const permalinkData=await permalinkResponse.json().catch(()=>({}));
    if(permalinkResponse.ok&&permalinkData.permalink){try{const u=new URL(permalinkData.permalink);if(u.protocol==="https:"&&!u.username&&!u.password)permalink=u.toString()}catch{}}
    await db.prepare("CREATE TABLE IF NOT EXISTS campaign_social_posts (id TEXT PRIMARY KEY,campaign_id TEXT,owner_id TEXT NOT NULL,platform TEXT NOT NULL,account_id TEXT NOT NULL,remote_post_id TEXT NOT NULL,post_url TEXT NOT NULL DEFAULT '',message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PUBLISHED',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("INSERT INTO campaign_social_posts(id,campaign_id,owner_id,platform,account_id,remote_post_id,post_url,message,status) VALUES (?,?,?,?,?,?,?,?, 'PUBLISHED')").bind(crypto.randomUUID(),campaignId||null,who.id,"instagram",accountId,String(published.id),permalink,caption).run();
    return json({published:true,post_id:String(published.id),post_url:permalink||null},201);
   }


  if(action==="youtube"&&parts[1]==="scheduled"&&request.method==="GET"){
   return json({videos:[],message:"YouTube publishing and scheduled uploads are disabled under the readonly-only connection policy."});
   if(owner||staff||user.role!=="USER")return json({error:"YouTube scheduled videos are available only to standard User accounts."},403);
   const rows=await db.prepare("SELECT remote_post_id,account_id,post_url,message,created_at FROM campaign_social_posts WHERE owner_id=? AND platform='youtube' AND status='SCHEDULED' ORDER BY created_at DESC LIMIT 100").bind(who.id).all();
   const byAccount=new Map();
   for(const row of rows.results||[]){if(!byAccount.has(row.account_id))byAccount.set(row.account_id,[]);byAccount.get(row.account_id).push(row);}
   const videos=[];
   for(const [accountId,items] of byAccount){
    const account=await db.prepare("SELECT a.id,a.display_name,t.access_token_enc,t.refresh_token_enc,t.expires_at,t.scope FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.id=? AND a.user_id=? AND a.provider='youtube'").bind(accountId,who.id).first();
    if(!account){for(const item of items)videos.push({video_id:item.remote_post_id,title:item.message,post_url:item.post_url,status:"ACCOUNT_DISCONNECTED",publish_at:null});continue;}
    const scopes=String(account.scope||"").split(/[ ,]+/).filter(Boolean);
    if(!scopes.includes("https://www.googleapis.com/auth/youtube.readonly")){for(const item of items)videos.push({video_id:item.remote_post_id,title:item.message,post_url:item.post_url,status:"RECONNECT_REQUIRED",publish_at:null});continue;}
    const ids=items.map(item=>item.remote_post_id).filter(Boolean);
    if(!ids.length)continue;
    try{
     const access=await freshProviderAccessToken(db,env,"youtube",account.id,account),query=new URLSearchParams({part:"snippet,status",id:ids.join(",")});
     const response=await providerFetch(db,"youtube","https://www.googleapis.com/youtube/v3/videos?"+query.toString(),{headers:{Authorization:"Bearer "+access}},1);
     const data=await response.json().catch(()=>({}));
     if(!response.ok)throw new Error(data.error?.message||"YouTube could not return scheduled video status.");
     const found=new Map((data.items||[]).map(video=>[String(video.id),video]));
     for(const item of items){
      const video=found.get(item.remote_post_id);
      if(!video){videos.push({video_id:item.remote_post_id,title:item.message,post_url:item.post_url,status:"NOT_RETURNED_BY_YOUTUBE",publish_at:null});continue;}
      const privacy=String(video.status?.privacyStatus||"unknown"),publishAt=video.status?.publishAt||null;
      const status=privacy==="public"?"PUBLISHED":publishAt?"SCHEDULED":privacy==="private"?"PRIVATE":"PUBLISHED";
      if(status==="PUBLISHED")await db.prepare("UPDATE campaign_social_posts SET status='PUBLISHED' WHERE owner_id=? AND account_id=? AND remote_post_id=? AND platform='youtube' AND status='SCHEDULED'").bind(who.id,accountId,item.remote_post_id).run();
      videos.push({video_id:item.remote_post_id,title:video.snippet?.title||item.message,post_url:item.post_url||("https://www.youtube.com/watch?v="+encodeURIComponent(item.remote_post_id)),status,publish_at:publishAt,privacy_status:privacy,channel:account.display_name||"YouTube"});
     }
    }catch(error){for(const item of items)videos.push({video_id:item.remote_post_id,title:item.message,post_url:item.post_url,status:"STATUS_UNAVAILABLE",publish_at:null,error:String(error?.message||"YouTube status could not be checked.").slice(0,300)});}
   }
   return json({videos,checked_at:new Date().toISOString()});
  }
  if(action==="youtube"&&parts[1]==="publish"&&request.method==="POST"){
   return json({error:"YouTube publishing is disabled. Air Snatcher requests only the free youtube.readonly scope."},403);
   if(owner||staff||user.role!=="USER")return json({error:"YouTube publishing is available only to standard User accounts."},403);
   const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();if(!accepted)return json({error:"Accept the Air Snatcher policy before publishing."},403);
   const form=await request.formData(),accountId=String(form.get("account_id")||""),title=String(form.get("title")||"").trim(),description=String(form.get("description")||"").trim(),privacy=String(form.get("privacy")||"unlisted"),publishAtRaw=String(form.get("publish_at")||"").trim(),campaignId=String(form.get("campaign_id")||""),file=form.get("video");
   if(!accountId||!title||title.length>100||description.length>5000)return json({error:"Choose a YouTube account and enter a title (up to 100 characters) and description (up to 5,000 characters)."},400);
   if(!["private","unlisted","public"].includes(privacy))return json({error:"Choose a valid YouTube privacy setting."},400);
   let publishAt=null;if(publishAtRaw){const parsed=Date.parse(publishAtRaw),now=Date.now();if(!Number.isFinite(parsed)||parsed<=now+60000||parsed>now+366*86400000)return json({error:"Choose a YouTube publish time at least one minute in the future and within one year."},400);if(privacy!=="private")return json({error:"YouTube scheduled videos must be uploaded with Private privacy. YouTube will publish them at the selected time."},400);publishAt=new Date(parsed).toISOString();}
   if(!file||typeof file.arrayBuffer!=="function"||!String(file.type||"").startsWith("video/"))return json({error:"Choose a supported video file."},400);
   if(file.size<1||file.size>50*1024*1024)return json({error:"Video files must be between 1 byte and 50 MB for this upload workspace."},413);
   if(campaignId){
    const campaign=await db.prepare("SELECT id,channels_json,status FROM campaigns WHERE id=? AND owner_id=?").bind(campaignId,who.id).first();
    if(!campaign)return json({error:"Campaign not found."},404);
    let channels=[];try{channels=JSON.parse(campaign.channels_json||"[]")}catch{}
    if(!channels.map(x=>String(x).toLowerCase()).includes("youtube"))return json({error:"YouTube is not selected as a channel for this campaign."},400);
    if(campaign.status!=="ACTIVE")return json({error:"Only active campaigns can publish social posts."},409);
   }
   const row=await db.prepare("SELECT a.id,t.access_token_enc,t.refresh_token_enc,t.expires_at,t.scope FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.id=? AND a.user_id=? AND a.provider='youtube'").bind(accountId,who.id).first();
   if(!row)return json({error:"Connected YouTube account not found."},404);
   const scopes=String(row.scope||"").split(/[ ,]+/).filter(Boolean);
   if(!scopes.includes("https://www.googleapis.com/auth/youtube.upload"))return json({error:"Reconnect YouTube and approve the official youtube.upload permission before publishing."},403);
   const access=await freshProviderAccessToken(db,env,"youtube",row.id,row);
   const metadata={snippet:{title,description,categoryId:"22"},status:{privacyStatus:privacy,...(publishAt?{publishAt}: {})}};
   // YouTube videos.insert has an official 1,600-unit quota cost. Reserve the full cost before upload.
   const initiation=await providerFetch(db,"youtube","https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",{method:"POST",headers:{Authorization:"Bearer "+access,"Content-Type":"application/json","X-Upload-Content-Type":file.type,"X-Upload-Content-Length":String(file.size)},body:JSON.stringify(metadata)},1600);
   const uploadUrl=initiation.headers.get("Location");
   if(!initiation.ok||!uploadUrl)return json({error:"YouTube did not provide a resumable upload session."},502);
   let safeUploadUrl;try{safeUploadUrl=new URL(uploadUrl);if(safeUploadUrl.protocol!=="https:"||safeUploadUrl.origin!=="https://www.googleapis.com")throw Error()}catch{return json({error:"YouTube returned an invalid upload session."},502)}
   const bytes=await file.arrayBuffer();
   const uploaded=await providerFetch(db,"youtube",safeUploadUrl.toString(),{method:"PUT",headers:{Authorization:"Bearer "+access,"Content-Type":file.type},body:bytes},0);
   const result=await uploaded.json().catch(()=>({}));
   if(!uploaded.ok||!result.id)return json({error:result.error?.message||"YouTube did not confirm that the video was uploaded."},502);
   const postUrl="https://www.youtube.com/watch?v="+encodeURIComponent(result.id);
   await db.prepare("CREATE TABLE IF NOT EXISTS campaign_social_posts (id TEXT PRIMARY KEY,campaign_id TEXT,owner_id TEXT NOT NULL,platform TEXT NOT NULL,account_id TEXT NOT NULL,remote_post_id TEXT NOT NULL,post_url TEXT NOT NULL DEFAULT '',message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PUBLISHED',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("INSERT INTO campaign_social_posts(id,campaign_id,owner_id,platform,account_id,remote_post_id,post_url,message,status) VALUES (?,?,?,?,?,?,?,?, ?)").bind(crypto.randomUUID(),campaignId||null,who.id,"youtube",accountId,String(result.id),postUrl,title,publishAt?"SCHEDULED":"PUBLISHED").run();
   return json({published:true,scheduled:!!publishAt,publish_at:publishAt,video_id:String(result.id),post_url:postUrl,privacy_status:publishAt?"private":privacy,message:publishAt?"Video uploaded privately and accepted by YouTube for automatic publication at the selected time.":"Video uploaded successfully."},201);
  }
  if(action==="facebook"&&parts[1]==="publish"&&request.method==="POST"){
   if(owner||staff||user.role!=="USER")return json({error:"Facebook publishing is available only to standard User accounts."},403);
   const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();if(!accepted)return json({error:"Accept the Air Snatcher policy before publishing."},403);
   const body=await request.json().catch(()=>null),accountId=String(body?.account_id||""),pageId=String(body?.page_id||""),message=String(body?.message||"").trim(),link=String(body?.link||"").trim(),campaignId=String(body?.campaign_id||"");
   if(!accountId||!pageId||message.length<1||message.length>63206)return json({error:"Choose a Page and enter a valid post message."},400);
   if(link){try{const u=new URL(link);if(u.protocol!=="https:")throw Error();}catch{return json({error:"Post link must be a valid HTTPS URL."},400)}}
   if(campaignId){
    const campaign=await db.prepare("SELECT id,channels_json,status FROM campaigns WHERE id=? AND owner_id=?").bind(campaignId,who.id).first();
    if(!campaign)return json({error:"Campaign not found."},404);
    let channels=[];try{channels=JSON.parse(campaign.channels_json||"[]")}catch{}
    if(!channels.map(x=>String(x).toLowerCase()).includes("facebook"))return json({error:"Facebook is not selected as a channel for this campaign."},400);
    if(campaign.status!=="ACTIVE")return json({error:"Only active campaigns can publish social posts."},409);
   }
   const row=await db.prepare("SELECT a.id,t.access_token_enc,t.refresh_token_enc,t.expires_at FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.id=? AND a.user_id=? AND a.provider='facebook'").bind(accountId,who.id).first();
   if(!row)return json({error:"Facebook account not found."},404);
   const userToken=await freshProviderAccessToken(db,env,"facebook",row.id,row);
   const pagesResponse=await providerFetch(db,"facebook","https://graph.facebook.com/v27.0/me/accounts?fields=id,access_token&limit=100",{headers:{Authorization:"Bearer "+userToken}});
   const pagesData=await pagesResponse.json().catch(()=>({}));
   if(!pagesResponse.ok)return json({error:pagesData.error?.message||"Facebook Page access could not be verified."},502);
   const page=(pagesData.data||[]).find(p=>String(p.id)===pageId);
   if(!page?.access_token)return json({error:"This Page is not managed by the connected Facebook account."},403);
   const form=new URLSearchParams({message});if(link)form.set("link",link);
   const response=await providerFetch(db,"facebook","https://graph.facebook.com/v27.0/"+encodeURIComponent(pageId)+"/feed",{method:"POST",headers:{"Authorization":"Bearer "+page.access_token,"Content-Type":"application/x-www-form-urlencoded"},body:form.toString()});
   const result=await response.json().catch(()=>({}));
   if(!response.ok||!result.id)return json({error:result.error?.message||"Facebook did not confirm that the post was published."},502);
   await db.prepare("CREATE TABLE IF NOT EXISTS campaign_social_posts (id TEXT PRIMARY KEY,campaign_id TEXT,owner_id TEXT NOT NULL,platform TEXT NOT NULL,account_id TEXT NOT NULL,remote_post_id TEXT NOT NULL,post_url TEXT NOT NULL DEFAULT '',message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PUBLISHED',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   const postUrl="https://www.facebook.com/"+result.id.replace("_","/posts/");
   await db.prepare("INSERT INTO campaign_social_posts(id,campaign_id,owner_id,platform,account_id,remote_post_id,post_url,message,status) VALUES (?,?,?,?,?,?,?,?, 'PUBLISHED')").bind(crypto.randomUUID(),campaignId||null,who.id,"facebook",accountId,result.id,postUrl,message).run();
   return json({published:true,post_id:result.id,post_url:postUrl},201);
  }
  if(action==="skip"&&request.method==="POST"){
   if(owner||staff||user.role!=="USER")return json({error:"Social onboarding is only available for standard User accounts."},403);
   const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();if(!accepted)return json({error:"Please accept the Air Snatcher policy before continuing."},403);
   try{await db.prepare("ALTER TABLE users ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 0").run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}
   await db.prepare("CREATE TABLE IF NOT EXISTS creator_onboarding_status (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,completed_at TEXT,skipped INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.batch([
    db.prepare("INSERT OR IGNORE INTO social_onboarding_preferences (user_id,skipped_at) VALUES (?,CURRENT_TIMESTAMP)").bind(who.id),
    db.prepare("UPDATE users SET onboarding_completed=1 WHERE id=?").bind(who.id),
    db.prepare("INSERT INTO creator_onboarding_status(user_id,completed_at,skipped,updated_at) VALUES (?,CURRENT_TIMESTAMP,1,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET completed_at=COALESCE(completed_at,CURRENT_TIMESTAMP),skipped=1,updated_at=CURRENT_TIMESTAMP").bind(who.id)
   ]);
   return json({success:true,onboarding_skipped:true,onboarding_completed:1});
  }
  if(action==="policy"&&request.method==="POST"){
   const body=await request.json().catch(()=>null);if(body?.version!=="2026-12-16"||body?.accepted!==true)return json({error:"Please accept the current policy to continue."},400);
   const policyUpdate=await db.prepare("UPDATE social_policy_acceptances SET policy_version=?,accepted_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(body.version,who.id).run();
   if(!(policyUpdate.meta?.changes>0))await db.prepare("INSERT INTO social_policy_acceptances (user_id,policy_version,accepted_at) VALUES (?,? ,CURRENT_TIMESTAMP)").bind(who.id,body.version).run();
   return json({accepted:true,version:body.version});
  }
  if(action==="owner-quotas"&&(request.method==="GET"||request.method==="POST")){
   if(!owner)return json({error:"Primary Super Admin access required."},403);
   if(request.method==="POST"){const requested=String((await request.clone().json().catch(()=>null))?.provider||"").toLowerCase();if(requested==="bluesky"||requested==="twitch")return json({error:"This provider is disabled until a supported free OAuth integration is configured. No API requests can be enabled."},409);}
   if(request.method==="POST"){
    const body=await request.json().catch(()=>null),provider=String(body?.provider||"").toLowerCase(),daily=Math.floor(Number(body?.daily_limit)),monthly=Math.floor(Number(body?.monthly_limit)),enabled=body?.enabled===true?1:0;
    if(!["youtube","mastodon"].includes(provider)||!Number.isSafeInteger(daily)||!Number.isSafeInteger(monthly)||daily<0||monthly<0)return json({error:"Enter valid free-quota settings."},400);
    if(provider==="youtube"){
     if(daily>10000||monthly!==0)return json({error:"YouTube is limited to its official 10,000-unit daily allocation; a monthly cap is not applicable."},400);
     if(enabled&&daily===0)return json({error:"Set a positive daily safety cap before enabling YouTube requests."},400);
    }else if(provider==="twitch"||provider==="mastodon"){
     if(daily!==0||monthly!==0)return json({error:"These providers use official response rate-limit signals, not invented daily or monthly caps. Keep both numeric caps at zero."},400);
     if(enabled&&provider!=="mastodon"&&!providerConfig("twitch",env,url.origin+"/api/social-auth/callback"))return json({error:"Provider developer credentials are missing in Cloudflare Worker secrets. Configure the official client ID and secret before enabling monitored access."},409);
     if(enabled&&provider==="meta"&&body?.meta_signal_acknowledged!==true)return json({error:"Meta must remain paused until its official usage headers have been observed and validated."},409);
     if(body?.clear_pause===true){if(body?.reset_verified!==true)return json({error:"Confirm that the provider dashboard or official reset header verifies recovery before clearing this pause."},409);await db.prepare("DELETE FROM social_api_provider_pauses WHERE provider=?").bind(provider).run();await db.prepare("DELETE FROM social_api_rate_limit_state WHERE provider=?").bind(provider).run();}
    }else{
     if(daily!==0||monthly!==0)return json({error:"Bluesky uses provider-reported Retry-After signals, not invented daily or monthly caps. Keep both numeric caps at zero."},400);
     if(body?.clear_pause===true&&body?.reset_verified!==true)return json({error:"Confirm the official Bluesky Retry-After window or provider status before clearing this pause."},409);
    }
    const policyUpdate=await db.prepare("UPDATE social_api_quota_policies SET enabled=?,daily_limit=?,monthly_limit=?,updated_at=CURRENT_TIMESTAMP WHERE provider=?").bind(enabled,daily,monthly,provider).run();
    if(!(policyUpdate.meta?.changes>0))await db.prepare("INSERT INTO social_api_quota_policies(provider,enabled,daily_limit,monthly_limit,updated_at) VALUES (?,?,?,?,CURRENT_TIMESTAMP)").bind(provider,enabled,daily,monthly).run();
    if(body?.clear_pause===true)await db.prepare("DELETE FROM social_api_provider_pauses WHERE provider=?").bind(provider).run();
   }
   const w=quotaKeys(),yt=quotaKeys("youtube"),policies=await db.prepare("SELECT * FROM social_api_quota_policies WHERE provider IN ('youtube','twitch','bluesky','mastodon') ORDER BY provider").all(),usage=await db.prepare("SELECT provider,window_type,window_key,used_units FROM social_api_quota_usage WHERE (provider='youtube' AND window_key IN (?,?)) OR (provider!='youtube' AND window_key IN (?,?))").bind(yt.day,yt.month,w.day,w.month).all(),pauses=await db.prepare("SELECT * FROM social_api_provider_pauses").all(),rateStates=await db.prepare("SELECT provider,remaining,limit_value,reset_at,signal,updated_at FROM social_api_rate_limit_state").all();
   const callback=url.origin+"/api/social-auth/callback",providerConfiguration={youtube:!!providerConfig("youtube",env,callback),twitch:!!providerConfig("twitch",env,callback),mastodon:true,bluesky:!!env.SOCIAL_TOKEN_ENCRYPTION_KEY&&env.SOCIAL_TOKEN_ENCRYPTION_KEY.length>=32};
   return json({policies:policies.results||[],usage:usage.results||[],pauses:pauses.results||[],rate_states:rateStates.results||[],provider_configuration:providerConfiguration,windows:w});
  }
  if(action==="quota-status"&&request.method==="GET"){
   const w=quotaKeys(),yt=quotaKeys("youtube"),policies=await db.prepare("SELECT provider,enabled,daily_limit,monthly_limit FROM social_api_quota_policies WHERE provider IN ('youtube','meta','twitch','bluesky','mastodon')").all(),usage=await db.prepare("SELECT provider,window_type,window_key,used_units FROM social_api_quota_usage WHERE (provider='youtube' AND window_key IN (?,?)) OR (provider!='youtube' AND window_key IN (?,?))").bind(yt.day,yt.month,w.day,w.month).all(),pauses=await db.prepare("SELECT provider,paused_until,pause_reason FROM social_api_provider_pauses").all();
   return json({policies:policies.results||[],usage:usage.results||[],pauses:pauses.results||[],windows:w});
  }
  if(action==="status"&&request.method==="GET"){
   const skipped=await db.prepare("SELECT user_id FROM social_onboarding_preferences WHERE user_id=?").bind(who.id).first();
   const policy=await db.prepare("SELECT policy_version,accepted_at FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();
   const rows=await db.prepare("SELECT a.id,CASE lower(replace(replace(a.provider,'_',''),'-','')) WHEN 'google' THEN 'youtube' WHEN 'googleoauth' THEN 'youtube' WHEN 'youtubeoauth' THEN 'youtube' ELSE lower(a.provider) END AS provider,a.username,a.display_name,a.profile_url,a.avatar_url,a.subscriber_count,a.connected_at,t.scope,t.expires_at,CASE WHEN t.refresh_token_enc IS NOT NULL THEN 1 ELSE 0 END AS has_refresh_token FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.user_id=? AND lower(replace(replace(a.provider,'_',''),'-','')) IN ('youtube','google','googleoauth','youtubeoauth','mastodon') ORDER BY a.connected_at").bind(who.id).all();
   const quotaPolicies=await db.prepare("SELECT provider,enabled,daily_limit,monthly_limit FROM social_api_quota_policies").all();
   const connected=(rows.results||[]).map(row=>{
    const scopes=String(row.scope||"").split(/[ ,]+/).filter(Boolean),provider=row.provider;
    let publishingAvailable=false,publishingReason="Publishing is not currently supported for this provider.";
    if(provider==="facebook"){publishingAvailable=scopes.includes("pages_manage_posts");publishingReason=publishingAvailable?"Page publishing permission is granted.":"Reconnect Facebook and approve Page publishing permissions.";}
    if(provider==="instagram"){publishingAvailable=scopes.includes("instagram_basic")&&scopes.includes("instagram_content_publish");publishingReason=publishingAvailable?"Instagram photo publishing permissions are granted.":"Reconnect Instagram and approve instagram_basic plus instagram_content_publish permissions."; }
    if(provider==="youtube"){publishingAvailable=false;publishingReason="Read-only YouTube connection: channel name, handle, avatar and subscriber count only. Publishing is disabled by the free-scope policy.";}
    
    if(provider==="bluesky"){const blueskyEnabled=Number((quotaPolicies.results||[]).find(x=>x.provider==="bluesky")?.enabled)===1;publishingAvailable=blueskyEnabled;publishingReason=blueskyEnabled?"Connected Bluesky session can publish posts under the owner-enabled free-access policy.":"Bluesky publishing is paused by the Primary Super Admin; no provider requests will be sent.";}
    if(provider==="mastodon"){publishingAvailable=scopes.includes("write:statuses");publishingReason=publishingAvailable?"Mastodon status publishing permission is granted.":"Reconnect Mastodon and approve write:statuses permission.";}
    const expiresAt=Number(row.expires_at||0),now=Math.floor(Date.now()/1000),tokenStatus=!expiresAt?"UNKNOWN":expiresAt<=now?(["youtube","twitch"].includes(provider)&&Number(row.has_refresh_token)===1?"REFRESHABLE":"RECONNECT_REQUIRED"):expiresAt<=now+7*86400?"EXPIRING_SOON":"VALID";
    if(tokenStatus==="RECONNECT_REQUIRED"){publishingAvailable=false;publishingReason="The saved access token has expired. Reconnect this account to restore publishing.";}
    if(tokenStatus==="REFRESHABLE")publishingReason+=" Access token refresh is available automatically.";
    return {...row,scope:undefined,has_refresh_token:undefined,token_status:tokenStatus,connection_status:"CONNECTED",verification_status:"VERIFIED",publishing_available:publishingAvailable,publishing_reason:publishingReason};
   });
   const providers=PROVIDERS.map(p=>{const quotaKey=quotaProvider(p),q=(quotaPolicies.results||[]).find(x=>x.provider===quotaKey),configuration_missing=[];if(p==="youtube"){if(!env.GOOGLE_CLIENT_ID)configuration_missing.push("GOOGLE_CLIENT_ID");if(!env.GOOGLE_CLIENT_SECRET)configuration_missing.push("GOOGLE_CLIENT_SECRET");}if(p==="youtube"||p==="mastodon"){if(!env.SOCIAL_TOKEN_ENCRYPTION_KEY||String(env.SOCIAL_TOKEN_ENCRYPTION_KEY).length<32)configuration_missing.push("SOCIAL_TOKEN_ENCRYPTION_KEY (minimum 32 characters)");}return {provider:p,configured:(p==="youtube"||p==="mastodon")&&configuration_missing.length===0,configuration_missing,quota_enabled:Number(q?.enabled)===1&&(quotaKey==="youtube"?Number(q?.daily_limit)>0:["twitch","mastodon","bluesky"].includes(quotaKey)),connected:connected.filter(x=>x.provider===p)}});
   const accountPlan=await connectedAccountPlan(db,who.id);
   return json({policy_accepted:!!policy,policy_version:policy?.policy_version||null,onboarding_skipped:!!skipped,connected_count:connected.length,connected,providers,account_plan:accountPlan,privileged:!!owner||!!staff});
  }
  if(action==="bluesky"&&parts[1]==="connect"&&request.method==="POST"){
   if(owner||staff||user.role!=="USER")return json({error:"Social account connections are only available for standard User accounts."},403);
   const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();
   if(!accepted)return json({error:"Accept the Air Snatcher policy before connecting an account."},403);
   const quota=await db.prepare("SELECT enabled FROM social_api_quota_policies WHERE provider='bluesky'").first();if(Number(quota?.enabled)!==1)return json({error:"Bluesky connections are paused by the Primary Super Admin until monitored free access is enabled."},503);
   const body=await request.json().catch(()=>null),handle=String(body?.handle||"").trim().replace(/^@/,"").toLowerCase(),appPassword=String(body?.app_password||"").trim();
   if(!handle||handle.length>253||!/^[a-z0-9.-]+$/.test(handle)||!appPassword||appPassword.length>128)return json({error:"Enter a valid Bluesky handle and App Password."},400);
   const now=Math.floor(Date.now()/1000),pause=await db.prepare("SELECT paused_until,pause_reason FROM social_api_provider_pauses WHERE provider='bluesky'").first();
   if(pause&&(!pause.paused_until||Number(pause.paused_until)>now))return json({error:"Bluesky sign-in is temporarily paused by its rate limit. "+pause.pause_reason},429);
   if(pause)await db.prepare("DELETE FROM social_api_provider_pauses WHERE provider='bluesky'").run();
   let response;
   try{response=await fetch("https://bsky.social/xrpc/com.atproto.server.createSession",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({identifier:handle,password:appPassword})});}
   catch{return json({error:"Could not reach Bluesky. Please try again later."},502);}
   if(response.status===429){
    const retry=response.headers.get("Retry-After");let until=null;
    if(retry){const seconds=/^\d+$/.test(retry)?Number(retry):Math.ceil((Date.parse(retry)-Date.now())/1000);if(seconds>0)until=now+Math.min(2592000,seconds);}
    const reason="Bluesky returned HTTP 429. "+(until?"Connection attempts are paused until the reported Retry-After window ends.":"No safe Retry-After reset was supplied; connection attempts remain paused.");
    const updated=await db.prepare("UPDATE social_api_provider_pauses SET paused_until=?,pause_reason=?,updated_at=CURRENT_TIMESTAMP WHERE provider='bluesky'").bind(until,reason).run();
    if(!(updated.meta?.changes>0))await db.prepare("INSERT INTO social_api_provider_pauses(provider,paused_until,pause_reason,updated_at) VALUES ('bluesky',?,?,CURRENT_TIMESTAMP)").bind(until,reason).run();
    return json({error:reason},429);
   }
   const session=await response.json().catch(()=>({}));
   if(!response.ok||!session.did||!session.handle||!session.accessJwt||!session.refreshJwt)return json({error:"Bluesky could not verify these credentials. Check your handle and App Password."},401);
   if(!/^did:(plc|web):[a-zA-Z0-9._:%-]+$/.test(session.did))return json({error:"Bluesky returned an invalid account identity."},502);
   const profileHandle=String(session.handle).toLowerCase(),linkedElsewhere=await db.prepare("SELECT id FROM social_accounts WHERE provider='bluesky' AND provider_user_id=? AND user_id<>? LIMIT 1").bind(session.did,who.id).first();
   if(linkedElsewhere)return json({error:"This Bluesky account is already connected to another Air Snatcher user."},409);
   const existing=await db.prepare("SELECT id FROM social_accounts WHERE provider='bluesky' AND provider_user_id=? AND user_id=? ORDER BY connected_at DESC LIMIT 1").bind(session.did,who.id).first();
   const slot=await checkConnectedAccountSlot(db,who.id,"https://bsky.app/profile/"+encodeURIComponent(profileHandle),"bluesky",!!existing);
   if(!slot.allowed)return json({error:"Your "+slot.plan_key+" plan includes "+slot.platform_limit+" account per platform. You already have an account connected on "+platform+". Disconnect it before replacing it.",code:"SOCIAL_ACCOUNT_LIMIT",used:slot.used,limit:slot.limit,platform_used:slot.platform_used,platform_limit:slot.platform_limit,plan_key:slot.plan_key},403);
   const accountId=existing?.id||crypto.randomUUID();
   const accessEnc=await seal(session.accessJwt,env),refreshEnc=await seal(session.refreshJwt,env),expires=(()=>{try{const p=JSON.parse(atob(session.accessJwt.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));return Number.isFinite(p.exp)?p.exp:null}catch{return null}})();
   if(existing)await db.prepare("UPDATE social_accounts SET handle=?,username=?,display_name=?,profile_url=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(profileHandle,profileHandle,profileHandle,"https://bsky.app/profile/"+encodeURIComponent(profileHandle),accountId).run();
   else await db.prepare("INSERT INTO social_accounts (id,user_id,platform,provider,provider_user_id,handle,username,display_name,profile_url,connected_at,updated_at) VALUES (?,?,'bluesky','bluesky',?,?,?,?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)").bind(accountId,who.id,session.did,profileHandle,profileHandle,profileHandle,profileHandle,"https://bsky.app/profile/"+encodeURIComponent(profileHandle)).run();
   const tokenUpdate=await db.prepare("UPDATE social_oauth_tokens SET access_token_enc=?,refresh_token_enc=?,expires_at=?,scope='atproto',updated_at=CURRENT_TIMESTAMP WHERE account_id=?").bind(accessEnc,refreshEnc,expires,accountId).run();
   if(!(tokenUpdate.meta?.changes>0))await db.prepare("INSERT INTO social_oauth_tokens (account_id,access_token_enc,refresh_token_enc,expires_at,scope,updated_at) VALUES (?,?,?,?, 'atproto',CURRENT_TIMESTAMP)").bind(accountId,accessEnc,refreshEnc,expires).run();
   return json({connected:true,provider:"bluesky",handle:profileHandle},201);
  }

  if(action==="bluesky"&&parts[1]==="publish"&&request.method==="POST"){
   if(owner||staff||user.role!=="USER")return json({error:"Bluesky publishing is available only to standard User accounts."},403);
   const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();if(!accepted)return json({error:"Accept the Air Snatcher policy before publishing."},403);
   const quota=await db.prepare("SELECT enabled FROM social_api_quota_policies WHERE provider='bluesky'").first();if(Number(quota?.enabled)!==1)return json({error:"Bluesky publishing is paused by the Primary Super Admin until monitored free access is enabled."},503);
   const body=await request.json().catch(()=>null),accountId=String(body?.account_id||""),message=String(body?.message||"").trim(),link=String(body?.link||"").trim(),campaignId=String(body?.campaign_id||"");
   if(!accountId||!message||message.length>300)return json({error:"Choose a connected Bluesky account and enter a post of up to 300 characters."},400);
   if(link){try{const u=new URL(link);if(u.protocol!=="https:"||u.username||u.password||u.href.length>2048)throw Error();}catch{return json({error:"Link must be a valid public HTTPS URL."},400)}}
   if(campaignId){
    const campaign=await db.prepare("SELECT id,channels_json,status FROM campaigns WHERE id=? AND owner_id=?").bind(campaignId,who.id).first();
    if(!campaign)return json({error:"Campaign not found."},404);
    let channels=[];try{channels=JSON.parse(campaign.channels_json||"[]")}catch{}
    if(!channels.map(x=>String(x).toLowerCase()).includes("bluesky"))return json({error:"Bluesky is not selected as a channel for this campaign."},400);
    if(campaign.status!=="ACTIVE")return json({error:"Only active campaigns can publish social posts."},409);
   }
   const now=Math.floor(Date.now()/1000),pause=await db.prepare("SELECT paused_until,pause_reason FROM social_api_provider_pauses WHERE provider='bluesky'").first();
   if(pause&&(!pause.paused_until||Number(pause.paused_until)>now))return json({error:"Bluesky publishing is paused by its rate limit. "+pause.pause_reason},429);
   if(pause)await db.prepare("DELETE FROM social_api_provider_pauses WHERE provider='bluesky'").run();
   const row=await db.prepare("SELECT a.id,a.provider_user_id,a.username,t.access_token_enc,t.refresh_token_enc,t.expires_at FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.id=? AND a.user_id=? AND a.provider='bluesky'").bind(accountId,who.id).first();
   if(!row)return json({error:"Connected Bluesky account not found. Reconnect the account and try again."},404);
   if(!row.refresh_token_enc)return json({error:"Bluesky session cannot be refreshed. Reconnect the account to continue."},401);
   let accessJwt=await unseal(row.access_token_enc,env);
   if(!row.expires_at||Number(row.expires_at)<=now+60){
    const refreshJwt=await unseal(row.refresh_token_enc,env);
    let refreshResponse;
    try{refreshResponse=await fetch("https://bsky.social/xrpc/com.atproto.server.refreshSession",{method:"POST",headers:{Authorization:"Bearer "+refreshJwt,Accept:"application/json"}})}catch{return json({error:"Could not reach Bluesky to refresh your session. Try again later."},502)}
    if(refreshResponse.status===429){const reason=await pauseBlueskyForRateLimit(db,refreshResponse,"session refresh");return json({error:reason},429)}
    const refreshed=await refreshResponse.json().catch(()=>({}));
    if(!refreshResponse.ok||!refreshed.accessJwt||!refreshed.refreshJwt||refreshed.did!==row.provider_user_id)return json({error:"Bluesky session expired. Reconnect your account and try again."},401);
    accessJwt=refreshed.accessJwt;
    const accessEnc=await seal(refreshed.accessJwt,env),refreshEnc=await seal(refreshed.refreshJwt,env),expires=blueskyJwtExpiry(refreshed.accessJwt);
    await db.prepare("UPDATE social_oauth_tokens SET access_token_enc=?,refresh_token_enc=?,expires_at=?,updated_at=CURRENT_TIMESTAMP WHERE account_id=?").bind(accessEnc,refreshEnc,expires,accountId).run();
    if(refreshed.handle)await db.prepare("UPDATE social_accounts SET handle=?,username=?,display_name=?,profile_url=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(String(refreshed.handle).toLowerCase(),String(refreshed.handle).toLowerCase(),String(refreshed.handle), "https://bsky.app/profile/"+encodeURIComponent(String(refreshed.handle).toLowerCase()),accountId).run();
   }
   const record={$type:"app.bsky.feed.post",text:message,createdAt:new Date().toISOString()};
   if(link)record.embed={$type:"app.bsky.embed.external",external:{uri:link,title:"Shared link",description:""}};
   let response;
   try{response=await fetch("https://bsky.social/xrpc/com.atproto.repo.createRecord",{method:"POST",headers:{Authorization:"Bearer "+accessJwt,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({repo:row.provider_user_id,collection:"app.bsky.feed.post",record})})}catch{return json({error:"Could not reach Bluesky to publish your post. Try again later."},502)}
   if(response.status===429){const reason=await pauseBlueskyForRateLimit(db,response,"post publishing");return json({error:reason},429)}
   const result=await response.json().catch(()=>({}));
   if(!response.ok||!result.uri||!result.cid)return json({error:result.message||"Bluesky did not confirm that the post was published."},502);
   const rkey=String(result.uri).split("/").pop(),handle=String(row.username||"");
   const postUrl="https://bsky.app/profile/"+encodeURIComponent(handle||row.provider_user_id)+"/post/"+encodeURIComponent(rkey);
   await db.prepare("CREATE TABLE IF NOT EXISTS campaign_social_posts (id TEXT PRIMARY KEY,campaign_id TEXT,owner_id TEXT NOT NULL,platform TEXT NOT NULL,account_id TEXT NOT NULL,remote_post_id TEXT NOT NULL,post_url TEXT NOT NULL DEFAULT '',message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PUBLISHED',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("INSERT INTO campaign_social_posts(id,campaign_id,owner_id,platform,account_id,remote_post_id,post_url,message,status) VALUES (?,?,?,?,?,?,?,?, 'PUBLISHED')").bind(crypto.randomUUID(),campaignId||null,who.id,"bluesky",accountId,result.uri,postUrl,message).run();
   return json({published:true,post_url:postUrl,post_uri:result.uri},201);
  }
  if(action==="mastodon"&&parts[1]==="publish"&&request.method==="POST"){
   if(owner||staff||user.role!=="USER")return json({error:"Mastodon publishing is available only to standard User accounts."},403);
   const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();if(!accepted)return json({error:"Accept the Air Snatcher policy before publishing."},403);
   const body=await request.json().catch(()=>null),accountId=String(body?.account_id||""),message=String(body?.message||"").trim(),link=String(body?.link||"").trim(),campaignId=String(body?.campaign_id||"");
   if(!accountId||!message)return json({error:"Choose a connected Mastodon account and enter a post message."},400);
   if(link){try{const u=new URL(link);if(u.protocol!=="https:"||u.username||u.password||u.href.length>2048)throw Error()}catch{return json({error:"Link must be a valid public HTTPS URL."},400)}}
   const statusText=message+(link?String.fromCharCode(10)+link:"");
   if(statusText.length>500)return json({error:"Mastodon post must be 500 characters or fewer, including its link."},400);
   if(campaignId){
    const campaign=await db.prepare("SELECT id,channels_json,status FROM campaigns WHERE id=? AND owner_id=?").bind(campaignId,who.id).first();
    if(!campaign)return json({error:"Campaign not found."},404);
    let channels=[];try{channels=JSON.parse(campaign.channels_json||"[]")}catch{}
    if(!channels.map(x=>String(x).toLowerCase()).includes("mastodon"))return json({error:"Mastodon is not selected as a channel for this campaign."},400);
    if(campaign.status!=="ACTIVE")return json({error:"Only active campaigns can publish social posts."},409);
   }
   const row=await db.prepare("SELECT a.id,a.provider_user_id,a.username,t.access_token_enc,t.scope FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.id=? AND a.user_id=? AND a.provider='mastodon'").bind(accountId,who.id).first();
   if(!row)return json({error:"Connected Mastodon account not found. Reconnect the account and try again."},404);
   const scopes=String(row.scope||"").split(/[ ,]+/).filter(Boolean);
   if(!scopes.includes("write:statuses"))return json({error:"This Mastodon connection does not have write:statuses permission. Disconnect and reconnect it to approve publishing."},403);
   const instanceText=String(row.provider_user_id||"").split("#")[0];let instance;
   try{instance=new URL(instanceText)}catch{return json({error:"The connected Mastodon server address is invalid. Reconnect this account."},409)}
   const host=instance.hostname.toLowerCase(),hostParts=host.split("."),isIpv4=hostParts.length===4&&hostParts.every(part=>part!==""&&Number.isInteger(Number(part))&&Number(part)>=0&&Number(part)<=255);
   if(instance.protocol!=="https:"||!host.includes(".")||instance.username||instance.password||instance.port&&instance.port!=="443"||instance.pathname!=="/"||instance.search||instance.hash||host==="localhost"||host.endsWith(".localhost")||host.endsWith(".local")||host.endsWith(".internal")||isIpv4||host.includes(":"))return json({error:"The connected Mastodon server is not a supported public HTTPS host."},409);
   const access=await unseal(row.access_token_enc,env);
   const response=await providerFetch(db,"mastodon",instance.origin+"/api/v1/statuses",{method:"POST",headers:{Authorization:"Bearer "+access,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({status:statusText,visibility:"public"})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok||!result.id||!result.url)return json({error:result.error||"Mastodon did not confirm that the status was published."},502);
   let postUrl;try{const u=new URL(result.url);if(u.protocol!=="https:"||u.username||u.password)throw Error();postUrl=u.toString()}catch{return json({error:"Mastodon returned an invalid post URL; publication could not be safely confirmed."},502)}
   await db.prepare("CREATE TABLE IF NOT EXISTS campaign_social_posts (id TEXT PRIMARY KEY,campaign_id TEXT,owner_id TEXT NOT NULL,platform TEXT NOT NULL,account_id TEXT NOT NULL,remote_post_id TEXT NOT NULL,post_url TEXT NOT NULL DEFAULT '',message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PUBLISHED',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("INSERT INTO campaign_social_posts(id,campaign_id,owner_id,platform,account_id,remote_post_id,post_url,message,status) VALUES (?,?,?,?,?,?,?,?, 'PUBLISHED')").bind(crypto.randomUUID(),campaignId||null,who.id,"mastodon",accountId,String(result.id),postUrl,statusText).run();
   return json({published:true,post_id:String(result.id),post_url:postUrl},201);
  }
  if(action==="start"&&request.method==="POST"){
   if(owner||staff||user.role!=="USER")return json({error:"Social account onboarding is only for standard User accounts."},403);
   const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();if(!accepted)return json({error:"Accept the Air Snatcher policy before connecting an account."},403);
   const body=await request.json().catch(()=>null),provider=String(body?.provider||"").toLowerCase();if(!PROVIDERS.includes(provider))return json({error:"Choose a supported platform."},400);
   // OAuth authorization is separate from campaign/API usage quota; profile verification uses one direct read request.
   if(provider==="mastodon"){
    const rawInstance=String(body?.instance_url||"").trim();let instance;
    try{instance=new URL(rawInstance.includes("://")?rawInstance:"https://"+rawInstance)}catch{return json({error:"Enter a valid Mastodon server domain, such as mastodon.social."},400)}
    const host=instance.hostname.toLowerCase();if(instance.protocol!=="https:"||!host.includes(".")||instance.username||instance.password||instance.port&&instance.port!=="443"||instance.pathname!=="/"||instance.search||instance.hash||host==="localhost"||host.endsWith(".localhost")||host.endsWith(".local")||host.endsWith(".internal")||/^\d{1,3}(\.\d{1,3}){3}$/.test(host)||host.includes(":"))return json({error:"Use a public HTTPS Mastodon server domain only. Private, local, IP-address and custom-port hosts are not supported."},400);
    const redirect=url.origin+"/api/social-auth/callback",appForm=new URLSearchParams({client_name:"Air Snatcher",redirect_uris:redirect,scopes:"read:accounts read:statuses write:statuses",website:url.origin});
    const appResponse=await fetch(instance.origin+"/api/v1/apps",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:appForm.toString()});const app=await appResponse.json().catch(()=>({}));
    if(!appResponse.ok||!app.client_id||!app.client_secret)return json({error:"This Mastodon server did not allow Air Snatcher app registration. Choose another server or contact its administrator."},502);
    const state=b64url(crypto.getRandomValues(new Uint8Array(32)));await db.prepare("DELETE FROM social_oauth_states WHERE expires_at<=?").bind(Math.floor(Date.now()/1000)).run();
    await db.prepare("INSERT INTO social_oauth_states (state,user_id,provider,code_verifier,expires_at,instance_url,client_id,client_secret_enc) VALUES (?,?,?,NULL,?,?,?,?)").bind(state,who.id,provider,Math.floor(Date.now()/1000)+600,instance.origin,app.client_id,await seal(app.client_secret,env)).run();
    const authUrl=new URL(instance.origin+"/oauth/authorize");authUrl.searchParams.set("client_id",app.client_id);authUrl.searchParams.set("redirect_uri",redirect);authUrl.searchParams.set("response_type","code");authUrl.searchParams.set("scope","read:accounts read:statuses write:statuses");authUrl.searchParams.set("state",state);return json({authorization_url:authUrl.toString()});
   }
   const cfg=providerConfig(provider,env,url.origin+"/api/social-auth/callback");if(!cfg)return json({error:"This platform is not configured yet. Developer credentials are still required."},503);
   const state=b64url(crypto.getRandomValues(new Uint8Array(32))),verifier=cfg.pkce?b64url(crypto.getRandomValues(new Uint8Array(48))):null,challenge=verifier?b64url(await crypto.subtle.digest("SHA-256",enc(verifier))):null;
   await db.prepare("DELETE FROM social_oauth_states WHERE expires_at<=?").bind(Math.floor(Date.now()/1000)).run();
   await db.prepare("INSERT INTO social_oauth_states (state,user_id,provider,code_verifier,expires_at) VALUES (?,?,?,?,?)").bind(state,who.id,provider,verifier,Math.floor(Date.now()/1000)+600).run();
   const authUrl=new URL(cfg.auth);authUrl.searchParams.set("client_id",cfg.id);authUrl.searchParams.set("redirect_uri",cfg.redirect);authUrl.searchParams.set("response_type","code");authUrl.searchParams.set("scope",cfg.scope);authUrl.searchParams.set("state",state);
   if(provider==="youtube"){authUrl.searchParams.set("access_type","offline");authUrl.searchParams.set("prompt","consent");}
   if(challenge){authUrl.searchParams.set("code_challenge",challenge);authUrl.searchParams.set("code_challenge_method","S256");}
   return json({authorization_url:authUrl.toString()});
  }
  if(action==="disconnect"&&request.method==="POST"){
   const body=await request.json().catch(()=>null),id=String(body?.account_id||"");if(!id)return json({error:"Account ID is required."},400);
   const account=await db.prepare("SELECT id,provider,display_name,username FROM social_accounts WHERE id=? AND user_id=?").bind(id,who.id).first();
   if(!account)return json({error:"Connected account not found."},404);
   // Reconcile future queued posts before removing the account and its credentials.
   const queued=await db.prepare("SELECT id,targets_json,payload_json FROM social_publish_schedules WHERE user_id=? AND status='QUEUED'").bind(who.id).all();
   const changes=[];
   for(const schedule of queued.results||[]){
    let targets=[],payload={};
    try{targets=JSON.parse(schedule.targets_json||"[]");if(!Array.isArray(targets))targets=[];}catch{targets=[];}
    const remaining=targets.filter(target=>String(target?.account_id||"")!==id);
    if(remaining.length===targets.length)continue;
    try{payload=JSON.parse(schedule.payload_json||"{}");if(!payload||typeof payload!=="object"||Array.isArray(payload))payload={};}catch{payload={};}
    if(payload.account_overrides&&typeof payload.account_overrides==="object"&&!Array.isArray(payload.account_overrides))delete payload.account_overrides[id];
    if(remaining.length){
     changes.push(db.prepare("UPDATE social_publish_schedules SET targets_json=?,payload_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND status='QUEUED'").bind(JSON.stringify(remaining),JSON.stringify(payload),schedule.id,who.id));
    }else{
     changes.push(db.prepare("UPDATE social_publish_schedules SET status='CANCELLED',last_error='Cancelled because the selected social account was disconnected.',finished_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND status='QUEUED'").bind(schedule.id,who.id));
    }
   }
   if(changes.length)await db.batch(changes);
   const result=await db.prepare("DELETE FROM social_accounts WHERE id=? AND user_id=?").bind(id,who.id).run();
   if(!(result.meta?.changes>0))return json({error:"Connected account changed while disconnecting. Refresh and try again."},409);
   await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),who.id,"SOCIAL_ACCOUNT_DISCONNECTED","SOCIAL_ACCOUNT",id,JSON.stringify({provider:account.provider,account_name:String(account.display_name||account.username||account.provider),affected_schedules:changes.length})).run();
   return json({success:true,affected_schedules:changes.length,account_name:String(account.display_name||account.username||account.provider)});
  }
  return json({error:"Social account route not found."},404);
 }catch(e){const msg=e?.message||"Social account request failed.";if(action==="callback"){const quota=msg.startsWith("FREE_QUOTA_PAUSED:");const safe=msg.replace(/^FREE_QUOTA_PAUSED:\s*/,"").replace(/^TOKEN_RECONNECT_REQUIRED:\s*/,"").replace(/^TOKEN_REFRESH_TEMPORARY:\s*/,"").slice(0,220);return Response.redirect(url.origin+"/connect-accounts.html?error="+(quota?"quota_paused":"callback_failed")+"&reason="+encodeURIComponent(safe||"The platform could not complete account verification."),302);}const reconnect=msg.startsWith("TOKEN_RECONNECT_REQUIRED:"),temporary=msg.startsWith("TOKEN_REFRESH_TEMPORARY:"),status=msg==="AUTH_REQUIRED"||msg==="INVALID_TOKEN"||reconnect?401:msg==="AUTH_UNAVAILABLE"||temporary?503:msg.startsWith("FREE_QUOTA_PAUSED:")?429:500;return json({error:msg.replace("FREE_QUOTA_PAUSED: ","").replace("TOKEN_RECONNECT_REQUIRED: ","").replace("TOKEN_REFRESH_TEMPORARY: ",""),...(reconnect?{code:"SOCIAL_RECONNECT_REQUIRED"}:temporary?{code:"SOCIAL_TOKEN_REFRESH_TEMPORARY"}:{})},status);}
}