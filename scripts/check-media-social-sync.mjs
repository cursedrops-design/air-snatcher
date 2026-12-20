import fs from "node:fs";
import {execFileSync} from "node:child_process";
import os from "node:os";
import path from "node:path";
const root=process.cwd(),read=p=>fs.readFileSync(path.join(root,p),"utf8"),fail=[];
const must=(v,m)=>{if(!v)fail.push(m)};
const earn=read("earn-center.html"),earnApi=read("functions/api/earn/[[route]].js");
const feedback=read("creator-feedback.html"),feedbackApi=read("functions/api/creator-feedback/[[route]].js");
const accounts=read("connect-accounts.html"),socialApi=read("functions/api/social-auth/[[route]].js");
must(earn.includes("function youtubeId(value)")&&earn.includes('u.searchParams.get("v")')&&earn.includes('"shorts","embed","live","v"'),"Earn Center YouTube URL parser must support watch, short, Shorts and embed URLs");
must(earn.includes("/api/link-preview")&&earn.includes("hqdefault.jpg")&&earn.includes("mqdefault.jpg"),"Earn Center must fetch server-side oEmbed metadata and provide YouTube thumbnail fallback");
must(earn.includes("data.thumbnail_url=mediaPreview.thumbnail_url||\"\"")&&earnApi.includes("thumbnail_url,reward_coins"),"Earn Center must send and persist the fetched thumbnail_url in D1");
must(earn.includes("walletReady")&&earn.includes("Insufficient AIR Coins")&&earn.includes("brand.length>=2"),"Earn Center publish button must wait for wallet state and validate brand, required fields and available balance");
must(earnApi.includes("brand.length<2"),"Earn Center API must validate the required brand name");
must(feedbackApi.includes('["creator_thumbnail_tests","created_at"]')&&feedbackApi.includes("UPDATE creator_thumbnail_tests SET created_at=CURRENT_TIMESTAMP"),"Creator feedback must migrate legacy thumbnail test created_at");
must(feedbackApi.includes("DELETE FROM creator_thumbnail_tests WHERE id LIKE 'thumb-test-%'")&&!feedbackApi.includes("Thumbnail test 01"),"Creator feedback must remove seeded dummy thumbnail tests");
must(feedbackApi.includes("creator_feedback_requests")&&feedbackApi.includes("creator_thumbnail_votes")&&feedbackApi.includes("UNIQUE(test_id,user_id)")&&feedbackApi.includes("CREATOR_FEEDBACK_REWARD"),"Creator feedback request/vote/reward D1 ledger is incomplete");
must(feedbackApi.includes("fallbackMediaImage")&&feedbackApi.includes("hqdefault.jpg"),"Creator feedback API must derive YouTube thumbnail URLs when the client preview is missing");
must(feedback.includes("cache:\"no-store\"")&&feedback.includes("requestMediaVersion")&&feedback.includes("Back to Dashboard"),"Creator feedback frontend must use no-store, race-safe previews and a visible header action");
must(feedback.includes("t.option_a_image_url||t.option_b_image_url")&&feedback.includes("r.option_a_image_url||r.option_b_image_url"),"Creator feedback must render media grids only when real media exists");
must(accounts.includes("googleoauth2:\"youtube\"")&&accounts.includes("const bioAccounts=")&&accounts.includes("data.connected||[]"),"Social accounts must normalize Google/YouTube aliases and merge flat OAuth + verified bio accounts");
must(accounts.includes("cache:\"no-store\"")&&accounts.includes("await render(d)"),"Social account status must be freshly fetched and rendered after OAuth return");
must(socialApi.includes("WHEN 'google' THEN 'youtube'")&&socialApi.includes("'youtubeoauth'"),"Social status API must include legacy Google/YouTube provider keys");
const temp=path.join(os.tmpdir(),"air-snatcher-media-social-check.mjs");
for(const [file,source] of [["creator-feedback-page",feedback.match(/<script type="module">([\\s\\S]*?)<\\/script>/)?.[1]||""],["social-accounts-page",accounts.match(/<script type="module">([\\s\\S]*?)<\\/script>/)?.[1]||""]]){
 try{if(!source)throw Error("module script missing");fs.writeFileSync(temp,source);execFileSync(process.execPath,["--check",temp],{stdio:"pipe"});}catch(e){fail.push(file+" JavaScript syntax: "+(e.stderr?.toString()||e.message));}
}
try{execFileSync(process.execPath,["--check",path.join(root,"functions/api/creator-feedback/[[route]].js")],{stdio:"pipe"});execFileSync(process.execPath,["--check",path.join(root,"functions/api/social-auth/[[route]].js")],{stdio:"pipe"});execFileSync(process.execPath,["--check",path.join(root,"functions/api/earn/[[route]].js")],{stdio:"pipe"});}catch(e){fail.push("Cloudflare function syntax: "+(e.stderr?.toString()||e.message))}
try{fs.unlinkSync(temp)}catch{}
if(fail.length){console.error("Media/social regression checks failed:\\n- "+fail.join("\\n- "));process.exit(1)}
console.log("Media/social regression checks passed: URL previews, D1 thumbnails, wallet validation, live feedback/voting and normalized account state.");
