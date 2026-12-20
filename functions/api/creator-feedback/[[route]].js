const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const id=()=>crypto.randomUUID(),txt=(v,n=1000)=>String(v??"").trim().slice(0,n);
async function whoFrom(request,env){
 const h=request.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))throw Error("AUTH_REQUIRED");
 const token=h.slice(7),key=env.FIREBASE_API_KEY,project=env.FIREBASE_PROJECT_ID;if(!token||!key||!project)throw Error("TOKEN_VERIFY_UNAVAILABLE");
 const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key="+encodeURIComponent(key),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken:token})});
 if(!r.ok)throw Error("INVALID_TOKEN");const a=(await r.json()).users?.[0];if(!a?.localId||a.disabled||a.emailVerified!==true)throw Error("EMAIL_VERIFICATION_REQUIRED");
 try{const p=JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));if(p.aud!==project||p.iss!=="https://securetoken.google.com/"+project||p.sub!==a.localId)throw 0}catch{throw Error("INVALID_TOKEN")}
 return {id:a.localId,email:String(a.email||"").toLowerCase()};
}
function fallbackMediaImage(imageValue,sourceValue){
 if(imageValue)return imageValue;
 try{const u=new URL(String(sourceValue||""));if(u.protocol!=="https:")return "";const rawHost=u.hostname.toLowerCase(),host=rawHost.startsWith("www.")?rawHost.slice(4):rawHost,parts=u.pathname.split("/").filter(Boolean);let video="";
 if(host==="youtu.be")video=parts[0]||"";
 else if(["youtube.com","m.youtube.com","music.youtube.com","youtube-nocookie.com"].includes(host))video=u.searchParams.get("v")||(["shorts","embed","live","v"].includes(parts[0])?parts[1]||"":"");
 if(/^[A-Za-z0-9_-]{11}$/.test(video))return "https://img.youtube.com/vi/"+video+"/hqdefault.jpg";
 if([".png",".jpg",".jpeg",".webp",".gif",".avif"].some(ext=>u.pathname.toLowerCase().endsWith(ext)))return u.href;
 }catch{}return "";
}
async function schema(db){
 await db.prepare("CREATE TABLE IF NOT EXISTS coin_wallets (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0),held_balance INTEGER NOT NULL DEFAULT 0 CHECK(held_balance>=0),total_earned INTEGER NOT NULL DEFAULT 0,total_spent INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS coin_transactions (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,transaction_type TEXT NOT NULL,amount INTEGER NOT NULL,balance_after INTEGER NOT NULL,reference_id TEXT,description TEXT NOT NULL DEFAULT '',metadata_json TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS creator_roadmap_progress (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,task_key TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','COMPLETED','REJECTED')),proof_url TEXT NOT NULL DEFAULT '',proof_note TEXT NOT NULL DEFAULT '',coins_awarded INTEGER NOT NULL DEFAULT 0,verified_by TEXT,verified_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,task_key))").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS creator_thumbnail_tests (id TEXT PRIMARY KEY,title TEXT NOT NULL,context TEXT NOT NULL,option_a TEXT NOT NULL,option_b TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 for(const [table,column] of [["creator_thumbnail_tests","option_a_image_url"],["creator_thumbnail_tests","option_b_image_url"],["creator_thumbnail_tests","created_at"],["creator_feedback_requests","option_a_url"],["creator_feedback_requests","option_b_url"],["creator_feedback_requests","option_a_image_url"],["creator_feedback_requests","option_b_image_url"]]){try{await db.prepare("ALTER TABLE "+table+" ADD COLUMN "+column+" TEXT NOT NULL DEFAULT ''").run()}catch(error){if(!/duplicate column/i.test(error.message||""))throw error;}}
 await db.prepare("CREATE TABLE IF NOT EXISTS creator_thumbnail_votes (id TEXT PRIMARY KEY,test_id TEXT NOT NULL REFERENCES creator_thumbnail_tests(id),user_id TEXT NOT NULL REFERENCES users(id),choice TEXT NOT NULL CHECK(choice IN ('A','B')),feedback TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(test_id,user_id))").run();
 await db.prepare("UPDATE creator_thumbnail_tests SET created_at=CURRENT_TIMESTAMP WHERE created_at IS NULL OR created_at=''").run();
 await db.prepare("DELETE FROM creator_thumbnail_votes WHERE test_id IN (SELECT id FROM creator_thumbnail_tests WHERE id LIKE 'thumb-test-%')").run();
 await db.prepare("DELETE FROM creator_thumbnail_tests WHERE id LIKE 'thumb-test-%'").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS creator_thumbnail_votes (id TEXT PRIMARY KEY,test_id TEXT NOT NULL REFERENCES creator_thumbnail_tests(id),user_id TEXT NOT NULL REFERENCES users(id),choice TEXT NOT NULL CHECK(choice IN ('A','B')),feedback TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(test_id,user_id))").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS creator_feedback_submissions (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,kind TEXT NOT NULL CHECK(kind IN ('CONTENT_AUDIT','COLLAB_PROOF')),target_url TEXT NOT NULL DEFAULT '',proof_url TEXT NOT NULL DEFAULT '',feedback TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),coins_awarded INTEGER NOT NULL DEFAULT 0,review_note TEXT NOT NULL DEFAULT '',reviewed_by TEXT,reviewed_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_creator_feedback_review ON creator_feedback_submissions(status,created_at)").run();
 await db.prepare("CREATE TABLE IF NOT EXISTS creator_feedback_requests (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,kind TEXT NOT NULL,title TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',target_url TEXT NOT NULL DEFAULT '',option_a TEXT NOT NULL DEFAULT '',option_b TEXT NOT NULL DEFAULT '',coin_cost INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'PUBLISHED',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
 await db.prepare("CREATE INDEX IF NOT EXISTS idx_creator_feedback_requests_feed ON creator_feedback_requests(status,created_at DESC)").run();
 await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_creator_feedback_coin_once ON coin_transactions(user_id,reference_id) WHERE transaction_type='CREATOR_FEEDBACK_REWARD'").run();

}
async function owner(db,who,env){
 if([env.SUPER_ADMIN_EMAIL,env.OWNER_EMAIL,"cursedrops@gmail.com"].map(x=>String(x||"").trim().toLowerCase()).includes(who.email))return true;
 return !!await db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(who.id).first();
}
async function award(db,userId,amount,ref,description){
 await db.prepare("INSERT OR IGNORE INTO coin_wallets(user_id) VALUES (?)").bind(userId).run();
 const plan=await db.prepare("SELECT u.plan_key,e.plan_key AS entitlement_key,e.status,e.expires_at FROM users u LEFT JOIN user_entitlements e ON e.user_id=u.id WHERE u.id=?").bind(userId).first();
 const active=!!plan&&plan.status==="ACTIVE"&&(!plan.expires_at||Date.parse(plan.expires_at)>Date.now());
 let planKey=String(active?plan.entitlement_key:plan?.plan_key||"FREE").toUpperCase();
 if(plan?.status==="ACTIVE"&&!active){await db.prepare("UPDATE user_entitlements SET status='EXPIRED',updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND status='ACTIVE'").bind(userId).run();await db.prepare("UPDATE users SET plan_key='FREE',plan_tier='FREE',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(userId).run();planKey="FREE";}
 let limits={};try{const catalog=await db.prepare("SELECT limits_json FROM plan_catalog WHERE plan_key=?").bind(planKey).first();limits=JSON.parse(catalog?.limits_json||"{}")}catch{}
 const fallback={PREMIUM:1.5,PREMIUM_PLUS:2,ULTIMATE_PREMIUM:2.5,ULTRA_ULTIMATE_PREMIUM:3,PREMIUM_PLUS_PLUS:5},multiplier=Math.max(1,Math.min(10,Number(limits.coin_multiplier??fallback[planKey]??1))),awarded=Math.round(Number(amount)*multiplier),tx=id();
 await db.batch([
  db.prepare("INSERT OR IGNORE INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description) SELECT ?,?,'CREATOR_FEEDBACK_REWARD',?,balance+?,?,? FROM coin_wallets WHERE user_id=? AND NOT EXISTS (SELECT 1 FROM coin_transactions WHERE user_id=? AND reference_id=?)").bind(tx,userId,awarded,awarded,ref,description+" · VIP multiplier applied",userId,userId,ref),
  db.prepare("UPDATE coin_wallets SET balance=balance+?,total_earned=total_earned+?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND EXISTS (SELECT 1 FROM coin_transactions WHERE id=?)").bind(awarded,awarded,userId,tx)
 ]);
 return awarded;
}
export async function onRequest({request,env}){
 try{
  if(!env.AIR_SNATCHER_DB)return json({error:"Creator Feedback Hub is unavailable."},503);
  const db=env.AIR_SNATCHER_DB,who=await whoFrom(request,env);await schema(db);
  const route=new URL(request.url).pathname.replace(/^\/api\/creator-feedback\/?/,"").replace(/\/$/,"");
  if(route.startsWith("owner/")){
   if(!await owner(db,who,env))return json({error:"Primary Owner access is required."},403);
   if(route==="owner/queue"&&request.method==="GET"){
    const rows=await db.prepare("SELECT f.id,f.kind,f.target_url,f.proof_url,f.feedback,f.created_at,u.id AS user_id,u.email,u.display_name FROM creator_feedback_submissions f JOIN users u ON u.id=f.user_id WHERE f.status='PENDING' ORDER BY f.created_at LIMIT 300").all();
    return json({submissions:rows.results||[]});
   }
   const match=route.match(/^owner\/review\/([a-f0-9-]{36})$/i);
   if(match&&request.method==="POST"){
    const b=await request.json().catch(()=>null),status=txt(b?.status,20).toUpperCase(),note=txt(b?.note,500);
    if(!["APPROVED","REJECTED"].includes(status))return json({error:"Choose APPROVED or REJECTED."},400);
    const item=await db.prepare("SELECT * FROM creator_feedback_submissions WHERE id=? AND status='PENDING'").bind(match[1]).first();if(!item)return json({error:"Pending submission not found."},404);
    if(status==="REJECTED"){await db.prepare("UPDATE creator_feedback_submissions SET status='REJECTED',review_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PENDING'").bind(note,who.id,item.id).run();return json({success:true,status});}
    const coins=item.kind==="CONTENT_AUDIT"?20:25;
    const awarded=await award(db,item.user_id,coins,"creator-feedback:"+item.id,item.kind==="CONTENT_AUDIT"?"Approved content audit":"Approved collaboration proof");
    await db.prepare("UPDATE creator_feedback_submissions SET status='APPROVED',coins_awarded=?,review_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PENDING'").bind(awarded,note,who.id,item.id).run();
    if(item.kind==="CONTENT_AUDIT"){
     const p=await db.prepare("SELECT status FROM creator_roadmap_progress WHERE user_id=? AND task_key='first_content_audit'").bind(item.user_id).first();
     if(p?.status!=="COMPLETED"){const roadmapCoins=await award(db,item.user_id,35,"roadmap:first_content_audit","Creator Roadmap · Complete First Content Audit");await db.prepare("INSERT INTO creator_roadmap_progress(user_id,task_key,status,coins_awarded,verified_by,verified_at) VALUES (?,'first_content_audit','COMPLETED',?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id,task_key) DO UPDATE SET status='COMPLETED',coins_awarded=excluded.coins_awarded,verified_by=excluded.verified_by,verified_at=CURRENT_TIMESTAMP").bind(item.user_id,roadmapCoins,who.id).run();}
    }
    return json({success:true,status,coins_awarded:awarded});
   }
   return json({error:"Owner route not found."},404);
  }
  const user=await db.prepare("SELECT id,role,status FROM users WHERE id=?").bind(who.id).first();
  if(!user||user.role!=="USER"||user.status!=="ACTIVE")return json({error:"Creator Feedback tasks are available to standard User accounts only."},403);
  if(route===""&&request.method==="GET"){
   const [tests,votes,submissions,requests]=await Promise.all([
    db.prepare("SELECT id,title,context,option_a,option_b,option_a_image_url,option_b_image_url,created_at,(SELECT COUNT(*) FROM creator_thumbnail_votes v WHERE v.test_id=creator_thumbnail_tests.id) AS total_votes FROM creator_thumbnail_tests WHERE active=1 ORDER BY created_at DESC LIMIT 60").all(),
    db.prepare("SELECT test_id,choice,feedback FROM creator_thumbnail_votes WHERE user_id=?").bind(user.id).all(),
    db.prepare("SELECT id,kind,target_url,proof_url,feedback,status,coins_awarded,review_note,created_at FROM creator_feedback_submissions WHERE user_id=? ORDER BY created_at DESC LIMIT 50").bind(user.id).all(),
    db.prepare("SELECT r.id,r.kind,r.title,r.description,r.target_url,r.option_a,r.option_b,r.option_a_url,r.option_b_url,r.option_a_image_url,r.option_b_image_url,r.coin_cost,r.created_at,u.display_name,u.email FROM creator_feedback_requests r JOIN users u ON u.id=r.user_id WHERE r.status='PUBLISHED' ORDER BY r.created_at DESC LIMIT 60").all()
   ]);
   return json({thumbnail_tests:tests.results||[],votes:votes.results||[],submissions:submissions.results||[],requests:requests.results||[]});
  }
  if(route==="requests"&&request.method==="POST"){
   const b=await request.json().catch(()=>null),kind=txt(b?.kind,30).toUpperCase(),title=txt(b?.title,120),description=txt(b?.description,1200),target=txt(b?.target_url,500),optionA=txt(b?.option_a,300),optionB=txt(b?.option_b,300),optionAUrl=txt(b?.option_a_url,1000),optionBUrl=txt(b?.option_b_url,1000),optionAImage=fallbackMediaImage(txt(b?.option_a_image_url,350000),optionAUrl),optionBImage=fallbackMediaImage(txt(b?.option_b_image_url,350000),optionBUrl);
   const pricing={THUMBNAIL_AB_TEST:30,SCRIPT_VIDEO_AUDIT:40,SHOUTOUT_COLLAB:50},cost=pricing[kind];
   if(!cost||title.length<5||description.length<20)return json({error:"Choose a request type, add a clear title and provide at least 20 characters of context."},400);
   if(kind==="THUMBNAIL_AB_TEST"&&(optionA.length<5||optionB.length<5))return json({error:"Add both thumbnail / title options (at least 5 characters each)."},400);
   if(kind==="THUMBNAIL_AB_TEST"){for(const [label,value,image] of [["Option A",optionAUrl,optionAImage],["Option B",optionBUrl,optionBImage]]){if(value){let u;try{u=new URL(value)}catch{return json({error:label+" needs a public HTTPS image or supported video/post URL."},400)}if(u.protocol!=="https:"||u.username||u.password||!u.hostname.includes("."))return json({error:label+" must be a public HTTPS URL."},400)}else if(!image)return json({error:label+" needs a public HTTPS URL or uploaded image."},400);if(image){if(/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(image)){if(image.length>350000)return json({error:label+" uploaded image is too large. Use an image under 250 KB."},413)}else{let u;try{u=new URL(image)}catch{return json({error:"Fetched thumbnail URL is invalid."},400)}if(u.protocol!=="https:"||u.username||u.password)return json({error:"Fetched thumbnail must use HTTPS."},400)}}}}
   if(kind==="SCRIPT_VIDEO_AUDIT"&&!target)return json({error:"Add the public video or script reference URL for this audit request."},400);
   if(target){let u;try{u=new URL(target)}catch{return json({error:"Enter a valid public HTTPS URL."},400)}if(u.protocol!=="https:"||u.username||u.password||!u.hostname.includes("."))return json({error:"The reference URL must be public HTTPS."},400)}
   await db.prepare("INSERT OR IGNORE INTO coin_wallets(user_id) VALUES (?)").bind(user.id).run();
   const debit=await db.prepare("UPDATE coin_wallets SET balance=balance-?,total_spent=total_spent+?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND balance>=?").bind(cost,cost,user.id,cost).run();
   if(!(debit.meta?.changes>0))return json({error:"You do not have enough AIR coins for this request. Earn more coins and try again.",code:"INSUFFICIENT_COINS",required_coins:cost},409);
   const requestId=id(),testId=requestId;
   try{
    const wallet=await db.prepare("SELECT balance FROM coin_wallets WHERE user_id=?").bind(user.id).first();
    await db.prepare("INSERT INTO creator_feedback_requests(id,user_id,kind,title,description,target_url,option_a,option_b,coin_cost,option_a_url,option_b_url,option_a_image_url,option_b_image_url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(requestId,user.id,kind,title,description,target,optionA,optionB,cost,optionAUrl,optionBUrl,optionAImage,optionBImage).run();
    if(kind==="THUMBNAIL_AB_TEST")await db.prepare("INSERT INTO creator_thumbnail_tests(id,title,context,option_a,option_b,active,option_a_image_url,option_b_image_url) VALUES (?,?,?,?,?,1,?,?)").bind(testId,title,description,optionA,optionB,optionAImage,optionBImage).run();
    await db.prepare("INSERT INTO coin_transactions(id,user_id,transaction_type,amount,balance_after,reference_id,description) VALUES (?,?, 'CREATOR_REQUEST_SPEND',?,?,?,?)").bind(id(),user.id,-cost,Number(wallet?.balance||0),"creator-request:"+requestId,"Published "+kind+" request").run();
   }catch(error){
    await db.prepare("UPDATE coin_wallets SET balance=balance+?,total_spent=MAX(0,total_spent-?),updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(cost,cost,user.id).run();
    await db.prepare("DELETE FROM creator_feedback_requests WHERE id=?").bind(requestId).run();
    if(kind==="THUMBNAIL_AB_TEST")await db.prepare("DELETE FROM creator_thumbnail_tests WHERE id=?").bind(testId).run();
    throw error;
   }
   return json({success:true,id:requestId,kind,coin_cost:cost,status:"PUBLISHED"},201);
  }
  if(route==="vote"&&request.method==="POST"){
   const b=await request.json().catch(()=>null),testId=txt(b?.test_id,80),choice=txt(b?.choice,1).toUpperCase(),feedback=txt(b?.feedback,300);
   const sentenceCount=(feedback.match(/[.!?](?:\s|$)/g)||[]).length;if(!["A","B"].includes(choice)||feedback.length<20||feedback.length>300||sentenceCount!==1)return json({error:"Choose A or B and leave exactly one useful sentence of at least 20 characters."},400);
   const test=await db.prepare("SELECT id FROM creator_thumbnail_tests WHERE id=? AND active=1").bind(testId).first();if(!test)return json({error:"This thumbnail test is no longer active."},404);
   try{await db.prepare("INSERT INTO creator_thumbnail_votes(id,test_id,user_id,choice,feedback) VALUES (?,?,?,?,?)").bind(id(),testId,user.id,choice,feedback).run()}catch(e){if(/UNIQUE/i.test(e.message||""))return json({error:"You have already voted on this thumbnail test."},409);throw e;}
   try{await award(db,user.id,5,"thumbnail-vote:"+user.id+":"+testId,"Thumbnail A/B feedback reward")}catch(error){await db.prepare("DELETE FROM creator_thumbnail_votes WHERE test_id=? AND user_id=?").bind(testId,user.id).run();throw error;}
   const count=await db.prepare("SELECT COUNT(DISTINCT test_id) AS n FROM creator_thumbnail_votes WHERE user_id=?").bind(user.id).first();
   if(Number(count?.n||0)>=3){
    const old=await db.prepare("SELECT status FROM creator_roadmap_progress WHERE user_id=? AND task_key='vote_3_thumbnails'").bind(user.id).first();
    if(old?.status!=="COMPLETED"){await db.prepare("INSERT INTO creator_roadmap_progress(user_id,task_key,status,coins_awarded,verified_by,verified_at) VALUES (?,'vote_3_thumbnails','COMPLETED',30,'SYSTEM',CURRENT_TIMESTAMP) ON CONFLICT(user_id,task_key) DO UPDATE SET status='COMPLETED',coins_awarded=30,verified_by='SYSTEM',verified_at=CURRENT_TIMESTAMP").bind(user.id).run();await award(db,user.id,30,"roadmap:vote_3_thumbnails","Creator Roadmap · Vote on 3 Thumbnails");}
   }
   return json({success:true,coins_awarded:5,votes_completed:Number(count?.n||0)},201);
  }
  if(route==="audit"&&request.method==="POST"){
   const b=await request.json().catch(()=>null),target=txt(b?.target_url,500),feedback=txt(b?.feedback,1000),lines=feedback.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
   let u;try{u=new URL(target)}catch{return json({error:"Enter a public HTTPS video or concept URL."},400)}
   if(u.protocol!=="https:"||u.username||u.password||!u.hostname.includes(".")||lines.length<2||lines.length>3||feedback.length<80)return json({error:"Provide a public HTTPS link and constructive 2–3 line feedback (at least 80 characters)."},400);
   const pending=await db.prepare("SELECT id FROM creator_feedback_submissions WHERE user_id=? AND kind='CONTENT_AUDIT' AND status='PENDING'").bind(user.id).first();if(pending)return json({error:"One content audit is already awaiting review."},409);
   const sid=id();await db.prepare("INSERT INTO creator_feedback_submissions(id,user_id,kind,target_url,feedback) VALUES (?,?,'CONTENT_AUDIT',?,?)").bind(sid,user.id,target,feedback).run();
   return json({success:true,id:sid,status:"PENDING"},201);
  }
  if(route==="collab"&&request.method==="POST"){
   const b=await request.json().catch(()=>null),proof=txt(b?.proof_url,500),feedback=txt(b?.feedback,500);let u;try{u=new URL(proof)}catch{return json({error:"Enter a public HTTPS collaboration or mention URL."},400)}
   if(u.protocol!=="https:"||u.username||u.password||!u.hostname.includes(".")||feedback.length<20)return json({error:"Submit a public HTTPS post URL and explain the collaboration in at least 20 characters."},400);
   const sid=id();await db.prepare("INSERT INTO creator_feedback_submissions(id,user_id,kind,proof_url,feedback) VALUES (?,?,'COLLAB_PROOF',?,?)").bind(sid,user.id,proof,feedback).run();
   return json({success:true,id:sid,status:"PENDING"},201);
  }
  return json({error:"Creator Feedback route not found."},404);
 }catch(e){const m=String(e?.message||"");const status=m==="AUTH_REQUIRED"||m==="INVALID_TOKEN"?401:m==="EMAIL_VERIFICATION_REQUIRED"?403:500;return json({error:status===500?"Creator Feedback request failed.":m},status)}
}
