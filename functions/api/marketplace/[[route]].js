const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const id=()=>crypto.randomUUID();
const text=(v,max=2000)=>String(v??"").trim().slice(0,max);
const validHttps=value=>{try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password&&u.hostname.includes(".")}catch{return false}};
const platforms=new Set(["YouTube","Instagram","Facebook","TikTok","X","Twitch","Reddit","Bluesky","Mastodon","Snapchat","Threads","Pinterest","LinkedIn","Amazon","Flipkart","Meesho","Myntra","Nykaa","Shopify / Brand D2C Website","Telegram","Discord","Substack / Medium Blog","Product Hunt","Behance / Dribbble","Other Custom Website","Other"]);
const statuses=new Set(["OPEN","PAUSED","CLOSED"]);
function campaignPolicyViolation(title,description,requirements,deliverables){
 const brief=[title,description,requirements,...(Array.isArray(deliverables)?deliverables:[])].join(" ").toLowerCase();
 const prohibited=[
  /\b(?:buy|purchase|pay(?:ment)? for|guarantee(?:d)?)\s+(?:real\s+)?(?:\d[\d,]*(?:\.\d+)?\s+)?(?:likes?|views?|followers?|subscribers?|comments?|watch\s*time)\b/i,
  /\b(?:minimum|at least)\s+\d[\d,]*\s+(?:likes?|views?|followers?|subscribers?|comments?)\b/i,
  /\b(?:follow|like|subscribe|comment)\s*[-/]\s*for\s*[-/]\s*(?:follow|like|subscribe|comment)\b/i,
  /\b(?:follow[- ]for[- ]follow|like[- ]for[- ]like|sub(?:scribe)?[- ]for[- ]sub(?:scribe)?|comment[- ]for[- ]comment)\b/i,
  /\b(?:must|required to|should|please|kindly)\s+(?:like|subscribe|comment)\b/i,
  /\b(?:like|follow|subscribe to|comment on)\s+(?:our|the)\s+(?:account|profile|channel|page|post|brand\s+(?:account|profile|page))\b/i,
  /\b(?:fake|bought|bot)\s+(?:reviews?|followers?|subscribers?|views?|likes?)\b/i,
  /\b5[- ]star\s+(?:review|rating)\b/i
 ];
 return prohibited.some(pattern=>pattern.test(brief));
}
let marketplaceSchemaReady=false;
async function ensureSchema(db){
 if(marketplaceSchemaReady)return;
 try{await db.prepare("ALTER TABLE users ADD COLUMN plan_key TEXT NOT NULL DEFAULT 'FREE'").run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}
 await db.prepare("CREATE TABLE IF NOT EXISTS marketplace_campaigns (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,title TEXT NOT NULL,brand_name TEXT NOT NULL DEFAULT '',description TEXT NOT NULL,platforms_json TEXT NOT NULL DEFAULT '[]',deliverables_json TEXT NOT NULL DEFAULT '[]',compensation_type TEXT NOT NULL DEFAULT 'PAID',compensation_amount REAL NOT NULL DEFAULT 0,currency TEXT NOT NULL DEFAULT 'USD',slots INTEGER NOT NULL DEFAULT 1,deadline TEXT,requirements TEXT NOT NULL DEFAULT '',vip_only INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','PAUSED','CLOSED')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 try{await db.prepare("ALTER TABLE marketplace_campaigns ADD COLUMN vip_only INTEGER NOT NULL DEFAULT 0").run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}
 try{await db.prepare("ALTER TABLE marketplace_campaigns ADD COLUMN image_url TEXT NOT NULL DEFAULT ''").run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}
 for(const [column,definition] of [["authorization_basis","TEXT NOT NULL DEFAULT ''"],["authorization_url","TEXT NOT NULL DEFAULT ''"],["allowed_channels","TEXT NOT NULL DEFAULT ''"],["disclosure_type","TEXT NOT NULL DEFAULT ''"],["proof_method","TEXT NOT NULL DEFAULT ''"],["campaign_restrictions","TEXT NOT NULL DEFAULT ''"]]){try{await db.prepare("ALTER TABLE marketplace_campaigns ADD COLUMN "+column+" "+definition).run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}}
 try{await db.prepare("ALTER TABLE marketplace_campaigns ADD COLUMN creator_tier TEXT NOT NULL DEFAULT 'SMALL'").run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_marketplace_campaigns_status_created ON marketplace_campaigns(status,created_at DESC)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_marketplace_campaigns_owner ON marketplace_campaigns(owner_id,created_at DESC)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS marketplace_applications (id TEXT PRIMARY KEY,campaign_id TEXT NOT NULL REFERENCES marketplace_campaigns(id) ON DELETE CASCADE,creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,pitch TEXT NOT NULL DEFAULT '',profile_url TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'APPLIED' CHECK(status IN ('APPLIED','SHORTLISTED','ACCEPTED','DECLINED','COMPLETED')),review_note TEXT NOT NULL DEFAULT '',reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(campaign_id,creator_id))").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_marketplace_applications_creator ON marketplace_applications(creator_id,created_at DESC)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_marketplace_applications_campaign ON marketplace_applications(campaign_id,status,created_at DESC)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS marketplace_submissions (id TEXT PRIMARY KEY,application_id TEXT NOT NULL REFERENCES marketplace_applications(id) ON DELETE CASCADE,creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,proof_url TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS creator_profiles (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,headline TEXT NOT NULL DEFAULT '',bio TEXT NOT NULL DEFAULT '',niche TEXT NOT NULL DEFAULT '',portfolio_url TEXT NOT NULL DEFAULT '',website_url TEXT NOT NULL DEFAULT '',public_enabled INTEGER NOT NULL DEFAULT 1,leaderboard_opt_in INTEGER NOT NULL DEFAULT 1,verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED',updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_marketplace_submissions_application ON marketplace_submissions(application_id,created_at DESC)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS creator_audience_verifications (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,profile_url TEXT NOT NULL,claimed_count INTEGER NOT NULL DEFAULT 0,verified_count INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'PENDING',review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,reviewed_at TEXT,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS marketplace_creator_payouts (application_id TEXT PRIMARY KEY REFERENCES marketplace_applications(id) ON DELETE CASCADE,creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,country_code TEXT NOT NULL,method TEXT NOT NULL,payout_ciphertext TEXT NOT NULL,payout_iv TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS marketplace_payment_records (id TEXT PRIMARY KEY,application_id TEXT NOT NULL UNIQUE REFERENCES marketplace_applications(id) ON DELETE CASCADE,brand_id TEXT NOT NULL REFERENCES users(id),creator_id TEXT NOT NULL REFERENCES users(id),amount REAL NOT NULL,currency TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'AWAITING_PAYMENT',approved_at TEXT NOT NULL,due_at TEXT NOT NULL,paid_marked_at TEXT,transaction_reference TEXT NOT NULL DEFAULT '',creator_confirmed_at TEXT,disputed_at TEXT,dispute_reason TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS marketplace_payment_events (id TEXT PRIMARY KEY,payment_id TEXT NOT NULL REFERENCES marketplace_payment_records(id) ON DELETE CASCADE,actor_id TEXT NOT NULL REFERENCES users(id),event_type TEXT NOT NULL,details_json TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS marketplace_brand_compliance (brand_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,status TEXT NOT NULL DEFAULT 'CLEAR',reason TEXT NOT NULL DEFAULT '',updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS marketplace_campaign_terms (campaign_id TEXT PRIMARY KEY REFERENCES marketplace_campaigns(id) ON DELETE CASCADE,brand_id TEXT NOT NULL REFERENCES users(id),terms_version TEXT NOT NULL,accepted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS marketplace_brand_profiles (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,business_name TEXT NOT NULL,website_url TEXT NOT NULL,country_code TEXT NOT NULL,business_type TEXT NOT NULL,contact_name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED','SUSPENDED')),review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 try{await db.prepare("ALTER TABLE marketplace_brand_profiles ADD COLUMN primary_brand_name TEXT NOT NULL DEFAULT ''").run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}
 try{await db.prepare("ALTER TABLE marketplace_brand_profiles ADD COLUMN primary_brand_website TEXT NOT NULL DEFAULT ''").run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_marketplace_brand_profiles_status ON marketplace_brand_profiles(status,updated_at DESC)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS marketplace_owned_brands (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,brand_name TEXT NOT NULL,website_url TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED','SUSPENDED')),review_note TEXT NOT NULL DEFAULT '',is_primary INTEGER NOT NULL DEFAULT 0,reviewed_by TEXT,reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_marketplace_owned_brands_owner ON marketplace_owned_brands(owner_id,status,created_at DESC)").run();
 try{await db.prepare("ALTER TABLE marketplace_campaigns ADD COLUMN owned_brand_id TEXT NOT NULL DEFAULT ''").run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}
 for(const [column,definition] of [["authorization_review_status","TEXT NOT NULL DEFAULT 'APPROVED'"],["authorization_review_note","TEXT NOT NULL DEFAULT ''"],["authorization_reviewed_by","TEXT"],["authorization_reviewed_at","TEXT"]]){try{await db.prepare("ALTER TABLE marketplace_campaigns ADD COLUMN "+column+" "+definition).run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}}
 await db.prepare("CREATE TABLE IF NOT EXISTS marketplace_admin_notifications (id TEXT PRIMARY KEY,admin_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,brand_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_marketplace_admin_notifications_admin ON marketplace_admin_notifications(admin_user_id,read_at,created_at DESC)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS marketplace_reward_rules (currency TEXT PRIMARY KEY,small_min REAL NOT NULL DEFAULT 0,premium_min REAL NOT NULL DEFAULT 0,active INTEGER NOT NULL DEFAULT 0,updated_by TEXT,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 const rewardCurrencies=["USD","INR","GBP","EUR","AUD","CAD","NZD","SGD","AED","SAR","JPY","CNY","HKD","CHF","SEK","NOK","DKK","ZAR","BRL","MXN","KRW","IDR","MYR","THB","PHP","PKR","BDT","LKR","NGN","KES"],rewardDefaults={INR:[10,500],USD:[0.25,6],GBP:[0.2,5],EUR:[0.25,5],AED:[1,20]};
 for(const currency of rewardCurrencies){const preset=rewardDefaults[currency]||[0,0];await db.prepare("INSERT OR IGNORE INTO marketplace_reward_rules(currency,small_min,premium_min,active) VALUES(?,?,?,?)").bind(currency,preset[0],preset[1],preset[0]>0?1:0).run();}
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_marketplace_payment_due ON marketplace_payment_records(status,due_at)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_marketplace_payment_brand ON marketplace_payment_records(brand_id,status,created_at DESC)").run();
 try{await db.prepare("ALTER TABLE marketplace_submissions ADD COLUMN screenshot_url TEXT NOT NULL DEFAULT ''").run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}

 marketplaceSchemaReady=true;
}
async function identity(request,env){
 const h=request.headers.get("Authorization")||"";
 if(!h.startsWith("Bearer "))throw Object.assign(new Error("Please sign in to continue."),{status:401});
 const token=h.slice(7),key=env.FIREBASE_API_KEY,project=env.FIREBASE_PROJECT_ID;
 if(!token||token.length>10000)throw Object.assign(new Error("Your sign-in session is invalid. Please sign in again."),{status:401});
 if(!key||!project)throw Object.assign(new Error("Firebase authentication is not configured."),{status:503});
 let response;
 try{response=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key="+encodeURIComponent(key),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken:token})})}catch{throw Object.assign(new Error("Could not verify your sign-in. Please retry."),{status:503})}
 const data=await response.json().catch(()=>({}));
 const u=data.users?.[0];
 if(!response.ok||!u?.localId||u.disabled===true)throw Object.assign(new Error("Your sign-in session is invalid. Please sign in again."),{status:401});
 try{const parts=token.split(".");if(parts.length!==3)throw new Error();const payload=JSON.parse(atob(parts[1].replace(/-/g,"+").replace(/_/g,"/")));if(payload.aud!==project||payload.iss!=="https://securetoken.google.com/"+project||payload.sub!==u.localId)throw new Error();}catch{throw Object.assign(new Error("Your sign-in session is invalid. Please sign in again."),{status:401})}
 if(!u.emailVerified)throw Object.assign(new Error("Please verify your email before using the marketplace."),{status:403});
 return {id:u.localId,email:String(u.email||"").toLowerCase(),name:u.displayName||"",emailVerified:true};
}
async function standardUser(db,who,allowOwnerRead=false){
 // Idempotently provision a verified Firebase identity, matching the main API.
 // INSERT OR IGNORE preserves existing account roles, wallet and user data.
 await db.prepare("INSERT OR IGNORE INTO users (id,email,password_hash,display_name,role,status) VALUES (?,?, 'FIREBASE_AUTH',?,'USER','ACTIVE')").bind(who.id,who.email,who.name).run();
 const user=await db.prepare("SELECT id,email,display_name,status,role,COALESCE(plan_key,'FREE') AS plan_key FROM users WHERE id=?").bind(who.id).first();
 if(!user||user.status!=="ACTIVE"||(user.role!=="USER"&&!allowOwnerRead))throw Object.assign(new Error("An active standard User account is required."),{status:403});
 const owner=await db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(who.id).first();
 const staff=await db.prepare("SELECT user_id FROM staff_role_assignments WHERE user_id=? AND status='ACTIVE'").bind(who.id).first();
 if(staff||(owner&&!allowOwnerRead)||(!owner&&allowOwnerRead))throw Object.assign(new Error("Owner preview is read-only; use a standard User account for marketplace actions."),{status:403});
 return user;
}
function youtubeVideoId(value){try{const u=new URL(String(value||"")),host=u.hostname.toLowerCase().replace(/^www\./,""),parts=u.pathname.split("/").filter(Boolean);let video="";if(host==="youtu.be")video=parts[0]||"";else if(["youtube.com","m.youtube.com","music.youtube.com","youtube-nocookie.com"].includes(host))video=u.searchParams.get("v")||(["shorts","embed","live"].includes(parts[0])?parts[1]||"":"");return /^[A-Za-z0-9_-]{11}$/.test(video)?video:""}catch{return ""}}
function resolveTaskThumbnail(task){const saved=text(task?.thumbnail_url||task?.image_url,2048),video=youtubeVideoId(task?.reference_url||task?.target_url||saved);if(video&&/(youtube\.com|youtu\.be)/i.test(saved))return "https://img.youtube.com/vi/"+video+"/hqdefault.jpg";if(saved&&validHttps(saved)){try{const host=new URL(saved).hostname.toLowerCase();if(!/(^|\.)(instagram|facebook|tiktok|x|twitter|reddit)\.com$/.test(host))return saved}catch{}}return video?"https://img.youtube.com/vi/"+video+"/hqdefault.jpg":""}
const safeCampaign=row=>({...row,thumbnail_url:resolveTaskThumbnail(row),platforms:JSON.parse(row.platforms_json||"[]"),deliverables:JSON.parse(row.deliverables_json||"[]"),platforms_json:undefined,deliverables_json:undefined});
const payoutKey=async env=>{const raw=String(env.PAYOUT_ENCRYPTION_KEY||"").trim();if(!raw)throw Object.assign(new Error("Secure payout storage is not configured."),{status:503});let bytes;try{bytes=Uint8Array.from(atob(raw),c=>c.charCodeAt(0))}catch{throw Object.assign(new Error("Payout encryption key is invalid."),{status:503})}if(bytes.length!==32)throw Object.assign(new Error("Payout encryption key must decode to exactly 32 bytes."),{status:503});return crypto.subtle.importKey("raw",bytes,{name:"AES-GCM"},false,["encrypt","decrypt"])};
const encryptPayout=async(env,value)=>{const key=await payoutKey(env),iv=crypto.getRandomValues(new Uint8Array(12)),plain=new TextEncoder().encode(JSON.stringify(value)),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,plain);return{iv:btoa(String.fromCharCode(...iv)),ciphertext:btoa(String.fromCharCode(...new Uint8Array(cipher)))}};
const decryptPayout=async(env,row)=>{const key=await payoutKey(env),iv=Uint8Array.from(atob(row.payout_iv),c=>c.charCodeAt(0)),cipher=Uint8Array.from(atob(row.payout_ciphertext),c=>c.charCodeAt(0)),plain=await crypto.subtle.decrypt({name:"AES-GCM",iv},key,cipher);return JSON.parse(new TextDecoder().decode(plain))};
async function refreshPaymentCompliance(db){
 await db.prepare("UPDATE marketplace_payment_records SET status='OVERDUE',updated_at=CURRENT_TIMESTAMP WHERE status='AWAITING_PAYMENT' AND due_at<=datetime('now')").run();
 await db.prepare("INSERT INTO marketplace_brand_compliance(brand_id,status,reason,updated_at) SELECT DISTINCT brand_id,'RESTRICTED_OVERDUE','A creator payment passed its 48-hour deadline.',CURRENT_TIMESTAMP FROM marketplace_payment_records WHERE status='OVERDUE' ON CONFLICT(brand_id) DO UPDATE SET status='RESTRICTED_OVERDUE',reason=excluded.reason,updated_at=CURRENT_TIMESTAMP").run();
 await db.prepare("INSERT INTO marketplace_brand_compliance(brand_id,status,reason,updated_at) SELECT DISTINCT brand_id,'RESTRICTED_DISPUTE','A creator payment is disputed.',CURRENT_TIMESTAMP FROM marketplace_payment_records WHERE status='DISPUTED' ON CONFLICT(brand_id) DO UPDATE SET status='RESTRICTED_DISPUTE',reason=excluded.reason,updated_at=CURRENT_TIMESTAMP").run();
 await db.prepare("UPDATE marketplace_brand_compliance SET status='CLEAR',reason='',updated_at=CURRENT_TIMESTAMP WHERE status<>'CLEAR' AND NOT EXISTS(SELECT 1 FROM marketplace_payment_records p WHERE p.brand_id=marketplace_brand_compliance.brand_id AND p.status IN ('OVERDUE','DISPUTED'))").run();
}
const addPaymentEvent=(db,pid,actor,event,details={})=>db.prepare("INSERT INTO marketplace_payment_events(id,payment_id,actor_id,event_type,details_json) VALUES(?,?,?,?,?)").bind(id(),pid,actor,event,JSON.stringify(details)).run();

export async function onRequest({request,env}){
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":new URL(request.url).origin,"Access-Control-Allow-Methods":"GET,POST,PATCH,OPTIONS","Access-Control-Allow-Headers":"Authorization,Content-Type"}});
 if(!env.AIR_SNATCHER_DB)return json({error:"Cloudflare D1 binding AIR_SNATCHER_DB is not configured."},503);
 const db=env.AIR_SNATCHER_DB;
 try{
  const who=await identity(request,env);
  const parts=new URL(request.url).pathname.replace(/^\/api\/marketplace\/?/,"").split("/").filter(Boolean).map(decodeURIComponent);
  const route=parts.join("/");
  if(route.startsWith("admin/")){
   const owner=await db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(who.id).first();
   if(!owner)return json({error:"Primary Super Admin access is required."},403);
   await ensureSchema(db);
   await refreshPaymentCompliance(db);
   if(route==="admin/health"&&request.method==="GET"){
    try{
     const probe={probe:"AIR-SNATCHER-PAYOUT-KEY-CHECK",created_at:new Date().toISOString()};
     const encrypted=await encryptPayout(env,probe),restored=await decryptPayout(env,{payout_iv:encrypted.iv,payout_ciphertext:encrypted.ciphertext});
     if(JSON.stringify(restored)!==JSON.stringify(probe))throw new Error("Encryption round-trip check failed.");
     return json({database:"READY",schema:"READY",payout_encryption:"READY",algorithm:"AES-256-GCM",minimum_followers:500,premium_minimum_followers:10000,payment_sla_hours:48});
    }catch(error){
     return json({database:"READY",schema:"READY",payout_encryption:"NOT_READY",reason:/not configured/i.test(error.message)?"PAYOUT_ENCRYPTION_KEY is missing.":/invalid|decode|32 bytes/i.test(error.message)?"PAYOUT_ENCRYPTION_KEY must be valid Base64 for exactly 32 random bytes.":"Payout encryption self-test failed.",minimum_followers:500,payment_sla_hours:48});
    }
   }
   if(route==="admin/reward-rules"&&request.method==="GET"){
    const rows=await db.prepare("SELECT currency,small_min,premium_min,active,updated_at FROM marketplace_reward_rules ORDER BY currency").all();return json({rules:rows.results||[]});
   }
   if(route==="admin/reward-rules"&&request.method==="PATCH"){
    const b=await request.json().catch(()=>({})),rules=Array.isArray(b.rules)?b.rules:[];
    if(!rules.length||rules.length>40)return json({error:"Submit currency reward settings to save."},400);
    for(const rule of rules){const currency=String(rule.currency||"").toUpperCase(),small=Number(rule.small_min),premium=Number(rule.premium_min),active=rule.active===true||rule.active===1;
     if(!["USD","INR","GBP","EUR","AUD","CAD","NZD","SGD","AED","SAR","JPY","CNY","HKD","CHF","SEK","NOK","DKK","ZAR","BRL","MXN","KRW","IDR","MYR","THB","PHP","PKR","BDT","LKR","NGN","KES"].includes(currency)||!Number.isFinite(small)||!Number.isFinite(premium)||small<0||premium<0||small>1000000||premium>1000000||(active&&(small<=0||premium<=small)))return json({error:"Enabled currencies need a Small minimum above zero and a Premium minimum greater than Small."},400);}
    for(const rule of rules){await db.prepare("INSERT INTO marketplace_reward_rules(currency,small_min,premium_min,active,updated_by,updated_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(currency) DO UPDATE SET small_min=excluded.small_min,premium_min=excluded.premium_min,active=excluded.active,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP").bind(String(rule.currency).toUpperCase(),Number(rule.small_min),Number(rule.premium_min),rule.active===true||rule.active===1?1:0,who.id).run();}
    const saved=await db.prepare("SELECT currency,small_min,premium_min,active,updated_at FROM marketplace_reward_rules ORDER BY currency").all();return json({success:true,rules:saved.results||[]});
   }
   if(route==="admin/authorization-reviews"&&request.method==="GET"){
   const rows=await db.prepare("SELECT c.id,c.title,c.brand_name,c.authorization_basis,c.authorization_url,c.allowed_channels,c.disclosure_type,c.proof_method,c.campaign_restrictions,c.description,c.created_at,c.owner_id,u.email AS owner_email,p.business_name AS parent_company FROM marketplace_campaigns c JOIN users u ON u.id=c.owner_id LEFT JOIN marketplace_brand_profiles p ON p.user_id=c.owner_id WHERE c.authorization_review_status='PENDING' AND c.status='PAUSED' ORDER BY c.created_at ASC LIMIT 300").all();return json({campaigns:rows.results||[]});
  }
  const campaignAuthorizationAdmin=route.match(/^admin\/campaign-authorization\/([a-f0-9-]+)$/i);
  if(campaignAuthorizationAdmin&&request.method==="PATCH"){
   const b=await request.json().catch(()=>({})),decision=String(b.status||"");if(!["APPROVED","REJECTED"].includes(decision))return json({error:"Choose APPROVED or REJECTED."},400);
   const current=await db.prepare("SELECT id,owner_id,title,brand_name,authorization_review_status,status FROM marketplace_campaigns WHERE id=?").bind(campaignAuthorizationAdmin[1]).first();if(!current)return json({error:"Campaign not found."},404);
   if(current.authorization_review_status!=="PENDING"||current.status!=="PAUSED")return json({error:"This campaign is no longer awaiting authorization review."},409);
   if(decision==="APPROVED"){const company=await db.prepare("SELECT 1 AS ok FROM marketplace_brand_profiles WHERE user_id=? AND status='APPROVED'").bind(current.owner_id).first();if(!company)return json({error:"The parent company profile is no longer approved. Campaign cannot be published."},403);const compliance=await db.prepare("SELECT status,reason FROM marketplace_brand_compliance WHERE brand_id=?").bind(current.owner_id).first();if(compliance&&compliance.status!=="CLEAR")return json({error:"Resolve overdue or disputed creator payments before publishing this campaign.",code:compliance.status,reason:compliance.reason},403);}
   const nextCampaignStatus=decision==="APPROVED"?"OPEN":"CLOSED";
   const changed=await db.prepare("UPDATE marketplace_campaigns SET authorization_review_status=?,authorization_review_note=?,authorization_reviewed_by=?,authorization_reviewed_at=CURRENT_TIMESTAMP,status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND authorization_review_status='PENDING'").bind(decision,text(b.note,1000),who.id,nextCampaignStatus,current.id).run();if(!(changed.meta?.changes>0))return json({error:"Campaign authorization review could not be saved."},409);
   await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
   const aid="marketplace-campaign-auth-"+crypto.randomUUID(),title=decision==="APPROVED"?"Third-party campaign authorization approved":"Third-party campaign authorization rejected",message=decision==="APPROVED"?"Your campaign '"+current.title+"' for "+current.brand_name+" passed the authorization review and is now open for creator applications.":"Your campaign '"+current.title+"' for "+current.brand_name+" was not approved and has been closed. "+(text(b.note,1000)?"Review note: "+text(b.note,1000):"Contact support for clarification.");
   await db.batch([db.prepare("INSERT INTO platform_announcements(id,title,message,category,created_by,recipient_count) VALUES(?,?,?,'MARKETPLACE',?,1)").bind(aid,title,message,who.id),db.prepare("INSERT OR IGNORE INTO platform_notifications(id,user_id,announcement_id,title,message,category) VALUES(?,?,?,?,?,'MARKETPLACE')").bind(crypto.randomUUID(),current.owner_id,aid,title,message)]);
   return json({success:true,status:decision,campaign_status:nextCampaignStatus});
  }
  if(route==="admin/owned-brands"&&request.method==="GET"){
   const rows=await db.prepare("SELECT b.*,u.email AS owner_email,p.business_name AS parent_company,p.website_url AS company_website FROM marketplace_owned_brands b JOIN users u ON u.id=b.owner_id LEFT JOIN marketplace_brand_profiles p ON p.user_id=b.owner_id ORDER BY CASE b.status WHEN 'PENDING' THEN 0 ELSE 1 END,b.created_at DESC LIMIT 500").all();
   return json({owned_brands:rows.results||[]});
  }
  const ownedBrandAdmin=route.match(/^admin\/owned-brands\/([A-Za-z0-9_-]+)$/);
  if(ownedBrandAdmin&&request.method==="PATCH"){
   const b=await request.json().catch(()=>({})),status=String(b.status||"");if(!["APPROVED","REJECTED","SUSPENDED"].includes(status))return json({error:"Choose APPROVED, REJECTED or SUSPENDED."},400);
   const changed=await db.prepare("UPDATE marketplace_owned_brands SET status=?,review_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,text(b.note,1000),who.id,ownedBrandAdmin[1]).run();if(!(changed.meta?.changes>0))return json({error:"Company brand not found."},404);
   const saved=await db.prepare("SELECT owner_id,brand_name,status,review_note FROM marketplace_owned_brands WHERE id=?").bind(ownedBrandAdmin[1]).first();if(!saved||saved.status!==status)return json({error:"Brand review could not be confirmed in D1."},500);
   await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
   const aid="marketplace-owned-brand-"+crypto.randomUUID(),title=status==="APPROVED"?"Company brand approved":status==="REJECTED"?"Company brand needs changes":"Company brand suspended",message=status==="APPROVED"?"Your company brand "+saved.brand_name+" is approved and can be selected for self-promotion campaigns.":status==="REJECTED"?"Your company brand "+saved.brand_name+" was not approved. "+(text(b.note,1000)?"Review note: "+text(b.note,1000):"Please update the details and resubmit."):"Your company brand "+saved.brand_name+" has been suspended.";
   await db.batch([db.prepare("INSERT INTO platform_announcements(id,title,message,category,created_by,recipient_count) VALUES(?,?,? ,'MARKETPLACE',?,1)").bind(aid,title,message,who.id),db.prepare("INSERT OR IGNORE INTO platform_notifications(id,user_id,announcement_id,title,message,category) VALUES(?,?,?,?,?,'MARKETPLACE')").bind(crypto.randomUUID(),saved.owner_id,aid,title,message)]);
   return json({success:true,owned_brand:saved});
  }
  if(route==="admin/brand-notifications"&&request.method==="GET"){
    await db.prepare("INSERT INTO marketplace_admin_notifications(id,admin_user_id,brand_user_id,title,message) SELECT lower(hex(randomblob(16))),pa.user_id,b.user_id,'Brand registration awaiting review',b.business_name||' has a pending brand profile awaiting Primary Super Admin review.' FROM primary_admins pa JOIN marketplace_brand_profiles b ON b.status='PENDING' WHERE pa.status='ACTIVE' AND pa.user_id=? AND NOT EXISTS(SELECT 1 FROM marketplace_admin_notifications n WHERE n.admin_user_id=pa.user_id AND n.brand_user_id=b.user_id)").bind(who.id).run();
    const rows=await db.prepare("SELECT n.id,n.brand_user_id,n.title,n.message,n.created_at,n.read_at,b.business_name,u.email AS brand_email FROM marketplace_admin_notifications n LEFT JOIN marketplace_brand_profiles b ON b.user_id=n.brand_user_id LEFT JOIN users u ON u.id=n.brand_user_id WHERE n.admin_user_id=? ORDER BY n.created_at DESC LIMIT 100").bind(who.id).all();
    const unread=await db.prepare("SELECT COUNT(*) AS total FROM marketplace_admin_notifications WHERE admin_user_id=? AND read_at IS NULL").bind(who.id).first();
    return json({notifications:rows.results||[],unread_count:Number(unread?.total||0)});
   }
   const brandNoticeRead=route.match(/^admin\/brand-notifications\/([A-Za-z0-9_-]+)\/read$/);
   if(brandNoticeRead&&request.method==="POST"){
    const result=await db.prepare("UPDATE marketplace_admin_notifications SET read_at=CURRENT_TIMESTAMP WHERE id=? AND admin_user_id=? AND read_at IS NULL").bind(brandNoticeRead[1],who.id).run();
    return json({success:true,marked_read:Number(result.meta?.changes||0)});
   }
   if(route==="admin/brand-profiles"&&request.method==="GET"){
    const rows=await db.prepare("SELECT b.*,u.display_name AS account_name,u.email AS account_email FROM marketplace_brand_profiles b JOIN users u ON u.id=b.user_id ORDER BY CASE b.status WHEN 'PENDING' THEN 0 ELSE 1 END,b.updated_at DESC LIMIT 300").all();
    return json({brand_profiles:rows.results||[]});
   }
   const brandProfileAdmin=route.match(/^admin\/brand-profiles\/([A-Za-z0-9_-]+)$/);
   if(brandProfileAdmin&&request.method==="PATCH"){
    const b=await request.json().catch(()=>({})),status=String(b.status||"");
    if(!["APPROVED","REJECTED","SUSPENDED"].includes(status))return json({error:"Choose APPROVED, REJECTED or SUSPENDED."},400);
    const changed=await db.prepare("UPDATE marketplace_brand_profiles SET status=?,review_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(status,text(b.note,1000),who.id,brandProfileAdmin[1]).run();
    if(!(changed.meta?.changes>0))return json({error:"Brand profile not found."},404);
    if(status==="REJECTED"||status==="SUSPENDED")await db.prepare("UPDATE marketplace_campaigns SET status='PAUSED',updated_at=CURRENT_TIMESTAMP WHERE owner_id=? AND status='OPEN'").bind(brandProfileAdmin[1]).run();
    const saved=await db.prepare("SELECT status,review_note,updated_at FROM marketplace_brand_profiles WHERE user_id=?").bind(brandProfileAdmin[1]).first();
    if(!saved||saved.status!==status)return json({error:"Brand review could not be confirmed in D1."},500);
    if(status==="APPROVED"){
     const existing=await db.prepare("SELECT id FROM marketplace_owned_brands WHERE owner_id=? AND is_primary=1 LIMIT 1").bind(brandProfileAdmin[1]).first();
     if(!existing){const profile=await db.prepare("SELECT business_name,primary_brand_name,primary_brand_website,website_url,description FROM marketplace_brand_profiles WHERE user_id=?").bind(brandProfileAdmin[1]).first();if(profile)await db.prepare("INSERT INTO marketplace_owned_brands(id,owner_id,brand_name,website_url,description,status,is_primary,reviewed_by,reviewed_at) VALUES(?,?,?,?,?,'APPROVED',1,?,CURRENT_TIMESTAMP)").bind(id(),brandProfileAdmin[1],(profile.primary_brand_name||profile.business_name),(profile.primary_brand_website||profile.website_url),profile.description||"",who.id).run();}
    }
    await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
    const decisionAnnouncementId="marketplace-brand-decision-"+crypto.randomUUID();
    const decisionTitle=status==="APPROVED"?"Brand profile approved":status==="REJECTED"?"Brand profile needs changes":"Brand profile suspended";
    const decisionMessage=status==="APPROVED"?"Your brand profile has been approved. You can now publish campaigns in the creator marketplace.":status==="REJECTED"?"Your brand profile was not approved. "+(text(b.note,1000)?"Review note: "+text(b.note,1000):"Please review your details and contact support."):"Your brand profile has been suspended. Contact Primary Super Admin support.";
    await db.batch([
     db.prepare("INSERT INTO platform_announcements(id,title,message,category,created_by,recipient_count) VALUES(?,?,?,'IMPORTANT',?,1)").bind(decisionAnnouncementId,decisionTitle,decisionMessage,who.id),
     db.prepare("INSERT INTO platform_notifications(id,user_id,announcement_id,title,message,category) VALUES(?,?,?,?,?,'IMPORTANT')").bind(crypto.randomUUID(),brandProfileAdmin[1],decisionAnnouncementId,decisionTitle,decisionMessage)
    ]);
    await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(id(),who.id,"MARKETPLACE_BRAND_PROFILE_REVIEWED","MARKETPLACE_BRAND_PROFILE",brandProfileAdmin[1],JSON.stringify({status,note:text(b.note,1000)})).run();
    return json({success:true,status:saved.status,review_note:saved.review_note,updated_at:saved.updated_at});
   }
   if(route==="admin/audience-verifications"&&request.method==="GET"){
    const rows=await db.prepare("SELECT v.*,u.display_name,u.email FROM creator_audience_verifications v JOIN users u ON u.id=v.user_id ORDER BY CASE v.status WHEN 'PENDING' THEN 0 ELSE 1 END,v.updated_at DESC LIMIT 300").all();return json({verifications:rows.results||[]});
   }
   const audienceAdmin=route.match(/^admin\/audience-verifications\/([a-f0-9-]+)$/i);
   if(audienceAdmin&&request.method==="PATCH"){
    const b=await request.json().catch(()=>({})),status=String(b.status||"");if(!["APPROVED","REJECTED"].includes(status))return json({error:"Choose APPROVED or REJECTED."},400);
    const count=Number(b.verified_count);if(status==="APPROVED"&&(!Number.isInteger(count)||count<500||count>1000000000))return json({error:"Approved follower count must be at least 500 for Small Creator eligibility."},400);
    const changed=await db.prepare("UPDATE creator_audience_verifications SET status=?,verified_count=?,review_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND status='PENDING'").bind(status,status==="APPROVED"?count:0,text(b.note,1000),who.id,audienceAdmin[1]).run();if(!(changed.meta?.changes>0))return json({error:"Pending verification request not found. Refresh the queue before reviewing it."},404);const saved=await db.prepare("SELECT status,verified_count,review_note,updated_at FROM creator_audience_verifications WHERE user_id=?").bind(audienceAdmin[1]).first();if(!saved||saved.status!==status||Number(saved.verified_count)!==(status==="APPROVED"?count:0))return json({error:"Verification decision could not be confirmed in D1."},500);return json({success:true,status:saved.status,verified_count:Number(saved.verified_count||0),eligible:saved.status==="APPROVED"&&Number(saved.verified_count||0)>=500,updated_at:saved.updated_at});
   }
   if(route==="admin/payments"&&request.method==="GET"){
    const rows=await db.prepare("SELECT p.*,bu.display_name AS brand_name,cu.display_name AS creator_name,c.title AS campaign_title FROM marketplace_payment_records p JOIN users bu ON bu.id=p.brand_id JOIN users cu ON cu.id=p.creator_id JOIN marketplace_applications a ON a.id=p.application_id JOIN marketplace_campaigns c ON c.id=a.campaign_id WHERE p.status IN ('OVERDUE','DISPUTED') ORDER BY p.updated_at DESC LIMIT 300").all();return json({payments:rows.results||[]});
   }
   const paymentAdmin=route.match(/^admin\/payments\/([a-f0-9-]+)$/i);
   if(paymentAdmin&&request.method==="PATCH"){
    const b=await request.json().catch(()=>({})),status=String(b.status||"");if(!["AWAITING_PAYMENT","SETTLED"].includes(status))return json({error:"Choose AWAITING_PAYMENT (brand must still pay) or SETTLED (settlement verified)."},400);
    const row=await db.prepare("SELECT id,status FROM marketplace_payment_records WHERE id=? AND status IN ('OVERDUE','DISPUTED')").bind(paymentAdmin[1]).first();if(!row)return json({error:"Overdue/disputed payment not found."},404);
    await db.prepare("UPDATE marketplace_payment_records SET status=?,dispute_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,status==="SETTLED"?"Resolved by Primary Super Admin":"",paymentAdmin[1]).run();
    if(status==="SETTLED")await db.prepare("UPDATE marketplace_applications SET status='COMPLETED',updated_at=CURRENT_TIMESTAMP WHERE id=(SELECT application_id FROM marketplace_payment_records WHERE id=?)").bind(paymentAdmin[1]).run();
    await addPaymentEvent(db,paymentAdmin[1],who.id,"OWNER_RESOLVED_PAYMENT",{status,note:text(b.note,1000)});
    await refreshPaymentCompliance(db);return json({success:true,status});
   }
   if(route==="admin/campaigns"&&request.method==="GET"){
    const rows=await db.prepare("SELECT c.*,u.display_name AS owner_name,u.email AS owner_email,(SELECT COUNT(*) FROM marketplace_applications a WHERE a.campaign_id=c.id) AS applicant_count FROM marketplace_campaigns c JOIN users u ON u.id=c.owner_id ORDER BY c.created_at DESC LIMIT 300").all();
    return json({campaigns:(rows.results||[]).map(safeCampaign)});
   }
   const adminCampaign=route.match(/^admin\/campaigns\/([a-f0-9-]+)$/i);
   if(adminCampaign&&request.method==="PATCH"){
    const b=await request.json().catch(()=>({})),status=statuses.has(b.status)?b.status:"";
    if(!status)return json({error:"Choose a valid campaign status."},400);
    const current=await db.prepare("SELECT owner_id,authorization_review_status FROM marketplace_campaigns WHERE id=?").bind(adminCampaign[1]).first();if(!current)return json({error:"Marketplace campaign not found."},404);
    if(status==="OPEN"&&current.authorization_review_status!=="APPROVED")return json({error:"Affiliate / third-party campaigns must pass the dedicated authorization review before they can be opened.",code:"AUTHORIZATION_REVIEW_REQUIRED"},403);
    if(status==="OPEN"){const approved=await db.prepare("SELECT 1 AS ok FROM marketplace_brand_profiles WHERE user_id=? AND status='APPROVED'").bind(current.owner_id).first();if(!approved)return json({error:"A currently approved parent company profile is required to open this campaign."},403);const compliance=await db.prepare("SELECT status,reason FROM marketplace_brand_compliance WHERE brand_id=?").bind(current.owner_id).first();if(compliance&&compliance.status!=="CLEAR")return json({error:"Resolve the brand's overdue or disputed creator payment before reopening campaigns.",code:compliance.status,reason:compliance.reason},403);}
    const changed=await db.prepare("UPDATE marketplace_campaigns SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,adminCampaign[1]).run();
    if(!(changed.meta?.changes>0))return json({error:"Marketplace campaign not found."},404);
    await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(id(),who.id,"MARKETPLACE_CAMPAIGN_MODERATED","MARKETPLACE_CAMPAIGN",adminCampaign[1],JSON.stringify({status})).run();
    return json({success:true});
   }
   return json({error:"Primary marketplace route not found."},404);
  }
  await ensureSchema(db);
  await refreshPaymentCompliance(db);
  const ownerRow=await db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(who.id).first();const ownerPreview=!!ownerRow&&request.method==="GET"&&["campaigns","mine"].includes(route);const user=await standardUser(db,who,ownerPreview);
  const planDefaults={FREE:{campaigns:5,creator_slots:2,applications_monthly:2},PREMIUM:{campaigns:3,creator_slots:10,applications_monthly:15},PREMIUM_PLUS:{campaigns:10,creator_slots:25,applications_monthly:0},ULTIMATE_PREMIUM:{campaigns:25,creator_slots:50,applications_monthly:0},ULTRA_ULTIMATE_PREMIUM:{campaigns:50,creator_slots:100,applications_monthly:0},PREMIUM_PLUS_PLUS:{campaigns:10000,creator_slots:10000,applications_monthly:0}};
  const entitlement=await db.prepare("SELECT plan_key,status,expires_at FROM user_entitlements WHERE user_id=?").bind(user.id).first();
  if(entitlement&&entitlement.status==="ACTIVE"&&(!entitlement.expires_at||Date.parse(entitlement.expires_at)>Date.now()))user.plan_key=entitlement.plan_key;
  else if(entitlement&&entitlement.status==="ACTIVE"&&entitlement.expires_at&&Date.parse(entitlement.expires_at)<=Date.now()){await db.prepare("UPDATE user_entitlements SET status='EXPIRED',updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND status='ACTIVE'").bind(user.id).run();await db.prepare("UPDATE users SET plan_key='FREE',plan_tier='FREE',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(user.id).run();user.plan_key="FREE";}
  let configuredPlanLimits={};try{const catalog=await db.prepare("SELECT limits_json FROM plan_catalog WHERE plan_key=? AND active=1").bind(String(user.plan_key||"FREE").toUpperCase()).first();configuredPlanLimits=JSON.parse(catalog?.limits_json||"{}")}catch{}
  const planLimits={...(planDefaults[String(user.plan_key||"FREE").toUpperCase()]||planDefaults.FREE),...configuredPlanLimits};
  const isVipCreator=String(user.plan_key||"FREE").toUpperCase()!=="FREE";
  const brandProfile=await db.prepare("SELECT user_id,business_name,primary_brand_name,primary_brand_website,website_url,country_code,business_type,contact_name,description,status,review_note,updated_at FROM marketplace_brand_profiles WHERE user_id=?").bind(user.id).first();
  if(route==="brand-profile"&&request.method==="GET")return json({brand_profile:brandProfile||null});
  if(route==="brand-profile"&&request.method==="POST"){
   const b=await request.json().catch(()=>({})),business=text(b.business_name,120),primaryBrand=text(b.primary_brand_name,120),primaryBrandWebsite=text(b.primary_brand_website,500),website=text(b.website_url,500),country=text(b.country_code,2).toUpperCase(),type=text(b.business_type,80),contact=text(b.contact_name,100),description=text(b.description,1500);
   if(business.length<2||primaryBrand.length<2||!validHttps(primaryBrandWebsite)||!validHttps(website)||!/^[A-Z]{2}$/.test(country)||type.length<2||contact.length<2)return json({error:"Enter the parent company, primary brand name, public HTTPS website, country, business type and contact name."},400);
   if(brandProfile?.status==="APPROVED")return json({error:"Your brand profile is already approved. Contact support if its business details need to change."},409);
   if(brandProfile?.status==="SUSPENDED")return json({error:"This brand profile is suspended. Contact Primary Super Admin support."},403);
   await db.prepare("INSERT INTO marketplace_brand_profiles(user_id,business_name,primary_brand_name,primary_brand_website,website_url,country_code,business_type,contact_name,description,status,review_note,reviewed_by,reviewed_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,'PENDING','',NULL,NULL,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET business_name=excluded.business_name,primary_brand_name=excluded.primary_brand_name,primary_brand_website=excluded.primary_brand_website,website_url=excluded.website_url,country_code=excluded.country_code,business_type=excluded.business_type,contact_name=excluded.contact_name,description=excluded.description,status='PENDING',review_note='',reviewed_by=NULL,reviewed_at=NULL,updated_at=CURRENT_TIMESTAMP").bind(user.id,business,primaryBrand,primaryBrandWebsite,website,country,type,contact,description).run();
   const saved=await db.prepare("SELECT user_id,business_name,primary_brand_name,primary_brand_website,website_url,country_code,business_type,contact_name,description,status,review_note,updated_at FROM marketplace_brand_profiles WHERE user_id=?").bind(user.id).first();
   if(!saved||saved.status!=="PENDING")return json({error:"Brand application could not be confirmed in D1."},500);
   const notificationTitle="New brand registration awaiting review";
   const notificationMessage=saved.business_name+" ("+user.email+") submitted a brand profile for Primary Super Admin approval.";
   const notificationResult=await db.prepare("INSERT INTO marketplace_admin_notifications(id,admin_user_id,brand_user_id,title,message) SELECT lower(hex(randomblob(16))),user_id,?,?,? FROM primary_admins WHERE status='ACTIVE'").bind(user.id,notificationTitle,notificationMessage).run();
   return json({success:true,brand_profile:saved,admin_notifications_created:Number(notificationResult.meta?.changes||0)},201);
  }
  if(route==="owned-brands"&&request.method==="GET"){
   if(brandProfile?.status==="APPROVED"){
    const primary=await db.prepare("SELECT id FROM marketplace_owned_brands WHERE owner_id=? AND is_primary=1 LIMIT 1").bind(user.id).first();
    if(!primary)await db.prepare("INSERT INTO marketplace_owned_brands(id,owner_id,brand_name,website_url,description,status,is_primary) VALUES(?,?,?,?,?,'APPROVED',1)").bind(id(),user.id,(brandProfile.primary_brand_name||brandProfile.business_name),(brandProfile.primary_brand_website||brandProfile.website_url),brandProfile.description||"").run();
    await db.prepare("UPDATE marketplace_owned_brands SET status='APPROVED',review_note='',updated_at=CURRENT_TIMESTAMP WHERE owner_id=? AND status='PENDING'").bind(user.id).run();
   }
   const rows=await db.prepare("SELECT id,brand_name,website_url,description,status,review_note,is_primary,created_at,updated_at FROM marketplace_owned_brands WHERE owner_id=? ORDER BY is_primary DESC,created_at ASC").bind(user.id).all();return json({owned_brands:rows.results||[]});
  }
  if(route.startsWith("owned-brands/")&&request.method==="PATCH"){
   const match=String(new URL(request.url).pathname).match(/\/api\/marketplace\/owned-brands\/([A-Za-z0-9_-]+)$/);
   const brandId=match?.[1],b=await request.json().catch(()=>({})),brand=text(b.brand_name,120),website=text(b.website_url,500),description=text(b.description,1000);
   if(!brandId)return json({error:"Company brand ID is required."},400);
   if(brand.length<2||!validHttps(website))return json({error:"Enter a brand name and a public HTTPS website."},400);
   if(!brandProfile||brandProfile.status!=="APPROVED")return json({error:"Your parent company profile must be approved before editing company brands."},403);
   const current=await db.prepare("SELECT id FROM marketplace_owned_brands WHERE id=? AND owner_id=? AND status IN ('APPROVED','PENDING')").bind(brandId,user.id).first();
   if(!current)return json({error:"Company brand not found or unavailable."},404);
   const duplicate=await db.prepare("SELECT id FROM marketplace_owned_brands WHERE owner_id=? AND lower(brand_name)=lower(?) AND id<>?").bind(user.id,brand,brandId).first();
   if(duplicate)return json({error:"Another company brand already uses this name."},409);
   const changed=await db.prepare("UPDATE marketplace_owned_brands SET brand_name=?,website_url=?,description=?,status='APPROVED',review_note='',reviewed_by=NULL,reviewed_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND owner_id=?").bind(brand,website,description,brandId,user.id).run();
   if(!(changed.meta?.changes>0))return json({error:"Company brand could not be updated."},500);
   const saved=await db.prepare("SELECT id,brand_name,website_url,description,status,is_primary,created_at,updated_at FROM marketplace_owned_brands WHERE id=? AND owner_id=?").bind(brandId,user.id).first();
   if(!saved||saved.status!=="APPROVED")return json({error:"Updated company brand could not be confirmed in D1."},500);
   await db.prepare("UPDATE marketplace_campaigns SET brand_name=?,updated_at=CURRENT_TIMESTAMP WHERE owner_id=? AND owned_brand_id=?").bind(brand,user.id,brandId).run();
   return json({success:true,owned_brand:saved});
  }
  if(route==="owned-brands"&&request.method==="POST"){
   const b=await request.json().catch(()=>({})),brand=text(b.brand_name,120),website=text(b.website_url,500),description=text(b.description,1000);
   if(brand.length<2||!validHttps(website))return json({error:"Enter the brand name and its public HTTPS website."},400);
   if(!brandProfile||brandProfile.status!=="APPROVED")return json({error:"Your parent company profile must be approved before adding company-owned brands."},403);
   const duplicate=await db.prepare("SELECT id,status FROM marketplace_owned_brands WHERE owner_id=? AND lower(brand_name)=lower(?)").bind(user.id,brand).first();if(duplicate&&duplicate.status!=="REJECTED")return json({error:"This brand is already listed in your company portfolio."},409);
   const bid=duplicate?.id||id();
   if(duplicate)await db.prepare("UPDATE marketplace_owned_brands SET brand_name=?,website_url=?,description=?,status='APPROVED',review_note='',reviewed_by=NULL,reviewed_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND owner_id=? AND status='REJECTED'").bind(brand,website,description,bid,user.id).run();
   else await db.prepare("INSERT INTO marketplace_owned_brands(id,owner_id,brand_name,website_url,description,status,is_primary) VALUES(?,?,?,?,?,'APPROVED',0)").bind(bid,user.id,brand,website,description).run();
   const saved=await db.prepare("SELECT id,brand_name,website_url,description,status,is_primary,created_at FROM marketplace_owned_brands WHERE id=? AND owner_id=?").bind(bid,user.id).first();
   if(!saved||saved.status!=="APPROVED")return json({error:"Company brand could not be confirmed in D1."},500);
   return json({success:true,owned_brand:saved},201);
  }
  const audience=await db.prepare("SELECT status,verified_count,claimed_count,profile_url,review_note FROM creator_audience_verifications WHERE user_id=?").bind(user.id).first();
  const verifiedFollowers=audience?.status==="APPROVED"?Number(audience.verified_count||0):0,audienceEligible=verifiedFollowers>=500;
  if(route==="eligibility"&&request.method==="GET")return json({vip:isVipCreator,minimum_followers:500,premium_minimum_followers:10000,verified_followers:verifiedFollowers,claimed_followers:Number(audience?.claimed_count||0),verification_status:audience?.status||"NOT_SUBMITTED",profile_url:audience?.profile_url||"",eligible:audienceEligible,small_eligible:verifiedFollowers>=500,premium_eligible:verifiedFollowers>=10000,review_note:audience?.review_note||""});
  if(route==="audience-verification"&&request.method==="POST"){
   const b=await request.json().catch(()=>({})),profile=text(b.profile_url,500),count=Number(b.follower_count);
   if(!validHttps(profile)||!Number.isInteger(count)||count<0||count>1000000000)return json({error:"Submit a public HTTPS profile URL and a valid follower/subscriber count."},400);
   await db.prepare("INSERT INTO creator_audience_verifications(user_id,profile_url,claimed_count,verified_count,status,review_note,reviewed_by,reviewed_at,updated_at) VALUES(?,?,?,0,'PENDING','','',NULL,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET profile_url=excluded.profile_url,claimed_count=excluded.claimed_count,verified_count=0,status='PENDING',review_note='',reviewed_by=NULL,reviewed_at=NULL,updated_at=CURRENT_TIMESTAMP").bind(user.id,profile,count).run();
   // A resubmission is a new review event; clear stale read markers so Owner/Staff receive a fresh unread alert.
   await db.prepare("CREATE TABLE IF NOT EXISTS primary_admin_request_reads (user_id TEXT NOT NULL,request_type TEXT NOT NULL,request_id TEXT NOT NULL,read_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,request_type,request_id))").run();
   await db.prepare("DELETE FROM primary_admin_request_reads WHERE request_type='AUDIENCE_VERIFICATION' AND request_id=?").bind(user.id).run();
   const saved=await db.prepare("SELECT user_id,status,claimed_count,verified_count,profile_url,updated_at FROM creator_audience_verifications WHERE user_id=?").bind(user.id).first();
   if(!saved||saved.status!=="PENDING"||Number(saved.claimed_count)!==count)return json({error:"Follower verification request could not be confirmed in the shared database."},500);
   return json({success:true,request_id:saved.user_id,status:saved.status,claimed_count:Number(saved.claimed_count||0),verified_count:Number(saved.verified_count||0),submitted_at:saved.updated_at},201);
  }

  if(route==="campaigns"&&request.method==="GET"){
   const q=text(new URL(request.url).searchParams.get("q"),100);
   if(!audienceEligible)return json({campaigns:[],eligibility:{eligible:false,minimum_followers:500,premium_minimum_followers:10000,verified_followers:verifiedFollowers,status:audience?.status||"NOT_SUBMITTED",vip:isVipCreator}});
   const rows=await db.prepare("SELECT c.*,u.display_name AS owner_name,COALESCE(u.plan_key,'FREE') AS owner_plan_key,CASE WHEN c.owner_id=? THEN 1 ELSE 0 END AS is_own FROM marketplace_campaigns c JOIN users u ON u.id=c.owner_id WHERE c.status='OPEN' AND (COALESCE(c.vip_only,0)=0 OR ?<>'FREE') AND (?='' OR c.title LIKE ? OR c.brand_name LIKE ? OR c.description LIKE ? OR c.requirements LIKE ?) ORDER BY CASE COALESCE(u.plan_key,'FREE') WHEN 'PREMIUM_PLUS_PLUS' THEN 0 WHEN 'ULTRA_ULTIMATE_PREMIUM' THEN 1 WHEN 'ULTIMATE_PREMIUM' THEN 2 WHEN 'PREMIUM_PLUS' THEN 3 WHEN 'PREMIUM' THEN 4 ELSE 5 END ASC,c.created_at DESC LIMIT 100").bind(user.id,String(user.plan_key||"FREE").toUpperCase(),q,"%"+q+"%","%"+q+"%","%"+q+"%","%"+q+"%").all();
   const campaigns=(rows.results||[]).filter(row=>String(row.creator_tier||"SMALL")==="PREMIUM"?verifiedFollowers>=10000:verifiedFollowers>=500).map(({owner_id,...row})=>safeCampaign(row));
   return json({campaigns});
  }
  if(route==="mine"&&request.method==="GET"){
   const [owned,applications,monthly]=await Promise.all([
    db.prepare("SELECT c.*,(SELECT COUNT(*) FROM marketplace_applications a WHERE a.campaign_id=c.id) AS applicant_count FROM marketplace_campaigns c WHERE c.owner_id=? ORDER BY c.created_at DESC LIMIT 100").bind(user.id).all(),
    db.prepare("SELECT a.*,c.title,c.brand_name,c.status AS campaign_status,c.compensation_type,c.compensation_amount,c.currency FROM marketplace_applications a JOIN marketplace_campaigns c ON c.id=a.campaign_id WHERE a.creator_id=? ORDER BY a.created_at DESC LIMIT 100").bind(user.id).all(),
    db.prepare("SELECT COUNT(*) AS n FROM marketplace_applications WHERE creator_id=? AND created_at>=datetime('now','-30 days')").bind(user.id).first()
   ]);
   return json({campaigns:(owned.results||[]).map(safeCampaign),applications:applications.results||[],plan_key:user.plan_key||"FREE",plan_limits:planLimits,monthly_applications:Number(monthly?.n||0),brand_profile:brandProfile||null,brand_compliance:await db.prepare("SELECT status,reason,updated_at FROM marketplace_brand_compliance WHERE brand_id=?").bind(user.id).first()});
  }
  if(route==="campaigns"&&request.method==="POST"){
   const b=await request.json().catch(()=>null);if(!b||typeof b!=="object")return json({error:"A valid campaign form is required."},400);
   const company=await db.prepare("SELECT business_name FROM marketplace_brand_profiles WHERE user_id=? AND status='APPROVED'").bind(user.id).first();
   if(!company)return json({error:"Complete company registration and wait for Primary Super Admin approval before publishing campaigns.",code:"BRAND_APPROVAL_REQUIRED"},403);
   const authorizationBasis=text(b.authorization_basis,40),authorizationUrl=text(b.authorization_url,1000),ownedBrandId=text(b.owned_brand_id,80),externalBrand=text(b.brand_name,100),ownedBrand=authorizationBasis==="BRAND_SELF_PROMOTION"?await db.prepare("SELECT id,brand_name FROM marketplace_owned_brands WHERE id=? AND owner_id=? AND status='APPROVED'").bind(ownedBrandId,user.id).first():null;
   if(authorizationBasis==="BRAND_SELF_PROMOTION"&&!ownedBrand)return json({error:"Choose a company-owned brand that has been approved by AIR SNATCHER."},403);
   const brand=authorizationBasis==="BRAND_SELF_PROMOTION"?text(ownedBrand.brand_name,100):externalBrand;
   const title=text(b.title,120),description=text(b.description,5000),requirements=text(b.requirements,3000),imageUrl=text(b.image_url,1000);
   if(b.payment_terms_accepted!==true)return json({error:"Accept the direct-payment and 48-hour payment terms before publishing."},400);
   if(b.platform_compliance_accepted!==true)return json({error:"Accept the platform-compliance rules before publishing."},400);
   if(b.authorization_verified!==true)return json({error:"Verify and acknowledge the campaign authorization basis before publishing."},400);
   const allowedChannels=text(b.allowed_channels,500),disclosureType=text(b.disclosure_type,40),proofMethod=text(b.proof_method,40),campaignRestrictions=text(b.campaign_restrictions,1500);
   const selfPromotion=authorizationBasis==="BRAND_SELF_PROMOTION";if(!["BRAND_SELF_PROMOTION","OFFICIAL_AFFILIATE","BRAND_WRITTEN_AUTHORIZATION"].includes(authorizationBasis)||(!selfPromotion&&!validHttps(authorizationUrl))||(selfPromotion&&authorizationUrl&&!validHttps(authorizationUrl))||(!selfPromotion&&brand.length<2)||allowedChannels.length<3||!["AD","AFFILIATE","GIFTED","NO_MATERIAL_CONNECTION"].includes(disclosureType)||!["CONTENT_URL","APPROVED_TRACKING","BRAND_REVIEW"].includes(proofMethod)||campaignRestrictions.length<5)return json({error:"Select a verified company brand, or provide the official affiliate / written permission URL for a third-party promotion. Complete the channels, disclosure, proof and restrictions."},400);
   if((authorizationBasis==="OFFICIAL_AFFILIATE"||String(b.compensation_type||"").toUpperCase()==="COMMISSION")&&disclosureType!=="AFFILIATE")return json({error:"Affiliate / commission campaigns must use the Affiliate / commission disclosure."},400);
   const compliance=await db.prepare("SELECT status,reason FROM marketplace_brand_compliance WHERE brand_id=?").bind(user.id).first();if(compliance&&compliance.status!=="CLEAR")return json({error:"Your brand account is restricted due to an overdue or disputed creator payment. Resolve the outstanding case before publishing campaigns.",code:compliance.status,reason:compliance.reason},403);
   if(imageUrl&&!validHttps(imageUrl))return json({error:"Campaign image must be a public HTTPS image URL."},400);
   const ps=Array.isArray(b.platforms)?[...new Set(b.platforms.map(x=>text(x,30)))]:[],ds=Array.isArray(b.deliverables)?[...new Set(b.deliverables.map(x=>text(x,80)))]:[];
   if(campaignPolicyViolation(title,description,requirements,ds))return json({error:"This brief appears to request artificial engagement, fake reviews or prohibited activity. Campaigns must use genuine, platform-compliant creator work.",code:"PLATFORM_POLICY_REVIEW_REQUIRED"},400);
   const type=["PAID","GIFTED","COMMISSION","NEGOTIABLE"].includes(b.compensation_type)?b.compensation_type:"PAID";
   const amount=Number(b.compensation_amount||0),slots=Number(b.slots||1),currency=text(b.currency||"USD",3).toUpperCase(),vipOnly=b.vip_only===true||b.vip_only==="true"?1:0,creatorTier=String(b.creator_tier||"SMALL").toUpperCase();
   if(!["SMALL","PREMIUM"].includes(creatorTier))return json({error:"Choose Small Creator or Premium Creator campaign."},400);
   const rewardRule=await db.prepare("SELECT small_min,premium_min,active FROM marketplace_reward_rules WHERE currency=?").bind(currency).first(),minimumReward=creatorTier==="PREMIUM"?Number(rewardRule?.premium_min||0):Number(rewardRule?.small_min||0);
   if(type==="PAID"&&(!rewardRule||Number(rewardRule.active)!==1||minimumReward<=0))return json({error:"This currency's minimum reward is not configured by Primary Super Admin yet."},400);
   if(type==="PAID"&&amount<minimumReward)return json({error:"This "+creatorTier+" campaign must pay at least "+currency+" "+minimumReward+" per creator."},400);
   const plan=String(user.plan_key||"FREE").toUpperCase(),limit={active:Number(planLimits.campaigns??1),slots:Number(planLimits.creator_slots??2)};
   if(vipOnly&&plan==="FREE")return json({error:"VIP-exclusive creator campaigns are available to paid Brand members. Upgrade your VIP plan to publish exclusive opportunities.",code:"VIP_EXCLUSIVE_CAMPAIGN_REQUIRED",upgrade_required:true},403);
   if(limit.slots>0&&slots>limit.slots)return json({error:"Your "+plan+" plan allows up to "+limit.slots+" creator slots per campaign. Upgrade your VIP plan to unlock more slots.",code:"VIP_CREATOR_SLOT_LIMIT",upgrade_required:true,limit:limit.slots},403);
   const activeCount=await db.prepare("SELECT COUNT(*) AS n FROM marketplace_campaigns WHERE owner_id=? AND status='OPEN'").bind(user.id).first();
   if(limit.active>0&&Number(activeCount?.n||0)>=limit.active)return json({error:"Your "+plan+" plan allows up to "+limit.active+" active campaigns. Upgrade your VIP plan to launch more campaigns and unlock higher marketplace placement.",code:"VIP_ACTIVE_CAMPAIGN_LIMIT",upgrade_required:true,limit:limit.active},403);
   if(title.length<4||description.length<20||!ps.length||ps.some(p=>!platforms.has(p))||!ds.length||ds.some(d=>d.length<2)||!Number.isFinite(amount)||amount<0||amount>10000000||(type==="PAID"&&amount<=0)||!Number.isInteger(slots)||slots<1||slots>10000||!/^[A-Z]{3}$/.test(currency))return json({error:"Please complete the title, description, platforms, deliverables, compensation and creator slots correctly."},400);
   const cid=id(),authorizationReviewStatus=selfPromotion?"APPROVED":"PENDING",initialCampaignStatus=selfPromotion?"OPEN":"PAUSED";
   await db.prepare("INSERT INTO marketplace_campaigns (id,owner_id,title,brand_name,description,platforms_json,deliverables_json,compensation_type,compensation_amount,currency,slots,requirements,vip_only,image_url,creator_tier,authorization_basis,authorization_url,allowed_channels,disclosure_type,proof_method,campaign_restrictions,owned_brand_id,authorization_review_status,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(cid,user.id,title,brand,description,JSON.stringify(ps),JSON.stringify(ds),type,amount,currency,slots,requirements,vipOnly,imageUrl,creatorTier,authorizationBasis,authorizationUrl,allowedChannels,disclosureType,proofMethod,campaignRestrictions,ownedBrand?.id||"",authorizationReviewStatus,initialCampaignStatus).run();
   await db.prepare("INSERT INTO marketplace_campaign_terms(campaign_id,brand_id,terms_version) VALUES(?,?,?)").bind(cid,user.id,"DIRECT-PAYMENT-48H+PLATFORM-COMPLIANCE-v2").run();
   const notificationTitle=selfPromotion?"New company brand campaign published":"Third-party campaign awaiting authorization review",notificationMessage="Campaign '"+title+"' for "+brand+" was submitted by "+user.email+(selfPromotion?".":" and is paused until Primary Super Admin verifies the official affiliate / written permission reference.");
   const notice=await db.prepare("INSERT INTO marketplace_admin_notifications(id,admin_user_id,brand_user_id,title,message) SELECT lower(hex(randomblob(16))),user_id,?,?,? FROM primary_admins WHERE status='ACTIVE'").bind(user.id,notificationTitle,notificationMessage).run();
   const row=await db.prepare("SELECT * FROM marketplace_campaigns WHERE id=?").bind(cid).first();
   return json({campaign:safeCampaign(row),authorization_review_status:authorizationReviewStatus,admin_notifications_created:Number(notice.meta?.changes||0)},201);
  }
  const campaignMatch=route.match(/^campaigns\/([a-f0-9-]+)$/i);
  if(campaignMatch&&request.method==="PATCH"){
   const cid=campaignMatch[1],b=await request.json().catch(()=>({}));
   const current=await db.prepare("SELECT * FROM marketplace_campaigns WHERE id=? AND owner_id=?").bind(cid,user.id).first();if(!current)return json({error:"Campaign not found in your workspace."},404);
   const status=statuses.has(b.status)?b.status:current.status;
   if(status==="OPEN"&&current.authorization_review_status!=="APPROVED")return json({error:"This affiliate / third-party campaign cannot be reopened until the Primary Super Admin approves its authorization. If rejected, create a corrected campaign with valid permission details.",code:"AUTHORIZATION_REVIEW_REQUIRED"},403);
   if(status==="OPEN"){
    const approved=await db.prepare("SELECT 1 AS ok FROM marketplace_brand_profiles WHERE user_id=? AND status='APPROVED'").bind(user.id).first();
    if(!approved)return json({error:"An approved brand profile is required to reopen campaigns.",code:"BRAND_APPROVAL_REQUIRED"},403);
    const compliance=await db.prepare("SELECT status FROM marketplace_brand_compliance WHERE brand_id=?").bind(user.id).first();
    if(compliance&&compliance.status!=="CLEAR")return json({error:"Resolve overdue or disputed creator payments before reopening campaigns.",code:compliance.status},403);
   }
   const title=b.title===undefined?current.title:text(b.title,120),brand=b.brand_name===undefined?current.brand_name:text(b.brand_name,100),description=b.description===undefined?current.description:text(b.description,5000),requirements=b.requirements===undefined?current.requirements:text(b.requirements,3000),imageUrl=b.image_url===undefined?String(current.image_url||""):text(b.image_url,1000);
   if(imageUrl&&!validHttps(imageUrl))return json({error:"Campaign image must be a public HTTPS image URL."},400);
   const ps=b.platforms===undefined?JSON.parse(current.platforms_json||"[]"):(Array.isArray(b.platforms)?[...new Set(b.platforms.map(x=>text(x,30)))]:[]);
   const ds=b.deliverables===undefined?JSON.parse(current.deliverables_json||"[]"):(Array.isArray(b.deliverables)?[...new Set(b.deliverables.map(x=>text(x,80)))]:[]);
   if(campaignPolicyViolation(title,description,requirements,ds))return json({error:"This brief appears to request artificial engagement, fake reviews or prohibited activity. Campaigns must use genuine, platform-compliant creator work.",code:"PLATFORM_POLICY_REVIEW_REQUIRED"},400);
   const type=b.compensation_type===undefined?current.compensation_type:(["PAID","GIFTED","COMMISSION","NEGOTIABLE"].includes(b.compensation_type)?b.compensation_type:"");
   const amount=b.compensation_amount===undefined?Number(current.compensation_amount):Number(b.compensation_amount),slots=b.slots===undefined?Number(current.slots):Number(b.slots),currency=b.currency===undefined?current.currency:text(b.currency,3).toUpperCase(),creatorTier=b.creator_tier===undefined?String(current.creator_tier||"SMALL"):String(b.creator_tier).toUpperCase();
    if(!["SMALL","PREMIUM"].includes(creatorTier))return json({error:"Choose Small Creator or Premium Creator campaign."},400);
    const rewardRule=await db.prepare("SELECT small_min,premium_min,active FROM marketplace_reward_rules WHERE currency=?").bind(currency).first(),minimumReward=creatorTier==="PREMIUM"?Number(rewardRule?.premium_min||0):Number(rewardRule?.small_min||0);
    if(type==="PAID"&&(!rewardRule||Number(rewardRule.active)!==1||minimumReward<=0))return json({error:"This currency's minimum reward is not configured by Primary Super Admin yet."},400);
    if(type==="PAID"&&amount<minimumReward)return json({error:"This "+creatorTier+" campaign must pay at least "+currency+" "+minimumReward+" per creator."},400);
   if(title.length<4||description.length<20||!ps.length||ps.some(p=>!platforms.has(p))||!ds.length||ds.some(d=>d.length<2)||!type||!Number.isFinite(amount)||amount<0||amount>10000000||(type==="PAID"&&amount<=0)||!Number.isInteger(slots)||slots<1||slots>10000||!/^[A-Z]{3}$/.test(currency))return json({error:"Please complete the campaign title, brief, platforms, deliverables, compensation and creator slots correctly."},400);
   const vipOnly=b.vip_only===undefined?Number(current.vip_only||0):(b.vip_only===true||b.vip_only==="true"?1:0);
   if(vipOnly&&String(user.plan_key||"FREE").toUpperCase()==="FREE")return json({error:"Upgrade your Brand plan to publish VIP-exclusive creator campaigns.",code:"VIP_EXCLUSIVE_CAMPAIGN_REQUIRED",upgrade_required:true},403);
   const accepted=await db.prepare("SELECT COUNT(*) AS n FROM marketplace_applications WHERE campaign_id=? AND status IN ('ACCEPTED','COMPLETED')").bind(cid).first();
   if(Number(accepted?.n||0)>0&&(type!==current.compensation_type||amount!==Number(current.compensation_amount)||currency!==current.currency||creatorTier!==String(current.creator_tier||"SMALL")))return json({error:"Compensation type, amount and currency are locked after creators are accepted. Create a new campaign to offer different terms."},409);
   if(slots<Number(accepted?.n||0))return json({error:"Creator slots cannot be lower than the number of creators already accepted."},409);
   const plan=String(user.plan_key||"FREE").toUpperCase(),slotCap=Number(planLimits.creator_slots??2);
   if(slotCap>0&&slots>slotCap)return json({error:"Your "+plan+" plan allows up to "+slotCap+" creator slots per campaign. Upgrade to increase this limit.",code:"VIP_CREATOR_SLOT_LIMIT",upgrade_required:true,limit:slotCap},403);
   await db.prepare("UPDATE marketplace_campaigns SET title=?,brand_name=?,description=?,platforms_json=?,deliverables_json=?,compensation_type=?,compensation_amount=?,currency=?,slots=?,requirements=?,vip_only=?,image_url=?,creator_tier=?,status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND owner_id=?").bind(title,brand,description,JSON.stringify(ps),JSON.stringify(ds),type,amount,currency,slots,requirements,vipOnly,imageUrl,creatorTier,status,cid,user.id).run();
   return json({campaign:safeCampaign(await db.prepare("SELECT * FROM marketplace_campaigns WHERE id=?").bind(cid).first())});
  }
  const applyMatch=route.match(/^campaigns\/([a-f0-9-]+)\/apply$/i);
  if(applyMatch&&request.method==="POST"){
   const cid=applyMatch[1],b=await request.json().catch(()=>({}));
   const campaign=await db.prepare("SELECT id,owner_id,status,slots,vip_only,compensation_type,creator_tier FROM marketplace_campaigns WHERE id=?").bind(cid).first();
   if(!campaign||campaign.status!=="OPEN")return json({error:"This campaign is not accepting applications."},409);
   if(campaign.owner_id===user.id)return json({error:"You cannot apply to your own campaign."},403);
   const campaignMinimum=String(campaign.creator_tier||"SMALL")==="PREMIUM"?10000:500;
    if(verifiedFollowers<campaignMinimum)return json({error:"This "+String(campaign.creator_tier||"SMALL")+" campaign requires "+campaignMinimum.toLocaleString()+" verified followers/subscribers. VIP membership does not bypass audience verification.",code:"FOLLOWER_THRESHOLD_REQUIRED",minimum_followers:campaignMinimum,verified_followers:verifiedFollowers,verification_status:audience?.status||"NOT_SUBMITTED"},403);
   // Manual public profile + campaign proof replaces social OAuth for this marketplace.
   if(Number(campaign.vip_only||0)===1&&String(user.plan_key||"FREE").toUpperCase()==="FREE")return json({error:"This campaign is reserved for VIP creators. Upgrade your membership to apply.",code:"VIP_EXCLUSIVE_APPLICATION",upgrade_required:true},403);
   const accepted=await db.prepare("SELECT COUNT(*) AS n FROM marketplace_applications WHERE campaign_id=? AND status IN ('ACCEPTED','COMPLETED')").bind(cid).first();
   if(Number(accepted?.n||0)>=Number(campaign.slots||1))return json({error:"All creator slots for this campaign are filled."},409);
   const monthlyLimit=Number(planLimits.applications_monthly??2);
   if(monthlyLimit>0){
    const monthly=await db.prepare("SELECT COUNT(*) AS n FROM marketplace_applications WHERE creator_id=? AND created_at>=datetime('now','-30 days')").bind(user.id).first();
    if(Number(monthly?.n||0)>=monthlyLimit)return json({error:"Your "+String(user.plan_key||"FREE")+" plan includes "+monthlyLimit+" applications every 30 days. Upgrade your VIP plan to unlock more applications.",code:"VIP_APPLICATION_LIMIT",upgrade_required:true,limit:monthlyLimit},403);
   }
   if(b.compliance_acknowledged!==true)return json({error:"Review and acknowledge this campaign's authorization, allowed channels, disclosures and restrictions before applying."},400);
   const pitch=text(b.pitch,2000),profile=text(b.profile_url,500);
   if(pitch.length<20)return json({error:"Tell the brand why you are a good fit (at least 20 characters)."},400);
   if(profile&&!validHttps(profile))return json({error:"Creator profile URL must be a valid HTTPS link."},400);
   const aid=id();
   try{await db.prepare("INSERT INTO marketplace_applications (id,campaign_id,creator_id,pitch,profile_url) VALUES (?,?,?,?,?)").bind(aid,cid,user.id,pitch,profile).run()}catch(e){if(/UNIQUE/i.test(e.message||""))return json({error:"You have already applied to this campaign."},409);throw e;}
   return json({application:await db.prepare("SELECT * FROM marketplace_applications WHERE id=?").bind(aid).first()},201);
  }
  const applicantsMatch=route.match(/^campaigns\/([a-f0-9-]+)\/applications$/i);
  if(applicantsMatch&&request.method==="GET"){
   const cid=applicantsMatch[1],owned=await db.prepare("SELECT id FROM marketplace_campaigns WHERE id=? AND owner_id=?").bind(cid,user.id).first();if(!owned)return json({error:"Campaign not found in your workspace."},404);
   const rows=await db.prepare("SELECT a.*,u.display_name AS creator_name,CASE WHEN cp.user_id IS NOT NULL THEN '/creator.html?id='||a.creator_id ELSE '' END AS creator_portfolio_url FROM marketplace_applications a JOIN users u ON u.id=a.creator_id LEFT JOIN creator_profiles cp ON cp.user_id=a.creator_id AND cp.public_enabled=1 WHERE a.campaign_id=? ORDER BY CASE a.status WHEN 'APPLIED' THEN 0 WHEN 'SHORTLISTED' THEN 1 ELSE 2 END,a.created_at DESC").bind(cid).all();
   return json({applications:rows.results||[]});
  }
  const applicationMatch=route.match(/^applications\/([a-f0-9-]+)$/i);
  if(applicationMatch&&request.method==="PATCH"){
   const aid=applicationMatch[1],b=await request.json().catch(()=>({})),status=String(b.status||"");
   if(!["SHORTLISTED","ACCEPTED","DECLINED"].includes(status))return json({error:"Choose shortlist, accept or decline."},400);
   const app=await db.prepare("SELECT a.id,a.status,c.owner_id,c.slots,c.status AS campaign_status FROM marketplace_applications a JOIN marketplace_campaigns c ON c.id=a.campaign_id WHERE a.id=?").bind(aid).first();
   if(!app||app.owner_id!==user.id)return json({error:"Application not found in your campaign workspace."},404);
   if(status==="ACCEPTED"){
    const eligibility=await db.prepare("SELECT a.creator_id,COALESCE((SELECT ue.plan_key FROM user_entitlements ue WHERE ue.user_id=a.creator_id AND ue.status='ACTIVE' AND ue.starts_at<=CURRENT_TIMESTAMP AND (ue.expires_at IS NULL OR ue.expires_at>CURRENT_TIMESTAMP)),u.plan_key,'FREE') AS plan_key,v.status AS verification_status,v.verified_count FROM marketplace_applications a JOIN users u ON u.id=a.creator_id LEFT JOIN creator_audience_verifications v ON v.user_id=a.creator_id WHERE a.id=?").bind(aid).first();
    const vip=String(eligibility?.plan_key||"FREE").toUpperCase()!=="FREE";
    const acceptedCampaign=await db.prepare("SELECT c.creator_tier FROM marketplace_applications a JOIN marketplace_campaigns c ON c.id=a.campaign_id WHERE a.id=?").bind(aid).first(),minimum=String(acceptedCampaign?.creator_tier||"SMALL")==="PREMIUM"?10000:500;
     if(!(eligibility?.verification_status==="APPROVED"&&Number(eligibility?.verified_count||0)>=minimum))return json({error:"Creator must have "+minimum.toLocaleString()+" verified followers/subscribers for this campaign. VIP membership does not bypass audience verification.",code:"FOLLOWER_THRESHOLD_REQUIRED"},403);
   }
   if(["DECLINED","COMPLETED"].includes(app.status))return json({error:"This application is already closed."},409);
   
   const changed=await db.prepare("UPDATE marketplace_applications SET status=?,review_note=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND EXISTS (SELECT 1 FROM marketplace_campaigns c WHERE c.id=marketplace_applications.campaign_id AND c.owner_id=? AND (?<>'ACCEPTED' OR (c.status='OPEN' AND (marketplace_applications.status='ACCEPTED' OR (SELECT COUNT(*) FROM marketplace_applications x WHERE x.campaign_id=c.id AND x.status IN ('ACCEPTED','COMPLETED') AND x.id<>marketplace_applications.id)<c.slots))))").bind(status,text(b.note,1000),aid,user.id,status).run();
   if(!(changed.meta?.changes>0))return json({error:"Campaign is not open or all creator slots are filled. No application status was changed."},409);
   return json({application:await db.prepare("SELECT * FROM marketplace_applications WHERE id=?").bind(aid).first()});
  }
  const submissionCreate=route.match(/^applications\/([a-f0-9-]+)\/submissions$/i);
  if(submissionCreate&&request.method==="POST"){
   const aid=submissionCreate[1],b=await request.json().catch(()=>({})),app=await db.prepare("SELECT a.*,c.status AS campaign_status,c.compensation_type FROM marketplace_applications a JOIN marketplace_campaigns c ON c.id=a.campaign_id WHERE a.id=?").bind(aid).first();
   if(!app||app.creator_id!==user.id)return json({error:"Accepted application not found in your account."},404);
   if(!["ACCEPTED","SHORTLISTED"].includes(app.status)||app.campaign_status==="CLOSED")return json({error:"Only shortlisted or accepted creators can submit campaign work."},409);
   if(String(app.compensation_type||"").toUpperCase()==="PAID"){const payout=await db.prepare("SELECT application_id FROM marketplace_creator_payouts WHERE application_id=?").bind(aid).first();if(!payout)return json({error:"Save your encrypted payout details before submitting paid campaign work."},409);}
   const proof=text(b.proof_url,1000),screenshot=text(b.screenshot_url,1000),note=text(b.note,2000);if(!validHttps(proof)||!validHttps(screenshot))return json({error:"Both live post URL and screenshot proof URL must be valid HTTPS links."},400);
   const sid=id();const inserted=await db.prepare("INSERT INTO marketplace_submissions (id,application_id,creator_id,proof_url,screenshot_url,note) SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM marketplace_submissions WHERE application_id=? AND status='PENDING')").bind(sid,aid,user.id,proof,screenshot,note,aid).run();
   if(!(inserted.meta?.changes>0))return json({error:"You already have a submission awaiting brand review. Wait for the brand response before submitting again."},409);
   return json({submission:await db.prepare("SELECT * FROM marketplace_submissions WHERE id=?").bind(sid).first()},201);
  }
  const submissionList=route.match(/^applications\/([a-f0-9-]+)\/submissions$/i);
  if(submissionList&&request.method==="GET"){
   const aid=submissionList[1],app=await db.prepare("SELECT a.creator_id,c.owner_id FROM marketplace_applications a JOIN marketplace_campaigns c ON c.id=a.campaign_id WHERE a.id=?").bind(aid).first();
   if(!app||![app.creator_id,app.owner_id].includes(user.id))return json({error:"Submission history is not available to this account."},404);
   const rows=await db.prepare("SELECT * FROM marketplace_submissions WHERE application_id=? ORDER BY created_at DESC").bind(aid).all();
   return json({submissions:rows.results||[]});
  }
  const submissionReview=route.match(/^submissions\/([a-f0-9-]+)$/i);
  if(submissionReview&&request.method==="PATCH"){
   const sid=submissionReview[1],b=await request.json().catch(()=>({})),status=String(b.status||"");
   if(!["APPROVED","REJECTED"].includes(status))return json({error:"Choose approve or request changes."},400);
   const row=await db.prepare("SELECT s.id,s.application_id,s.status AS submission_status,a.status AS application_status,c.owner_id FROM marketplace_submissions s JOIN marketplace_applications a ON a.id=s.application_id JOIN marketplace_campaigns c ON c.id=a.campaign_id WHERE s.id=?").bind(sid).first();
   if(!row||row.owner_id!==user.id)return json({error:"Submission not found in your campaign workspace."},404);
   if(row.submission_status!=="PENDING"||row.application_status==="COMPLETED")return json({error:"This submission has already been reviewed or the application is complete."},409);
   const changed=await db.prepare("UPDATE marketplace_submissions SET status=?,review_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PENDING'").bind(status,text(b.note,1000),user.id,sid).run();
   if(!(changed.meta?.changes>0))return json({error:"This submission has already been reviewed. Refresh the page."},409);
   if(status==="APPROVED"){
    const details=await db.prepare("SELECT a.creator_id,c.owner_id,c.compensation_type,c.compensation_amount,c.currency FROM marketplace_applications a JOIN marketplace_campaigns c ON c.id=a.campaign_id WHERE a.id=?").bind(row.application_id).first();
    if(String(details?.compensation_type||"").toUpperCase()==="PAID"){
     const pid=id();await db.prepare("INSERT OR IGNORE INTO marketplace_payment_records(id,application_id,brand_id,creator_id,amount,currency,status,approved_at,due_at) VALUES(?,?,?,?,?,?,'AWAITING_PAYMENT',datetime('now'),datetime('now','+48 hours'))").bind(pid,row.application_id,details.owner_id,details.creator_id,Number(details.compensation_amount||0),details.currency||"USD").run();
     const payment=await db.prepare("SELECT id FROM marketplace_payment_records WHERE application_id=?").bind(row.application_id).first();if(payment)await addPaymentEvent(db,payment.id,user.id,"PROOF_APPROVED",{submission_id:sid,due_hours:48});
    }else{await db.prepare("UPDATE marketplace_applications SET status='COMPLETED',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('ACCEPTED','SHORTLISTED')").bind(row.application_id).run();}
   }
   return json({submission:await db.prepare("SELECT * FROM marketplace_submissions WHERE id=?").bind(sid).first()});
  }

  const payoutMatch=route.match(/^applications\/([a-f0-9-]+)\/payout$/i);
  if(payoutMatch&&request.method==="POST"){
   const aid=payoutMatch[1],app=await db.prepare("SELECT id,creator_id,status FROM marketplace_applications WHERE id=?").bind(aid).first();if(!app||app.creator_id!==user.id)return json({error:"Application not found."},404);
   if(!["ACCEPTED","SHORTLISTED"].includes(app.status))return json({error:"Payout details can only be added after acceptance."},409);
   const payoutLocked=await db.prepare("SELECT 1 AS ok FROM marketplace_submissions WHERE application_id=? AND status='APPROVED' UNION SELECT 1 AS ok FROM marketplace_payment_records WHERE application_id=? LIMIT 1").bind(aid,aid).first();if(payoutLocked)return json({error:"Payout details are locked after proof approval to protect the payment destination."},409);
   const b=await request.json().catch(()=>({})),country=text(b.country_code,2).toUpperCase(),method=text(b.method,20).toUpperCase(),details=b.details&&typeof b.details==="object"?b.details:{};
   if(!/^[A-Z]{2}$/.test(country)||!["UPI","BANK","PAYPAL","WISE","IBAN_SWIFT","GLOBAL_HANDLE"].includes(method))return json({error:"Choose a valid country and payout method."},400);
   const clean={};for(const [k,v] of Object.entries(details)){if(typeof v==="string"&&v.trim().length<=256)clean[k]=v.trim();}
   if(method==="UPI"&&(!/^[A-Za-z0-9._-]{2,100}@[A-Za-z][A-Za-z0-9.-]{1,63}$/.test(clean.upi_id||"")))return json({error:"Enter a valid-format UPI ID."},400);
   if(method==="UPI"&&country!=="IN")return json({error:"UPI payout details are currently supported for India only."},400);
   if(method==="BANK"){
    if(!clean.account_holder||!clean.account_number)return json({error:"Enter the bank account holder and account number."},400);
    if(country==="IN"&&!/^[A-Z]{4}0[A-Z0-9]{6}$/.test((clean.ifsc||"").toUpperCase()))return json({error:"For India, enter a valid IFSC code."},400);
    if(country!=="IN"&&!clean.swift&&!clean.iban&&!clean.routing_number&&!clean.sort_code)return json({error:"For international bank transfers, provide IBAN or SWIFT/BIC (or a local routing / sort code)."},400);
   }
   if(method==="PAYPAL"&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.paypal_email||""))return json({error:"Enter a valid PayPal email."},400);
   if(method==="WISE"&&!clean.wise_email&&!clean.wise_tag)return json({error:"Enter a Wise email or tag."},400);
   if(method==="IBAN_SWIFT"&&(!clean.iban||!clean.swift))return json({error:"Enter IBAN and SWIFT/BIC."},400);
   if(method==="GLOBAL_HANDLE"&&!clean.handle)return json({error:"Enter your payout handle."},400);
   const encrypted=await encryptPayout(env,{country_code:country,method,details:clean});
   await db.prepare("INSERT INTO marketplace_creator_payouts(application_id,creator_id,country_code,method,payout_ciphertext,payout_iv) VALUES(?,?,?,?,?,?) ON CONFLICT(application_id) DO UPDATE SET country_code=excluded.country_code,method=excluded.method,payout_ciphertext=excluded.payout_ciphertext,payout_iv=excluded.payout_iv,updated_at=CURRENT_TIMESTAMP").bind(aid,user.id,country,method,encrypted.ciphertext,encrypted.iv).run();return json({success:true,encrypted:true});
  }
  const payoutGet=route.match(/^applications\/([a-f0-9-]+)\/payout$/i);
  if(payoutGet&&request.method==="GET"){
   const aid=payoutGet[1],app=await db.prepare("SELECT a.creator_id,c.owner_id FROM marketplace_applications a JOIN marketplace_campaigns c ON c.id=a.campaign_id WHERE a.id=?").bind(aid).first();if(!app||![app.creator_id,app.owner_id].includes(user.id))return json({error:"Payout details unavailable."},404);
   const row=await db.prepare("SELECT * FROM marketplace_creator_payouts WHERE application_id=?").bind(aid).first();if(!row)return json({configured:false});
   if(user.id===app.creator_id)return json({configured:true,country_code:row.country_code,method:row.method,masked:true});
   const approved=await db.prepare("SELECT 1 AS ok FROM marketplace_submissions WHERE application_id=? AND status='APPROVED' LIMIT 1").bind(aid).first();if(!approved)return json({configured:true,locked:true});
   return json({configured:true,payout:await decryptPayout(env,row)});
  }
  const paymentGet=route.match(/^applications\/([a-f0-9-]+)\/payment$/i);
  if(paymentGet&&request.method==="GET"){
   const aid=paymentGet[1],row=await db.prepare("SELECT p.*,a.creator_id,c.owner_id FROM marketplace_payment_records p JOIN marketplace_applications a ON a.id=p.application_id JOIN marketplace_campaigns c ON c.id=a.campaign_id WHERE p.application_id=?").bind(aid).first();if(!row||![row.creator_id,row.owner_id].includes(user.id))return json({error:"Payment record not found."},404);
   const ev=await db.prepare("SELECT event_type,details_json,created_at FROM marketplace_payment_events WHERE payment_id=? ORDER BY created_at ASC").bind(row.id).all();return json({payment:row,events:ev.results||[]});
  }
  const payAction=route.match(/^payments\/([a-f0-9-]+)\/(mark-paid|confirm|dispute)$/i);
  if(payAction&&request.method==="POST"){
   const pid=payAction[1],action=payAction[2],row=await db.prepare("SELECT * FROM marketplace_payment_records WHERE id=?").bind(pid).first();if(!row)return json({error:"Payment record not found."},404);
   const b=await request.json().catch(()=>({}));
   if(action==="mark-paid"){
    if(row.brand_id!==user.id)return json({error:"Only the brand can mark payment."},403);const payout=await db.prepare("SELECT application_id FROM marketplace_creator_payouts WHERE application_id=?").bind(row.application_id).first();if(!payout)return json({error:"Creator payout details have not been configured. Ask the creator to save payout details first."},409);const ref=text(b.transaction_reference,120);if(ref.length<4)return json({error:"Enter UTR or transaction reference."},400);
    const changed=await db.prepare("UPDATE marketplace_payment_records SET status='PAID_MARKED',transaction_reference=?,paid_marked_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('AWAITING_PAYMENT','OVERDUE')").bind(ref,pid).run();if(!(changed.meta?.changes>0))return json({error:"Payment cannot be marked paid now."},409);
    await addPaymentEvent(db,pid,user.id,"BRAND_MARKED_PAID",{transaction_reference:ref});return json({success:true});
   }
   if(action==="confirm"){
    if(row.creator_id!==user.id)return json({error:"Only creator can confirm receipt."},403);const changed=await db.prepare("UPDATE marketplace_payment_records SET status='SETTLED',creator_confirmed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PAID_MARKED'").bind(pid).run();if(!(changed.meta?.changes>0))return json({error:"Brand has not marked this payment paid."},409);
    await addPaymentEvent(db,pid,user.id,"CREATOR_CONFIRMED_RECEIPT");await db.prepare("UPDATE marketplace_applications SET status='COMPLETED',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(row.application_id).run();await refreshPaymentCompliance(db);return json({success:true,status:"SETTLED"});
   }
   if(action==="dispute"){
    if(![row.brand_id,row.creator_id].includes(user.id))return json({error:"Only campaign participants can dispute."},403);const reason=text(b.reason,1500);if(reason.length<10)return json({error:"Explain the dispute (at least 10 characters)."},400);
    const changed=await db.prepare("UPDATE marketplace_payment_records SET status='DISPUTED',disputed_at=CURRENT_TIMESTAMP,dispute_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status NOT IN ('SETTLED','DISPUTED')").bind(reason,pid).run();if(!(changed.meta?.changes>0))return json({error:"Payment is already settled or disputed."},409);
    await addPaymentEvent(db,pid,user.id,"PAYMENT_DISPUTED",{reason});await refreshPaymentCompliance(db);return json({success:true,status:"DISPUTED"});
   }
  }
  return json({error:"Marketplace route not found."},404);
 }catch(e){const status=Number.isInteger(e.status)?e.status:500;const message=status===503?e.message:"Marketplace request failed.";return json({error:message||"Marketplace request failed."},status)}
}
