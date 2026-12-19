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
  for(const image of staticHtml.matchAll(/<img\b([^>]*)>/gi))if(!/\balt\\s*=/.test(image[1]))failures.push(page+" -> image is missing alternative text");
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
if(failures.length){
  console.error("AIR SNATCHER local navigation/assets audit failed:");
  for(const failure of failures)console.error(" - "+failure);
  process.exit(1);
}
console.log("AIR SNATCHER local navigation/assets audit passed: "+pages.length+" HTML pages and "+checkedLinks+" local references checked.");
