import assert from "node:assert/strict";
import fs from "node:fs";
import {DatabaseSync} from "node:sqlite";

const source=fs.readFileSync("functions/api/earn/[[route]].js","utf8");
const moduleUrl="data:text/javascript;base64,"+Buffer.from(source).toString("base64");
const {onRequest}=await import(moduleUrl);

class D1Statement{
 constructor(db,sql,args=[]){this.db=db;this.sql=sql;this.args=args}
 bind(...args){return new D1Statement(this.db,this.sql,args)}
 run(){const r=this.db.prepare(this.sql).run(...this.args);return {meta:{changes:Number(r.changes||0),last_row_id:r.lastInsertRowid===undefined?null:Number(r.lastInsertRowid)}}}
 first(){return this.db.prepare(this.sql).get(...this.args)||null}
 all(){return {results:this.db.prepare(this.sql).all(...this.args)}}
}
class D1Mock{
 constructor(){this.sqlite=new DatabaseSync(":memory:");this.sqlite.exec("PRAGMA foreign_keys=ON")}
 prepare(sql){return new D1Statement(this.sqlite,sql)}
 async batch(statements){
  this.sqlite.exec("BEGIN");
  try{const out=statements.map(s=>s.run());this.sqlite.exec("COMMIT");return out}
  catch(e){this.sqlite.exec("ROLLBACK");throw e}
 }
}
const db=new D1Mock();
db.sqlite.exec("CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT NOT NULL,display_name TEXT NOT NULL,status TEXT NOT NULL,role TEXT NOT NULL,plan_key TEXT NOT NULL DEFAULT 'FREE')");
db.sqlite.exec("CREATE TABLE user_entitlements(user_id TEXT PRIMARY KEY,plan_key TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'ACTIVE',starts_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,expires_at TEXT,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");
db.sqlite.exec("CREATE TABLE staff_role_assignments(user_id TEXT PRIMARY KEY,permissions_json TEXT NOT NULL DEFAULT '[]',status TEXT NOT NULL DEFAULT 'ACTIVE')");
db.sqlite.exec("CREATE TABLE primary_admins(user_id TEXT PRIMARY KEY,status TEXT NOT NULL)");
const accounts={
 advertiser:{id:"advertiser",email:"advertiser@example.test",name:"Advertiser"},
 primary:{id:"primary",email:"primary@example.test",name:"Primary Owner"},
 creator1:{id:"creator1",email:"creator1@example.test",name:"Creator One"},
 creator2:{id:"creator2",email:"creator2@example.test",name:"Creator Two"},
 creator3:{id:"creator3",email:"creator3@example.test",name:"Creator Three"},
 staff:{id:"staff",email:"staff@example.test",name:"Staff Member"},
 freeTester:{id:"freeTester",email:"free@example.test",name:"Free Tester"},
 premiumTester:{id:"premiumTester",email:"premium@example.test",name:"Premium Tester"}
};
for(const a of Object.values(accounts))db.sqlite.prepare("INSERT INTO users(id,email,display_name,status,role) VALUES (?,?,?,'ACTIVE','USER')").run(a.id,a.email,a.name);
db.sqlite.prepare("UPDATE users SET plan_key='PREMIUM' WHERE id IN ('advertiser','premiumTester')").run();
db.sqlite.prepare("INSERT INTO staff_role_assignments(user_id,permissions_json,status) VALUES (?,?,'ACTIVE')").run(accounts.staff.id,JSON.stringify(["earn.view"]));
const project="earn-center-test";
const tokenFor=a=>{
 const payload=Buffer.from(JSON.stringify({aud:project,iss:"https://securetoken.google.com/"+project,sub:a.id})).toString("base64url");
 return "header."+payload+".signature";
};
const tokenMap=new Map(Object.values(accounts).map(a=>[tokenFor(a),a]));
const originalFetch=globalThis.fetch;
globalThis.fetch=async (url,options={})=>{
 if(String(url).includes("identitytoolkit.googleapis.com")){
  const body=JSON.parse(options.body||"{}"),account=tokenMap.get(body.idToken);
  return new Response(JSON.stringify({users:account?[{localId:account.id,email:account.email,emailVerified:true}]:[]}),{status:account?200:400,headers:{"Content-Type":"application/json"}});
 }
 if(String(url).startsWith("https://example.com/")&&options.method==="HEAD")return new Response(null,{status:200});
 if(String(url).startsWith("https://unreachable.example.com/")&&options.method==="HEAD")return new Response(null,{status:503});
 return originalFetch(url,options);
};
const env={AIR_SNATCHER_DB:db,FIREBASE_PROJECT_ID:project,FIREBASE_API_KEY:"test-key",OWNER_EMAIL:accounts.primary.email};
async function call(account,path,method="GET",body){
 const request=new Request("https://air-snatcher.test/api/earn/"+path,{method,headers:{Authorization:"Bearer "+tokenFor(account),"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const response=await onRequest({request,env});
 const data=await response.json();
 return {status:response.status,data};
}
const campaignId="11111111-1111-4111-8111-111111111111";
const app1="22222222-2222-4222-8222-222222222222";
const app2="33333333-3333-4333-8333-333333333333";
const app3="44444444-4444-4444-8444-444444444444";
let checks=0,passed=[];
const ok=(condition,message)=>{assert.ok(condition,message);checks++;passed.push(message);console.log("PASS "+message)};

try{
 let r=await call(accounts.freeTester,"mine");
 ok(r.status===200&&r.data.wallet.balance===10,"Free test account initializes its wallet and one-time signup balance");
 r=await call(accounts.freeTester,"plan");
 ok(r.status===200&&r.data.plan_key==="FREE"&&r.data.active_tasks===0,"Free plan status reports zero active earning tasks");
 r=await call(accounts.freeTester,"campaigns","POST",{brand_name:"Free Test",title:"Free tier four slot attempt",category:"CONTENT_AUDIT",platform:"YouTube",brief:"Please provide a genuine detailed review with useful written feedback and clear recommendations.",reward_coins:1,slots:4});
 ok(r.status===403&&r.data.error==="FREE_TIER_LIMIT_REACHED"&&r.data.limit==="creator_slots","Free plan rejects more than three creator slots before wallet escrow");
 r=await call(accounts.freeTester,"campaigns","POST",{brand_name:"Free Test",title:"Free tier advanced category attempt",category:"THUMBNAIL_FEEDBACK",platform:"YouTube",brief:"Please provide a genuine A/B thumbnail and title test with detailed written feedback.",reward_coins:1,slots:1});
 ok(r.status===403&&r.data.error==="FREE_TIER_LIMIT_REACHED"&&r.data.limit==="premium_feature","Free plan rejects Premium-only work categories");
 r=await call(accounts.freeTester,"campaigns","POST",{brand_name:"Free Test",title:"Free tier featured attempt",category:"CONTENT_AUDIT",platform:"YouTube",brief:"Please provide a genuine detailed review with useful written feedback and clear recommendations.",reward_coins:1,slots:1,boost_to_top:true});
 ok(r.status===403&&r.data.error==="FREE_TIER_LIMIT_REACHED"&&r.data.limit==="premium_feature","Free plan rejects featured placement requests");
 r=await call(accounts.freeTester,"campaigns","POST",{brand_name:"Free Test",title:"Free plan first task",category:"CONTENT_AUDIT",platform:"YouTube",target_url:"https://example.com/free-video",brief:"Please provide a genuine detailed review with useful written feedback and clear recommendations.",reward_coins:1,slots:3});
 ok(r.status===201&&r.data.budget_held===3,"Free plan can publish one basic task with up to three creator slots");
 const freeCampaignId=r.data.campaign_id;
 r=await call(accounts.freeTester,"plan");
 ok(r.status===200&&r.data.active_tasks===1,"Free plan usage increments to one active task");
 const freeWalletBefore=db.sqlite.prepare("SELECT balance,held_balance FROM coin_wallets WHERE user_id='freeTester'").get();
 r=await call(accounts.freeTester,"campaigns","POST",{brand_name:"Free Test",title:"Free plan second task",category:"CONTENT_AUDIT",platform:"YouTube",brief:"Please provide a genuine detailed review with useful written feedback and clear recommendations.",reward_coins:1,slots:1});
 ok(r.status===403&&r.data.error==="FREE_TIER_LIMIT_REACHED"&&r.data.limit==="active_tasks","Free plan rejects a second active task");
 const freeWalletAfter=db.sqlite.prepare("SELECT balance,held_balance FROM coin_wallets WHERE user_id='freeTester'").get();
 ok(freeWalletAfter.balance===freeWalletBefore.balance&&freeWalletAfter.held_balance===freeWalletBefore.held_balance,"Free plan rejection does not hold or deduct any AIR Coins");
 r=await call(accounts.freeTester,"campaigns/"+freeCampaignId+"/refund","POST",{});
 ok(r.status===200&&r.data.status==="CANCELLED","Free test campaign can be cancelled and its unused budget refunded");
 r=await call(accounts.freeTester,"plan");
 ok(r.status===200&&r.data.active_tasks===0,"Cancelling a Free campaign releases the active-task allowance");
 await call(accounts.premiumTester,"mine");
 db.sqlite.prepare("UPDATE coin_wallets SET balance=1000 WHERE user_id='premiumTester'").run();
 r=await call(accounts.premiumTester,"campaigns","POST",{brand_name:"Premium Test",title:"Premium featured thumbnail test",category:"THUMBNAIL_FEEDBACK",platform:"YouTube",target_url:"https://example.com/premium-video",brief:"Please run a genuine A/B thumbnail and title test and submit a detailed comparison with recommendations.",reward_coins:1,slots:100,boost_to_top:true});
 ok(r.status===201&&r.data.budget_held===100,"Premium plan can publish a Pro category with 100 slots and featured placement");
 ok(db.sqlite.prepare("SELECT boost_to_top FROM earn_campaigns WHERE id=?").get(r.data.campaign_id).boost_to_top===1,"Premium featured placement is persisted in D1");
 r=await call(accounts.premiumTester,"plan");
 ok(r.status===200&&r.data.plan_key==="PREMIUM"&&r.data.limits.max_creator_slots===100,"Premium plan exposes 100 creator slots and Premium entitlements");
 r=await call(accounts.advertiser,"mine");
 ok(r.status===200&&r.data.wallet.balance===10,"first Earn Center access grants the configured one-time 10-coin signup bonus");
 r=await call(accounts.advertiser,"campaigns","POST",{brand_name:"Test Brand",title:"Review our creator video",brand_name:"Test Brand",category:"CONTENT_AUDIT",platform:"YouTube",brief:"Review the video structure, clarity, pacing and thumbnail. Submit a detailed written review with actionable improvements.",target_url:"https://example.com/video",thumbnail_url:"https://img.youtube.com/vi/DvkGHodgWEA/hqdefault.jpg",reward_coins:2,slots:2});
 ok(r.status===201&&r.data.budget_held===4,"campaign creation atomically holds the full creator budget");
 ok(db.sqlite.prepare("SELECT balance,held_balance FROM coin_wallets WHERE user_id='advertiser'").get().balance===6&&db.sqlite.prepare("SELECT held_balance FROM coin_wallets WHERE user_id='advertiser'").get().held_balance===4,"escrow updates available and held wallet balances");
 const id1=r.data.campaign_id;
 ok(db.sqlite.prepare("SELECT thumbnail_url FROM earn_campaigns WHERE id=?").get(id1).thumbnail_url==="https://img.youtube.com/vi/DvkGHodgWEA/hqdefault.jpg","campaign thumbnail URL is persisted in D1");
 r=await call(accounts.advertiser,"campaigns");
 ok(r.status===200&&r.data.campaigns.some(c=>c.id===id1),"campaign owner can also see their active task in Find tasks");
 r=await call(accounts.advertiser,"notifications");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="CAMPAIGN_PUBLISHED"),"campaign owner receives a task-published notification");
 r=await call(accounts.primary,"admin/overview");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="CAMPAIGN_PUBLISHED"),"Primary Owner receives the task-published notification");
 r=await call(accounts.staff,"admin/overview");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="CAMPAIGN_PUBLISHED"),"permission-enabled staff can view Earn Center notification cards");
 r=await call(accounts.staff,"admin/notifications/read","POST",{all:true});
 ok(r.status===200,"permission-enabled staff can mark Earn Center notifications read");
 r=await call(accounts.creator1,"campaigns");
 ok(r.status===200&&r.data.campaigns.some(c=>c.id===id1),"another user can discover the published earning task alongside other active campaigns");
 r=await call(accounts.creator1,"campaigns/"+id1+"/accept","POST",{});
 ok(r.status===201&&r.data.status==="ACCEPTED","creator can accept an open campaign");
 r=await call(accounts.creator1,"notifications");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="TASK_ACCEPTED"),"creator receives an acceptance confirmation in their own notification inbox");
 const accepted=db.sqlite.prepare("SELECT id FROM earn_applications WHERE campaign_id=? AND creator_id='creator1'").get(id1);
 const aid1=accepted.id;
 r=await call(accounts.advertiser,"notifications");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="CREATOR_ACCEPTED"),"campaign owner receives a creator-accepted notification");
 r=await call(accounts.advertiser,"campaigns/"+id1+"/pause","POST",{});
 ok(r.status===200&&r.data.status==="PAUSED","campaign owner can pause new applications");
 r=await call(accounts.creator2,"campaigns/"+id1+"/accept","POST",{});
 ok(r.status===409,"paused campaign rejects new creator acceptances");
 r=await call(accounts.creator1,"applications/"+aid1+"/submit","POST",{proof_url:"https://example.com/proof-one",proof_note:"Completed the review and listed actionable improvements."});
 ok(r.status===200&&r.data.status==="SUBMITTED","already accepted creator can submit proof while campaign is paused");
 r=await call(accounts.creator1,"notifications");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="PROOF_SUBMITTED_CONFIRMATION"),"creator receives a proof-submitted confirmation in their own notification inbox");
 r=await call(accounts.advertiser,"notifications");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="PROOF_SUBMITTED"),"campaign owner receives a proof-submitted notification");
 r=await call(accounts.primary,"admin/overview");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="CREATOR_ACCEPTED"&&n.actor_email===accounts.creator1.email),"Primary Owner overview identifies the creator who accepted a campaign");
 ok(r.data.notifications.some(n=>n.event_type==="PROOF_SUBMITTED"&&n.actor_email===accounts.creator1.email),"Primary Owner overview identifies the creator who submitted proof");
 r=await call(accounts.primary,"admin/notifications/read","POST",{all:true});
 ok(r.status===200&&r.data.marked_read>=2,"Primary Owner can mark global Earn Center notifications as read");
 r=await call(accounts.advertiser,"notifications");
 ok(r.status===200&&r.data.unread_count>=2,"Primary Owner reading global notifications does not mark the campaign owner's private inbox as read");
 r=await call(accounts.primary,"admin/overview");
 ok(r.data.notifications.filter(n=>n.event_type==="CREATOR_ACCEPTED"||n.event_type==="PROOF_SUBMITTED").every(n=>!!n.admin_read_at),"Owner inbox read state is tracked separately from each user's notification read state");
 r=await call(accounts.advertiser,"applications/"+aid1+"/review","PATCH",{status:"CHANGES_REQUESTED",review_note:"Please add a clearer breakdown of the thumbnail feedback."});
 ok(r.status===200&&r.data.status==="ACCEPTED"&&db.sqlite.prepare("SELECT status FROM earn_applications WHERE id=?").get(aid1).status==="ACCEPTED","change requests keep the creator assignment and budget slot reserved");
 r=await call(accounts.creator1,"notifications");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="CHANGES_REQUESTED"),"creator receives the change-request notification");
 r=await call(accounts.primary,"admin/overview");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="CHANGES_REQUESTED"&&n.actor_email===accounts.advertiser.email),"Owner audit feed identifies the campaign owner as the actor for change requests");
 r=await call(accounts.creator1,"applications/"+aid1+"/submit","POST",{proof_url:"https://example.com/proof-one-revised",proof_note:"Revised with a detailed thumbnail breakdown."});
 ok(r.status===200,"creator can resubmit after changes are requested");
 r=await call(accounts.advertiser,"applications/"+aid1+"/review","PATCH",{status:"APPROVED",review_note:"Approved"});
 ok(r.status===200&&r.data.reward_coins===2,"campaign owner can approve submitted work and release the promised reward");
 r=await call(accounts.creator1,"notifications");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="REWARD_APPROVED"),"creator receives the reward-approved notification");
 const creatorWallet=db.sqlite.prepare("SELECT balance,total_earned FROM coin_wallets WHERE user_id='creator1'").get();
 const advertiserWallet=db.sqlite.prepare("SELECT balance,held_balance,total_spent FROM coin_wallets WHERE user_id='advertiser'").get();
 ok(creatorWallet.balance===12&&creatorWallet.total_earned===12,"approved reward credits creator wallet and total earned exactly once");
 ok(advertiserWallet.held_balance===2&&advertiserWallet.total_spent===2,"approval reduces escrow and records advertiser spend");
 r=await call(accounts.advertiser,"applications/"+aid1+"/review","PATCH",{status:"APPROVED"});
 ok(r.status===409&&db.sqlite.prepare("SELECT COUNT(*) AS n FROM earn_payouts WHERE application_id=?").get(aid1).n===1,"repeat approval is rejected and cannot duplicate a payout");
 r=await call(accounts.advertiser,"campaigns/"+id1+"/resume","POST",{});
 ok(r.status===200&&r.data.status==="OPEN","campaign owner can resume a paused campaign");
 r=await call(accounts.creator2,"campaigns/"+id1+"/accept","POST",{});
 ok(r.status===201,"another creator can accept an available slot after resume");
 const aid2=db.sqlite.prepare("SELECT id FROM earn_applications WHERE campaign_id=? AND creator_id='creator2'").get(id1).id;
 r=await call(accounts.advertiser,"campaigns/"+id1+"/close","POST",{});
 ok(r.status===409,"campaign cannot close while a creator has accepted unresolved work");
 r=await call(accounts.creator2,"applications/"+aid2+"/submit","POST",{proof_url:"https://example.com/proof-two",proof_note:"Completed the creator research task."});
 ok(r.status===200,"second creator can submit proof");
 r=await call(accounts.advertiser,"applications/"+aid2+"/review","PATCH",{status:"REJECTED",review_note:"Please add more sources."});
 ok(r.status===200,"owner can finally reject the second submission and release its slot");
 r=await call(accounts.creator2,"notifications");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="SUBMISSION_REJECTED"),"creator receives a distinct final-rejection notification");
 r=await call(accounts.creator2,"applications/"+aid2+"/submit","POST",{proof_url:"https://example.com/late-resubmit"});
 ok(r.status===409,"a finally rejected creator cannot resubmit into an already released campaign slot");
 r=await call(accounts.creator3,"campaigns/"+id1+"/accept","POST",{});
 ok(r.status===201,"a released creator slot becomes available to another user");
 const aid3=db.sqlite.prepare("SELECT id FROM earn_applications WHERE campaign_id=? AND creator_id='creator3'").get(id1).id;
 r=await call(accounts.creator3,"applications/"+aid3+"/withdraw","POST",{});
 ok(r.status===200&&r.data.slot_released===true,"creator can withdraw an unsubmitted assignment and release its slot");
 r=await call(accounts.advertiser,"notifications");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="CREATOR_WITHDREW"),"campaign owner receives a creator-withdrew notification");
 r=await call(accounts.primary,"admin/overview");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="CREATOR_WITHDREW"&&n.actor_email===accounts.creator3.email),"Owner audit feed identifies the creator as the actor for withdrawals");
 r=await call(accounts.advertiser,"campaigns/"+id1+"/close","POST",{});
 ok(r.status===200&&r.data.refunded_coins===2,"closing resolved campaign refunds unused escrow");
 r=await call(accounts.creator3,"campaigns/"+id1+"/accept","POST",{});
 ok(r.status===409,"closed campaigns cannot accept new creators even after stale discovery data");
 r=await call(accounts.advertiser,"notifications");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="CAMPAIGN_CLOSED"),"campaign owner receives the refund and closure notification");
 const finalWallet=db.sqlite.prepare("SELECT balance,held_balance,total_spent FROM coin_wallets WHERE user_id='advertiser'").get();
 ok(finalWallet.balance===8&&finalWallet.held_balance===0&&finalWallet.total_spent===2,"refund restores available balance without erasing the actual paid spend");
 r=await call(accounts.advertiser,"campaigns","POST",{brand_name:"Test Brand",title:"Buy watch time",category:"CONTENT_AUDIT",platform:"YouTube",brief:"Pay creators to watch this video for two hours and increase channel watch time artificially.",reward_coins:1,slots:1});
 ok(r.status===400,"server blocks paid watch-time and artificial engagement campaigns");
 r=await call(accounts.advertiser,"campaigns","POST",{brand_name:"Test Brand",title:"Pay for 500 followers",category:"CONTENT_AUDIT",platform:"YouTube",brief:"Pay for 500 followers and subscribers to inflate this channel's audience as the deliverable.",reward_coins:1,slots:1});
 ok(r.status===400,"server also blocks paid likes, followers and subscriber-growth tasks");
 r=await call(accounts.advertiser,"campaigns","POST",{brand_name:"Test Brand",title:"Impossible date test",category:"CONTENT_AUDIT",platform:"YouTube",target_url:"https://example.com/impossible-date-test",brief:"Please provide a genuine detailed content audit with useful written feedback.",reward_coins:1,slots:1,deadline:"2026-02-30"});
 r=await call(accounts.advertiser,"campaigns","POST",{brand_name:"Test Brand",title:"Past deadline test",category:"CONTENT_AUDIT",platform:"YouTube",target_url:"https://example.com/past-deadline-test",brief:"Please provide a genuine detailed content audit with useful written feedback.",reward_coins:1,slots:1,deadline:"2020-01-01"});
 r=await call(accounts.advertiser,"campaigns","POST",{brand_name:"Test Brand",title:"Deadline-free campaign",category:"CONTENT_AUDIT",platform:"YouTube",target_url:"https://example.com/deadline-free-campaign",brief:"Please provide a genuine detailed content audit with useful written feedback.",reward_coins:1,slots:1,deadline:"2026-02-30"});
 ok(r.status===201,"legacy deadline fields are ignored; task creation does not validate or require a deadline");
 r=await call(accounts.advertiser,"campaigns","POST",{brand_name:"Test Brand",title:"Instagram public reference",category:"CONTENT_AUDIT",platform:"Instagram",brief:"Please review this public Instagram post and provide genuine, detailed written feedback.",target_url:"https://www.instagram.com/p/test/",reward_coins:1,slots:1});
 ok(r.status===201,"public Instagram reference is accepted without platform scraping or Meta API calls");
 r=await call(accounts.advertiser,"campaigns","POST",{brand_name:"Test Brand",title:"Facebook public reference",category:"CONTENT_AUDIT",platform:"Facebook",brief:"Please review this public Facebook post and provide genuine, detailed written feedback.",target_url:"https://www.facebook.com/example/posts/1",reward_coins:1,slots:1});
 ok(r.status===201,"public Facebook reference is accepted without platform scraping or Meta API calls");
 r=await call(accounts.staff,"campaigns");
 ok(r.status===403,"staff and management accounts cannot use User earning actions");
 r=await call(accounts.creator1,"admin/overview");
 ok(r.status===403,"ordinary users cannot access Primary Owner global oversight");
 r=await call(accounts.advertiser,"campaigns","POST",{brand_name:"Test Brand",title:"Insufficient budget test",category:"CONTENT_AUDIT",platform:"YouTube",target_url:"https://example.com/insufficient-budget-test",brief:"Please provide a genuine detailed review with specific, actionable recommendations.",reward_coins:100,slots:2});
 ok(r.status===409,"campaign creation refuses insufficient available wallet balance");
 r=await call(accounts.advertiser,"campaigns","POST",{brand_name:"Test Brand",title:"Bad",category:"CONTENT_AUDIT",platform:"YouTube",target_url:"https://example.com/bad",brief:"Please provide a genuine detailed review with useful written feedback.",reward_coins:1,slots:1});
 ok(r.status===400&&r.data.status==="FAILED","invalid campaign creation is recorded with FAILED status before any coin hold");
 r=await call(accounts.advertiser,"campaigns","POST",{brand_name:"Test Brand",title:"Unreachable target test",category:"CONTENT_AUDIT",platform:"YouTube",brief:"Please provide a genuine detailed review with useful written feedback.",target_url:"https://unreachable.example.com/video",reward_coins:1,slots:1});
 ok(r.status===400&&r.data.status==="FAILED","server rejects unreachable public target URLs before reserving any coins");
 ok(db.sqlite.prepare("SELECT COUNT(*) AS n FROM earn_campaign_failures WHERE owner_id='advertiser' AND status='FAILED'").get().n>=4,"failed creation attempts are persisted for the user and Owner oversight");
 const availableBeforeRefund=db.sqlite.prepare("SELECT balance,held_balance FROM coin_wallets WHERE user_id='advertiser'").get();
 r=await call(accounts.advertiser,"mine");
 ok(r.status===200&&(r.data.campaign_failures||[]).some(x=>x.campaign_status==="FAILED"),"user My campaigns receives FAILED creation records and failure reasons");
 const failedAttempt=r.data.campaign_failures[0];
 r=await call(accounts.advertiser,"failures/"+failedAttempt.id+"/refund-request","POST",{reason:"The task creation validation showed an incorrect error."});
 ok(r.status===200&&r.data.status==="PENDING","user can report a failed creation attempt to the Owner");
 r=await call(accounts.advertiser,"campaigns","POST",{brand_name:"Test Brand",title:"Manual refund test campaign",category:"CONTENT_AUDIT",platform:"YouTube",target_url:"https://example.com/manual-refund-test-campaign",brief:"Create a detailed review of the video with actionable creator feedback and a short summary.",reward_coins:1,slots:2});
 ok(r.status===201,"second campaign is funded for manual refund tests");
 const refundCampaignId=r.data.campaign_id;
 r=await call(accounts.creator2,"campaigns/"+refundCampaignId+"/accept","POST",{});
 ok(r.status===201,"creator can accept a campaign before Owner refund review");
 const beforeManual=db.sqlite.prepare("SELECT balance,held_balance FROM coin_wallets WHERE user_id='advertiser'").get();
 r=await call(accounts.primary,"admin/campaign-refund","POST",{campaign_id:refundCampaignId,amount:1,reason:"Bug compensation"});
 ok(r.status===200&&r.data.refunded_coins===1&&r.data.remaining_held===1,"Primary Owner can manually refund part of a campaign held budget");
 const afterPartial=db.sqlite.prepare("SELECT balance,held_balance FROM coin_wallets WHERE user_id='advertiser'").get();
 ok(afterPartial.balance===beforeManual.balance+1&&afterPartial.held_balance===beforeManual.held_balance-1,"partial campaign refund atomically credits available coins and reduces held coins");
 r=await call(accounts.primary,"admin/campaign-refund","POST",{campaign_id:refundCampaignId,amount:1,reason:"Attempt to refund reserved creator reward"});
 ok(r.status===409,"campaign manual refund cannot consume held coins reserved for accepted creator work");
 r=await call(accounts.primary,"admin/campaign-action","POST",{campaign_id:refundCampaignId,action:"FAILED",reason:"Initial campaign verification failed"});
 ok(r.status===409,"Owner force-fail action protects accepted creator work until it is resolved");
 const refundAccepted=db.sqlite.prepare("SELECT id FROM earn_applications WHERE campaign_id=? AND creator_id='creator2'").get(refundCampaignId);
 r=await call(accounts.creator2,"applications/"+refundAccepted.id+"/withdraw","POST",{});
 ok(r.status===200,"creator can withdraw the unsubmitted reserved task before campaign refund");
 r=await call(accounts.primary,"admin/campaign-action","POST",{campaign_id:refundCampaignId,action:"FAILED",reason:"Initial campaign verification failed"});
 ok(r.status===200&&r.data.status==="FAILED"&&r.data.refunded_coins===1,"Owner can mark a resolved campaign FAILED and refund its remaining held coins");
 const failedCampaign=db.sqlite.prepare("SELECT lifecycle_status,budget_on_hold,budget_refunded FROM earn_campaigns WHERE id=?").get(refundCampaignId);
 ok(failedCampaign.lifecycle_status==="FAILED"&&failedCampaign.budget_on_hold===0&&failedCampaign.budget_refunded===2,"FAILED campaign stores zero held budget and the full refund amount");
 r=await call(accounts.primary,"admin/user-refund","POST",{user_email_or_id:accounts.creator3.email,amount:7,reason:"Technical bug refund"});
 ok(r.status===200&&r.data.refunded_coins===7,"Primary Owner can credit a user directly by email");
 ok(db.sqlite.prepare("SELECT balance FROM coin_wallets WHERE user_id='creator3'").get().balance===17,"manual user refund increases the recipient's available balance");
 ok(db.sqlite.prepare("SELECT COUNT(*) AS n FROM admin_refund_logs WHERE admin_id='primary'").get().n>=3,"campaign and direct refunds write durable admin_refund_logs audit records");
 r=await call(accounts.creator3,"notifications");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="ADMIN_MANUAL_REFUND"),"manual user refund appears in the recipient's notification inbox");
 r=await call(accounts.advertiser,"campaigns","POST",{brand_name:"Test Brand",title:"User cancellation refund test",category:"CONTENT_AUDIT",platform:"YouTube",target_url:"https://example.com/user-cancellation-refund-test",brief:"Prepare a thoughtful written review with specific recommendations and a clear summary.",reward_coins:1,slots:1});
 const cancelId=r.data.campaign_id;
 const cancelWalletBefore=db.sqlite.prepare("SELECT balance,held_balance FROM coin_wallets WHERE user_id='advertiser'").get();
 r=await call(accounts.advertiser,"campaigns/"+cancelId+"/refund","POST",{});
 ok(r.status===200&&r.data.status==="CANCELLED"&&r.data.refunded_coins===1,"user can cancel an OPEN campaign and receive its unused held coins");
 const cancelWalletAfter=db.sqlite.prepare("SELECT balance,held_balance FROM coin_wallets WHERE user_id='advertiser'").get();
 ok(cancelWalletAfter.balance===cancelWalletBefore.balance+1&&cancelWalletAfter.held_balance===cancelWalletBefore.held_balance-1,"user campaign cancellation atomically returns the held coins exactly once");
 r=await call(accounts.advertiser,"campaigns/"+cancelId+"/refund","POST",{});
 ok(r.status===409,"repeat user cancellation cannot duplicate a refund");
 r=await call(accounts.primary,"admin/overview");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="CAMPAIGN_CANCELLED")&&r.data.notifications.some(n=>n.event_type==="CAMPAIGN_FAILED")&&r.data.notifications.some(n=>n.event_type==="ADMIN_MANUAL_REFUND"),"Owner Global notifications records failed, cancelled and manual refund events");
 
 r=await call(accounts.creator3,"notifications");
 ok(r.status===200&&r.data.notifications.some(n=>n.event_type==="TASK_ACCEPTED")&&r.data.notifications.some(n=>n.event_type==="TASK_WITHDRAWN")&&r.data.notifications.some(n=>n.event_type==="ADMIN_MANUAL_REFUND")&&r.data.notifications.every(n=>["TASK_ACCEPTED","TASK_WITHDRAWN","ADMIN_MANUAL_REFUND"].includes(n.event_type)),"user notification inbox contains only that user's own Earn Center activity and their direct refund notice");
 fs.writeFileSync("earn-center-e2e-diagnostic.txt",JSON.stringify({status:"passed",checks,passed},null,2));
 console.log("Earn Center isolated D1 integration tests passed: "+checks+" assertions.");
}catch(e){fs.writeFileSync("earn-center-e2e-diagnostic.txt",JSON.stringify({status:"failed",checks,passed,error:e?.stack||String(e)},null,2));console.error(e);process.exitCode=1}
finally{globalThis.fetch=originalFetch;db.sqlite.close()}
