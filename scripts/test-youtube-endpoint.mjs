import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const source=fs.readFileSync("functions/_shared/api-router.js","utf8");
const temp=path.join(os.tmpdir(),"air-snatcher-api-"+process.pid+".mjs");
fs.writeFileSync(temp,source);
const {onRequest}=await import(pathToFileURL(temp).href);
const originalFetch=globalThis.fetch;
const check=(condition,message)=>{if(!condition)throw new Error(message);console.log("PASS "+message)};
const request=url=>new Request("https://air-snatcher.pages.dev/api/youtube/latest?url="+encodeURIComponent(url));
const call=async(url)=>onRequest({request:request(url),env:{}});
try{
 let calls=[];
 globalThis.fetch=async(url,options)=>{calls.push({url:String(url),options});return new Response('<feed><entry><title>Latest &amp; Video</title><yt:videoId>AbCdEf12345</yt:videoId><published>2026-12-18T12:00:00Z</published></entry></feed>',{status:200,headers:{"Content-Type":"application/atom+xml"}})};
 let response=await call("https://www.youtube.com/channel/UC"+"a".repeat(22));
 let body=await response.json();
 check(response.status===200&&body.video?.url==="https://www.youtube.com/watch?v=AbCdEf12345"&&body.video.title==="Latest & Video","Valid YouTube channel ID returns the latest public video");
 check(calls.length===1&&calls[0].url.includes("/feeds/videos.xml?channel_id="),"Channel-ID lookup contacts only the official YouTube feed");

 for(const url of [
  "https://evil.example/@creator",
  "https://user:pass@www.youtube.com/@creator",
  "http://www.youtube.com/@creator",
  "https://www.youtube.com/@creator?next=https://evil.example",
  "https://www.youtube.com/redirect?q=channel",
  "https://www.youtube.com/watch?v=AbCdEf12345"
 ]){
  calls=[];response=await call(url);
  check(response.status===400&&calls.length===0,"Rejects unsafe or non-canonical channel URL: "+url);
 }
 calls=[];
 globalThis.fetch=async(url,options)=>{calls.push({url:String(url),options});return new Response("",{status:302,headers:{Location:"https://evil.example/"}})};
 response=await call("https://www.youtube.com/@creator");
 check(response.status===502&&calls.length===1&&calls[0].options.redirect==="manual","Rejects YouTube channel redirects without following external Location");

 globalThis.fetch=async()=>{throw new Error("simulated timeout")};
 response=await call("https://www.youtube.com/@creator");
 check(response.status===504,"Returns a bounded timeout response for channel lookup failures");

 globalThis.fetch=async()=>new Response("x".repeat(3000001),{status:200});
 response=await call("https://www.youtube.com/@creator");
 check(response.status===502,"Rejects oversized YouTube channel HTML responses");
}finally{
 globalThis.fetch=originalFetch;
 fs.rmSync(temp,{force:true});
}
console.log("AIR SNATCHER YouTube endpoint security tests passed.");
