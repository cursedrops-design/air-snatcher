import fs from "node:fs";
import path from "node:path";

const root=process.cwd();
const pages=fs.readdirSync(root).filter(name=>name.endsWith(".html"));
const pageSet=new Set(pages);
const failures=[];
let checkedLinks=0;

for(const page of pages){
  const html=fs.readFileSync(path.join(root,page),"utf8");
  const ids=new Set([...html.matchAll(/\\bid=["']([^"']+)["']/gi)].map(m=>m[1]));
  const refs=[...html.matchAll(/\\b(href|src)=["']([^"']+)["']/gi)];
  for(const match of refs){
    const kind=match[1].toLowerCase(),raw=match[2].trim();
    if(!raw||/^(?:https?:|mailto:|tel:|data:|javascript:|blob:|\\\\|#?$)/i.test(raw)||raw.startsWith("//"))continue;
    if(raw.includes("${")||raw.includes("{{"))continue;
    checkedLinks++;
    let pathname="",fragment="";
    if(raw.startsWith("#")){fragment=raw.slice(1);pathname=page;}
    else if(raw.startsWith("/")){const u=new URL(raw,"https://air-snatcher.invalid");pathname=u.pathname.replace(/^\\//,"");fragment=u.hash.slice(1);}
    else {const u=new URL(raw,"https://air-snatcher.invalid/"+page);pathname=u.pathname.replace(/^\\//,"");fragment=u.hash.slice(1);}
    if(pathname===""||pathname==="/")pathname="index.html";
    if(pathname.endsWith(".html")&&!pageSet.has(pathname)){
      failures.push(page+" -> missing page "+raw);
      continue;
    }
    if(kind==="src"||/\\.(?:css|js|mjs|webp|png|jpe?g|svg|ico|woff2?|pdf)(?:$|\\?)/i.test(pathname)){
      const asset=path.join(root,pathname);
      if(!fs.existsSync(asset))failures.push(page+" -> missing asset "+raw);
    }
    if(fragment&&pathname.endsWith(".html")&&pageSet.has(pathname)){
      const targetHtml=pathname===page?html:fs.readFileSync(path.join(root,pathname),"utf8");
      const targetIds=new Set([...targetHtml.matchAll(/\\bid=["']([^"']+)["']/gi)].map(m=>m[1]));
      let decoded=fragment;
      try{decoded=decodeURIComponent(fragment)}catch{}
      if(!targetIds.has(decoded))failures.push(page+" -> missing #"+decoded+" in "+pathname);
    }
  }
}

if(failures.length){
  console.error("AIR SNATCHER local navigation/assets audit failed:");
  for(const failure of failures)console.error(" - "+failure);
  process.exit(1);
}
console.log("AIR SNATCHER local navigation/assets audit passed: "+pages.length+" HTML pages and "+checkedLinks+" local references checked.");
