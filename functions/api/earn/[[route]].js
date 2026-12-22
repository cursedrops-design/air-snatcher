const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const id=()=>crypto.randomUUID();
const txt=(v,n=1000)=>String(v??"").trim().slice(0,n);
async function effectivePlan(db,userId){
 const row=await db.prepare("SELECT u.plan_key,e.plan_key AS entitlement_key,e.status AS entitlement_status,e.starts_at,e.expires_at FROM users u LEFT JOIN user_entitlements e ON e.user_id=u.id WHERE u.id=?").bind(userId).first();
 if(!row)return "FREE";
 const now=Date.now(),starts=row.starts_at?Date.parse(row.starts_at):0,expires=row.expires_at?Date.parse(row.expires_at):0;
 const entitlementValid=row.entitlement_status==="ACTIVE"&&(!starts||starts<=now)&&(!expires||expires>now);
 if(row.entitlement_status==="ACTIVE"&&!entitlementValid){
  await db.prepare("UPDATE user_entitlements SET status='EXPIRED',updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND status='ACTIVE'").bind(userId).run();
  await db.prepare("UPDATE users SET plan_key='FREE',plan_tier='FREE',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(userId).run();
  return "FREE";
 }
 return String(entitlementValid?row.entitlement_key:row.plan_key||"FREE").toUpperCase();
}
const platforms=["YouTube","Instagram","Facebook","TikTok","X","Reddit","Bluesky","Twitch","Mastodon"];
const categories=["CONTENT_AUDIT","CREATOR_RESEARCH","UGC_CREATION","THUMBNAIL_FEEDBACK","COLLABORATION","PRIORITY_FEATURED"];
async function identify(request,env){
 const h=request.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))throw Object.assign(new Error("Please sign in again."),{status:401});
 const token=h.slice(7),project=env.FIREBASE_PROJECT_ID,key=env.FIREBASE_API_KEY;if(!token||!project||!key)throw Object.assign(new Error("Authentication is temporarily unavailable."),{status:503});
 const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key="+encodeURIComponent(key),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken:token})});
 if(!r.ok)throw Object.assign(new Error("Your session is invalid or expired."),{status:401});
 const account=(await r.json()).users?.[0];if(!account?.localId||account.disabled)throw Object.assign(new Error("Your session is invalid or expired."),{status:401});
 try{const p=JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));if(p.aud!==project||p.iss!=="https://securetoken.google.com/"+project||p.sub!==account.localId)throw 0}catch{throw Object.assign(new Error("Your session is invalid or expired."),{status:401})}
 if(account.emailVerified!==true)throw Object.assign(new Error("Verify your email address before using Earn Center."),{status:403});
 return {id:account.localId,email:String(account.email||"").toLowerCase()};
}
async function notify(db,userId,event,title,message,referenceId=""){if(userId)await db.prepare("INSERT INTO earn_notifications(id,user_id,event_type,title,message,reference_id) VALUES (?,?,?,?,?,?)").bind(id(),userId,event,title,message,referenceId).run()}
async function notifyManagement(db,env,event,title,message,referenceId=""){const dedupeKey=[event,referenceId,title,message].map(x=>String(x||"").trim()).join("|").slice(0,1800);await db.prepare("INSERT OR IGNORE INTO earn_global_notifications(id,event_type,title,message,reference_id,dedupe_key) VALUES (?,?,?,?,?,?)").bind(id(),event,title,message,referenceId,dedupeKey).run()}
async function schema(db){
 const sql=[
 "CREATE TABLE IF NOT EXISTS coin_wallets (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0),held_balance INTEGER NOT NULL DEFAULT 0 CHECK(held_balance>=0),total_earned INTEGER NOT NULL DEFAULT 0,total_spent INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS coin_transactions (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,transaction_type TEXT NOT NULL,amount INTEGER NOT NULL,balance_after INTEGER NOT NULL,reference_id TEXT,description TEXT NOT NULL DEFAULT '',metadata_json TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
  "CREATE TABLE IF NOT EXISTS reward_settings (id INTEGER PRIMARY KEY CHECK(id=1),coin_rate REAL NOT NULL DEFAULT 1,default_timer_seconds INTEGER NOT NULL DEFAULT 30,signup_bonus INTEGER NOT NULL DEFAULT 10,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_coin_signup_bonus_once ON coin_transactions(user_id,transaction_type) WHERE transaction_type='SIGNUP_BONUS'",
 "CREATE TABLE IF NOT EXISTS earn_campaigns (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,brand_name TEXT NOT NULL DEFAULT '',category TEXT NOT NULL,platform TEXT NOT NULL,brief TEXT NOT NULL,target_url TEXT NOT NULL DEFAULT '',thumbnail_url TEXT NOT NULL DEFAULT '',reward_coins INTEGER NOT NULL CHECK(reward_coins>0),slots INTEGER NOT NULL CHECK(slots>0),budget_total INTEGER NOT NULL CHECK(budget_total>0),budget_spent INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','PAUSED','CLOSED')),deadline TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE INDEX IF NOT EXISTS idx_earn_campaigns_open ON earn_campaigns(status,created_at DESC)",
 "CREATE TABLE IF NOT EXISTS earn_applications (id TEXT PRIMARY KEY,campaign_id TEXT NOT NULL REFERENCES earn_campaigns(id),creator_id TEXT NOT NULL REFERENCES users(id),status TEXT NOT NULL DEFAULT 'ACCEPTED' CHECK(status IN ('ACCEPTED','SUBMITTED','APPROVED','REJECTED')),proof_url TEXT NOT NULL DEFAULT '',proof_note TEXT NOT NULL DEFAULT '',review_note TEXT NOT NULL DEFAULT '',submitted_at TEXT,reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(campaign_id,creator_id))",
 "CREATE INDEX IF NOT EXISTS idx_earn_applications_campaign ON earn_applications(campaign_id,status,created_at DESC)",
 "CREATE INDEX IF NOT EXISTS idx_earn_applications_creator ON earn_applications(creator_id,created_at DESC)",
 "CREATE TABLE IF NOT EXISTS earn_payouts (application_id TEXT PRIMARY KEY REFERENCES earn_applications(id),campaign_id TEXT NOT NULL REFERENCES earn_campaigns(id),creator_id TEXT NOT NULL REFERENCES users(id),owner_id TEXT NOT NULL REFERENCES users(id),amount INTEGER NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE UNIQUE INDEX IF NOT EXISTS idx_earn_payout_transaction ON coin_transactions(reference_id) WHERE transaction_type='EARN_TASK_REWARD'",
 "CREATE TABLE IF NOT EXISTS earn_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,event_type TEXT NOT NULL,title TEXT NOT NULL,message TEXT NOT NULL,reference_id TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT)",
 "CREATE INDEX IF NOT EXISTS idx_earn_notifications_user_created ON earn_notifications(user_id,created_at DESC)",
  "CREATE TABLE IF NOT EXISTS earn_admin_notification_reads (notification_id TEXT PRIMARY KEY REFERENCES earn_notifications(id) ON DELETE CASCADE,read_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS earn_global_notifications (id TEXT PRIMARY KEY,event_type TEXT NOT NULL,title TEXT NOT NULL,message TEXT NOT NULL,reference_id TEXT NOT NULL DEFAULT '',dedupe_key TEXT NOT NULL UNIQUE,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE INDEX IF NOT EXISTS idx_earn_global_notifications_created ON earn_global_notifications(created_at DESC)",
 "CREATE TABLE IF NOT EXISTS earn_global_notification_reads (notification_id TEXT NOT NULL REFERENCES earn_global_notifications(id) ON DELETE CASCADE,user_id TEXT NOT NULL,read_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(notification_id,user_id))",
 "CREATE TABLE IF NOT EXISTS earn_global_notification_migrations (migration_key TEXT PRIMARY KEY,applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS earn_refund_requests (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),campaign_id TEXT,failure_id TEXT,reason TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PENDING',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS admin_refund_logs (id TEXT PRIMARY KEY,admin_id TEXT NOT NULL REFERENCES users(id),user_id TEXT NOT NULL REFERENCES users(id),campaign_id TEXT,amount INTEGER NOT NULL CHECK(amount>0),reason TEXT NOT NULL,refund_type TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS earn_campaign_failures (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,brand_name TEXT NOT NULL DEFAULT '',category TEXT NOT NULL DEFAULT '',platform TEXT NOT NULL DEFAULT '',brief TEXT NOT NULL DEFAULT '',target_url TEXT NOT NULL DEFAULT '',requested_reward INTEGER NOT NULL DEFAULT 0,requested_slots INTEGER NOT NULL DEFAULT 0,requested_budget INTEGER NOT NULL DEFAULT 0,failure_reason TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'FAILED',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
 ];
 for(const q of sql)await db.prepare(q).run();
 const legacyGlobalMigration=await db.prepare("SELECT migration_key FROM earn_global_notification_migrations WHERE migration_key='legacy-admin-events-v1'").first();
 if(!legacyGlobalMigration){
  await db.prepare("INSERT OR IGNORE INTO earn_global_notifications(id,event_type,title,message,reference_id,dedupe_key,created_at) SELECT lower(hex(randomblob(16))),n.event_type,n.title,n.message,n.reference_id,substr(n.event_type||'|'||n.reference_id||'|'||n.title||'|'||n.message,1,1800),n.created_at FROM earn_notifications n WHERE EXISTS(SELECT 1 FROM primary_admins p WHERE p.user_id=n.user_id AND p.status='ACTIVE') OR EXISTS(SELECT 1 FROM staff_role_assignments st WHERE st.user_id=n.user_id AND st.status='ACTIVE')").run();
  await db.prepare("INSERT OR IGNORE INTO earn_global_notification_reads(notification_id,user_id,read_at) SELECT g.id,n.user_id,r.read_at FROM earn_global_notifications g JOIN earn_notifications n ON g.dedupe_key=substr(n.event_type||'|'||n.reference_id||'|'||n.title||'|'||n.message,1,1800) JOIN earn_admin_notification_reads r ON r.notification_id=n.id").run();
  await db.prepare("INSERT OR IGNORE INTO earn_global_notification_migrations(migration_key) VALUES ('legacy-admin-events-v1')").run();
 }
 const ensureCampaignColumn=async(name,definition)=>{
  const current=await db.prepare("PRAGMA table_info(earn_campaigns)").all();
  const columns=current.results||[];
  if(!columns.some(column=>column.name===name)){
   await db.prepare("ALTER TABLE earn_campaigns ADD COLUMN "+name+" "+definition).run();
  }
  const verified=await db.prepare("PRAGMA table_info(earn_campaigns)").all();
  if(!(verified.results||[]).some(column=>column.name===name))throw new Error("Earn Center schema migration did not add "+name+".");
 };
 await ensureCampaignColumn("thumbnail_url","TEXT NOT NULL DEFAULT ''");
 await ensureCampaignColumn("budget_on_hold","INTEGER NOT NULL DEFAULT 0");
 await ensureCampaignColumn("budget_refunded","INTEGER NOT NULL DEFAULT 0");
 await ensureCampaignColumn("lifecycle_status","TEXT NOT NULL DEFAULT ''");
 await ensureCampaignColumn("failure_reason","TEXT NOT NULL DEFAULT ''");
  await ensureCampaignColumn("boost_to_top","INTEGER NOT NULL DEFAULT 0");
 await db.prepare("UPDATE earn_campaigns SET budget_on_hold=CASE WHEN status IN ('OPEN','PAUSED') THEN MAX(0,budget_total-budget_spent-budget_refunded) ELSE 0 END,budget_refunded=CASE WHEN status='CLOSED' AND budget_refunded=0 THEN MAX(0,budget_total-budget_spent) ELSE budget_refunded END WHERE budget_on_hold=0 AND budget_refunded=0").run();
 await db.prepare("INSERT OR IGNORE INTO reward_settings(id,coin_rate,default_timer_seconds,signup_bonus) VALUES (1,1,30,10)").run();
}
function validHttps(v){try{const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password&&u.hostname.includes(".")&&!u.hostname.endsWith(".local")&&!u.hostname.endsWith(".internal")}catch{return false}}
function isKnownSocialReference(v){try{const u=new URL(v),h=u.hostname.toLowerCase().replace(/^www\\./,""),p=u.pathname;if(h==="x.com"||h==="twitter.com")return /^\\/[A-Za-z0-9_]{1,15}\\/status\\/\\d+(?:\\/|$)/i.test(p);if(h==="instagram.com"||h==="m.instagram.com")return /^\\/(?:p|reel|tv|share\\/reel)\\/[A-Za-z0-9_-]+\\/?$/i.test(p);if(h==="facebook.com"||h==="m.facebook.com")return /^\\/(?:share\\/(?:v|r|p)\\/[A-Za-z0-9_-]+|watch|videos\\/|reel\\/|photo\\/)/i.test(p);if(h==="fb.watch")return p.length>1;return false}catch{return false}}
function youtubeVideoId(value){try{const u=new URL(String(value||"")),host=u.hostname.toLowerCase().replace(/^www\./,""),parts=u.pathname.split("/").filter(Boolean);let video="";if(host==="youtu.be")video=parts[0]||"";else if(["youtube.com","m.youtube.com","music.youtube.com","youtube-nocookie.com"].includes(host))video=u.searchParams.get("v")||(["shorts","embed","live","v"].includes(parts[0])?parts[1]||"":"");return /^[A-Za-z0-9_-]{11}$/.test(video)?video:""}catch{return ""}}
function resolveTaskThumbnail(task){const saved=txt(task?.thumbnail_url,2048);if(saved&&validHttps(saved))return saved;const video=youtubeVideoId(task?.reference_url||task?.target_url);return video?"https://img.youtube.com/vi/"+video+"/hqdefault.jpg":""}
function normalizeTaskThumbnail(task){return {...task,reference_url:task?.reference_url||task?.target_url||"",thumbnail_url:resolveTaskThumbnail(task)}}
function safePublicTarget(v){try{const u=new URL(v),host=u.hostname.toLowerCase();return validHttps(v)&&host!=="localhost"&&!host.endsWith(".localhost")&&!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)&&!host.includes(":")&&!host.endsWith(".test")&&!host.endsWith(".invalid")}catch{return false}}
async function reachablePublicTarget(v){if(!safePublicTarget(v))return false;try{let response=await fetch(v,{method:"HEAD",redirect:"manual",signal:AbortSignal.timeout(8000)});if(response.status===405||response.status===501)response=await fetch(v,{method:"GET",headers:{Range:"bytes=0-0"},redirect:"manual",signal:AbortSignal.timeout(8000)});return response.status>=200&&response.status<400}catch{return false}}
async function handleRequest({request,env}){
 try{
  const db=env.AIR_SNATCHER_DB;if(!db)return json({error:"D1 binding AIR_SNATCHER_DB is not configured."},503);
  const who=await identify(request,env);await schema(db);
   const u=await db.prepare("SELECT id,email,display_name,status,role FROM users WHERE id=?").bind(who.id).first();
   if(!u||u.status!=="ACTIVE")return json({error:"Active account required."},403);
   const staff=await db.prepare("SELECT 1 FROM staff_role_assignments WHERE user_id=?").bind(who.id).first();
   const owner=await db.prepare("SELECT 1 FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(who.id).first();
   const configuredPrimary=[env.SUPER_ADMIN_EMAIL,env.OWNER_EMAIL,"cursedrops@gmail.com"].map(x=>String(x||"").toLowerCase().trim()).includes(who.email);
   const url=new URL(request.url),route=url.pathname.replace(/^\/api\/earn\/?/,"").replace(/\/$/,"");
   if(route==="admin/overview"&&request.method==="GET"){
    const configured=[env.SUPER_ADMIN_EMAIL,env.OWNER_EMAIL,"cursedrops@gmail.com"].map(x=>String(x||"").toLowerCase().trim());
    const primary=configuredPrimary||!!owner;if(!primary&&!staff)return json({error:"Earn Center notification permission is required."},403);let staffCanView=false;if(!primary){const staffAccess=await db.prepare("SELECT permissions_json,status FROM staff_role_assignments WHERE user_id=?").bind(who.id).first();staffCanView=staffAccess?.status==="ACTIVE"&&JSON.parse(staffAccess.permissions_json||"[]").includes("earn.view")}
    if(!primary&&!staffCanView)return json({error:"Earn Center notification permission is required."},403);
    const [campaigns,submissions]=await Promise.all([
     db.prepare("SELECT c.*,COALESCE(NULLIF(c.lifecycle_status,''),c.status) AS campaign_status,u.email AS owner_email,u.display_name AS owner_name FROM earn_campaigns c JOIN users u ON u.id=c.owner_id ORDER BY c.created_at DESC LIMIT 300").all(),
     db.prepare("SELECT a.*,c.title,c.platform,c.thumbnail_url,c.reward_coins,c.owner_id,u.display_name AS creator_name,u.email AS creator_email FROM earn_applications a JOIN earn_campaigns c ON c.id=a.campaign_id JOIN users u ON u.id=a.creator_id ORDER BY CASE a.status WHEN 'SUBMITTED' THEN 0 ELSE 1 END,a.created_at DESC LIMIT 500").all()
    ]);
    const notifications=await db.prepare("SELECT n.*,ar.read_at AS admin_read_at,CASE WHEN a.id IS NOT NULL THEN creator.display_name ELSE COALESCE(directOwner.display_name,campaignOwner.display_name,failureOwner.display_name) END AS user_name,CASE WHEN a.id IS NOT NULL THEN creator.email ELSE COALESCE(directOwner.email,campaignOwner.email,failureOwner.email) END AS user_email,CASE WHEN n.event_type IN ('CREATOR_ACCEPTED','PROOF_SUBMITTED','CREATOR_WITHDREW') THEN creator.display_name ELSE COALESCE(directOwner.display_name,campaignOwner.display_name,failureOwner.display_name) END AS actor_name,CASE WHEN n.event_type IN ('CREATOR_ACCEPTED','PROOF_SUBMITTED','CREATOR_WITHDREW') THEN creator.email ELSE COALESCE(directOwner.email,campaignOwner.email,failureOwner.email) END AS actor_email,CASE WHEN a.id IS NOT NULL THEN creator.id ELSE COALESCE(ca.owner_id,c.owner_id,failure.owner_id) END AS related_user_id,COALESCE(c.title,ca.title,failure.title) AS campaign_title FROM earn_global_notifications n LEFT JOIN earn_global_notification_reads ar ON ar.notification_id=n.id AND ar.user_id=? LEFT JOIN earn_applications a ON a.id=n.reference_id LEFT JOIN users creator ON creator.id=a.creator_id LEFT JOIN earn_campaigns c ON c.id=a.campaign_id LEFT JOIN users campaignOwner ON campaignOwner.id=c.owner_id LEFT JOIN earn_campaigns ca ON ca.id=n.reference_id LEFT JOIN users directOwner ON directOwner.id=ca.owner_id LEFT JOIN earn_campaign_failures failure ON failure.id=n.reference_id LEFT JOIN users failureOwner ON failureOwner.id=failure.owner_id ORDER BY n.created_at DESC LIMIT 150").bind(who.id).all();
    const summary=await db.prepare("SELECT COUNT(*) AS campaigns,(SELECT COUNT(*) FROM earn_applications WHERE status='SUBMITTED') AS pending_submissions,(SELECT COUNT(*) FROM earn_applications WHERE status='APPROVED') AS approved_tasks,(SELECT COUNT(*) FROM earn_global_notifications n WHERE NOT EXISTS(SELECT 1 FROM earn_global_notification_reads ar WHERE ar.notification_id=n.id AND ar.user_id=?)) AS unread_notifications FROM earn_campaigns").bind(who.id).first();
    const failures=await db.prepare("SELECT f.*,u.email AS owner_email,u.display_name AS owner_name,0 AS budget_spent,0 AS budget_on_hold,0 AS reward_coins,0 AS slots,'FAILED' AS campaign_status,1 AS is_failure_attempt FROM earn_campaign_failures f JOIN users u ON u.id=f.owner_id ORDER BY f.created_at DESC LIMIT 100").all();
    const refundRequests=await db.prepare("SELECT r.*,u.id AS owner_user_id,u.email AS owner_email,u.display_name AS owner_name,COALESCE(c.title,f.title) AS campaign_title FROM earn_refund_requests r JOIN users u ON u.id=r.owner_id LEFT JOIN earn_campaigns c ON c.id=r.campaign_id LEFT JOIN earn_campaign_failures f ON f.id=r.failure_id ORDER BY CASE r.status WHEN 'PENDING' THEN 0 ELSE 1 END,r.created_at DESC LIMIT 150").all();
    const refundLogs=await db.prepare("SELECT l.*,admin.email AS admin_email,target.email AS user_email,target.display_name AS user_name,c.title AS campaign_title FROM admin_refund_logs l JOIN users admin ON admin.id=l.admin_id JOIN users target ON target.id=l.user_id LEFT JOIN earn_campaigns c ON c.id=l.campaign_id ORDER BY l.created_at DESC LIMIT 200").all();
    return json({campaigns:(campaigns.results||[]).map(normalizeTaskThumbnail),failed_attempts:failures.results||[],submissions:(submissions.results||[]).map(normalizeTaskThumbnail),notifications:notifications.results||[],refund_requests:refundRequests.results||[],refund_logs:refundLogs.results||[],summary:summary||{}});
   }
   if(route==="admin/notifications/read"&&request.method==="POST"){
    const primary=configuredPrimary||!!owner;if(!primary&&!staff)return json({error:"Earn Center notification permission is required."},403);let staffCanView=false;if(!primary){const staffAccess=await db.prepare("SELECT permissions_json,status FROM staff_role_assignments WHERE user_id=?").bind(who.id).first();staffCanView=staffAccess?.status==="ACTIVE"&&JSON.parse(staffAccess.permissions_json||"[]").includes("earn.view")}
    if(!primary&&!staffCanView)return json({error:"Earn Center notification permission is required."},403);
    const b=await request.json().catch(()=>null)||{};
    if(b.all===true){const r=await db.prepare("INSERT OR IGNORE INTO earn_global_notification_reads(notification_id,user_id) SELECT id,? FROM earn_global_notifications").bind(who.id).run();return json({success:true,marked_read:Number(r.meta?.changes||0)})}
    const nid=txt(b.id,100);if(!nid)return json({error:"Choose a notification."},400);
    const r=await db.prepare("INSERT OR IGNORE INTO earn_global_notification_reads(notification_id,user_id) SELECT id,? FROM earn_global_notifications WHERE id=?").bind(who.id,nid).run();
    return json({success:true,marked_read:Number(r.meta?.changes||0)});
   }
   
   const isPrimaryOwner=configuredPrimary||!!owner;
   if(route==="admin/campaign-refund"&&request.method==="POST"){
    if(!isPrimaryOwner)return json({error:"Primary Super Admin access required."},403);
    const b=await request.json().catch(()=>null)||{},campaignId=txt(b.campaign_id,100),amount=Number(b.amount),reason=txt(b.reason,500);
    if(!campaignId||!Number.isSafeInteger(amount)||amount<=0||reason.length<5)return json({error:"Enter a valid campaign, positive whole-coin amount and reason (at least 5 characters)."},400);
    const c=await db.prepare("SELECT c.*,u.email AS owner_email FROM earn_campaigns c JOIN users u ON u.id=c.owner_id WHERE c.id=?").bind(campaignId).first();
    if(!c)return json({error:"Campaign not found."},404);
    const remaining=Math.max(0,Number(c.budget_on_hold||0)),active=await db.prepare("SELECT COUNT(*) AS total FROM earn_applications WHERE campaign_id=? AND status IN ('ACCEPTED','SUBMITTED')").bind(campaignId).first(),reserved=Math.max(0,Number(active?.total||0)*Number(c.reward_coins||0)),available=Math.max(0,remaining-reserved);if(amount>available)return json({error:"Refund exceeds unreserved budget ("+available+" coins). Resolve accepted or submitted creator work first."},409);
    const full=amount===remaining,logId=id(),txId=id(),notice="[Admin Manual Refund] +"+amount+" AIR Coins refunded to "+c.owner_email+" — Reason: "+reason;
    const batch=await db.batch([
     db.prepare("UPDATE earn_campaigns SET budget_on_hold=budget_on_hold-?,budget_refunded=budget_refunded+?,status=CASE WHEN budget_on_hold=? THEN 'CLOSED' ELSE status END,lifecycle_status=CASE WHEN budget_on_hold=? THEN 'REFUNDED' ELSE lifecycle_status END,updated_at=CURRENT_TIMESTAMP WHERE id=? AND budget_on_hold>=? AND budget_on_hold-? >= (SELECT COUNT(*)*reward_coins FROM earn_applications WHERE campaign_id=earn_campaigns.id AND status IN ('ACCEPTED','SUBMITTED')) AND EXISTS(SELECT 1 FROM coin_wallets WHERE user_id=earn_campaigns.owner_id AND held_balance>=?)").bind(amount,amount,amount,amount,campaignId,amount,amount,amount),
     db.prepare("UPDATE coin_wallets SET balance=balance+?,held_balance=held_balance-?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND changes()=1 AND held_balance>=?").bind(amount,amount,c.owner_id,amount),
     db.prepare("INSERT INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description) SELECT ?,?,'EARN_CAMPAIGN_MANUAL_REFUND',?,balance,?,? FROM coin_wallets WHERE user_id=? AND changes()=1").bind(txId,c.owner_id,amount,"admin-campaign-refund:"+logId,notice,c.owner_id),
     db.prepare("INSERT INTO admin_refund_logs(id,admin_id,user_id,campaign_id,amount,reason,refund_type) SELECT ?,?,?,?,?,?,'CAMPAIGN_MANUAL' WHERE changes()=1").bind(logId,who.id,c.owner_id,campaignId,amount,reason),
     db.prepare("INSERT INTO earn_notifications(id,user_id,event_type,title,message,reference_id) SELECT ?,?,'CAMPAIGN_REFUNDED','Campaign coins refunded',?,? WHERE EXISTS(SELECT 1 FROM admin_refund_logs WHERE id=?)").bind(id(),c.owner_id,notice,campaignId,logId)
    ]);
    if(!(batch[0]?.meta?.changes>0)||!(batch[1]?.meta?.changes>0))return json({error:"Refund could not be completed. No coins were credited; refresh the campaign and wallet."},409);
    try{await notifyManagement(db,env,"CAMPAIGN_REFUNDED","Admin manually refunded campaign coins",notice,campaignId)}catch{}
    return json({success:true,refunded_coins:amount,remaining_held:remaining-amount,status:full?"REFUNDED":(c.lifecycle_status||c.status)});
   }
   if(route==="admin/user-refund"&&request.method==="POST"){
    if(!isPrimaryOwner)return json({error:"Primary Super Admin access required."},403);
    const b=await request.json().catch(()=>null)||{},lookup=txt(b.user_email_or_id,254).toLowerCase(),amount=Number(b.amount),reason=txt(b.reason,500);
    if(!lookup||!Number.isSafeInteger(amount)||amount<=0||amount>10000000||reason.length<5)return json({error:"Enter a user email or ID, a positive whole-coin amount and a reason of at least 5 characters."},400);
    const target=await db.prepare("SELECT id,email,display_name FROM users WHERE (id=? OR lower(email)=?) AND role='USER' AND status='ACTIVE' LIMIT 1").bind(lookup,lookup).first();
    if(!target)return json({error:"No user account matches that email or ID."},404);
    await db.prepare("INSERT OR IGNORE INTO coin_wallets(user_id) VALUES (?)").bind(target.id).run();
    const logId=id(),txId=id(),notice="[Admin Manual Refund] +"+amount+" AIR Coins refunded to "+target.email+" — Reason: "+reason;
    const batch=await db.batch([
     db.prepare("UPDATE coin_wallets SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(amount,target.id),
     db.prepare("INSERT INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description) SELECT ?,?,'ADMIN_MANUAL_REFUND',?,balance,?,? FROM coin_wallets WHERE user_id=? AND changes()=1").bind(txId,target.id,amount,"admin-user-refund:"+logId,notice,target.id),
     db.prepare("INSERT INTO admin_refund_logs(id,admin_id,user_id,campaign_id,amount,reason,refund_type) SELECT ?,?,?,NULL,?,?,'USER_MANUAL' WHERE changes()=1").bind(logId,who.id,target.id,amount,reason),
     db.prepare("INSERT INTO earn_notifications(id,user_id,event_type,title,message,reference_id) SELECT ?,?,'ADMIN_MANUAL_REFUND','AIR Coins credited by the Primary Owner',?,? WHERE EXISTS(SELECT 1 FROM admin_refund_logs WHERE id=?)").bind(id(),target.id,notice,logId,logId)
    ]);
    if(!(batch[0]?.meta?.changes>0))return json({error:"The refund could not be credited. Please retry."},409);
    try{await notifyManagement(db,env,"ADMIN_MANUAL_REFUND","Admin manual user refund",notice,logId)}catch{}
    return json({success:true,user:{id:target.id,email:target.email},refunded_coins:amount});
   }
   if(route==="admin/campaign-action"&&request.method==="POST"){
    if(!isPrimaryOwner)return json({error:"Primary Super Admin access required."},403);
    const b=await request.json().catch(()=>null)||{},campaignId=txt(b.campaign_id,100),action=txt(b.action,20).toUpperCase(),reason=txt(b.reason,500);
    if(!campaignId||!["FAILED","CLOSED"].includes(action))return json({error:"Choose Mark Failed or Force Close."},400);
    const c=await db.prepare("SELECT c.*,u.email AS owner_email FROM earn_campaigns c JOIN users u ON u.id=c.owner_id WHERE c.id=?").bind(campaignId).first();if(!c)return json({error:"Campaign not found."},404);
    const active=await db.prepare("SELECT COUNT(*) AS total FROM earn_applications WHERE campaign_id=? AND status IN ('ACCEPTED','SUBMITTED')").bind(campaignId).first();
    if(Number(active?.total||0)>0)return json({error:"Resolve accepted or submitted creator work before refunding this campaign. This protects creators who already accepted the task."},409);
    const amount=Math.max(0,Number(c.budget_on_hold||0)),logId=id(),txId=id(),state=action,why=reason||("Primary Owner marked campaign "+state.toLowerCase());
    const batch=await db.batch([
     db.prepare("UPDATE earn_campaigns SET status='CLOSED',lifecycle_status=?,failure_reason=?,budget_refunded=budget_refunded+budget_on_hold,budget_on_hold=0,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status<>'CLOSED' AND EXISTS(SELECT 1 FROM coin_wallets WHERE user_id=earn_campaigns.owner_id AND held_balance>=earn_campaigns.budget_on_hold) AND NOT EXISTS(SELECT 1 FROM earn_applications WHERE campaign_id=? AND status IN ('ACCEPTED','SUBMITTED'))").bind(state,why,campaignId,campaignId),
     db.prepare("UPDATE coin_wallets SET balance=balance+?,held_balance=held_balance-?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND changes()=1 AND held_balance>=?").bind(amount,amount,c.owner_id,amount),
     db.prepare("INSERT INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description) SELECT ?,?,'EARN_CAMPAIGN_REFUND',?,balance,?,? FROM coin_wallets WHERE user_id=? AND changes()=1 AND ?>0").bind(txId,c.owner_id,amount,"admin-campaign-action:"+logId,"[Admin "+state+"] "+amount+" unused AIR Coins refunded · "+c.title,c.owner_id,amount),
     db.prepare("INSERT INTO admin_refund_logs(id,admin_id,user_id,campaign_id,amount,reason,refund_type) SELECT ?,?,?,?,?,?,'CAMPAIGN_FORCE' WHERE changes()=1 AND ?>0").bind(logId,who.id,c.owner_id,campaignId,amount,why,amount),
     db.prepare("INSERT INTO earn_notifications(id,user_id,event_type,title,message,reference_id) SELECT ?,?,?,'Campaign "+state.toLowerCase()+"',?,? WHERE EXISTS(SELECT 1 FROM earn_campaigns WHERE id=? AND lifecycle_status=?)").bind(id(),c.owner_id,"CAMPAIGN_"+state,"Campaign "+c.title+" marked "+state+". "+amount+" unused AIR Coins refunded. Reason: "+why,campaignId,campaignId,state)
    ]);
    if(!(batch[0]?.meta?.changes>0)||!(batch[1]?.meta?.changes>0))return json({error:"Campaign action was not applied. It may already be closed or its held wallet balance needs review."},409);
    try{await notifyManagement(db,env,"CAMPAIGN_"+state,"Campaign "+state.toLowerCase(),c.title+" · "+amount+" AIR Coins refunded. "+why,campaignId)}catch{}
    return json({success:true,status:state,refunded_coins:amount});
   }
if(u.role!=="USER"||staff||owner||configuredPrimary)return json({error:"Management accounts cannot perform User earning actions."},403);
   await db.prepare("INSERT OR IGNORE INTO coin_wallets(user_id) VALUES (?)").bind(who.id).run();
   const bonusRow=await db.prepare("SELECT signup_bonus FROM reward_settings WHERE id=1").first(),bonus=Math.max(0,Math.min(100000,Number(bonusRow?.signup_bonus??10)));
   if(bonus>0){const prior=await db.prepare("SELECT id FROM coin_transactions WHERE user_id=? AND transaction_type='SIGNUP_BONUS'").bind(who.id).first();if(!prior){const bonusId=id();await db.batch([
    db.prepare("INSERT OR IGNORE INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description) SELECT ?,?,'SIGNUP_BONUS',?,balance+?,?,? FROM coin_wallets WHERE user_id=? AND NOT EXISTS(SELECT 1 FROM coin_transactions WHERE user_id=? AND transaction_type='SIGNUP_BONUS')").bind(bonusId,who.id,bonus,bonus,"signup:"+who.id,"One-time signup welcome bonus",who.id,who.id),
    db.prepare("UPDATE coin_wallets SET balance=balance+?,total_earned=total_earned+?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND changes()=1").bind(bonus,bonus,who.id)
   ]);}}
   if(route==="notifications"&&request.method==="GET"){
    const [rows,unread]=await Promise.all([db.prepare("SELECT id,event_type,title,message,reference_id,created_at,read_at FROM earn_notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 50").bind(who.id).all(),db.prepare("SELECT COUNT(*) AS total FROM earn_notifications WHERE user_id=? AND read_at IS NULL").bind(who.id).first()]);
    return json({notifications:rows.results||[],unread_count:Number(unread?.total||0)});
   }
   if(route==="notifications/read"&&request.method==="POST"){
    const b=await request.json().catch(()=>null)||{};if(b.all===true){const r=await db.prepare("UPDATE earn_notifications SET read_at=CURRENT_TIMESTAMP WHERE user_id=? AND read_at IS NULL").bind(who.id).run();return json({success:true,marked_read:Number(r.meta?.changes||0)})}
    const nid=txt(b.id,100);if(!nid)return json({error:"Choose a notification."},400);const r=await db.prepare("UPDATE earn_notifications SET read_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND read_at IS NULL").bind(nid,who.id).run();return json({success:true,marked_read:Number(r.meta?.changes||0)});
   }
   if(route==="plan"&&request.method==="GET"){
     const planKey=await effectivePlan(db,who.id),free=planKey==="FREE";
     const active=await db.prepare("SELECT COUNT(*) AS total FROM earn_campaigns WHERE owner_id=? AND status IN ('OPEN','PAUSED') AND COALESCE(lifecycle_status,'')<>'FAILED'").bind(who.id).first();
     const names={FREE:"Free",PREMIUM:"Premium",PREMIUM_PLUS:"Premium Plus",ULTIMATE_PREMIUM:"Ultimate Premium",ULTRA_ULTIMATE_PREMIUM:"Ultra Ultimate Premium",PREMIUM_PLUS_PLUS:"Premium Plus Plus"};
     return json({plan_key:planKey,plan_name:names[planKey]||"Premium",active_tasks:Number(active?.total||0),limits:{max_active_tasks:free?1:null,max_creator_slots:free?3:100,featured:!free,advanced_categories:!free}});
    }
    if(route==="campaigns"&&request.method==="GET"){
   const rows=await db.prepare("SELECT c.*,u.display_name AS owner_name,(SELECT COUNT(*) FROM earn_applications a WHERE a.campaign_id=c.id AND a.status IN ('ACCEPTED','SUBMITTED','APPROVED')) AS filled,(SELECT status FROM earn_applications a WHERE a.campaign_id=c.id AND a.creator_id=? LIMIT 1) AS my_status FROM earn_campaigns c JOIN users u ON u.id=c.owner_id WHERE c.status='OPEN' ORDER BY COALESCE(c.boost_to_top,0) DESC,c.created_at DESC LIMIT 100").bind(who.id).all();
   return json({campaigns:(rows.results||[]).map(normalizeTaskThumbnail)});
  }
  if(route==="mine"&&request.method==="GET"){
   const [apps,campaigns,wallet]=await Promise.all([
    db.prepare("SELECT a.*,c.title,c.brand_name,c.platform,c.category,c.brief,c.target_url,c.thumbnail_url,c.reward_coins,c.owner_id,u.display_name AS owner_name FROM earn_applications a JOIN earn_campaigns c ON c.id=a.campaign_id JOIN users u ON u.id=c.owner_id WHERE a.creator_id=? ORDER BY a.updated_at DESC LIMIT 100").bind(who.id).all(),
    db.prepare("SELECT c.*,COALESCE(NULLIF(c.lifecycle_status,''),c.status) AS campaign_status,(SELECT COUNT(*) FROM earn_applications a WHERE a.campaign_id=c.id AND a.status IN ('ACCEPTED','SUBMITTED','APPROVED')) AS filled,(SELECT COUNT(*) FROM earn_applications a WHERE a.campaign_id=c.id AND a.status='SUBMITTED') AS pending FROM earn_campaigns c WHERE c.owner_id=? ORDER BY c.created_at DESC LIMIT 100").bind(who.id).all(),
    db.prepare("SELECT balance,held_balance,total_earned,total_spent FROM coin_wallets WHERE user_id=?").bind(who.id).first()
   ]);
   const failures=await db.prepare("SELECT id,owner_id,title,brand_name,category,platform,brief,target_url,requested_reward AS reward_coins,requested_slots AS slots,requested_budget AS budget_total,0 AS budget_spent,0 AS budget_on_hold,0 AS filled,0 AS pending,'FAILED' AS campaign_status,failure_reason,1 AS is_failure_attempt,created_at FROM earn_campaign_failures WHERE owner_id=? ORDER BY created_at DESC LIMIT 100").bind(who.id).all();
   return json({applications:(apps.results||[]).map(normalizeTaskThumbnail),campaigns:(campaigns.results||[]).map(normalizeTaskThumbnail),campaign_failures:failures.results||[],wallet:wallet||{balance:0,held_balance:0,total_earned:0,total_spent:0}});
  }
  if(route==="campaigns"&&request.method==="POST"){
   const b=await request.json().catch(()=>null)||{},title=txt(b.title,120),brand=txt(b.brand_name,100),category=txt(b.category,40),platform=txt(b.platform,30),brief=txt(b.brief,3000),target=txt(b.reference_url||b.target_url,1000),thumbnail=txt(b.thumbnail_url,2048),reward=Number(b.reward_coins),slots=Number(b.slots),boostToTop=b.boost_to_top===true||b.boost_to_top==="true"||b.boost_to_top===1;
    const planKey=await effectivePlan(db,who.id),free=planKey==="FREE",activeCount=await db.prepare("SELECT COUNT(*) AS total FROM earn_campaigns WHERE owner_id=? AND status IN ('OPEN','PAUSED') AND COALESCE(lifecycle_status,'')<>'FAILED'").bind(who.id).first(),activeTasks=Number(activeCount?.total||0);
    const proCategories=["THUMBNAIL_FEEDBACK","COLLABORATION","PRIORITY_FEATURED"];
    const limitError=(message,limit)=>json({error:"FREE_TIER_LIMIT_REACHED",code:"FREE_TIER_LIMIT_REACHED",message,plan_key:planKey,limit,upgrade_required:true},403);
    if(free&&activeTasks>=1)return limitError("Free accounts can run 1 active task at a time. Upgrade to Premium for unlimited active tasks and higher creator slots.","active_tasks");
    if(free&&slots>3)return limitError("Free tier is capped at 3 creator slots per task. Upgrade to Premium to unlock up to 100 slots.","creator_slots");
    if(!free&&slots>100)return json({error:"CREATOR_SLOT_LIMIT_EXCEEDED",message:"Premium plans support up to 100 creator slots per task."},400);
    if(free&&(proCategories.includes(category)||boostToTop))return limitError("This category or featured placement is locked on the Free plan. Upgrade to Premium to unlock advanced categories and featured placement.","premium_feature");
   const failCreate=async (reason,status=400)=>{const fid=id(),requested=Number.isSafeInteger(reward*slots)&&reward>0&&slots>0?Math.min(10000000,reward*slots):0;await db.prepare("INSERT INTO earn_campaign_failures(id,owner_id,title,brand_name,category,platform,brief,target_url,requested_reward,requested_slots,requested_budget,failure_reason) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").bind(fid,who.id,title||"Failed task creation",brand,category,platform,brief,target,reward>0&&reward<100001?reward:0,slots>0&&slots<501?slots:0,requested,reason).run();await notify(db,who.id,"CAMPAIGN_FAILED","Task creation failed",reason+" No AIR Coins were held.",fid);try{await notifyManagement(db,env,"CAMPAIGN_FAILED","Earning task creation failed",(title||"Untitled task")+" · "+reason+" No AIR Coins were held.",fid)}catch{}return json({error:reason,status:"FAILED",failure_id:fid},status)};
   if(title.length<5||brand.length<2||!categories.includes(category)||!platforms.includes(platform)||brief.length<30||!Number.isSafeInteger(reward)||reward<1||reward>100000||!Number.isInteger(slots)||slots<1||slots>100||!Number.isSafeInteger(reward*slots)||reward*slots>10000000)return failCreate("Enter a title of at least 5 characters, supported task type and platform, instructions of at least 30 characters, a positive reward and 1–500 slots.");
   const manipulation=/(watch[- ]?time|watch\s+hours?|paid\s+(?:views?|likes?|follows?|followers?|subscribers?|subscriptions?|engagement)|(?:buy|purchase|get|gain|boost|increase|pay\s+for)\s+\d*\s*(?:views?|likes?|follows?|followers?|subscribers?|subscriptions?)|(?:view4view|watch4watch|sub4sub|like4like|follow4follow|subscribe4subscribe)|engagement\s+(?:exchange|pod)|artificial\s+(?:engagement|views?|likes?|followers?|subscribers?)|(?:like|follow|subscribe|share)\s+(?:my|our|the)\s+(?:channel|page|account|video|post)|(?:watch|view)\s+(?:for\s+)?\d+\s*(?:minutes?|hours?)|(?:views?|likes?|followers?|subscribers?)\s+for\s+(?:coins?|rewards?|payment|money)|watch(?:ing)?\s+(?:videos?|my|our|the)\s+(?:to\s+)?(?:earn|get|receive)\s+(?:coins?|rewards?|payment))/i;
   if(manipulation.test(title+" "+brief))return failCreate("Tasks that reward watch time, views, likes, follows, subscriptions or artificial engagement are not allowed. Create a genuine review, research, UGC or collaboration task instead.");
      if(!target)return failCreate("Paste a supported public post or video URL. Task details are fetched automatically from the link.");
if(target&&!validHttps(target))return failCreate("The reference URL must be a public HTTPS link.");if(target&&!isKnownSocialReference(target)&&!await reachablePublicTarget(target))return failCreate("The reference URL could not be reached as a public HTTPS page. Check the link and try again.");if(thumbnail&&!validHttps(thumbnail))return failCreate("The preview thumbnail must be a valid public HTTPS URL.");
   const budget=reward*slots,cid=id(),wallet=await db.prepare("SELECT balance FROM coin_wallets WHERE user_id=?").bind(who.id).first();
   if(Number(wallet?.balance||0)<budget)return failCreate("Not enough available AIR Coins. Campaign budget required: "+budget+" coins. No coins were deducted.",409);
   let result;try{result=await db.batch([
    db.prepare("UPDATE coin_wallets SET balance=balance-?,held_balance=held_balance+?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND balance>=? AND (?=0 OR (SELECT COUNT(*) FROM earn_campaigns WHERE owner_id=? AND status IN ('OPEN','PAUSED') AND COALESCE(lifecycle_status,'')<>'FAILED')<1)").bind(budget,budget,who.id,budget,free?1:0,who.id),
    db.prepare("INSERT INTO earn_campaigns(id,owner_id,title,brand_name,category,platform,brief,target_url,thumbnail_url,reward_coins,slots,budget_total,budget_on_hold,boost_to_top) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE changes()=1").bind(cid,who.id,title,brand,category,platform,brief,target,thumbnail,reward,slots,budget,budget,boostToTop?1:0),
    db.prepare("INSERT INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description) SELECT ?,?,'EARN_CAMPAIGN_ESCROW',?,?,?,? FROM coin_wallets WHERE user_id=? AND EXISTS(SELECT 1 FROM earn_campaigns WHERE id=?)").bind(id(),who.id,-budget,Number(wallet.balance)-budget,cid,"Earn Center campaign budget held · "+title,who.id,cid)
   ])}catch{return failCreate("Campaign publication failed during initial D1 verification. The wallet hold was rolled back; no coins were deducted.",500)}
   if(!(result[0]?.meta?.changes>0&&result[1]?.meta?.changes>0&&result[2]?.meta?.changes>0)){
    if(free&&!(result[0]?.meta?.changes>0)){
      const latest=await db.prepare("SELECT COUNT(*) AS total FROM earn_campaigns WHERE owner_id=? AND status IN ('OPEN','PAUSED') AND COALESCE(lifecycle_status,'')<>'FAILED'").bind(who.id).first();
      if(Number(latest?.total||0)>=1)return limitError("Free accounts can run 1 active task at a time. Upgrade to Premium for unlimited active tasks and higher creator slots.","active_tasks");
     }
     const failureReason="Campaign failed its initial funding or D1 verification. The full budget was automatically returned.";
    if(result[0]?.meta?.changes>0)await db.batch([
     db.prepare("UPDATE earn_campaigns SET status='CLOSED',lifecycle_status='FAILED',failure_reason=?,budget_refunded=budget_refunded+budget_on_hold,budget_on_hold=0,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(failureReason,cid),
     db.prepare("UPDATE coin_wallets SET balance=balance+?,held_balance=held_balance-?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND held_balance>=? AND ?=1").bind(budget,budget,who.id,budget,1),
     db.prepare("INSERT INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description) SELECT ?,?,'EARN_CAMPAIGN_REFUND',?,balance,?,? FROM coin_wallets WHERE user_id=? AND changes()=1").bind(id(),who.id,budget,"campaign-create-rollback:"+cid,failureReason,who.id)
    ]);
    return failCreate(failureReason,500);
   }
   try{await notify(db,who.id,"CAMPAIGN_PUBLISHED","Your earning task is live",title+" was published and "+budget+" AIR Coins are held as its campaign budget.",cid);await notifyManagement(db,env,"CAMPAIGN_PUBLISHED","New earning task published",title+" was published by "+(u.display_name||u.email)+". Budget held: "+budget+" AIR Coins.",cid)}catch{}
   return json({success:true,campaign_id:cid,budget_held:budget,reference_url:target,thumbnail_url:resolveTaskThumbnail({thumbnail_url:thumbnail,target_url:target})},201);
  }
  const accept=route.match(/^campaigns\/([a-f0-9-]{36})\/accept$/i);
  if(accept&&request.method==="POST"){
   const cid=accept[1],campaign=await db.prepare("SELECT id,owner_id,slots,status FROM earn_campaigns WHERE id=?").bind(cid).first();
   if(!campaign||campaign.status!=="OPEN"||campaign.owner_id===who.id)return json({error:"This earning task is unavailable."},409);
   const aid=id(),result=await db.prepare("INSERT INTO earn_applications(id,campaign_id,creator_id,status) SELECT ?,?,?, 'ACCEPTED' WHERE (SELECT COUNT(*) FROM earn_applications WHERE campaign_id=? AND status IN ('ACCEPTED','SUBMITTED','APPROVED'))<? AND NOT EXISTS(SELECT 1 FROM earn_applications WHERE campaign_id=? AND creator_id=?) AND EXISTS(SELECT 1 FROM earn_campaigns WHERE id=? AND status='OPEN' AND owner_id<>?)").bind(aid,cid,who.id,cid,Number(campaign.slots),cid,who.id,cid,who.id).run();
   if(!(result.meta?.changes>0))return json({error:"All places are filled, or you have already accepted this task."},409);
   await notify(db,campaign.owner_id,"CREATOR_ACCEPTED","A creator accepted your task","A creator has accepted one of the available campaign slots.",aid);await notify(db,who.id,"TASK_ACCEPTED","Task accepted","You accepted a creator task. Open My Tasks to complete and submit your proof.",aid);await notifyManagement(db,env,"CREATOR_ACCEPTED","Creator accepted an earning task","A creator accepted a campaign slot.",aid);
   return json({success:true,application_id:aid,status:"ACCEPTED"},201);
  }
  const withdraw=route.match(/^applications\/([a-f0-9-]{36})\/withdraw$/i);
  if(withdraw&&request.method==="POST"){
   const app=await db.prepare("SELECT a.id,a.status,a.creator_id,c.owner_id,c.title FROM earn_applications a JOIN earn_campaigns c ON c.id=a.campaign_id WHERE a.id=?").bind(withdraw[1]).first();
   if(!app||app.creator_id!==who.id)return json({error:"Task assignment not found in your account."},404);
   if(app.status!=="ACCEPTED")return json({error:"Only an accepted task that has not been submitted can be withdrawn."},409);
   const reason="Creator withdrew from this task before submitting work. The campaign slot has been released.";
   const result=await db.prepare("UPDATE earn_applications SET status='REJECTED',review_note=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND creator_id=? AND status='ACCEPTED'").bind(reason,app.id,who.id).run();
   if(!(result.meta?.changes>0))return json({error:"Task status changed. Refresh and try again."},409);
   await notify(db,app.owner_id,"CREATOR_WITHDREW","Creator withdrew from a task",app.title+": "+reason,app.id);await notify(db,who.id,"TASK_WITHDRAWN","Task withdrawn",app.title+": your assignment has been withdrawn and the slot released.",app.id);await notifyManagement(db,env,"CREATOR_WITHDREW","Creator withdrew from an earning task",app.title+": "+reason,app.id);
   return json({success:true,status:"REJECTED",slot_released:true});
  }
  const submit=route.match(/^applications\/([a-f0-9-]{36})\/submit$/i);
  if(submit&&request.method==="POST"){
   const b=await request.json().catch(()=>null)||{},proof=txt(b.proof_url,1000),note=txt(b.proof_note,1500);
   if(!validHttps(proof))return json({error:"Submit a public HTTPS proof or deliverable URL."},400);
   const result=await db.prepare("UPDATE earn_applications SET status='SUBMITTED',proof_url=?,proof_note=?,submitted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND creator_id=? AND status='ACCEPTED' AND EXISTS(SELECT 1 FROM earn_campaigns c WHERE c.id=earn_applications.campaign_id AND c.status IN ('OPEN','PAUSED'))").bind(proof,note,submit[1],who.id).run();
   if(!(result.meta?.changes>0))return json({error:"This task cannot be submitted now. Check its status or ask the campaign owner."},409);
   const recipient=await db.prepare("SELECT c.owner_id,c.title FROM earn_campaigns c JOIN earn_applications a ON a.campaign_id=c.id WHERE a.id=?").bind(submit[1]).first();
   if(recipient){await notify(db,recipient.owner_id,"PROOF_SUBMITTED","New creator proof submitted","A creator submitted work for: "+recipient.title,submit[1]);await notify(db,who.id,"PROOF_SUBMITTED_CONFIRMATION","Proof submitted","Your work was submitted for review: "+recipient.title,submit[1]);await notifyManagement(db,env,"PROOF_SUBMITTED","New creator proof submitted","A creator submitted work for: "+recipient.title,submit[1])}
   return json({success:true,status:"SUBMITTED"});
  }
  const review=route.match(/^applications\/([a-f0-9-]{36})\/review$/i);
  if(review&&request.method==="PATCH"){
   const b=await request.json().catch(()=>null)||{},decision=txt(b.status,20).toUpperCase(),note=txt(b.review_note,500);
   if(!["APPROVED","REJECTED","CHANGES_REQUESTED"].includes(decision))return json({error:"Choose approve, request changes or reject."},400);
   const app=await db.prepare("SELECT a.id,a.status,a.creator_id,a.campaign_id,c.owner_id,c.reward_coins,c.title FROM earn_applications a JOIN earn_campaigns c ON c.id=a.campaign_id WHERE a.id=?").bind(review[1]).first();
   if(!app||app.owner_id!==who.id)return json({error:"Submission not found in your campaign workspace."},404);
   if(app.status!=="SUBMITTED")return json({error:"Only submitted work can be reviewed."},409);
   if(decision==="CHANGES_REQUESTED"){
    const feedback=note||"Please review the task brief and submit an improved deliverable.";
    const changed=await db.prepare("UPDATE earn_applications SET status='ACCEPTED',review_note=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='SUBMITTED'").bind(feedback,app.id).run();
    if(!(changed.meta?.changes>0))return json({error:"This submission was already reviewed. Refresh the list."},409);
    await notify(db,app.creator_id,"CHANGES_REQUESTED","Changes requested",feedback,app.id);await notifyManagement(db,env,"CHANGES_REQUESTED","Changes requested on an earning task",app.title+": "+feedback,app.id);
    return json({success:true,status:"ACCEPTED",changes_requested:true});
   }
   if(decision==="REJECTED"){
    const rejected=await db.prepare("UPDATE earn_applications SET status='REJECTED',review_note=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='SUBMITTED'").bind(note||"Please review the task brief and submit an updated deliverable.",app.id).run();
    if(!(rejected.meta?.changes>0))return json({error:"This submission was already reviewed. Refresh the list."},409);
    await notify(db,app.creator_id,"SUBMISSION_REJECTED","Submission rejected",note||"The campaign owner rejected this submission. This task slot is now available for another creator.",app.id);await notifyManagement(db,env,"SUBMISSION_REJECTED","Creator submission rejected",app.title,app.id);
    return json({success:true,status:"REJECTED"});
   }
   const txId=id();
   const batch=await db.batch([
    db.prepare("UPDATE earn_applications SET status='APPROVED',review_note=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='SUBMITTED' AND EXISTS(SELECT 1 FROM earn_campaigns c JOIN coin_wallets ow ON ow.user_id=c.owner_id JOIN coin_wallets cw ON cw.user_id=earn_applications.creator_id WHERE c.id=earn_applications.campaign_id AND c.budget_on_hold>=? AND ow.held_balance>=?)").bind(note,app.id,app.reward_coins,app.reward_coins),
    db.prepare("INSERT OR IGNORE INTO earn_payouts(application_id,campaign_id,creator_id,owner_id,amount) SELECT ?,?,?,?,? WHERE changes()=1").bind(app.id,app.campaign_id,app.creator_id,who.id,app.reward_coins||0),
    db.prepare("INSERT OR IGNORE INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description) SELECT ?,?,'EARN_TASK_REWARD',?,balance+?,?,? FROM coin_wallets WHERE user_id=? AND EXISTS(SELECT 1 FROM earn_payouts WHERE application_id=?)").bind(txId,app.creator_id,app.reward_coins,app.reward_coins,app.id,"Approved Earn Center task · "+app.title,app.creator_id,app.id),
    db.prepare("UPDATE coin_wallets SET balance=balance+?,total_earned=total_earned+?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND changes()=1").bind(app.reward_coins,app.reward_coins,app.creator_id),
    db.prepare("UPDATE coin_wallets SET held_balance=held_balance-?,total_spent=total_spent+?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND changes()=1 AND held_balance>=?").bind(app.reward_coins,app.reward_coins,who.id,app.reward_coins),
    db.prepare("UPDATE earn_campaigns SET budget_spent=budget_spent+?,budget_on_hold=MAX(0,budget_on_hold-?),updated_at=CURRENT_TIMESTAMP WHERE id=? AND changes()=1").bind(app.reward_coins,app.reward_coins,app.campaign_id)
   ]);
   if(!(batch[0]?.meta?.changes>0))return json({error:"This submission was already reviewed. Refresh the list."},409);
   await notify(db,app.creator_id,"REWARD_APPROVED","Task approved · coins credited",app.reward_coins+" AIR Coins have been credited for: "+app.title,app.id);await notifyManagement(db,env,"REWARD_APPROVED","Creator task approved",app.title+" · "+app.reward_coins+" AIR Coins paid.",app.id);
   return json({success:true,status:"APPROVED",reward_coins:app.reward_coins});
  }


  const refundRequest=route.match(/^campaigns\/([a-f0-9-]{36})\/refund-request$/i);
  if(refundRequest&&request.method==="POST"){
   const b=await request.json().catch(()=>null)||{},reason=txt(b.reason,1000);if(reason.length<5)return json({error:"Describe the issue in at least 5 characters."},400);
   const c=await db.prepare("SELECT id,title FROM earn_campaigns WHERE id=? AND owner_id=?").bind(refundRequest[1],who.id).first();if(!c)return json({error:"Campaign not found in your workspace."},404);
   const rid=id(),auditedReason="User ID: "+who.id+"\n"+reason;await db.prepare("INSERT INTO earn_refund_requests(id,owner_id,campaign_id,reason) VALUES (?,?,?,?)").bind(rid,who.id,c.id,auditedReason).run();
   await notify(db,who.id,"CAMPAIGN_REFUND_REQUESTED","Refund / bug report submitted","Your request was sent to the Primary Owner: "+reason,c.id);try{await notifyManagement(db,env,"CAMPAIGN_REFUND_REQUESTED","Campaign refund or bug report",c.title+" · User ID: "+who.id+" · "+reason,c.id)}catch{}
   return json({success:true,request_id:rid,status:"PENDING"});
  }
  const failureRequest=route.match(/^failures\/([a-f0-9-]{36})\/refund-request$/i);
  if(failureRequest&&request.method==="POST"){
   const b=await request.json().catch(()=>null)||{},reason=txt(b.reason,1000);if(reason.length<5)return json({error:"Describe the issue in at least 5 characters."},400);
   const c=await db.prepare("SELECT id,title FROM earn_campaign_failures WHERE id=? AND owner_id=?").bind(failureRequest[1],who.id).first();if(!c)return json({error:"Failed task record not found."},404);
   const rid=id(),auditedReason="User ID: "+who.id+"\n"+reason;await db.prepare("INSERT INTO earn_refund_requests(id,owner_id,failure_id,reason) VALUES (?,?,?,?)").bind(rid,who.id,c.id,auditedReason).run();
   await notify(db,who.id,"CAMPAIGN_REFUND_REQUESTED","Failed task report submitted","Your report was sent to the Primary Owner: "+reason,c.id);try{await notifyManagement(db,env,"CAMPAIGN_REFUND_REQUESTED","Failed task bug report",c.title+" · User ID: "+who.id+" · "+reason,c.id)}catch{}
   return json({success:true,request_id:rid,status:"PENDING"});
  }
  const cancelRefund=route.match(/^campaigns\/([a-f0-9-]{36})\/refund$/i);
  if(cancelRefund&&request.method==="POST"){
   const c=await db.prepare("SELECT id,title,owner_id,status,lifecycle_status,budget_on_hold FROM earn_campaigns WHERE id=? AND owner_id=?").bind(cancelRefund[1],who.id).first();if(!c)return json({error:"Campaign not found in your workspace."},404);
   const effective=c.lifecycle_status||c.status;if(!["OPEN","FAILED"].includes(effective))return json({error:"Only OPEN or FAILED campaigns can be cancelled with this action."},409);
   const active=await db.prepare("SELECT COUNT(*) AS total FROM earn_applications WHERE campaign_id=? AND status IN ('ACCEPTED','SUBMITTED')").bind(c.id).first();if(Number(active?.total||0)>0)return json({error:"Resolve accepted or submitted creator work before cancelling and refunding this campaign."},409);
   const amount=Math.max(0,Number(c.budget_on_hold||0)),txId=id();
   const batch=await db.batch([
    db.prepare("UPDATE earn_campaigns SET status='CLOSED',lifecycle_status='CANCELLED',budget_refunded=budget_refunded+budget_on_hold,budget_on_hold=0,updated_at=CURRENT_TIMESTAMP WHERE id=? AND owner_id=? AND COALESCE(NULLIF(lifecycle_status,''),status) IN ('OPEN','FAILED') AND EXISTS(SELECT 1 FROM coin_wallets WHERE user_id=earn_campaigns.owner_id AND held_balance>=earn_campaigns.budget_on_hold) AND NOT EXISTS(SELECT 1 FROM earn_applications WHERE campaign_id=? AND status IN ('ACCEPTED','SUBMITTED'))").bind(c.id,who.id,c.id),
    db.prepare("UPDATE coin_wallets SET balance=balance+?,held_balance=held_balance-?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND changes()=1 AND held_balance>=?").bind(amount,amount,who.id,amount),
    db.prepare("INSERT INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description) SELECT ?,?,'EARN_CAMPAIGN_REFUND',?,balance,?,? FROM coin_wallets WHERE user_id=? AND changes()=1 AND ?>0").bind(txId,who.id,amount,"campaign-cancel:"+c.id,"Unused campaign budget refunded · "+c.title,who.id,amount)
   ]);
   if(!(batch[0]?.meta?.changes>0)||!(batch[1]?.meta?.changes>0))return json({error:"Campaign refund could not be completed. Refresh and retry."},409);
   await notify(db,who.id,"CAMPAIGN_CANCELLED","Campaign cancelled and refunded",amount+" unused AIR Coins were returned to your wallet.",c.id);try{await notifyManagement(db,env,"CAMPAIGN_CANCELLED","User cancelled an earning campaign",c.title+" · "+amount+" unused AIR Coins refunded. User ID: "+who.id,c.id)}catch{}
   return json({success:true,status:"CANCELLED",refunded_coins:amount});
  }
  const stateChange=route.match(/^campaigns\/([a-f0-9-]{36})\/(pause|resume)$/i);
  if(stateChange&&request.method==="POST"){
   const next=stateChange[2]==="pause"?"PAUSED":"OPEN";
   const campaign=await db.prepare("SELECT id,status FROM earn_campaigns WHERE id=? AND owner_id=?").bind(stateChange[1],who.id).first();
   if(!campaign)return json({error:"Campaign not found in your workspace."},404);
   if(campaign.status==="CLOSED")return json({error:"Closed campaigns cannot be reopened."},409);
   if(campaign.status===next)return json({success:true,status:next,unchanged:true});
   const changed=await db.prepare("UPDATE earn_campaigns SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND owner_id=? AND status<>'CLOSED'").bind(next,stateChange[1],who.id).run();
   if(!(changed.meta?.changes>0))return json({error:"Campaign status changed. Refresh and try again."},409);
   await notify(db,who.id,"CAMPAIGN_STATUS","Campaign status updated","Your campaign "+campaign.id+" is now "+next.toLowerCase()+".",campaign.id);await notifyManagement(db,env,"CAMPAIGN_STATUS","Earning campaign "+next.toLowerCase(),"A creator changed a campaign status to "+next+".",campaign.id);
   return json({success:true,status:next});
  }
  const close=route.match(/^campaigns\/([a-f0-9-]{36})\/close$/i);
  if(close&&request.method==="POST"){
   const campaign=await db.prepare("SELECT id,title,owner_id,budget_total,budget_spent,budget_on_hold,status,lifecycle_status FROM earn_campaigns WHERE id=? AND owner_id=?").bind(close[1],who.id).first();
   if(!campaign)return json({error:"Campaign not found in your workspace."},404);
   if(campaign.status==="CLOSED")return json({error:"This campaign is already closed."},409);
   const active=await db.prepare("SELECT COUNT(*) AS total FROM earn_applications WHERE campaign_id=? AND status IN ('ACCEPTED','SUBMITTED')").bind(campaign.id).first();
   if(Number(active?.total||0)>0)return json({error:"Review submitted work and resolve all accepted creator tasks before closing this campaign. This protects creators who have already accepted the work."},409);
   const tx=id();
   const result=await db.batch([
    db.prepare("UPDATE earn_campaigns SET status='CLOSED',lifecycle_status='CLOSED',budget_refunded=budget_refunded+budget_on_hold,budget_on_hold=0,updated_at=CURRENT_TIMESTAMP WHERE id=? AND owner_id=? AND status<>'CLOSED' AND EXISTS(SELECT 1 FROM coin_wallets WHERE user_id=earn_campaigns.owner_id AND held_balance>=earn_campaigns.budget_on_hold) AND NOT EXISTS(SELECT 1 FROM earn_applications WHERE campaign_id=? AND status IN ('ACCEPTED','SUBMITTED'))").bind(campaign.id,who.id,campaign.id),
    db.prepare("UPDATE coin_wallets SET balance=balance+?,held_balance=held_balance-?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND changes()=1 AND held_balance>=?").bind(campaign.budget_on_hold,campaign.budget_on_hold,who.id,campaign.budget_on_hold),
    db.prepare("INSERT INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description) SELECT ?,?,'EARN_CAMPAIGN_REFUND',?,w.balance,?,? FROM coin_wallets w WHERE w.user_id=? AND changes()=1 AND ?>0").bind(tx,who.id,campaign.budget_on_hold,"earn-campaign-refund:"+campaign.id,"Unused Earn Center campaign budget refunded · "+campaign.title,who.id,campaign.budget_on_hold)
   ]);
   if(!(result[0]?.meta?.changes>0))return json({error:"Campaign status changed or active creator work remains. Refresh and resolve outstanding tasks."},409);
   const refund=Math.max(0,Number(campaign.budget_on_hold||0));
   await notify(db,who.id,"CAMPAIGN_CLOSED","Campaign closed",refund+" unused AIR Coins were refunded.",campaign.id);await notifyManagement(db,env,"CAMPAIGN_CLOSED","Earning campaign closed",campaign.title+" was closed. "+refund+" unused AIR Coins were refunded.",campaign.id);
   return json({success:true,status:"CLOSED",refunded_coins:refund});
  }
  const submissions=route.match(/^campaigns\/([a-f0-9-]{36})\/submissions$/i);
  if(submissions&&request.method==="GET"){
   const campaign=await db.prepare("SELECT id FROM earn_campaigns WHERE id=? AND owner_id=?").bind(submissions[1],who.id).first();if(!campaign)return json({error:"Campaign not found in your workspace."},404);
   const rows=await db.prepare("SELECT a.*,u.display_name AS creator_name,c.title,c.platform,c.category,c.target_url,c.thumbnail_url,c.reward_coins FROM earn_applications a JOIN users u ON u.id=a.creator_id JOIN earn_campaigns c ON c.id=a.campaign_id WHERE a.campaign_id=? ORDER BY CASE a.status WHEN 'SUBMITTED' THEN 0 WHEN 'ACCEPTED' THEN 1 ELSE 2 END,a.created_at DESC").bind(submissions[1]).all();
   return json({submissions:(rows.results||[]).map(normalizeTaskThumbnail)});
  }
  if(route==="admin/overview"&&request.method==="GET"){
   const configured=[env.SUPER_ADMIN_EMAIL,env.OWNER_EMAIL,"cursedrops@gmail.com"].map(x=>String(x||"").toLowerCase().trim());
   const primary=configured.includes(who.email)||!!await db.prepare("SELECT 1 FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(who.id).first();
   if(!primary)return json({error:"Primary Super Admin access required."},403);
   const [campaigns,submissions]=await Promise.all([
    db.prepare("SELECT c.*,u.email AS owner_email,u.display_name AS owner_name FROM earn_campaigns c JOIN users u ON u.id=c.owner_id ORDER BY c.created_at DESC LIMIT 300").all(),
    db.prepare("SELECT a.*,c.title,c.platform,c.target_url,c.thumbnail_url,c.reward_coins,c.owner_id,u.display_name AS creator_name,u.email AS creator_email FROM earn_applications a JOIN earn_campaigns c ON c.id=a.campaign_id JOIN users u ON u.id=a.creator_id ORDER BY CASE a.status WHEN 'SUBMITTED' THEN 0 ELSE 1 END,a.created_at DESC LIMIT 500").all()
   ]);
   return json({campaigns:(campaigns.results||[]).map(normalizeTaskThumbnail),submissions:(submissions.results||[]).map(normalizeTaskThumbnail)});
  }
  return json({error:"Earn Center route not found."},404);
 }catch(e){return json({error:e.message||"Earn Center request failed."},e.status||500)}
}
export async function onRequest(context){return handleRequest(context)}
