import fs from "node:fs";
import path from "node:path";

const root=process.cwd();
const pages=fs.readdirSync(root).filter(name=>name.endsWith(".html"));
const pageSet=new Set(pages);
const failures=[];
let checkedLinks=0;
const idsFrom=html=>new Set([...html.matchAll(/id=(?:"([^"]*)"|'([^']*)')/gi)].map(m=>m[1]??m[2]));

for(const page of pages){
  const html=fs.readFileSync(path.join(root,page),"utf8");
  const staticHtml=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"");
  const allIds=[...staticHtml.matchAll(/\bid=(?:"([^"]*)"|'([^']*)')/gi)].map(m=>m[1]??m[2]);
  const seenIds=new Set(),duplicateIds=new Set();
  for(const id of allIds){if(seenIds.has(id))duplicateIds.add(id);seenIds.add(id);}
  for(const id of duplicateIds)failures.push(page+" -> duplicate id "+id);
  for(const image of html.matchAll(/<img\b([^>]*)>/gi))if(!/\balt\s*=/.test(image[1]))failures.push(page+" -> image is missing alternative text");
  const refs=[...html.matchAll(/(href|src)=(?:"([^"]*)"|'([^']*)')/gi)];
  for(const match of refs){
    const kind=match[1].toLowerCase(),raw=(match[2]??match[3]??"").trim();
    if(!raw||raw.startsWith("http:")||raw.startsWith("https:")||raw.startsWith("mailto:")||raw.startsWith("tel:")||raw.startsWith("data:")||raw.startsWith("javascript:")||raw.startsWith("blob:")||raw.startsWith("//")||raw==="#")continue;
    if(raw.includes("$"+"{")||raw.includes("{{")||raw.includes("encodeURIComponent"))continue;
    checkedLinks++;
    let pathname="",fragment="";
    if(raw.startsWith("#")){fragment=raw.slice(1);pathname=page;}
    else {
      const u=new URL(raw,"https://air-snatcher.invalid/"+page);
      pathname=u.pathname.startsWith("/")?u.pathname.slice(1):u.pathname;
      fragment=u.hash.startsWith("#")?u.hash.slice(1):"";
    }
    if(pathname===""||pathname==="/")pathname="index.html";
    if(pathname.endsWith(".html")&&!pageSet.has(pathname)){
      failures.push(page+" -> missing page "+raw);
      continue;
    }
    const extension=path.extname(pathname.split("?")[0]).toLowerCase();
    if([".css",".js",".mjs",".webp",".png",".jpg",".jpeg",".svg",".ico",".woff",".woff2",".pdf"].includes(extension)){
      if(!fs.existsSync(path.join(root,pathname)))failures.push(page+" -> missing asset "+raw);
    }
    if(fragment&&pathname.endsWith(".html")&&pageSet.has(pathname)){
      const targetHtml=pathname===page?html:fs.readFileSync(path.join(root,pathname),"utf8");
      const targetIds=idsFrom(targetHtml);
      let decoded=fragment;
      try{decoded=decodeURIComponent(fragment)}catch{}
      if(!targetIds.has(decoded)&&!targetHtml.includes(decoded+":"))failures.push(page+" -> missing #"+decoded+" in "+pathname);
    }
  }
}

const dashboard=fs.readFileSync(path.join(root,"dashboard.html"),"utf8");
const apiSource=fs.readFileSync(path.join(root,"functions/_shared/api-router.js"),"utf8");
if(!dashboard.includes('const d=await api("/api/me"),p=d?.user;'))failures.push("dashboard.html -> real Firebase session must load its D1 profile from /api/me");
if(!dashboard.includes('finally{\n  if(!redirecting){revealWorkspace();'))failures.push("dashboard.html -> dashboard bootstrap must reveal the workspace in finally");
if(dashboard.includes('const socialGate=await api("/api/social-auth/status")')||dashboard.includes('const onboarding=await api("/api/rewards/onboarding")'))failures.push("dashboard.html -> obsolete social onboarding gate must not block real user dashboard bootstrap");
if(!apiSource.includes('if(route==="me"&&request.method==="GET"){\n   await ensureUserCompatibilitySchema(db);'))failures.push("API -> /api/me must use the isolated fast identity bootstrap");
if(!apiSource.includes('signal:AbortSignal.timeout(8000)'))failures.push("API -> Firebase ID-token verification must have a bounded network timeout");
if(!apiSource.includes('"rewards/wallet"].includes(route)'))failures.push("API -> authenticated rewards wallet route must be allowlisted");
if(!apiSource.includes('if(route==="rewards/wallet"&&request.method==="GET"){\n   await ensureUserCompatibilitySchema(db);'))failures.push("API -> real D1 wallet balance endpoint must use the isolated fast bootstrap");

if(failures.length){
  console.error("AIR SNATCHER local navigation/assets audit failed:");
  for(const failure of failures)console.error(" - "+failure);
  process.exit(1);
}
console.log("AIR SNATCHER local navigation/assets audit passed: "+pages.length+" HTML pages and "+checkedLinks+" local references checked.");
