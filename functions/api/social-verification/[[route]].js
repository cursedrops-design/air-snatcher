const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const id=()=>crypto.randomUUID();
const text=(v,n=500)=>String(v??"").trim().slice(0,n);

async function connectedAccountPlan(db,userId){
 for(const [column,definition] of [["plan_key","TEXT NOT NULL DEFAULT 'FREE'"],["plan_tier","TEXT NOT NULL DEFAULT 'FREE'"],["plan_expires_at","TEXT"]]){
  try{await db.prepare("ALTER TABLE users ADD COLUMN "+column+" "+definition).run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}
 }
 await db.prepare("CREATE TABLE IF NOT EXISTS plan_catalog (plan_key TEXT PRIMARY KEY,display_name TEXT NOT NULL,limits_json TEXT NOT NULL DEFAULT '{}',active INTEGER NOT NULL DEFAULT 1,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS reward_social_accounts (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,platform TEXT NOT NULL,handle TEXT NOT NULL,profile_url TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'MANUAL',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,platform,profile_url))").run();
 const rewardSchema=await db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='reward_social_accounts'").first();
 if(rewardSchema?.sql&&!rewardSchema.sql.includes("UNIQUE(user_id,platform,profile_url)")){
  await db.batch([
   db.prepare("CREATE TABLE reward_social_accounts_v2 (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,platform TEXT NOT NULL,handle TEXT NOT NULL,profile_url TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'MANUAL',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,platform,profile_url))"),
   db.prepare("INSERT INTO reward_social_accounts_v2(id,user_id,platform,handle,profile_url,status,created_at,updated_at) SELECT id,user_id,platform,handle,profile_url,status,created_at,updated_at FROM reward_social_accounts"),
   db.prepare("DROP TABLE reward_social_accounts"),
   db.prepare("ALTER TABLE reward_social_accounts_v2 RENAME TO reward_social_accounts")
  ]);
 }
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
 return {...plan,platform_used,allowed:plan.platform_limit===0||platform_used<plan.platform_limit};
}
async function identity(request,env){
 const h=request.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))throw new Error("AUTH_REQUIRED");
 const token=h.slice(7),key=env.FIREBASE_API_KEY,project=env.FIREBASE_PROJECT_ID;if(!token||!key||!project)throw new Error("TOKEN_VERIFY_UNAVAILABLE");
 const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key="+encodeURIComponent(key),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken:token})});
 if(!r.ok)throw new Error("INVALID_TOKEN");const account=(await r.json()).users?.[0];if(!account?.localId||account.disabled||account.emailVerified!==true)throw new Error("EMAIL_VERIFICATION_REQUIRED");
 try{const p=JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));if(p.aud!==project||p.iss!=="https://securetoken.google.com/"+project||p.sub!==account.localId)throw 0}catch{throw new Error("INVALID_TOKEN")}
 return {id:account.localId,email:String(account.email||"").toLowerCase()};
}
async function schema(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS social_bio_verifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,platform TEXT NOT NULL CHECK(platform IN ('facebook','instagram','reddit','twitch','bluesky','x','linkedin')),profile_url TEXT NOT NULL,code_hash TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'STARTED' CHECK(status IN ('STARTED','PENDING','VERIFIED','REJECTED')),review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,platform,profile_url))").run();
 const schemaRow=await db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='social_bio_verifications'").first();
 if(schemaRow?.sql&&(!schemaRow.sql.includes("UNIQUE(user_id,platform,profile_url)")||!schemaRow.sql.includes("'bluesky'")||!schemaRow.sql.includes("'x'")||!schemaRow.sql.includes("'linkedin'"))){
  await db.batch([
   db.prepare("CREATE TABLE social_bio_verifications_v4 (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,platform TEXT NOT NULL CHECK(platform IN ('facebook','instagram','reddit','twitch','bluesky','x','linkedin')),profile_url TEXT NOT NULL,code_hash TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'STARTED' CHECK(status IN ('STARTED','PENDING','VERIFIED','REJECTED')),review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,platform,profile_url))"),
   db.prepare("INSERT INTO social_bio_verifications_v4(id,user_id,platform,profile_url,code_hash,status,review_note,reviewed_by,created_at,updated_at) SELECT id,user_id,platform,profile_url,code_hash,status,review_note,reviewed_by,created_at,updated_at FROM social_bio_verifications"),
   db.prepare("DROP TABLE social_bio_verifications"),
   db.prepare("ALTER TABLE social_bio_verifications_v4 RENAME TO social_bio_verifications")
  ]);
 }
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_bio_review ON social_bio_verifications(status,created_at)").run();
 await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_social_bio_code_unique ON social_bio_verifications(code_hash)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS reward_social_accounts (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,platform TEXT NOT NULL,handle TEXT NOT NULL,profile_url TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'MANUAL',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,platform))").run();
}
function normalizeProfile(platform,value){
 let u;try{u=new URL(value)}catch{return null}
 if(u.protocol!=="https:"||u.username||u.password||u.port||u.search.length>200)return null;
 const host=u.hostname.toLowerCase().replace(/^www\./,"");let path=u.pathname.replace(/\/+$/,"");
 if(platform==="facebook"&&(host==="facebook.com"||host==="m.facebook.com")&&(/^\/[A-Za-z0-9.]+$/.test(path)||/^\/profile\.php$/.test(path)&&/^\?id=\d+$/.test(u.search)))return "https://www.facebook.com"+path+u.search;
 if(platform==="instagram"&&host==="instagram.com"&&/^\/[A-Za-z0-9._]+$/.test(path)&&!["p","reel","reels","stories","explore"].includes(path.split("/")[1]))return "https://www.instagram.com"+path+"/";
 if(platform==="reddit"&&(host==="reddit.com"||host==="old.reddit.com")&&(/^\/(user|u)\/[A-Za-z0-9_-]+$/.test(path)||/^\/r\/[A-Za-z0-9_]+$/.test(path)))return "https://www.reddit.com"+path+"/";
 if(platform==="twitch"&&host==="twitch.tv"&&/^\/[A-Za-z0-9_]{1,25}$/.test(path)&&!["directory","downloads","jobs","p","settings","subscriptions","turbo"].includes(path.slice(1).toLowerCase()))return "https://www.twitch.tv"+path;
 if(platform==="bluesky"&&host==="bsky.app"&&/^\/profile\/[A-Za-z0-9._:-]+$/.test(path))return "https://bsky.app"+path;
 if(platform==="x"&&(host==="x.com"||host==="twitter.com")&&/^\/[A-Za-z0-9_]{1,15}$/.test(path)&&!["home","search","explore","settings","messages","notifications","intent","share","hashtag"].includes(path.slice(1).toLowerCase()))return "https://x.com"+path;
 if(platform==="linkedin"&&host==="linkedin.com"&&/^\/in\/[A-Za-z0-9%-]+$/.test(path))return "https://www.linkedin.com"+path+"/";
 return null;
}
async function isOwner(db,who,env){
 const emails=[env.SUPER_ADMIN_EMAIL,env.OWNER_EMAIL,"cursedrops@gmail.com"].map(x=>String(x||"").trim().toLowerCase()).filter(Boolean);
 if(emails.includes(who.email))return true;
 return !!await db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(who.id).first();
}
export async function onRequest({request,env}){
 try{
  if(!env.AIR_SNATCHER_DB)return json({error:"Social verification is unavailable."},503);
  const db=env.AIR_SNATCHER_DB,who=await identity(request,env);await schema(db);
  const route=new URL(request.url).pathname.replace(/^\/api\/social-verification\/?/,"").replace(/\/$/,"");
  if(route.startsWith("owner/")){
   if(!await isOwner(db,who,env))return json({error:"Primary Owner access is required."},403);
   if(route==="owner/queue"&&request.method==="GET"){
    const rows=await db.prepare("SELECT v.id,v.user_id,v.platform,v.profile_url,v.status,v.created_at,u.email,u.display_name FROM social_bio_verifications v JOIN users u ON u.id=v.user_id WHERE v.status='PENDING' ORDER BY v.created_at ASC LIMIT 200").all();
    return json({submissions:rows.results||[]});
   }
   if(route==="owner/review"&&request.method==="POST"){
    const b=await request.json().catch(()=>null),recordId=text(b?.id,80),status=text(b?.status,20).toUpperCase(),note=text(b?.note,500);
    if(!recordId||!["VERIFIED","REJECTED"].includes(status))return json({error:"Choose a valid request and review decision."},400);
    const row=await db.prepare("SELECT * FROM social_bio_verifications WHERE id=? AND status='PENDING'").bind(recordId).first();if(!row)return json({error:"Pending profile verification was not found."},404);
    const title=status==="VERIFIED"?"Social profile verified":"Social profile verification rejected";
    const message=status==="VERIFIED"
     ? "Your "+row.platform+" profile has been verified by the Primary Owner. You can now use it in supported Air Snatcher features."
     : "Your "+row.platform+" profile verification was rejected by the Primary Owner."+(note?" Reason: "+note:" Open Social Accounts to review the profile and submit it again if appropriate.");
    const announcementId="social-verification-"+recordId;
    await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
    const writes=[];
    if(status==="VERIFIED"){
     const path=new URL(row.profile_url).pathname.split("/").filter(Boolean),handle=row.platform==="facebook"?(path[0]||"Facebook Page"):row.platform==="instagram"?(path[0]||"Instagram creator"):(path[path.length-1]||"Social creator");
     writes.push(db.prepare("INSERT OR REPLACE INTO reward_social_accounts(id,user_id,platform,handle,profile_url,status,created_at,updated_at) VALUES (?,?,?,?,?,'VERIFIED',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)").bind(id(),row.user_id,row.platform,handle,row.profile_url));
    }
    writes.push(
     db.prepare("UPDATE social_bio_verifications SET status=?,review_note=?,reviewed_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PENDING'").bind(status,note,who.id,recordId),
     db.prepare("INSERT OR IGNORE INTO platform_announcements(id,title,message,category,created_by,recipient_count,created_at) VALUES (?,?,?,'SOCIAL',?,1,CURRENT_TIMESTAMP)").bind(announcementId,title,message,who.id),
     db.prepare("INSERT OR IGNORE INTO platform_notifications(id,user_id,announcement_id,title,message,category,created_at) VALUES (?,?,?,?,?,'SOCIAL',CURRENT_TIMESTAMP)").bind(id(),row.user_id,announcementId,title,message)
    );
    await db.batch(writes);
    return json({success:true,status,notification_created:true});
   }
   return json({error:"Owner verification route not found."},404);
  }
  const user=await db.prepare("SELECT id,role,status FROM users WHERE id=?").bind(who.id).first();
  if(!user||user.status!=="ACTIVE"||user.role!=="USER")return json({error:"Only standard User accounts can connect social profiles."},403);
  if(route==="start"||route==="verify"){const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(who.id).first();if(!accepted)return json({error:"Accept the Air Snatcher policy before verifying a social profile."},403);}
  if(route==="status"&&request.method==="GET"){
   const rows=await db.prepare("SELECT id,platform,profile_url,status,review_note,created_at FROM social_bio_verifications WHERE user_id=? ORDER BY platform").bind(who.id).all();
   const accountPlan=await connectedAccountPlan(db,who.id);
   return json({accounts:rows.results||[],account_plan:accountPlan});
  }
  if(route==="start"&&request.method==="POST"){
   const b=await request.json().catch(()=>null),platform=text(b?.platform,20).toLowerCase(),profile=normalizeProfile(platform,text(b?.profile_url,500));
   if(!["facebook","instagram","reddit","twitch","bluesky","x","linkedin"].includes(platform))return json({error:"Choose a supported social profile."},400);
   if(!profile)return json({error:"Enter a valid public "+platform+" profile URL."},400);
   const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";const random=new Uint8Array(6);crypto.getRandomValues(random);const code=Array.from(random,x=>alphabet[x%alphabet.length]).join("");
   const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(code));const hash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
   const existing=await db.prepare("SELECT id,status,profile_url FROM social_bio_verifications WHERE user_id=? AND platform=? AND profile_url=?").bind(who.id,platform,profile).first();
   if(existing?.status==="PENDING"||existing?.status==="VERIFIED")return json({error:existing.status==="PENDING"?"This profile is already awaiting Owner confirmation.":"This platform is already verified. Disconnect it before starting again."},409);
   const slot=await checkConnectedAccountSlot(db,who.id,profile,platform,!!(existing&&existing.profile_url===profile));
   if(!slot.allowed)return json({error:"Your "+slot.plan_key+" plan includes "+slot.platform_limit+" account per platform. You already have an account connected on "+platform+". Disconnect it before replacing it.",code:"SOCIAL_ACCOUNT_LIMIT",used:slot.used,limit:slot.limit,platform_used:slot.platform_used,platform_limit:slot.platform_limit,plan_key:slot.plan_key},403);
   const recordId=existing?.id||id();
   await db.prepare("INSERT INTO social_bio_verifications(id,user_id,platform,profile_url,code_hash,status,review_note,reviewed_by,created_at,updated_at) VALUES (?,?,?,?,?,'STARTED','',NULL,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP) ON CONFLICT(user_id,platform,profile_url) DO UPDATE SET code_hash=excluded.code_hash,status='STARTED',review_note='',reviewed_by=NULL,created_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP").bind(recordId,who.id,platform,profile,hash).run();
   return json({id:recordId,platform,profile_url:profile,code,status:"STARTED"});
  }
  if(route==="verify"&&request.method==="POST"){
   const b=await request.json().catch(()=>null),platform=text(b?.platform,20).toLowerCase(),code=text(b?.code,40).toUpperCase(),profile=normalizeProfile(platform,text(b?.profile_url,500));
   if(!["facebook","instagram","reddit","twitch","bluesky","x","linkedin"].includes(platform)||!profile||!/^[A-HJ-NP-Z2-9]{6}$/.test(code))return json({error:"Check the platform, public profile URL and six-character code."},400);
   const row=await db.prepare("SELECT * FROM social_bio_verifications WHERE user_id=? AND platform=?").bind(who.id,platform).first();if(!row||row.status!=="STARTED"||row.profile_url!==profile)return json({error:"Start the verification again with this exact profile URL."},409);
   const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(code)),hash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
   if(hash!==row.code_hash)return json({error:"The code does not match. Copy the current Air Snatcher code and try again."},400);
   await db.prepare("UPDATE social_bio_verifications SET status='PENDING',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='STARTED'").bind(row.id).run();
   const announcementId="social-verification-submitted-"+row.id;
   const title="Social account verification submitted";
   const message="Your "+platform+" profile ownership request has been sent to the Primary Owner. Status: Pending review. You will receive another notification when it is approved or rejected.";
   await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
   await db.batch([
    db.prepare("INSERT OR IGNORE INTO platform_announcements(id,title,message,category,created_by,recipient_count,created_at) VALUES (?,?,?,'SOCIAL',?,1,CURRENT_TIMESTAMP)").bind(announcementId,title,message,who.id),
    db.prepare("INSERT OR IGNORE INTO platform_notifications(id,user_id,announcement_id,title,message,category,created_at) VALUES (?,?,?,?,?,'SOCIAL',CURRENT_TIMESTAMP)").bind(id(),who.id,announcementId,title,message)
   ]);
   return json({success:true,status:"PENDING",notification_created:true,message:"Your profile ownership request was sent to the Primary Owner. You will be notified when it is reviewed."},202);
  }
  return json({error:"Social verification route not found."},404);
 }catch(e){const m=String(e?.message||"");const status=m==="AUTH_REQUIRED"||m==="INVALID_TOKEN"?401:m==="EMAIL_VERIFICATION_REQUIRED"?403:500;return json({error:status===500?"Social verification request failed.":m},status)}
}
