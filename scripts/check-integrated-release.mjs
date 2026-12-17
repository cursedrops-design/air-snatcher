import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root=process.cwd();
const htmlFiles=fs.readdirSync(root).filter(name=>name.endsWith(".html"));
let checked=0;
for(const file of htmlFiles){
  const html=fs.readFileSync(path.join(root,file),"utf8");
  const re=/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi;
  let match,index=0;
  while((match=re.exec(html))){
    if(!/\\btype\\s*=\\s*["']module["']/i.test(match[1])||/\\bsrc\\s*=/.test(match[1]))continue;
    const temp=path.join(os.tmpdir(),`air-snatcher-${process.pid}-${checked++}.mjs`);
    fs.writeFileSync(temp,match[2]);
    const result=spawnSync(process.execPath,["--check",temp],{encoding:"utf8"});
    fs.rmSync(temp,{force:true});
    if(result.status!==0){
      process.stderr.write(`Module syntax failed: ${file} script ${++index}\\n${result.stderr||result.stdout}`);
      process.exit(1);
    }
    index++;
  }
}
const social=fs.readFileSync("functions/api/social-auth/[[route]].js","utf8");
const rewards=fs.readFileSync("functions/api/rewards/[[route]].js","utf8");
const userRewards=fs.readFileSync("rewards.html","utf8");
const ownerRewards=fs.readFileSync("rewards-admin.html","utf8");
const expected=["YouTube","Facebook","Instagram","Twitch","Mastodon"];
const declared=rewards.match(/const platforms=\\[([^\\]]+)\\]/)?.[1]||"";
for(const platform of expected){
  if(!declared.includes(`"${platform}"`))throw new Error(`Rewards API missing supported platform: ${platform}`);
  if(!ownerRewards.includes(`<option>${platform}</option>`))throw new Error(`Owner task form missing supported platform: ${platform}`);
}
if(!social.includes('JOIN social_oauth_tokens t ON t.account_id=a.id'))throw new Error("Creator account listing must use verified OAuth tokens.");
if(!rewards.includes("JOIN social_oauth_tokens t ON t.account_id=a.id"))throw new Error("Rewards API must read authorised social accounts.");
if(!rewards.includes("AND EXISTS (SELECT 1 FROM social_accounts sa JOIN social_oauth_tokens st"))throw new Error("Task discovery must require a connected OAuth account.");
if(!rewards.includes("Connect your \"+task.platform+\" account"))throw new Error("Task start must reject unconnected platforms.");
if(/<option>X<\\/option>|<option>Reddit<\\/option>/.test(ownerRewards))throw new Error("Retired X/Reddit options must not be offered for new reward tasks.");
if(/DROP\\s+TABLE|DELETE\\s+FROM\\s+users/i.test(rewards))throw new Error("Destructive user-data SQL detected in rewards API.");
for(const file of ["functions/api/[[route]].js","functions/api/social-auth/[[route]].js","functions/api/rewards/[[route]].js"]){
  const result=spawnSync(process.execPath,["--check",file],{encoding:"utf8"});
  if(result.status!==0)throw new Error(`Backend syntax failed: ${file}\\n${result.stderr||result.stdout}`);
}
console.log(`Integrated release checks passed: ${htmlFiles.length} HTML pages scanned, ${checked} module scripts syntax-checked, OAuth/rewards platform consistency verified, no destructive rewards SQL detected.`);
