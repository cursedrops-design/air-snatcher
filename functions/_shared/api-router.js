const allowedCampaignChannels=["YouTube","Facebook","Instagram","TikTok","X","Reddit","Bluesky","Twitch","Mastodon","Other"];
function bytesToBase64(bytes){let binary="";for(let i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i]);return btoa(binary)}
function base64ToBytes(value){const binary=atob(value);return Uint8Array.from(binary,c=>c.charCodeAt(0))}
async function ownerPaymentEncryptionKey(env){
 const secret=String(env.PAYMENT_DETAILS_ENCRYPTION_KEY||"");
 if(secret.length<32)throw new Error("Secure payment details are locked. Configure the Worker secret PAYMENT_DETAILS_ENCRYPTION_KEY with at least 32 random characters before sending bank details.");
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(secret));
 return crypto.subtle.importKey("raw",digest,{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
async function encryptOwnerPaymentInstructions(env,plaintext){
 const key=await ownerPaymentEncryptionKey(env),iv=crypto.getRandomValues(new Uint8Array(12)),data=new TextEncoder().encode(plaintext);
 const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,data);
 return "v1."+bytesToBase64(iv)+"."+bytesToBase64(new Uint8Array(encrypted));
}
async function decryptOwnerPaymentInstructions(env,packed){
 if(!packed)return "";
 const parts=String(packed).split(".");
 if(parts.length!==3||parts[0]!=="v1")throw new Error("Stored owner payment instructions have an unsupported encrypted format.");
 const key=await ownerPaymentEncryptionKey(env),iv=base64ToBytes(parts[1]),data=base64ToBytes(parts[2]);
 const plaintext=await crypto.subtle.decrypt({name:"AES-GCM",iv},key,data);
 return new TextDecoder().decode(plaintext);
}

let membershipCurrencyRateRefreshAt=0;
async function ensureMembershipCurrencyRateSchema(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS membership_currency_rate_sync (id INTEGER PRIMARY KEY CHECK(id=1),refreshed_at TEXT NOT NULL)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS membership_currency_rates (country_code TEXT NOT NULL,currency_code TEXT NOT NULL,rate_micros INTEGER NOT NULL CHECK(rate_micros>0),updated_by TEXT,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,rate_source TEXT NOT NULL DEFAULT 'MANUAL',fetched_at TEXT,PRIMARY KEY(country_code,currency_code),FOREIGN KEY(country_code,currency_code) REFERENCES payment_country_currencies(country_code,currency_code))").run();
 const columns=await db.prepare("PRAGMA table_info(membership_currency_rates)").all();
 const names=new Set((columns.results||[]).map(row=>row.name));
 if(!names.has("rate_source"))await db.prepare("ALTER TABLE membership_currency_rates ADD COLUMN rate_source TEXT NOT NULL DEFAULT 'MANUAL'").run();
 if(!names.has("fetched_at"))await db.prepare("ALTER TABLE membership_currency_rates ADD COLUMN fetched_at TEXT").run();
}
async function refreshMembershipCurrencyRates(db,force=false){
 await ensureMembershipCurrencyRateSchema(db);
 const now=Date.now();
 if(!force&&now-membershipCurrencyRateRefreshAt<60000)return {updated:0,skipped:"request-cache"};
 membershipCurrencyRateRefreshAt=now;
 const latest=await db.prepare("SELECT refreshed_at AS fetched_at FROM membership_currency_rate_sync WHERE id=1").first();
 const last=latest?.fetched_at?Date.parse(latest.fetched_at):0;
 if(!force&&Number.isFinite(last)&&last>0&&now-last<24*60*60*1000){membershipCurrencyRateRefreshAt=now;return {updated:0,skipped:"fresh"};}
 const response=await fetch("https://open.er-api.com/v6/latest/USD",{headers:{"Accept":"application/json"},signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw new Error("Free exchange-rate provider is temporarily unavailable.");
 const payload=await response.json();
 if(payload?.result!=="success"||payload?.base_code!=="USD"||!payload?.rates||typeof payload.rates!=="object")throw new Error("Exchange-rate provider returned an invalid response.");
 const providerUpdatedAt=Number(payload.time_last_update_unix||0)*1000;
 if(!Number.isFinite(providerUpdatedAt)||providerUpdatedAt>now+5*60*1000||now-providerUpdatedAt>72*60*60*1000)throw new Error("Exchange-rate data is stale; existing rates were kept.");
 const fetchedAt=new Date(now).toISOString();
 const supported=await db.prepare("SELECT DISTINCT country_code,currency_code FROM payment_country_currencies WHERE enabled=1 AND currency_code<>'XXX'").all();
 const statements=[];
 for(const row of supported.results||[]){
  const code=String(row.currency_code||"").toUpperCase(),rate=code==="USD"?1:Number(payload.rates[code]);
  if(!/^[A-Z]{3}$/.test(code)||!Number.isFinite(rate)||rate<=0||rate>1000000)continue;
  statements.push(db.prepare("INSERT INTO membership_currency_rates(country_code,currency_code,rate_micros,updated_by,rate_source,fetched_at) VALUES(?,?,?,NULL,'AUTO',?) ON CONFLICT(country_code,currency_code) DO UPDATE SET rate_micros=excluded.rate_micros,rate_source='AUTO',fetched_at=excluded.fetched_at,updated_at=CURRENT_TIMESTAMP WHERE membership_currency_rates.rate_source='AUTO'").bind(row.country_code,code,Math.round(rate*1000000),fetchedAt));
 }
 for(let offset=0;offset<statements.length;offset+=50)await db.batch(statements.slice(offset,offset+50));
 await db.prepare("INSERT INTO membership_currency_rate_sync(id,refreshed_at) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET refreshed_at=excluded.refreshed_at").bind(new Date(now).toISOString()).run();
 membershipCurrencyRateRefreshAt=now;
 return {updated:statements.length,fetched_at:fetchedAt};
}

function parseCampaignChannels(value,fallback=[]){if(value===undefined)return fallback;if(!Array.isArray(value))return null;const channels=[...new Set(value.map(x=>String(x).trim()))];return channels.some(x=>!allowedCampaignChannels.includes(x))?null:channels;}
let campaignExtrasSchemaReady=false;
let campaignTaskOperationsSchemaReady=false;
async function ensureCampaignTaskOperationsSchema(db){
 if(campaignTaskOperationsSchemaReady)return;
 for(const [column,definition] of [["priority","TEXT NOT NULL DEFAULT 'NORMAL'"],["workstream","TEXT NOT NULL DEFAULT 'OTHER'"],["assignee_label","TEXT NOT NULL DEFAULT ''"],["review_due_date","TEXT"]]){
  try{await db.prepare("ALTER TABLE campaign_tasks ADD COLUMN "+column+" "+definition).run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}
 }
 await db.prepare("CREATE TABLE IF NOT EXISTS reward_tasks (id TEXT PRIMARY KEY,title TEXT NOT NULL,category TEXT NOT NULL,platform TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',destination_url TEXT NOT NULL,reward_coins INTEGER NOT NULL CHECK(reward_coins>0),timer_seconds INTEGER NOT NULL DEFAULT 30,active INTEGER NOT NULL DEFAULT 1,created_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,campaign_id TEXT,quantity INTEGER NOT NULL DEFAULT 1)").run();
 for(const [column,definition] of [["campaign_id","TEXT"],["quantity","INTEGER NOT NULL DEFAULT 1"]]){
  try{await db.prepare("ALTER TABLE reward_tasks ADD COLUMN "+column+" "+definition).run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}
 }
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_campaign_tasks_priority_due ON campaign_tasks(priority,due_date)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_campaign_tasks_review_due ON campaign_tasks(review_due_date,status)").run();
 campaignTaskOperationsSchemaReady=true;
}
async function ensureCampaignExtrasSchema(db){
 if(campaignExtrasSchemaReady)return;
 for(const [column,definition] of [["post_url","TEXT"],["tier","TEXT NOT NULL DEFAULT 'FREE'"]]){
  try{await db.prepare("ALTER TABLE campaigns ADD COLUMN "+column+" "+definition).run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 }
 campaignExtrasSchemaReady=true;
}
let membershipEnquirySchemaReady=false;
async function ensureMembershipEnquirySchema(db){
 if(membershipEnquirySchemaReady)return;
 await db.prepare("CREATE TABLE IF NOT EXISTS membership_enquiries (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,plan_key TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','CONTACTED','APPROVED','DECLINED')),message TEXT NOT NULL DEFAULT '',review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_membership_enquiries_status_created ON membership_enquiries(status,created_at DESC)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_membership_enquiries_user_created ON membership_enquiries(user_id,created_at DESC)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS membership_enquiry_user_locks (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("INSERT OR IGNORE INTO membership_enquiry_user_locks (user_id) SELECT DISTINCT user_id FROM membership_enquiries").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS membership_payment_readiness (id INTEGER PRIMARY KEY CHECK(id=1),request_threshold INTEGER NOT NULL DEFAULT 300,triggered_at TEXT,acknowledged_at TEXT,payment_setup_status TEXT NOT NULL DEFAULT 'NOT_CONNECTED',methods_json TEXT NOT NULL DEFAULT '[]',updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 const paymentMethods=[{key:"UPI",label:"UPI",connected:false},{key:"QR",label:"QR code payments",connected:false},{key:"NEFT",label:"NEFT bank transfer",connected:false},{key:"IMPS",label:"IMPS bank transfer",connected:false},{key:"CREDIT_CARD",label:"Credit cards",connected:false},{key:"DEBIT_CARD",label:"Debit cards",connected:false},{key:"VISA",label:"Visa",connected:false},{key:"MASTERCARD",label:"Mastercard",connected:false},{key:"NET_BANKING",label:"Net banking",connected:false},{key:"WALLETS",label:"Digital wallets",connected:false},{key:"PAYMENT_GATEWAY",label:"Third-party payment gateways",connected:false}];
 await db.prepare("INSERT OR IGNORE INTO membership_payment_readiness (id,request_threshold,payment_setup_status,methods_json) VALUES (1,300,'NOT_CONNECTED',?)").bind(JSON.stringify(paymentMethods)).run();
 membershipEnquirySchemaReady=true;
}
let membershipBillingSchemaReady=false;
async function ensureMembershipBillingSchema(db){
 if(membershipBillingSchemaReady)return;
 await db.prepare("CREATE TABLE IF NOT EXISTS membership_payments (id TEXT PRIMARY KEY,enquiry_id TEXT NOT NULL UNIQUE REFERENCES membership_enquiries(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,plan_key TEXT NOT NULL,amount REAL NOT NULL CHECK(amount>0),currency TEXT NOT NULL,method TEXT NOT NULL,provider_reference TEXT NOT NULL UNIQUE,status TEXT NOT NULL DEFAULT 'VERIFIED' CHECK(status IN ('VERIFIED','REFUNDED')),verified_by TEXT NOT NULL,verified_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_membership_payments_user ON membership_payments(user_id,verified_at DESC)").run();
 try{await db.prepare("ALTER TABLE membership_enquiries ADD COLUMN activated_at TEXT").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 membershipBillingSchemaReady=true;
}
let vipMembershipSchemaReady=false;
async function syncPaidMembershipPricing(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS membership_pricing_versions (version TEXT PRIMARY KEY)").run();
 const version="six-paid-tiers-v1";
 if(await db.prepare("SELECT version FROM membership_pricing_versions WHERE version=?").bind(version).first())return;
 const tiers=[["PRIME","Prime",6900],["PREMIUM","Premium",120000],["PREMIUM_PLUS","Premium Plus",800000],["ULTIMATE_PREMIUM","Ultimate Premium",2500000],["ULTRA_ULTIMATE_PREMIUM","Ultra Ultimate Premium",4500000],["PREMIUM_PLUS_PLUS","Premium Plus Plus",7083300]];
 const statements=[];
 for(const [key,name,cents] of tiers){
  statements.push(db.prepare("INSERT INTO membership_global_base_prices(plan_key,amount_minor,currency_code,billing_period,updated_by,updated_at) VALUES(?,?,'USD','MONTHLY',NULL,CURRENT_TIMESTAMP) ON CONFLICT(plan_key) DO UPDATE SET amount_minor=excluded.amount_minor,currency_code='USD',billing_period='MONTHLY',updated_at=CURRENT_TIMESTAMP").bind(key,cents));
  statements.push(db.prepare("UPDATE plan_catalog SET display_name=?,active=1,updated_at=CURRENT_TIMESTAMP WHERE plan_key=?").bind(name,key));
 }
 statements.push(db.prepare("UPDATE plan_catalog SET active=0,updated_at=CURRENT_TIMESTAMP WHERE plan_key='FREE'"));
 // Retain historical country prices but disable stale overrides for the new lineup.
 statements.push(db.prepare("UPDATE membership_plan_prices SET enabled=0,updated_at=CURRENT_TIMESTAMP WHERE enabled=1"));
 statements.push(db.prepare("INSERT OR IGNORE INTO membership_pricing_versions(version) VALUES(?)").bind(version));
 await db.batch(statements);
}
async function ensureVipMembershipSchema(db){
 if(vipMembershipSchemaReady)return;
 try{await db.prepare("ALTER TABLE users ADD COLUMN plan_tier TEXT NOT NULL DEFAULT 'FREE'").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 try{await db.prepare("ALTER TABLE users ADD COLUMN plan_expires_at TEXT").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 await db.prepare("CREATE TABLE IF NOT EXISTS vip_payment_settings (id INTEGER PRIMARY KEY CHECK(id=1),upi_id TEXT NOT NULL DEFAULT '',upi_qr_url TEXT NOT NULL DEFAULT '',account_holder_name TEXT NOT NULL DEFAULT '',bank_name TEXT NOT NULL DEFAULT '',account_number TEXT NOT NULL DEFAULT '',ifsc_code TEXT NOT NULL DEFAULT '',swift_code TEXT NOT NULL DEFAULT '',updated_by TEXT,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("INSERT OR IGNORE INTO vip_payment_settings(id) VALUES (1)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS membership_requests (id TEXT PRIMARY KEY,user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,user_email TEXT NOT NULL,plan_key TEXT NOT NULL,plan_name TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>=0),currency TEXT NOT NULL DEFAULT 'INR',payment_method TEXT NOT NULL,utr_number TEXT NOT NULL DEFAULT '',billing_period TEXT NOT NULL DEFAULT 'MONTHLY',status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),reviewed_by TEXT,reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 try{await db.prepare("ALTER TABLE membership_requests ADD COLUMN billing_period TEXT NOT NULL DEFAULT 'MONTHLY'").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 try{await db.prepare("ALTER TABLE membership_requests ADD COLUMN review_note TEXT NOT NULL DEFAULT ''").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 await db.prepare("CREATE TABLE IF NOT EXISTS membership_payment_attempts (id TEXT PRIMARY KEY,request_id TEXT NOT NULL REFERENCES membership_requests(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,attempt_no INTEGER NOT NULL,plan_key TEXT NOT NULL DEFAULT '',plan_name TEXT NOT NULL DEFAULT '',amount INTEGER NOT NULL DEFAULT 0,currency TEXT NOT NULL DEFAULT 'INR',payment_method TEXT NOT NULL DEFAULT '',reference TEXT NOT NULL DEFAULT '',receipt_mime TEXT,receipt_size INTEGER NOT NULL DEFAULT 0,receipt_data TEXT,status TEXT NOT NULL DEFAULT 'pending',review_note TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(request_id,attempt_no))").run();
 for(const [column,definition] of [["plan_key","TEXT NOT NULL DEFAULT ''"],["plan_name","TEXT NOT NULL DEFAULT ''"],["amount","INTEGER NOT NULL DEFAULT 0"],["currency","TEXT NOT NULL DEFAULT 'INR'"],["payment_method","TEXT NOT NULL DEFAULT ''"],["status","TEXT NOT NULL DEFAULT 'pending'"],["review_note","TEXT NOT NULL DEFAULT ''"]]){try{await db.prepare("ALTER TABLE membership_payment_attempts ADD COLUMN "+column+" "+definition).run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}}
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_membership_payment_attempts_user ON membership_payment_attempts(user_id,created_at DESC)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_membership_requests_status_created ON membership_requests(status,created_at DESC)").run();
 const defaults={
  PRIME:{campaigns:1,creator_slots:2,applications_monthly:2,coin_multiplier:1,tasks:2,connected_social_accounts:2},
  FREE:{campaigns:5,creator_slots:2,applications_monthly:2,coin_multiplier:1,tasks:2,connected_social_accounts:2},
  PREMIUM:{campaigns:3,creator_slots:10,applications_monthly:15,coin_multiplier:1.5,tasks:10,connected_social_accounts:5},
  PREMIUM_PLUS:{campaigns:10,creator_slots:25,applications_monthly:0,coin_multiplier:2,tasks:25,connected_social_accounts:10},
  ULTIMATE_PREMIUM:{campaigns:25,creator_slots:50,applications_monthly:0,coin_multiplier:2.5,tasks:50,connected_social_accounts:25},
  ULTRA_ULTIMATE_PREMIUM:{campaigns:50,creator_slots:100,applications_monthly:0,coin_multiplier:3,tasks:100,connected_social_accounts:50},
  PREMIUM_PLUS_PLUS:{campaigns:10000,creator_slots:10000,applications_monthly:0,coin_multiplier:5,tasks:10000,connected_social_accounts:0}
 };
 for(const [key,limits] of Object.entries(defaults)){
  const row=await db.prepare("SELECT limits_json FROM plan_catalog WHERE plan_key=?").bind(key).first();
  let current={};try{current=JSON.parse(row?.limits_json||"{}")}catch{}
  const legacyFreeSeed={campaigns:1,creator_slots:2,applications_monthly:2,coin_multiplier:1,tasks:2,connected_social_accounts:2};
  if(key==="FREE"&&Object.keys(current).length===Object.keys(legacyFreeSeed).length&&Object.entries(legacyFreeSeed).every(([name,value])=>current[name]===value))current.campaigns=5;
  const merged={...limits,...current};
  await db.prepare("UPDATE plan_catalog SET limits_json=?,updated_at=CURRENT_TIMESTAMP WHERE plan_key=?").bind(JSON.stringify(merged),key).run();
 }
 vipMembershipSchemaReady=true;
}
let campaignReferralSchemaReady=false;
async function ensureCampaignReferralSchema(db){
 if(campaignReferralSchemaReady)return;
 await db.prepare("CREATE TABLE IF NOT EXISTS campaign_referral_clicks (campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE, visitor_token TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'direct', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(campaign_id,visitor_token))").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_campaign_referral_clicks_campaign ON campaign_referral_clicks(campaign_id,created_at)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS campaign_post_clicks (campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE, visitor_token TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'direct', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(campaign_id,visitor_token))").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_campaign_post_clicks_campaign ON campaign_post_clicks(campaign_id,created_at)").run();
 campaignReferralSchemaReady=true;
}

const validDateOnly=value=>{if(typeof value!=="string"||!/^\\d{4}-\\d{2}-\\d{2}$/.test(value))return false;const d=new Date(value+"T00:00:00.000Z");return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});

async function ensureSocialAccountsCompatibility(db){
 const readColumns=async()=>{const r=await db.prepare("PRAGMA table_info(social_accounts)").all();return new Set((r.results||[]).map(c=>c.name));};
 let columns=await readColumns();
 const additions=[
  ["provider","TEXT NOT NULL DEFAULT ''"],
  ["provider_user_id","TEXT NOT NULL DEFAULT ''"],
  ["username","TEXT NOT NULL DEFAULT ''"],
  ["display_name","TEXT NOT NULL DEFAULT ''"],
  ["profile_url","TEXT NOT NULL DEFAULT ''"],
  ["connected_at","TEXT"],
  ["updated_at","TEXT"]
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
 // Keep legacy duplicate social-account rows and OAuth tokens intact. OAuth writes use explicit lookup/update/insert
 // logic and do not depend on a legacy UNIQUE constraint.
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_accounts_provider_user_lookup ON social_accounts(provider,provider_user_id)").run();
}

let certCache={value:null,expires:0};
let profileSchemaReady=false;
let userCompatibilitySchemaReady=false;
async function ensureUserCompatibilitySchema(db){
 if(userCompatibilitySchemaReady)return;
 try{await db.prepare("ALTER TABLE users ADD COLUMN updated_at TEXT").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 userCompatibilitySchemaReady=true;
}
async function ensureProfileSchema(db){if(profileSchemaReady)return;try{await db.prepare("ALTER TABLE users ADD COLUMN username TEXT").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username) WHERE username IS NOT NULL").run();profileSchemaReady=true;}
let usageProtectionSchemaReady=false;
async function ensureUsageProtectionSchema(db){
 if(usageProtectionSchemaReady)return;
 try{await db.prepare("ALTER TABLE users ADD COLUMN plan_key TEXT NOT NULL DEFAULT 'FREE'").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 try{await db.prepare("ALTER TABLE users ADD COLUMN plan_tier TEXT NOT NULL DEFAULT 'FREE'").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
 await db.prepare("CREATE TABLE IF NOT EXISTS plan_catalog (plan_key TEXT PRIMARY KEY, display_name TEXT NOT NULL, limits_json TEXT NOT NULL DEFAULT '{}', active INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS user_plan_limit_overrides (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,plan_key TEXT NOT NULL,limits_json TEXT NOT NULL DEFAULT '{}',active INTEGER NOT NULL DEFAULT 1,updated_by TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,plan_key))").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS primary_admins (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, email TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS staff_role_assignments (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL CHECK (role IN ('PRIMARY_SUPER_ADMIN','SUPER_ADMIN','ADMIN','SUPPORT')), permissions_json TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED')), created_by TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_staff_role_assignments_role ON staff_role_assignments(role,status)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS user_entitlements (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, plan_key TEXT NOT NULL DEFAULT 'FREE', status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PENDING','EXPIRED','SUSPENDED')), starts_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, expires_at TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS usage_policies (facility_key TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1, window_seconds INTEGER NOT NULL DEFAULT 86400, max_units INTEGER NOT NULL DEFAULT 0, auto_pause INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS facility_usage (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, facility_key TEXT NOT NULL, window_start TEXT NOT NULL, used_units INTEGER NOT NULL DEFAULT 0, limit_units INTEGER NOT NULL DEFAULT 0, access_state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (access_state IN ('ACTIVE','PAUSED')), pause_reason TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id,facility_key,window_start))").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_facility_usage_state ON facility_usage(user_id,access_state)").run();
 const plans=[["FREE","Free"],["PRIME","Prime"],["PREMIUM","Premium"],["PREMIUM_PLUS","Premium Plus"],["ULTIMATE_PREMIUM","Ultimate Premium"],["ULTRA_ULTIMATE_PREMIUM","Ultra Ultimate Premium"],["PREMIUM_PLUS_PLUS","Premium Plus Plus"]];
 for(const [key,name] of plans)await db.prepare("INSERT OR IGNORE INTO plan_catalog (plan_key,display_name,limits_json,active) VALUES (?,?, '{}',1)").bind(key,name).run();
 usageProtectionSchemaReady=true;
}
async function reserveFacilityUsage(db,userId,facilityKey){
 const policy=await db.prepare("SELECT window_seconds,max_units,auto_pause FROM usage_policies WHERE facility_key=? AND enabled=1").bind(facilityKey).first();
 if(!policy||Number(policy.max_units)<=0)return {allowed:true,configured:false};
 const seconds=Math.max(60,Math.min(2678400,Number(policy.window_seconds)||86400));
 const now=Math.floor(Date.now()/1000),windowStart=new Date(Math.floor(now/seconds)*seconds*1000).toISOString();
 await db.prepare("INSERT OR IGNORE INTO facility_usage (user_id,facility_key,window_start,used_units,limit_units,access_state) VALUES (?,?,?,0,?,'ACTIVE')").bind(userId,facilityKey,windowStart,Number(policy.max_units)).run();
 const current=await db.prepare("SELECT used_units,limit_units,access_state FROM facility_usage WHERE user_id=? AND facility_key=? AND window_start=?").bind(userId,facilityKey,windowStart).first();
 if(!current||current.access_state==="PAUSED"||Number(current.used_units)>=Number(current.limit_units)){
  if(policy.auto_pause)await db.prepare("UPDATE facility_usage SET access_state='PAUSED',pause_reason='Usage limit reached. Wait for the next usage window or contact support.',updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND facility_key=? AND window_start=?").bind(userId,facilityKey,windowStart).run();
  return {allowed:false,configured:true,limit:Number(current?.limit_units||policy.max_units),used:Number(current?.used_units||0)};
 }
 const changed=await db.prepare("UPDATE facility_usage SET used_units=used_units+1,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND facility_key=? AND window_start=? AND access_state='ACTIVE' AND used_units<limit_units").bind(userId,facilityKey,windowStart).run();
 if(!(changed.meta?.changes>0)){
  if(policy.auto_pause)await db.prepare("UPDATE facility_usage SET access_state='PAUSED',pause_reason='Usage limit reached. Wait for the next usage window or contact support.',updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND facility_key=? AND window_start=?").bind(userId,facilityKey,windowStart).run();
  return {allowed:false,configured:true,limit:Number(current.limit_units),used:Number(current.used_units)};
 }
 const after=Number(current.used_units)+1;
 if(policy.auto_pause&&after>=Number(current.limit_units))await db.prepare("UPDATE facility_usage SET access_state='PAUSED',pause_reason='Usage limit reached. Wait for the next usage window or contact support.',updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND facility_key=? AND window_start=?").bind(userId,facilityKey,windowStart).run();
 return {allowed:true,configured:true,limit:Number(current.limit_units),used:after};
}
function makeUsername(identity){const base=(identity.name||identity.email.split("@")[0]||"creator").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g,"").slice(0,12)||"creator";return base+"_"+crypto.randomUUID().replace(/-/g,"").slice(0,6);}
export async function firebaseUser(request,env){
 const auth=request.headers.get("Authorization")||"";
 if(!auth.startsWith("Bearer "))throw new Error("AUTH_REQUIRED");
 const token=auth.slice(7);
 if(!token||token.length>10000)throw new Error("INVALID_TOKEN");
 const project=env.FIREBASE_PROJECT_ID,apiKey=env.FIREBASE_API_KEY;
 if(!project||!apiKey)throw new Error("TOKEN_VERIFY_UNAVAILABLE");
 // Ask Firebase Authentication itself to validate the ID token. This avoids
 // relying on custom X.509 parsing or outbound certificate-cache behavior.
 let response;
 try{
  response=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key="+encodeURIComponent(apiKey),{
   method:"POST",
   headers:{"Content-Type":"application/json"},
   body:JSON.stringify({idToken:token}),
   signal:AbortSignal.timeout(8000)
  });
 }catch(e){throw new Error("TOKEN_VERIFY_UNAVAILABLE");}
 if(response.status===400||response.status===401)throw new Error("INVALID_TOKEN");
 if(!response.ok)throw new Error("TOKEN_VERIFY_UNAVAILABLE");
 let data;
 try{data=await response.json();}catch(e){throw new Error("TOKEN_VERIFY_UNAVAILABLE");}
 const account=Array.isArray(data.users)?data.users[0]:null;
 if(!account||!account.localId||account.disabled===true)throw new Error("INVALID_TOKEN");
 // The ID token must belong to this Firebase project; verify its audience too.
 try{
  const parts=token.split(".");
  if(parts.length!==3)throw new Error();
  const payload=JSON.parse(atob(parts[1].replace(/-/g,"+").replace(/_/g,"/")));
  if(payload.aud!==project||payload.iss!==`https://securetoken.google.com/${project}`||payload.sub!==account.localId)throw new Error();
 }catch(e){throw new Error("INVALID_TOKEN");}
 return {id:account.localId,email:(account.email||"").toLowerCase(),emailVerified:account.emailVerified===true,name:account.displayName||""};
}
async function extractSpki(der){
 // Locate the SubjectPublicKeyInfo sequence inside the X.509 certificate.
 const read=(pos)=>{const tag=der[pos++];let length=der[pos++];if(length&128){const count=length&127;length=0;for(let j=0;j<count;j++)length=length*256+der[pos++];}return {tag,start:pos-2,length,content:pos,end:pos+length};};
 const certificate=read(0);const tbs=read(certificate.content);let pos=tbs.content;
 let item=read(pos);if(item.tag===0xa0)pos=item.end;else pos=item.start;
 for(let n=0;n<5;n++){item=read(pos);pos=item.end;}
 const spki=read(pos);if(spki.tag!==0x30)throw new Error("TOKEN_VERIFY_UNAVAILABLE");
 return der.slice(spki.start,spki.end);
}

const dispatchApiRequest = (context) => onRequest(context);
export const onRequestGet = dispatchApiRequest;
export const onRequestPost = dispatchApiRequest;
export const onRequestPut = dispatchApiRequest;
export const onRequestPatch = dispatchApiRequest;
export const onRequestDelete = dispatchApiRequest;
export const onRequestOptions = dispatchApiRequest;
export const onRequestHead = dispatchApiRequest;

export async function onRequest(context){
 const {request,env}=context,url=new URL(request.url),route=url.pathname.replace(/^\/api(?:\/|$)/i,"").replace(/\/+$/,"").toLowerCase();
 if(request.method==="OPTIONS"){
  const origin=request.headers.get("Origin")||"";
  const allowedOrigins=String(env.ALLOWED_ORIGINS||"").split(",").map(value=>value.trim()).filter(Boolean);
  const headers=new Headers({"Allow":"GET, POST, PUT, PATCH, DELETE, OPTIONS","Access-Control-Allow-Methods":"GET, POST, PUT, PATCH, DELETE, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type, Accept","Access-Control-Max-Age":"86400","Vary":"Origin"});
  if(origin&&allowedOrigins.includes(origin))headers.set("Access-Control-Allow-Origin",origin);
  return new Response(null,{status:204,headers});
 }
 if(request.method==="GET"&&route==="youtube/latest"){
  const raw=url.searchParams.get("url")||"";
  let channelUrl;try{channelUrl=new URL(raw)}catch{return json({error:"Enter a valid YouTube channel URL."},400)}
  const host=channelUrl.hostname.toLowerCase();
  const channelPath=channelUrl.pathname.replace(/\/+$/,"");
  const validChannelPath=/^\/channel\/UC[a-zA-Z0-9_-]{20,}$/.test(channelPath)||/^\/@[A-Za-z0-9._-]{3,30}$/.test(channelPath)||/^\/(?:c|user)\/[A-Za-z0-9._-]{1,100}$/.test(channelPath);
  if(!["youtube.com","www.youtube.com","m.youtube.com"].includes(host)||channelUrl.protocol!=="https:"||channelUrl.port||channelUrl.username||channelUrl.password||channelUrl.search||channelUrl.hash||!validChannelPath)return json({error:"Enter a valid HTTPS YouTube channel URL (channel ID, @handle, /c/ or /user/ URL)."},400);
  let channelId=channelPath.match(/^\/channel\/(UC[a-zA-Z0-9_-]{20,})$/)?.[1]||null;
  if(!channelId){
   let page;
   try{page=await fetch(channelUrl.href,{headers:{"User-Agent":"Mozilla/5.0 (compatible; AirSnatcher/1.0)","Accept":"text/html"},redirect:"manual",signal:AbortSignal.timeout(10000)});}catch{return json({error:"YouTube channel lookup timed out. Please try again."},504);}
   if(!page.ok||page.status>=300&&page.status<400)return json({error:"YouTube could not open this channel URL without redirecting. Paste its /channel/UC… URL instead."},502);
   const html=await page.text();
   if(html.length>3000000)return json({error:"YouTube returned an unexpectedly large channel page. Paste its /channel/UC… URL instead."},502);
   channelId=html.match(/"channelId"\s*:\s*"(UC[a-zA-Z0-9_-]{20,})"/)?.[1]||html.match(/"externalId"\s*:\s*"(UC[a-zA-Z0-9_-]{20,})"/)?.[1]||html.match(/<meta itemprop="channelId" content="(UC[a-zA-Z0-9_-]{20,})"/)?.[1]||null;
  }
  if(!channelId)return json({error:"Could not identify this channel. Paste its full YouTube channel URL (/channel/UC…)."},422);
  const feed=await fetch("https://www.youtube.com/feeds/videos.xml?channel_id="+encodeURIComponent(channelId),{headers:{"User-Agent":"Mozilla/5.0 (compatible; AirSnatcher/1.0)","Accept":"application/atom+xml, application/xml, text/xml"}});
  if(!feed.ok)return json({error:"YouTube did not provide the channel feed. Please try again later."},502);
  const xml=await feed.text(),entry=xml.split("<entry>")[1]?.split("</entry>")[0];
  if(!entry)return json({error:"No public videos were found on this channel."},404);
  const titleRaw=entry.split("<title>")[1]?.split("</title>")[0]||"";
  const title=titleRaw.replace(/<!\[CDATA\[|\]\]>/g,"").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;/g,"'").trim();
  const videoId=entry.split("<yt:videoId>")[1]?.split("</yt:videoId>")[0]?.trim();
  const published=entry.split("<published>")[1]?.split("</published>")[0]?.trim()||null;
  if(!videoId||!title)return json({error:"YouTube's latest video feed was incomplete. Try again later."},502);
  return new Response(JSON.stringify({video:{title,url:"https://www.youtube.com/watch?v="+videoId,thumbnail:"https://i.ytimg.com/vi/"+videoId+"/hqdefault.jpg",published_at:published}}),{headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"public, max-age=60","X-Content-Type-Options":"nosniff"}});
 }
 if(request.method==="GET"&&route==="health"){
  if(!env.AIR_SNATCHER_DB)return json({ok:false,service:"air-snatcher-api",database:"unavailable"},503);
  try{
   await env.AIR_SNATCHER_DB.prepare("SELECT 1 AS ok").first();
   return json({ok:true,service:"air-snatcher-api",database:"connected"});
  }catch(e){return json({ok:false,service:"air-snatcher-api",database:"error"},503);}
 }
 if(request.method==="GET"&&route==="config"){
  const firebase={apiKey:env.FIREBASE_API_KEY,authDomain:env.FIREBASE_AUTH_DOMAIN,projectId:env.FIREBASE_PROJECT_ID,appId:env.FIREBASE_APP_ID,messagingSenderId:env.FIREBASE_MESSAGING_SENDER_ID,storageBucket:env.FIREBASE_STORAGE_BUCKET};
  if(!firebase.apiKey||!firebase.projectId||!firebase.authDomain||!firebase.appId)return json({error:"Firebase public configuration is incomplete."},503);
  return json({firebase});
 }
 if(request.method==="POST"&&/^public\/campaigns\/[a-f0-9-]{36}\/post-click$/i.test(route)){
  if(!env.AIR_SNATCHER_DB)return json({error:"Campaign service unavailable."},503);
  const db=env.AIR_SNATCHER_DB,id=route.split("/")[2];
  await ensureCampaignReferralSchema(db);
  const campaign=await db.prepare("SELECT id,post_url FROM campaigns WHERE id=? AND status='ACTIVE'").bind(id).first();
  if(!campaign||!campaign.post_url)return json({error:"This campaign has no active original post link."},404);
  const body=await request.json().catch(()=>null),visitor=String(body?.visitor_token||"");
  if(!/^[a-f0-9-]{36}$/i.test(visitor))return json({error:"Invalid visit token."},400);
  const rawSource=String(body?.source||"direct").toLowerCase();
  const source=["whatsapp","facebook","bluesky"].includes(rawSource)?rawSource:"direct";
  await db.prepare("INSERT OR IGNORE INTO campaign_post_clicks (campaign_id,visitor_token,source) VALUES (?,?,?)").bind(id,visitor,source).run();
  return json({tracked:true});
 }
  if(request.method==="POST"&&/^public\/campaigns\/[a-f0-9-]{36}\/report$/i.test(route)){
  if(!env.AIR_SNATCHER_DB)return json({error:"Campaign service unavailable."},503);
  const db=env.AIR_SNATCHER_DB,id=route.split("/")[2],body=await request.json().catch(()=>null);
  const visitor=String(body?.visitor_token||""),reason=String(body?.reason||"").toUpperCase(),details=String(body?.details||"").trim();
  if(!/^[a-f0-9-]{36}$/i.test(visitor))return json({error:"Invalid report session. Refresh the page and try again."},400);
  if(!["SCAM","MISLEADING","SPAM","COPYRIGHT","HARASSMENT","OTHER"].includes(reason))return json({error:"Choose a valid report reason."},400);
  if(details.length<10||details.length>1500)return json({error:"Please provide 10–1,500 characters of details."},400);
  const campaign=await db.prepare("SELECT id FROM campaigns WHERE id=? AND status='ACTIVE'").bind(id).first();
  if(!campaign)return json({error:"This campaign is no longer available for reporting."},404);
  await db.prepare("CREATE TABLE IF NOT EXISTS campaign_reports (id TEXT PRIMARY KEY,campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,visitor_token TEXT NOT NULL,reason TEXT NOT NULL,details TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','REVIEWING','ACTIONED','DISMISSED')),review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(campaign_id,visitor_token))").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_campaign_reports_status_created ON campaign_reports(status,created_at DESC)").run();
  const prior=await db.prepare("SELECT id FROM campaign_reports WHERE campaign_id=? AND visitor_token=?").bind(id,visitor).first();
  if(prior)return json({error:"You have already submitted a report for this campaign."},409);
  const recent=await db.prepare("SELECT COUNT(*) AS total FROM campaign_reports WHERE visitor_token=? AND created_at>=datetime('now','-1 day')").bind(visitor).first();
  if(Number(recent?.total||0)>=3)return json({error:"This browser session has reached the 3-report daily limit."},429);
  const reportId=crypto.randomUUID();
  await db.prepare("INSERT INTO campaign_reports (id,campaign_id,visitor_token,reason,details) VALUES (?,?,?,?,?)").bind(reportId,id,visitor,reason,details).run();
  return json({success:true,report_id:reportId},201);
 }
if(/^public\/campaigns\/[a-f0-9-]{36}$/i.test(route)&&(request.method==="GET"||request.method==="POST")){
  if(!env.AIR_SNATCHER_DB)return json({error:"Campaign service unavailable."},503);
  const db=env.AIR_SNATCHER_DB,id=route.split("/")[2];
  await ensureCampaignExtrasSchema(db);
  await ensureCampaignReferralSchema(db);
  const campaign=await db.prepare("SELECT id,name,objective,post_url,tier,channels_json,status,start_date,end_date,created_at FROM campaigns WHERE id=? AND status='ACTIVE'").bind(id).first();
  if(!campaign)return json({error:"This campaign is not currently public."},404);
  if(request.method==="POST"){
   const body=await request.json().catch(()=>null);
   const visitor=String(body?.visitor_token||"");
   if(!/^[a-f0-9-]{36}$/i.test(visitor))return json({error:"Invalid visit token."},400);
   const rawSource=String(body?.source||"direct").toLowerCase();
    const source=["whatsapp","facebook"].includes(rawSource)?rawSource:"direct";
   await db.prepare("INSERT OR IGNORE INTO campaign_referral_clicks (campaign_id,visitor_token,source) VALUES (?,?,?)").bind(id,visitor,source).run();
   return json({tracked:true});
  }
  let channels=[];try{channels=JSON.parse(campaign.channels_json||"[]")}catch{}
  return json({campaign:{id:campaign.id,name:campaign.name,objective:campaign.objective,post_url:campaign.post_url,tier:campaign.tier||"FREE",channels,status:campaign.status,start_date:campaign.start_date,end_date:campaign.end_date,created_at:campaign.created_at}});
 }
 if(request.method==="GET"&&route==="active-theme"){
  if(!env.AIR_SNATCHER_DB)return json({festival:"default",styleId:null,enabled:false,themeKey:null});
  const db=env.AIR_SNATCHER_DB;
  await db.prepare("CREATE TABLE IF NOT EXISTS site_theme_schedules (id TEXT PRIMARY KEY,festival TEXT NOT NULL,style_id INTEGER NOT NULL CHECK(style_id BETWEEN 1 AND 10),enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),start_date TEXT NOT NULL,end_date TEXT NOT NULL,updated_by TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_site_theme_schedules_active_dates ON site_theme_schedules(enabled,start_date,end_date)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS platform_theme_settings (id INTEGER PRIMARY KEY CHECK(id=1),active_theme_key TEXT NOT NULL DEFAULT 'AUTO',updated_by TEXT,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS site_theme_migrations (migration_key TEXT PRIMARY KEY,applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  const legacyMigration=await db.prepare("SELECT migration_key FROM site_theme_migrations WHERE migration_key='legacy-platform-seasonal-v1'").first();
  if(!legacyMigration){
   try{await db.prepare("INSERT OR IGNORE INTO site_theme_schedules(id,festival,style_id,enabled,start_date,end_date,updated_by,created_at) SELECT id,CASE theme_key WHEN 'SANTA' THEN 'CHRISTMAS' WHEN 'KITE' THEN 'KITE_FESTIVAL' ELSE substr(theme_key,1,length(theme_key)-3) END,CASE WHEN theme_key IN ('SANTA','KITE','HOLI','DIWALI','EID','NEW_YEAR') THEN 1 ELSE CAST(substr(theme_key,-2) AS INTEGER) END,enabled,start_date,end_date,updated_by,created_at FROM platform_seasonal_theme_schedules").run()}catch(e){if(!/no such table/i.test(e.message||""))throw e;}
   await db.prepare("INSERT OR IGNORE INTO site_theme_migrations(migration_key) VALUES ('legacy-platform-seasonal-v1')").run();
  }
  await db.prepare("INSERT OR IGNORE INTO platform_theme_settings(id,active_theme_key) VALUES (1,'AUTO')").run();
  const setting=await db.prepare("SELECT active_theme_key FROM platform_theme_settings WHERE id=1").first();
  const override=String(setting?.active_theme_key||"AUTO");
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const today=parts.find(x=>x.type==="year").value+"-"+parts.find(x=>x.type==="month").value+"-"+parts.find(x=>x.type==="day").value;
  const normalizeDate=value=>{
   const raw=String(value||"").trim();
   let match=raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
   if(match){const year=Number(match[1]),month=Number(match[2]),day=Number(match[3]),date=new Date(Date.UTC(year,month-1,day));return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day?year+"-"+String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0"):"";}
   match=raw.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
   if(match){const day=Number(match[1]),month=Number(match[2]),year=Number(match[3]),date=new Date(Date.UTC(year,month-1,day));return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day?year+"-"+String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0"):"";}
   return "";
  };
  let active=null;
  if(override!=="AUTO"&&override!=="LUXURY_SILVER"){
   const m=override.match(/^([A-Z_]+)_(0[1-9]|10)$/);if(m)active={festival:m[1],style_id:Number(m[2]),enabled:1};
  }else if(override==="AUTO"){
   const schedules=await db.prepare("SELECT festival,style_id,enabled,start_date,end_date,created_at FROM site_theme_schedules WHERE enabled=1 ORDER BY created_at DESC").all();
   active=(schedules.results||[]).map(row=>({...row,start_normalized:normalizeDate(row.start_date),end_normalized:normalizeDate(row.end_date)}))
    .filter(row=>row.start_normalized&&row.end_normalized&&row.start_normalized<=row.end_normalized&&row.start_normalized<=today&&row.end_normalized>=today)
    .sort((a,b)=>b.start_normalized.localeCompare(a.start_normalized)||String(b.created_at||"").localeCompare(String(a.created_at||"")))[0]||null;
  }
  if(!active)return json({festival:"default",styleId:null,enabled:false,themeKey:null,today,dateFormat:"YYYY-MM-DD or DD-MM-YYYY"});
  const festival=String(active.festival||"").toUpperCase(),styleId=Number(active.style_id)||1;
  return json({festival,styleId,enabled:Number(active.enabled)===1,themeKey:festival+"_"+String(styleId).padStart(2,"0"),today});
 }
 if(request.method==="GET"&&route==="seasonal-theme"){
 if(!env.AIR_SNATCHER_DB)return json({error:"Theme settings are temporarily unavailable."},503);
 const db=env.AIR_SNATCHER_DB;
 await db.prepare("CREATE TABLE IF NOT EXISTS platform_seasonal_theme_schedules (id TEXT PRIMARY KEY,theme_key TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,start_date TEXT NOT NULL,end_date TEXT NOT NULL,updated_by TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS platform_theme_settings (id INTEGER PRIMARY KEY CHECK(id=1),active_theme_key TEXT NOT NULL DEFAULT 'AUTO',updated_by TEXT,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("INSERT OR IGNORE INTO platform_theme_settings(id,active_theme_key) VALUES (1,'AUTO')").run();
 const [schedules,setting]=await Promise.all([
  db.prepare("SELECT theme_key,enabled,start_date,end_date FROM platform_seasonal_theme_schedules ORDER BY start_date ASC,created_at ASC").all(),
  db.prepare("SELECT active_theme_key,updated_at FROM platform_theme_settings WHERE id=1").first()
 ]);
 return json({schedules:schedules.results||[],active_theme_key:setting?.active_theme_key||"AUTO",updated_at:setting?.updated_at||null});
 }
 
 if(!["me","brand-portfolio","bootstrap","campaigns","activity","profile","usage","notifications","notifications/read","notification-preferences","account-closure","primary-admin/account-closure-requests","account/export","campaign-report","support-tickets","primary-admin/support-tickets","primary-admin/bootstrap","primary-admin/usage","primary-admin/seasonal-theme","primary-admin/usage-policy","primary-admin/network","primary-admin/plans","primary-admin/plan","primary-admin/user-plan-limits","primary-admin/users","primary-admin/expired-memberships","primary-admin/user-details","primary-admin/user-status","primary-admin/entitlement","primary-admin/audit","primary-admin/team","primary-admin/campaigns","primary-admin/campaign-report","primary-admin/campaign-reports","primary-admin/campaign-analytics","primary-admin/announcements","primary-admin/scheduled-posts","primary-admin/post-approvals","primary-admin/membership-enquiries","primary-admin/membership-receipt","primary-admin/request-inbox","admin/theme-schedule","admin/manual-coins","primary-admin/manual-coins","primary-admin/payment-settings","membership-enquiries","membership-payment-settings","primary-admin/global-membership-catalog","primary-admin/global-membership-requests","primary-admin/membership-payment-receipt","membership/global-catalog","membership/payment-requests","rewards/wallet"].includes(route)&&!/^campaigns\/[a-f0-9-]+(?:\/(?:tasks(?:\/[a-f0-9-]+)?|duplicate))?$/.test(route))return json({error:"API route not found.",route,method:request.method},404);
 try{
  if(!env.AIR_SNATCHER_DB)return json({error:"Cloudflare D1 database binding AIR_SNATCHER_DB is not configured."},503);
  const identity=await firebaseUser(request,env),db=env.AIR_SNATCHER_DB;
  // Keep the core dashboard identity request independent of unrelated D1 migrations.
  if(route==="rewards/wallet"&&request.method==="GET"){
   await ensureUserCompatibilitySchema(db);
   await db.prepare("INSERT OR IGNORE INTO users (id,email,password_hash,display_name,role,status) VALUES (?,?, 'FIREBASE_AUTH',?,'USER','ACTIVE')").bind(identity.id,identity.email,identity.name).run();
   const account=await db.prepare("SELECT id,status FROM users WHERE id=?").bind(identity.id).first();
   if(!account)return json({error:"Account profile could not be created."},403);
   if(account.status!=="ACTIVE")return json({error:"This account is currently suspended."},403);
   if(!identity.emailVerified)return json({error:"Please verify your email address before accessing Air Snatcher.",code:"EMAIL_VERIFICATION_REQUIRED"},403);
   await db.prepare("CREATE TABLE IF NOT EXISTS coin_wallets (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0),held_balance INTEGER NOT NULL DEFAULT 0 CHECK(held_balance>=0),total_earned INTEGER NOT NULL DEFAULT 0,total_spent INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("INSERT OR IGNORE INTO coin_wallets(user_id,balance) VALUES (?,0)").bind(account.id).run();
   const wallet=await db.prepare("SELECT balance,held_balance,total_earned,total_spent,updated_at FROM coin_wallets WHERE user_id=?").bind(account.id).first();
   return json({wallet:wallet||{balance:0,held_balance:0,total_earned:0,total_spent:0}});
  }
  if(route==="me"&&request.method==="GET"){
   await ensureUserCompatibilitySchema(db);
   await db.prepare("CREATE TABLE IF NOT EXISTS primary_admins (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,email TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'ACTIVE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS staff_role_assignments (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,role TEXT NOT NULL,permissions_json TEXT NOT NULL DEFAULT '[]',status TEXT NOT NULL DEFAULT 'ACTIVE',created_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("INSERT OR IGNORE INTO users (id,email,password_hash,display_name,role,status) VALUES (?,?, 'FIREBASE_AUTH',?,'USER','ACTIVE')").bind(identity.id,identity.email,identity.name).run();
   const user=await db.prepare("SELECT id,email,display_name,role,status,created_at FROM users WHERE id=?").bind(identity.id).first();
   if(!user)return json({error:"Account profile could not be created. Please contact support."},403);
   if(user.status!=="ACTIVE")return json({error:"This account is currently suspended."},403);
   if(!identity.emailVerified)return json({error:"Please verify your email address before accessing Air Snatcher. Check your inbox for the verification link.",code:"EMAIL_VERIFICATION_REQUIRED"},403);
   if(identity.email&&identity.email!==user.email)await db.prepare("UPDATE users SET email=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(identity.email,user.id).run();
   const ownerEmails=[env.SUPER_ADMIN_EMAIL,env.OWNER_EMAIL,"cursedrops@gmail.com"].map(v=>String(v||"").trim().toLowerCase()).filter(Boolean);
   if(ownerEmails.includes(String(identity.email||"").trim().toLowerCase()))await db.prepare("INSERT INTO primary_admins (user_id,email,status,updated_at) VALUES (?,?,'ACTIVE',CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,status='ACTIVE',updated_at=CURRENT_TIMESTAMP").bind(user.id,identity.email).run();
   const [owner,staff]=await Promise.all([
    db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(user.id).first(),
    db.prepare("SELECT role,permissions_json,status FROM staff_role_assignments WHERE user_id=?").bind(user.id).first()
   ]);
   const primaryOwner=!!owner||String(user.role||"").trim().toUpperCase()==="PRIMARY_SUPER_ADMIN"||(String(staff?.role||"").trim().toUpperCase()==="PRIMARY_SUPER_ADMIN"&&String(staff?.status||"").trim().toUpperCase()==="ACTIVE");return json({user:{...user,is_owner:primaryOwner,is_primary_super_admin:primaryOwner,staff_role:staff?.role||null,staff_status:staff?.status||null,staff_permissions:staff?.status==="ACTIVE"?JSON.parse(staff.permissions_json||"[]"):[]}});
  }
  await ensureUserCompatibilitySchema(db);
  try{await db.prepare("ALTER TABLE users ADD COLUMN plan_expires_at TEXT").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
  await ensureUsageProtectionSchema(db);
  await ensureCampaignExtrasSchema(db);
  if(["membership-enquiries","membership-payment-settings","primary-admin/membership-enquiries","primary-admin/membership-receipt","primary-admin/entitlement","primary-admin/payment-settings"].includes(route)){await ensureMembershipEnquirySchema(db);await ensureMembershipBillingSchema(db);await ensureVipMembershipSchema(db);}
  if(route==="bootstrap"||route==="profile")await ensureProfileSchema(db);
  // Provision a D1 profile for every verified Firebase session, including
  // users who sign in before the signup bootstrap request has completed.
  await db.prepare("INSERT OR IGNORE INTO users (id,email,password_hash,display_name,role,status) VALUES (?,?, 'FIREBASE_AUTH',?,'USER','ACTIVE')").bind(identity.id,identity.email,identity.name).run();
  const user=await db.prepare("SELECT id,email,display_name,role,status,plan_key,created_at FROM users WHERE id=?").bind(identity.id).first();
  if(!user)return json({error:"Account profile could not be created. Please contact support."},403);
  const activeEntitlement=await db.prepare("SELECT status,expires_at FROM user_entitlements WHERE user_id=? AND status='ACTIVE'").bind(user.id).first();
  if(activeEntitlement?.expires_at&&Date.parse(activeEntitlement.expires_at)<=Date.now()){
   await db.prepare("UPDATE user_entitlements SET status='EXPIRED',updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND status='ACTIVE'").bind(user.id).run();
   await db.prepare("UPDATE users SET plan_key='FREE',plan_tier='FREE',plan_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(user.id).run();
   user.plan_key="FREE";
  }
  if(!identity.emailVerified && route!=="bootstrap")return json({error:"Please verify your email address before accessing Air Snatcher. Check your inbox for the verification link.",code:"EMAIL_VERIFICATION_REQUIRED"},403);
  if(identity.emailVerified&&identity.email&&identity.email!==user.email){
   try{
    const previousEmail=user.email;
    const statements=[
     db.prepare("UPDATE users SET email=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(identity.email,user.id),
     db.prepare("UPDATE primary_admins SET email=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND status='ACTIVE'").bind(identity.email,user.id),
     db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"ACCOUNT_EMAIL_CHANGED","USER_ACCOUNT",user.id,JSON.stringify({previous_email:previousEmail,new_email:identity.email,verified_by:"FIREBASE"}))
    ];
    const results=await db.batch(statements);
    const ownerEmailUpdate=results?.[1];
    if(!(results?.[0]?.meta?.changes>0))throw new Error("Account email record could not be synchronized.");
    if(results?.[2]?.meta?.changes===0)throw new Error("Email change audit event could not be recorded.");
    user.email=identity.email;
   }catch(e){if(/unique/i.test(e.message||""))return json({error:"This verified email address is already linked to another account. Contact support."},409);throw e;}
  }
  if(user.status!=="ACTIVE")return json({error:"This account is currently suspended."},403);
  // The verified configured Primary Owner is authoritative even if an older D1
  // primary_admins row is missing or has a stale status.
  const configuredOwnerEmails=[env.SUPER_ADMIN_EMAIL,env.OWNER_EMAIL,"cursedrops@gmail.com"].map(value=>String(value||"").trim().toLowerCase()).filter(Boolean);
  const configuredPrimaryOwner=(!!identity.emailVerified&&configuredOwnerEmails.includes(String(identity.email||"").trim().toLowerCase()))||String(user.role||"").trim().toUpperCase()==="PRIMARY_SUPER_ADMIN";
  if(configuredPrimaryOwner){
   await db.prepare("INSERT INTO primary_admins (user_id,email,status,updated_at) VALUES (?,?,'ACTIVE',CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,status='ACTIVE',updated_at=CURRENT_TIMESTAMP").bind(user.id,identity.email).run();
  }
  if(user.role==="USER"&&!["bootstrap","me","rewards/wallet","primary-admin/bootstrap"].includes(route)){
   const ownerGate=await db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(user.id).first();
   const staffGate=await db.prepare("SELECT user_id FROM staff_role_assignments WHERE user_id=? AND status='ACTIVE'").bind(user.id).first();
   if(!ownerGate&&!staffGate){
    await db.prepare("CREATE TABLE IF NOT EXISTS social_policy_acceptances (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,policy_version TEXT NOT NULL,accepted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS social_accounts (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,provider TEXT NOT NULL,provider_user_id TEXT NOT NULL,username TEXT NOT NULL DEFAULT '',display_name TEXT NOT NULL DEFAULT '',profile_url TEXT NOT NULL DEFAULT '',connected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(provider,provider_user_id),UNIQUE(user_id,provider,provider_user_id))").run();
    await ensureSocialAccountsCompatibility(db);
    const accepted=await db.prepare("SELECT user_id FROM social_policy_acceptances WHERE user_id=?").bind(user.id).first();
    if(!accepted)return json({error:"Accept the Air Snatcher policy before using the User workspace.",code:"POLICY_ACCEPTANCE_REQUIRED"},403);
   }
  }
  if(route==="primary-admin/bootstrap"&&request.method==="POST"){
   const configuredEmail=String(env.SUPER_ADMIN_EMAIL||env.OWNER_EMAIL||"").trim().toLowerCase();
   const suppliedSecret=request.headers.get("X-Owner-Bootstrap-Secret")||"";
   const existingOwner=await db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? LIMIT 1").bind(user.id).first();
   if(!env.OWNER_BOOTSTRAP_SECRET||(!configuredEmail&&!existingOwner))return json({error:"Initial owner bootstrap is not configured. Set OWNER_EMAIL and OWNER_BOOTSTRAP_SECRET in Cloudflare."},503);
   if(!identity.emailVerified||suppliedSecret!==env.OWNER_BOOTSTRAP_SECRET||(!existingOwner&&identity.email!==configuredEmail))return json({error:"Owner verification failed."},403);
   const ownerUpdate=await db.prepare("UPDATE primary_admins SET email=?,status='ACTIVE',updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(identity.email,user.id).run();
   if(!(ownerUpdate.meta?.changes>0))await db.prepare("INSERT INTO primary_admins (user_id,email,status,updated_at) VALUES (?,?,'ACTIVE',CURRENT_TIMESTAMP)").bind(user.id,identity.email).run();
   return json({success:true,primary_admin:{email:identity.email,status:"ACTIVE"}});
  }
  if(route==="me"&&request.method==="GET"){const owner=await db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(user.id).first();const staff=await db.prepare("SELECT role,permissions_json,status FROM staff_role_assignments WHERE user_id=?").bind(user.id).first();const primaryOwner=!!owner||String(user.role||"").trim().toUpperCase()==="PRIMARY_SUPER_ADMIN"||(String(staff?.role||"").trim().toUpperCase()==="PRIMARY_SUPER_ADMIN"&&String(staff?.status||"").trim().toUpperCase()==="ACTIVE");return json({user:{...user,is_owner:primaryOwner,is_primary_super_admin:primaryOwner,staff_role:staff?.role||null,staff_status:staff?.status||null,staff_permissions:staff?.status==='ACTIVE'?JSON.parse(staff.permissions_json||'[]'):[]}});}
  if(route==="rewards/wallet"&&request.method==="GET"){
   await db.prepare("CREATE TABLE IF NOT EXISTS coin_wallets (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0),held_balance INTEGER NOT NULL DEFAULT 0 CHECK(held_balance>=0),total_earned INTEGER NOT NULL DEFAULT 0,total_spent INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("INSERT OR IGNORE INTO coin_wallets(user_id,balance) VALUES (?,0)").bind(user.id).run();
   const wallet=await db.prepare("SELECT balance,held_balance,total_earned,total_spent,updated_at FROM coin_wallets WHERE user_id=?").bind(user.id).first();
   return json({wallet:wallet||{balance:0,held_balance:0,total_earned:0,total_spent:0}});
  }
  // Staff identities use the dedicated staff workspace, never standard user workspace APIs.
  if(!route.startsWith("primary-admin/")){const staffOnly=await db.prepare("SELECT user_id,status FROM staff_role_assignments WHERE user_id=?").bind(user.id).first();if(staffOnly)return json({error:staffOnly.status==="ACTIVE"?"Staff accounts must use the staff workspace. User workspace access is separate.":"This staff account is suspended. Contact the Primary Owner."},403);}
  if(route==="membership-payment-settings"&&request.method==="GET"){
   const settings=await db.prepare("SELECT upi_id,upi_qr_url,account_holder_name,bank_name,account_number,ifsc_code,swift_code FROM vip_payment_settings WHERE id=1").first();
   return json({settings:settings||{}});
  }
  if(route==="membership-enquiries"&&request.method==="GET"){
   const [requestRow,entitlement]=await Promise.all([
    db.prepare("SELECT id,plan_key,plan_name,amount,currency,payment_method,utr_number,billing_period,status,review_note,created_at,updated_at FROM membership_requests WHERE user_id=?").bind(user.id).first(),
    db.prepare("SELECT e.plan_key,e.status,e.starts_at,e.expires_at,p.display_name,p.limits_json FROM user_entitlements e LEFT JOIN plan_catalog p ON p.plan_key=e.plan_key WHERE e.user_id=? AND e.status='ACTIVE' AND e.starts_at<=CURRENT_TIMESTAMP AND (e.expires_at IS NULL OR datetime(e.expires_at)>CURRENT_TIMESTAMP)").bind(user.id).first()
   ]);
   const attempts=requestRow?(await db.prepare("SELECT id,attempt_no,plan_key,plan_name,amount,currency,payment_method,reference,receipt_mime,receipt_size,status,review_note,created_at FROM membership_payment_attempts WHERE request_id=? ORDER BY attempt_no DESC LIMIT 20").bind(requestRow.id).all()).results||[]:[];
   return json({request:requestRow?{...requestRow,attempts}:null,active_plan:entitlement||null});
  }
  if(route==="membership-enquiries"&&request.method==="POST"){
   if(user.role!=="USER")return json({error:"Premium membership checkout is available to standard User workspaces (Brand and Creator accounts)."},403);
   const body=await request.json().catch(()=>null),planKey=String(body?.plan_key||"").trim().toUpperCase();
   const plans={PREMIUM:{name:"Growth · Premium",amount:5499,billing_period:"MONTHLY",methods:["UPI_QR","UPI_ID","NEFT_IMPS"]},PREMIUM_PLUS:{name:"Advanced · Premium Plus",amount:25799,billing_period:"MONTHLY",methods:["UPI_QR","UPI_ID","NEFT_IMPS"]},ULTIMATE_PREMIUM:{name:"Pro · Ultimate Premium",amount:139999,billing_period:"YEARLY",methods:["BANK_TRANSFER"]},ULTRA_ULTIMATE_PREMIUM:{name:"Elite · Ultra Ultimate Premium",amount:349999,billing_period:"YEARLY",methods:["BANK_TRANSFER"]},PREMIUM_PLUS_PLUS:{name:"Signature · Premium Plus Plus",amount:70000000,billing_period:"YEARLY",methods:["OFFICIAL_WIRE_OWNER"]}};
   const plan=plans[planKey];if(!plan)return json({error:"Choose a valid paid membership plan."},400);
   const paymentMethod=String(body?.payment_method||"").trim().toUpperCase(),reference=String(body?.payment_reference||"").trim(),receiptData=String(body?.receipt_data||"");
   if(!plan.methods.includes(paymentMethod))return json({error:"This payment method is not permitted for the selected membership tier."},400);
   if(["PREMIUM","PREMIUM_PLUS"].includes(planKey)&&! /^[0-9]{12}$/.test(reference))return json({error:"Enter the 12-digit UTR for this payment."},400);
   if(["ULTIMATE_PREMIUM","ULTRA_ULTIMATE_PREMIUM"].includes(planKey)&&!/^[A-Za-z0-9]{12,22}$/.test(reference))return json({error:"Enter a valid 12–22 character bank / RTGS reference."},400);
   if(planKey==="PREMIUM_PLUS_PLUS"&&reference&&!/^[A-Za-z0-9]{12,22}$/.test(reference))return json({error:"If supplied, the wire reference must contain 12–22 letters or numbers."},400);
   let receiptMime=null,receiptSize=0;
   if(receiptData){
    const comma=receiptData.indexOf(","),header=comma>0?receiptData.slice(0,comma):"",payload=comma>0?receiptData.slice(comma+1):"";
    const mime=header==="data:image/jpeg;base64"?"image/jpeg":header==="data:image/png;base64"?"image/png":header==="data:image/webp;base64"?"image/webp":"";
    if(!mime||payload.length>960000||!/^[A-Za-z0-9+/]+={0,2}$/.test(payload))return json({error:"Upload a JPEG, PNG or WebP receipt image up to 700 KB."},400);
    receiptMime=mime;receiptSize=Math.floor(payload.length*3/4);
   }
   if(paymentMethod!=="OFFICIAL_WIRE_OWNER"&&!receiptData)return json({error:"Upload your payment receipt screenshot to submit this payment for verification."},400);
   const settings=await db.prepare("SELECT upi_id,upi_qr_url,account_holder_name,bank_name,account_number,ifsc_code,swift_code FROM vip_payment_settings WHERE id=1").first();
   if(paymentMethod==="UPI_ID"&&!String(settings?.upi_id||"").trim())return json({error:"UPI ID is not configured yet. Please contact the Primary Owner."},409);
   if(paymentMethod==="UPI_QR"&&!String(settings?.upi_qr_url||"").trim())return json({error:"UPI QR image is not configured yet. Please choose UPI ID or contact the Primary Owner."},409);
   if(["NEFT_IMPS","BANK_TRANSFER","OFFICIAL_WIRE_OWNER"].includes(paymentMethod)&&(!settings?.account_holder_name||!settings?.bank_name||!settings?.account_number||!settings?.ifsc_code||!settings?.swift_code))return json({error:"Bank receiving details are incomplete. Please contact the Primary Owner before paying."},409);
   const existing=await db.prepare("SELECT id,status FROM membership_requests WHERE user_id=?").bind(user.id).first();
   if(reference){
    const duplicate=await db.prepare("SELECT id,user_id FROM membership_payment_attempts WHERE reference=? LIMIT 1").bind(reference).first();
    if(duplicate)return json({error:"This UTR / bank reference has already been submitted. Check the reference or contact the Primary Owner."},409);
   }
   const id=existing?.id||crypto.randomUUID();
   if(existing){
    if(existing.status==="approved")return json({error:"This account already has an approved premium request. Contact the Primary Owner for renewal."},409);
    const latest=await db.prepare("SELECT receipt_data FROM membership_payment_attempts WHERE request_id=? ORDER BY attempt_no DESC LIMIT 1").bind(id).first();
    if(existing.status==="pending"&&(latest?.receipt_data||!receiptData))return json({error:"A payment request is already pending. Wait for Owner review, or upload proof if your pending request has no receipt."},409);
    await db.prepare("UPDATE membership_requests SET user_email=?,plan_key=?,plan_name=?,amount=?,currency='INR',payment_method=?,utr_number=?,billing_period=?,status='pending',review_note='',reviewed_by=NULL,reviewed_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(user.email,planKey,plan.name,plan.amount,paymentMethod,reference,plan.billing_period,id).run();
   }else{
    await db.prepare("INSERT OR IGNORE INTO membership_enquiry_user_locks(user_id) VALUES (?)").bind(user.id).run();
    await db.prepare("INSERT INTO membership_requests(id,user_id,user_email,plan_key,plan_name,amount,currency,payment_method,utr_number,billing_period,status) VALUES (?,?,?,?,?,?,'INR',?,?,?,'pending')").bind(id,user.id,user.email,planKey,plan.name,plan.amount,paymentMethod,reference,plan.billing_period).run();
   }
   const attempt=await db.prepare("SELECT COALESCE(MAX(attempt_no),0)+1 AS next FROM membership_payment_attempts WHERE request_id=?").bind(id).first();
   await db.prepare("INSERT INTO membership_payment_attempts(id,request_id,user_id,attempt_no,plan_key,plan_name,amount,currency,payment_method,reference,receipt_mime,receipt_size,receipt_data) VALUES (?,?,?,?,?,?,?,'INR',?,?,?,?,?)").bind(crypto.randomUUID(),id,user.id,Number(attempt?.next||1),planKey,plan.name,plan.amount,paymentMethod,reference,receiptMime,receiptSize,receiptData||null).run();
   await db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"VIP_MEMBERSHIP_PAYMENT_SUBMITTED","MEMBERSHIP_REQUEST",id,JSON.stringify({plan_key:planKey,amount:plan.amount,payment_method:paymentMethod,has_reference:!!reference,has_receipt:!!receiptData,attempt_no:Number(attempt?.next||1)})).run();
   return json({success:true,request:{id,plan_key:planKey,plan_name:plan.name,amount:plan.amount,currency:"INR",payment_method:paymentMethod,utr_number:reference,status:"pending",has_receipt:!!receiptData}},existing?200:201);
  }
  if(route==="account-closure"){
   if(user.role!=="USER")return json({error:"Account closure requests are available to standard User accounts only."},403);
   await db.prepare("CREATE TABLE IF NOT EXISTS account_closure_requests (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),reason TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','DECLINED','CANCELLED')),review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS idx_account_closure_status_created ON account_closure_requests(status,created_at DESC)").run();
   await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_account_closure_one_pending_user ON account_closure_requests(user_id) WHERE status='PENDING'").run();
   if(request.method==="GET"){const rows=await db.prepare("SELECT id,reason,status,review_note,reviewed_at,created_at,updated_at FROM account_closure_requests WHERE user_id=? ORDER BY created_at DESC LIMIT 20").bind(user.id).all();return json({requests:rows.results||[]})}
   if(request.method==="POST"){const body=await request.json().catch(()=>null);if(!body||body.confirmation!=="CLOSE MY ACCOUNT")return json({error:"Type CLOSE MY ACCOUNT to confirm this request."},400);const reason=String(body.reason||"").trim();if(reason.length>1000)return json({error:"Reason must be 1,000 characters or fewer."},400);const pending=await db.prepare("SELECT id FROM account_closure_requests WHERE user_id=? AND status='PENDING'").bind(user.id).first();if(pending)return json({error:"You already have a pending account closure request."},409);const id=crypto.randomUUID();const created=await db.prepare("INSERT OR IGNORE INTO account_closure_requests (id,user_id,reason) VALUES (?,?,?)").bind(id,user.id,reason).run();if(!(created.meta?.changes>0))return json({error:"You already have a pending account closure request. Refresh the request history."},409);await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"ACCOUNT_CLOSURE_REQUESTED","USER_ACCOUNT",user.id,JSON.stringify({request_id:id})).run();return json({success:true,request_id:id,status:"PENDING"},201)}
   if(request.method==="DELETE"){const body=await request.json().catch(()=>null),id=String(body?.request_id||"");if(!id)return json({error:"Choose a valid pending request."},400);const result=await db.prepare("UPDATE account_closure_requests SET status='CANCELLED',updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND status='PENDING'").bind(id,user.id).run();if(!result.meta?.changes)return json({error:"Only your own pending request can be cancelled."},409);await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"ACCOUNT_CLOSURE_CANCELLED","USER_ACCOUNT",user.id,JSON.stringify({request_id:id})).run();return json({success:true,status:"CANCELLED"})}
   return json({error:"Method not allowed."},405);
  }
  if(route==="account/export"&&request.method==="GET"){
   if(user.role!=="USER")return json({error:"Personal data export is available from a standard User account only."},403);
   const tableExists=async name=>!!(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").bind(name).first());
   const tableColumns=async name=>{const info=await db.prepare("PRAGMA table_info("+name+")").all();return new Set((info.results||[]).map(row=>row.name))};
   const query=async(name,sql,binds=[])=>await tableExists(name)?(await db.prepare(sql).bind(...binds).all()).results||[]:[];
   const [campaigns,socialAccounts,publishHistory,wallet,coinTransactions,rewardSubmissions,creatorProfile,collaborations,collaborationMessages,notifications,supportTickets,supportTicketMessages,accountClosureRequests,notificationPreferences,publishingSchedules,policyAcceptance,membershipEnquiries,membershipPayments,accountActivity]=await Promise.all([
    query("campaigns","SELECT id,name,objective,channels_json,post_url,tier,status,start_date,end_date,created_at,updated_at FROM campaigns WHERE owner_id=? ORDER BY created_at DESC",[user.id]),
    query("social_accounts","SELECT id,provider,provider_user_id,username,display_name,profile_url,connected_at,updated_at FROM social_accounts WHERE user_id=? ORDER BY connected_at DESC",[user.id]),
    (async()=>{if(!await tableExists("social_publish_history"))return[];const cols=await tableColumns("social_publish_history"),message=cols.has("message")?"message":"'' AS message";return(await db.prepare("SELECT id,campaign_id,provider,account_id,account_name,published,post_url,error,http_status,created_at,"+message+" FROM social_publish_history WHERE user_id=? ORDER BY created_at DESC LIMIT 2000").bind(user.id).all()).results||[]})(),
    (async()=>{if(!await tableExists("coin_wallets"))return null;return await db.prepare("SELECT balance,held_balance,total_earned,total_spent,updated_at FROM coin_wallets WHERE user_id=?").bind(user.id).first()})(),
    query("coin_transactions","SELECT id,transaction_type,amount,balance_after,reference_id,description,created_at FROM coin_transactions WHERE user_id=? ORDER BY created_at DESC LIMIT 5000",[user.id]),
    (async()=>{if(!await tableExists("reward_submissions"))return[];const cols=await tableColumns("reward_submissions"),fields=["id","task_id","status","started_at","ready_at","submitted_at","reviewed_at","review_reason","reward_coins","escrow_status","proof_url","proof_note","created_at","updated_at"].filter(k=>cols.has(k));return(await db.prepare("SELECT "+fields.join(",")+" FROM reward_submissions WHERE user_id=? ORDER BY created_at DESC LIMIT 2000").bind(user.id).all()).results||[]})(),
    (async()=>{if(!await tableExists("creator_profiles"))return null;const cols=await tableColumns("creator_profiles"),social=cols.has("show_social_accounts")?"show_social_accounts":"1 AS show_social_accounts";return await db.prepare("SELECT headline,bio,niche,portfolio_url,website_url,public_enabled,leaderboard_opt_in,"+social+",verification_status,updated_at FROM creator_profiles WHERE user_id=?").bind(user.id).first()})(),
    (async()=>{if(!await tableExists("creator_collaboration_requests"))return[];return(await db.prepare("SELECT id,sender_id,recipient_id,title,message,status,created_at,updated_at FROM creator_collaboration_requests WHERE sender_id=? OR recipient_id=? ORDER BY created_at DESC LIMIT 1000").bind(user.id,user.id).all()).results||[]})(),
    (async()=>{if(!await tableExists("creator_collaboration_messages"))return[];return(await db.prepare("SELECT m.id,m.collaboration_id,m.sender_id,m.message,m.created_at FROM creator_collaboration_messages m JOIN creator_collaboration_requests c ON c.id=m.collaboration_id WHERE c.sender_id=? OR c.recipient_id=? ORDER BY m.created_at DESC LIMIT 5000").bind(user.id,user.id).all()).results||[]})(),
    query("platform_notifications","SELECT id,announcement_id,title,message,category,created_at,read_at FROM platform_notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 2000",[user.id]),
    query("support_tickets","SELECT id,subject,category,status,message,owner_reply,replied_at,created_at,updated_at FROM support_tickets WHERE user_id=? ORDER BY created_at DESC LIMIT 1000",[user.id]),
     (async()=>{if(!await tableExists("support_ticket_messages"))return[];return(await db.prepare("SELECT m.id,m.ticket_id,m.sender_role,m.sender_id,m.message,m.created_at FROM support_ticket_messages m INNER JOIN support_tickets t ON t.id=m.ticket_id WHERE t.user_id=? ORDER BY m.created_at,m.rowid LIMIT 5000").bind(user.id).all()).results||[]})(),
     query("account_closure_requests","SELECT id,reason,status,review_note,reviewed_at,created_at,updated_at FROM account_closure_requests WHERE user_id=? ORDER BY created_at DESC LIMIT 100",[user.id]),
    (async()=>{if(!await tableExists("platform_notification_preferences"))return{announcements_enabled:1,updated_at:null,default_applied:true};return await db.prepare("SELECT announcements_enabled,updated_at FROM platform_notification_preferences WHERE user_id=?").bind(user.id).first()||{announcements_enabled:1,updated_at:null,default_applied:true}})(),
    query("social_publish_schedules","SELECT id,campaign_id,targets_json,payload_json,scheduled_at,status,attempts,last_error,finished_at,created_at,updated_at FROM social_publish_schedules WHERE user_id=? ORDER BY scheduled_at DESC LIMIT 2000",[user.id]),
    (async()=>{if(!await tableExists("social_policy_acceptances"))return null;return await db.prepare("SELECT policy_version,accepted_at FROM social_policy_acceptances WHERE user_id=?").bind(user.id).first()})(),
    query("membership_enquiries","SELECT id,plan_key,status,message,review_note,created_at,updated_at FROM membership_enquiries WHERE user_id=? ORDER BY created_at DESC LIMIT 200",[user.id]),
    query("membership_payments","SELECT id,enquiry_id,plan_key,amount,currency,method,status,verified_at,created_at FROM membership_payments WHERE user_id=? ORDER BY created_at DESC LIMIT 500",[user.id]),
    query("activity_log","SELECT id,action,entity_type,entity_id,details_json,created_at FROM activity_log WHERE actor_id=? ORDER BY created_at DESC LIMIT 5000",[user.id])
   ]);
   await ensureCampaignTaskOperationsSchema(db);
   const campaignIds=campaigns.map(c=>c.id),tasks=campaignIds.length?await (async()=>{if(!await tableExists("campaign_tasks"))return[];const rows=[];for(let i=0;i<campaignIds.length;i+=80){const batch=campaignIds.slice(i,i+80),marks=batch.map(()=>"?").join(",");const result=await db.prepare("SELECT id,campaign_id,title,description,status,due_date,priority,workstream,assignee_label,review_due_date,created_at,updated_at FROM campaign_tasks WHERE campaign_id IN ("+marks+") ORDER BY created_at DESC").bind(...batch).all();rows.push(...(result.results||[]))}return rows})():[];
   const accountUsername=await db.prepare("SELECT username FROM users WHERE id=?").bind(user.id).first();
   return json({exported_at:new Date().toISOString(),format:"AIR_SNATCHER_ACCOUNT_EXPORT_V1",notice:"This export contains account data and activity metadata. OAuth access tokens, password hashes, private credentials and uploaded media files are intentionally excluded.",account:{id:user.id,email:user.email,display_name:user.display_name,username:accountUsername?.username||null,role:user.role,status:user.status,plan_key:user.plan_key,created_at:user.created_at},campaigns,tasks,social_accounts:socialAccounts,publishing_history:publishHistory,wallet,coin_transactions:coinTransactions,reward_submissions:rewardSubmissions,creator_profile:creatorProfile,collaborations,collaboration_messages:collaborationMessages,notifications,support_tickets:supportTickets,support_ticket_messages:supportTicketMessages,account_closure_requests:accountClosureRequests,notification_preferences:notificationPreferences,publishing_schedules:publishingSchedules,policy_acceptance:policyAcceptance,membership_enquiries:membershipEnquiries,membership_payments:membershipPayments,account_activity:accountActivity});
  }
  if(route==="bootstrap"&&request.method==="POST")return json({user});
  if(route==="profile"&&request.method==="GET"){
   let profile=user;
   if(!profile.username){const username=makeUsername(identity);await db.prepare("UPDATE users SET username=? WHERE id=? AND username IS NULL").bind(username,user.id).run();profile=await db.prepare("SELECT id,email,display_name,username,role,status,created_at FROM users WHERE id=?").bind(user.id).first();}
   return json({profile});
  }
  if(route==="profile"&&request.method==="PATCH"){
   const profileOwner=await db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(user.id).first();
   if(profileOwner)return json({error:"Owner profile changes must be made from the Owner settings panel, not User Preview."},403);
   const body=await request.json().catch(()=>null);if(!body||typeof body!=="object")return json({error:"A valid JSON request is required."},400);
   const displayName=String(body.display_name||"").trim(),requested=String(body.username||"").trim().toLowerCase();
   if(displayName.length<2||displayName.length>60)return json({error:"Display name must be 2–60 characters."},400);
   if(!/^[a-z0-9_]{3,20}$/.test(requested))return json({error:"Username must be 3–20 characters using letters, numbers or underscores."},400);
   const existing=await db.prepare("SELECT id FROM users WHERE username=? AND id<>?").bind(requested,user.id).first();
   if(existing)return json({error:"That username is already taken."},409);
   try{const previous=await db.prepare("SELECT display_name,username FROM users WHERE id=?").bind(user.id).first();const results=await db.batch([db.prepare("UPDATE users SET display_name=?,username=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(displayName,requested,user.id),db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"PROFILE_UPDATED","USER_PROFILE",user.id,JSON.stringify({display_name_changed:previous?.display_name!==displayName,username_changed:previous?.username!==requested}))]);if(!(results?.[0]?.meta?.changes>0))return json({error:"Profile could not be updated. Please try again."},409);}
   catch(e){if(/unique/i.test(e.message||""))return json({error:"That username is already taken."},409);throw e;}
   const profile=await db.prepare("SELECT id,email,display_name,username,role,status,created_at FROM users WHERE id=?").bind(user.id).first();
   return json({profile});
  }
  if(route==="notification-preferences"){
   if(user.role!=="USER")return json({error:"Notification preferences are available in the standard User workspace only."},403);
   await db.prepare("CREATE TABLE IF NOT EXISTS platform_notification_preferences (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,announcements_enabled INTEGER NOT NULL DEFAULT 1,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("INSERT OR IGNORE INTO platform_notification_preferences (user_id) VALUES (?)").bind(user.id).run();
   if(request.method==="GET"){const p=await db.prepare("SELECT announcements_enabled,updated_at FROM platform_notification_preferences WHERE user_id=?").bind(user.id).first();return json({preferences:{announcements_enabled:p?.announcements_enabled!==0,important_notifications:true,updated_at:p?.updated_at||null}})}
   if(request.method==="PUT"){const body=await request.json().catch(()=>null);if(!body||typeof body!=="object"||typeof body.announcements_enabled!=="boolean")return json({error:"Choose whether to receive general platform announcements."},400);const previous=await db.prepare("SELECT announcements_enabled FROM platform_notification_preferences WHERE user_id=?").bind(user.id).first();const results=await db.batch([db.prepare("UPDATE platform_notification_preferences SET announcements_enabled=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(body.announcements_enabled?1:0,user.id),db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"NOTIFICATION_PREFERENCES_UPDATED","USER_SETTINGS",user.id,JSON.stringify({announcements_enabled:body.announcements_enabled,changed:previous?.announcements_enabled!==(body.announcements_enabled?1:0)}))]);if(!(results?.[0]?.meta?.changes>0))return json({error:"Notification preferences could not be saved."},409);const p=await db.prepare("SELECT announcements_enabled,updated_at FROM platform_notification_preferences WHERE user_id=?").bind(user.id).first();return json({success:true,preferences:{announcements_enabled:p.announcements_enabled===1,important_notifications:true,updated_at:p.updated_at}})}
   return json({error:"Method not allowed."},405);
  }
  if(route==="notifications"||route==="notifications/read"){
   await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS idx_platform_notifications_user_created ON platform_notifications(user_id,created_at DESC)").run();
   if(user.role!=="USER")return json({error:"Notifications are available in the standard User workspace only."},403);
   if(route==="notifications"&&request.method==="GET"){
    // Recover decisions made before membership decision notifications were introduced.
    // Stable announcement IDs and the unique user/announcement pair prevent duplicates.
    await db.batch([
     db.prepare("INSERT OR IGNORE INTO platform_announcements(id,title,message,category,created_by,recipient_count,created_at) SELECT 'membership-decision-'||id,CASE WHEN status='APPROVED' THEN 'Membership payment approved' ELSE 'Membership payment rejected' END,CASE WHEN status='APPROVED' THEN 'Your payment was approved and your membership is active. View VIP Plans for details.' ELSE 'Your membership payment was rejected. '||CASE WHEN COALESCE(owner_review_note,'')<>'' THEN 'Reason: '||owner_review_note ELSE 'Open VIP Plans for details.' END END,'MEMBERSHIP',reviewed_by,1,COALESCE(reviewed_at,updated_at,CURRENT_TIMESTAMP) FROM membership_payment_requests WHERE user_id=? AND status IN ('APPROVED','REJECTED') AND reviewed_by IS NOT NULL").bind(user.id),
     db.prepare("INSERT OR IGNORE INTO platform_notifications(id,user_id,announcement_id,title,message,category,created_at) SELECT lower(hex(randomblob(16))),r.user_id,a.id,a.title,a.message,'MEMBERSHIP',a.created_at FROM membership_payment_requests r JOIN platform_announcements a ON a.id='membership-decision-'||r.id WHERE r.user_id=? AND r.status IN ('APPROVED','REJECTED') AND r.reviewed_by IS NOT NULL").bind(user.id)
    ]);
    const [rows,unread]=await Promise.all([db.prepare("SELECT id,announcement_id,title,message,category,created_at,read_at FROM platform_notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 50").bind(user.id).all(),db.prepare("SELECT COUNT(*) AS total FROM platform_notifications WHERE user_id=? AND read_at IS NULL").bind(user.id).first()]);
    return json({notifications:rows.results||[],unread_count:Number(unread?.total||0)});
   }
   if(route==="notifications/read"&&request.method==="POST"){
    let body={};try{body=await request.json()}catch{return json({error:"Invalid request body."},400)}
    if(body.all===true){const result=await db.prepare("UPDATE platform_notifications SET read_at=CURRENT_TIMESTAMP WHERE user_id=? AND read_at IS NULL").bind(user.id).run();return json({success:true,marked_read:Number(result.meta?.changes||0)})}
    const id=String(body.id||"").trim();if(!id||id.length>100)return json({error:"Choose a valid notification."},400);
    const result=await db.prepare("UPDATE platform_notifications SET read_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND read_at IS NULL").bind(id,user.id).run();
    return json({success:true,marked_read:Number(result.meta?.changes||0)});
   }
   return json({error:"Method not allowed."},405);
  }
  if(route==="support-tickets"){
   if(user.role!=="USER")return json({error:"Support requests are available to standard User accounts only."},403);
   await db.prepare("CREATE TABLE IF NOT EXISTS support_tickets (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,subject TEXT NOT NULL,category TEXT NOT NULL,message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','IN_PROGRESS','WAITING_USER','RESOLVED')),owner_reply TEXT NOT NULL DEFAULT '',replied_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS idx_support_tickets_user_created ON support_tickets(user_id,created_at DESC)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS support_ticket_messages (id TEXT PRIMARY KEY,ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,sender_role TEXT NOT NULL CHECK(sender_role IN ('USER','PRIMARY_SUPER_ADMIN')),sender_id TEXT NOT NULL,message TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_ticket_created ON support_ticket_messages(ticket_id,created_at)").run();
   await db.prepare("INSERT INTO support_ticket_messages (id,ticket_id,sender_role,sender_id,message,created_at) SELECT lower(hex(randomblob(16))),id,'PRIMARY_SUPER_ADMIN','legacy',owner_reply,COALESCE(replied_at,updated_at,created_at) FROM support_tickets WHERE trim(COALESCE(owner_reply,''))<>'' AND NOT EXISTS (SELECT 1 FROM support_ticket_messages m WHERE m.ticket_id=support_tickets.id)").run();
   if(request.method==="GET"){
    const rows=await db.prepare("SELECT id,subject,category,message,status,owner_reply,replied_at,created_at,updated_at FROM support_tickets WHERE user_id=? ORDER BY created_at DESC LIMIT 50").bind(user.id).all();
    const messages=await db.prepare("SELECT m.id,m.ticket_id,m.sender_role,m.message,m.created_at FROM support_ticket_messages m INNER JOIN support_tickets t ON t.id=m.ticket_id WHERE t.user_id=? ORDER BY m.created_at,m.rowid").bind(user.id).all();
    return json({tickets:rows.results||[],messages:messages.results||[]});
   }
    if(request.method==="POST"){
     const body=await request.json().catch(()=>null);if(!body||typeof body!=="object")return json({error:"A valid JSON request is required."},400);
     if(body.ticket_id){
      const ticketId=String(body.ticket_id).trim(),userReply=String(body.message||"").trim(),reply=userReply+"\n\nUser ID: "+user.id;
      if(!/^[a-f0-9-]{36}$/i.test(ticketId)||userReply.length<1||userReply.length>3000)return json({error:"Choose a valid request and enter a reply of up to 3,000 characters."},400);
      const ticket=await db.prepare("SELECT id,status FROM support_tickets WHERE id=? AND user_id=?").bind(ticketId,user.id).first();
      if(!ticket)return json({error:"Support request not found."},404);
      if(ticket.status==="RESOLVED")return json({error:"This request is resolved. Please open a new support request if you need more help."},409);
      const recent=await db.prepare("SELECT COUNT(*) AS total FROM support_ticket_messages WHERE sender_id=? AND sender_role='USER' AND created_at>=datetime('now','-1 day')").bind(user.id).first();
      if(Number(recent?.total||0)>=20)return json({error:"You can send up to 20 support replies per day."},429);
      await db.batch([
       db.prepare("INSERT INTO support_ticket_messages (id,ticket_id,sender_role,sender_id,message) VALUES (?,?,'USER',?,?)").bind(crypto.randomUUID(),ticketId,user.id,reply),
       db.prepare("UPDATE support_tickets SET status=CASE WHEN status='WAITING_USER' THEN 'IN_PROGRESS' ELSE status END,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?").bind(ticketId,user.id),
       db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"SUPPORT_REPLY_SENT","SUPPORT_TICKET",ticketId,JSON.stringify({message_length:reply.length}))
      ]);
      return json({success:true},201);
     }
     const subject=String(body.subject||"").trim(),userMessage=String(body.message||"").trim(),message=userMessage+"\n\nUser ID: "+user.id,category=String(body.category||"OTHER").trim().toUpperCase();
     if(subject.length<4||subject.length>120)return json({error:"Subject must be 4–120 characters."},400);
     if(userMessage.length<10||userMessage.length>3000)return json({error:"Details must be 10–3000 characters."},400);
     if(!["ACCOUNT","CAMPAIGN","SOCIAL","BILLING","OTHER"].includes(category))return json({error:"Choose a valid support category."},400);
     const recent=await db.prepare("SELECT COUNT(*) AS total FROM support_tickets WHERE user_id=? AND created_at>=datetime('now','-1 day')").bind(user.id).first();
     if(Number(recent?.total||0)>=5)return json({error:"You can send up to 5 support requests per day."},429);
     const id=crypto.randomUUID();await db.batch([
      db.prepare("INSERT INTO support_tickets (id,user_id,subject,category,message) VALUES (?,?,?,?,?)").bind(id,user.id,subject,category,message),
      db.prepare("INSERT INTO support_ticket_messages (id,ticket_id,sender_role,sender_id,message) VALUES (?,? ,'USER',?,?)").bind(crypto.randomUUID(),id,user.id,message),
      db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"SUPPORT_TICKET_CREATED","SUPPORT_TICKET",id,JSON.stringify({category,subject_length:subject.length}))
     ]);
     return json({success:true,id},201);
    }
    return json({error:"Method not allowed."},405);
  }
  if(route==="membership/payment-requests"){
   if(user.role!=="USER")return json({error:"Membership checkout is available to standard User accounts only."},403);
   await refreshMembershipCurrencyRates(db).catch(()=>null);
   if(request.method==="POST"){
    const b=await request.json().catch(()=>null);
    if(String(b?.action||"").toUpperCase()==="SUBMIT_PROOF"){
     const id=String(b?.id||"").trim(),reference=String(b?.payment_reference||"").trim(),note=String(b?.note||"").trim().slice(0,1000),receiptData=String(b?.receipt_data||"");
     if(!/^[a-f0-9-]{36}$/i.test(id))return json({error:"Choose a valid payment request."},400);
     const current=await db.prepare("SELECT id,status,country_code FROM membership_payment_requests WHERE id=? AND user_id=?").bind(id,user.id).first();
     if(!current)return json({error:"Payment request not found."},404);
     if(current.status!=="AWAITING_USER_PAYMENT")return json({error:"Payment proof can only be submitted after the Owner provides payment instructions."},409);
     const comma=receiptData.indexOf(","),header=comma>0?receiptData.slice(0,comma):"",payload=comma>0?receiptData.slice(comma+1):"";
     const mime=header==="data:image/jpeg;base64"?"image/jpeg":header==="data:image/png;base64"?"image/png":header==="data:image/webp;base64"?"image/webp":"";
     if(!mime||payload.length>960000||!/^[A-Za-z0-9+/]+={0,2}$/.test(payload))return json({error:"Upload a JPEG, PNG or WebP receipt image up to 700 KB."},400);
     if(reference.length<6||reference.length>64||!/^[A-Za-z0-9-]+$/.test(reference))return json({error:"Enter a valid UTR or payment reference (6–64 letters, numbers or hyphens)."},400);
     const duplicate=await db.prepare("SELECT id FROM membership_payment_requests WHERE country_code=? AND payment_reference=? AND id<>?").bind(current.country_code,reference,id).first();
     if(duplicate)return json({error:"This payment reference has already been submitted."},409);
     const size=Math.floor(payload.length*3/4);
     await db.batch([
      db.prepare("UPDATE membership_payment_requests SET status='PROOF_SUBMITTED',payment_reference=?,receipt_data=?,receipt_mime=?,receipt_size=?,user_note=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?").bind(reference,receiptData,mime,size,note,id,user.id),
      db.prepare("INSERT INTO membership_payment_events(id,request_id,actor_id,actor_role,event_type,details_json) VALUES(?,?,?,'USER','PROOF_SUBMITTED',?)").bind(crypto.randomUUID(),id,user.id,JSON.stringify({receipt_mime:mime,receipt_size:size,has_reference:true})),
      db.prepare("INSERT INTO primary_admin_membership_notifications(id,request_id,notification_type,title,message) VALUES(?,?,'PROOF_SUBMITTED',?,?)").bind(crypto.randomUUID(),id,"Membership payment proof submitted","A user submitted payment proof and a reference for owner verification."),
      db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"MEMBERSHIP_PAYMENT_PROOF_SUBMITTED","MEMBERSHIP_PAYMENT_REQUEST",id,JSON.stringify({receipt_mime:mime,receipt_size:size}))
     ]);
     return json({success:true,status:"PROOF_SUBMITTED"});
    }
    const country=String(b?.country_code||"").trim().toUpperCase(),currency=String(b?.currency_code||"").trim().toUpperCase(),plan=String(b?.plan_key||"").trim().toUpperCase(),period=String(b?.billing_period||"MONTHLY").toUpperCase();
    if(!["PRIME","PREMIUM","PREMIUM_PLUS","ULTIMATE_PREMIUM","ULTRA_ULTIMATE_PREMIUM","PREMIUM_PLUS_PLUS"].includes(plan)||!["MONTHLY","YEARLY"].includes(period))return json({error:"Choose a valid paid plan and billing period."},400);
    if(!/^[A-Z]{2}$/.test(country)||!/^[A-Z]{3}$/.test(currency)||!/^[A-Z0-9_]{2,40}$/.test(plan))return json({error:"Choose a valid country, currency and plan."},400);
    const [price,countryRow]=await Promise.all([
     db.prepare("SELECT id,amount_minor,billing_period,plan_key FROM membership_plan_prices WHERE country_code=? AND currency_code=? AND plan_key=? AND enabled=1 AND billing_period='MONTHLY'").bind(country,currency,plan).first(),
     db.prepare("SELECT country_name FROM payment_countries WHERE country_code=? AND enabled=1").bind(country).first()
    ]);
    let selectedPrice=price;
    if(!selectedPrice){
     const base=await db.prepare("SELECT amount_minor FROM membership_global_base_prices WHERE plan_key=? AND billing_period='MONTHLY'").bind(plan).first();
     const rate=await db.prepare("SELECT rate_micros FROM membership_currency_rates WHERE country_code=? AND currency_code=?").bind(country,currency).first();
     if(base&&(rate||currency==="USD"))selectedPrice={amount_minor:rate?Math.round(base.amount_minor*rate.rate_micros/1000000):base.amount_minor};
    }
    if(!selectedPrice||!countryRow)return json({error:"This plan is not currently available for the selected country and currency."},409);
    // Hidden internal method preserves the existing request schema; users never see or select it.
    await db.prepare("INSERT OR IGNORE INTO membership_payment_methods(id,country_code,method_code,display_name,provider_name,currency_code,instructions_public,enabled,gateway_mode) VALUES(?,?, 'OWNER_DIRECTED_BANK','Owner-controlled payment','Assigned by Primary Super Admin',?,'',1,'MANUAL')").bind(crypto.randomUUID(),country,currency).run();
    const method=await db.prepare("SELECT id FROM membership_payment_methods WHERE country_code=? AND currency_code=? AND method_code='OWNER_DIRECTED_BANK'").bind(country,currency).first();
    if(!method)return json({error:"Owner-controlled payment request could not be prepared. Please retry."},503);
    const existing=await db.prepare("SELECT id,status FROM membership_payment_requests WHERE user_id=? AND status IN ('AWAITING_OWNER_DETAILS','AWAITING_USER_PAYMENT','PROOF_SUBMITTED','UNDER_REVIEW') ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
    if(existing)return json({error:"You already have an active membership payment request.",request:existing},409);
    const amountMinor=period==="YEARLY"?Math.round(selectedPrice.amount_minor*108/10):selectedPrice.amount_minor;
    const id=crypto.randomUUID(),announcementId=crypto.randomUUID(),notificationId=crypto.randomUUID();
    await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
    await db.batch([
     db.prepare("INSERT INTO membership_payment_requests(id,user_id,country_code,currency_code,plan_key,plan_name_snapshot,amount_minor,payment_method_id,user_note,billing_period,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,'AWAITING_OWNER_DETAILS',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)") .bind(id,user.id,country,currency,plan,plan,amountMinor,method.id,String(b?.note||"").trim().slice(0,1000),period),
     db.prepare("INSERT INTO membership_payment_events(id,request_id,actor_id,actor_role,event_type,details_json) VALUES(?,?,?,'USER','REQUEST_CREATED',?)").bind(crypto.randomUUID(),id,user.id,JSON.stringify({country,currency,plan,amount_minor:amountMinor,billing_period:period,payment_flow:"OWNER_DIRECTED_BANK"})),
     db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"MEMBERSHIP_PAYMENT_REQUESTED","MEMBERSHIP_PAYMENT_REQUEST",id,JSON.stringify({country,currency,plan})),
     db.prepare("INSERT INTO primary_admin_membership_notifications(id,request_id,notification_type,title,message) VALUES(?,?,'NEW_REQUEST',?,?)").bind(crypto.randomUUID(),id,"New membership payment request","A user submitted a "+plan+" membership request for "+country+" ("+currency+")."),
     db.prepare("INSERT INTO platform_announcements(id,title,message,category,created_by,recipient_count) VALUES(?,?,?,'MEMBERSHIP',?,1)").bind(announcementId,"Membership payment request received","Your "+plan+" membership payment request has been submitted. Status: Waiting for Primary Owner payment instructions. Do not transfer money until the payment instructions appear in your dashboard.",user.id),
     db.prepare("INSERT INTO platform_notifications(id,user_id,announcement_id,title,message,category) VALUES(?,?,?,?,?,'MEMBERSHIP')").bind(notificationId,user.id,announcementId,"Membership payment request received","Your "+plan+" membership payment request has been submitted. The Primary Owner will send payment instructions after reviewing it. Do not pay until the instructions appear in your dashboard.")
    ]);
    return json({success:true,request:{id,status:"AWAITING_OWNER_DETAILS",country_code:country,country_name:countryRow.country_name,currency_code:currency,plan_key:plan,amount_minor:amountMinor,billing_period:period}},201);
   }
   if(request.method==="GET"){
    const rows=await db.prepare("SELECT r.id,r.country_code,c.country_name,r.currency_code,r.plan_key,r.plan_name_snapshot,r.amount_minor,r.billing_period,r.status,r.owner_instructions_snapshot,r.beneficiary_snapshot_encrypted,r.payment_reference,r.receipt_mime,r.receipt_size,r.user_note,r.owner_review_note,r.created_at,r.updated_at FROM membership_payment_requests r LEFT JOIN payment_countries c ON c.country_code=r.country_code WHERE r.user_id=? ORDER BY r.created_at DESC LIMIT 50").bind(user.id).all();
     const requests=await Promise.all((rows.results||[]).map(async row=>{let instructions="",instructionError="";try{instructions=row.beneficiary_snapshot_encrypted?await decryptOwnerPaymentInstructions(env,row.beneficiary_snapshot_encrypted):(row.owner_instructions_snapshot||"");}catch(error){instructionError="Payment instructions are saved but could not be unlocked. Please contact AIR SNATCHER support; do not pay until the details are visible.";}return {...row,owner_payment_instructions:instructions,owner_payment_instructions_error:instructionError};}));
    return json({requests});
   }
   return json({error:"Method not allowed."},405);
  }
  if(route==="membership/global-catalog"||route==="membership/payment-requests"||route==="primary-admin/global-membership-catalog"){
   await ensureVipMembershipSchema(db);
   await syncPaidMembershipPricing(db);
  }
  if(route==="membership/global-catalog"&&request.method==="GET"){
   await refreshMembershipCurrencyRates(db).catch(()=>null);
   const country=String(url.searchParams.get("country")||"").trim().toUpperCase();
   if(!country){
    const countries=await db.prepare("SELECT country_code,country_name,default_currency FROM payment_countries WHERE enabled=1 ORDER BY country_name").all();
    const base=await db.prepare("SELECT plan_key,amount_minor FROM membership_global_base_prices WHERE billing_period='MONTHLY'").all();
    return json({countries:countries.results||[],global_base_prices:base.results||[]});
   }
   if(!/^[A-Z]{2}$/.test(country))return json({error:"Choose a valid two-letter country code."},400);
   const [countryRow,prices]=await Promise.all([
    db.prepare("SELECT country_code,country_name,default_currency FROM payment_countries WHERE country_code=? AND enabled=1").bind(country).first(),
    db.prepare("SELECT p.id,p.country_code,p.currency_code,p.plan_key,p.amount_minor,p.billing_period FROM membership_plan_prices p JOIN payment_country_currencies c ON c.country_code=p.country_code AND c.currency_code=p.currency_code AND c.enabled=1 JOIN payment_countries pc ON pc.country_code=p.country_code AND pc.default_currency=p.currency_code WHERE p.country_code=? AND p.enabled=1 AND p.billing_period='MONTHLY' ORDER BY p.plan_key").bind(country).all()
   ]);
   if(!countryRow)return json({error:"Membership payments are not configured for this country yet."},404);
   const base=await db.prepare("SELECT plan_key,amount_minor FROM membership_global_base_prices WHERE billing_period='MONTHLY'").all();
   const rate=await db.prepare("SELECT currency_code,rate_micros FROM membership_currency_rates WHERE country_code=? AND currency_code=?").bind(country,countryRow.default_currency).first();
   const local=prices.results||[],fallback=(base.results||[]).filter(p=>!local.some(x=>x.plan_key===p.plan_key)&&(rate||countryRow.default_currency==="USD")).map(p=>({...p,country_code:country,currency_code:countryRow.default_currency,amount_minor:rate?Math.round(p.amount_minor*rate.rate_micros/1000000):p.amount_minor,billing_period:"MONTHLY"}));
   return json({country:countryRow,prices:[...local,...fallback],methods:[],payment_available:local.length+fallback.length>0,payment_flow:"OWNER_DIRECTED_BANK"});
  }
  if(route.startsWith("primary-admin/")||route==="admin/theme-schedule"||route==="admin/manual-coins"||route==="brand-portfolio"){
   const ownerRole=String(user.role||"").trim().toUpperCase()==="PRIMARY_SUPER_ADMIN";
   const ownerRecord=await db.prepare("SELECT user_id,status FROM primary_admins WHERE status='ACTIVE' AND (user_id=? OR (lower(email)=? AND ?=1)) LIMIT 1").bind(user.id,String(identity.email||"").trim().toLowerCase(),identity.emailVerified?1:0).first();
   // Team provisioning can assign PRIMARY_SUPER_ADMIN in staff_role_assignments
   // while the legacy users.role field remains USER. Treat that explicit,
   // active assignment as the canonical owner role for every owner API.
   const assignedRole=await db.prepare("SELECT role,permissions_json,status FROM staff_role_assignments WHERE user_id=?").bind(user.id).first();
   const assignedPrimaryOwner=String(assignedRole?.role||"").trim().toUpperCase()==="PRIMARY_SUPER_ADMIN"&&String(assignedRole?.status||"").trim().toUpperCase()==="ACTIVE";
   const ownerAccess=(configuredPrimaryOwner||ownerRole||String(ownerRecord?.status||"").toUpperCase()==="ACTIVE"||assignedPrimaryOwner)?{user_id:user.id}:null;
   if(assignedPrimaryOwner){
    await db.prepare("INSERT INTO primary_admins (user_id,email,status,updated_at) VALUES (?,?,'ACTIVE',CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,status='ACTIVE',updated_at=CURRENT_TIMESTAMP").bind(user.id,String(identity.email||user.email||"").trim().toLowerCase()).run();
   }
   const staffAccess=ownerAccess?null:assignedRole;
   const staffPermissions=staffAccess?.status==="ACTIVE"?JSON.parse(staffAccess.permissions_json||"[]"):[];
   if(route==="primary-admin/membership-payment-receipt"){
    if(!ownerAccess)return json({error:"Receipt access is reserved for the Primary Super Admin."},403);
    if(request.method!=="GET")return json({error:"Method not allowed."},405);
    const id=String(url.searchParams.get("id")||"").trim();
    if(!/^[a-f0-9-]{36}$/i.test(id))return json({error:"Choose a valid payment request."},400);
    const receipt=await db.prepare("SELECT id,receipt_data,receipt_mime,receipt_size,payment_reference,user_id FROM membership_payment_requests WHERE id=?").bind(id).first();
    if(!receipt||!receipt.receipt_data)return json({error:"Receipt proof is not available."},404);
    if(!["image/jpeg","image/png","image/webp"].includes(receipt.receipt_mime))return json({error:"Unsupported receipt format."},415);
    return json({receipt:{request_id:receipt.id,data:receipt.receipt_data,mime:receipt.receipt_mime,size:receipt.receipt_size,payment_reference:receipt.payment_reference,user_id:receipt.user_id}});
   }
   if(route==="primary-admin/global-membership-requests"){
    if(!ownerAccess)return json({error:"Membership payment requests are reserved for the Primary Super Admin."},403);
    if(request.method==="GET"){
     const status=String(url.searchParams.get("status")||"").trim().toUpperCase();
     const where=status&&["AWAITING_OWNER_DETAILS","AWAITING_USER_PAYMENT","PROOF_SUBMITTED","UNDER_REVIEW","APPROVED","REJECTED","CANCELLED","REFUND_PENDING","REFUNDED","DISPUTED","EXPIRED"].includes(status)?" WHERE r.status=?":"";
     const rows=await db.prepare("SELECT r.id,r.user_id,u.email AS user_email,u.display_name,r.country_code,c.country_name,r.currency_code,r.plan_key,r.plan_name_snapshot,r.amount_minor,r.billing_period,r.status,r.owner_instructions_snapshot,r.beneficiary_snapshot_encrypted,r.payment_reference,r.receipt_mime,r.receipt_size,r.user_note,r.owner_review_note,r.created_at,r.updated_at FROM membership_payment_requests r JOIN users u ON u.id=r.user_id JOIN payment_countries c ON c.country_code=r.country_code"+where+" ORDER BY r.created_at DESC LIMIT 250").bind(...(where?[status]:[])).all();
     const requests=await Promise.all((rows.results||[]).map(async row=>({...row,owner_payment_instructions:row.beneficiary_snapshot_encrypted?await decryptOwnerPaymentInstructions(env,row.beneficiary_snapshot_encrypted):(row.owner_instructions_snapshot||"")})));
     const notifications=await db.prepare("SELECT id,request_id,notification_type,title,message,created_at FROM primary_admin_membership_notifications WHERE read_at IS NULL ORDER BY created_at DESC LIMIT 100").all();
     return json({requests,notifications:notifications.results||[],unread_notifications:(notifications.results||[]).length});
    }
    if(request.method==="PATCH"){
     const b=await request.json().catch(()=>null),id=String(b?.id||"").trim(),action=String(b?.action||"").trim().toUpperCase();
     if(action==="MARK_NOTIFICATION_READ"){
      const notificationId=String(b?.notification_id||"").trim();
      if(!/^[a-f0-9-]{36}$/i.test(notificationId))return json({error:"Choose a valid notification."},400);
      const result=await db.prepare("UPDATE primary_admin_membership_notifications SET read_at=CURRENT_TIMESTAMP WHERE id=?").bind(notificationId).run();
      return json({success:true,marked_read:Number(result.meta?.changes||0)>0});
     }
     if(!/^[a-f0-9-]{36}$/i.test(id))return json({error:"Choose a valid payment request."},400);
     const current=await db.prepare("SELECT id,user_id,status FROM membership_payment_requests WHERE id=?").bind(id).first();
     if(!current)return json({error:"Payment request not found."},404);
     if(action==="PROVIDE_DETAILS"){
      const instructions=String(b.instructions||"").trim();
      if(instructions.length<5||instructions.length>4000)return json({error:"Enter payment instructions between 5 and 4,000 characters."},400);
      if(!["AWAITING_OWNER_DETAILS","AWAITING_USER_PAYMENT"].includes(current.status))return json({error:"Payment instructions cannot be changed in this request state."},409);
      let encryptedInstructions="";
      try{encryptedInstructions=await encryptOwnerPaymentInstructions(env,instructions)}catch(error){return json({error:error.message||"Secure payment-details storage is not configured. No bank details were saved."},503)}
      await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
      const announcementId=crypto.randomUUID(),notificationId=crypto.randomUUID();
      await db.batch([
       db.prepare("UPDATE membership_payment_requests SET owner_instructions_snapshot='Payment instructions securely provided by the Primary Owner.',beneficiary_snapshot_encrypted=?,status='AWAITING_USER_PAYMENT',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(encryptedInstructions,id),
       db.prepare("INSERT INTO membership_payment_events(id,request_id,actor_id,actor_role,event_type,details_json) VALUES(?,?,?,'PRIMARY_SUPER_ADMIN','OWNER_DETAILS_PROVIDED',?)").bind(crypto.randomUUID(),id,user.id,JSON.stringify({instruction_length:instructions.length,encrypted_at_rest:true})),
       db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"MEMBERSHIP_PAYMENT_DETAILS_PROVIDED","MEMBERSHIP_PAYMENT_REQUEST",id,"{}"),
       db.prepare("INSERT INTO platform_announcements(id,title,message,category,created_by,recipient_count) VALUES(?,?,?,'MEMBERSHIP',?,1)").bind(announcementId,"Membership payment instructions ready","The Primary Owner has provided payment instructions for your membership request. Open VIP Plans in your dashboard to view the private instructions.",user.id),
       db.prepare("INSERT INTO platform_notifications(id,user_id,announcement_id,title,message,category) VALUES(?,?,?,?,?,'MEMBERSHIP')").bind(notificationId,current.user_id,announcementId,"Your membership payment instructions are ready","The Primary Owner has provided payment instructions for your membership request. Open VIP Plans in your dashboard to view the private instructions.")
      ]);
      return json({success:true,status:"AWAITING_USER_PAYMENT"});
     }
     if(action==="REJECT"||action==="APPROVE"){
      if(!["PROOF_SUBMITTED","UNDER_REVIEW"].includes(current.status))return json({error:"Only submitted payment proofs can be approved or rejected."},409);
      const note=String(b.note||"").trim().slice(0,2000);
      const status=action==="APPROVE"?"APPROVED":"REJECTED";
      const statements=[
       db.prepare("UPDATE membership_payment_requests SET status=?,owner_review_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,approved_at=CASE WHEN ?='APPROVED' THEN CURRENT_TIMESTAMP ELSE approved_at END,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,note,user.id,status,id),
       db.prepare("INSERT INTO membership_payment_events(id,request_id,actor_id,actor_role,event_type,details_json) VALUES(?,?,?,'PRIMARY_SUPER_ADMIN',?,?)").bind(crypto.randomUUID(),id,user.id,status,JSON.stringify({note})),
       db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"MEMBERSHIP_PAYMENT_"+status,"MEMBERSHIP_PAYMENT_REQUEST",id,JSON.stringify({note}))
      ];
      await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
      const announcementId="membership-decision-"+id;
      const title=action==="APPROVE"?"Membership payment approved":"Membership payment rejected";
      const message=action==="APPROVE"?"Your payment was approved and your membership is active. View VIP Plans for details.":"Your membership payment was rejected. "+(note?"Reason: "+note:"Open VIP Plans for details.");
      statements.push(
       db.prepare("INSERT OR IGNORE INTO platform_announcements(id,title,message,category,created_by,recipient_count) VALUES(?,?,?,'MEMBERSHIP',?,1)").bind(announcementId,title,message,user.id),
       db.prepare("INSERT OR IGNORE INTO platform_notifications(id,user_id,announcement_id,title,message,category) VALUES(?,?,?,?,?,'MEMBERSHIP')").bind(crypto.randomUUID(),current.user_id,announcementId,title,message)
      );
      if(action==="APPROVE"){
       // Approval must grant the paid entitlement atomically with the payment state.
       await ensureUsageProtectionSchema(db);
       await ensureVipMembershipSchema(db);
       const requestDetails=await db.prepare("SELECT country_code,currency_code,plan_key,billing_period FROM membership_payment_requests WHERE id=?").bind(id).first();
       const billing=requestDetails;
       const expiresAt=billing?.billing_period==="MONTHLY"?new Date(Date.now()+30*86400000).toISOString():billing?.billing_period==="YEARLY"?new Date(Date.now()+365*86400000).toISOString():null;
       statements.push(
        db.prepare("INSERT INTO user_entitlements(user_id,plan_key,status,starts_at,expires_at,updated_at) VALUES(?,?,'ACTIVE',CURRENT_TIMESTAMP,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET plan_key=excluded.plan_key,status='ACTIVE',starts_at=CURRENT_TIMESTAMP,expires_at=excluded.expires_at,updated_at=CURRENT_TIMESTAMP").bind(current.user_id,requestDetails.plan_key,expiresAt),
        db.prepare("UPDATE users SET plan_key=?,plan_tier=?,plan_expires_at=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(requestDetails.plan_key,requestDetails.plan_key,expiresAt,current.user_id)
       );
      }
      await db.batch(statements);
      return json({success:true,status,entitlement_activated:action==="APPROVE"});
     }
     return json({error:"Unsupported payment request action."},400);
    }
    return json({error:"Method not allowed."},405);
   }
   if(route==="primary-admin/global-membership-catalog"){
    if(!ownerAccess)return json({error:"Global membership settings are reserved for the Primary Super Admin."},403);
    await refreshMembershipCurrencyRates(db).catch(()=>null);
    if(request.method==="GET"){
     const [countries,prices,methods,globalBasePrices]=await Promise.all([
      db.prepare("SELECT c.country_code,c.country_name,c.default_currency,c.enabled,cc.currency_code,cc.is_default,cc.enabled AS currency_enabled FROM payment_countries c LEFT JOIN payment_country_currencies cc ON cc.country_code=c.country_code ORDER BY c.country_name,cc.is_default DESC,cc.currency_code").all(),
      db.prepare("SELECT id,country_code,currency_code,plan_key,amount_minor,billing_period,enabled,updated_at FROM membership_plan_prices ORDER BY country_code,currency_code,plan_key").all(),
      db.prepare("SELECT id,country_code,method_code,display_name,provider_name,currency_code,instructions_public,enabled,gateway_mode,updated_at FROM membership_payment_methods WHERE 1=0").all(),
      db.prepare("SELECT plan_key,amount_minor,currency_code,billing_period,updated_at FROM membership_global_base_prices ORDER BY plan_key").all()
     ]);
     const rates=await db.prepare("SELECT country_code,currency_code,CASE WHEN rate_source='MANUAL' THEN rate_micros ELSE NULL END AS rate_micros,rate_source,fetched_at FROM membership_currency_rates").all();
     return json({countries:countries.results||[],prices:prices.results||[],methods:methods.results||[],global_base_prices:globalBasePrices.results||[],currency_rates:rates.results||[]});
    }
    if(request.method==="PUT"){
     const b=await request.json().catch(()=>null),action=String(b?.action||"").toLowerCase();
     if(action==="currency_rate_auto"){
      const country=String(b.country_code||"").toUpperCase(),currency=String(b.currency_code||"").toUpperCase();
      if(!/^[A-Z]{2}$/.test(country)||!/^[A-Z]{3}$/.test(currency))return json({error:"Choose a valid country and currency."},400);
      const previous=await db.prepare("SELECT rate_micros,updated_by FROM membership_currency_rates WHERE country_code=? AND currency_code=?").bind(country,currency).first();
      await db.prepare("DELETE FROM membership_currency_rates WHERE country_code=? AND currency_code=?").bind(country,currency).run();
      let refreshed;try{refreshed=await refreshMembershipCurrencyRates(db,true);}catch(error){if(previous)await db.prepare("INSERT INTO membership_currency_rates(country_code,currency_code,rate_micros,updated_by,rate_source,fetched_at) VALUES(?,?,?,?,'MANUAL',NULL)").bind(country,currency,previous.rate_micros,previous.updated_by).run();throw error;}
      const saved=await db.prepare("SELECT rate_source,fetched_at FROM membership_currency_rates WHERE country_code=? AND currency_code=?").bind(country,currency).first();
      if(!saved){
       if(previous)await db.prepare("INSERT INTO membership_currency_rates(country_code,currency_code,rate_micros,updated_by,rate_source,fetched_at) VALUES(?,?,?,?,'MANUAL',NULL)").bind(country,currency,previous.rate_micros,previous.updated_by).run();
       return json({error:"No automatic exchange rate is available for this currency. Your previous manual rate has been restored."},409);
      }
      return json({success:true,rate:saved,refresh:refreshed});
     }
     if(action==="currency_rate"){
      const country=String(b.country_code||"").toUpperCase(),currency=String(b.currency_code||"").toUpperCase(),rate=Number(b.rate_micros);
      if(!Number.isSafeInteger(rate)||rate<1||rate>1000000000000)return json({error:"Enter a valid local currency rate per USD."},400);
      const supported=await db.prepare("SELECT 1 AS ok FROM payment_country_currencies WHERE country_code=? AND currency_code=? AND enabled=1").bind(country,currency).first();
      if(!supported)return json({error:"Currency is not enabled for this country."},409);
      await db.prepare("INSERT INTO membership_currency_rates(country_code,currency_code,rate_micros,updated_by,rate_source,fetched_at) VALUES(?,?,?,?,'MANUAL',NULL) ON CONFLICT(country_code,currency_code) DO UPDATE SET rate_micros=excluded.rate_micros,updated_by=excluded.updated_by,rate_source='MANUAL',fetched_at=NULL,updated_at=CURRENT_TIMESTAMP").bind(country,currency,rate,user.id).run();
      return json({success:true});
     }
     if(action==="global_base_price"){
      const plan=String(b.plan_key||"").trim().toUpperCase(),amount=Number(b.amount_minor),period=String(b.billing_period||"").trim().toUpperCase();
      if(!["PRIME","PREMIUM","PREMIUM_PLUS","ULTIMATE_PREMIUM","ULTRA_ULTIMATE_PREMIUM","PREMIUM_PLUS_PLUS"].includes(plan)||!Number.isSafeInteger(amount)||amount<1||period!=="MONTHLY")return json({error:"Enter a valid paid plan, positive USD-cent amount and billing period."},400);
      await db.prepare("INSERT INTO membership_global_base_prices(plan_key,amount_minor,currency_code,billing_period,updated_by,updated_at) VALUES(?,?,'USD',?,?,CURRENT_TIMESTAMP) ON CONFLICT(plan_key) DO UPDATE SET amount_minor=excluded.amount_minor,currency_code='USD',billing_period=excluded.billing_period,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP").bind(plan,amount,period,user.id).run();
      const saved=await db.prepare("SELECT plan_key,amount_minor,currency_code,billing_period,updated_at FROM membership_global_base_prices WHERE plan_key=?").bind(plan).first();
      await db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"GLOBAL_MEMBERSHIP_BASE_PRICE_UPDATED","MEMBERSHIP_GLOBAL_BASE_PRICE",plan,JSON.stringify({plan,amount_minor:amount,currency:"USD",billing_period:period})).run();
      return json({success:true,global_base_price:saved});
     }
     if(action==="price"){
      const country=String(b.country_code||"").trim().toUpperCase(),currency=String(b.currency_code||"").trim().toUpperCase(),plan=String(b.plan_key||"").trim().toUpperCase(),period=String(b.billing_period||"").trim().toUpperCase(),amount=Number(b.amount_minor),enabled=b.enabled===true?1:0;
      if(!/^[A-Z]{2}$/.test(country)||!/^[A-Z]{3}$/.test(currency)||!/^[A-Z0-9_]{2,40}$/.test(plan)||!Number.isSafeInteger(amount)||amount<1||!["PRIME","PREMIUM","PREMIUM_PLUS","ULTIMATE_PREMIUM","ULTRA_ULTIMATE_PREMIUM","PREMIUM_PLUS_PLUS"].includes(plan)||period!=="MONTHLY")return json({error:"Enter a valid country, currency, plan, positive minor-unit amount and billing period."},400);
      const supported=await db.prepare("SELECT 1 AS ok FROM payment_country_currencies WHERE country_code=? AND currency_code=? AND enabled=1").bind(country,currency).first();
      if(!supported)return json({error:"This currency is not enabled for the selected country."},409);
      const id=crypto.randomUUID();
      await db.prepare("INSERT INTO membership_plan_prices(id,country_code,currency_code,plan_key,amount_minor,billing_period,enabled,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(country_code,currency_code,plan_key) DO UPDATE SET amount_minor=excluded.amount_minor,billing_period=excluded.billing_period,enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP").bind(id,country,currency,plan,amount,period,enabled,user.id,user.id).run();
      const saved=await db.prepare("SELECT id,country_code,currency_code,plan_key,amount_minor,billing_period,enabled FROM membership_plan_prices WHERE country_code=? AND currency_code=? AND plan_key=?").bind(country,currency,plan).first();
      await db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"GLOBAL_MEMBERSHIP_PRICE_UPDATED","MEMBERSHIP_PLAN_PRICE",String(saved?.id || `${country}_${currency}_${plan}_${period}`),JSON.stringify({country,currency,plan,billing_period:period,amount_minor:amount,enabled:!!enabled})).run();
      return json({success:true,price:saved});
     }
     if(action==="method")return json({error:"Country-specific membership payment methods are disabled. The Primary Super Admin assigns payment instructions per request."},410);
     return json({error:"Choose a supported global membership setting action."},400);
    }
    return json({error:"Method not allowed."},405);
   }
   if(route==="admin/manual-coins"||route==="primary-admin/manual-coins"){
    if(!ownerAccess)return json({error:"Manual coin adjustments are reserved for the authenticated Primary Super Admin."},403);
    if(request.method!=="POST")return json({error:"Method not allowed."},405);
    await db.prepare("CREATE TABLE IF NOT EXISTS coin_wallets (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0),held_balance INTEGER NOT NULL DEFAULT 0 CHECK(held_balance>=0),total_earned INTEGER NOT NULL DEFAULT 0,total_spent INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS coin_transactions (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,transaction_type TEXT NOT NULL,amount INTEGER NOT NULL,balance_after INTEGER NOT NULL,reference_id TEXT,description TEXT NOT NULL DEFAULT '',metadata_json TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS admin_coin_adjustments (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),admin_id TEXT NOT NULL REFERENCES users(id),admin_email TEXT NOT NULL,action TEXT NOT NULL CHECK(action IN ('ADD','REMOVE')),amount INTEGER NOT NULL CHECK(amount>0),balance_before INTEGER NOT NULL,balance_after INTEGER NOT NULL,reason TEXT NOT NULL,coin_transaction_id TEXT NOT NULL UNIQUE REFERENCES coin_transactions(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE TRIGGER IF NOT EXISTS trg_coin_transactions_admin_adjustment_no_update BEFORE UPDATE ON coin_transactions WHEN OLD.transaction_type='ADMIN_ADJUSTMENT' BEGIN SELECT RAISE(ABORT,'Admin adjustment transactions are immutable'); END").run();
    await db.prepare("CREATE TRIGGER IF NOT EXISTS trg_coin_transactions_admin_adjustment_no_delete BEFORE DELETE ON coin_transactions WHEN OLD.transaction_type='ADMIN_ADJUSTMENT' BEGIN SELECT RAISE(ABORT,'Admin adjustment transactions are immutable'); END").run();
    await db.prepare("CREATE TRIGGER IF NOT EXISTS trg_admin_coin_adjustments_no_update BEFORE UPDATE ON admin_coin_adjustments BEGIN SELECT RAISE(ABORT,'Admin coin adjustment ledger is immutable'); END").run();
    await db.prepare("CREATE TRIGGER IF NOT EXISTS trg_admin_coin_adjustments_no_delete BEFORE DELETE ON admin_coin_adjustments BEGIN SELECT RAISE(ABORT,'Admin coin adjustment ledger is immutable'); END").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
    const body=await request.json().catch(()=>null);if(!body||typeof body!=="object")return json({error:"Send a valid coin adjustment request."},400);
    const lookup=String(body.user_id_or_email||"").trim().slice(0,160);if(!lookup)return json({error:"Enter a User ID or email address."},400);
    const target=await db.prepare("SELECT u.id,u.email,u.display_name,u.role,u.status FROM users u WHERE u.id=? OR lower(u.email)=? LIMIT 1").bind(lookup,lookup.toLowerCase()).first();
    if(!target||target.role!=="USER")return json({error:"A standard User account could not be found for that ID or email."},404);
    const staffOrOwner=await db.prepare("SELECT (EXISTS(SELECT 1 FROM primary_admins WHERE user_id=?) OR EXISTS(SELECT 1 FROM staff_role_assignments WHERE user_id=?)) AS privileged").bind(target.id,target.id).first();
    if(Number(staffOrOwner?.privileged||0))return json({error:"Coin adjustments can only target standard User accounts."},403);
    await db.prepare("INSERT OR IGNORE INTO coin_wallets(user_id,balance,held_balance,total_earned,total_spent) VALUES (?,0,0,0,0)").bind(target.id).run();
    const wallet=await db.prepare("SELECT balance,held_balance,total_earned,total_spent,updated_at FROM coin_wallets WHERE user_id=?").bind(target.id).first();
    if(body.action==="lookup")return json({success:true,user:{id:target.id,email:target.email,display_name:target.display_name,status:target.status},wallet:wallet||{balance:0,held_balance:0,total_earned:0,total_spent:0}});
    if(body.action!=="apply")return json({error:"Choose Lookup or Apply Coin Update."},400);
    const action=String(body.coin_action||"").toUpperCase(),amount=Number(body.amount),reason=String(body.reason||"").trim().slice(0,300);
    if(!["ADD","REMOVE"].includes(action)||!Number.isSafeInteger(amount)||amount<1||amount>10000000||reason.length<5)return json({error:"Choose Add or Remove, enter a whole coin amount from 1 to 10,000,000 and a reason of at least 5 characters."},400);
    const before=Number(wallet?.balance||0),delta=action==="ADD"?amount:-amount,after=before+delta;
    if(action==="REMOVE"&&amount>before)return json({error:"Insufficient user balance. Available balance: "+before+" AIR Coins."},409);
    const adjustmentId=crypto.randomUUID(),transactionId=crypto.randomUUID(),announcementId=crypto.randomUUID(),notificationId=crypto.randomUUID(),adminEmail=String(identity.email||user.email||"").trim().toLowerCase(),title=action==="ADD"?"AIR Coins credited by Primary Admin":"AIR Coins deducted by Primary Admin",message=(action==="ADD"?"+":"−")+amount+" AIR Coins were "+(action==="ADD"?"credited":"deducted")+" by the Primary Admin. Reason: "+reason+" New available balance: "+after+".";
    const batch=await db.batch([
     db.prepare("UPDATE coin_wallets SET balance=balance+?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND balance=? AND balance+?>=0").bind(delta,target.id,before,delta),
     db.prepare("INSERT INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description,metadata_json) SELECT ?,?,'ADMIN_ADJUSTMENT',?,?,?,?,? WHERE changes()=1").bind(transactionId,target.id,delta,after,"admin-adjustment:"+adjustmentId,"Admin "+(action==="ADD"?"coin credit":"coin debit")+" · "+reason,JSON.stringify({balance_before:before,balance_after:after,reason,admin_email:adminEmail,admin_id:user.id,action,amount})),
     db.prepare("INSERT INTO admin_coin_adjustments(id,user_id,admin_id,admin_email,action,amount,balance_before,balance_after,reason,coin_transaction_id) SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM coin_transactions WHERE id=?)").bind(adjustmentId,target.id,user.id,adminEmail,action,amount,before,after,reason,transactionId,transactionId),
     db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) SELECT ?,?,'OWNER_WALLET_BALANCE_ADJUSTED','USER_WALLET',?,? WHERE EXISTS(SELECT 1 FROM coin_transactions WHERE id=?)").bind(crypto.randomUUID(),user.id,target.id,JSON.stringify({user_id:target.id,admin_email:adminEmail,action,amount,balance_before:before,balance_after:after,reason,transaction_id:transactionId}),transactionId),
     db.prepare("INSERT INTO platform_announcements(id,title,message,category,created_by,recipient_count) SELECT ?,?,?,'IMPORTANT',?,1 WHERE EXISTS(SELECT 1 FROM coin_transactions WHERE id=?)").bind(announcementId,title,message,user.id,transactionId),
     db.prepare("INSERT INTO platform_notifications(id,user_id,announcement_id,title,message,category) SELECT ?,?,?,?,?, 'IMPORTANT' WHERE EXISTS(SELECT 1 FROM platform_announcements WHERE id=?)").bind(notificationId,target.id,announcementId,title,message,announcementId)
    ]);
    if(!(batch[0]?.meta?.changes>0)||!(batch[1]?.meta?.changes>0))return json({error:"Wallet balance changed during this request. Refresh the user's balance and retry."},409);
    return json({success:true,user:{id:target.id,email:target.email,display_name:target.display_name},action,amount,balance_before:before,balance_after:after,transaction_id:transactionId});
   }
   if(route==="admin/theme-schedule"){
    if(!ownerAccess)return json({error:"Only the authenticated Primary Super Admin can manage User Panel theme schedules."},403);
    await db.prepare("CREATE TABLE IF NOT EXISTS site_theme_schedules (id TEXT PRIMARY KEY,festival TEXT NOT NULL,style_id INTEGER NOT NULL CHECK(style_id BETWEEN 1 AND 10),enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),start_date TEXT NOT NULL,end_date TEXT NOT NULL,updated_by TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_site_theme_schedules_active_dates ON site_theme_schedules(enabled,start_date,end_date)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS platform_theme_settings (id INTEGER PRIMARY KEY CHECK(id=1),active_theme_key TEXT NOT NULL DEFAULT 'AUTO',updated_by TEXT,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("INSERT OR IGNORE INTO platform_theme_settings(id,active_theme_key) VALUES (1,'AUTO')").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS site_theme_migrations (migration_key TEXT PRIMARY KEY,applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    const legacyMigration=await db.prepare("SELECT migration_key FROM site_theme_migrations WHERE migration_key='legacy-platform-seasonal-v1'").first();
    if(!legacyMigration){
     try{await db.prepare("INSERT OR IGNORE INTO site_theme_schedules(id,festival,style_id,enabled,start_date,end_date,updated_by,created_at) SELECT id,CASE theme_key WHEN 'SANTA' THEN 'CHRISTMAS' WHEN 'KITE' THEN 'KITE_FESTIVAL' ELSE substr(theme_key,1,length(theme_key)-3) END,CASE WHEN theme_key IN ('SANTA','KITE','HOLI','DIWALI','EID','NEW_YEAR') THEN 1 ELSE CAST(substr(theme_key,-2) AS INTEGER) END,enabled,start_date,end_date,updated_by,created_at FROM platform_seasonal_theme_schedules").run()}catch(e){if(!/no such table/i.test(e.message||""))throw e;}
     await db.prepare("INSERT OR IGNORE INTO site_theme_migrations(migration_key) VALUES ('legacy-platform-seasonal-v1')").run();
    }
    if(request.method==="GET"){
     const [rows,setting]=await Promise.all([db.prepare("SELECT id,festival,style_id,enabled,start_date,end_date,updated_at FROM site_theme_schedules ORDER BY start_date,created_at").all(),db.prepare("SELECT active_theme_key,updated_at FROM platform_theme_settings WHERE id=1").first()]);
     const schedules=(rows.results||[]).map(x=>({...x,theme_key:String(x.festival).toUpperCase()+"_"+String(x.style_id).padStart(2,"0")}));
     return json({schedules,active_theme_key:setting?.active_theme_key||"AUTO",updated_at:setting?.updated_at||null});
    }
    if(request.method==="POST"){
     const b=await request.json().catch(()=>null);if(!b||typeof b!=="object"||!Array.isArray(b.schedules))return json({error:"Send a seasonal schedule list."},400);
     if(b.schedules.length>24)return json({error:"A maximum of 24 seasonal schedules is allowed."},400);
     const families=["CHRISTMAS","KITE_FESTIVAL","HOLI","DIWALI","EID","NEW_YEAR","NAVRATRI","GANESH","ONAM","PONGAL","RAKSHA_BANDHAN","VALENTINE","JANMASHTAMI"];
     const allowed=new Set(families.flatMap(f=>Array.from({length:10},(_,i)=>f+"_"+String(i+1).padStart(2,"0"))));
     const activeThemeKey=String(b.active_theme_key||"AUTO");
     if(activeThemeKey!=="AUTO"&&activeThemeKey!=="LUXURY_SILVER"&&!allowed.has(activeThemeKey))return json({error:"Choose a supported User Panel theme."},400);
     const validDate=v=>typeof v==="string"&&v.length===10&&v[4]==="-"&&v[7]==="-"&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
     const rows=[];
     for(const item of b.schedules){
      if(!item||typeof item!=="object")return json({error:"Each schedule must be a valid object."},400);
      let key=String(item.theme_key||"").toUpperCase(),festival=String(item.festival||"").toUpperCase(),styleId=Number(item.style_id??item.styleId??0);
      if(key){const m=key.match(/^([A-Z_]+)_(0[1-9]|10)$/);if(!m)return json({error:"Choose a supported festival and style."},400);festival=m[1];styleId=Number(m[2]);}
      const start=String(item.start_date||""),end=String(item.end_date||""),enabled=item.enabled!==false&&Number(item.enabled)!==0;
      if(!families.includes(festival)||!Number.isInteger(styleId)||styleId<1||styleId>10)return json({error:"Choose a supported festival style (01–10)."},400);
      if(!validDate(start)||!validDate(end)||end<start)return json({error:"Every schedule needs valid start and end dates; end date cannot be earlier than start date."},400);
      rows.push({festival,styleId,start,end,enabled});
     }
     const active=rows.filter(x=>x.enabled).sort((x,y)=>x.start.localeCompare(y.start));
     for(let i=1;i<active.length;i++)if(active[i].start<=active[i-1].end)return json({error:"Enabled festival schedules cannot overlap. Adjust the dates so each festival has its own period."},409);
     const statements=[db.prepare("DELETE FROM site_theme_schedules"),db.prepare("UPDATE platform_theme_settings SET active_theme_key=?,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=1").bind(activeThemeKey,user.id)];
     for(const row of rows)statements.push(db.prepare("INSERT INTO site_theme_schedules(id,festival,style_id,enabled,start_date,end_date,updated_by) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),row.festival,row.styleId,row.enabled?1:0,row.start,row.end,user.id));
     statements.push(db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"USER_THEME_SCHEDULE_UPDATED","PLATFORM_SETTING","site_theme_schedules",JSON.stringify({active_theme_key:activeThemeKey,schedule_count:rows.length,enabled_count:active.length,festivals:rows.map(x=>x.festival+"_"+String(x.styleId).padStart(2,"0"))})));
     await db.batch(statements);
     const saved=await db.prepare("SELECT id,festival,style_id,enabled,start_date,end_date,updated_at FROM site_theme_schedules ORDER BY start_date,created_at").all();
     return json({success:true,schedules:(saved.results||[]).map(x=>({...x,theme_key:x.festival+"_"+String(x.style_id).padStart(2,"0")})),active_theme_key:activeThemeKey,updated_at:new Date().toISOString()});
    }
    return json({error:"Method not allowed."},405);
   }

   if(route==="primary-admin/request-inbox"){
    const staffCanView=staffAccess?.status==="ACTIVE"&&staffPermissions.includes("requests.view");
    if(!ownerAccess&&!staffCanView)return json({error:"Request inbox permission is required."},403);
    await db.prepare("CREATE TABLE IF NOT EXISTS primary_admin_request_reads (user_id TEXT NOT NULL,request_type TEXT NOT NULL,request_id TEXT NOT NULL,read_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,request_type,request_id))").run();
    if(request.method==="POST"){
     let body={};try{body=await request.json()}catch{return json({error:"Invalid request body."},400)}
     if(body.all===true){
      if(!Array.isArray(body.items)||body.items.length>400)return json({error:"Send the visible notification IDs to mark as read."},400);
      const allowedTypes=["ACCOUNT_CLOSURE","SUPPORT_TICKET","VIP_MEMBERSHIP","MEMBERSHIP_ENQUIRY","MEMBERSHIP_PAYMENT_REQUEST","CREATOR_VERIFICATION","CREATOR_BIO_VERIFICATION","AUDIENCE_VERIFICATION","CREATOR_FEEDBACK","EARN_PROOF","MARKETPLACE_BRAND"];
      const statements=[];
      for(const item of body.items){const id=String(item?.id||"").trim(),type=String(item?.type||"").trim().toUpperCase();if(!id||id.length>128||!allowedTypes.includes(type))return json({error:"A notification ID or type is invalid."},400);statements.push(db.prepare("INSERT INTO primary_admin_request_reads (user_id,request_type,request_id) VALUES (?,?,?) ON CONFLICT(user_id,request_type,request_id) DO UPDATE SET read_at=CURRENT_TIMESTAMP").bind(user.id,type,id));if(type==="MARKETPLACE_BRAND")statements.push(db.prepare("UPDATE marketplace_admin_notifications SET read_at=CURRENT_TIMESTAMP WHERE id=? AND admin_user_id=? AND read_at IS NULL").bind(id,user.id));}
      if(statements.length)await db.batch(statements);
      return json({success:true,marked_read:statements.length});
     }
     const id=String(body.id||"").trim(),type=String(body.type||"").trim().toUpperCase();
     if(!id||id.length>128||!["ACCOUNT_CLOSURE","SUPPORT_TICKET","VIP_MEMBERSHIP","MEMBERSHIP_ENQUIRY","MEMBERSHIP_PAYMENT_REQUEST","CREATOR_VERIFICATION","CREATOR_BIO_VERIFICATION","AUDIENCE_VERIFICATION","CREATOR_FEEDBACK","EARN_PROOF","MARKETPLACE_BRAND"].includes(type))return json({error:"Choose a valid request notification."},400);
     await db.prepare("INSERT INTO primary_admin_request_reads (user_id,request_type,request_id) VALUES (?,?,?) ON CONFLICT(user_id,request_type,request_id) DO UPDATE SET read_at=CURRENT_TIMESTAMP").bind(user.id,type,id).run();
     if(type==="MEMBERSHIP_PAYMENT_REQUEST")await db.prepare("UPDATE primary_admin_membership_notifications SET read_at=CURRENT_TIMESTAMP WHERE request_id=? AND read_at IS NULL").bind(id).run();
     if(type==="MARKETPLACE_BRAND")await db.prepare("UPDATE marketplace_admin_notifications SET read_at=CURRENT_TIMESTAMP WHERE id=? AND admin_user_id=? AND read_at IS NULL").bind(id,user.id).run();
     return json({success:true,read:true});
    }
    if(request.method!=="GET")return json({error:"Method not allowed."},405);
    await ensureMembershipEnquirySchema(db);
    await db.prepare("CREATE TABLE IF NOT EXISTS account_closure_requests (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),reason TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'PENDING',review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS support_tickets (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,subject TEXT NOT NULL,category TEXT NOT NULL,message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'OPEN',owner_reply TEXT NOT NULL DEFAULT '',replied_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    // Same D1 table used by /api/marketplace/audience-verification.
    // Create it here too, so the Owner inbox works even before the marketplace page is opened.
    await db.prepare("CREATE TABLE IF NOT EXISTS creator_audience_verifications (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,profile_url TEXT NOT NULL,claimed_count INTEGER NOT NULL DEFAULT 0,verified_count INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'PENDING',review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,reviewed_at TEXT,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS marketplace_admin_notifications (id TEXT PRIMARY KEY,admin_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,brand_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS marketplace_brand_profiles (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,business_name TEXT NOT NULL,website_url TEXT NOT NULL,country_code TEXT NOT NULL,business_type TEXT NOT NULL,contact_name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'PENDING',review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    if(ownerAccess)await db.prepare("INSERT INTO marketplace_admin_notifications(id,admin_user_id,brand_user_id,title,message) SELECT lower(hex(randomblob(16))),pa.user_id,b.user_id,'New brand registration awaiting review',b.business_name||' has a pending brand profile awaiting Primary Super Admin review.' FROM primary_admins pa JOIN marketplace_brand_profiles b ON b.status='PENDING' WHERE pa.status='ACTIVE' AND pa.user_id=? AND NOT EXISTS(SELECT 1 FROM marketplace_admin_notifications n WHERE n.admin_user_id=pa.user_id AND n.brand_user_id=b.user_id AND n.title='New brand registration awaiting review')").bind(user.id).run();
    const items=[];
    const collect=async(type,title,href,sql)=>{try{const result=await db.prepare(sql).all();for(const row of result.results||[])items.push({type,title,href,...row});}catch(error){/* Optional feature tables are created by their owning modules. */}};
    await Promise.all([
     collect("ACCOUNT_CLOSURE","Account closure request","/primary-admin.html#ownerPrivacyRequestsSection","SELECT r.id,r.user_id,u.email,u.display_name,r.created_at,r.reason AS details,'PENDING' AS status FROM account_closure_requests r JOIN users u ON u.id=r.user_id WHERE r.status='PENDING' AND u.role='USER' AND NOT EXISTS(SELECT 1 FROM staff_role_assignments s WHERE s.user_id=u.id) AND NOT EXISTS(SELECT 1 FROM primary_admins p WHERE p.user_id=u.id) ORDER BY r.created_at DESC LIMIT 100"),
     collect("SUPPORT_TICKET","Support ticket","/primary-admin.html#ownerSupportTicketsSection","SELECT t.id,t.user_id,u.email,u.display_name,t.created_at,t.subject,t.category,t.message AS details,t.status FROM support_tickets t JOIN users u ON u.id=t.user_id WHERE t.status IN ('OPEN','IN_PROGRESS','WAITING_USER') AND u.role='USER' ORDER BY t.created_at DESC LIMIT 100"),
     collect("VIP_MEMBERSHIP","VIP membership payment","/primary-admin.html#membershipEnquirySection","SELECT r.id,r.user_id,r.user_email AS email,u.display_name,r.created_at,r.plan_name AS subject,(r.payment_method||' · Ref: '||r.utr_number) AS details,r.status FROM membership_requests r JOIN users u ON u.id=r.user_id WHERE r.status='pending' ORDER BY r.created_at DESC LIMIT 100"),
     collect("MEMBERSHIP_PAYMENT_REQUEST","Membership payment request","/primary-admin.html#globalMembershipRequestList","SELECT r.id,r.user_id,u.email,u.display_name,r.updated_at AS created_at,r.updated_at AS request_updated_at,r.plan_name_snapshot AS subject,(c.country_name||' · '||r.currency_code||' · '||printf('%.2f',r.amount_minor/100.0)||' '||r.currency_code||' · '||r.status) AS details,r.status FROM membership_payment_requests r JOIN users u ON u.id=r.user_id JOIN payment_countries c ON c.country_code=r.country_code WHERE r.status IN ('AWAITING_OWNER_DETAILS','AWAITING_USER_PAYMENT','PROOF_SUBMITTED','UNDER_REVIEW') ORDER BY r.created_at DESC LIMIT 100"),
     collect("MEMBERSHIP_ENQUIRY","Membership enquiry","/primary-admin.html#membershipEnquirySection","SELECT m.id,m.user_id,u.email,u.display_name,m.created_at,m.plan_key AS subject,m.message AS details,'pending' AS status FROM membership_enquiries m JOIN users u ON u.id=m.user_id WHERE m.status IN ('NEW','CONTACTED') ORDER BY m.created_at DESC LIMIT 100"),
     collect("CREATOR_VERIFICATION","Creator verification","/primary-admin.html#rewardSection","SELECT r.id,r.user_id,u.email,u.display_name,r.created_at,'Creator profile verification' AS subject,r.proof_url AS details,r.status FROM creator_verification_requests r JOIN users u ON u.id=r.user_id WHERE r.status='PENDING' ORDER BY r.created_at DESC LIMIT 100"),
     collect("CREATOR_BIO_VERIFICATION","Social account ownership request","/creator-feedback.html#ownerPanel","SELECT v.id,v.user_id,u.email,u.display_name,v.created_at,(UPPER(v.platform)||' · Social profile ownership') AS subject,v.profile_url AS details,v.status FROM social_bio_verifications v JOIN users u ON u.id=v.user_id WHERE v.status='PENDING' ORDER BY v.created_at DESC LIMIT 100"),
     (async()=>{const result=await db.prepare("SELECT v.user_id AS id,v.user_id,u.email,u.display_name,v.updated_at AS created_at,'Follower verification · claimed '||v.claimed_count AS subject,v.profile_url AS details,v.status FROM creator_audience_verifications v JOIN users u ON u.id=v.user_id WHERE v.status='PENDING' AND u.role='USER' ORDER BY v.updated_at DESC LIMIT 100").all();for(const row of result.results||[])items.push({type:"AUDIENCE_VERIFICATION",title:"Follower verification request",href:"/marketplace-admin.html#audienceQueue",...row});})(),
     collect("CREATOR_FEEDBACK","Creator proof review","/creator-feedback.html#ownerPanel","SELECT f.id,f.user_id,u.email,u.display_name,f.created_at,f.kind AS subject,COALESCE(NULLIF(f.target_url,''),f.proof_url)||' · '||f.feedback AS details,f.status FROM creator_feedback_submissions f JOIN users u ON u.id=f.user_id WHERE f.status='PENDING' ORDER BY f.created_at DESC LIMIT 100"),
     collect("EARN_PROOF","Earn Center proof submission","/earn-center-admin.html","SELECT a.id,a.creator_id AS user_id,u.email,u.display_name,a.submitted_at AS created_at,c.title AS subject,a.proof_url||' · '||a.proof_note AS details,a.status FROM earn_applications a JOIN earn_campaigns c ON c.id=a.campaign_id JOIN users u ON u.id=a.creator_id WHERE a.status='SUBMITTED' ORDER BY a.submitted_at DESC LIMIT 100"),
     (async()=>{const result=await db.prepare("SELECT n.id,n.brand_user_id AS user_id,u.email,u.display_name,n.created_at,n.title AS subject,n.message AS details,n.read_at,'PENDING' AS status FROM marketplace_admin_notifications n LEFT JOIN users u ON u.id=n.brand_user_id WHERE n.admin_user_id=? ORDER BY n.created_at DESC LIMIT 100").bind(user.id).all();for(const row of result.results||[]){const raw=(row.subject+" "+row.details).toLowerCase(),href=raw.includes("awaiting authorization review")||raw.includes("third-party campaign")?"/marketplace-admin.html#authorizationReview":raw.includes("owned brand")?"/marketplace-admin.html#ownedBrandReview":raw.includes("campaign")?"/marketplace-admin.html#campaignListSection":"/marketplace-admin.html#brandReview";items.push({type:"MARKETPLACE_BRAND",title:row.subject,href,...row});}})()
    ]);
    items.sort((a,b)=>String(b.created_at||"").localeCompare(String(a.created_at||"")));
    const reads=await db.prepare("SELECT request_type,request_id,read_at FROM primary_admin_request_reads WHERE user_id=?").bind(user.id).all();
    const readMap=new Map((reads.results||[]).map(row=>[row.request_type+"|"+row.request_id,row.read_at]));
    for(const item of items){const readAt=readMap.get(String(item.type)+"|"+String(item.id))||null;if(item.type==="MARKETPLACE_BRAND")item.read_at=item.read_at||readAt;else item.read_at=item.type==="MEMBERSHIP_PAYMENT_REQUEST"&&item.status==="PROOF_SUBMITTED"&&(!readAt||String(readAt)<String(item.request_updated_at))?null:readAt;}
    return json({items:items.slice(0,400),pending_count:items.length,unread_count:items.filter(item=>!item.read_at).length,generated_at:new Date().toISOString(),can_review:!!ownerAccess});
   }
   if(route==="primary-admin/seasonal-theme"){
 if(!ownerAccess)return json({error:"Seasonal theme controls are reserved for the Primary Super Admin."},403);
 await db.prepare("CREATE TABLE IF NOT EXISTS platform_seasonal_theme_schedules (id TEXT PRIMARY KEY,theme_key TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,start_date TEXT NOT NULL,end_date TEXT NOT NULL,updated_by TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS platform_theme_settings (id INTEGER PRIMARY KEY CHECK(id=1),active_theme_key TEXT NOT NULL DEFAULT 'AUTO',updated_by TEXT,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("INSERT OR IGNORE INTO platform_theme_settings(id,active_theme_key) VALUES (1,'AUTO')").run();
 if(request.method==="GET"){
  const [schedules,setting]=await Promise.all([
   db.prepare("SELECT theme_key,enabled,start_date,end_date FROM platform_seasonal_theme_schedules ORDER BY start_date ASC,created_at ASC").all(),
   db.prepare("SELECT active_theme_key,updated_at FROM platform_theme_settings WHERE id=1").first()
  ]);
  return json({schedules:schedules.results||[],active_theme_key:setting?.active_theme_key||"AUTO",updated_at:setting?.updated_at||null});
 }
 if(request.method==="PUT"){
  const b=await request.json().catch(()=>null);if(!b||typeof b!=="object"||!Array.isArray(b.schedules))return json({error:"Send a seasonal schedule list."},400);
  if(b.schedules.length>24)return json({error:"A maximum of 24 seasonal schedules is allowed."},400);
  const allowedThemes=["SANTA","KITE","HOLI","DIWALI","EID","NEW_YEAR",...["CHRISTMAS","KITE_FESTIVAL","HOLI","DIWALI","EID","NEW_YEAR","NAVRATRI","GANESH","ONAM","PONGAL","RAKSHA_BANDHAN","VALENTINE","JANMASHTAMI"].flatMap(prefix=>Array.from({length:10},(_,i)=>prefix+"_"+String(i+1).padStart(2,"0")))];
  const activeThemeKey=String(b.active_theme_key||"AUTO");
  if(activeThemeKey!=="AUTO"&&activeThemeKey!=="LUXURY_SILVER"&&!allowedThemes.includes(activeThemeKey))return json({error:"Choose a supported User Panel theme."},400);
  const validDate=v=>typeof v==="string"&&v.length===10&&v[4]==="-"&&v[7]==="-"&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
  const rows=[];
  for(const item of b.schedules){
   if(!item||typeof item!=="object")return json({error:"Each schedule must be a valid object."},400);
   const theme=String(item.theme_key||""),start=String(item.start_date||""),end=String(item.end_date||""),enabled=item.enabled!==false;
   if(!allowedThemes.includes(theme))return json({error:"Choose a supported seasonal theme."},400);
   if(!validDate(start)||!validDate(end)||end<start)return json({error:"Every seasonal theme needs valid start and end dates; end date cannot be earlier than start date."},400);
   rows.push({theme,start,end,enabled});
  }
  const active=rows.filter(x=>x.enabled).sort((x,y)=>x.start.localeCompare(y.start));
  for(let i=1;i<active.length;i++)if(active[i].start<=active[i-1].end)return json({error:"Enabled seasonal schedules cannot overlap. Adjust the dates so each festival has its own period."},409);
  const statements=[db.prepare("DELETE FROM platform_seasonal_theme_schedules"),db.prepare("UPDATE platform_theme_settings SET active_theme_key=?,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=1").bind(activeThemeKey,user.id)];
  for(const row of rows)statements.push(db.prepare("INSERT INTO platform_seasonal_theme_schedules (id,theme_key,enabled,start_date,end_date,updated_by) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),row.theme,row.enabled?1:0,row.start,row.end,user.id));
  statements.push(db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"USER_THEME_SETTINGS_UPDATED","PLATFORM_SETTING","platform_theme_settings",JSON.stringify({active_theme_key:activeThemeKey,schedule_count:rows.length,enabled_count:active.length,themes:rows.map(x=>x.theme)})));
  await db.batch(statements);
  const [saved,setting]=await Promise.all([
   db.prepare("SELECT theme_key,enabled,start_date,end_date FROM platform_seasonal_theme_schedules ORDER BY start_date ASC,created_at ASC").all(),
   db.prepare("SELECT active_theme_key,updated_at FROM platform_theme_settings WHERE id=1").first()
  ]);
  return json({success:true,schedules:saved.results||[],active_theme_key:setting?.active_theme_key||"AUTO",updated_at:setting?.updated_at||null});
 }
 return json({error:"Method not allowed."},405);
}
const permissionByRoute={"primary-admin/request-inbox":{"GET":"requests.view","POST":"requests.view"},"primary-admin/usage":{"GET":"usage.view"},"primary-admin/audit":{"GET":"audit.view"},"primary-admin/plans":{"GET":"plans.view"},"primary-admin/users":{"GET":["users.view","users.status.manage","users.plan.manage"]},"primary-admin/user-details":{"GET":["users.view","users.status.manage","users.plan.manage"]},"primary-admin/usage-policy":{"PUT":"usage.manage"},"primary-admin/plan":{"PUT":"plans.manage"},"primary-admin/user-status":{"PUT":"users.status.manage"},"primary-admin/entitlement":{"PUT":"users.plan.manage"}};
   if(!ownerAccess&&route!=="brand-portfolio"){const required=permissionByRoute[route]?.[request.method],allowed=Array.isArray(required)?required.some(p=>staffPermissions.includes(p)):!!required&&staffPermissions.includes(required);if(!staffAccess||staffAccess.status!=="ACTIVE"||!allowed)return json({error:"You do not have permission to perform this action."},403);}
   if(route==="primary-admin/payment-settings"){
    if(!ownerAccess)return json({error:"Payment receiving settings are reserved for the Primary Owner."},403);
    if(request.method==="GET"){
     await db.prepare("INSERT OR IGNORE INTO vip_payment_settings(id) VALUES (1)").run();
     const settings=await db.prepare("SELECT upi_id,upi_qr_url,account_holder_name,bank_name,account_number,ifsc_code,swift_code,updated_at FROM vip_payment_settings WHERE id=1").first();
     if(!settings)return json({error:"Payment receiving settings could not be loaded from D1."},503);
     return json({settings});
    }
    if(request.method==="PUT"){
     const b=await request.json().catch(()=>null);if(!b||typeof b!=="object")return json({error:"Enter valid receiving details."},400);
     const upiId=String(b.upi_id||"").trim().slice(0,120),qr=String(b.upi_qr_url||"").trim().slice(0,1000),holder=String(b.account_holder_name||"").trim().slice(0,120),bank=String(b.bank_name||"").trim().slice(0,120),account=String(b.account_number||"").trim().slice(0,80),ifsc=String(b.ifsc_code||"").trim().toUpperCase().slice(0,20),swift=String(b.swift_code||"").trim().toUpperCase().slice(0,20);
     if(upiId&&!/^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,60}$/.test(upiId))return json({error:"Enter a valid UPI ID, for example name@upi."},400);
     if(qr){let u;try{u=new URL(qr)}catch{return json({error:"QR image URL must be a valid HTTPS URL."},400)}if(u.protocol!=="https:"||u.username||u.password)return json({error:"QR image URL must use HTTPS."},400)}
     if([holder,bank,account,ifsc,swift].some(Boolean)&&(!holder||!bank||!account||!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)||!swift||!/^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(swift)))return json({error:"Complete the bank holder, bank, account number, valid IFSC and valid SWIFT code."},400);
     await db.prepare("INSERT INTO vip_payment_settings(id,upi_id,upi_qr_url,account_holder_name,bank_name,account_number,ifsc_code,swift_code,updated_by,updated_at) VALUES(1,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(id) DO UPDATE SET upi_id=excluded.upi_id,upi_qr_url=excluded.upi_qr_url,account_holder_name=excluded.account_holder_name,bank_name=excluded.bank_name,account_number=excluded.account_number,ifsc_code=excluded.ifsc_code,swift_code=excluded.swift_code,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP").bind(upiId,qr,holder,bank,account,ifsc,swift,user.id).run();
     const saved=await db.prepare("SELECT upi_id,upi_qr_url,account_holder_name,bank_name,account_number,ifsc_code,swift_code,updated_at FROM vip_payment_settings WHERE id=1").first();
     if(!saved||saved.upi_id!==upiId||saved.upi_qr_url!==qr||saved.account_holder_name!==holder||saved.bank_name!==bank||saved.account_number!==account||saved.ifsc_code!==ifsc||saved.swift_code!==swift)throw new Error("Payment receiving details could not be verified after saving.");
     await db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"VIP_PAYMENT_RECEIVING_DETAILS_UPDATED","PLATFORM_SETTING","vip_payment_settings",JSON.stringify({upi_configured:!!upiId,qr_configured:!!qr,bank_configured:!!(holder&&bank&&account&&ifsc),swift_configured:!!swift})).run();
     return json({success:true,settings:saved});
    }
    return json({error:"Method not allowed."},405);
   }
      if(route==="primary-admin/campaign-reports"){
    if(!ownerAccess)return json({error:"Campaign report moderation is reserved for the Primary Super Admin."},403);
    await db.prepare("CREATE TABLE IF NOT EXISTS campaign_reports (id TEXT PRIMARY KEY,campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,visitor_token TEXT NOT NULL,reason TEXT NOT NULL,details TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','REVIEWING','ACTIONED','DISMISSED')),review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(campaign_id,visitor_token))").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_campaign_reports_status_created ON campaign_reports(status,created_at DESC)").run();
    if(request.method==="GET"){
     const status=String(url.searchParams.get("status")||"").toUpperCase(),q=String(url.searchParams.get("q")||"").trim().slice(0,120);
     const where=["u.role='USER'","NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id)","NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)"],values=[];
     if(["OPEN","REVIEWING","ACTIONED","DISMISSED"].includes(status)){where.push("r.status=?");values.push(status);}
     if(q){where.push("(c.name LIKE ? OR c.id LIKE ? OR r.details LIKE ? OR u.email LIKE ? OR u.display_name LIKE ?)");const term="%"+q+"%";values.push(term,term,term,term,term);}
     const rows=await db.prepare("SELECT r.id,r.campaign_id,r.reason,r.details,r.status,r.review_note,r.created_at,r.updated_at,r.reviewed_at,c.name AS campaign_name,c.status AS campaign_status,c.post_url,u.id AS owner_id,u.email AS owner_email,u.display_name AS owner_name FROM campaign_reports r INNER JOIN campaigns c ON c.id=r.campaign_id INNER JOIN users u ON u.id=c.owner_id WHERE "+where.join(" AND ")+" ORDER BY CASE r.status WHEN 'OPEN' THEN 0 WHEN 'REVIEWING' THEN 1 WHEN 'ACTIONED' THEN 2 ELSE 3 END,r.created_at DESC LIMIT 200").bind(...values).all();
     const summary=await db.prepare("SELECT r.status,COUNT(*) AS total FROM campaign_reports r INNER JOIN campaigns c ON c.id=r.campaign_id INNER JOIN users u ON u.id=c.owner_id WHERE u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id) GROUP BY r.status").all();
     return json({reports:rows.results||[],summary:Object.fromEntries((summary.results||[]).map(x=>[x.status,Number(x.total||0)]))});
    }
    if(request.method==="PATCH"){
     const body=await request.json().catch(()=>null),id=String(body?.id||"").trim(),status=String(body?.status||"").toUpperCase(),reviewNote=String(body?.review_note||"").trim(),campaignAction=String(body?.campaign_action||"").toUpperCase();
     if(!/^[a-f0-9-]{36}$/i.test(id)||!["OPEN","REVIEWING","ACTIONED","DISMISSED"].includes(status))return json({error:"Choose a valid campaign report and review status."},400);
     if(reviewNote.length>1000)return json({error:"Review note must be 1,000 characters or fewer."},400);
     if(campaignAction&&!["PAUSE"].includes(campaignAction))return json({error:"Unsupported moderation action."},400);
     const report=await db.prepare("SELECT r.id,r.campaign_id,r.status,c.name AS campaign_name,c.status AS campaign_status,c.owner_id FROM campaign_reports r INNER JOIN campaigns c ON c.id=r.campaign_id INNER JOIN users u ON u.id=c.owner_id WHERE r.id=? AND u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)").bind(id).first();
     if(!report)return json({error:"Campaign report not found."},404);
     if(campaignAction==="PAUSE"&&report.campaign_status==="ACTIVE")await db.prepare("UPDATE campaigns SET status='PAUSED',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='ACTIVE'").bind(report.campaign_id).run();
     await db.prepare("UPDATE campaign_reports SET status=?,review_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,reviewNote,user.id,id).run();
     await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,campaignAction==="PAUSE"?"CAMPAIGN_REPORT_ACTIONED":"CAMPAIGN_REPORT_REVIEWED","CAMPAIGN_REPORT",id,JSON.stringify({campaign_id:report.campaign_id,campaign_name:report.campaign_name,previous_status:report.status,status,review_note:reviewNote,campaign_action:campaignAction||null,owner_id:report.owner_id})).run();
     return json({success:true,report_id:id,status,campaign_paused:campaignAction==="PAUSE"&&report.campaign_status==="ACTIVE"});
    }
    return json({error:"Method not allowed."},405);
   }
if(route==="primary-admin/support-tickets"){
    if(!ownerAccess)return json({error:"Support inbox access is reserved for the Primary Super Admin."},403);
    await db.prepare("CREATE TABLE IF NOT EXISTS support_tickets (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,subject TEXT NOT NULL,category TEXT NOT NULL,message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','IN_PROGRESS','WAITING_USER','RESOLVED')),owner_reply TEXT NOT NULL DEFAULT '',replied_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_support_tickets_user_created ON support_tickets(user_id,created_at DESC)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS support_ticket_messages (id TEXT PRIMARY KEY,ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,sender_role TEXT NOT NULL CHECK(sender_role IN ('USER','PRIMARY_SUPER_ADMIN')),sender_id TEXT NOT NULL,message TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_ticket_created ON support_ticket_messages(ticket_id,created_at)").run();
   await db.prepare("INSERT INTO support_ticket_messages (id,ticket_id,sender_role,sender_id,message,created_at) SELECT lower(hex(randomblob(16))),id,'PRIMARY_SUPER_ADMIN','legacy',owner_reply,COALESCE(replied_at,updated_at,created_at) FROM support_tickets WHERE trim(COALESCE(owner_reply,''))<>'' AND NOT EXISTS (SELECT 1 FROM support_ticket_messages m WHERE m.ticket_id=support_tickets.id)").run();
    if(request.method==="GET"){
     const status=String(url.searchParams.get("status")||"").toUpperCase(),q=String(url.searchParams.get("q")||"").trim().slice(0,120);
     const where=["u.role='USER'","NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id)","NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)"],values=[];
     if(["OPEN","IN_PROGRESS","WAITING_USER","RESOLVED"].includes(status)){where.push("t.status=?");values.push(status)}
     if(q){where.push("(t.subject LIKE ? OR t.message LIKE ? OR u.email LIKE ? OR u.display_name LIKE ?)");const term="%"+q+"%";values.push(term,term,term,term)}
     const rows=await db.prepare("SELECT t.id,t.user_id,t.subject,t.category,t.message,t.status,t.owner_reply,t.replied_at,t.created_at,t.updated_at,u.email,u.display_name FROM support_tickets t INNER JOIN users u ON u.id=t.user_id WHERE "+where.join(" AND ")+" ORDER BY CASE t.status WHEN 'OPEN' THEN 0 WHEN 'IN_PROGRESS' THEN 1 WHEN 'WAITING_USER' THEN 2 ELSE 3 END,t.updated_at DESC LIMIT 200").bind(...values).all();
     const summary=await db.prepare("SELECT status,COUNT(*) AS total FROM support_tickets GROUP BY status").all();
     const messages=await db.prepare("SELECT m.id,m.ticket_id,m.sender_role,m.message,m.created_at FROM support_ticket_messages m INNER JOIN support_tickets t ON t.id=m.ticket_id INNER JOIN users u ON u.id=t.user_id WHERE u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id) ORDER BY m.created_at,m.rowid LIMIT 5000").all();
     return json({tickets:rows.results||[],messages:messages.results||[],summary:Object.fromEntries((summary.results||[]).map(x=>[x.status,Number(x.total||0)]))});
    }
    if(request.method==="PATCH"){
     const body=await request.json().catch(()=>null),id=String(body?.id||"").trim(),reply=String(body?.reply||"").trim(),status=String(body?.status||"").toUpperCase();
     if(!id||id.length>100)return json({error:"Choose a valid support request."},400);
     if(reply.length>3000)return json({error:"Reply must be 3000 characters or fewer."},400);
     if(!["OPEN","IN_PROGRESS","WAITING_USER","RESOLVED"].includes(status))return json({error:"Choose a valid support status."},400);
     const prior=await db.prepare("SELECT t.user_id,t.subject,t.owner_reply,t.status FROM support_tickets t INNER JOIN users u ON u.id=t.user_id WHERE t.id=? AND u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)").bind(id).first();
     if(!prior)return json({error:"Support request not found."},404);
     const changed=await db.prepare("UPDATE support_tickets SET owner_reply=CASE WHEN ?<>'' THEN ? ELSE owner_reply END,replied_at=CASE WHEN ?<>'' THEN CURRENT_TIMESTAMP ELSE replied_at END,status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(reply,reply,reply,status,id).run();
     if(!(changed.meta?.changes>0))return json({error:"Support request could not be updated."},409);
     if(reply&&reply!==String(prior.owner_reply||"")){
      await db.prepare("INSERT INTO support_ticket_messages (id,ticket_id,sender_role,sender_id,message) VALUES (?,?,'PRIMARY_SUPER_ADMIN',?,?)").bind(crypto.randomUUID(),id,user.id,reply).run();
     }
     if(reply!==String(prior.owner_reply||"")||status!==prior.status){
      await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
      const announcementId=crypto.randomUUID(),title="Support update: "+String(prior.subject||"Your request").slice(0,80),message=reply||("Your support request status changed to "+status.replaceAll("_"," ").toLowerCase()+".");
      await db.batch([
       db.prepare("INSERT INTO platform_announcements (id,title,message,category,created_by,recipient_count) VALUES (?,?,?,'IMPORTANT',?,1)").bind(announcementId,title,message,user.id),
       db.prepare("INSERT INTO platform_notifications (id,user_id,announcement_id,title,message,category) VALUES (?,?,?, ?,?,'IMPORTANT')").bind(crypto.randomUUID(),prior.user_id,announcementId,title,message),
       db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),prior.user_id,"SUPPORT_REQUEST_UPDATED","SUPPORT_TICKET",id,JSON.stringify({status,reply_received:!!(reply&&reply!==String(prior.owner_reply||""))})),
       db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"SUPPORT_TICKET_UPDATED","SUPPORT_TICKET",id,JSON.stringify({user_id:prior.user_id,status,reply_sent:!!(reply&&reply!==String(prior.owner_reply||""))}))
      ]);
     }
     return json({success:true,notified:reply!==String(prior.owner_reply||"")||status!==prior.status});
    }
    return json({error:"Method not allowed."},405);
   }
   if(route==="primary-admin/campaign-report"){
    if(!ownerAccess)return json({error:"Campaign reporting is reserved for the Primary Super Admin."},403);
    if(request.method!=="GET")return json({error:"Method not allowed."},405);
    await ensureCampaignReferralSchema(db);
    await db.prepare("CREATE TABLE IF NOT EXISTS social_publish_history (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,campaign_id TEXT,provider TEXT NOT NULL,account_id TEXT NOT NULL,account_name TEXT NOT NULL DEFAULT '',published INTEGER NOT NULL DEFAULT 0,post_url TEXT,error TEXT,http_status INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS social_publish_schedules (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,campaign_id TEXT,targets_json TEXT NOT NULL,payload_json TEXT NOT NULL,scheduled_at TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'QUEUED',attempts INTEGER NOT NULL DEFAULT 0,last_error TEXT,finished_at TEXT,lease_until INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    const iso=(v)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
    const today=new Date().toISOString().slice(0,10),defaultFrom=new Date(Date.now()-29*86400000).toISOString().slice(0,10);
    const from=String(url.searchParams.get("from")||defaultFrom),to=String(url.searchParams.get("to")||today);
    if(!iso(from)||!iso(to)||from>to)return json({error:"Choose a valid date range."},400);
    if((Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z"))/86400000>365)return json({error:"Report range cannot exceed 366 days."},400);
    const eligible="u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)";
    const [campaigns,dailyRef,dailyPost,providers,taskRows,publish,scheduleRows]=await Promise.all([
     db.prepare("SELECT c.id,c.name,c.status,u.display_name AS owner_name,u.email AS owner_email,(SELECT COUNT(*) FROM campaign_referral_clicks r WHERE r.campaign_id=c.id AND date(r.created_at) BETWEEN ? AND ?) AS referral_visits,(SELECT COUNT(*) FROM campaign_post_clicks p WHERE p.campaign_id=c.id AND date(p.created_at) BETWEEN ? AND ?) AS post_clicks,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id) AS tasks,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status='DONE') AS completed_tasks,(SELECT COUNT(*) FROM social_publish_history h WHERE h.campaign_id=c.id AND date(h.created_at) BETWEEN ? AND ?) AS publish_attempts,(SELECT COUNT(*) FROM social_publish_history h WHERE h.campaign_id=c.id AND h.published=1 AND date(h.created_at) BETWEEN ? AND ?) AS published_posts,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status<>'DONE' AND t.due_date IS NOT NULL AND t.due_date<date('now')) AS overdue_tasks,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status<>'DONE' AND t.review_due_date IS NOT NULL AND t.review_due_date<date('now')) AS overdue_reviews,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status<>'DONE' AND t.due_date BETWEEN date('now') AND date('now','+7 days')) AS due_next_7_days,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status<>'DONE' AND t.priority IN ('HIGH','URGENT')) AS high_priority_open_tasks,(SELECT COUNT(*) FROM social_publish_history h WHERE h.campaign_id=c.id AND h.published=0 AND date(h.created_at) BETWEEN ? AND ?) AS failed_publish_attempts,(SELECT COUNT(*) FROM social_publish_schedules s WHERE s.campaign_id=c.id AND s.status='QUEUED') AS queued_posts FROM campaigns c JOIN users u ON u.id=c.owner_id WHERE "+eligible+" ORDER BY c.created_at DESC LIMIT 500").bind(from,to,from,to,from,to,from,to,from,to).all(),
     db.prepare("SELECT date(r.created_at) AS day,r.source,COUNT(*) AS total FROM campaign_referral_clicks r JOIN campaigns c ON c.id=r.campaign_id JOIN users u ON u.id=c.owner_id WHERE "+eligible+" AND date(r.created_at) BETWEEN ? AND ? GROUP BY date(r.created_at),r.source ORDER BY day").bind(from,to).all(),
     db.prepare("SELECT date(p.created_at) AS day,p.source,COUNT(*) AS total FROM campaign_post_clicks p JOIN campaigns c ON c.id=p.campaign_id JOIN users u ON u.id=c.owner_id WHERE "+eligible+" AND date(p.created_at) BETWEEN ? AND ? GROUP BY date(p.created_at),p.source ORDER BY day").bind(from,to).all(),
     db.prepare("SELECT h.provider,COUNT(*) AS attempts,SUM(CASE WHEN h.published=1 THEN 1 ELSE 0 END) AS published FROM social_publish_history h JOIN users u ON u.id=h.user_id WHERE "+eligible+" AND date(h.created_at) BETWEEN ? AND ? GROUP BY h.provider ORDER BY attempts DESC").bind(from,to).all(),
     db.prepare("SELECT t.status,COUNT(*) AS total FROM campaign_tasks t JOIN campaigns c ON c.id=t.campaign_id JOIN users u ON u.id=c.owner_id WHERE "+eligible+" GROUP BY t.status").all(),
     db.prepare("SELECT COUNT(*) AS attempts,SUM(CASE WHEN h.published=1 THEN 1 ELSE 0 END) AS published FROM social_publish_history h JOIN users u ON u.id=h.user_id WHERE "+eligible+" AND date(h.created_at) BETWEEN ? AND ?").bind(from,to).first(),
     db.prepare("SELECT s.status,COUNT(*) AS total FROM social_publish_schedules s JOIN users u ON u.id=s.user_id WHERE "+eligible+" AND date(s.scheduled_at) BETWEEN ? AND ? GROUP BY s.status").bind(from,to).all()
    ]);
    const dailyMap=new Map();for(const row of [...(dailyRef.results||[]).map(x=>({...x,kind:"referral"})),...(dailyPost.results||[]).map(x=>({...x,kind:"post_click"}))]){const key=row.day+"|"+row.kind+"|"+row.source;dailyMap.set(key,{day:row.day,kind:row.kind,source:row.source,total:Number(row.total||0)})}
    const periodDays=Math.round((Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z"))/86400000)+1,previousTo=new Date(Date.parse(from+"T00:00:00Z")-86400000).toISOString().slice(0,10),previousFrom=new Date(Date.parse(previousTo+"T00:00:00Z")-(periodDays-1)*86400000).toISOString().slice(0,10);
    const [previousVisits,previousClicks,previousPublishing]=await Promise.all([
     db.prepare("SELECT COUNT(*) AS total FROM campaign_referral_clicks r JOIN campaigns c ON c.id=r.campaign_id JOIN users u ON u.id=c.owner_id WHERE "+eligible+" AND date(r.created_at) BETWEEN ? AND ?").bind(previousFrom,previousTo).first(),
     db.prepare("SELECT COUNT(*) AS total FROM campaign_post_clicks p JOIN campaigns c ON c.id=p.campaign_id JOIN users u ON u.id=c.owner_id WHERE "+eligible+" AND date(p.created_at) BETWEEN ? AND ?").bind(previousFrom,previousTo).first(),
     db.prepare("SELECT COUNT(*) AS attempts,SUM(CASE WHEN h.published=1 THEN 1 ELSE 0 END) AS published FROM social_publish_history h JOIN users u ON u.id=h.user_id WHERE "+eligible+" AND date(h.created_at) BETWEEN ? AND ?").bind(previousFrom,previousTo).first()
    ]);
    const comparison={from:previousFrom,to:previousTo,referral_visits:Number(previousVisits?.total||0),post_clicks:Number(previousClicks?.total||0),publish_attempts:Number(previousPublishing?.attempts||0),published_posts:Number(previousPublishing?.published||0)};
   const tasks={TODO:0,IN_PROGRESS:0,DONE:0};for(const x of taskRows.results||[])tasks[x.status]=Number(x.total||0);
    const schedules={QUEUED:0,PROCESSING:0,PUBLISHED:0,PARTIAL:0,FAILED:0,CANCELLED:0};for(const x of scheduleRows.results||[])schedules[x.status]=Number(x.total||0);
    return json({from,to,comparison,campaigns:campaigns.results||[],daily:[...dailyMap.values()].sort((a,b)=>a.day.localeCompare(b.day)||a.kind.localeCompare(b.kind)),providers:providers.results||[],tasks,publishing:{attempts:Number(publish?.attempts||0),published:Number(publish?.published||0)},schedules,metric_note:"Only stored, deduplicated visits/clicks, current task states and publishing records are included. Period comparison uses the immediately preceding equal-length date range; task counts are current snapshots."});
   }
   if(route==="primary-admin/campaigns"){
    if(!ownerAccess)return json({error:"Campaign oversight is reserved for the Primary Super Admin."},403);
    if(request.method==="GET"){
     await ensureCampaignReferralSchema(db);
     await ensureCampaignTaskOperationsSchema(db);
     const page=Math.max(1,Math.min(100000,Number.parseInt(url.searchParams.get("page")||"1",10)||1)),pageSize=50,offset=(page-1)*pageSize;
     const search=String(url.searchParams.get("q")||"").trim().slice(0,120),status=String(url.searchParams.get("status")||"").trim();
     const where=["u.role='USER'","NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id)","NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)"],values=[];
     if(search){where.push("(c.name LIKE ? OR c.id LIKE ? OR u.email LIKE ? OR u.display_name LIKE ?)");const term="%"+search+"%";values.push(term,term,term,term);}
     if(["DRAFT","ACTIVE","PAUSED","COMPLETED","ARCHIVED"].includes(status)){where.push("c.status=?");values.push(status);}
     const clause=where.join(" AND ");
     const count=await db.prepare("SELECT COUNT(*) AS total FROM campaigns c JOIN users u ON u.id=c.owner_id WHERE "+clause).bind(...values).first();
     const summaryRows=await db.prepare("SELECT c.status,COUNT(*) AS total FROM campaigns c JOIN users u ON u.id=c.owner_id WHERE u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id) GROUP BY c.status").all();
     const rows=await db.prepare("SELECT c.id,c.owner_id,c.name,c.objective,c.post_url,c.tier,c.status,c.start_date,c.end_date,c.created_at,c.updated_at,u.email AS owner_email,u.display_name AS owner_name,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id) AS task_count,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status='DONE') AS completed_task_count,CASE WHEN (SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id)=0 THEN 0 ELSE CAST(100.0*(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status='DONE')/(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id) AS INTEGER) END AS task_completion_percent,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status<>'DONE' AND t.due_date<date('now')) AS overdue_task_count,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status<>'DONE' AND t.review_due_date<date('now')) AS overdue_review_count,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status<>'DONE' AND t.priority IN ('HIGH','URGENT')) AS high_priority_task_count,(SELECT COUNT(*) FROM campaign_referral_clicks rc WHERE rc.campaign_id=c.id) AS referral_clicks,(SELECT COUNT(*) FROM campaign_post_clicks pc WHERE pc.campaign_id=c.id) AS post_clicks FROM campaigns c JOIN users u ON u.id=c.owner_id WHERE "+clause+" ORDER BY c.created_at DESC LIMIT ? OFFSET ?").bind(...values,pageSize,offset).all();
     const summary={total:0,DRAFT:0,ACTIVE:0,PAUSED:0,COMPLETED:0,ARCHIVED:0};for(const row of summaryRows.results||[]){const n=Number(row.total||0);summary[row.status]=n;summary.total+=n;}
     return json({campaigns:rows.results||[],page,page_size:pageSize,total:Number(count?.total||0),has_more:offset+pageSize<Number(count?.total||0),summary});
    }
    if(request.method==="PATCH"){
     const body=await request.json().catch(()=>null),campaignId=String(body?.campaign_id||"").trim(),status=String(body?.status||"");
     if(!/^[a-f0-9-]{36}$/i.test(campaignId)||!["DRAFT","ACTIVE","PAUSED","COMPLETED","ARCHIVED"].includes(status))return json({error:"Choose a valid campaign and status."},400);
     const campaign=await db.prepare("SELECT c.id,c.name,c.owner_id FROM campaigns c JOIN users u ON u.id=c.owner_id WHERE c.id=? AND u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)").bind(campaignId).first();
     if(!campaign)return json({error:"Campaign not found."},404);
     await db.prepare("UPDATE campaigns SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,campaignId).run();
     await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"CAMPAIGN_STATUS_UPDATED","CAMPAIGN",campaignId,JSON.stringify({name:campaign.name,status,owner_id:campaign.owner_id,changed_by:"PRIMARY_SUPER_ADMIN"})).run();
     return json({success:true,campaign_id:campaignId,status});
    }
    return json({error:"Method not allowed."},405);
   }
   if(route==="primary-admin/announcements"){
    if(!ownerAccess)return json({error:"Only the Primary Super Admin can send platform announcements."},403);
    await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_platform_notifications_user_created ON platform_notifications(user_id,created_at DESC)").run();
    if(request.method==="GET"){const rows=await db.prepare("SELECT id,title,message,category,recipient_count,created_at FROM platform_announcements ORDER BY created_at DESC LIMIT 30").all();return json({announcements:rows.results||[]})}
    if(request.method==="POST"){
     let body={};try{body=await request.json()}catch{return json({error:"Invalid request body."},400)}
     const title=String(body.title||"").trim(),message=String(body.message||"").trim(),category=String(body.category||"UPDATE").toUpperCase();
     if(title.length<3||title.length>100)return json({error:"Title must be between 3 and 100 characters."},400);
     if(message.length<5||message.length>1200)return json({error:"Message must be between 5 and 1,200 characters."},400);
     if(!["UPDATE","MAINTENANCE","IMPORTANT"].includes(category))return json({error:"Choose a valid announcement category."},400);
     const id=crypto.randomUUID();
     await db.prepare("INSERT INTO platform_announcements (id,title,message,category,created_by,recipient_count) VALUES (?,?,?,?,?,0)").bind(id,title,message,category,user.id).run();
     const result=await db.prepare("INSERT INTO platform_notifications (id,user_id,announcement_id,title,message,category) SELECT lower(hex(randomblob(16))),u.id,?,?,?,? FROM users u WHERE u.role='USER' AND u.status='ACTIVE' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id) AND (UPPER(?)='IMPORTANT' OR COALESCE((SELECT p.announcements_enabled FROM platform_notification_preferences p WHERE p.user_id=u.id),1)=1)").bind(id,title,message,category,category).run();
     const recipientCount=Number(result.meta?.changes||0);
     await db.prepare("UPDATE platform_announcements SET recipient_count=? WHERE id=?").bind(recipientCount,id).run();
     return json({success:true,announcement:{id,title,message,category,recipient_count:recipientCount}},201);
    }
    return json({error:"Method not allowed."},405);
   }
   if(route==="primary-admin/campaign-analytics"){
    if(!ownerAccess)return json({error:"Platform-wide campaign analytics are reserved for the Primary Super Admin."},403);
    if(request.method!=="GET")return json({error:"Method not allowed."},405);
    await ensureCampaignReferralSchema(db);
    const eligible="u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)";
    const [campaignStats,referralStats,taskStats,publishStats,scheduleStats,providers,topCampaigns,accountDelivery,campaignDelivery]=await Promise.all([
     db.prepare("SELECT COUNT(*) AS total,SUM(CASE WHEN c.status='ACTIVE' THEN 1 ELSE 0 END) AS active,SUM(CASE WHEN c.status='COMPLETED' THEN 1 ELSE 0 END) AS completed FROM campaigns c JOIN users u ON u.id=c.owner_id WHERE "+eligible).all(),
     db.prepare("SELECT COUNT(*) AS total FROM campaign_referral_clicks rc JOIN campaigns c ON c.id=rc.campaign_id JOIN users u ON u.id=c.owner_id WHERE "+eligible).first(),
     db.prepare("SELECT COUNT(*) AS total,SUM(CASE WHEN t.status='DONE' THEN 1 ELSE 0 END) AS completed FROM campaign_tasks t JOIN campaigns c ON c.id=t.campaign_id JOIN users u ON u.id=c.owner_id WHERE "+eligible).first(),
     db.prepare("SELECT COUNT(*) AS total,SUM(CASE WHEN h.published=1 THEN 1 ELSE 0 END) AS published FROM social_publish_history h JOIN users u ON u.id=h.user_id WHERE "+eligible).first(),
     db.prepare("SELECT COUNT(*) AS total,SUM(CASE WHEN s.status='QUEUED' THEN 1 ELSE 0 END) AS queued,SUM(CASE WHEN s.status='FAILED' THEN 1 ELSE 0 END) AS failed FROM social_publish_schedules s JOIN users u ON u.id=s.user_id WHERE "+eligible).first(),
     db.prepare("SELECT h.provider,COUNT(*) AS attempts,SUM(CASE WHEN h.published=1 THEN 1 ELSE 0 END) AS published FROM social_publish_history h JOIN users u ON u.id=h.user_id WHERE "+eligible+" GROUP BY h.provider ORDER BY attempts DESC").all(),
     db.prepare("SELECT c.id,c.name,c.status,u.display_name AS owner_name,u.email AS owner_email,(SELECT COUNT(*) FROM campaign_referral_clicks rc WHERE rc.campaign_id=c.id) AS referral_visits,(SELECT COUNT(*) FROM campaign_post_clicks pc WHERE pc.campaign_id=c.id) AS post_clicks,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id) AS tasks,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status='DONE') AS completed_tasks FROM campaigns c JOIN users u ON u.id=c.owner_id WHERE "+eligible+" ORDER BY (SELECT COUNT(*) FROM campaign_referral_clicks rc WHERE rc.campaign_id=c.id)+(SELECT COUNT(*) FROM campaign_post_clicks pc WHERE pc.campaign_id=c.id)+(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status='DONE') DESC,c.created_at DESC LIMIT 10").all(),
     db.prepare("SELECT h.provider,h.account_id,h.account_name,COUNT(*) AS attempts,SUM(CASE WHEN h.published=1 THEN 1 ELSE 0 END) AS published,SUM(CASE WHEN h.published=0 THEN 1 ELSE 0 END) AS failed,MAX(h.created_at) AS last_activity FROM social_publish_history h JOIN users u ON u.id=h.user_id WHERE "+eligible+" GROUP BY h.provider,h.account_id,h.account_name ORDER BY attempts DESC LIMIT 100").all(),
     db.prepare("SELECT h.campaign_id,COALESCE(c.name,'Unassigned campaign') AS campaign_name,COUNT(*) AS attempts,SUM(CASE WHEN h.published=1 THEN 1 ELSE 0 END) AS published,SUM(CASE WHEN h.published=0 THEN 1 ELSE 0 END) AS failed,COUNT(DISTINCT h.user_id) AS user_count,MAX(h.created_at) AS last_activity FROM social_publish_history h JOIN users u ON u.id=h.user_id LEFT JOIN campaigns c ON c.id=h.campaign_id AND c.owner_id=h.user_id WHERE "+eligible+" GROUP BY h.campaign_id,c.name ORDER BY attempts DESC LIMIT 100").all()
    ]);
    let connectedSocialAccounts=0,connectedProviders=[];
    const hasAnalyticsTable=async name=>!!(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").bind(name).first());
    if(await hasAnalyticsTable("social_accounts")&&await hasAnalyticsTable("social_oauth_tokens")){
     const [accountCount,providerCounts]=await Promise.all([
      db.prepare("SELECT COUNT(*) AS total FROM social_accounts sa JOIN social_oauth_tokens st ON st.account_id=sa.id JOIN users u ON u.id=sa.user_id WHERE "+eligible).first(),
      db.prepare("SELECT sa.provider,COUNT(*) AS total FROM social_accounts sa JOIN social_oauth_tokens st ON st.account_id=sa.id JOIN users u ON u.id=sa.user_id WHERE "+eligible+" GROUP BY sa.provider ORDER BY total DESC").all()
     ]);
     connectedSocialAccounts=Number(accountCount?.total||0);connectedProviders=providerCounts.results||[];
    }
    const c=campaignStats.results?.[0]||{},p=publishStats||{},s=scheduleStats||{},t=taskStats||{};
    return json({metrics:{campaigns:Number(c.total||0),active_campaigns:Number(c.active||0),completed_campaigns:Number(c.completed||0),referral_visits:Number(referralStats?.total||0),tasks:Number(t.total||0),completed_tasks:Number(t.completed||0),publish_attempts:Number(p.total||0),published_posts:Number(p.published||0),queued_posts:Number(s.queued||0),failed_schedules:Number(s.failed||0),connected_social_accounts:connectedSocialAccounts},connected_providers:connectedProviders,providers:providers.results||[],top_campaigns:topCampaigns.results||[],account_delivery:accountDelivery.results||[],campaign_delivery:campaignDelivery.results||[],generated_at:new Date().toISOString(),metric_note:"Counts reflect verified connected OAuth accounts, recorded referral visits, task records, publishing attempts and schedule statuses. Impressions, reach and sales are not inferred."});
   }
   if(route==="primary-admin/post-approvals"){
    if(!ownerAccess)return json({error:"Publishing approval review is reserved for the Primary Super Admin."},403);
    await db.prepare("CREATE TABLE IF NOT EXISTS social_post_approvals (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,library_id TEXT NOT NULL,title TEXT NOT NULL,content_json TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),reviewer_id TEXT,review_note TEXT NOT NULL DEFAULT '',submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,reviewed_at TEXT)").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_post_approvals_user_submitted ON social_post_approvals(user_id,submitted_at DESC)").run();
    if(request.method==="GET"){
     const status=String(url.searchParams.get("status")||"PENDING").toUpperCase(),filter=["PENDING","APPROVED","REJECTED","ALL"].includes(status)?status:"PENDING";
     const rows=await db.prepare("SELECT a.id,a.user_id,a.library_id,a.title,a.content_json,a.status,a.review_note,a.submitted_at,a.reviewed_at,u.email AS user_email,u.display_name AS user_name,c.name AS campaign_name,c.start_date AS campaign_start_date,c.end_date AS campaign_end_date FROM social_post_approvals a JOIN users u ON u.id=a.user_id LEFT JOIN campaigns c ON c.id=json_extract(a.content_json,'$.campaign_id') AND c.owner_id=a.user_id WHERE u.role='USER' AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND (?='ALL' OR a.status=?) ORDER BY CASE WHEN a.status='PENDING' THEN 0 ELSE 1 END,a.submitted_at DESC LIMIT 200").bind(filter,filter).all();
     return json({approvals:(rows.results||[]).map(row=>({...row,content:(()=>{try{return JSON.parse(row.content_json)}catch{return {}}})()}))});
    }
    if(request.method==="PUT"){
     const body=await request.json().catch(()=>null),id=String(body?.id||""),status=String(body?.status||"").toUpperCase(),note=String(body?.review_note||"").trim().slice(0,1000);
     if(!/^[a-f0-9-]{36}$/i.test(id)||!["APPROVED","REJECTED"].includes(status))return json({error:"Choose a valid approval and approve or reject it."},400);
     const row=await db.prepare("SELECT id,user_id,title,status FROM social_post_approvals WHERE id=?").bind(id).first();
     if(!row)return json({error:"Approval request not found."},404);
     if(row.status!=="PENDING")return json({error:"This approval request has already been reviewed."},409);
     await db.batch([
      db.prepare("UPDATE social_post_approvals SET status=?,reviewer_id=?,review_note=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=? AND status='PENDING'").bind(status,user.id,note,id),
      db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"POST_APPROVAL_"+status,"SOCIAL_POST_APPROVAL",id,JSON.stringify({user_id:row.user_id,title:row.title,review_note:note}))
     ]);
     return json({success:true,id,status});
    }
    return json({error:"Method not allowed."},405);
   }
   if(route==="primary-admin/scheduled-posts"){
    if(!ownerAccess)return json({error:"Scheduled-post oversight is reserved for the Primary Super Admin."},403);
    if(request.method!=="GET")return json({error:"Method not allowed."},405);
    const status=String(url.searchParams.get("status")||"").toUpperCase();
    const allowedStatuses=["QUEUED","PROCESSING","PUBLISHED","PARTIAL","FAILED","CANCELLED"];
    const pausedFilter=status==="PAUSED",filter=pausedFilter?" AND s.status='QUEUED' AND s.last_error LIKE 'Provider quota/rate-limit pause:%'":allowedStatuses.includes(status)?" AND s.status=?":"";
    const bindValues=allowedStatuses.includes(status)?[status]:[];
    const rows=await db.prepare("SELECT s.id,s.user_id,s.campaign_id,s.targets_json,s.payload_json,s.scheduled_at,s.status,s.attempts,s.last_error,s.created_at,s.updated_at,u.email AS owner_email,u.display_name AS owner_name,c.name AS campaign_name FROM social_publish_schedules s JOIN users u ON u.id=s.user_id LEFT JOIN campaigns c ON c.id=s.campaign_id WHERE u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)"+filter+" ORDER BY s.scheduled_at DESC LIMIT 200").bind(...bindValues).all();
    const scheduleRows=rows.results||[],scheduleIds=scheduleRows.map(row=>String(row.id)),history=[];
    for(let i=0;i<scheduleIds.length;i+=80){
     const batch=scheduleIds.slice(i,i+80),marks=batch.map(()=>"?").join(",");
     const result=await db.prepare("SELECT h.schedule_id,h.provider,h.account_id,h.account_name,h.published,h.post_url,h.error,h.http_status,h.created_at FROM social_publish_history h WHERE h.schedule_id IN ("+marks+") ORDER BY h.created_at DESC").bind(...batch).all();
     history.push(...(result.results||[]));
    }
    const bySchedule=new Map();for(const item of history){const key=String(item.schedule_id||"");if(!bySchedule.has(key))bySchedule.set(key,[]);bySchedule.get(key).push(item);}
    const schedules=scheduleRows.map(row=>({...row,display_status:String(row.last_error||"").startsWith("Provider quota/rate-limit pause:")?"PAUSED":row.status,results:bySchedule.get(String(row.id))||[]}));
    const summaryRows=await db.prepare("SELECT s.status,COUNT(*) AS total FROM social_publish_schedules s JOIN users u ON u.id=s.user_id WHERE u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id) GROUP BY s.status").all();
    const summary={total:0,QUEUED:0,PAUSED:0,PROCESSING:0,PUBLISHED:0,PARTIAL:0,FAILED:0,CANCELLED:0};for(const row of summaryRows.results||[]){const n=Number(row.total||0);summary[row.status]=n;summary.total+=n;}const pausedCount=await db.prepare("SELECT COUNT(*) AS total FROM social_publish_schedules s JOIN users u ON u.id=s.user_id WHERE s.status='QUEUED' AND s.last_error LIKE 'Provider quota/rate-limit pause:%' AND u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)").first();summary.PAUSED=Number(pausedCount?.total||0);summary.QUEUED=Math.max(0,summary.QUEUED-summary.PAUSED);
    const deliveryRows=await db.prepare("SELECT h.provider,COUNT(*) AS attempts,SUM(CASE WHEN h.published=1 THEN 1 ELSE 0 END) AS published,SUM(CASE WHEN h.published=0 THEN 1 ELSE 0 END) AS failed FROM social_publish_history h JOIN users u ON u.id=h.user_id WHERE h.schedule_id IS NOT NULL AND u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id) GROUP BY h.provider ORDER BY attempts DESC").all();
    const delivery=(deliveryRows.results||[]).reduce((acc,row)=>{acc.attempts+=Number(row.attempts||0);acc.published+=Number(row.published||0);acc.failed+=Number(row.failed||0);return acc;},{attempts:0,published:0,failed:0});
    summary.account_attempts=delivery.attempts;summary.published_accounts=delivery.published;summary.failed_accounts=delivery.failed;summary.account_success_rate=delivery.attempts?Math.round(delivery.published/delivery.attempts*100):0;
    return json({schedules,summary,delivery_by_provider:deliveryRows.results||[]});
   }
   if(route==="primary-admin/membership-receipt"&&request.method==="GET"){
   if(!ownerAccess)return json({error:"Payment receipt access is reserved for the Primary Super Admin."},403);
   const attemptId=String(url.searchParams.get("id")||"").trim();
   if(!/^[a-f0-9-]{36}$/i.test(attemptId))return json({error:"Choose a valid payment receipt."},400);
   const receipt=await db.prepare("SELECT a.id,a.receipt_mime,a.receipt_data,a.receipt_size,a.created_at,r.user_email,r.plan_name FROM membership_payment_attempts a JOIN membership_requests r ON r.id=a.request_id WHERE a.id=?").bind(attemptId).first();
   if(!receipt||!receipt.receipt_data||!["image/jpeg","image/png","image/webp"].includes(receipt.receipt_mime))return json({error:"Receipt image is not available for this payment attempt."},404);
   return json({receipt:{id:receipt.id,mime:receipt.receipt_mime,data:receipt.receipt_data,size:receipt.receipt_size,created_at:receipt.created_at,user_email:receipt.user_email,plan_name:receipt.plan_name}});
  }
  if(route==="primary-admin/membership-enquiries"){
    if(!ownerAccess)return json({error:"Membership enquiries are reserved for the Primary Super Admin."},403);
    if(request.method==="GET"){
     const status=String(url.searchParams.get("status")||"").toLowerCase(),search=String(url.searchParams.get("q")||"").trim().slice(0,120),where=[],values=[];
     if(["pending","approved","rejected"].includes(status)){where.push("r.status=?");values.push(status);}
     if(search){where.push("(r.user_email LIKE ? OR u.display_name LIKE ? OR r.user_id LIKE ? OR r.plan_name LIKE ? OR r.plan_key LIKE ? OR r.id LIKE ? OR EXISTS (SELECT 1 FROM membership_payment_attempts sx WHERE sx.request_id=r.id AND (sx.id LIKE ? OR sx.reference LIKE ?)))");const term="%"+search+"%";values.push(term,term,term,term,term,term,term,term);}
     const clause=where.length?" WHERE "+where.join(" AND "):"";
     const rows=await db.prepare("SELECT r.id,r.user_id,r.user_email,r.plan_key,r.plan_name,r.amount,r.currency,r.payment_method,r.utr_number,r.billing_period,r.status,r.review_note,r.created_at,r.reviewed_at,u.display_name,a.id AS payment_attempt_id,a.attempt_no,a.receipt_mime,a.receipt_size,a.reference AS latest_reference,(SELECT COUNT(*) FROM membership_payment_attempts ac WHERE ac.request_id=r.id) AS payment_attempt_count,(SELECT GROUP_CONCAT(ar.reference,' · ') FROM membership_payment_attempts ar WHERE ar.request_id=r.id AND ar.reference<>'') AS payment_references,0 AS legacy FROM membership_requests r JOIN users u ON u.id=r.user_id LEFT JOIN membership_payment_attempts a ON a.request_id=r.id AND a.attempt_no=(SELECT MAX(a2.attempt_no) FROM membership_payment_attempts a2 WHERE a2.request_id=r.id)"+clause+" ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,r.created_at DESC LIMIT 200").bind(...values).all();
     const legacyWhere=[],legacyValues=[];
     if(["pending","approved","rejected"].includes(status)){legacyWhere.push("CASE m.status WHEN 'NEW' THEN 'pending' WHEN 'CONTACTED' THEN 'pending' WHEN 'APPROVED' THEN 'approved' ELSE 'rejected' END=?");legacyValues.push(status);}
     if(search){legacyWhere.push("(u.email LIKE ? OR m.plan_key LIKE ? OR m.id LIKE ?)");const term="%"+search+"%";legacyValues.push(term,term,term);}
     const legacyClause=legacyWhere.length?" WHERE "+legacyWhere.join(" AND "):"";
     const legacyRows=await db.prepare("SELECT 'legacy:'||m.id AS id,m.user_id,u.email AS user_email,m.plan_key,COALESCE(p.display_name,m.plan_key) AS plan_name,0 AS amount,'INR' AS currency,'LEGACY_ENQUIRY' AS payment_method,'' AS utr_number,CASE m.status WHEN 'NEW' THEN 'pending' WHEN 'CONTACTED' THEN 'pending' WHEN 'APPROVED' THEN 'approved' ELSE 'rejected' END AS status,m.created_at,m.updated_at AS reviewed_at,u.display_name,1 AS legacy FROM membership_enquiries m JOIN users u ON u.id=m.user_id LEFT JOIN plan_catalog p ON p.plan_key=m.plan_key"+legacyClause+" ORDER BY m.created_at DESC LIMIT 200").bind(...legacyValues).all();
     const enquiries=[...(rows.results||[]),...(legacyRows.results||[])].sort((a,b)=>String(b.created_at||"").localeCompare(String(a.created_at||""))).slice(0,300);
     const counts=await db.prepare("SELECT status,COUNT(*) AS total FROM membership_requests GROUP BY status").all();
     const legacyCounts=await db.prepare("SELECT CASE status WHEN 'NEW' THEN 'pending' WHEN 'CONTACTED' THEN 'pending' WHEN 'APPROVED' THEN 'approved' ELSE 'rejected' END AS status,COUNT(*) AS total FROM membership_enquiries GROUP BY status").all();
     const summary={total:0,pending:0,approved:0,rejected:0};for(const row of [...(counts.results||[]),...(legacyCounts.results||[])]){summary[row.status]=Number(summary[row.status]||0)+Number(row.total||0);summary.total+=Number(row.total||0);}
     const applicantCount=await db.prepare("SELECT COUNT(*) AS total FROM membership_enquiry_user_locks").first();
     const readiness=await db.prepare("SELECT request_threshold,triggered_at,acknowledged_at,payment_setup_status,methods_json FROM membership_payment_readiness WHERE id=1").first();
     let methods=[];try{methods=JSON.parse(readiness?.methods_json||"[]")}catch{}
     return json({enquiries,summary,milestone:{unique_applicants:Number(applicantCount?.total||0),threshold:Number(readiness?.request_threshold||300),alert_pending:!!readiness?.triggered_at&&!readiness?.acknowledged_at,payment_methods:methods}});
    }
    if(request.method==="PATCH"){
     const b=await request.json().catch(()=>null),id=String(b?.id||"").trim(),action=String(b?.action||"").toLowerCase();
     if(action==="acknowledge_milestone"){await db.prepare("UPDATE membership_payment_readiness SET acknowledged_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=1").run();return json({success:true,acknowledged:true});}
     if(!/^[a-f0-9-]{36}$/i.test(id)||!["approve","reject"].includes(action))return json({error:"Choose a valid request and approval or rejection action."},400);
     const existing=await db.prepare("SELECT id,user_id,user_email,plan_key,plan_name,amount,payment_method,utr_number,status FROM membership_requests WHERE id=?").bind(id).first();
     if(!existing)return json({error:"VIP membership request not found."},404);
     if(existing.status!=="pending")return json({error:"This VIP request has already been reviewed."},409);
     const latestProof=await db.prepare("SELECT receipt_data FROM membership_payment_attempts WHERE request_id=? ORDER BY attempt_no DESC LIMIT 1").bind(id).first();
     if(action==="approve"&&!latestProof?.receipt_data)return json({error:"Payment receipt proof is missing. Ask the applicant to upload a receipt before activating the plan."},409);
     if(action==="reject"){
      const result=await db.prepare("UPDATE membership_requests SET status='rejected',review_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").bind(String(b?.review_note||"").trim().slice(0,1000),user.id,id).run();
      if(!(result.meta?.changes>0))return json({error:"This request was already processed. Refresh the list."},409);
      await db.prepare("UPDATE membership_payment_attempts SET status='rejected',review_note=? WHERE request_id=? AND attempt_no=(SELECT MAX(attempt_no) FROM membership_payment_attempts WHERE request_id=?)").bind(String(b?.review_note||"").trim().slice(0,1000),id,id).run();
      await db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"VIP_MEMBERSHIP_REQUEST_REJECTED","MEMBERSHIP_REQUEST",id,JSON.stringify({user_id:existing.user_id,plan_key:existing.plan_key})).run();
      return json({success:true,id,status:"rejected"});
     }
     const plan=await db.prepare("SELECT display_name,limits_json,active FROM plan_catalog WHERE plan_key=?").bind(existing.plan_key).first();
     if(!plan||Number(plan.active)!==1)return json({error:"This VIP plan is inactive. Activate it in Plan limits first."},409);
     const durationDays=(existing.plan_key==="PRIME"||existing.plan_key==="PREMIUM"||existing.plan_key==="PREMIUM_PLUS")?30:365,expiresAt=new Date(Date.now()+durationDays*86400000).toISOString();
     const limits=JSON.parse(plan.limits_json||"{}"),multiplier=Number(limits.coin_multiplier||({PREMIUM:1.5,PREMIUM_PLUS:2,ULTIMATE_PREMIUM:2.5,ULTRA_ULTIMATE_PREMIUM:3,PREMIUM_PLUS_PLUS:5}[existing.plan_key]||1));
     await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
     await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
     const approvalAnnouncementId=crypto.randomUUID(),approvalMessage="Your "+(existing.plan_name||existing.plan_key.replaceAll("_"," "))+" plan payment has been verified and your VIP access is now active.";
     const batch=await db.batch([
      db.prepare("INSERT INTO platform_announcements (id,title,message,category,created_by,recipient_count) VALUES (?,?,?,?,?,1)").bind(approvalAnnouncementId,"VIP plan activated",approvalMessage,"MEMBERSHIP",user.id),
      db.prepare("INSERT INTO platform_notifications (id,user_id,announcement_id,title,message,category) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),existing.user_id,approvalAnnouncementId,"VIP plan activated",approvalMessage,"MEMBERSHIP"),
      db.prepare("INSERT OR IGNORE INTO user_entitlements(user_id,plan_key,status,starts_at,expires_at,updated_at) VALUES (?,?,'ACTIVE',CURRENT_TIMESTAMP,?,CURRENT_TIMESTAMP)").bind(existing.user_id,existing.plan_key,expiresAt),
      db.prepare("UPDATE user_entitlements SET plan_key=?,status='ACTIVE',starts_at=CURRENT_TIMESTAMP,expires_at=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(existing.plan_key,expiresAt,existing.user_id),
      db.prepare("UPDATE users SET plan_key=?,plan_tier=?,plan_expires_at=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(existing.plan_key,existing.plan_key,expiresAt,existing.user_id),
      db.prepare("UPDATE membership_requests SET status='approved',review_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").bind(String(b?.review_note||"").trim().slice(0,1000),user.id,id),
      db.prepare("UPDATE membership_payment_attempts SET status='approved',review_note=? WHERE request_id=? AND attempt_no=(SELECT MAX(attempt_no) FROM membership_payment_attempts WHERE request_id=?)").bind(String(b?.review_note||"").trim().slice(0,1000),id,id),
      db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"VIP_MEMBERSHIP_ACTIVATED","USER_ACCOUNT",existing.user_id,JSON.stringify({request_id:id,plan_key:existing.plan_key,amount:existing.amount,payment_method:existing.payment_method,coin_multiplier:multiplier,expires_at:expiresAt})),
      db.prepare("INSERT INTO activity_log(id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),existing.user_id,"VIP_MEMBERSHIP_ACTIVATED","USER_ACCOUNT",existing.user_id,JSON.stringify({request_id:id,plan_key:existing.plan_key,plan_name:existing.plan_name,expires_at:expiresAt}))
     ]);
     if(!(batch?.[5]?.meta?.changes>0))return json({error:"This request was already processed. Refresh the list."},409);
     return json({success:true,id,user_id:existing.user_id,plan_key:existing.plan_key,coin_multiplier:multiplier,expires_at:expiresAt,status:"approved"});
    }
    return json({error:"Method not allowed."},405);
   }
   if(route==="primary-admin/team"){
    if(!ownerAccess)return json({error:"Only the Owner can manage staff roles and permissions."},403);
    if(request.method==="GET"){const rows=await db.prepare("SELECT s.user_id,u.email,u.display_name,s.role,s.permissions_json,s.status,s.created_at FROM staff_role_assignments s JOIN users u ON u.id=s.user_id ORDER BY CASE s.role WHEN 'PRIMARY_SUPER_ADMIN' THEN 1 WHEN 'SUPER_ADMIN' THEN 2 WHEN 'ADMIN' THEN 3 ELSE 4 END,s.created_at DESC").all();return json({team:(rows.results||[]).map(x=>({...x,permissions:JSON.parse(x.permissions_json||"[]")}))});}
    if(request.method==="POST"){const body=await request.json().catch(()=>null),targetId=String(body?.user_id||"").trim(),role=String(body?.role||"");const validRoles=["SUPER_ADMIN","ADMIN","SUPPORT"];const validPermissions=["usage.view","usage.manage","audit.view","plans.view","plans.manage","users.view","users.status.manage","users.plan.manage","requests.view","earn.view"];const permissions=Array.isArray(body?.permissions)?[...new Set(body.permissions.map(String))]:[];if(!targetId||targetId.length>128||!validRoles.includes(role)||permissions.some(p=>!validPermissions.includes(p)))return json({error:"Choose a valid existing user, staff role and permissions."},400);const target=await db.prepare("SELECT id,role FROM users WHERE id=?").bind(targetId).first();const targetOwner=await db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(targetId).first();if(!target||target.role!=="USER"||targetOwner)return json({error:"Only an existing standard user account can be assigned staff access. Owner accounts are protected."},404);const staffUpdate=await db.prepare("UPDATE staff_role_assignments SET role=?,permissions_json=?,status='ACTIVE',created_by=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(role,JSON.stringify(permissions),user.id,targetId).run();if(!(staffUpdate.meta?.changes>0))await db.prepare("INSERT INTO staff_role_assignments (user_id,role,permissions_json,status,created_by) VALUES (?,?,?,'ACTIVE',?)").bind(targetId,role,JSON.stringify(permissions),user.id).run();await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"STAFF_ROLE_ASSIGNED","STAFF_ACCOUNT",targetId,JSON.stringify({role,permissions})).run();return json({success:true,user_id:targetId,role,permissions});}
    if(request.method==="DELETE"){const targetId=String(url.searchParams.get("user_id")||"").trim();if(!targetId)return json({error:"Choose a staff account."},400);const existing=await db.prepare("SELECT role FROM staff_role_assignments WHERE user_id=?").bind(targetId).first();if(!existing)return json({error:"Staff account not found."},404);await db.prepare("DELETE FROM staff_role_assignments WHERE user_id=?").bind(targetId).run();await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"STAFF_ROLE_REMOVED","STAFF_ACCOUNT",targetId,JSON.stringify({previous_role:existing.role})).run();return json({success:true,user_id:targetId});}
    return json({error:"Method not allowed."},405);
   }
   if(route==="primary-admin/usage"&&request.method==="GET"){
    const policies=await db.prepare("SELECT facility_key,enabled,window_seconds,max_units,auto_pause,updated_at FROM usage_policies ORDER BY facility_key").all();
    const usage=await db.prepare("SELECT facility_key,access_state,COUNT(*) AS accounts,SUM(used_units) AS total_used FROM facility_usage GROUP BY facility_key,access_state ORDER BY facility_key").all();
    return json({policies:policies.results||[],usage:usage.results||[]});
   }
   if(route==="primary-admin/audit"&&request.method==="GET"){
    const page=Math.max(1,Math.min(100000,Number.parseInt(url.searchParams.get("page")||"1",10)||1)),pageSize=25,offset=(page-1)*pageSize;
    const search=String(url.searchParams.get("q")||"").trim().slice(0,120);
    const action=String(url.searchParams.get("action")||"").trim();
    const from=String(url.searchParams.get("from")||"").trim(),to=String(url.searchParams.get("to")||"").trim();
    const validDate=v=>!v||(/^\\d{4}-\\d{2}-\\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v);
    if(!validDate(from)||!validDate(to)||(from&&to&&from>to))return json({error:"Choose a valid date range."},400);
    const where=["a.action IN ('USER_ACCOUNT_SUSPENDED','USER_ACCOUNT_REACTIVATED','USER_PLAN_ASSIGNED','USAGE_POLICY_UPDATED','PLAN_SETTINGS_UPDATED','STAFF_ROLE_ASSIGNED','STAFF_ROLE_REMOVED','CAMPAIGN_STATUS_UPDATED','CREATOR_TASK_LINKED_TO_CAMPAIGN','CAMPAIGN_REWARD_BUDGET_ALLOCATED','OWNER_WALLET_BALANCE_ADJUSTED','MEMBERSHIP_ENQUIRY_CREATED','MEMBERSHIP_ENQUIRY_REVIEWED','ACCOUNT_EMAIL_CHANGED')"],values=[];
    if(search){where.push("(u.email LIKE ? OR a.action LIKE ? OR a.entity_type LIKE ? OR a.entity_id LIKE ? OR a.details_json LIKE ?)");const term="%"+search+"%";values.push(term,term,term,term,term);}
    if(["USER_ACCOUNT_SUSPENDED","USER_ACCOUNT_REACTIVATED","USER_PLAN_ASSIGNED","USAGE_POLICY_UPDATED","PLAN_SETTINGS_UPDATED","STAFF_ROLE_ASSIGNED","STAFF_ROLE_REMOVED","CAMPAIGN_STATUS_UPDATED","CAMPAIGN_REWARD_BUDGET_ALLOCATED","MEMBERSHIP_ENQUIRY_CREATED","MEMBERSHIP_ENQUIRY_REVIEWED"].includes(action)){where.push("a.action=?");values.push(action);}
    if(from){where.push("date(a.created_at)>=date(?)");values.push(from);}
    if(to){where.push("date(a.created_at)<=date(?)");values.push(to);}
    const clause=where.join(" AND ");
    const count=await db.prepare("SELECT COUNT(*) AS total FROM activity_log a LEFT JOIN users u ON u.id=a.actor_id WHERE "+clause).bind(...values).first();
    const rows=await db.prepare("SELECT a.id,a.actor_id,a.action,a.entity_type,a.entity_id,a.details_json,a.created_at,u.email AS actor_email,target.email AS target_email FROM activity_log a LEFT JOIN users u ON u.id=a.actor_id LEFT JOIN users target ON target.id=a.entity_id WHERE "+clause+" ORDER BY a.created_at DESC LIMIT ? OFFSET ?").bind(...values,pageSize,offset).all();
    const total=Number(count?.total||0);
    return json({events:rows.results||[],page,page_size:pageSize,total,has_more:offset+pageSize<total});
   }
   if(route==="primary-admin/usage-policy"&&request.method==="PUT"){
    const body=await request.json().catch(()=>null),key=String(body?.facility_key||"");
    if(!body||!["campaigns","tasks"].includes(key))return json({error:"Choose a supported facility."},400);
    const enabled=body.enabled===true?1:0,autoPause=body.auto_pause===true?1:0;
    const windowSeconds=Number(body.window_seconds),maxUnits=Number(body.max_units);
    const previous=await db.prepare("SELECT enabled,window_seconds,max_units,auto_pause FROM usage_policies WHERE facility_key=?").bind(key).first();
    if(!Number.isInteger(windowSeconds)||windowSeconds<60||windowSeconds>2678400)return json({error:"Usage window must be between 60 seconds and 31 days."},400);
    if(!Number.isInteger(maxUnits)||maxUnits<0||maxUnits>1000000000)return json({error:"Limit must be a whole number from 0 upward."},400);
    const policyUpdate=await db.prepare("UPDATE usage_policies SET enabled=?,window_seconds=?,max_units=?,auto_pause=?,updated_at=CURRENT_TIMESTAMP WHERE facility_key=?").bind(enabled,windowSeconds,maxUnits,autoPause,key).run();
    if(!(policyUpdate.meta?.changes>0))await db.prepare("INSERT INTO usage_policies (facility_key,enabled,window_seconds,max_units,auto_pause,updated_at) VALUES (?,?,?,?,?,CURRENT_TIMESTAMP)").bind(key,enabled,windowSeconds,maxUnits,autoPause).run();
    await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"USAGE_POLICY_UPDATED","USAGE_POLICY",key,JSON.stringify({before:previous||null,after:{enabled,window_seconds:windowSeconds,max_units:maxUnits,auto_pause:autoPause}})).run();
    return json({success:true});
   }
   if(route==="primary-admin/account-closure-requests"){
    if(!ownerAccess)return json({error:"Account closure review is reserved for the Primary Super Admin."},403);
    await db.prepare("CREATE TABLE IF NOT EXISTS account_closure_requests (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),reason TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','DECLINED','CANCELLED')),review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_account_closure_status_created ON account_closure_requests(status,created_at DESC)").run();
    await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_account_closure_one_pending_user ON account_closure_requests(user_id) WHERE status='PENDING'").run();
    if(request.method==="GET"){const status=String(url.searchParams.get("status")||"").toUpperCase(),q=String(url.searchParams.get("q")||"").trim().slice(0,120);const where=["u.role='USER'","NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id)","NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)"],values=[];if(["PENDING","APPROVED","DECLINED","CANCELLED"].includes(status)){where.push("r.status=?");values.push(status)}if(q){where.push("(u.email LIKE ? OR u.display_name LIKE ? OR u.id LIKE ? OR r.reason LIKE ?)");const term="%"+q+"%";values.push(term,term,term,term)}const rows=await db.prepare("SELECT r.id,r.user_id,r.reason,r.status,r.review_note,r.reviewed_at,r.created_at,r.updated_at,u.email,u.display_name,u.status AS account_status FROM account_closure_requests r INNER JOIN users u ON u.id=r.user_id WHERE "+where.join(" AND ")+" ORDER BY CASE r.status WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 WHEN 'DECLINED' THEN 2 ELSE 3 END,r.created_at DESC LIMIT 250").bind(...values).all();const counts=await db.prepare("SELECT status,COUNT(*) AS total FROM account_closure_requests GROUP BY status").all();return json({requests:rows.results||[],summary:Object.fromEntries((counts.results||[]).map(x=>[x.status,Number(x.total||0)]))})}
    if(request.method==="PATCH"){const body=await request.json().catch(()=>null),id=String(body?.id||"").trim(),status=String(body?.status||"").toUpperCase(),note=String(body?.review_note||"").trim();if(!id||!["APPROVED","DECLINED"].includes(status)||note.length>1000)return json({error:"Choose a valid request, decision and review note (up to 1,000 characters)."},400);const target=await db.prepare("SELECT r.id,r.user_id,r.status,u.status AS account_status FROM account_closure_requests r INNER JOIN users u ON u.id=r.user_id WHERE r.id=? AND u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)").bind(id).first();if(!target)return json({error:"Account closure request not found."},404);if(target.status!=="PENDING")return json({error:"This request has already been reviewed or cancelled."},409);const reviewed=await db.prepare("UPDATE account_closure_requests SET status=?,review_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PENDING'").bind(status,note,user.id,id).run();if(!(reviewed.meta?.changes>0))return json({error:"This request was already reviewed or cancelled. Refresh the inbox."},409);if(status==="APPROVED")await db.prepare("UPDATE users SET status='SUSPENDED',updated_at=CURRENT_TIMESTAMP WHERE id=? AND role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments WHERE user_id=users.id) AND NOT EXISTS (SELECT 1 FROM primary_admins WHERE user_id=users.id)").bind(target.user_id).run();await db.batch([
       db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,status==="APPROVED"?"ACCOUNT_CLOSURE_APPROVED":"ACCOUNT_CLOSURE_DECLINED","USER_ACCOUNT",target.user_id,JSON.stringify({request_id:id,review_note:note,previous_account_status:target.account_status,account_status:status==="APPROVED"?"SUSPENDED":target.account_status})),
       db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),target.user_id,"ACCOUNT_CLOSURE_REVIEWED","USER_ACCOUNT",target.user_id,JSON.stringify({request_id:id,status,account_status:status==="APPROVED"?"SUSPENDED":target.account_status}))
      ]);return json({success:true,request_id:id,status,account_status:status==="APPROVED"?"SUSPENDED":target.account_status})}
    return json({error:"Method not allowed."},405);
   }
   if(route==="primary-admin/expired-memberships"){
    if(!configuredPrimaryOwner)return json({error:"Permanent membership deletion is restricted to the configured Primary Super Admin account."},403);
    await ensureUsageProtectionSchema(db);
    await ensureVipMembershipSchema(db);
    const expiredWhere="u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id) AND COALESCE(e.plan_key,u.plan_key,u.plan_tier,'FREE')<>'FREE' AND (e.status='EXPIRED' OR (e.expires_at IS NOT NULL AND datetime(e.expires_at)<=datetime('now')) OR (e.expires_at IS NULL AND u.plan_expires_at IS NOT NULL AND datetime(u.plan_expires_at)<=datetime('now')))";
    if(request.method==="GET"){
     const rows=await db.prepare("SELECT u.id AS user_id,u.email,u.display_name,COALESCE(e.plan_key,u.plan_key,u.plan_tier,'FREE') AS plan_key,COALESCE(p.display_name,e.plan_key,u.plan_key,u.plan_tier,'Paid plan') AS plan_name,COALESCE(e.status,'EXPIRED') AS entitlement_status,COALESCE(e.expires_at,u.plan_expires_at) AS expires_at FROM users u LEFT JOIN user_entitlements e ON e.user_id=u.id LEFT JOIN plan_catalog p ON p.plan_key=COALESCE(e.plan_key,u.plan_key,u.plan_tier) WHERE "+expiredWhere+" ORDER BY datetime(COALESCE(e.expires_at,u.plan_expires_at)) ASC,u.email COLLATE NOCASE ASC LIMIT 500").all();
     return json({memberships:rows.results||[],total:(rows.results||[]).length,limit:500});
    }
    if(request.method==="DELETE"){
     const body=await request.json().catch(()=>null);
     const ids=[...new Set((Array.isArray(body?.user_ids)?body.user_ids:(body?.user_id?[body.user_id]:[])).map(x=>String(x||'').trim()).filter(x=>x&&x.length<=128))];
     if(!ids.length||ids.length>100)return json({error:"Select between 1 and 100 expired memberships per deletion."},400);
     const marks=ids.map(()=>"?").join(",");
     const selected=await db.prepare("SELECT u.id FROM users u LEFT JOIN user_entitlements e ON e.user_id=u.id WHERE u.id IN ("+marks+") AND "+expiredWhere).bind(...ids).all();
     const valid=(selected.results||[]).map(x=>x.id);
     if(valid.length!==ids.length)return json({error:"One or more selected memberships are no longer expired or are not eligible. Refresh the list; nothing was deleted."},409);
     const validMarks=valid.map(()=>"?").join(",");
     const statements=[
      db.prepare("DELETE FROM user_entitlements WHERE user_id IN ("+validMarks+") AND EXISTS (SELECT 1 FROM users u WHERE u.id=user_entitlements.user_id AND (user_entitlements.status='EXPIRED' OR (user_entitlements.expires_at IS NOT NULL AND datetime(user_entitlements.expires_at)<=datetime('now')) OR (user_entitlements.expires_at IS NULL AND u.plan_expires_at IS NOT NULL AND datetime(u.plan_expires_at)<=datetime('now'))))").bind(...valid),
      db.prepare("UPDATE users SET plan_key='FREE',plan_tier='FREE',plan_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id IN ("+validMarks+") AND role='USER'").bind(...valid)
     ];
     await db.batch(statements);
     return json({success:true,deleted_count:valid.length});
    }
    return json({error:"Method not allowed."},405);
   }
   if(route==="primary-admin/users"&&request.method==="GET"){
    const page=Math.max(1,Math.min(100000,Number.parseInt(url.searchParams.get("page")||"1",10)||1)),pageSize=50,offset=(page-1)*pageSize;
    const search=String(url.searchParams.get("q")||"").trim().slice(0,120);
    const plan=String(url.searchParams.get("plan")||"").trim();
    const entitlement=String(url.searchParams.get("entitlement")||"").trim();
    const account=String(url.searchParams.get("account")||"").trim();
    const from=String(url.searchParams.get("from")||"").trim(),to=String(url.searchParams.get("to")||"").trim();
    const validDate=v=>!v||(/^\\d{4}-\\d{2}-\\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v);
    if(!validDate(from)||!validDate(to)||(from&&to&&from>to))return json({error:"Choose a valid account creation date range."},400);
    const where=["u.role='USER'","NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id)","NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)"],values=[];
    if(search){where.push("(u.email LIKE ? OR u.display_name LIKE ? OR u.id LIKE ?)");const term="%"+search+"%";values.push(term,term,term);}
    if(["FREE","PRIME","PREMIUM","PREMIUM_PLUS","ULTIMATE_PREMIUM","ULTRA_ULTIMATE_PREMIUM","PREMIUM_PLUS_PLUS"].includes(plan)){where.push("COALESCE(e.plan_key,u.plan_key,'FREE')=?");values.push(plan);}
    if(["ACTIVE","PENDING","SUSPENDED","EXPIRED"].includes(entitlement)){where.push("COALESCE(e.status,'ACTIVE')=?");values.push(entitlement);}
    if(["ACTIVE","SUSPENDED"].includes(account)){where.push("u.status=?");values.push(account);}
    if(from){where.push("date(u.created_at)>=date(?)");values.push(from);}
    if(to){where.push("date(u.created_at)<=date(?)");values.push(to);}
    const clause=where.join(" AND ");
    const count=await db.prepare("SELECT COUNT(*) AS total,SUM(CASE WHEN COALESCE(e.plan_key,u.plan_key,'FREE')='FREE' THEN 1 ELSE 0 END) AS free_users,SUM(CASE WHEN COALESCE(e.plan_key,u.plan_key,'FREE')<>'FREE' THEN 1 ELSE 0 END) AS paid_users,SUM(CASE WHEN u.status='ACTIVE' THEN 1 ELSE 0 END) AS active_accounts,SUM(CASE WHEN u.status='SUSPENDED' THEN 1 ELSE 0 END) AS suspended_accounts FROM users u LEFT JOIN user_entitlements e ON e.user_id=u.id WHERE "+clause).bind(...values).first();
    const orderBy=search?"CASE WHEN lower(u.email)=lower(?) OR u.id=? THEN 0 ELSE 1 END, u.created_at DESC":"u.created_at DESC";
    const orderValues=search?[search,search]:[];
    const rows=await db.prepare("SELECT u.id,u.email,u.display_name,u.status AS account_status,u.created_at,(SELECT MAX(a.created_at) FROM activity_log a WHERE a.actor_id=u.id OR (a.entity_type='USER_ACCOUNT' AND a.entity_id=u.id)) AS last_activity_at,COALESCE(e.plan_key,u.plan_key,'FREE') AS plan_key,COALESCE(p.display_name,'Free') AS plan_name,COALESCE(e.status,'ACTIVE') AS entitlement_status,e.starts_at,e.expires_at FROM users u LEFT JOIN user_entitlements e ON e.user_id=u.id LEFT JOIN plan_catalog p ON p.plan_key=COALESCE(e.plan_key,u.plan_key,'FREE') WHERE "+clause+" ORDER BY "+orderBy+" LIMIT ? OFFSET ?").bind(...values,...orderValues,pageSize,offset).all();
    const total=Number(count?.total||0);
    return json({users:rows.results||[],page,page_size:pageSize,total,has_more:offset+pageSize<total,summary:{free:Number(count?.free_users||0),paid:Number(count?.paid_users||0),active:Number(count?.active_accounts||0),suspended:Number(count?.suspended_accounts||0)}});
   }
   if(route==="primary-admin/user-details"&&request.method==="GET"){
    const targetId=String(url.searchParams.get("user_id")||"").trim();
    if(!targetId||targetId.length>128)return json({error:"A valid user ID is required."},400);
    const target=await db.prepare("SELECT u.id,u.email,u.display_name,u.status AS account_status,u.created_at,(SELECT MAX(a.created_at) FROM activity_log a WHERE a.actor_id=u.id OR (a.entity_type='USER_ACCOUNT' AND a.entity_id=u.id)) AS last_activity_at,COALESCE(e.plan_key,u.plan_key,'FREE') AS plan_key,COALESCE(p.display_name,'Free') AS plan_name,COALESCE(e.status,'ACTIVE') AS entitlement_status,e.starts_at,e.expires_at FROM users u LEFT JOIN user_entitlements e ON e.user_id=u.id LEFT JOIN plan_catalog p ON p.plan_key=COALESCE(e.plan_key,u.plan_key,'FREE') WHERE u.id=? AND u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)").bind(targetId).first();
    if(!target)return json({error:"User account not found."},404);
    const stats=await db.prepare("SELECT COUNT(DISTINCT c.id) AS campaigns,COUNT(t.id) AS tasks,SUM(CASE WHEN t.status='DONE' THEN 1 ELSE 0 END) AS completed_tasks,SUM(CASE WHEN t.id IS NOT NULL AND t.status<>'DONE' THEN 1 ELSE 0 END) AS open_tasks FROM campaigns c LEFT JOIN campaign_tasks t ON t.campaign_id=c.id WHERE c.owner_id=?").bind(targetId).first();
    const campaigns=await db.prepare("SELECT c.id,c.name,c.status,c.created_at,COUNT(t.id) AS task_count,SUM(CASE WHEN t.status='DONE' THEN 1 ELSE 0 END) AS completed_task_count FROM campaigns c LEFT JOIN campaign_tasks t ON t.campaign_id=c.id WHERE c.owner_id=? GROUP BY c.id,c.name,c.status,c.created_at ORDER BY c.created_at DESC LIMIT 100").bind(targetId).all();
    const facilities=await db.prepare("SELECT facility_key,window_start,used_units,limit_units,access_state,pause_reason,updated_at FROM facility_usage WHERE user_id=? ORDER BY updated_at DESC LIMIT 50").bind(targetId).all();
    const activity=await db.prepare("SELECT id,actor_id,action,entity_type,entity_id,details_json,created_at,(SELECT email FROM users WHERE id=activity_log.actor_id) AS actor_email FROM activity_log WHERE actor_id=? OR (entity_type='USER_ACCOUNT' AND entity_id=?) ORDER BY created_at DESC LIMIT 30").bind(targetId,targetId).all();
    return json({user:target,stats:{campaigns:Number(stats?.campaigns||0),tasks:Number(stats?.tasks||0),completed_tasks:Number(stats?.completed_tasks||0),open_tasks:Number(stats?.open_tasks||0)},campaigns:campaigns.results||[],facilities:facilities.results||[],activity:activity.results||[]});
   }
   if(route==="primary-admin/user-status"&&request.method==="PUT"){
    const body=await request.json().catch(()=>null),targetId=String(body?.user_id||"").trim(),status=String(body?.status||"");
    if(!targetId||targetId.length>128||!["ACTIVE","SUSPENDED"].includes(status))return json({error:"Choose a valid user and account status."},400);
    const target=await db.prepare("SELECT id FROM users WHERE id=? AND role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=users.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=users.id)").bind(targetId).first();
    if(!target)return json({error:"User account not found."},404);
    await db.prepare("UPDATE users SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=users.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=users.id)").bind(status,targetId).run();
    await db.batch([
      db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,status==="SUSPENDED"?"USER_ACCOUNT_SUSPENDED":"USER_ACCOUNT_REACTIVATED","USER_ACCOUNT",targetId,JSON.stringify({status})),
      db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),targetId,status==="SUSPENDED"?"ACCOUNT_SUSPENDED_BY_ADMIN":"ACCOUNT_REACTIVATED_BY_ADMIN","USER_ACCOUNT",targetId,JSON.stringify({status}))
     ]);
    return json({success:true,user_id:targetId,status});
   }
   if(route==="primary-admin/entitlement"&&request.method==="PUT"){
    const body=await request.json().catch(()=>null),userId=String(body?.user_id||""),planKey=String(body?.plan_key||""),status=String(body?.status||"ACTIVE"),expiresRaw=body?.expires_at,grantType=String(body?.grant_type||"PAYMENT_VERIFIED"),grantReason=String(body?.reason||"").trim().slice(0,500);
    const allowed=["FREE","PRIME","PREMIUM","PREMIUM_PLUS","ULTIMATE_PREMIUM","ULTRA_ULTIMATE_PREMIUM","PREMIUM_PLUS_PLUS"];
    if(!body||!userId||!allowed.includes(planKey)||!["ACTIVE","PENDING","SUSPENDED","EXPIRED"].includes(status)||!["PAYMENT_VERIFIED","COMPLIMENTARY"].includes(grantType))return json({error:"Invalid user plan assignment."},400);
    const target=await db.prepare("SELECT id FROM users WHERE id=? AND role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=users.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=users.id)").bind(userId).first();
    if(!target)return json({error:"User account not found."},404);
    if(grantType==="COMPLIMENTARY"&&(!ownerAccess||planKey==="FREE"||status!=="ACTIVE"||grantReason.length<8))return json({error:"Complimentary VIP grants require Primary Owner access, a paid plan, Active status and a reason of at least 8 characters."},403);
    if(grantType==="PAYMENT_VERIFIED"&&planKey!=="FREE"&&status==="ACTIVE"){
     const paid=await db.prepare("SELECT p.id FROM membership_payments p JOIN membership_enquiries e ON e.id=p.enquiry_id WHERE p.user_id=? AND p.plan_key=? AND p.status='VERIFIED' AND e.status='APPROVED' ORDER BY p.verified_at DESC LIMIT 1").bind(userId,planKey).first();
     if(!paid)return json({error:"A verified payment linked to an approved membership enquiry is required before activating a paid plan. Choose Complimentary grant only for an authorized owner-awarded VIP."},409);
    }
    const plan=await db.prepare("SELECT active,display_name FROM plan_catalog WHERE plan_key=?").bind(planKey).first();
    if(!plan||!plan.active)return json({error:"This plan is inactive. Activate it in Plan limits first."},409);
    let expiresAt=null;
    if(expiresRaw!==undefined&&expiresRaw!==null&&String(expiresRaw)!==""){
     const raw=String(expiresRaw);
     if(!/^\d{4}-\d{2}-\d{2}$/.test(raw))return json({error:"Expiry must be a valid date."},400);
     const parsed=new Date(raw+"T23:59:59.000Z");
     if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==raw)return json({error:"Expiry must be a valid date."},400);
     expiresAt=parsed.toISOString();
    }
    if(status==="ACTIVE"&&planKey!=="FREE"&&expiresAt&&Date.parse(expiresAt)<=Date.now())return json({error:"An active paid plan must have an expiry date in the future."},400);
    const effectiveUserPlan=status==="ACTIVE"&&(!expiresAt||Date.parse(expiresAt)>Date.now())?planKey:"FREE";
    await db.prepare("UPDATE users SET plan_key=?,plan_tier=?,plan_expires_at=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(effectiveUserPlan,effectiveUserPlan,effectiveUserPlan==="FREE"?null:expiresAt,userId).run();
    const entitlementUpdate=await db.prepare("UPDATE user_entitlements SET plan_key=?,status=?,starts_at=CURRENT_TIMESTAMP,expires_at=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(planKey,status,expiresAt,userId).run();
    if(!(entitlementUpdate.meta?.changes>0))await db.prepare("INSERT INTO user_entitlements (user_id,plan_key,status,starts_at,expires_at,updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP,?,CURRENT_TIMESTAMP)").bind(userId,planKey,status,expiresAt).run();
    const auditDetails={plan_key:planKey,status,expires_at:expiresAt,grant_type:grantType,reason:grantType==="COMPLIMENTARY"?grantReason:null};
    await db.prepare("CREATE TABLE IF NOT EXISTS platform_announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_by TEXT NOT NULL,recipient_count INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS platform_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,announcement_id TEXT NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'UPDATE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,read_at TEXT,UNIQUE(user_id,announcement_id))").run();
    const announcementId=crypto.randomUUID(),planLabel=plan.display_name||planKey.replaceAll("_"," ");
    const userMessage=status==="ACTIVE"?(planKey==="FREE"?"Your account is now on the Free plan.":"Your "+planLabel+" plan is now active."):"Your "+planLabel+" plan assignment status is "+status.toLowerCase()+".";
    await db.batch([
      db.prepare("INSERT INTO platform_announcements (id,title,message,category,created_by,recipient_count) VALUES (?,?,?,?,?,1)").bind(announcementId,"VIP plan updated",userMessage,"MEMBERSHIP",user.id),
      db.prepare("INSERT INTO platform_notifications (id,user_id,announcement_id,title,message,category) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),userId,announcementId,"VIP plan updated",userMessage,"MEMBERSHIP"),
      db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,grantType==="COMPLIMENTARY"?"COMPLIMENTARY_VIP_GRANTED":"USER_PLAN_ASSIGNED","USER_ACCOUNT",userId,JSON.stringify(auditDetails)),
      db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),userId,"MEMBERSHIP_ENTITLEMENT_UPDATED","USER_ACCOUNT",userId,JSON.stringify(auditDetails))
     ]);
    return json({success:true,grant_type:grantType,plan_key:planKey,status,expires_at:expiresAt,notification_created:true});
   }
   if(route==="primary-admin/user-plan-limits"&&(request.method==="GET"||request.method==="PUT")){
    await ensureVipMembershipSchema(db);
    await db.prepare("CREATE TABLE IF NOT EXISTS user_plan_limit_overrides (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,plan_key TEXT NOT NULL,limits_json TEXT NOT NULL DEFAULT '{}',active INTEGER NOT NULL DEFAULT 1,updated_by TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,plan_key))").run();
    const allowed=["FREE","PRIME","PREMIUM","PREMIUM_PLUS","ULTIMATE_PREMIUM","ULTRA_ULTIMATE_PREMIUM","PREMIUM_PLUS_PLUS"];
    if(request.method==="GET"){
     const userId=String(new URL(request.url).searchParams.get("user_id")||"").trim(),planKey=String(new URL(request.url).searchParams.get("plan_key")||"");
     if(!userId||!allowed.includes(planKey))return json({error:"Choose a valid User ID and plan."},400);
     const target=await db.prepare("SELECT id,email,display_name FROM users WHERE id=? AND role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=users.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=users.id)").bind(userId).first();
     if(!target)return json({error:"User account not found."},404);
     const [catalog,override,entitlement]=await Promise.all([db.prepare("SELECT plan_key,display_name,limits_json FROM plan_catalog WHERE plan_key=?").bind(planKey).first(),db.prepare("SELECT limits_json,active FROM user_plan_limit_overrides WHERE user_id=? AND plan_key=?").bind(userId,planKey).first(),db.prepare("SELECT plan_key,status FROM user_entitlements WHERE user_id=?").bind(userId).first()]);
     if(!catalog)return json({error:"Plan catalogue entry not found."},404);
     let base={};try{base=JSON.parse(catalog.limits_json||"{}")}catch{}let saved={};try{saved=JSON.parse(override?.limits_json||"{}")}catch{}
     return json({success:true,user:target,plan:{plan_key:planKey,display_name:catalog.display_name},limits:{...base,...saved},active:override?Number(override.active)===1:(entitlement?entitlement.status==="ACTIVE":true),has_override:!!override});
    }
    const body=await request.json().catch(()=>null),userId=String(body?.user_id||"").trim(),planKey=String(body?.plan_key||"");
    if(!body||!userId||!allowed.includes(planKey))return json({error:"Choose a valid User ID and plan."},400);
    const target=await db.prepare("SELECT id FROM users WHERE id=? AND role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=users.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=users.id)").bind(userId).first();
    if(!target)return json({error:"User account not found."},404);
    const catalog=await db.prepare("SELECT display_name FROM plan_catalog WHERE plan_key=?").bind(planKey).first();if(!catalog)return json({error:"Plan catalogue entry not found."},404);
    const limits=body.limits;if(!limits||typeof limits!=="object"||Array.isArray(limits)||Object.keys(limits).length>30)return json({error:"Plan limits must be a valid settings object."},400);
    for(const [key,value] of Object.entries(limits)){if(!/^[a-z0-9_]{2,40}$/.test(key))return json({error:"Invalid plan limit key."},400);if(key==="coin_multiplier"){if(typeof value!=="number"||!Number.isFinite(value)||value<1||value>10)return json({error:"Coin multiplier must be from 1x to 10x."},400);}else if(!Number.isSafeInteger(value)||value<0||value>1000000000)return json({error:"Plan limits must be whole numbers from 0 upward."},400);}
    const active=body.active===false?0:1,limitsJson=JSON.stringify(limits),previous=await db.prepare("SELECT expires_at FROM user_entitlements WHERE user_id=?").bind(userId).first();
    if(active&&previous?.expires_at&&Date.parse(previous.expires_at)<=Date.now())return json({error:"This user's plan expiry has passed. Update the expiry in User plan assignment before activating it."},409);
    await db.batch([
     db.prepare("INSERT INTO user_plan_limit_overrides(user_id,plan_key,limits_json,active,updated_by,updated_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id,plan_key) DO UPDATE SET limits_json=excluded.limits_json,active=excluded.active,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP").bind(userId,planKey,limitsJson,active,user.id),
     db.prepare("INSERT INTO user_entitlements(user_id,plan_key,status,starts_at,expires_at,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET plan_key=excluded.plan_key,status=excluded.status,starts_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP").bind(userId,planKey,active?"ACTIVE":"SUSPENDED",previous?.expires_at||null),
     db.prepare("UPDATE users SET plan_key=?,plan_tier=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(active?planKey:"FREE",active?planKey:"FREE",userId),
     db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"USER_PLAN_LIMITS_UPDATED","USER_ACCOUNT",userId,JSON.stringify({plan_key:planKey,active,limits}))
    ]);
    const verified=await db.prepare("SELECT limits_json,active FROM user_plan_limit_overrides WHERE user_id=? AND plan_key=?").bind(userId,planKey).first();if(!verified||verified.limits_json!==limitsJson||Number(verified.active)!==active)throw new Error("User plan settings could not be verified after saving.");
    return json({success:true,user_id:userId,plan_key:planKey,active:!!active});
   }
   if(route==="brand-portfolio"){
    await db.prepare("CREATE TABLE IF NOT EXISTS as_brand_organisations (id TEXT PRIMARY KEY,owner_user_id TEXT NOT NULL,name TEXT NOT NULL,slug TEXT NOT NULL,website_url TEXT NOT NULL DEFAULT '',industry TEXT NOT NULL DEFAULT '',description TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','ARCHIVED')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(owner_user_id,slug))").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_as_brand_org_owner ON as_brand_organisations(owner_user_id,status,created_at DESC)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS as_brand_products (id TEXT PRIMARY KEY,organisation_id TEXT NOT NULL REFERENCES as_brand_organisations(id) ON DELETE CASCADE,name TEXT NOT NULL,sku TEXT NOT NULL DEFAULT '',category TEXT NOT NULL DEFAULT '',product_url TEXT NOT NULL DEFAULT '',description TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','ACTIVE','ARCHIVED')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_as_brand_products_org ON as_brand_products(organisation_id,status,created_at DESC)").run();
    const canSeeAll=!!ownerAccess;
    if(request.method==="GET"){
     const organisations=await (canSeeAll?db.prepare("SELECT id,owner_user_id,name,slug,website_url,industry,description,status,created_at FROM as_brand_organisations ORDER BY created_at DESC LIMIT 500").all():db.prepare("SELECT id,owner_user_id,name,slug,website_url,industry,description,status,created_at FROM as_brand_organisations WHERE owner_user_id=? ORDER BY created_at DESC LIMIT 100").bind(user.id).all());
     const ids=(organisations.results||[]).map(x=>x.id);
     let products=[];
     if(ids.length){const placeholders=ids.map(()=>"?").join(",");const found=await db.prepare("SELECT id,organisation_id,name,sku,category,product_url,description,status,created_at FROM as_brand_products WHERE organisation_id IN ("+placeholders+") ORDER BY created_at DESC LIMIT 2000").bind(...ids).all();products=found.results||[];}
     return json({organisations:organisations.results||[],products,scope:canSeeAll?"OWNER_ALL":"OWNED"});
    }
    if(request.method==="POST"){
     const body=await request.json().catch(()=>null),action=String(body?.action||"").toUpperCase();
     if(action==="CREATE_ORGANISATION"){
      const name=String(body.name||"").trim(),slug=String(body.slug||"").trim().toLowerCase(),website=String(body.website_url||"").trim(),industry=String(body.industry||"").trim(),description=String(body.description||"").trim();
      if(name.length<2||name.length>120||!/^[a-z0-9][a-z0-9-]{1,59}$/.test(slug))return json({error:"Enter an organisation name and a valid slug (2–60 lowercase letters, numbers or hyphens)."},400);
      if(website){try{const u=new URL(website);if(u.protocol!=="https:"||u.username||u.password)return json({error:"Website must be a valid HTTPS URL."},400)}catch{return json({error:"Website must be a valid HTTPS URL."},400)}}
      if(industry.length>100||description.length>2000)return json({error:"Industry or description is too long."},400);
      const id=crypto.randomUUID();try{await db.prepare("INSERT INTO as_brand_organisations(id,owner_user_id,name,slug,website_url,industry,description) VALUES(?,?,?,?,?,?,?)").bind(id,user.id,name,slug,website,industry,description).run()}catch(e){if(/unique/i.test(e?.message||""))return json({error:"You already use this slug in another organisation."},409);throw e}
      await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"BRAND_ORGANISATION_CREATED","BRAND_ORGANISATION",id,JSON.stringify({name,slug})).run();
      return json({success:true,organisation:{id,name,slug,status:"ACTIVE"}},201);
     }
     if(action==="CREATE_PRODUCT"){
      const orgId=String(body.organisation_id||""),name=String(body.name||"").trim(),sku=String(body.sku||"").trim(),category=String(body.category||"").trim(),url=String(body.product_url||"").trim(),description=String(body.description||"").trim();
      if(!/^[a-f0-9-]{36}$/i.test(orgId)||name.length<2||name.length>140||sku.length>80||category.length>100||description.length>2000)return json({error:"Enter a valid organisation and product details."},400);
      if(url){try{const u=new URL(url);if(u.protocol!=="https:"||u.username||u.password)return json({error:"Product URL must be a valid HTTPS URL."},400)}catch{return json({error:"Product URL must be a valid HTTPS URL."},400)}}
      const org=await db.prepare("SELECT id FROM as_brand_organisations WHERE id=? AND owner_user_id=? AND status='ACTIVE'").bind(orgId,user.id).first();if(!org)return json({error:"Organisation not found or you do not have permission to add products."},404);
      const id=crypto.randomUUID();await db.prepare("INSERT INTO as_brand_products(id,organisation_id,name,sku,category,product_url,description,status) VALUES(?,?,?,?,?,?,?,'DRAFT')").bind(id,orgId,name,sku,category,url,description).run();
      await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"BRAND_PRODUCT_CREATED","BRAND_PRODUCT",id,JSON.stringify({organisation_id:orgId,name})).run();
      return json({success:true,product:{id,organisation_id:orgId,name,status:"DRAFT"}},201);
     }
     return json({error:"Unsupported brand portfolio action."},400);
    }
    if(request.method==="PATCH"){
     const body=await request.json().catch(()=>null),action=String(body?.action||"").toUpperCase(),id=String(body?.id||"");
     if(!/^[a-f0-9-]{36}$/i.test(id))return json({error:"A valid product ID is required."},400);
     const product=await db.prepare("SELECT p.id,p.organisation_id,p.status FROM as_brand_products p JOIN as_brand_organisations o ON o.id=p.organisation_id WHERE p.id=? AND o.owner_user_id=?").bind(id,user.id).first();if(!product)return json({error:"Product not found or access denied."},404);
     if(action==="UPDATE_PRODUCT_STATUS"){
      const status=String(body.status||"").toUpperCase();if(!["DRAFT","ACTIVE"].includes(status))return json({error:"Choose DRAFT or ACTIVE."},400);
      await db.prepare("UPDATE as_brand_products SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,id).run();
     }else if(action==="ARCHIVE_PRODUCT"){
      await db.prepare("UPDATE as_brand_products SET status='ARCHIVED',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id).run();
     }else return json({error:"Unsupported product update action."},400);
     await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"BRAND_PRODUCT_UPDATED","BRAND_PRODUCT",id,JSON.stringify({from:product.status,action})).run();
     return json({success:true});
    }
    return json({error:"Method not allowed."},405);
   }
   if(route==="primary-admin/network"){
    if(!ownerAccess)return json({error:"Enterprise and marketplace network controls are reserved for the Primary Super Admin."},403);
    await ensureVipMembershipSchema(db);
    await db.prepare("CREATE TABLE IF NOT EXISTS as_marketplace_connectors (id TEXT PRIMARY KEY,slug TEXT NOT NULL UNIQUE,name TEXT NOT NULL,category TEXT NOT NULL DEFAULT 'MARKETPLACE',website_url TEXT NOT NULL DEFAULT '',description TEXT NOT NULL DEFAULT '',integration_type TEXT NOT NULL CHECK(integration_type IN ('OFFICIAL_API','PARTNER_API','OAUTH','MANUAL')),cost_model TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK(cost_model IN ('FREE','PAID','UNKNOWN')),status TEXT NOT NULL DEFAULT 'PROPOSED' CHECK(status IN ('PROPOSED','AWAITING_APPROVAL','SANDBOX','ACTIVE','PAUSED','RETIRED')),supported_operations_json TEXT NOT NULL DEFAULT '[]',regions_json TEXT NOT NULL DEFAULT '[]',terms_url TEXT NOT NULL DEFAULT '',verification_note TEXT NOT NULL DEFAULT '',created_by TEXT NOT NULL,approved_by TEXT,approved_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_as_marketplace_connectors_status ON as_marketplace_connectors(status,created_at DESC)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS as_network_partner_applications (id TEXT PRIMARY KEY,applicant_user_id TEXT,applicant_type TEXT NOT NULL CHECK(applicant_type IN ('BRAND','AGENCY','MARKETPLACE')),organisation_name TEXT NOT NULL,contact_email TEXT NOT NULL,website_url TEXT NOT NULL DEFAULT '',requested_marketplaces_json TEXT NOT NULL DEFAULT '[]',integration_details TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','NEEDS_INFO','APPROVED','REJECTED')),owner_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_as_network_applications_status ON as_network_partner_applications(status,created_at DESC)").run();
    await db.prepare("CREATE TABLE IF NOT EXISTS as_network_plan_entitlements (plan_key TEXT PRIMARY KEY,api_requests_per_minute INTEGER NOT NULL DEFAULT 0 CHECK(api_requests_per_minute>=0),api_requests_daily INTEGER NOT NULL DEFAULT 0 CHECK(api_requests_daily>=0),api_clients INTEGER NOT NULL DEFAULT 0 CHECK(api_clients>=0),marketplace_connections INTEGER NOT NULL DEFAULT 0 CHECK(marketplace_connections>=0),product_slots INTEGER NOT NULL DEFAULT 0 CHECK(product_slots>=0),campaign_slots INTEGER NOT NULL DEFAULT 0 CHECK(campaign_slots>=0),updated_by TEXT,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("INSERT OR IGNORE INTO as_network_plan_entitlements(plan_key) SELECT plan_key FROM plan_catalog").run();
    if(request.method==="GET"){
     const [connectors,applications,plans]=await Promise.all([
      db.prepare("SELECT id,slug,name,category,website_url,description,integration_type,cost_model,status,supported_operations_json,regions_json,terms_url,verification_note,created_at,updated_at FROM as_marketplace_connectors ORDER BY created_at DESC LIMIT 250").all(),
      db.prepare("SELECT id,applicant_type,organisation_name,contact_email,website_url,requested_marketplaces_json,integration_details,status,owner_note,created_at,updated_at FROM as_network_partner_applications ORDER BY created_at DESC LIMIT 250").all(),
      db.prepare("SELECT p.plan_key,p.display_name,p.active,COALESCE(n.api_requests_per_minute,0) AS api_requests_per_minute,COALESCE(n.api_requests_daily,0) AS api_requests_daily,COALESCE(n.api_clients,0) AS api_clients,COALESCE(n.marketplace_connections,0) AS marketplace_connections,COALESCE(n.product_slots,0) AS product_slots,COALESCE(n.campaign_slots,0) AS campaign_slots FROM plan_catalog p LEFT JOIN as_network_plan_entitlements n ON n.plan_key=p.plan_key ORDER BY CASE p.plan_key WHEN 'FREE' THEN 0 WHEN 'PRIME' THEN 1 WHEN 'PREMIUM' THEN 2 WHEN 'PREMIUM_PLUS' THEN 3 WHEN 'ULTIMATE_PREMIUM' THEN 4 WHEN 'ULTRA_ULTIMATE_PREMIUM' THEN 5 WHEN 'PREMIUM_PLUS_PLUS' THEN 6 ELSE 99 END").all()
     ]);
     const stats={connectors:connectors.results?.length||0,active_connectors:(connectors.results||[]).filter(x=>x.status==="ACTIVE").length,pending_applications:(applications.results||[]).filter(x=>x.status==="PENDING").length,plans:plans.results?.length||0};
     return json({connectors:connectors.results||[],applications:applications.results||[],plans:plans.results||[],stats});
    }
    if(request.method==="POST"){
     const body=await request.json().catch(()=>null);
     if(!body||body.action!=="CREATE_CONNECTOR")return json({error:"Unsupported network action."},400);
     const name=String(body.name||"").trim(),slug=String(body.slug||"").trim().toLowerCase(),website=String(body.website_url||"").trim(),description=String(body.description||"").trim();
     const integration=String(body.integration_type||"").toUpperCase(),cost=String(body.cost_model||"UNKNOWN").toUpperCase();
     if(name.length<2||name.length>100||!/^[a-z0-9][a-z0-9-]{1,59}$/.test(slug))return json({error:"Enter a connector name and a valid unique slug (letters, numbers and hyphens)."},400);
     if(website){try{const u=new URL(website);if(u.protocol!=="https:"||u.username||u.password)return json({error:"Connector website must be a valid HTTPS URL."},400)}catch{return json({error:"Connector website must be a valid HTTPS URL."},400)}}
     if(!["OFFICIAL_API","PARTNER_API","OAUTH","MANUAL"].includes(integration)||!["FREE","PAID","UNKNOWN"].includes(cost))return json({error:"Choose a supported integration type and cost model."},400);
     if(description.length>2000)return json({error:"Description must be 2,000 characters or fewer."},400);
     const id=crypto.randomUUID();
     try{await db.prepare("INSERT INTO as_marketplace_connectors(id,slug,name,website_url,description,integration_type,cost_model,status,created_by) VALUES(?,?,?,?,?,?,?,'PROPOSED',?)").bind(id,slug,name,website,description,integration,cost,user.id).run()}catch(error){if(/unique/i.test(error?.message||""))return json({error:"That connector slug is already in use."},409);throw error}
     await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"NETWORK_CONNECTOR_CREATED","MARKETPLACE_CONNECTOR",id,JSON.stringify({slug,name,integration_type:integration,cost_model:cost,status:"PROPOSED"})).run();
     return json({success:true,connector:{id,slug,name,status:"PROPOSED"}},201);
    }
    if(request.method==="PATCH"){
     const body=await request.json().catch(()=>null),action=String(body?.action||"").toUpperCase();
     if(action==="UPDATE_CONNECTOR"){
      const id=String(body.id||""),status=String(body.status||"").toUpperCase(),note=String(body.verification_note||"").trim(),terms=String(body.terms_url||"").trim();
      if(!/^[a-f0-9-]{36}$/i.test(id)||!["PROPOSED","AWAITING_APPROVAL","SANDBOX","ACTIVE","PAUSED","RETIRED"].includes(status))return json({error:"Choose a valid connector and status."},400);
      const current=await db.prepare("SELECT id,name,status FROM as_marketplace_connectors WHERE id=?").bind(id).first();if(!current)return json({error:"Marketplace connector not found."},404);
      if(status==="ACTIVE"&&note.length<20)return json({error:"Before activating a connector, record at least 20 characters describing the verified integration, permissions and test evidence."},400);
      if(terms){try{const u=new URL(terms);if(u.protocol!=="https:"||u.username||u.password)return json({error:"Terms URL must be a valid HTTPS URL."},400)}catch{return json({error:"Terms URL must be a valid HTTPS URL."},400)}}
      await db.prepare("UPDATE as_marketplace_connectors SET status=?,verification_note=?,terms_url=?,approved_by=CASE WHEN ?='ACTIVE' THEN ? ELSE approved_by END,approved_at=CASE WHEN ?='ACTIVE' THEN CURRENT_TIMESTAMP ELSE approved_at END,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,note,terms,status,user.id,status,id).run();
      await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"NETWORK_CONNECTOR_STATUS_UPDATED","MARKETPLACE_CONNECTOR",id,JSON.stringify({name:current.name,from:current.status,to:status})).run();
      return json({success:true});
     }
     if(action==="UPDATE_PLAN_ENTITLEMENT"){
      const key=String(body.plan_key||"").toUpperCase(),allowed=["FREE","PRIME","PREMIUM","PREMIUM_PLUS","ULTIMATE_PREMIUM","ULTRA_ULTIMATE_PREMIUM","PREMIUM_PLUS_PLUS"];
      if(!allowed.includes(key))return json({error:"Choose a valid membership plan."},400);
      const fields=["api_requests_per_minute","api_requests_daily","api_clients","marketplace_connections","product_slots","campaign_slots"];
      const values=[];for(const field of fields){const n=body[field];if(!Number.isSafeInteger(n)||n<0||n>1000000000)return json({error:"All network limits must be whole numbers from 0 to 1,000,000,000."},400);values.push(n)}
      const result=await db.prepare("INSERT INTO as_network_plan_entitlements(plan_key,api_requests_per_minute,api_requests_daily,api_clients,marketplace_connections,product_slots,campaign_slots,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(plan_key) DO UPDATE SET api_requests_per_minute=excluded.api_requests_per_minute,api_requests_daily=excluded.api_requests_daily,api_clients=excluded.api_clients,marketplace_connections=excluded.marketplace_connections,product_slots=excluded.product_slots,campaign_slots=excluded.campaign_slots,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP").bind(key,...values,user.id).run();
      const saved=await db.prepare("SELECT plan_key,api_requests_per_minute,api_requests_daily,api_clients,marketplace_connections,product_slots,campaign_slots,updated_at FROM as_network_plan_entitlements WHERE plan_key=?").bind(key).first();
      if(!saved)throw new Error("Network plan entitlement could not be verified after saving.");
      await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"NETWORK_PLAN_ENTITLEMENT_UPDATED","PLAN",key,JSON.stringify(saved)).run();
      return json({success:true,entitlement:saved});
     }
     if(action==="REVIEW_APPLICATION"){
      const id=String(body.id||""),status=String(body.status||"").toUpperCase(),note=String(body.owner_note||"").trim();
      if(!/^[a-f0-9-]{36}$/i.test(id)||!["NEEDS_INFO","APPROVED","REJECTED"].includes(status)||note.length>2000)return json({error:"Choose a valid partner application decision and note."},400);
      const current=await db.prepare("SELECT id,status,organisation_name FROM as_network_partner_applications WHERE id=?").bind(id).first();if(!current)return json({error:"Partner application not found."},404);
      await db.prepare("UPDATE as_network_partner_applications SET status=?,owner_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,note,user.id,id).run();
      await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"NETWORK_PARTNER_APPLICATION_REVIEWED","NETWORK_PARTNER_APPLICATION",id,JSON.stringify({organisation_name:current.organisation_name,from:current.status,to:status})).run();
      return json({success:true});
     }
     return json({error:"Unsupported network update action."},400);
    }
    return json({error:"Method not allowed."},405);
   }
   if(route==="primary-admin/plans"&&request.method==="GET"){
    await ensureVipMembershipSchema(db);
    const plans=await db.prepare("SELECT plan_key,display_name,limits_json,active,updated_at FROM plan_catalog ORDER BY CASE plan_key WHEN 'PRIME' THEN 1 WHEN 'PREMIUM' THEN 2 WHEN 'PREMIUM_PLUS' THEN 3 WHEN 'ULTIMATE_PREMIUM' THEN 4 WHEN 'ULTRA_ULTIMATE_PREMIUM' THEN 5 WHEN 'PREMIUM_PLUS_PLUS' THEN 6 ELSE 99 END").all();
    return json({plans:plans.results||[]});
   }
   if(route==="primary-admin/plan"&&request.method==="PUT"){
    await ensureVipMembershipSchema(db);
    const body=await request.json().catch(()=>null),key=String(body?.plan_key||""),name=String(body?.display_name||"").trim();
    const allowed=["FREE","PRIME","PREMIUM","PREMIUM_PLUS","ULTIMATE_PREMIUM","ULTRA_ULTIMATE_PREMIUM","PREMIUM_PLUS_PLUS"];
    if(!body||!allowed.includes(key)||name.length<2||name.length>60)return json({error:"Invalid plan details."},400);
    const limits=body.limits;
    const previous=await db.prepare("SELECT display_name,limits_json,active FROM plan_catalog WHERE plan_key=?").bind(key).first();
    if(!limits||typeof limits!=="object"||Array.isArray(limits)||Object.keys(limits).length>30)return json({error:"Plan limits must be a valid settings object."},400);
    for(const [k,v] of Object.entries(limits)){if(!/^[a-z0-9_]{2,40}$/.test(k))return json({error:"Invalid plan limit key."},400);if(k==="coin_multiplier"){if(typeof v!=="number"||!Number.isFinite(v)||v<1||v>10)return json({error:"Coin multiplier must be a number from 1x to 10x."},400);}else if(!Number.isSafeInteger(v)||v<0||v>1000000000)return json({error:"Plan limits must be whole numbers from 0 upward, except the decimal coin multiplier."},400);}
    const active=body.active===false?0:1,limitsJson=JSON.stringify(limits);
     await db.prepare("INSERT INTO plan_catalog(plan_key,display_name,limits_json,active,updated_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(plan_key) DO UPDATE SET display_name=excluded.display_name,limits_json=excluded.limits_json,active=excluded.active,updated_at=CURRENT_TIMESTAMP").bind(key,name,limitsJson,active).run();
     const saved=await db.prepare("SELECT plan_key,display_name,limits_json,active,updated_at FROM plan_catalog WHERE plan_key=?").bind(key).first();
     if(!saved||saved.display_name!==name||saved.limits_json!==limitsJson||Number(saved.active)!==active)throw new Error("Plan settings could not be verified after saving.");
    await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"PLAN_SETTINGS_UPDATED","PLAN",key,JSON.stringify({before:previous||null,after:{display_name:name,limits,active:body.active===false?0:1}})).run();
    return json({success:true,plan:saved});
   }
   return json({error:"Method not allowed.",code:"PRIMARY_ADMIN_METHOD_NOT_HANDLED",route,method:request.method},405);
  }
  // Standard User APIs remain separate; Primary Owner control APIs are dispatched above.
  if(route==="usage"&&request.method==="GET"){
   await db.prepare("UPDATE user_entitlements SET status='EXPIRED',updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND status='ACTIVE' AND expires_at IS NOT NULL AND datetime(expires_at)<=CURRENT_TIMESTAMP").bind(user.id).run();
   const entitlementRecord=await db.prepare("SELECT e.plan_key,e.status,e.starts_at,e.expires_at FROM user_entitlements e WHERE e.user_id=?").bind(user.id).first();
   const entitlement=await db.prepare("SELECT e.plan_key,e.status,e.starts_at,e.expires_at FROM user_entitlements e WHERE e.user_id=? AND e.status='ACTIVE' AND e.starts_at<=CURRENT_TIMESTAMP AND (e.expires_at IS NULL OR datetime(e.expires_at)>CURRENT_TIMESTAMP)").bind(user.id).first();
   let planKey=entitlement?.plan_key||(entitlementRecord?"FREE":(user.plan_key||"FREE"));
   let catalogPlan=await db.prepare("SELECT display_name,limits_json,active FROM plan_catalog WHERE plan_key=?").bind(planKey).first();
   if(!catalogPlan||!catalogPlan.active){planKey="FREE";catalogPlan=await db.prepare("SELECT display_name,limits_json,active FROM plan_catalog WHERE plan_key='FREE'").first();}
   let planLimits={};try{planLimits=JSON.parse(catalogPlan?.limits_json||"{}")}catch{}
   const userLimitOverride=await db.prepare("SELECT limits_json FROM user_plan_limit_overrides WHERE user_id=? AND plan_key=? AND active=1").bind(user.id,planKey).first();if(userLimitOverride){try{planLimits={...planLimits,...JSON.parse(userLimitOverride.limits_json||"{}")}}catch{}}
   const membershipCatalog=entitlementRecord?await db.prepare("SELECT display_name FROM plan_catalog WHERE plan_key=?").bind(entitlementRecord.plan_key).first():null;
   const plan={key:planKey,name:catalogPlan?.display_name||(planKey==="FREE"?"Free":planKey),membership_name:entitlement?catalogPlan?.display_name:(membershipCatalog?.display_name||catalogPlan?.display_name||"Free"),status:entitlement?"ACTIVE":(entitlementRecord?.status||"ACTIVE"),starts_at:entitlement?.starts_at||entitlementRecord?.starts_at||null,expires_at:entitlement?.expires_at||entitlementRecord?.expires_at||null,limits:planLimits};
   const policies=await db.prepare("SELECT facility_key,window_seconds,max_units,auto_pause FROM usage_policies WHERE enabled=1 ORDER BY facility_key").all();
   const usage=await db.prepare("SELECT facility_key,window_start,used_units,limit_units,access_state,pause_reason,updated_at FROM facility_usage WHERE user_id=? ORDER BY updated_at DESC").bind(user.id).all();
   const usageByFacility=new Map((usage.results||[]).map(row=>[row.facility_key,row]));
   const facilities=(policies.results||[]).map(policy=>{const current=usageByFacility.get(policy.facility_key);return {key:policy.facility_key,window_seconds:policy.window_seconds,limit_units:policy.max_units,auto_pause:!!policy.auto_pause,used_units:current?.used_units||0,access_state:current?.access_state||"ACTIVE",pause_reason:current?.pause_reason||null,window_start:current?.window_start||null};});
   return json({plan,facilities,usage_message:"When a facility reaches its available usage limit, it may be paused until capacity becomes available. Contact support or purchase additional capacity if offered."});
  }
  if(route==="activity"&&request.method==="GET"){
   const rows=await db.prepare("SELECT id,action,entity_type,entity_id,details_json,created_at FROM activity_log WHERE actor_id=? ORDER BY created_at DESC LIMIT 30").bind(user.id).all();
   return json({activity:rows.results||[]});
  }
  if(route==="campaign-report"&&request.method==="GET"){
   await ensureCampaignReferralSchema(db);
   await db.prepare("CREATE TABLE IF NOT EXISTS social_publish_history (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,campaign_id TEXT,provider TEXT NOT NULL,account_id TEXT NOT NULL,account_name TEXT NOT NULL DEFAULT '',published INTEGER NOT NULL DEFAULT 0,post_url TEXT,error TEXT,http_status INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS social_publish_schedules (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,campaign_id TEXT,targets_json TEXT NOT NULL,payload_json TEXT NOT NULL,scheduled_at TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'QUEUED',attempts INTEGER NOT NULL DEFAULT 0,last_error TEXT,finished_at TEXT,lease_until INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   const iso=(v)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
   const today=new Date().toISOString().slice(0,10),defaultFrom=new Date(Date.now()-29*86400000).toISOString().slice(0,10);
   const from=String(url.searchParams.get("from")||defaultFrom),to=String(url.searchParams.get("to")||today),campaignId=String(url.searchParams.get("campaign_id")||"").trim();
   if(!iso(from)||!iso(to)||from>to)return json({error:"Choose a valid date range."},400);
   if((Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z"))/86400000>365)return json({error:"Report range cannot exceed 366 days."},400);
   const owned=await db.prepare("SELECT id,name,status FROM campaigns WHERE owner_id=? AND (?='' OR id=?) ORDER BY name").bind(user.id,campaignId,campaignId).all();
   if(campaignId&&!(owned.results||[]).length)return json({error:"Campaign not found in your account."},404);
   const ids=(owned.results||[]).map(x=>x.id);
   if(!ids.length)return json({from,to,campaigns:[],daily:[],providers:[],tasks:{TODO:0,IN_PROGRESS:0,DONE:0},publishing:{attempts:0,published:0},schedules:{QUEUED:0,PROCESSING:0,PUBLISHED:0,PARTIAL:0,FAILED:0,CANCELLED:0},metric_note:"Only recorded visits, clicks, task states and publishing records are included."});
   const marks=ids.map(()=>"?").join(",");
   const [dailyRef,dailyPost,providers,taskRows,publish,scheduleRows,campaignRows]=await Promise.all([
    db.prepare("SELECT date(created_at) AS day,source,COUNT(*) AS total FROM campaign_referral_clicks WHERE campaign_id IN ("+marks+") AND date(created_at) BETWEEN ? AND ? GROUP BY date(created_at),source ORDER BY day").bind(...ids,from,to).all(),
    db.prepare("SELECT date(created_at) AS day,source,COUNT(*) AS total FROM campaign_post_clicks WHERE campaign_id IN ("+marks+") AND date(created_at) BETWEEN ? AND ? GROUP BY date(created_at),source ORDER BY day").bind(...ids,from,to).all(),
    db.prepare("SELECT provider,COUNT(*) AS attempts,SUM(CASE WHEN published=1 THEN 1 ELSE 0 END) AS published FROM social_publish_history WHERE user_id=? AND campaign_id IN ("+marks+") AND date(created_at) BETWEEN ? AND ? GROUP BY provider ORDER BY attempts DESC").bind(user.id,...ids,from,to).all(),
    db.prepare("SELECT status,COUNT(*) AS total FROM campaign_tasks WHERE campaign_id IN ("+marks+") GROUP BY status").bind(...ids).all(),
    db.prepare("SELECT COUNT(*) AS attempts,SUM(CASE WHEN published=1 THEN 1 ELSE 0 END) AS published FROM social_publish_history WHERE user_id=? AND campaign_id IN ("+marks+") AND date(created_at) BETWEEN ? AND ?").bind(user.id,...ids,from,to).first(),
    db.prepare("SELECT status,COUNT(*) AS total FROM social_publish_schedules WHERE user_id=? AND campaign_id IN ("+marks+") AND date(scheduled_at) BETWEEN ? AND ? GROUP BY status").bind(user.id,...ids,from,to).all(),
    db.prepare("SELECT c.id,c.name,c.status,(SELECT COUNT(*) FROM campaign_referral_clicks r WHERE r.campaign_id=c.id AND date(r.created_at) BETWEEN ? AND ?) AS referral_visits,(SELECT COUNT(*) FROM campaign_post_clicks p WHERE p.campaign_id=c.id AND date(p.created_at) BETWEEN ? AND ?) AS post_clicks,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id) AS tasks,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status='DONE') AS completed_tasks,(SELECT COUNT(*) FROM social_publish_history h WHERE h.campaign_id=c.id AND h.user_id=? AND date(h.created_at) BETWEEN ? AND ?) AS publish_attempts,(SELECT COUNT(*) FROM social_publish_history h WHERE h.campaign_id=c.id AND h.user_id=? AND h.published=1 AND date(h.created_at) BETWEEN ? AND ?) AS published_posts,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status<>'DONE' AND t.due_date IS NOT NULL AND t.due_date<date('now')) AS overdue_tasks,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status<>'DONE' AND t.review_due_date IS NOT NULL AND t.review_due_date<date('now')) AS overdue_reviews,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status<>'DONE' AND t.due_date BETWEEN date('now') AND date('now','+7 days')) AS due_next_7_days,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status<>'DONE' AND t.priority IN ('HIGH','URGENT')) AS high_priority_open_tasks,(SELECT COUNT(*) FROM social_publish_history h WHERE h.campaign_id=c.id AND h.user_id=? AND h.published=0 AND date(h.created_at) BETWEEN ? AND ?) AS failed_publish_attempts,(SELECT COUNT(*) FROM social_publish_schedules s WHERE s.campaign_id=c.id AND s.user_id=? AND s.status='QUEUED') AS queued_posts FROM campaigns c WHERE c.id IN ("+marks+") ORDER BY c.name").bind(from,to,from,to,user.id,from,to,user.id,from,to,user.id,from,to,user.id,...ids).all()
   ]);
   const dailyMap=new Map();for(const row of [...(dailyRef.results||[]).map(x=>({...x,kind:"referral"})),...(dailyPost.results||[]).map(x=>({...x,kind:"post_click"}))]){const key=row.day+"|"+row.kind+"|"+row.source;dailyMap.set(key,{day:row.day,kind:row.kind,source:row.source,total:Number(row.total||0)})}
   const tasks={TODO:0,IN_PROGRESS:0,DONE:0};for(const x of taskRows.results||[])tasks[x.status]=Number(x.total||0);
   const schedules={QUEUED:0,PROCESSING:0,PUBLISHED:0,PARTIAL:0,FAILED:0,CANCELLED:0};for(const x of scheduleRows.results||[])schedules[x.status]=Number(x.total||0);
   return json({from,to,comparison,campaigns:campaignRows.results||[],daily:[...dailyMap.values()].sort((a,b)=>a.day.localeCompare(b.day)||a.kind.localeCompare(b.kind)),providers:providers.results||[],tasks,publishing:{attempts:Number(publish?.attempts||0),published:Number(publish?.published||0)},schedules,metric_note:"Visits and clicks are deduplicated tracked events. Task totals show current status; publishing counts are stored attempts. Period comparison uses the immediately preceding equal-length date range; task counts are current snapshots."});
  }
  if(route==="campaigns"&&request.method==="GET"){
   await ensureCampaignReferralSchema(db);
   const rows=await db.prepare("SELECT c.id,c.name,c.objective,c.post_url,c.tier,c.channels_json,c.status,c.start_date,c.end_date,c.created_at,c.updated_at,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id) AS task_count,(SELECT COUNT(*) FROM campaign_tasks t WHERE t.campaign_id=c.id AND t.status='DONE') AS completed_task_count,(SELECT COUNT(*) FROM campaign_referral_clicks rc WHERE rc.campaign_id=c.id) AS referral_clicks,(SELECT COUNT(*) FROM campaign_post_clicks pc WHERE pc.campaign_id=c.id) AS post_clicks,(SELECT COUNT(*) FROM campaign_referral_clicks rc WHERE rc.campaign_id=c.id AND rc.source='whatsapp') AS visits_whatsapp,(SELECT COUNT(*) FROM campaign_referral_clicks rc WHERE rc.campaign_id=c.id AND rc.source='facebook') AS visits_facebook,(SELECT COUNT(*) FROM campaign_referral_clicks rc WHERE rc.campaign_id=c.id AND rc.source='direct') AS visits_direct FROM campaigns c WHERE c.owner_id=? ORDER BY c.created_at DESC LIMIT 100").bind(user.id).all();
   return json({campaigns:rows.results||[]});
  }
  if(route==="campaigns"&&request.method==="POST"){
   const body=await request.json().catch(()=>null);
   if(!body||typeof body!=="object")return json({error:"A valid JSON request is required."},400);
   const name=String(body.name||"").trim(),objective=String(body.objective||"").trim(),postUrl=String(body.post_url||"").trim(),tier=String(body.tier||"FREE");
   const actionType=String(body.action_type||"").toUpperCase(),rewardCoins=Number(body.reward_coins),quantity=Number(body.quantity),totalReward=rewardCoins*quantity;
   if(!["FOLLOW","LIKE","COMMENT","SHARE","SUBSCRIBE"].includes(actionType)||(actionType==="SUBSCRIBE"&&channels[0]!=="YouTube")||!Number.isSafeInteger(rewardCoins)||rewardCoins<1||rewardCoins>100000||!Number.isSafeInteger(quantity)||quantity<1||quantity>100000||!Number.isSafeInteger(totalReward)||totalReward<1||totalReward>100000000)return json({error:"Choose a valid action, coin reward and quantity."},400);
   const channels=parseCampaignChannels(body.channels);if(!channels)return json({error:"One or more campaign channels are invalid."},400);
   const start=body.start_date?String(body.start_date):null,end=body.end_date?String(body.end_date):null;
   if(name.length<2||name.length>100)return json({error:"Campaign name must be between 2 and 100 characters."},400);
   if(objective.length>2000)return json({error:"Campaign objective is too long."},400);
   if(postUrl&&(postUrl.length>500||!/^https:\/\//i.test(postUrl)))return json({error:"Please enter a valid HTTPS post or video URL."},400);
   if(!["FREE","ELITE","PRO","PREMIUM","LOWER_BUDGET","STANDARD"].includes(tier))return json({error:"Invalid campaign tier."},400);
   if(start&&!validDateOnly(start)||end&&!validDateOnly(end)||start&&end&&end<start)return json({error:"Please provide valid campaign dates."},400);
   const entitlement=await db.prepare("SELECT plan_key FROM user_entitlements WHERE user_id=? AND status='ACTIVE' AND (expires_at IS NULL OR expires_at>CURRENT_TIMESTAMP) AND starts_at<=CURRENT_TIMESTAMP").bind(user.id).first();
   let effectivePlan=entitlement?.plan_key||user.plan_key||"FREE";
   let planRow=await db.prepare("SELECT limits_json,active FROM plan_catalog WHERE plan_key=?").bind(effectivePlan).first();
   if(!planRow||!planRow.active){effectivePlan="FREE";planRow=await db.prepare("SELECT limits_json,active FROM plan_catalog WHERE plan_key='FREE'").first();}
   let campaignLimit=effectivePlan==="FREE"?5:null;
   try{const configured=JSON.parse(planRow?.limits_json||"{}").campaigns;if(Number.isInteger(configured)&&configured>=0)campaignLimit=configured===0?null:configured;}catch{}
   const userLimitOverride=await db.prepare("SELECT limits_json FROM user_plan_limit_overrides WHERE user_id=? AND plan_key=? AND active=1").bind(user.id,effectivePlan).first();if(userLimitOverride){try{const custom=JSON.parse(userLimitOverride.limits_json||"{}");if(Number.isInteger(custom.campaigns)&&custom.campaigns>=0)campaignLimit=custom.campaigns===0?null:custom.campaigns;}catch{}}
   const campaignCount=await db.prepare("SELECT COUNT(*) AS total FROM campaigns WHERE owner_id=? AND status='ACTIVE'").bind(user.id).first();
   if(campaignLimit!==null&&(campaignCount?.total||0)>=campaignLimit)return json({error:campaignLimit===5&&effectivePlan==="FREE"?"You have reached the Free plan limit of 5 total campaigns.":"You have reached your plan limit of "+campaignLimit+" total campaigns.",limit:campaignLimit,used:campaignCount?.total||0,plan:effectivePlan},409);
   
   const id=crypto.randomUUID(),taskId=crypto.randomUUID(),platform=channels[0];
   await db.prepare("CREATE TABLE IF NOT EXISTS coin_wallets (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0),held_balance INTEGER NOT NULL DEFAULT 0 CHECK(held_balance>=0),total_earned INTEGER NOT NULL DEFAULT 0,total_spent INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS coin_transactions (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,transaction_type TEXT NOT NULL,amount INTEGER NOT NULL,balance_after INTEGER NOT NULL,reference_id TEXT,description TEXT NOT NULL DEFAULT '',metadata_json TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS campaign_reward_budgets (campaign_id TEXT PRIMARY KEY REFERENCES campaigns(id) ON DELETE CASCADE,allocated_coins INTEGER NOT NULL DEFAULT 0 CHECK(allocated_coins>=0),reserved_coins INTEGER NOT NULL DEFAULT 0 CHECK(reserved_coins>=0),spent_coins INTEGER NOT NULL DEFAULT 0 CHECK(spent_coins>=0),updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS campaign_reward_budget_transactions (id TEXT PRIMARY KEY,campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,amount INTEGER NOT NULL,allocated_after INTEGER NOT NULL,actor_id TEXT NOT NULL,description TEXT NOT NULL DEFAULT 'Budget allocation',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS reward_tasks (id TEXT PRIMARY KEY,title TEXT NOT NULL,category TEXT NOT NULL,platform TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',destination_url TEXT NOT NULL,reward_coins INTEGER NOT NULL CHECK(reward_coins>0),timer_seconds INTEGER NOT NULL DEFAULT 30,active INTEGER NOT NULL DEFAULT 1,created_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,campaign_id TEXT,quantity INTEGER NOT NULL DEFAULT 1)").run();
   try{await db.prepare("ALTER TABLE reward_tasks ADD COLUMN campaign_id TEXT").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
   try{await db.prepare("ALTER TABLE reward_tasks ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1").run()}catch(e){if(!/duplicate column/i.test(e.message||""))throw e;}
   let taskLimit=effectivePlan==="FREE"?2:null;
   try{const configured=JSON.parse(planRow?.limits_json||"{}").tasks;if(Number.isInteger(configured)&&configured>=0)taskLimit=configured===0?null:configured;}catch{}
    const campaignTaskLimitOverride=await db.prepare("SELECT limits_json FROM user_plan_limit_overrides WHERE user_id=? AND plan_key=? AND active=1").bind(user.id,effectivePlan).first();if(campaignTaskLimitOverride){try{const custom=JSON.parse(campaignTaskLimitOverride.limits_json||"{}").tasks;if(Number.isInteger(custom)&&custom>=0)taskLimit=custom===0?null:custom;}catch{}}
   if(taskLimit!==null){
    const taskCount=await db.prepare("SELECT (SELECT COUNT(*) FROM campaign_tasks t INNER JOIN campaigns c ON c.id=t.campaign_id WHERE c.owner_id=?) + (SELECT COUNT(*) FROM reward_tasks rt INNER JOIN campaigns c ON c.id=rt.campaign_id WHERE c.owner_id=?) AS total").bind(user.id,user.id).first();
    const usedTasks=Number(taskCount?.total||0);
    if(usedTasks+1>taskLimit)return json({error:"Your "+effectivePlan+" plan allows "+taskLimit+" total campaign tasks. You currently use "+usedTasks+". Upgrade your plan or remove unused tasks to launch another campaign.",limit:taskLimit,used:usedTasks,requested:1,plan:effectivePlan},409);
   }
   const wallet=await db.prepare("SELECT balance FROM coin_wallets WHERE user_id=?").bind(user.id).first(),balance=Number(wallet?.balance||0);
   if(balance<totalReward)return json({error:"Insufficient wallet balance. This campaign needs "+totalReward+" coins, but your available balance is "+balance+"."},409);
   const usageReservation=await reserveFacilityUsage(db,user.id,"campaigns");if(!usageReservation.allowed)return json({error:"Campaign creation is temporarily paused because your usage limit has been reached. Please wait until the next usage window or contact support.",facility:"campaigns",used:usageReservation.used,limit:usageReservation.limit},429);
   const debit=await db.prepare("UPDATE coin_wallets SET balance=balance-?,total_spent=total_spent+?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND balance>=?").bind(totalReward,totalReward,user.id,totalReward).run();
   if(!(debit.meta?.changes>0))return json({error:"Your wallet balance changed. Refresh the balance and try again."},409);
   const balanceAfter=balance-totalReward;
   try{await db.batch([
    db.prepare("INSERT INTO campaigns (id,owner_id,name,objective,post_url,tier,channels_json,status,start_date,end_date) VALUES (?,?,?,?,?,?,?,'ACTIVE',?,?)").bind(id,user.id,name,objective,postUrl,tier,JSON.stringify(channels),start,end),
    db.prepare("INSERT INTO campaign_reward_budgets(campaign_id,allocated_coins) VALUES (?,?)").bind(id,totalReward),
    db.prepare("INSERT INTO campaign_reward_budget_transactions(id,campaign_id,amount,allocated_after,actor_id,description) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),id,totalReward,totalReward,user.id,"Campaign launch reward budget"),
    db.prepare("INSERT INTO reward_tasks(id,title,category,platform,description,destination_url,reward_coins,timer_seconds,created_by,campaign_id,quantity) VALUES (?,?,?,?,?,?,?,30,?,?,?)").bind(taskId,name,actionType,platform,objective,postUrl,rewardCoins,user.email||user.id,id,quantity),
    db.prepare("INSERT INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description,metadata_json) VALUES (?,?, 'CAMPAIGN_BUDGET',?,?,?,?,?)").bind(crypto.randomUUID(),user.id,-totalReward,balanceAfter,id,"Campaign reward budget reserved",JSON.stringify({campaign_id:id,task_id:taskId,quantity,reward_coins:rewardCoins})),
    db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,? ,?,?,?)").bind(crypto.randomUUID(),user.id,"CAMPAIGN_CREATED","CAMPAIGN",id,JSON.stringify({name,platform,action_type:actionType,reward_coins:rewardCoins,quantity,total_reward_coins:totalReward}))
   ]);}catch(error){await db.prepare("UPDATE coin_wallets SET balance=balance+?,total_spent=MAX(0,total_spent-?),updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(totalReward,totalReward,user.id).run();throw error;}
   const campaign=await db.prepare("SELECT id,name,objective,post_url,tier,channels_json,status,start_date,end_date,created_at,updated_at FROM campaigns WHERE id=? AND owner_id=?").bind(id,user.id).first();
   return json({campaign},201);
  }
  if(route==="campaigns"&&request.method==="DELETE"){
   const body=await request.json().catch(()=>null),ids=Array.isArray(body?.ids)?[...new Set(body.ids.map(String))]:[];
   if(!ids.length||ids.length>50||ids.some(id=>!/^[a-f0-9-]{36}$/i.test(id)))return json({error:"Select between 1 and 50 valid campaigns."},400);
   const placeholders=ids.map(()=>"?").join(",");
   const found=await db.prepare("SELECT id,name FROM campaigns WHERE owner_id=? AND id IN ("+placeholders+")").bind(user.id,...ids).all();
   const rows=found.results||[];
   if(rows.length!==ids.length)return json({error:"One or more campaigns were not found in your account. Nothing was deleted."},404);
   for(const c of rows){
    await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"CAMPAIGN_DELETED","CAMPAIGN",c.id,JSON.stringify({name:c.name})).run();
    await db.prepare("DELETE FROM campaigns WHERE id=? AND owner_id=?").bind(c.id,user.id).run();
   }
   return json({success:true,deleted:rows.length});
  }
  const campaignDuplicateMatch=route.match(/^campaigns\/([a-f0-9-]+)\/duplicate$/);
  if(campaignDuplicateMatch&&request.method==="POST"){
   const sourceId=campaignDuplicateMatch[1],body=await request.json().catch(()=>({}));
   const source=await db.prepare("SELECT id,name,objective,post_url,tier,channels_json FROM campaigns WHERE id=? AND owner_id=?").bind(sourceId,user.id).first();
   if(!source)return json({error:"Campaign not found."},404);
   await ensureCampaignTaskOperationsSchema(db);
   const name=String(body.name||("Copy of "+source.name)).trim();
   if(name.length<2||name.length>100)return json({error:"Campaign name must be between 2 and 100 characters."},400);
   const includeTasks=body.include_tasks===true,includeContent=body.include_content===true;
   const taskRows=includeTasks?(await db.prepare("SELECT title,description FROM campaign_tasks WHERE campaign_id=? ORDER BY created_at ASC LIMIT 51").bind(sourceId).all()).results||[]:[];
   if(includeTasks&&taskRows.length>50)return json({error:"This campaign has more than 50 tasks. Duplicate the campaign without tasks and add its task structure manually."},409);
   const entitlement=await db.prepare("SELECT plan_key FROM user_entitlements WHERE user_id=? AND status='ACTIVE' AND (expires_at IS NULL OR expires_at>CURRENT_TIMESTAMP) AND starts_at<=CURRENT_TIMESTAMP").bind(user.id).first();
   let effectivePlan=entitlement?.plan_key||user.plan_key||"FREE";
   let planRow=await db.prepare("SELECT limits_json,active FROM plan_catalog WHERE plan_key=?").bind(effectivePlan).first();
   if(!planRow||!planRow.active){effectivePlan="FREE";planRow=await db.prepare("SELECT limits_json,active FROM plan_catalog WHERE plan_key='FREE'").first();}
   let campaignLimit=effectivePlan==="FREE"?5:null,taskLimit=effectivePlan==="FREE"?20:null;
   try{const limits=JSON.parse(planRow?.limits_json||"{}");if(Number.isInteger(limits.campaigns)&&limits.campaigns>=0)campaignLimit=limits.campaigns===0?null:limits.campaigns;if(Number.isInteger(limits.tasks)&&limits.tasks>=0)taskLimit=limits.tasks===0?null:limits.tasks;}catch{}
   const userLimitOverride=await db.prepare("SELECT limits_json FROM user_plan_limit_overrides WHERE user_id=? AND plan_key=? AND active=1").bind(user.id,effectivePlan).first();if(userLimitOverride){try{const custom=JSON.parse(userLimitOverride.limits_json||"{}");if(Number.isInteger(custom.campaigns)&&custom.campaigns>=0)campaignLimit=custom.campaigns===0?null:custom.campaigns;if(Number.isInteger(custom.tasks)&&custom.tasks>=0)taskLimit=custom.tasks===0?null:custom.tasks;}catch{}}
   const counts=await db.prepare("SELECT COUNT(*) AS total FROM campaigns WHERE owner_id=? AND status='ACTIVE'").bind(user.id).first();
   if(campaignLimit!==null&&Number(counts?.total||0)>=campaignLimit)return json({error:"You have reached your plan limit of "+campaignLimit+" total campaigns.",limit:campaignLimit,used:Number(counts?.total||0),plan:effectivePlan},409);
   if(taskRows.length&&taskLimit!==null){
    const taskCount=await db.prepare("SELECT (SELECT COUNT(*) FROM campaign_tasks t INNER JOIN campaigns c ON c.id=t.campaign_id WHERE c.owner_id=?) + (SELECT COUNT(*) FROM reward_tasks rt INNER JOIN campaigns c ON c.id=rt.campaign_id WHERE c.owner_id=?) AS total").bind(user.id,user.id).first();
    if(Number(taskCount?.total||0)+taskRows.length>taskLimit)return json({error:"Copying these tasks would exceed your plan limit of "+taskLimit+" total tasks.",limit:taskLimit,used:Number(taskCount?.total||0),requested:taskRows.length,plan:effectivePlan},409);
   }
   const campaignUsage=await reserveFacilityUsage(db,user.id,"campaigns");
   if(!campaignUsage.allowed)return json({error:"Campaign duplication is temporarily paused because your campaign usage limit has been reached.",facility:"campaigns",used:campaignUsage.used,limit:campaignUsage.limit},429);
   const id=crypto.randomUUID(),statements=[
    db.prepare("INSERT INTO campaigns (id,owner_id,name,objective,post_url,tier,channels_json,status,start_date,end_date) VALUES (?,?,?,?,?,?,?,'DRAFT',NULL,NULL)").bind(id,user.id,name,source.objective||"",source.post_url||null,source.tier||"FREE",source.channels_json||"[]")
   ];
   for(const task of taskRows)statements.push(db.prepare("INSERT INTO campaign_tasks (id,campaign_id,title,description,status,due_date) VALUES (?,?,?,?,'TODO',NULL)").bind(crypto.randomUUID(),id,task.title,task.description||""));
   let copiedLibraryItems=0;
   if(includeContent){
    await db.prepare("CREATE TABLE IF NOT EXISTS social_post_library (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,kind TEXT NOT NULL CHECK(kind IN ('DRAFT','TEMPLATE')),title TEXT NOT NULL,content_json TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_social_post_library_user_kind_updated ON social_post_library(user_id,kind,updated_at DESC)").run();
    const library=await db.prepare("SELECT kind,title,content_json FROM social_post_library WHERE user_id=? AND json_extract(content_json,'$.campaign_id')=? ORDER BY updated_at DESC LIMIT 30").bind(user.id,sourceId).all();
    for(const item of library.results||[]){
     const content=(()=>{try{return JSON.parse(item.content_json)}catch{return {}}})();content.campaign_id=id;
     statements.push(db.prepare("INSERT INTO social_post_library (id,user_id,kind,title,content_json) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),user.id,item.kind,item.title,JSON.stringify(content)));
     copiedLibraryItems++;
    }
   }
   statements.push(db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"CAMPAIGN_DUPLICATED","CAMPAIGN",id,JSON.stringify({source_campaign_id:sourceId,name,task_count:taskRows.length,copied_library_items:copiedLibraryItems})));
   await db.batch(statements);
   const campaign=await db.prepare("SELECT id,name,objective,post_url,tier,channels_json,status,start_date,end_date,created_at,updated_at FROM campaigns WHERE id=? AND owner_id=?").bind(id,user.id).first();
   return json({success:true,campaign,copied_tasks:taskRows.length,copied_library_items:copiedLibraryItems},201);
  }
  const campaignStatusMatch=route.match(/^campaigns\/([a-f0-9-]+)$/);
  if(campaignStatusMatch&&request.method==="PATCH"){
   const campaignId=campaignStatusMatch[1],body=await request.json().catch(()=>null);
   if(!body||typeof body!=="object")return json({error:"A valid JSON request is required."},400);
   const current=await db.prepare("SELECT id,name,objective,post_url,tier,channels_json,status,start_date,end_date FROM campaigns WHERE id=? AND owner_id=?").bind(campaignId,user.id).first();
   if(!current)return json({error:"Campaign not found."},404);
   if(body.status!==undefined){
    if(!["DRAFT","ACTIVE","PAUSED","COMPLETED","ARCHIVED"].includes(body.status))return json({error:"Invalid campaign status."},400);
    await db.prepare("UPDATE campaigns SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND owner_id=?").bind(body.status,campaignId,user.id).run();
    await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"CAMPAIGN_STATUS_UPDATED","CAMPAIGN",campaignId,JSON.stringify({status:body.status})).run();
   }else{
    const name=String(body.name??current.name).trim(),objective=String(body.objective??current.objective??"").trim(),postUrl=String(body.post_url??current.post_url??"").trim(),tier=String(body.tier??current.tier??"FREE");
    const channels=parseCampaignChannels(body.channels,JSON.parse(current.channels_json||"[]"));if(!channels)return json({error:"One or more campaign channels are invalid."},400);
    const start=body.start_date!==undefined?(body.start_date||null):current.start_date,end=body.end_date!==undefined?(body.end_date||null):current.end_date;
    if(name.length<2||name.length>100)return json({error:"Campaign name must be between 2 and 100 characters."},400);
    if(objective.length>2000)return json({error:"Campaign objective is too long."},400);
    if(postUrl&&(postUrl.length>500||!/^https:\/\//i.test(postUrl)))return json({error:"Please enter a valid HTTPS post or video URL."},400);
    if(!["FREE","LOWER_BUDGET","STANDARD","PREMIUM"].includes(tier))return json({error:"Invalid campaign tier."},400);
    if(start&&!validDateOnly(start)||end&&!validDateOnly(end)||start&&end&&end<start)return json({error:"Please provide valid campaign dates."},400);
    await db.prepare("UPDATE campaigns SET name=?,objective=?,post_url=?,tier=?,channels_json=?,start_date=?,end_date=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND owner_id=?").bind(name,objective,postUrl||null,tier,JSON.stringify(channels),start,end,campaignId,user.id).run();
    await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"CAMPAIGN_UPDATED","CAMPAIGN",campaignId,JSON.stringify({name})).run();
   }
   const campaign=await db.prepare("SELECT id,name,objective,channels_json,status,start_date,end_date,created_at,updated_at FROM campaigns WHERE id=? AND owner_id=?").bind(campaignId,user.id).first();
   return json({campaign});
  }
  if(/^campaigns\/[a-f0-9-]+\/tasks(?:\/[a-f0-9-]+)?$/.test(route))await ensureCampaignTaskOperationsSchema(db);
  const taskMatch=route.match(/^campaigns\/([a-f0-9-]+)\/tasks\/([a-f0-9-]+)$/);
  if(taskMatch&&request.method==="DELETE"){
   const campaignId=taskMatch[1],taskId=taskMatch[2];
   const owned=await db.prepare("SELECT id FROM campaigns WHERE id=? AND owner_id=?").bind(campaignId,user.id).first();
   if(!owned)return json({error:"Campaign not found."},404);
   const task=await db.prepare("SELECT id,title FROM campaign_tasks WHERE id=? AND campaign_id=?").bind(taskId,campaignId).first();
   if(!task)return json({error:"Task not found."},404);
   await db.prepare("DELETE FROM campaign_tasks WHERE id=? AND campaign_id=?").bind(taskId,campaignId).run();
   await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"CAMPAIGN_TASK_DELETED","CAMPAIGN_TASK",taskId,JSON.stringify({campaign_id:campaignId,title:task.title})).run();
   return json({success:true});
  }
  if(taskMatch&&request.method==="PATCH"){
   const campaignId=taskMatch[1],taskId=taskMatch[2];
   const owned=await db.prepare("SELECT id,status FROM campaigns WHERE id=? AND owner_id=?").bind(campaignId,user.id).first();
   if(!owned)return json({error:"Campaign not found."},404);
   if(["COMPLETED","ARCHIVED"].includes(owned.status))return json({error:"Tasks in a completed or archived campaign cannot be changed. Reopen the campaign first."},409);
   const body=await request.json().catch(()=>null);
   if(!body||typeof body!=="object")return json({error:"A valid JSON request is required."},400);
   const current=await db.prepare("SELECT id,title,description,status,due_date,priority,workstream,assignee_label,review_due_date FROM campaign_tasks WHERE id=? AND campaign_id=?").bind(taskId,campaignId).first();
   if(!current)return json({error:"Task not found."},404);
   if(body.status!==undefined){
    if(!["TODO","IN_PROGRESS","DONE"].includes(body.status))return json({error:"Invalid task status."},400);
    await db.prepare("UPDATE campaign_tasks SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND campaign_id=?").bind(body.status,taskId,campaignId).run();
    await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,? ,?,?,?)").bind(crypto.randomUUID(),user.id,"CAMPAIGN_TASK_UPDATED","CAMPAIGN_TASK",taskId,JSON.stringify({campaign_id:campaignId,status:body.status})).run();
   }else{
    const title=String(body.title??current.title).trim(),description=String(body.description??current.description??"").trim(),due=body.due_date!==undefined?(body.due_date||null):current.due_date,reviewDue=body.review_due_date!==undefined?(body.review_due_date||null):current.review_due_date,priority=String(body.priority??current.priority??"NORMAL").toUpperCase(),workstream=String(body.workstream??current.workstream??"OTHER").toUpperCase(),assignee=String(body.assignee_label??current.assignee_label??"").trim();
    if(title.length<2||title.length>120)return json({error:"Task title must be between 2 and 120 characters."},400);
    if(description.length>3000)return json({error:"Task description is too long."},400);
    if(due&&!validDateOnly(due)||reviewDue&&!validDateOnly(reviewDue))return json({error:"Please provide valid due and review deadline dates."},400);
    if(!["LOW","NORMAL","HIGH","URGENT"].includes(priority))return json({error:"Invalid task priority."},400);
    if(!["CONTENT","DESIGN","REVIEW","PUBLISHING","ANALYTICS","OTHER"].includes(workstream))return json({error:"Invalid task workstream."},400);
    if(assignee.length>80)return json({error:"Assignee label must be 80 characters or fewer."},400);
    await db.prepare("UPDATE campaign_tasks SET title=?,description=?,due_date=?,priority=?,workstream=?,assignee_label=?,review_due_date=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND campaign_id=?").bind(title,description,due,priority,workstream,assignee,reviewDue,taskId,campaignId).run();
    await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"CAMPAIGN_TASK_EDITED","CAMPAIGN_TASK",taskId,JSON.stringify({campaign_id:campaignId,title,priority,workstream,assignee_label:assignee,review_due_date:reviewDue})).run();
   }
   const task=await db.prepare("SELECT id,campaign_id,title,description,status,due_date,priority,workstream,assignee_label,review_due_date,created_at,updated_at FROM campaign_tasks WHERE id=?").bind(taskId).first();
   return json({task});
  }
  const match=route.match(/^campaigns\/([a-f0-9-]+)(\/tasks)?$/),campaignId=match?.[1];
  if(campaignId){
   const campaign=await db.prepare("SELECT id,status FROM campaigns WHERE id=? AND owner_id=?").bind(campaignId,user.id).first();
   if(!campaign)return json({error:"Campaign not found."},404);
   if(match[2]&&request.method==="GET"){
    const rows=await db.prepare("SELECT id,campaign_id,title,description,status,due_date,priority,workstream,assignee_label,review_due_date,created_at,updated_at FROM campaign_tasks WHERE campaign_id=? ORDER BY CASE priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'NORMAL' THEN 2 ELSE 3 END,due_date ASC,created_at DESC LIMIT 100").bind(campaignId).all();
    return json({tasks:rows.results||[]});
   }
   if(match[2]&&request.method==="POST"){
    if(["COMPLETED","ARCHIVED"].includes(campaign.status))return json({error:"Tasks cannot be added to a completed or archived campaign. Reopen the campaign first."},409);
    const body=await request.json().catch(()=>null);
    if(!body||typeof body!=="object")return json({error:"A valid JSON request is required."},400);
    const title=String(body.title||"").trim(),description=String(body.description||"").trim(),due=body.due_date?String(body.due_date):null,reviewDue=body.review_due_date?String(body.review_due_date):null,priority=String(body.priority||"NORMAL").toUpperCase(),workstream=String(body.workstream||"OTHER").toUpperCase(),assignee=String(body.assignee_label||"").trim();
    if(title.length<2||title.length>120)return json({error:"Task title must be between 2 and 120 characters."},400);
    if(description.length>3000)return json({error:"Task description is too long."},400);
    if(due&&!validDateOnly(due)||reviewDue&&!validDateOnly(reviewDue))return json({error:"Please provide valid due and review deadline dates."},400);
    if(!["LOW","NORMAL","HIGH","URGENT"].includes(priority))return json({error:"Invalid task priority."},400);
    if(!["CONTENT","DESIGN","REVIEW","PUBLISHING","ANALYTICS","OTHER"].includes(workstream))return json({error:"Invalid task workstream."},400);
    if(assignee.length>80)return json({error:"Assignee label must be 80 characters or fewer."},400);
    const taskCount=await db.prepare("SELECT COUNT(*) AS total FROM campaign_tasks WHERE campaign_id=?").bind(campaignId).first();
    if((taskCount?.total||0)>=10)return json({error:"This campaign has reached the 10-task technical limit."},409);
    const entitlement=await db.prepare("SELECT plan_key FROM user_entitlements WHERE user_id=? AND status='ACTIVE' AND (expires_at IS NULL OR expires_at>CURRENT_TIMESTAMP) AND starts_at<=CURRENT_TIMESTAMP").bind(user.id).first();
    let effectivePlan=entitlement?.plan_key||user.plan_key||"FREE";
    let planRow=await db.prepare("SELECT limits_json,active FROM plan_catalog WHERE plan_key=?").bind(effectivePlan).first();
    if(!planRow||!planRow.active){effectivePlan="FREE";planRow=await db.prepare("SELECT limits_json,active FROM plan_catalog WHERE plan_key='FREE'").first();}
    let taskLimit=null;
    try{const configured=JSON.parse(planRow?.limits_json||"{}").tasks;if(Number.isInteger(configured)&&configured>=0)taskLimit=configured===0?null:configured;}catch{}
    if(taskLimit!==null){
     const totalTasks=await db.prepare("SELECT (SELECT COUNT(*) FROM campaign_tasks t INNER JOIN campaigns c ON c.id=t.campaign_id WHERE c.owner_id=?) + (SELECT COUNT(*) FROM reward_tasks rt INNER JOIN campaigns c ON c.id=rt.campaign_id WHERE c.owner_id=?) AS total").bind(user.id,user.id).first();
     if((totalTasks?.total||0)>=taskLimit)return json({error:"You have reached your plan limit of "+taskLimit+" total tasks.",limit:taskLimit,used:totalTasks?.total||0,plan:effectivePlan},409);
    }
    const usageReservation=await reserveFacilityUsage(db,user.id,"tasks");
    if(!usageReservation.allowed)return json({error:"Task creation is temporarily paused because your usage limit has been reached. Please wait until the next usage window or contact support.",facility:"tasks",used:usageReservation.used,limit:usageReservation.limit},429);
    const id=crypto.randomUUID();
    await db.prepare("INSERT INTO campaign_tasks (id,campaign_id,title,description,status,due_date,priority,workstream,assignee_label,review_due_date) VALUES (?,?,?,?,'TODO',?,?,?,?,?)").bind(id,campaignId,title,description,due,priority,workstream,assignee,reviewDue).run();
    await db.prepare("INSERT INTO activity_log (id,actor_id,action,entity_type,entity_id,details_json) VALUES (?,?,? ,?,?,?)").bind(crypto.randomUUID(),user.id,"CAMPAIGN_TASK_CREATED","CAMPAIGN_TASK",id,JSON.stringify({campaign_id:campaignId,title})).run();
    const task=await db.prepare("SELECT id,campaign_id,title,description,status,due_date,priority,workstream,assignee_label,review_due_date,created_at,updated_at FROM campaign_tasks WHERE id=?").bind(id).first();
    return json({task},201);
   }
  }
  return json({error:"Method not allowed."},405);
 }catch(e){
  const code=e.message||"SERVER_ERROR",status=code==="AUTH_REQUIRED"||code==="INVALID_TOKEN"?401:500;
  return json({error:code==="AUTH_REQUIRED"?"Please sign in again.":code==="INVALID_TOKEN"?"Your session is invalid or expired. Please sign in again.":code==="TOKEN_VERIFY_UNAVAILABLE"?"Authentication verification is temporarily unavailable.":code},status);
 }
}
