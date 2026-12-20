const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const platforms=["YouTube","Facebook","Instagram","Reddit","Bluesky","Mastodon"];
const categories=["THUMBNAIL_VOTE","CONTENT_AUDIT","COLLAB_PROOF"];
const now=()=>new Date().toISOString();
const id=()=>crypto.randomUUID();
const safeText=(v,n=500)=>String(v??"").trim().slice(0,n);
async function identityFrom(request,env){
 const h=request.headers.get("Authorization")||"";
 if(!h.startsWith("Bearer "))throw new Error("AUTH_REQUIRED");
 const token=h.slice(7),project=env.FIREBASE_PROJECT_ID,key=env.FIREBASE_API_KEY;
 if(!token||!project||!key)throw new Error("TOKEN_VERIFY_UNAVAILABLE");
 let response;
 try{response=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key="+encodeURIComponent(key),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken:token})})}catch{throw new Error("TOKEN_VERIFY_UNAVAILABLE")}
 if(!response.ok)throw new Error(response.status===400||response.status===401?"INVALID_TOKEN":"TOKEN_VERIFY_UNAVAILABLE");
 const data=await response.json(),account=data.users?.[0];
 if(!account?.localId||account.disabled)throw new Error("INVALID_TOKEN");
 try{const p=JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));if(p.aud!==project||p.iss!=="https://securetoken.google.com/"+project||p.sub!==account.localId)throw 0}catch{throw new Error("INVALID_TOKEN")}
 return {id:account.localId,email:String(account.email||"").toLowerCase(),verified:account.emailVerified===true};
}
async function schema(db){
 try{await db.prepare("ALTER TABLE users ADD COLUMN plan_key TEXT NOT NULL DEFAULT 'FREE'").run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}
 const statements=[
 "CREATE TABLE IF NOT EXISTS coin_wallets (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0),held_balance INTEGER NOT NULL DEFAULT 0 CHECK(held_balance>=0),total_earned INTEGER NOT NULL DEFAULT 0,total_spent INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS coin_transactions (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,transaction_type TEXT NOT NULL,amount INTEGER NOT NULL,balance_after INTEGER NOT NULL,reference_id TEXT,description TEXT NOT NULL DEFAULT '',metadata_json TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE INDEX IF NOT EXISTS idx_coin_transactions_user ON coin_transactions(user_id,created_at DESC)",
 "CREATE UNIQUE INDEX IF NOT EXISTS idx_coin_signup_bonus_once ON coin_transactions(user_id,transaction_type) WHERE transaction_type='SIGNUP_BONUS'",
 "CREATE TABLE IF NOT EXISTS reward_social_accounts (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,platform TEXT NOT NULL,handle TEXT NOT NULL,profile_url TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'CONNECTED',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,platform))",
 "CREATE TABLE IF NOT EXISTS reward_tasks (id TEXT PRIMARY KEY,title TEXT NOT NULL,category TEXT NOT NULL,platform TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',destination_url TEXT NOT NULL,reward_coins INTEGER NOT NULL CHECK(reward_coins>0),timer_seconds INTEGER NOT NULL DEFAULT 30,active INTEGER NOT NULL DEFAULT 1,created_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",

 "CREATE INDEX IF NOT EXISTS idx_reward_tasks_active ON reward_tasks(active,category,created_at DESC)",
 "CREATE TABLE IF NOT EXISTS reward_submissions (id TEXT PRIMARY KEY,task_id TEXT NOT NULL REFERENCES reward_tasks(id),user_id TEXT NOT NULL REFERENCES users(id),status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','VALID','INVALID')),started_at TEXT NOT NULL,ready_at TEXT NOT NULL,submitted_at TEXT,reviewed_at TEXT,reviewed_by TEXT,review_reason TEXT NOT NULL DEFAULT '',reward_coins INTEGER NOT NULL,escrow_status TEXT NOT NULL DEFAULT 'HELD' CHECK(escrow_status IN ('HELD','RELEASED','AWARDED','REVERSED')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(task_id,user_id))",
 "CREATE INDEX IF NOT EXISTS idx_reward_submissions_review ON reward_submissions(status,created_at DESC)",

 "CREATE TABLE IF NOT EXISTS coin_escrow (id TEXT PRIMARY KEY,submission_id TEXT NOT NULL UNIQUE REFERENCES reward_submissions(id),user_id TEXT NOT NULL REFERENCES users(id),amount INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'HELD' CHECK(status IN ('HELD','RELEASED','AWARDED','REVERSED')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS fraud_records (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),submission_id TEXT,reason TEXT NOT NULL,severity TEXT NOT NULL DEFAULT 'REVIEW',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS reward_category_settings (category TEXT PRIMARY KEY,display_name TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,default_timer_seconds INTEGER NOT NULL DEFAULT 30,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS reward_settings (id INTEGER PRIMARY KEY CHECK(id=1),coin_rate REAL NOT NULL DEFAULT 1,default_timer_seconds INTEGER NOT NULL DEFAULT 30,signup_bonus INTEGER NOT NULL DEFAULT 10,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS campaign_reward_budgets (campaign_id TEXT PRIMARY KEY REFERENCES campaigns(id) ON DELETE CASCADE,allocated_coins INTEGER NOT NULL DEFAULT 0 CHECK(allocated_coins>=0),reserved_coins INTEGER NOT NULL DEFAULT 0 CHECK(reserved_coins>=0),spent_coins INTEGER NOT NULL DEFAULT 0 CHECK(spent_coins>=0),updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS campaign_reward_budget_transactions (id TEXT PRIMARY KEY,campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,amount INTEGER NOT NULL,allocated_after INTEGER NOT NULL,actor_id TEXT NOT NULL,description TEXT NOT NULL DEFAULT 'Budget allocation',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS campaign_reward_budget_releases (submission_id TEXT PRIMARY KEY REFERENCES reward_submissions(id) ON DELETE CASCADE,campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,amount INTEGER NOT NULL,reason TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS creator_profiles (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,headline TEXT NOT NULL DEFAULT '',bio TEXT NOT NULL DEFAULT '',niche TEXT NOT NULL DEFAULT '',portfolio_url TEXT NOT NULL DEFAULT '',website_url TEXT NOT NULL DEFAULT '',public_enabled INTEGER NOT NULL DEFAULT 1,leaderboard_opt_in INTEGER NOT NULL DEFAULT 1,verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED',updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS creator_verification_requests (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,proof_url TEXT NOT NULL,message TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE INDEX IF NOT EXISTS idx_creator_verification_status ON creator_verification_requests(status,created_at DESC)",
 "CREATE TABLE IF NOT EXISTS creator_collaboration_requests (id TEXT PRIMARY KEY,sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ACCEPTED','DECLINED','CANCELLED')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE INDEX IF NOT EXISTS idx_creator_collaboration_recipient ON creator_collaboration_requests(recipient_id,status,created_at DESC)",
 "CREATE INDEX IF NOT EXISTS idx_creator_collaboration_sender ON creator_collaboration_requests(sender_id,status,created_at DESC)",
 "CREATE TABLE IF NOT EXISTS creator_collaboration_messages (id TEXT PRIMARY KEY,collaboration_id TEXT NOT NULL REFERENCES creator_collaboration_requests(id) ON DELETE CASCADE,sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,message TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE INDEX IF NOT EXISTS idx_creator_collaboration_messages_thread ON creator_collaboration_messages(collaboration_id,created_at ASC)",
 "CREATE TABLE IF NOT EXISTS creator_roadmap_progress (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,task_key TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','COMPLETED','REJECTED')),proof_url TEXT NOT NULL DEFAULT '',proof_note TEXT NOT NULL DEFAULT '',coins_awarded INTEGER NOT NULL DEFAULT 0,verified_by TEXT,verified_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,task_key))",
 "CREATE INDEX IF NOT EXISTS idx_creator_roadmap_review ON creator_roadmap_progress(status,created_at DESC)",
 "CREATE TABLE IF NOT EXISTS creator_onboarding_status (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,completed_at TEXT,skipped INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS creator_thumbnail_tests (id TEXT PRIMARY KEY,title TEXT NOT NULL,context TEXT NOT NULL,option_a TEXT NOT NULL,option_b TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1)",
 "CREATE TABLE IF NOT EXISTS creator_thumbnail_votes (id TEXT PRIMARY KEY,test_id TEXT NOT NULL REFERENCES creator_thumbnail_tests(id),user_id TEXT NOT NULL REFERENCES users(id),choice TEXT NOT NULL CHECK(choice IN ('A','B')),feedback TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(test_id,user_id))",
 "CREATE TABLE IF NOT EXISTS creator_feedback_submissions (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,kind TEXT NOT NULL CHECK(kind IN ('CONTENT_AUDIT','COLLAB_PROOF')),target_url TEXT NOT NULL DEFAULT '',proof_url TEXT NOT NULL DEFAULT '',feedback TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),coins_awarded INTEGER NOT NULL DEFAULT 0,review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE INDEX IF NOT EXISTS idx_creator_feedback_review ON creator_feedback_submissions(status,created_at)"
 ];
 for(const sql of statements)await db.prepare(sql).run();
 try{await db.prepare("ALTER TABLE reward_submissions ADD COLUMN awarded_coins INTEGER NOT NULL DEFAULT 0").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 try{await db.prepare("ALTER TABLE creator_profiles ADD COLUMN show_social_accounts INTEGER NOT NULL DEFAULT 1").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 try{await db.prepare("ALTER TABLE reward_submissions ADD COLUMN campaign_budget_reserved INTEGER NOT NULL DEFAULT 0").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 try{await db.prepare("ALTER TABLE reward_submissions ADD COLUMN session_state TEXT NOT NULL DEFAULT 'ACTIVE'").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 try{await db.prepare("ALTER TABLE reward_submissions ADD COLUMN proof_url TEXT NOT NULL DEFAULT ''").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 try{await db.prepare("ALTER TABLE reward_submissions ADD COLUMN proof_note TEXT NOT NULL DEFAULT ''").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}

 try{await db.prepare("ALTER TABLE reward_tasks ADD COLUMN campaign_id TEXT").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 try{await db.prepare("ALTER TABLE reward_tasks ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_reward_tasks_campaign ON reward_tasks(campaign_id,active,created_at DESC)").run();
 for(const c of categories)await db.prepare("INSERT OR IGNORE INTO reward_category_settings(category,display_name,active,default_timer_seconds) VALUES (?,?,1,30)").bind(c,c[0]+c.slice(1).toLowerCase()).run();
 await db.prepare("UPDATE reward_tasks SET active=0 WHERE upper(category) IN ('FOLLOW','LIKE','SUBSCRIBE','COMMENT','SHARE')").run();
 await db.prepare("INSERT OR IGNORE INTO reward_settings(id,coin_rate,default_timer_seconds,signup_bonus) VALUES (1,1,30,10)").run();
}
async function releaseExpiredCampaignReservations(db){
 const expired=await db.prepare("SELECT s.id,s.reward_coins,t.campaign_id FROM reward_submissions s JOIN reward_tasks t ON t.id=s.task_id WHERE s.status='PENDING' AND s.submitted_at IS NULL AND s.session_state='ACTIVE' AND s.campaign_budget_reserved=1 AND julianday(s.started_at)<=julianday('now','-2 hours') ORDER BY s.started_at ASC LIMIT 50").all();
 for(const row of expired.results||[]){
  await db.batch([
   db.prepare("UPDATE reward_submissions SET session_state='EXPIRED',campaign_budget_reserved=0,review_reason='Session expired after 2 hours without submission; campaign reward reserve released.',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PENDING' AND submitted_at IS NULL AND session_state='ACTIVE' AND campaign_budget_reserved=1 AND julianday(started_at)<=julianday('now','-2 hours')").bind(row.id),
   db.prepare("INSERT OR IGNORE INTO campaign_reward_budget_releases (submission_id,campaign_id,amount,reason) SELECT s.id,t.campaign_id,s.reward_coins,'AUTO_EXPIRED' FROM reward_submissions s JOIN reward_tasks t ON t.id=s.task_id WHERE s.id=? AND s.session_state='EXPIRED' AND s.campaign_budget_reserved=0").bind(row.id),
   db.prepare("UPDATE campaign_reward_budgets SET reserved_coins=MAX(0,reserved_coins-?),updated_at=CURRENT_TIMESTAMP WHERE campaign_id=? AND changes()>0").bind(row.reward_coins,row.campaign_id),
   db.prepare("UPDATE coin_escrow SET status='RELEASED',updated_at=CURRENT_TIMESTAMP WHERE submission_id=? AND status='HELD'").bind(row.id)
  ]);
 }
}
async function ensureUser(db,who,grantSignupBonus=true){
 const info=await db.prepare("PRAGMA table_info(users)").all();
 const columns=new Set((info.results||[]).map(x=>x.name));
 const selected=["id","email","display_name","status","role"].filter(x=>columns.has(x));
 if(!columns.has("id"))throw new Error("ACCOUNT_SCHEMA_INVALID");
 const u=await db.prepare("SELECT "+selected.join(",")+" FROM users WHERE id=?").bind(who.id).first();
 if(!u)throw new Error("ACCOUNT_NOT_FOUND");
 if(columns.has("status")&&u.status!=="ACTIVE")throw new Error("ACCOUNT_SUSPENDED");
 await db.prepare("INSERT OR IGNORE INTO coin_wallets(user_id) VALUES (?)").bind(u.id).run();
 if(grantSignupBonus){
 const settings=await db.prepare("SELECT signup_bonus FROM reward_settings WHERE id=1").first();
 const bonus=Math.max(0,Math.min(100000,Number(settings?.signup_bonus??10)));
 const exists=await db.prepare("SELECT id FROM coin_transactions WHERE user_id=? AND transaction_type='SIGNUP_BONUS'").bind(u.id).first();
 if(!exists&&bonus>0){
  const tx=id();
  await db.batch([
   db.prepare("INSERT OR IGNORE INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description) SELECT ?,?,'SIGNUP_BONUS',?,balance+?,?,'One-time signup welcome bonus' FROM coin_wallets WHERE user_id=? AND NOT EXISTS (SELECT 1 FROM coin_transactions WHERE user_id=? AND transaction_type='SIGNUP_BONUS')").bind(tx,u.id,bonus,bonus,"signup:"+u.id,u.id,u.id),
   db.prepare("UPDATE coin_wallets SET balance=balance+?,total_earned=total_earned+?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND EXISTS (SELECT 1 FROM coin_transactions WHERE id=? AND transaction_type='SIGNUP_BONUS')").bind(bonus,bonus,u.id,tx)
  ]);
 }
 }
 return u;
}
async function ownerAllowed(db,userId){const row=await db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(userId).first();return !!row}
function safeDestination(platform,value){
 let u;try{u=new URL(value)}catch{return false}
 if(u.protocol!=="https:"||u.username||u.password)return false;
 const hosts={YouTube:["youtube.com","youtu.be"],Facebook:["facebook.com","fb.com"],Instagram:["instagram.com"],TikTok:["tiktok.com"],X:["x.com","twitter.com"],Reddit:["reddit.com"],Bluesky:["bsky.app"],Twitch:["twitch.tv"],Mastodon:[]};
 const host=u.hostname.toLowerCase();if(!host.includes(".")||host==="localhost"||host.endsWith(".local")||host.endsWith(".internal")||/^\d{1,3}(\.\d{1,3}){3}$/.test(host))return false;
 if(platform==="Mastodon")return true;
 return (hosts[platform]||[]).some(h=>host===h||host.endsWith("."+h));
}
function validCreatorProfileUrl(value){
 let u;try{u=new URL(value)}catch{return false}
 if(u.protocol!=="https:"||u.username||u.password||!u.hostname.includes(".")||u.hostname==="localhost"||u.hostname.endsWith(".local")||u.hostname.endsWith(".internal")||/^\d{1,3}(\.\d{1,3}){3}$/.test(u.hostname))return false;
 const host=u.hostname.toLowerCase().replace(/^www\./,"");
 const socialHosts=["youtube.com","youtu.be","tiktok.com","x.com","twitter.com","reddit.com","bsky.app","twitch.tv"];
 if(socialHosts.some(domain=>host===domain||host.endsWith("."+domain)))return u.pathname.split("/").filter(Boolean).length>0;
 return true;
}
const CREATOR_AUTO_APPROVAL_NOTE="Automatically approved for Creator Hub access after verified-email and public HTTPS profile-link checks. Social account ownership is not independently certified by this link; use Connect Accounts for ownership verification.";
async function vipCoinMultiplier(db,userId){
 const row=await db.prepare("SELECT u.plan_key,e.plan_key AS entitlement_key,e.status,e.expires_at FROM users u LEFT JOIN user_entitlements e ON e.user_id=u.id WHERE u.id=?").bind(userId).first();
 const active=!!row&&row.status==="ACTIVE"&&(!row.expires_at||Date.parse(row.expires_at)>Date.now());
 let key=String(active?row.entitlement_key:row?.plan_key||"FREE").toUpperCase();
 if(row?.status==="ACTIVE"&&!active){await db.prepare("UPDATE user_entitlements SET status='EXPIRED',updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND status='ACTIVE'").bind(userId).run();await db.prepare("UPDATE users SET plan_key='FREE',plan_tier='FREE',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(userId).run();key="FREE";}
 let limits={};try{const catalog=await db.prepare("SELECT limits_json FROM plan_catalog WHERE plan_key=?").bind(key).first();limits=JSON.parse(catalog?.limits_json||"{}")}catch{}
 const fallback={PREMIUM:1.5,PREMIUM_PLUS:2,ULTIMATE_PREMIUM:2.5,ULTRA_ULTIMATE_PREMIUM:3,PREMIUM_PLUS_PLUS:5};
 return Math.max(1,Math.min(10,Number(limits.coin_multiplier??fallback[key]??1)));
}
async function wallet(db,userId){
 await db.prepare("INSERT OR IGNORE INTO coin_wallets(user_id) VALUES (?)").bind(userId).run();
 const w=await db.prepare("SELECT balance,held_balance,total_earned,total_spent FROM coin_wallets WHERE user_id=?").bind(userId).first();
 const tx=await db.prepare("SELECT id,transaction_type,amount,balance_after,description,created_at FROM coin_transactions WHERE user_id=? ORDER BY created_at DESC LIMIT 30").bind(userId).all();
 return {wallet:w,transactions:tx.results||[]};
}
async function notifyCreator(db,userId,title,message,category="UPDATE"){
 await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
 const announcementId=id();
 await db.batch([
  db.prepare("INSERT INTO platform_announcements(id,title,message,category,created_by,recipient_count) VALUES (?,?,?,?,?,1)").bind(announcementId,title,message,category,userId),
  db.prepare("INSERT INTO platform_notifications(id,user_id,announcement_id,title,message,category) VALUES (?,?,?,?,?,?)").bind(id(),userId,announcementId,title,message,category)
 ]);
}


const ROADMAP_TASKS=[
 {key:"portfolio_complete",level:1,level_name:"Creator Foundations",title:"Complete your Creator Portfolio",description:"Add a clear headline, bio and public portfolio URL.",coins:20,mode:"AUTO"},
 {key:"social_accounts_2",level:1,level_name:"Creator Foundations",title:"Verify 2 Social Accounts",description:"Connect two supported social accounts or complete zero-API bio verification.",coins:30,mode:"AUTO"},
 {key:"vote_3_thumbnails",level:2,level_name:"Creator Feedback",title:"Vote on 3 Thumbnails",description:"Compare three thumbnail/title pairs and leave useful one-sentence feedback.",coins:30,mode:"AUTO"},
 {key:"first_content_audit",level:2,level_name:"Creator Feedback",title:"Complete First Content Audit",description:"Submit a constructive 2–3 line audit of a creator video or concept.",coins:35,mode:"AUTO"}
];
async function awardRoadmap(db,userId,taskKey,verifiedBy="SYSTEM"){
 const task=ROADMAP_TASKS.find(x=>x.key===taskKey);if(!task)return false;
 await db.prepare("INSERT OR IGNORE INTO coin_wallets(user_id) VALUES (?)").bind(userId).run();
 const awardCoins=Math.round(task.coins*await vipCoinMultiplier(db,userId));
 const tx=id(),ref="roadmap:"+taskKey;
 const result=await db.batch([
  db.prepare("INSERT OR IGNORE INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description) SELECT ?,?,'ROADMAP_REWARD',?,balance+?,?,? FROM coin_wallets WHERE user_id=? AND NOT EXISTS (SELECT 1 FROM coin_transactions WHERE user_id=? AND reference_id=?)").bind(tx,userId,awardCoins,awardCoins,ref,"Creator Growth Roadmap · "+task.title,userId,userId,ref),
  db.prepare("UPDATE coin_wallets SET balance=balance+?,total_earned=total_earned+?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND EXISTS (SELECT 1 FROM coin_transactions WHERE id=?)").bind(awardCoins,awardCoins,userId,tx),
  db.prepare("INSERT INTO creator_roadmap_progress(user_id,task_key,status,coins_awarded,verified_by,verified_at,updated_at) VALUES (?,?,'COMPLETED',?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP) ON CONFLICT(user_id,task_key) DO UPDATE SET status='COMPLETED',coins_awarded=excluded.coins_awarded,verified_by=excluded.verified_by,verified_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE creator_roadmap_progress.status<>'COMPLETED'").bind(userId,taskKey,awardCoins,verifiedBy)
 ]);
 return true;
}
async function syncRoadmapAuto(db,userId){
 const p=await db.prepare("SELECT headline,bio,portfolio_url FROM creator_profiles WHERE user_id=?").bind(userId).first();
 if(p&&String(p.headline||"").trim().length>=3&&String(p.bio||"").trim().length>=20&&String(p.portfolio_url||"").startsWith("https://"))await awardRoadmap(db,userId,"portfolio_complete");
 const links=await db.prepare("SELECT (SELECT COUNT(DISTINCT lower(provider)) FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.user_id=? AND a.provider IN ('youtube','mastodon'))+(SELECT COUNT(DISTINCT lower(platform)) FROM reward_social_accounts WHERE user_id=? AND status='VERIFIED') AS total").bind(userId,userId).first();
 if(Number(links?.total||0)>=2)await awardRoadmap(db,userId,"social_accounts_2");
 const votes=await db.prepare("SELECT COUNT(DISTINCT test_id) AS total FROM creator_thumbnail_votes WHERE user_id=?").bind(userId).first();
 if(Number(votes?.total||0)>=3)await awardRoadmap(db,userId,"vote_3_thumbnails");
 const audit=await db.prepare("SELECT id FROM creator_feedback_submissions WHERE user_id=? AND kind='CONTENT_AUDIT' AND status='APPROVED' LIMIT 1").bind(userId).first();
 if(audit)await awardRoadmap(db,userId,"first_content_audit");
}

export async function onRequest({request,env}){
 const url=new URL(request.url),rawRoute=url.pathname.replace(/^\/api\/rewards\/?/,"").replace(/\/$/,""),ownerRoute=rawRoute.startsWith("owner/"),route=ownerRoute?rawRoute.replace(/^owner\//,"admin/"):rawRoute;
 try{
  if(!env.AIR_SNATCHER_DB)return json({error:"D1 binding AIR_SNATCHER_DB is not configured."},503);
  const who=await identityFrom(request,env),db=env.AIR_SNATCHER_DB;
  if(!who.verified)return json({error:"Please verify your email address before accessing Creator Rewards.",code:"EMAIL_VERIFICATION_REQUIRED"},403);
  await schema(db);
  await releaseExpiredCampaignReservations(db);
  const configuredOwnerEmails=[env.SUPER_ADMIN_EMAIL,env.OWNER_EMAIL,"cursedrops@gmail.com"].map(value=>String(value||"").trim().toLowerCase()).filter(Boolean);const configuredPrimaryOwner=!!who.verified&&configuredOwnerEmails.includes(String(who.email||"").trim().toLowerCase());if(configuredPrimaryOwner)await db.prepare("INSERT INTO primary_admins (user_id,email,status,updated_at) VALUES (?,? ,'ACTIVE',CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,status='ACTIVE',updated_at=CURRENT_TIMESTAMP").bind(who.id,who.email).run();const isPrimaryOwner=configuredPrimaryOwner||await ownerAllowed(db,who.id);
  const staffRecord=await db.prepare("SELECT user_id FROM staff_role_assignments WHERE user_id=?").bind(who.id).first();
  const isManagementRoute=ownerRoute||route.startsWith("admin/");
  if(isManagementRoute&&!isPrimaryOwner)return json({error:"Primary Owner access is required."},403);
  const ownerPreviewRead=isPrimaryOwner&&request.method==="GET"&&!isManagementRoute;if(!isManagementRoute&&(staffRecord||(isPrimaryOwner&&!ownerPreviewRead)))return json({error:"Owner and staff accounts can only preview Creator Hub data; User actions require a standard User account."},403);
  const user=await ensureUser(db,who,!isPrimaryOwner);
  const verificationProfile=await db.prepare("SELECT verification_status FROM creator_profiles WHERE user_id=?").bind(user.id).first();
  const creatorVerified=String(verificationProfile?.verification_status||"UNVERIFIED").toUpperCase()==="VERIFIED";
  const verificationGateRoutes=["onboarding","verification"];
  if(!isPrimaryOwner&&!verificationGateRoutes.includes(route)&&!creatorVerified)return json({error:"Complete Creator Verification and wait for Primary Super Admin approval before using Creator Rewards.",code:"CREATOR_VERIFICATION_REQUIRED",verification_status:verificationProfile?.verification_status||"UNVERIFIED"},403);
  if(route==="onboarding"&&request.method==="GET"){
   await db.prepare("INSERT OR IGNORE INTO creator_onboarding_status(user_id) VALUES (?)").bind(user.id).run();
   const row=await db.prepare("SELECT completed_at,skipped FROM creator_onboarding_status WHERE user_id=?").bind(user.id).first();
   const profile=await db.prepare("SELECT verification_status FROM creator_profiles WHERE user_id=?").bind(user.id).first();
   const status=String(profile?.verification_status||"UNVERIFIED").toUpperCase();
   return json({completed:!!row?.completed_at&&status==="VERIFIED",skipped:false,verification_status:status});
  }
  if(route==="onboarding"&&request.method==="POST"){
   const profile=await db.prepare("SELECT verification_status FROM creator_profiles WHERE user_id=?").bind(user.id).first();
   if(String(profile?.verification_status||"UNVERIFIED").toUpperCase()!=="VERIFIED")return json({error:"Creator Verification must be approved by the Primary Super Admin before Creator Hub access is unlocked.",code:"CREATOR_VERIFICATION_REQUIRED"},403);
   await db.prepare("INSERT INTO creator_onboarding_status(user_id,completed_at,skipped,updated_at) VALUES (?,CURRENT_TIMESTAMP,0,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET completed_at=CURRENT_TIMESTAMP,skipped=0,updated_at=CURRENT_TIMESTAMP").bind(user.id).run();
   return json({success:true,completed:true,skipped:false});
  }
  if(route==="roadmap"&&request.method==="GET"){
   if(!isPrimaryOwner)await syncRoadmapAuto(db,user.id);
   const rows=await db.prepare("SELECT task_key,status,proof_url,proof_note,coins_awarded,created_at,verified_at FROM creator_roadmap_progress WHERE user_id=?").bind(user.id).all();
   const progress=new Map((rows.results||[]).map(x=>[x.task_key,x]));
   const tasks=ROADMAP_TASKS.map(t=>({...t,progress:progress.get(t.key)||null,status:progress.get(t.key)?.status||"AVAILABLE"}));
   return json({tasks,completed:tasks.filter(t=>t.status==="COMPLETED").length,total:tasks.length,earned:tasks.filter(t=>t.status==="COMPLETED").reduce((n,t)=>n+t.coins,0)});
  }
  if(route==="roadmap"&&request.method==="POST"){
   const body=await request.json().catch(()=>null),taskKey=safeText(body?.task_key,60),task=ROADMAP_TASKS.find(x=>x.key===taskKey);
   if(!task||task.mode!=="MANUAL")return json({error:"This roadmap milestone is completed automatically from your account activity."},400);
   const proofUrl=safeText(body?.proof_url,500),proofNote=safeText(body?.proof_note,500);
   if(!safeDestination(task.platform,proofUrl))return json({error:"Submit a public HTTPS proof link from "+task.platform+"."},400);
   const old=await db.prepare("SELECT status FROM creator_roadmap_progress WHERE user_id=? AND task_key=?").bind(user.id,taskKey).first();
   if(old?.status==="COMPLETED")return json({error:"This milestone has already been rewarded."},409);
   if(old?.status==="PENDING")return json({error:"Your proof is already awaiting Primary Super Admin review."},409);
   await db.prepare("INSERT INTO creator_roadmap_progress(user_id,task_key,status,proof_url,proof_note) VALUES (?,?,'PENDING',?,?) ON CONFLICT(user_id,task_key) DO UPDATE SET status='PENDING',proof_url=excluded.proof_url,proof_note=excluded.proof_note,updated_at=CURRENT_TIMESTAMP").bind(user.id,taskKey,proofUrl,proofNote).run();
   const owners=await db.prepare("SELECT user_id FROM primary_admins WHERE status='ACTIVE'").all();
   for(const owner of owners.results||[])await notifyCreator(db,owner.user_id,"Creator Roadmap proof needs review",(user.display_name||"A creator")+" submitted proof for "+task.title+".","IMPORTANT");
   return json({success:true,status:"PENDING"});
  }
  if(route==="admin/roadmap"&&request.method==="GET"){
   if(!isPrimaryOwner)return json({error:"Primary Owner access is required."},403);
   const rows=await db.prepare("SELECT p.user_id,p.task_key,p.status,p.proof_url,p.proof_note,p.created_at,u.email,u.display_name FROM creator_roadmap_progress p JOIN users u ON u.id=p.user_id WHERE p.status='PENDING' ORDER BY p.created_at ASC LIMIT 300").all();
   return json({submissions:rows.results||[],tasks:ROADMAP_TASKS});
  }
  const roadmapReview=route.match(/^admin\/roadmap\/([A-Za-z0-9_-]{1,128})\/([a-z0-9_]+)$/i);
  if(roadmapReview&&request.method==="PUT"){
   if(!isPrimaryOwner)return json({error:"Primary Owner access is required."},403);
   const body=await request.json().catch(()=>null),status=safeText(body?.status,20).toUpperCase(),targetId=roadmapReview[1],taskKey=roadmapReview[2];
   if(!["COMPLETED","REJECTED"].includes(status))return json({error:"Choose COMPLETED or REJECTED."},400);
   const row=await db.prepare("SELECT user_id,status FROM creator_roadmap_progress WHERE user_id=? AND task_key=?").bind(targetId,taskKey).first();
   if(!row||row.status!=="PENDING")return json({error:"Pending roadmap proof was not found."},404);
   if(status==="COMPLETED")await awardRoadmap(db,targetId,taskKey,who.id);
   else await db.prepare("UPDATE creator_roadmap_progress SET status='REJECTED',verified_by=?,verified_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND task_key=? AND status='PENDING'").bind(who.id,targetId,taskKey).run();
   return json({success:true,status});
  }
  if(route==="portfolio"&&request.method==="GET"){
   await db.prepare("INSERT OR IGNORE INTO creator_profiles(user_id) VALUES (?)").bind(user.id).run();
   const [profile,earned,completed,accounts]=await Promise.all([
    db.prepare("SELECT headline,bio,niche,portfolio_url,website_url,public_enabled,leaderboard_opt_in,show_social_accounts,verification_status,updated_at FROM creator_profiles WHERE user_id=?").bind(user.id).first(),
    db.prepare("SELECT total_earned FROM coin_wallets WHERE user_id=?").bind(user.id).first(),
    db.prepare("SELECT COUNT(*) AS total FROM reward_submissions WHERE user_id=? AND status='VALID'").bind(user.id).first(),
    db.prepare("SELECT (SELECT COUNT(*) FROM social_accounts WHERE user_id=?)+(SELECT COUNT(*) FROM reward_social_accounts WHERE user_id=?) AS total").bind(user.id,user.id).first()
   ]);
   return json({profile,stats:{total_earned:Number(earned?.total_earned||0),verified_tasks:Number(completed?.total||0),connected_accounts:Number(accounts?.total||0)}});
  }
  if(route==="portfolio"&&request.method==="PATCH"){
   const body=await request.json().catch(()=>null);if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"A valid portfolio update is required."},400);
   const headline=safeText(body.headline,100),bio=safeText(body.bio,1200),niche=safeText(body.niche,80),portfolioUrl=safeText(body.portfolio_url,500),websiteUrl=safeText(body.website_url,500);
   const safeLink=value=>{if(!value)return true;try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password&&u.href.length<=500&&u.hostname.includes(".")&&!["localhost"].includes(u.hostname)&&!u.hostname.endsWith(".local")&&!u.hostname.endsWith(".internal")}catch{return false}};
   if(headline.length<3)return json({error:"Add a creator headline of at least 3 characters."},400);
   if(!safeLink(portfolioUrl)||!safeLink(websiteUrl))return json({error:"Portfolio and website links must be valid public HTTPS URLs."},400);
   await db.prepare("INSERT INTO creator_profiles(user_id,headline,bio,niche,portfolio_url,website_url,public_enabled,leaderboard_opt_in,show_social_accounts) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET headline=excluded.headline,bio=excluded.bio,niche=excluded.niche,portfolio_url=excluded.portfolio_url,website_url=excluded.website_url,public_enabled=excluded.public_enabled,leaderboard_opt_in=excluded.leaderboard_opt_in,show_social_accounts=excluded.show_social_accounts,updated_at=CURRENT_TIMESTAMP").bind(user.id,headline,bio,niche,portfolioUrl,websiteUrl,body.public_enabled===false?0:1,body.leaderboard_opt_in===false?0:1,body.show_social_accounts===false?0:1).run();
   return json({success:true,profile:await db.prepare("SELECT headline,bio,niche,portfolio_url,website_url,public_enabled,leaderboard_opt_in,verification_status,updated_at FROM creator_profiles WHERE user_id=?").bind(user.id).first()});
  }
  if(route==="creators"&&request.method==="GET"){
   const q=safeText(new URL(request.url).searchParams.get("q"),80),term="%"+q+"%";
   const rows=await db.prepare("SELECT p.user_id,u.display_name,p.headline,p.niche,p.portfolio_url,p.website_url,p.verification_status,COALESCE(w.total_earned,0) AS total_earned,(SELECT COUNT(*) FROM reward_submissions s WHERE s.user_id=p.user_id AND s.status='VALID') AS verified_tasks FROM creator_profiles p JOIN users u ON u.id=p.user_id LEFT JOIN coin_wallets w ON w.user_id=p.user_id WHERE p.public_enabled=1 AND u.status='ACTIVE' AND u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id) AND (?='' OR u.display_name LIKE ? OR p.headline LIKE ? OR p.niche LIKE ?) ORDER BY p.updated_at DESC LIMIT 40").bind(q,term,term,term).all();
   return json({creators:rows.results||[]});
  }
  const publicCreator=route.match(/^creators\/([a-f0-9-]{36})$/i);
  if(publicCreator&&request.method==="GET"){
   const creator=await db.prepare("SELECT p.user_id,u.display_name,p.headline,p.bio,p.niche,p.portfolio_url,p.website_url,p.show_social_accounts,p.verification_status,COALESCE(w.total_earned,0) AS total_earned,(SELECT COUNT(*) FROM reward_submissions s WHERE s.user_id=p.user_id AND s.status='VALID') AS verified_tasks FROM creator_profiles p JOIN users u ON u.id=p.user_id LEFT JOIN coin_wallets w ON w.user_id=p.user_id WHERE p.user_id=? AND p.public_enabled=1 AND u.status='ACTIVE' AND u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)").bind(publicCreator[1]).first();
   if(!creator)return json({error:"Public creator profile not found."},404);
   const accounts=Number(creator.show_social_accounts)!==0?await db.prepare("SELECT platform,handle AS username,handle AS display_name,profile_url,'MANUAL' AS connection_type FROM reward_social_accounts WHERE user_id=? AND status='VERIFIED' UNION ALL SELECT CASE provider WHEN 'youtube' THEN 'YouTube' WHEN 'facebook' THEN 'Facebook' WHEN 'instagram' THEN 'Instagram' WHEN 'twitch' THEN 'Twitch' WHEN 'bluesky' THEN 'Bluesky' WHEN 'mastodon' THEN 'Mastodon' ELSE provider END AS platform,username,display_name,profile_url,'OAUTH' AS connection_type FROM social_accounts WHERE user_id=? AND provider IN ('youtube','bluesky','mastodon') ORDER BY platform LIMIT 20").bind(publicCreator[1],publicCreator[1]).all():{results:[]};
   return json({creator,accounts:accounts.results||[]});
  }
  if(route==="leaderboard"&&request.method==="GET"){
   const rows=await db.prepare("SELECT p.user_id,u.display_name,p.headline,p.niche,p.verification_status,COALESCE(w.total_earned,0) AS total_earned,(SELECT COUNT(*) FROM reward_submissions s WHERE s.user_id=p.user_id AND s.status='VALID') AS verified_tasks FROM creator_profiles p JOIN users u ON u.id=p.user_id LEFT JOIN coin_wallets w ON w.user_id=p.user_id WHERE p.public_enabled=1 AND p.leaderboard_opt_in=1 AND u.status='ACTIVE' AND u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id) ORDER BY total_earned DESC,verified_tasks DESC,p.updated_at ASC LIMIT 50").all();
   return json({leaderboard:(rows.results||[]).map((row,index)=>({...row,rank:index+1})),metric:"Verified AIR coins earned",generated_at:now()});
  }
  if(route==="verification"&&request.method==="GET"){
   const [profile,requestRow]=await Promise.all([
    db.prepare("SELECT verification_status FROM creator_profiles WHERE user_id=?").bind(user.id).first(),
    db.prepare("SELECT id,proof_url,message,status,review_note,created_at,reviewed_at FROM creator_verification_requests WHERE user_id=? ORDER BY created_at DESC LIMIT 1").bind(user.id).first()
   ]);
   let current=requestRow||null;
   if(current?.status==="PENDING"&&validCreatorProfileUrl(current.proof_url)){
    const changed=await db.prepare("UPDATE creator_verification_requests SET status='APPROVED',review_note=?,reviewed_by='SYSTEM',reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND status='PENDING'").bind(CREATOR_AUTO_APPROVAL_NOTE,current.id,user.id).run();
    if(Number(changed.meta?.changes||0)===1){
     await db.batch([
      db.prepare("UPDATE creator_profiles SET verification_status='VERIFIED',updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(user.id),
      db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(id(),user.id,"CREATOR_VERIFICATION_AUTO_APPROVED","CREATOR_VERIFICATION",current.id,JSON.stringify({user_id:user.id,proof_url:current.proof_url,review_note:CREATOR_AUTO_APPROVAL_NOTE}))
     ]);
     await notifyCreator(db,user.id,"Creator Hub access approved","Your public creator profile link passed the automatic format checks. Creator Hub is now available. Social account ownership still needs Connect Accounts verification where required.","IMPORTANT");
     current={...current,status:"APPROVED",review_note:CREATOR_AUTO_APPROVAL_NOTE,reviewed_at:now()};
    }
   }
   const latest=await db.prepare("SELECT verification_status FROM creator_profiles WHERE user_id=?").bind(user.id).first();
   return json({verification_status:latest?.verification_status||profile?.verification_status||"UNVERIFIED",request:current});
  }
  if(route==="verification"&&request.method==="POST"){
   const body=await request.json().catch(()=>null),proofUrl=safeText(body?.proof_url,500),message=safeText(body?.message,1000);
   if(proofUrl.length>500||!validCreatorProfileUrl(proofUrl))return json({error:"Enter a valid public HTTPS creator profile or portfolio URL. Social links must point to a profile/channel, not a platform homepage."},400);
   const requestId=id();
   await db.batch([
    db.prepare("INSERT INTO creator_verification_requests(id,user_id,proof_url,message,status,review_note,reviewed_by,reviewed_at) VALUES (?,?,?,?,'APPROVED',?,'SYSTEM',CURRENT_TIMESTAMP)").bind(requestId,user.id,proofUrl,message,CREATOR_AUTO_APPROVAL_NOTE),
    db.prepare("INSERT INTO creator_profiles(user_id,verification_status) VALUES (?,'VERIFIED') ON CONFLICT(user_id) DO UPDATE SET verification_status='VERIFIED',updated_at=CURRENT_TIMESTAMP").bind(user.id),
    db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(id(),user.id,"CREATOR_VERIFICATION_AUTO_APPROVED","CREATOR_VERIFICATION",requestId,JSON.stringify({user_id:user.id,proof_url:proofUrl,review_note:CREATOR_AUTO_APPROVAL_NOTE}))
   ]);
   await awardRoadmap(db,user.id,"verification_request");
   await notifyCreator(db,user.id,"Creator Hub access approved","Your public creator profile link passed the automatic format checks. Creator Hub is now available. Social account ownership still needs Connect Accounts verification where required.","IMPORTANT");
   return json({success:true,request_id:requestId,status:"APPROVED",verification_status:"VERIFIED",message:"Your creator profile link passed the automatic checks. Creator Hub access is approved."},201);
  }
  if(route==="collaborations"&&request.method==="GET"){
   const [incoming,outgoing]=await Promise.all([
    db.prepare("SELECT c.id,c.title,c.message,c.status,c.created_at,u.id AS creator_id,u.display_name AS creator_name FROM creator_collaboration_requests c JOIN users u ON u.id=c.sender_id WHERE c.recipient_id=? ORDER BY c.created_at DESC LIMIT 50").bind(user.id).all(),
    db.prepare("SELECT c.id,c.title,c.message,c.status,c.created_at,u.id AS creator_id,u.display_name AS creator_name FROM creator_collaboration_requests c JOIN users u ON u.id=c.recipient_id WHERE c.sender_id=? ORDER BY c.created_at DESC LIMIT 50").bind(user.id).all()
   ]);
   return json({incoming:incoming.results||[],outgoing:outgoing.results||[]});
  }
  if(route==="collaborations"&&request.method==="POST"){
   const body=await request.json().catch(()=>null),recipientId=safeText(body?.recipient_user_id,80),title=safeText(body?.title,120),message=safeText(body?.message,1000);
   const connected=await db.prepare("SELECT (SELECT COUNT(*) FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.user_id=? AND a.provider IN ('youtube','bluesky','mastodon'))+(SELECT COUNT(*) FROM reward_social_accounts WHERE user_id=? AND status='VERIFIED') AS total").bind(user.id,user.id).first();
   if(Number(connected?.total||0)<1)return json({error:"Connect and verify at least one social account before sending a Shoutout or Collaboration request.",code:"SOCIAL_ACCOUNT_REQUIRED"},403);
   if(!recipientId||recipientId===user.id||title.length<3||message.length<10)return json({error:"Choose another public creator and provide a title plus at least 10 characters of context."},400);
   const target=await db.prepare("SELECT u.id FROM users u JOIN creator_profiles p ON p.user_id=u.id WHERE u.id=? AND u.role='USER' AND u.status='ACTIVE' AND p.public_enabled=1 AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)").bind(recipientId).first();
   if(!target)return json({error:"That creator is not accepting public collaboration requests."},404);
   const recent=await db.prepare("SELECT COUNT(*) AS total FROM creator_collaboration_requests WHERE sender_id=? AND created_at>=datetime('now','-1 day')").bind(user.id).first();
   if(Number(recent?.total||0)>=10)return json({error:"You can send up to 10 collaboration requests per day."},429);
   const duplicate=await db.prepare("SELECT id FROM creator_collaboration_requests WHERE sender_id=? AND recipient_id=? AND status='PENDING' LIMIT 1").bind(user.id,recipientId).first();
   if(duplicate)return json({error:"A collaboration request to this creator is already pending."},409);
   const requestId=id();await db.prepare("INSERT INTO creator_collaboration_requests(id,sender_id,recipient_id,title,message) VALUES (?,?,?,?,?)").bind(requestId,user.id,recipientId,title,message).run();
   await awardRoadmap(db,user.id,"first_collaboration");
   await notifyCreator(db,recipientId,"New creator collaboration invitation",(user.display_name||"A creator")+" invited you to collaborate: "+title,"UPDATE");
   return json({success:true,id:requestId,status:"PENDING"},201);
  }
  const collaboration=route.match(/^collaborations\/([a-f0-9-]{36})$/i);
  if(collaboration&&request.method==="PATCH"){
   const body=await request.json().catch(()=>null),status=safeText(body?.status,20).toUpperCase();
   if(!["ACCEPTED","DECLINED","CANCELLED"].includes(status))return json({error:"Choose Accept, Decline or Cancel."},400);
   const row=await db.prepare("SELECT id,sender_id,recipient_id,status FROM creator_collaboration_requests WHERE id=?").bind(collaboration[1]).first();
   if(!row||row.status!=="PENDING")return json({error:"This collaboration request is no longer pending."},409);
   const allowed=status==="CANCELLED"?row.sender_id===user.id:row.recipient_id===user.id;
   if(!allowed)return json({error:"Only the invited creator can accept or decline; only the sender can cancel."},403);
   const changed=await db.prepare("UPDATE creator_collaboration_requests SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PENDING'").bind(status,row.id).run();
   if(Number(changed.meta?.changes||0)!==1)return json({error:"This collaboration request changed. Refresh and try again."},409);
   const recipient=status==="CANCELLED"?row.recipient_id:row.sender_id;
   const statusText=status==="ACCEPTED"?"accepted":status==="DECLINED"?"declined":"cancelled";
   await notifyCreator(db,recipient,"Collaboration request "+statusText,"A creator collaboration request was "+statusText+". Open Creator Hub → Collaborations for details.","UPDATE");
   return json({success:true,status});
  }
  const collaborationMessages=route.match(/^collaborations\/([a-f0-9-]{36})\/messages$/i);
  if(collaborationMessages&&(request.method==="GET"||request.method==="POST")){
   const thread=await db.prepare("SELECT id,sender_id,recipient_id,status FROM creator_collaboration_requests WHERE id=?").bind(collaborationMessages[1]).first();
   if(!thread||![thread.sender_id,thread.recipient_id].includes(user.id))return json({error:"Collaboration conversation not found."},404);
   if(thread.status!=="ACCEPTED")return json({error:"Accept the collaboration request before opening its project conversation."},409);
   if(request.method==="GET"){
    const rows=await db.prepare("SELECT m.id,m.sender_id,m.message,m.created_at,u.display_name AS sender_name FROM creator_collaboration_messages m JOIN users u ON u.id=m.sender_id WHERE m.collaboration_id=? ORDER BY m.created_at ASC LIMIT 200").bind(thread.id).all();
    return json({messages:rows.results||[],collaboration_id:thread.id});
   }
   const body=await request.json().catch(()=>null),message=safeText(body?.message,2000);
   if(message.length<1)return json({error:"Write a message before sending."},400);
   const recent=await db.prepare("SELECT COUNT(*) AS total FROM creator_collaboration_messages WHERE sender_id=? AND created_at>=datetime('now','-1 hour')").bind(user.id).first();
   if(Number(recent?.total||0)>=60)return json({error:"You can send up to 60 collaboration messages per hour."},429);
   const messageId=id(),recipient=thread.sender_id===user.id?thread.recipient_id:thread.sender_id;
   await db.prepare("INSERT INTO creator_collaboration_messages(id,collaboration_id,sender_id,message) VALUES (?,?,?,?)").bind(messageId,thread.id,user.id,message).run();
   await notifyCreator(db,recipient,"New collaboration project message",(user.display_name||"Your collaborator")+" sent a message in your accepted project conversation.","UPDATE");
   return json({success:true,id:messageId},201);
  }
  if(route==="admin/verifications"&&request.method==="GET"){
   if(!isPrimaryOwner)return json({error:"Primary Owner access is required."},403);
   const status=safeText(new URL(request.url).searchParams.get("status"),20).toUpperCase();
   const filter=["PENDING","APPROVED","REJECTED"].includes(status)?" WHERE v.status=?":"";
   const rows=await db.prepare("SELECT v.id,v.user_id,v.proof_url,v.message,v.status,v.review_note,v.created_at,u.email,u.display_name,COALESCE(u.plan_key,'FREE') AS plan_key FROM creator_verification_requests v JOIN users u ON u.id=v.user_id"+filter+" ORDER BY CASE v.status WHEN 'PENDING' THEN 0 ELSE 1 END,CASE COALESCE(u.plan_key,'FREE') WHEN 'PREMIUM_PLUS_PLUS' THEN 0 WHEN 'ULTRA_ULTIMATE_PREMIUM' THEN 1 WHEN 'ULTIMATE_PREMIUM' THEN 2 WHEN 'PREMIUM_PLUS' THEN 3 WHEN 'PREMIUM' THEN 4 ELSE 5 END,v.created_at DESC LIMIT 200").bind(...(["PENDING","APPROVED","REJECTED"].includes(status)?[status]:[])).all();
   return json({requests:rows.results||[]});
  }
  if(route==="admin/verifications"&&request.method==="PATCH"){
   if(!isPrimaryOwner)return json({error:"Primary Owner access is required."},403);
   const body=await request.json().catch(()=>null),requestId=safeText(body?.id,80),status=safeText(body?.status,20).toUpperCase(),note=safeText(body?.review_note,500);
   if(!requestId||!["APPROVED","REJECTED"].includes(status))return json({error:"Choose a request and an approval or rejection decision."},400);
   const existing=await db.prepare("SELECT id,user_id,status FROM creator_verification_requests WHERE id=?").bind(requestId).first();
   if(!existing)return json({error:"Verification request not found."},404);
   await db.batch([
    db.prepare("UPDATE creator_verification_requests SET status=?,review_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,note,who.email,requestId),
    db.prepare("UPDATE creator_profiles SET verification_status=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(status==="APPROVED"?"VERIFIED":"UNVERIFIED",existing.user_id),
    db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(id(),who.id,"CREATOR_VERIFICATION_"+status,"CREATOR_VERIFICATION",requestId,JSON.stringify({user_id:existing.user_id,review_note:note}))
   ]);
   await notifyCreator(db,existing.user_id,status==="APPROVED"?"Creator verification approved":"Creator verification needs an update",status==="APPROVED"?"Your creator verification was approved. Your public profile now displays the verified creator badge.":("Your creator verification request was not approved. Reviewer note: "+(note||"Please review your proof and submit an updated request.")),"IMPORTANT");
   return json({success:true,status});
  }
  if(route==="admin/wallet"&&request.method==="GET"){
   if(!isPrimaryOwner)return json({error:"Primary Owner access is required."},403);
   const targetId=safeText(new URL(request.url).searchParams.get("user_id"),80);
   if(!targetId)return json({error:"Enter a User ID."},400);
   const target=await db.prepare("SELECT id,email,display_name,status FROM users WHERE id=? AND role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=users.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=users.id)").bind(targetId).first();
   if(!target)return json({error:"Standard User account not found."},404);
   await db.prepare("INSERT OR IGNORE INTO coin_wallets(user_id) VALUES (?)").bind(targetId).run();
   const [w,transactions]=await Promise.all([
    db.prepare("SELECT balance,held_balance,total_earned,total_spent,updated_at FROM coin_wallets WHERE user_id=?").bind(targetId).first(),
    db.prepare("SELECT id,transaction_type,amount,balance_after,description,created_at FROM coin_transactions WHERE user_id=? ORDER BY created_at DESC LIMIT 20").bind(targetId).all()
   ]);
   return json({user:target,wallet:w,transactions:transactions.results||[]});
  }
  if(route==="admin/wallet-adjustment"&&request.method==="POST"){
   if(!isPrimaryOwner)return json({error:"Primary Owner access is required."},403);
   const body=await request.json().catch(()=>null),targetId=safeText(body?.user_id,80),targetBalance=Number(body?.balance),reason=safeText(body?.reason,300);
   if(!targetId||!Number.isSafeInteger(targetBalance)||targetBalance<0||targetBalance>100000000||reason.length<5)return json({error:"Enter a valid User ID, target balance from 0 to 100,000,000 coins, and a reason of at least 5 characters."},400);
   const target=await db.prepare("SELECT id,email FROM users WHERE id=? AND role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=users.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=users.id)").bind(targetId).first();
   if(!target)return json({error:"Standard User account not found."},404);
   await db.prepare("INSERT OR IGNORE INTO coin_wallets(user_id) VALUES (?)").bind(targetId).run();
   const current=await db.prepare("SELECT balance FROM coin_wallets WHERE user_id=?").bind(targetId).first(),before=Number(current?.balance||0),delta=targetBalance-before;
   if(delta===0)return json({success:true,unchanged:true,balance:before,adjustment:0});
   const transactionId=id(),details={user_id:targetId,email:target.email,previous_balance:before,new_balance:targetBalance,adjustment:delta,reason};
   const results=await db.batch([
    db.prepare("UPDATE coin_wallets SET balance=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND balance=?").bind(targetBalance,targetId,before),
    db.prepare("INSERT INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description,metadata_json) SELECT ?,?,'OWNER_ADJUSTMENT',?,?,?,?,? WHERE changes()=1").bind(transactionId,targetId,delta,targetBalance,"owner-adjustment:"+transactionId,reason,JSON.stringify({actor_id:who.id,previous_balance:before})),
    db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) SELECT ?,?,'OWNER_WALLET_BALANCE_ADJUSTED','USER_ACCOUNT',?,? WHERE EXISTS (SELECT 1 FROM coin_transactions WHERE id=?)").bind(id(),who.id,targetId,JSON.stringify(details),transactionId)
   ]);
   if(!(results[0]?.meta?.changes>0))return json({error:"This wallet changed while you were adjusting it. Reload the current balance and try again."},409);
   return json({success:true,balance:targetBalance,previous_balance:before,adjustment:delta,transaction_id:transactionId},200);
  }
  if(route==="wallet"&&request.method==="GET")return json(await wallet(db,user.id));
  if(route==="accounts"&&request.method==="GET"){
   const [oauthRows,manualRows]=await Promise.all([
    db.prepare("SELECT a.id,CASE a.provider WHEN 'youtube' THEN 'YouTube' WHEN 'twitch' THEN 'Twitch' WHEN 'mastodon' THEN 'Mastodon' WHEN 'bluesky' THEN 'Bluesky' ELSE a.provider END AS platform,COALESCE(NULLIF(a.username,''),NULLIF(a.display_name,''),a.provider_user_id) AS handle,a.profile_url,a.connected_at AS created_at,'OAUTH' AS connection_type FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.user_id=? AND a.provider IN ('youtube','mastodon') ORDER BY a.connected_at DESC").bind(user.id).all(),
    db.prepare("SELECT id,platform,handle,profile_url,created_at,'MANUAL' AS connection_type FROM reward_social_accounts WHERE user_id=? AND status='VERIFIED' ORDER BY platform").bind(user.id).all()
   ]);
   return json({accounts:[...(oauthRows.results||[]),...(manualRows.results||[])],platforms,manage_url:"/connect-accounts.html?manage=1"});
  }
  if(route==="accounts"&&request.method==="POST"){
   return json({error:"Unverified profile links cannot be added manually. Use Connect Accounts to complete OAuth or bio-code ownership verification."},403);
   const b=await request.json().catch(()=>null),platform=safeText(b?.platform,20),handle=safeText(b?.handle,100),profile=safeText(b?.profile_url,500);
   if(!platforms.includes(platform)||!handle||handle.length>100||!safeDestination(platform,profile))return json({error:"Choose a supported platform and enter its public HTTPS profile URL and handle."},400);
   await db.prepare("INSERT INTO reward_social_accounts(id,user_id,platform,handle,profile_url,status) VALUES (?,?,?,?,?,'MANUAL') ON CONFLICT(user_id,platform) DO UPDATE SET handle=excluded.handle,profile_url=excluded.profile_url,status='MANUAL',updated_at=CURRENT_TIMESTAMP").bind(id(),user.id,platform,handle,profile).run();
   return json({success:true,message:"Public profile link saved.",platform,handle,profile_url:profile},201);
  }
  if(route==="accounts"&&request.method==="DELETE"){
   const b=await request.json().catch(()=>null),accountId=safeText(b?.account_id,80);
   if(!accountId)return json({error:"Profile link ID is required."},400);
   const result=await db.prepare("DELETE FROM reward_social_accounts WHERE id=? AND user_id=?").bind(accountId,user.id).run();
   if(!(result.meta?.changes>0))return json({error:"Manual profile link not found."},404);
   return json({success:true,deleted:true});
  }
  if(route==="tasks"&&request.method==="GET"){
   const today=new Date().toISOString().slice(0,10);
   let rows;
   try{rows=await db.prepare("SELECT t.id,t.title,t.category,t.platform,t.description,t.destination_url,t.reward_coins,t.timer_seconds,COALESCE(t.quantity,1) AS quantity,(SELECT COUNT(*) FROM reward_submissions qs WHERE qs.task_id=t.id AND qs.status!='INVALID' AND qs.session_state!='EXPIRED') AS quantity_used,c.id AS campaign_id,c.name AS campaign_name,c.objective AS campaign_objective,c.tier AS campaign_tier,CASE WHEN s.id IS NULL THEN 'AVAILABLE' WHEN s.session_state='EXPIRED' THEN 'EXPIRED' ELSE s.status END AS user_status,s.id AS submission_id,s.ready_at,s.submitted_at,s.session_state,CASE WHEN t.campaign_id IS NULL THEN NULL ELSE MAX(0,COALESCE(b.allocated_coins,0)-COALESCE(b.reserved_coins,0)-COALESCE(b.spent_coins,0)) END AS campaign_budget_available FROM reward_tasks t LEFT JOIN campaigns c ON c.id=t.campaign_id LEFT JOIN campaign_reward_budgets b ON b.campaign_id=t.campaign_id LEFT JOIN reward_submissions s ON s.task_id=t.id AND s.user_id=? WHERE t.active=1 AND lower(t.platform) IN ('youtube','facebook','instagram','tiktok','x','reddit','bluesky','twitch','mastodon') AND (s.id IS NOT NULL OR (SELECT COUNT(*) FROM reward_submissions qs WHERE qs.task_id=t.id AND qs.status!='INVALID' AND qs.session_state!='EXPIRED')<COALESCE(t.quantity,1)) AND (t.campaign_id IS NULL OR (c.status='ACTIVE' AND (c.start_date IS NULL OR c.start_date<=?) AND (c.end_date IS NULL OR c.end_date>=?) AND (s.id IS NOT NULL OR COALESCE(b.allocated_coins,0)-COALESCE(b.reserved_coins,0)-COALESCE(b.spent_coins,0)>=t.reward_coins))) ORDER BY t.created_at DESC").bind(user.id,today,today).all();}
   catch(queryError){rows=await db.prepare("SELECT t.id,t.title,t.category,t.platform,t.description,t.destination_url,t.reward_coins,t.timer_seconds,COALESCE(t.quantity,1) AS quantity,CASE WHEN s.id IS NULL THEN 'AVAILABLE' WHEN s.session_state='EXPIRED' THEN 'EXPIRED' ELSE s.status END AS user_status,s.id AS submission_id,s.ready_at,s.submitted_at,s.session_state,NULL AS campaign_id,NULL AS campaign_name,NULL AS campaign_objective,NULL AS campaign_tier,NULL AS campaign_budget_available,0 AS quantity_used FROM reward_tasks t LEFT JOIN reward_submissions s ON s.task_id=t.id AND s.user_id=? WHERE t.active=1 AND lower(t.platform) IN ('youtube','facebook','instagram','tiktok','x','reddit','bluesky','twitch','mastodon') ORDER BY t.created_at DESC").bind(user.id).all();}

   const settings=await db.prepare("SELECT category,display_name,active,default_timer_seconds FROM reward_category_settings").all();
   return json({tasks:rows.results||[],categories:settings.results||[]});
  }
  const start=route.match(/^tasks\/([a-f0-9-]+)\/start$/);
  if(start&&request.method==="POST"){
   const task=await db.prepare("SELECT t.*,c.status AS campaign_status,c.start_date AS campaign_start_date,c.end_date AS campaign_end_date FROM reward_tasks t LEFT JOIN campaigns c ON c.id=t.campaign_id WHERE t.id=? AND t.active=1").bind(start[1]).first();
   if(!task)return json({error:"Task is not available."},404);
   const linked=await db.prepare("SELECT 1 AS connected FROM reward_social_accounts WHERE user_id=? AND lower(platform)=lower(?) UNION ALL SELECT 1 AS connected FROM social_accounts a JOIN social_oauth_tokens t ON t.account_id=a.id WHERE a.user_id=? AND lower(a.provider)=lower(?) LIMIT 1").bind(user.id,task.platform,user.id,task.platform).first();
   if(!linked)return json({error:"Add your public "+task.platform+" profile link in Creator Hub → My accounts before starting this task."},403);
   if(task.campaign_id){const today=new Date().toISOString().slice(0,10);if(task.campaign_status!=="ACTIVE"||(task.campaign_start_date&&task.campaign_start_date>today)||(task.campaign_end_date&&task.campaign_end_date<today))return json({error:"This campaign is not currently active. Choose another available task."},409);}
   const existing=await db.prepare("SELECT id,status,ready_at,session_state,submitted_at FROM reward_submissions WHERE task_id=? AND user_id=?").bind(task.id,user.id).first();
   if(existing&&!(existing.status==="PENDING"&&existing.session_state==="EXPIRED"&&!existing.submitted_at))return json({error:existing.status==="PENDING"?"This task is already awaiting review.": "This task has already been reviewed."},409);if(!existing){const used=await db.prepare("SELECT COUNT(*) AS total FROM reward_submissions WHERE task_id=? AND status!='INVALID' AND session_state!='EXPIRED'").bind(task.id).first();if(Number(used?.total||0)>=Number(task.quantity||1))return json({error:"All available places for this campaign task have been filled."},409);}
   const settings=await db.prepare("SELECT active FROM reward_category_settings WHERE category=?").bind(task.category).first();
   if(!settings?.active)return json({error:"This task category is temporarily unavailable."},409);
   const timer=Math.max(5,Math.min(3600,Number(task.timer_seconds)||30)),started=Date.now(),sid=existing?.id||id(),ready=new Date(started+timer*1000).toISOString();
   if(task.campaign_id){const reserve=await db.prepare("UPDATE campaign_reward_budgets SET reserved_coins=reserved_coins+?,updated_at=CURRENT_TIMESTAMP WHERE campaign_id=? AND allocated_coins-reserved_coins-spent_coins>=?").bind(task.reward_coins,task.campaign_id,task.reward_coins).run();if(!(reserve.meta?.changes>0))return json({error:"This campaign has insufficient available reward budget. Please choose another task."},409);}
   try{
    if(existing){
     const results=await db.batch([
      db.prepare("UPDATE reward_submissions SET started_at=?,ready_at=?,submitted_at=NULL,reviewed_at=NULL,reviewed_by=NULL,review_reason='',proof_url='',proof_note='',reward_coins=?,campaign_budget_reserved=?,session_state='ACTIVE',escrow_status='HELD',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PENDING' AND session_state='EXPIRED' AND submitted_at IS NULL").bind(new Date(started).toISOString(),ready,task.reward_coins,task.campaign_id?1:0,sid),
      db.prepare("UPDATE coin_escrow SET amount=?,status='HELD',updated_at=CURRENT_TIMESTAMP WHERE submission_id=?").bind(task.reward_coins,sid)
     ]);
     if(!(results[0]?.meta?.changes>0))throw new Error("This expired task could not be restarted. Refresh the task list and try again.");
    }else{
     await db.batch([
      db.prepare("INSERT INTO reward_submissions(id,task_id,user_id,started_at,ready_at,reward_coins,campaign_budget_reserved) VALUES (?,?,?,?,?,?,?)").bind(sid,task.id,user.id,new Date(started).toISOString(),ready,task.reward_coins,task.campaign_id?1:0),
      db.prepare("INSERT INTO coin_escrow(id,submission_id,user_id,amount,status) VALUES (?,?,?,?,'HELD')").bind(id(),sid,user.id,task.reward_coins)
     ]);
    }
   }catch(err){if(task.campaign_id)await db.prepare("UPDATE campaign_reward_budgets SET reserved_coins=MAX(0,reserved_coins-?),updated_at=CURRENT_TIMESTAMP WHERE campaign_id=?").bind(task.reward_coins,task.campaign_id).run();throw err;}
   return json({submission_id:sid,ready_at:ready,timer_seconds:timer,destination_url:task.destination_url});
  }
  const submit=route.match(/^tasks\/([a-f0-9-]+)\/submit$/);
  if(submit&&request.method==="POST"){
   const sid=submit[1],s=await db.prepare("SELECT s.id,s.status,s.ready_at,s.session_state,t.platform FROM reward_submissions s JOIN reward_tasks t ON t.id=s.task_id WHERE s.id=? AND s.user_id=?").bind(sid,user.id).first();
   if(!s)return json({error:"Task session not found."},404);
   if(s.session_state==="EXPIRED")return json({error:"This task session expired. Return to the task list and start it again."},409);
   if(s.status!=="PENDING")return json({error:"This task has already been submitted."},409);
   if(Date.now()<Date.parse(s.ready_at))return json({error:"The server-controlled task timer has not finished yet."},409);
   const body=await request.json().catch(()=>null),proofUrl=safeText(body?.proof_url,500),proofNote=safeText(body?.proof_note,500);
   if(!safeDestination(s.platform,proofUrl))return json({error:"Submit a public HTTPS proof link from the same official platform before requesting review."},400);
   await db.prepare("UPDATE reward_submissions SET proof_url=?,proof_note=?,submitted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND status='PENDING'").bind(proofUrl,proofNote,sid,user.id).run();
   return json({success:true,status:"PENDING",message:"Submitted for admin verification."});
  }
  if(route==="admin/tasks"&&request.method==="GET"){
   if(!isPrimaryOwner)return json({error:"Primary Owner access is required."},403);
   const rows=await db.prepare("SELECT t.id,t.title,t.category,t.platform,t.description,t.destination_url,t.reward_coins,t.timer_seconds,t.active,t.campaign_id,t.created_at,c.name AS campaign_name,c.status AS campaign_status,u.email AS campaign_owner_email,COALESCE(b.allocated_coins,0) AS campaign_budget_allocated,COALESCE(b.reserved_coins,0) AS campaign_budget_reserved,COALESCE(b.spent_coins,0) AS campaign_budget_spent FROM reward_tasks t LEFT JOIN campaigns c ON c.id=t.campaign_id LEFT JOIN users u ON u.id=c.owner_id LEFT JOIN campaign_reward_budgets b ON b.campaign_id=t.campaign_id ORDER BY t.created_at DESC LIMIT 200").all();
   const submissions=await db.prepare("SELECT s.id,s.task_id,s.user_id,u.email,t.title,t.platform,t.campaign_id,c.name AS campaign_name,s.status,s.session_state,s.reward_coins,s.started_at,s.submitted_at,s.reviewed_at,s.review_reason,s.proof_url,s.proof_note FROM reward_submissions s JOIN users u ON u.id=s.user_id JOIN reward_tasks t ON t.id=s.task_id LEFT JOIN campaigns c ON c.id=t.campaign_id ORDER BY CASE WHEN s.status='PENDING' AND s.session_state!='EXPIRED' THEN 0 WHEN s.session_state='EXPIRED' THEN 1 ELSE 2 END,s.created_at DESC LIMIT 300").all();
   const campaigns=await db.prepare("SELECT c.id,c.name,c.status,c.start_date,c.end_date,u.email AS owner_email,COALESCE(b.allocated_coins,0) AS allocated_coins,COALESCE(b.reserved_coins,0) AS reserved_coins,COALESCE(b.spent_coins,0) AS spent_coins,MAX(0,COALESCE(b.allocated_coins,0)-COALESCE(b.reserved_coins,0)-COALESCE(b.spent_coins,0)) AS available_coins FROM campaigns c JOIN users u ON u.id=c.owner_id LEFT JOIN campaign_reward_budgets b ON b.campaign_id=c.id WHERE c.status='ACTIVE' AND u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id) ORDER BY c.created_at DESC LIMIT 250").all();
   return json({tasks:rows.results||[],submissions:submissions.results||[],campaigns:campaigns.results||[]});
  }
  if(route==="admin/tasks"&&request.method==="POST"){
   if(!isPrimaryOwner)return json({error:"Primary Owner access is required."},403);
   const b=await request.json().catch(()=>null),title=safeText(b?.title,120),category=safeText(b?.category,20),platform=safeText(b?.platform,20),description=safeText(b?.description,2000),destination=safeText(b?.destination_url,500),reward=Number(b?.reward_coins),timer=Number(b?.timer_seconds),campaignId=safeText(b?.campaign_id,36);
   if(title.length<3||!categories.includes(category)||!platforms.includes(platform)||!safeDestination(platform,destination)||!Number.isSafeInteger(reward)||reward<1||reward>100000||!Number.isInteger(timer)||timer<5||timer>3600)return json({error:"Check task title, category, platform, official URL, reward and timer."},400);
   if(campaignId&&!/^[a-f0-9-]{36}$/i.test(campaignId))return json({error:"Choose a valid campaign."},400);
   let linkedCampaign=null;
   if(campaignId){linkedCampaign=await db.prepare("SELECT c.id,c.name,c.owner_id,c.status,c.start_date,c.end_date,c.channels_json FROM campaigns c JOIN users u ON u.id=c.owner_id WHERE c.id=? AND c.status='ACTIVE' AND u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)").bind(campaignId).first();const today=new Date().toISOString().slice(0,10);if(!linkedCampaign)return json({error:"Only active campaigns owned by standard User accounts can receive creator promotion tasks."},409);let selectedChannels=[];try{selectedChannels=JSON.parse(linkedCampaign.channels_json||"[]")}catch{}if(!selectedChannels.includes(platform))return json({error:"Choose a promotion platform that is already selected in this campaign."},409);if((linkedCampaign.start_date&&linkedCampaign.start_date>today)||(linkedCampaign.end_date&&linkedCampaign.end_date<today))return json({error:"The selected campaign is outside its active date range."},409);const budget=await db.prepare("SELECT allocated_coins-reserved_coins-spent_coins AS available FROM campaign_reward_budgets WHERE campaign_id=?").bind(campaignId).first();if(Number(budget?.available||0)<reward)return json({error:"Allocate sufficient campaign reward coins before creating this task."},409);}
   const active=await db.prepare("SELECT active FROM reward_category_settings WHERE category=?").bind(category).first();
   if(!active?.active)return json({error:"This task category is disabled."},409);
   const tid=id();
   await db.prepare("INSERT INTO reward_tasks(id,title,category,platform,description,destination_url,reward_coins,timer_seconds,created_by,campaign_id) VALUES (?,?,?,?,?,?,?,?,?,?)").bind(tid,title,category,platform,description,destination,reward,timer,who.email,campaignId||null).run();
   if(linkedCampaign)await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(id(),user.id,"CREATOR_TASK_LINKED_TO_CAMPAIGN","CAMPAIGN",campaignId,JSON.stringify({task_id:tid,task_title:title,campaign_name:linkedCampaign.name,reward_coins:reward})).run();
   return json({success:true,task_id:tid,campaign_id:campaignId||null},201);
  }
  const review=route.match(/^admin\/submissions\/([a-f0-9-]+)$/);
  if(review&&request.method==="PUT"){
   if(!isPrimaryOwner)return json({error:"Primary Owner access is required."},403);
   const b=await request.json().catch(()=>null),status=safeText(b?.status,10),reason=safeText(b?.reason,500),s=await db.prepare("SELECT * FROM reward_submissions WHERE id=?").bind(review[1]).first();
   if(!s||!["VALID","INVALID"].includes(status))return json({error:"Choose a valid submission and VALID or INVALID decision."},400);
   if(s.status===status)return json({success:true,status,unchanged:true});
   const w=await db.prepare("SELECT balance FROM coin_wallets WHERE user_id=?").bind(s.user_id).first();
   const taskCampaign=await db.prepare("SELECT campaign_id FROM reward_tasks WHERE id=?").bind(s.task_id).first();
   if(status==="VALID"){
    if(s.session_state==="EXPIRED")return json({error:"This task session expired and its campaign budget was released. The creator must restart the task before submitting."},409);
    if(s.status!=="PENDING")return json({error:"Only pending submissions can be approved."},409);
    const awardedCoins=Math.round(Number(s.reward_coins)*await vipCoinMultiplier(db,s.user_id)),balance=Number(w?.balance||0)+awardedCoins;
    await db.batch([
     db.prepare("UPDATE coin_wallets SET balance=balance+?,total_earned=total_earned+?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(awardedCoins,awardedCoins,s.user_id),
     db.prepare("INSERT INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description) VALUES (?,?, 'TASK_REWARD',?,?,?,?)").bind(id(),s.user_id,awardedCoins,balance,s.id,"Verified task reward · VIP multiplier applied"),
     db.prepare("UPDATE reward_submissions SET status='VALID',awarded_coins=?,reviewed_at=CURRENT_TIMESTAMP,reviewed_by=?,review_reason=?,escrow_status='AWARDED',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(awardedCoins,who.email,reason,s.id),
     db.prepare("UPDATE coin_escrow SET status='AWARDED',updated_at=CURRENT_TIMESTAMP WHERE submission_id=?").bind(s.id),
      ...(taskCampaign?.campaign_id&&s.campaign_budget_reserved?[db.prepare("UPDATE campaign_reward_budgets SET reserved_coins=MAX(0,reserved_coins-?),spent_coins=spent_coins+?,updated_at=CURRENT_TIMESTAMP WHERE campaign_id=?").bind(s.reward_coins,s.reward_coins,taskCampaign.campaign_id)]:[])
    ]);
   }else{
    if(s.status==="VALID"){
     const reversal=Math.min(Number(w?.balance||0),Number(s.awarded_coins||s.reward_coins));
     const after=Math.max(0,Number(w?.balance||0)-Number(s.awarded_coins||s.reward_coins));
     await db.batch([
      db.prepare("UPDATE coin_wallets SET balance=MAX(0,balance-?),updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(s.awarded_coins||s.reward_coins,s.user_id),
      db.prepare("INSERT INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description) VALUES (?,?, 'REVERSAL',?,?,?,?)").bind(id(),s.user_id,-Number(s.awarded_coins||s.reward_coins),after,s.id,"Reversal of previously approved task reward"),
      db.prepare("UPDATE reward_submissions SET status='INVALID',reviewed_at=CURRENT_TIMESTAMP,reviewed_by=?,review_reason=?,escrow_status='REVERSED',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(who.email,reason,s.id),
      db.prepare("UPDATE coin_escrow SET status='REVERSED',updated_at=CURRENT_TIMESTAMP WHERE submission_id=?").bind(s.id),
      db.prepare("INSERT INTO fraud_records(id,user_id,submission_id,reason,severity) VALUES (?,?,?,?,?)").bind(id(),s.user_id,s.id,reason||"Previously approved task marked INVALID","HIGH"),
       ...(taskCampaign?.campaign_id&&s.campaign_budget_reserved?[db.prepare("UPDATE campaign_reward_budgets SET spent_coins=MAX(0,spent_coins-?),updated_at=CURRENT_TIMESTAMP WHERE campaign_id=?").bind(s.reward_coins,taskCampaign.campaign_id)]:[])
     ]);
    }else{
     await db.batch([
      db.prepare("UPDATE reward_submissions SET status='INVALID',reviewed_at=CURRENT_TIMESTAMP,reviewed_by=?,review_reason=?,escrow_status='RELEASED',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(who.email,reason,s.id),
      db.prepare("UPDATE coin_escrow SET status='RELEASED',updated_at=CURRENT_TIMESTAMP WHERE submission_id=?").bind(s.id),
      db.prepare("INSERT INTO fraud_records(id,user_id,submission_id,reason,severity) VALUES (?,?,?,?,?)").bind(id(),s.user_id,s.id,reason||"Task marked INVALID","REVIEW"),
       ...(taskCampaign?.campaign_id&&s.campaign_budget_reserved?[db.prepare("UPDATE campaign_reward_budgets SET reserved_coins=MAX(0,reserved_coins-?),updated_at=CURRENT_TIMESTAMP WHERE campaign_id=?").bind(s.reward_coins,taskCampaign.campaign_id)]:[])
     ]);
    }
   }
   return json({success:true,status});
  }
  if(route==="admin/budgets"&&request.method==="GET"){
   if(!isPrimaryOwner)return json({error:"Primary Owner access is required."},403);
   const rows=await db.prepare("SELECT c.id AS campaign_id,c.name,c.status,c.start_date,c.end_date,u.email AS owner_email,COALESCE(b.allocated_coins,0) AS allocated_coins,COALESCE(b.reserved_coins,0) AS reserved_coins,COALESCE(b.spent_coins,0) AS spent_coins,MAX(0,COALESCE(b.allocated_coins,0)-COALESCE(b.reserved_coins,0)-COALESCE(b.spent_coins,0)) AS available_coins FROM campaigns c JOIN users u ON u.id=c.owner_id LEFT JOIN campaign_reward_budgets b ON b.campaign_id=c.id WHERE u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id) ORDER BY c.created_at DESC LIMIT 300").all();
   return json({campaigns:rows.results||[]});
  }
  if(route==="admin/budgets"&&request.method==="POST"){
   if(!isPrimaryOwner)return json({error:"Primary Owner access is required."},403);
   const b=await request.json().catch(()=>null),campaignId=safeText(b?.campaign_id,36),amount=Number(b?.amount),description=safeText(b?.description,200)||"Primary Owner campaign reward allocation";
   if(!/^[a-f0-9-]{36}$/i.test(campaignId)||!Number.isSafeInteger(amount)||amount<1||amount>100000000)return json({error:"Choose a campaign and enter an allocation between 1 and 100,000,000 coins."},400);
   const campaign=await db.prepare("SELECT c.id,c.name FROM campaigns c JOIN users u ON u.id=c.owner_id WHERE c.id=? AND u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)").bind(campaignId).first();
   if(!campaign)return json({error:"Only standard User-owned campaigns can receive reward budgets."},404);
   await db.prepare("INSERT OR IGNORE INTO campaign_reward_budgets(campaign_id) VALUES (?)").bind(campaignId).run();
   const before=await db.prepare("SELECT allocated_coins FROM campaign_reward_budgets WHERE campaign_id=?").bind(campaignId).first();
   if(Number(before?.allocated_coins||0)+amount>100000000)return json({error:"Campaign allocation limit reached."},409);
   const after=Number(before?.allocated_coins||0)+amount;
   await db.batch([
    db.prepare("UPDATE campaign_reward_budgets SET allocated_coins=allocated_coins+?,updated_at=CURRENT_TIMESTAMP WHERE campaign_id=?").bind(amount,campaignId),
    db.prepare("INSERT INTO campaign_reward_budget_transactions(id,campaign_id,amount,allocated_after,actor_id,description) VALUES (?,?,?,?,?,?)").bind(id(),campaignId,amount,after,who.id,description),
    db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(id(),who.id,"CAMPAIGN_REWARD_BUDGET_ALLOCATED","CAMPAIGN",campaignId,JSON.stringify({campaign_name:campaign.name,amount,allocated_after:after,description}))
   ]);
   return json({success:true,campaign_id:campaignId,allocated_coins:after,added_coins:amount},201);
  }
  if(route==="admin/settings"&&request.method==="GET"){
   if(!isPrimaryOwner)return json({error:"Primary Owner access is required."},403);
   const settings=await db.prepare("SELECT * FROM reward_settings WHERE id=1").first(),cats=await db.prepare("SELECT * FROM reward_category_settings ORDER BY category").all();
   return json({settings,categories:cats.results||[]});
  }
  if(route==="admin/settings"&&request.method==="PUT"){
   if(!isPrimaryOwner)return json({error:"Primary Owner access is required."},403);
   const b=await request.json().catch(()=>null),bonus=Number(b?.signup_bonus),timer=Number(b?.default_timer_seconds),rate=Number(b?.coin_rate);
   if(!Number.isInteger(bonus)||bonus<0||bonus>100000||!Number.isInteger(timer)||timer<5||timer>3600||!Number.isFinite(rate)||rate<=0||rate>1000)return json({error:"Invalid reward settings."},400);
   await db.prepare("UPDATE reward_settings SET signup_bonus=?,default_timer_seconds=?,coin_rate=?,updated_at=CURRENT_TIMESTAMP WHERE id=1").bind(bonus,timer,rate).run();
   if(Array.isArray(b.categories))for(const c of b.categories){if(!categories.includes(c.category))continue;await db.prepare("UPDATE reward_category_settings SET active=?,default_timer_seconds=?,updated_at=CURRENT_TIMESTAMP WHERE category=?").bind(c.active===false?0:1,Math.max(5,Math.min(3600,Number(c.default_timer_seconds)||timer)),c.category).run()}
   return json({success:true});
  }
  return json({error:"Rewards API route not found."},404);
 }catch(e){
  const m=e.message||"SERVER_ERROR",status=m==="AUTH_REQUIRED"||m==="INVALID_TOKEN"?401:m==="ACCOUNT_SUSPENDED"?403:500;
  return json({error:m==="AUTH_REQUIRED"?"Please sign in again.":m==="INVALID_TOKEN"?"Your session is invalid or expired.":m==="TOKEN_VERIFY_UNAVAILABLE"?"Authentication verification is temporarily unavailable.":m==="ACCOUNT_SUSPENDED"?"This account is suspended.":m==="ACCOUNT_NOT_FOUND"?"Account profile not found.":m},status);
 }
}