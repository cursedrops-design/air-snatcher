import fs from "node:fs";
import {execFileSync} from "node:child_process";
import os from "node:os";
import path from "node:path";
const root=process.cwd(),read=p=>fs.readFileSync(path.join(root,p),"utf8"),fail=[];
const api=read("functions/api/earn/[[route]].js"),page=read("earn-center.html"),admin=read("earn-center-admin.html"),dashboard=read("dashboard.html"),hub=read("rewards.html"),owner=read("primary-admin.html");
const must=(condition,message)=>{if(!condition)fail.push(message)};
must(api.includes('export async function onRequest(context){return handleRequest(context)}'),"Earn Center Pages Function export is missing");
must(api.includes("CREATE TABLE IF NOT EXISTS earn_campaigns")&&api.includes("CREATE TABLE IF NOT EXISTS earn_applications"),"D1 Earn Center tables are missing");
must(api.includes('if(route==="campaigns"&&request.method==="POST")'),"User campaign creation route is missing");
must(api.includes('if(route==="campaigns"&&request.method==="GET")'),"Available tasks route is missing");
must(api.includes('"/accept"')||api.includes('/accept$/i'),"Task acceptance route is missing");
must(api.includes("proof_url")&&api.includes("status='SUBMITTED'"),"Creator proof submission is missing");
must(api.includes("EARN_TASK_REWARD")&&api.includes("earn_payouts"),"Idempotent reward ledger is missing");
must(api.includes("held_balance=held_balance+?")&&api.includes("EARN_CAMPAIGN_ESCROW"),"Campaign coin escrow is missing");
must(api.includes("SIGNUP_BONUS")&&api.includes("idx_coin_signup_bonus_once"),"Earn Center does not share the one-time signup bonus ledger");
must(api.includes("EARN_CAMPAIGN_REFUND")&&api.includes("budget_spent"),"Unused budget refund / spent tracking is missing");
must(api.includes("const manipulation=")&&api.includes("Tasks that reward watch time"),"Server-side paid engagement / watch-time rejection is missing");
must(api.includes("Review submitted work and resolve all accepted creator tasks"),"Campaign closure must protect active accepted creator work");
must(api.includes('route==="admin/overview"')&&api.includes("Primary Super Admin access required"),"Primary Owner oversight route is missing");
must(page.includes("Find tasks")&&page.includes("My Tasks")&&page.includes("Create a task")&&page.includes("My campaigns"),"Earn Center UI sections are incomplete");
must(page.includes("Approve & pay")&&page.includes("Submit for review"),"Creator submit / advertiser review UI is missing");
must(dashboard.includes('href="/earn-center.html"')&&hub.includes('href="/earn-center.html"'),"User Panel navigation does not expose Earn Center");
must(owner.includes('href="/earn-center-admin.html"')&&admin.includes("/api/earn/admin/overview"),"Primary Owner oversight page is not connected");
must(!/WATCH_TIME|PAID_VIEW|PAID_LIKE|PAID_FOLLOW|SUBSCRIBE_REWARD/i.test(api),"Disallowed paid metric manipulation task types found");
const tmp=path.join(os.tmpdir(),"air-snatcher-earn-center-check.mjs");
try{const m=[...page.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map(x=>x[1]);must(m.length===1,"Earn Center page must contain exactly one module script");if(m[0]){fs.writeFileSync(tmp,m[0]);execFileSync(process.execPath,["--check",tmp],{stdio:"pipe"});}execFileSync(process.execPath,["--check",path.join(root,"functions/api/earn/[[route]].js")],{stdio:"pipe"});}catch(e){fail.push("Earn Center JavaScript syntax check failed: "+(e.stderr?.toString()||e.message));}finally{try{fs.unlinkSync(tmp)}catch{}}
if(fail.length){console.error("Earn Center checks failed:\n- "+fail.join("\n- "));process.exit(1)}
console.log("Earn Center checks passed: API routes, D1 escrow/payout, User navigation, Owner oversight, policy-safe task categories and JS syntax.");
