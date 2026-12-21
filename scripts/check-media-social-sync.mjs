import fs from "node:fs";
import {execFileSync} from "node:child_process";
import os from "node:os";
import path from "node:path";
const root=process.cwd(),read=p=>fs.readFileSync(path.join(root,p),"utf8"),fail=[];
const must=(v,m)=>{if(!v)fail.push(m)};
const earn=read("earn-center.html"),earnApi=read("functions/api/earn/[[route]].js");
const feedback=read("creator-feedback.html"),feedbackApi=read("functions/api/creator-feedback/[[route]].js");
const accounts=read("connect-accounts.html"),socialApi=read("functions/api/social-auth/[[route]].js");
const login=read("login.html"),dashboard=read("dashboard.html"),rewardsApi=read("functions/api/rewards/[[route]].js"),earnPage=read("earn-center.html"),assistant=read("ai-assistant-widget.js"),shell=read("workspace-shell.js");
must(earn.includes("function youtubeId(value)")&&earn.includes('u.searchParams.get("v")')&&earn.includes('"shorts","embed","live","v"'),"Earn Center YouTube URL parser must support watch, short, Shorts and embed URLs");
must(earn.includes("/api/link-preview")&&earn.includes("hqdefault.jpg")&&earn.includes("mqdefault.jpg"),"Earn Center must fetch server-side oEmbed metadata and provide YouTube thumbnail fallback");
must(earn.includes("data.thumbnail_url=resolveTaskThumbnail({thumbnail_url:mediaPreview.thumbnail_url")&&earnApi.includes("thumbnail_url TEXT NOT NULL DEFAULT ''")&&earnApi.includes("target_url,thumbnail_url,reward_coins"),"Earn Center must send the normalized fetched thumbnail_url and persist it in D1");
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
must(accounts.includes('connectList.addEventListener("click"')&&accounts.includes('button[data-connect-provider],button[data-bio-connect]')&&accounts.includes('button.dispatchEvent(new Event("bio-connect"))'),"Every dynamically-rendered social Connect button must use the shared delegated click handler");
must(accounts.includes('add.dataset.connectProvider=p.provider')&&accounts.includes('action.dataset.bioConnect=p.id'),"OAuth and profile-verification cards must expose stable delegated Connect targets");
must(accounts.includes('add.disabled=atAccountLimit')&&accounts.includes('action.disabled=atAccountLimit')&&!accounts.includes('add.disabled=ownerPaused||providerUnavailable||atAccountLimit'),"Connect buttons may only be disabled by the actual connected-account plan limit, not missing OAuth configuration");
must(accounts.includes('provider==="mastodon"')&&accounts.includes('api("/api/social-auth/start"')&&accounts.includes('showBlueskyForm(card,{provider})'),"YouTube/Mastodon OAuth and Bluesky status modal must be reached by delegated Connect clicks");
must(accounts.includes('action.addEventListener("bio-connect"')&&accounts.includes('formWrap.classList.toggle("hidden")'),"Twitch and Reddit Connect clicks must open their profile ownership form through delegation");
must(accounts.includes("Bluesky OAuth is not configured in this workspace yet")&&socialApi.includes("Bluesky App Password fallback is disabled until the official OAuth + DPoP flow is configured"),"Bluesky must not request an App Password while official OAuth + DPoP is unavailable");
must(socialApi.includes("WHEN 'google' THEN 'youtube'")&&socialApi.includes("'youtubeoauth'"),"Social status API must include legacy Google/YouTube provider keys");
must(login.includes('location.replace("/connect-accounts.html")')&&login.includes('location.replace("/dashboard.html")')&&!login.includes('location.replace("/creator-onboarding.html")'),"Login must route new users to social connect and returning users directly to Dashboard");
must(!dashboard.includes('location.replace("/creator-onboarding.html")')&&!dashboard.includes('const socialGate=await api("/api/social-auth/status")')&&!dashboard.includes('const onboarding=await api("/api/rewards/onboarding")'),"Dashboard bootstrap must not block real users on the retired creator verification/social onboarding gate");
must(rewardsApi.includes('["users","onboarding_completed","INTEGER NOT NULL DEFAULT 0"]')&&rewardsApi.includes('UPDATE users SET onboarding_completed=1')&&!rewardsApi.includes("Complete Creator Verification and wait for Primary Super Admin approval before using Creator Rewards"),"Rewards API must persist onboarding_completed and remove the creator-verification gate");
must(accounts.includes("Skip for now → Go to Dashboard")&&accounts.includes('location.replace("/dashboard.html")')&&!accounts.includes('location.assign("/creator-onboarding.html")'),"First-time connect page must provide a direct dashboard skip and no verification redirect");
must(earn.includes('mountAiCreatorForCurrentUser')&&earn.includes('air-snatcher:ai-task-fill')&&earn.includes('fillTaskFromAi'),"Earn Center must mount the shared AI drawer and accept task autofill events");
must(assistant.includes('earnAiAssistantTrigger')&&assistant.includes('work_category:category')&&assistant.includes('Use in Task Form'),"Shared AI drawer must use Earn Center context and provide task autofill actions");
must(assistant.includes("const parseAiReply=(reply,base)=>")&&!assistant.includes('};{const raw=String(reply||""'),"AI Creator reply parser must not execute a stray block that references an undefined reply variable");
must(shell.includes("ownerInboxBlocked")&&shell.includes("error.status===403||error.status===405")&&shell.includes("refreshNotifications(true)"),"Owner notification polling must stop after 403/405 and only retry on explicit manual refresh");
must(shell.includes("Math.pow(2,Math.min(ownerInboxFailures-1,6))"),"Owner notification transient failures must use exponential backoff");
const temp=path.join(os.tmpdir(),"air-snatcher-media-social-check.mjs");
for(const [file,source] of [["creator-feedback-page",feedback.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1]||""],["social-accounts-page",accounts.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1]||""]]){
 try{if(!source)throw Error("module script missing");fs.writeFileSync(temp,source);execFileSync(process.execPath,["--check",temp],{stdio:"pipe"});}catch(e){fail.push(file+" JavaScript syntax: "+(e.stderr?.toString()||e.message));}
}
try{execFileSync(process.execPath,["--check",path.join(root,"ai-assistant-widget.js")],{stdio:"pipe"});execFileSync(process.execPath,["--check",path.join(root,"workspace-shell.js")],{stdio:"pipe"});execFileSync(process.execPath,["--check",path.join(root,"functions/api/primary-admin/[[route]].js")],{stdio:"pipe"});execFileSync(process.execPath,["--check",path.join(root,"functions/api/admin/[[route]].js")],{stdio:"pipe"});execFileSync(process.execPath,["--check",path.join(root,"functions/api/user/[[route]].js")],{stdio:"pipe"});execFileSync(process.execPath,["--check",path.join(root,"functions/api/creator-feedback/[[route]].js")],{stdio:"pipe"});execFileSync(process.execPath,["--check",path.join(root,"functions/api/social-auth/[[route]].js")],{stdio:"pipe"});execFileSync(process.execPath,["--check",path.join(root,"functions/api/earn/[[route]].js")],{stdio:"pipe"});}catch(e){fail.push("Cloudflare function syntax: "+(e.stderr?.toString()||e.message))}
try{fs.unlinkSync(temp)}catch{}
if(fail.length){console.error("Media/social regression checks failed:\\n- "+fail.join("\\n- "));process.exit(1)}
console.log("Media/social regression checks passed: URL previews, D1 thumbnails, wallet validation, live feedback/voting and normalized account state.");
