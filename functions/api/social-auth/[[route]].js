const PROVIDERS=["youtube","facebook","instagram","twitch","reddit","bluesky"];
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const enc=s=>new TextEncoder().encode(s);
const b64url=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
async function identity(request,env){
 const h=request.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))throw new Error("AUTH_REQUIRED");
 const token=h.slice(7),key=env.FIREBASE_API_KEY,project=env.FIREBASE_PROJECT_ID;if(!key||!project)throw new Error("AUTH_UNAVAILABLE");
 const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key="+encodeURIComponent(key),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken:token})});
 if(!r.ok)throw new Error("INVALID_TOKEN");const d=await r.json(),u=d.users?.[0];if(!u||u.disabled)throw new Error("INVALID_TOKEN");
 let p;try{p=JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")))}catch{throw new Error("INVALID_TOKEN")}
 if(p.aud!==project||p.iss!=="https://securetoken.google.com/"+project||p.sub!==u.localId)throw new Error("INVALID_TOKEN");
 return {id:u.localId,email:(u.email||"").toLowerCase(),emailVerified:u.emailVerified===true,name:u.displayName||""};
}
async function schema(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS social_policy_acceptances (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,policy_version TEXT NOT NULL,accepted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS social_oauth_states (state TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,provider TEXT NOT NULL,code_verifier TEXT,expires_at INTEGER NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_oauth_states_expiry ON social_oauth_states(expires_at)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS social_accounts (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,provider TEXT NOT NULL,provider_user_id TEXT NOT NULL,username TEXT NOT NULL DEFAULT '',display_name TEXT NOT NULL DEFAULT '',profile_url TEXT NOT NULL DEFAULT '',connected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(provider,provider_user_id),UNIQUE(user_id,provider,provider_user_id))").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_accounts_user ON social_accounts(user_id,connected_at DESC)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS social_oauth_tokens (account_id TEXT PRIMARY KEY REFERENCES social_accounts(id) ON DELETE CASCADE,access_token_enc TEXT NOT NULL,refresh_token_enc TEXT,expires_at INTEGER,scope TEXT NOT NULL DEFAULT '',updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS social_api_quota_policies (provider TEXT PRIMARY KEY,enabled INTEGER NOT NULL DEFAULT 0,daily_limit INTEGER NOT NULL DEFAULT 0,monthly_limit INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS social_api_quota_usage (provider TEXT NOT NULL,window_type TEXT NOT NULL,window_key TEXT NOT NULL,used_units INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(provider,window_type,window_key))").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS social_api_provider_pauses (provider TEXT PRIMARY KEY,paused_until INTEGER,pause_reason TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 for(const p of ["youtube","facebook","instagram","twitch","reddit","bluesky"]) await db.prepare("INSERT OR IGNORE INTO social_api_quota_policies(provider,enabled,daily_limit,monthly_limit) VALUES (?,0,0,0)").bind(p).run();
}
async function cryptoKey(env){const secret=env.SOCIAL_TOKEN_ENCRYPTION_KEY;if(!secret||secret.length<32)throw new Error("SOCIAL_TOKEN_ENCRYPTION_KEY must be configured with at least 32 characters.");const raw=await crypto.subtle.digest("SHA-256",enc(secret));return crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"])}
async function seal(value,env){const iv=crypto.getRandomValues(new Uint8Array(12)),key=await cryptoKey(env),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,enc(value));return b64url(iv)+"."+b64url(cipher)}
function unb64(s){s=s.replace(/-/g,"+").replace(/_/g,"/");return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
function providerConfig(p,env,redirect){
 const cfg={
 youtube:{id:env.GOOGLE_CLIENT_ID,secret:env.GOOGLE_CLIENT_SECRET,auth:"https://accounts.google.com/o/oauth2/v2/auth",token:"https://oauth2.googleapis.com/token",scope:"openid email https://www.googleapis.com/auth/youtube.readonly",pkce:true},
 facebook:{id:env.META_APP_ID,secret:env.META_APP_SECRET,auth:"https://www.facebook.com/v27.0/dialog/oauth",token:"https://graph.facebook.com/v27.0/oauth/access_token",scope:"public_profile,email",pkce:false},
 instagram:{id:env.META_APP_ID,secret:env.META_APP_SECRET,auth:"https://www.facebook.com/v27.0/dialog/oauth",token:"https://graph.facebook.com/v27.0/oauth/access_token",scope:"public_profile,email,pages_show_list,instagram_basic",pkce:false},

 twitch:{id:env.TWITCH_CLIENT_ID,secret:env.TWITCH_CLIENT_SECRET,auth:"https://id.twitch.tv/oauth2/authorize",token:"https://id.twitch.tv/oauth2/token",scope:"user:read:email",pkce:false},
 reddit:{id:env.REDDIT_CLIENT_ID,secret:env.REDDIT_CLIENT_SECRET,auth:"https://www.reddit.com/api/v1/authorize",token:"https://www.reddit.com/api/v1/access_token",scope:"identity",pkce:true}
 }[p];
 const secretRequired=true;return cfg&&cfg.id&&env.SOCIAL_TOKEN_ENCRYPTION_KEY&&env.SOCIAL_TOKEN_ENCRYPTION_KEY.length>=32&&(!secretRequired||cfg.secret)?{...cfg,redirect}:null;
}
async function getProfile(provider,access,env){
 let r,d;
 if(provider==="youtube"){r=await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",{headers:{Authorization:"Bearer "+access}});d=await r.json();const c=d.items?.[0];if(!r.ok||!c)throw new Error("No YouTube channel was returned for this Google account.");return {id:c.id,name:c.snippet?.title||"YouTube channel",username:c.snippet?.customUrl||c.id,url:"https://www.youtube.com/channel/"+c.id};}
 if(provider==="facebook"){r=await fetch("https://graph.facebook.com/me?fields=id,name&access_token="+encodeURIComponent(access));d=await r.json();if(!r.ok||!d.id)throw new Error(d.error?.message||"Facebook profile could not be read.");return {id:d.id,name:d.name||"Facebook account",username:d.name||d.id,url:"https://www.facebook.com/"+d.id};}
 if(provider==="instagram"){r=await fetch("https://graph.facebook.com/me/accounts?fields=id,name,instagram_business_account{id,username}&access_token="+encodeURIComponent(access));d=await r.json();const page=(d.data||[]).find(x=>x.instagram_business_account?.id);if(!r.ok||!page)throw new Error("No Instagram professional account linked to a Facebook Page was found. Link an Instagram Business or Creator account to a Facebook Page and try again.");const ig=page.instagram_business_account;return {id:ig.id,name:ig.username||"Instagram account",username:ig.username||ig.id,url:ig.username?"https://www.instagram.com/"+ig.username+"/":""};}
 if(provider==="twitch"){r=await fetch("https://api.twitch.tv/helix/users",{headers:{Authorization:"Bearer "+access,"Client-Id":env.TWITCH_CLIENT_ID}});d=await r.json();const u=d.data?.[0];if(!r.ok||!u)throw new Error("Twitch profile could not be read.");return {id:u.id,name:u.display_name||u.login,username:u.login,url:"https://www.twitch.tv/"+u.login};}
 r=await fetch("https://oauth.reddit.com/api/v1/me",{headers:{Authorization:"Bearer "+access,"User-Agent":"AirSnatcher/1.0"}});d=await r.json();if(!r.ok||!d.id)throw new Error(d.message||"Reddit profile could not be read.");return {id:d.id,name:d.name,username:d.name,url:"https://www.reddit.com/user/"+d.name+"/"};
}
export async function onRequest({request,env}){
 const url=new URL(request.url),parts=url.pathname.replace(/^\/api\/social-auth\/?/,"").split("/").filter(Boolean),action=parts[0]||"";
 try{
  if(!env.AIR_SNATCHER_DB)return json({error:"Social account service is unavailable."},503);
  const db=env.AIR_SNATCHER_DB;await schema(db);
  if(action==="callback"&&request.method==="GET"){
   const state=url.searchParams.get("state")||"",code=url.searchParams.get("code")||"",row=await db.prepare("SELECT * FROM social_oauth_states WHERE state=? AND expires_at>?").bind(state,Math.floor(Date.now()/1000)).first();
   if(!row)return Response.redirect(url.origin+"/connect-accounts.html?error=expired",302);
   await db.prepare("DELETE FROM social_oauth_states WHERE state=?").bind(state).run();
   const cfg=providerConfig(row.provider,env,url.origin+"/api/social-auth/callback");if(!cfg)return Response.redirect(url.origin+"/connect-accounts.html?error=not_configured",302);
   if(url.searchParams.get("error"))return Response.redirect(url.origin+"/connect-accounts.html?error=denied",302);
   const form=new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:cfg.redirect,client_id:cfg.id});
   if(cfg.secret&&!["reddit","x"].includes(row.provider))form.set("client_secret",cfg.secret);if(row.code_verifier)form.set("code_verifier",row.code_verifier);
   const headers={"Content-Type":"application/x-www-form-urlencoded"};
   if(row.provider==="reddit"){headers.Authorization="Basic "+btoa(cfg.id+":"+(cfg.secret||""));headers["User-Agent"]="AirSnatcher/1.0";}
   if(row.provider==="x"&&cfg.secret)headers.Authorization="Basic "+btoa(cfg.id+":"+cfg.secret);
   let tr;if(row.provider==="facebook"||row.provider==="instagram"){const tokenUrl=new URL(cfg.token);for(const [k,v] of form)tokenUrl.searchParams.set(k,v);tr=await fetch(tokenUrl.toString(),{method:"GET"});}else{tr=await fetch(cfg.token,{method:"POST",headers,body:form.toString()});}const td=await tr.json().catch(()=>({}));
   if(!tr.ok||!td.access_token)return Response.redirect(url.origin+"/connect-accounts.html?error=token",302);
   const profile=await getProfile(row.provider,td.access_token,env);
   const existing=await db.prepare("SELECT id,user_id FROM social_accounts WHERE provider=? AND provider_user_id=?").bind(row.provider,profile.id).first();
   if(existing&&existing.user_id!==row.user_id)return Response.redirect(url.origin+"/connect-accounts.html?error=linked_elsewhere",302);
   const id=existing?.id||crypto.randomUUID();
   await db.prepare("INSERT INTO social_accounts (id,user_id,provider,provider_user_id,username,display_name,profile_url,updated_at) VALUES (?,?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(provider,provider_user_id) DO UPDATE SET username=excluded.username,display_name=excluded.display_name,profile_url=excluded.profile_url,updated_at=CURRENT_TIMESTAMP").bind(id,row.user_id,row.provider,profile.id,profile.username,profile.name,profile.url).run();
   const accessEnc=await seal(td.access_token,env),refreshEnc=td.refresh_token?await seal(td.refresh_token,env):null,expires=td.expires_in?Math.floor(Date.now()/1000)+Number(td.expires_in):null;
   await db.prepare("INSERT INTO social_oauth_tokens (account_id,access_token_enc,refresh_token_enc,expires_at,scope,updated_at) VALUES (?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(account_id) DO UPDATE SET access_token_enc=excluded.access_token_enc,refresh_token_enc=COALESCE(excluded.refresh_token_enc,social_oauth_tokens.refresh_token_enc),expires_at=excluded.expires_at,scope=excluded.scope,updated_at=CURRENT_TIMESTAMP").bind(id,accessEnc,refreshEnc,expires,Array.isArray(td.scope)?td.scope.join(" "):String(td.scope||"")).run();
   return Response.redirect(url.origin+"/connect-accounts.html?connected="+encodeURIComponent(row.provider),302);
  }
  const who=await identity(request,env);
  await db.prepare("INSERT OR IGNORE INTO users (id,email,password_hash,display_name,role,status) VALUES (?,?, 'FIREBASE_AUTH',?,'USER','ACTIVE')").bind(who.id,who.email,who.name).run();
  const user=await db.prepare("SELECT id,role,status FROM users WHERE id=?").bind(who.id).first();if(!user||user.status!=="ACTIVE")return json({error:"Account is unavailable."},403);
  const owner=await db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(who.id).first();
  const staff=await db.prepare("SELECT user_id FROM staff_role_assignments WHERE user_id=? AND status='ACTIVE'").bind(who.id).first();
  if(action==="policy"&&request.method==="POST"){
   const body=await request.json().catch(()=>null);if(body?.version!=="2026-12-16"||body?.accepted!==true)return json({error:"Please accept the current policy to continue."},400);
   await db.prepare("INSERT INTO social_policy_acceptances (user_id,policy_version,accepted_at) VALUES (?,? ,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET policy_version=excluded.policy_version,accepted_at=CURRENT_TIMESTAMP").bind(who.id,body.version).run();return json({accepted:true,version:body.version});
  }
  if(action==="status"&&request.method==="GET"){
   const policy=await db.prepare("SELECT policy_version,accepted_at FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();
   const rows=await db.prepare("SELECT a.id,a.provider,a.provider_user_id,a.username,a.display_name,a.profile_url,a.connected_at FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.user_id=? ORDER BY a.connected_at").bind(who.id).all();
   const providers=PROVIDERS.map(p=>({provider:p,configured:!!providerConfig(p,env,url.origin+"/api/social-auth/callback"),connected:(rows.results||[]).filter(x=>x.provider===p)}));
   return json({policy_accepted:!!policy,policy_version:policy?.policy_version||null,connected_count:rows.results?.length||0,connected:rows.results||[],providers,privileged:!!owner||!!staff});
  }
  if(action==="start"&&request.method==="POST"){
   if(owner||staff||user.role!=="USER")return json({error:"Social account onboarding is only for standard User accounts."},403);
   const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();if(!accepted)return json({error:"Accept the Air Snatcher policy before connecting an account."},403);
   const body=await request.json().catch(()=>null),provider=String(body?.provider||"").toLowerCase();if(!PROVIDERS.includes(provider))return json({error:"Choose a supported platform."},400);
   const cfg=providerConfig(provider,env,url.origin+"/api/social-auth/callback");if(!cfg)return json({error:"This platform is not configured yet. Developer credentials are still required."},503);
   const state=b64url(crypto.getRandomValues(new Uint8Array(32))),verifier=cfg.pkce?b64url(crypto.getRandomValues(new Uint8Array(48))):null,challenge=verifier?b64url(await crypto.subtle.digest("SHA-256",enc(verifier))):null;
   await db.prepare("DELETE FROM social_oauth_states WHERE expires_at<=?").bind(Math.floor(Date.now()/1000)).run();
   await db.prepare("INSERT INTO social_oauth_states (state,user_id,provider,code_verifier,expires_at) VALUES (?,?,?,?,?)").bind(state,who.id,provider,verifier,Math.floor(Date.now()/1000)+600).run();
   const authUrl=new URL(cfg.auth);authUrl.searchParams.set("client_id",cfg.id);authUrl.searchParams.set("redirect_uri",cfg.redirect);authUrl.searchParams.set("response_type","code");authUrl.searchParams.set("scope",cfg.scope);authUrl.searchParams.set("state",state);
   if(provider==="youtube"){authUrl.searchParams.set("access_type","offline");authUrl.searchParams.set("prompt","consent");}
   if(provider==="reddit"){authUrl.searchParams.set("duration","permanent");authUrl.searchParams.set("response_type","code");}
   if(challenge){authUrl.searchParams.set("code_challenge",challenge);authUrl.searchParams.set("code_challenge_method","S256");}
   return json({authorization_url:authUrl.toString()});
  }
  if(action==="disconnect"&&request.method==="POST"){
   const body=await request.json().catch(()=>null),id=String(body?.account_id||"");if(!id)return json({error:"Account ID is required."},400);
   const result=await db.prepare("DELETE FROM social_accounts WHERE id=? AND user_id=?").bind(id,who.id).run();if(!(result.meta?.changes>0))return json({error:"Connected account not found."},404);return json({success:true});
  }
  return json({error:"Social account route not found."},404);
 }catch(e){const msg=e?.message||"Social account request failed.";const status=msg==="AUTH_REQUIRED"||msg==="INVALID_TOKEN"?401:msg==="AUTH_UNAVAILABLE"?503:500;return json({error:msg},status);}
}