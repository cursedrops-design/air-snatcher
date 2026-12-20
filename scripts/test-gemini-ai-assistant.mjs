import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
const source=(await import("node:fs")).readFileSync("functions/api/ai-assistant/[[route]].js","utf8");
const widgetSource=(await import("node:fs")).readFileSync("ai-assistant-widget.js","utf8");
const {onRequest}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
class Statement{constructor(db,sql,args=[]){this.db=db;this.sql=sql;this.args=args}bind(...args){return new Statement(this.db,this.sql,args)}run(){const r=this.db.prepare(this.sql).run(...this.args);return {meta:{changes:Number(r.changes||0)}}}first(){return this.db.prepare(this.sql).get(...this.args)||null}}
class D1{constructor(){this.sqlite=new DatabaseSync(":memory:");this.sqlite.exec("CREATE TABLE users(id TEXT PRIMARY KEY,role TEXT,status TEXT);INSERT INTO users VALUES ('user-1','USER','ACTIVE')")}prepare(sql){return new Statement(this.sqlite,sql)}}
const db=new D1(),project="gemini-test",user={id:"user-1",email:"creator@example.test"};
const payload=Buffer.from(JSON.stringify({aud:project,iss:"https://securetoken.google.com/"+project,sub:user.id})).toString("base64url"),token="h."+payload+".s";
const originalFetch=globalThis.fetch;let providerMode="success",providerCalls=0,lastGeminiRequest=null,lastImageRequest=null;
globalThis.fetch=async(url,options={})=>{
 if(String(url).includes("identitytoolkit.googleapis.com"))return new Response(JSON.stringify({users:[{localId:user.id,email:user.email,emailVerified:true}]}),{status:200});
 if(String(url).includes("generativelanguage.googleapis.com")){
  providerCalls++;lastGeminiRequest={url:String(url),headers:options.headers||{},body:JSON.parse(options.body||"{}")};
  if(providerMode==="quota")return new Response(JSON.stringify({error:{message:"RESOURCE_EXHAUSTED quota exceeded"}}),{status:429});
  if(providerMode==="image")return new Response(JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify({intent:"image",reply_text:"Thumbnail generate kar raha hoon.",image_prompt:"Cinematic 16:9 mysterious robber YouTube thumbnail, dramatic lighting, no text."})}]}}],usageMetadata:{totalTokenCount:64}}),{status:200});
  return new Response(JSON.stringify({candidates:[{content:{parts:[{text:"Haan, bilkul! Main Hinglish mein step-by-step help karta hoon."}]}}],usageMetadata:{totalTokenCount:58}}),{status:200});
 }
 if(String(url).includes("image.pollinations.ai/prompt/")){
  lastImageRequest={url:String(url),headers:options.headers||{}};
  return new Response(new Uint8Array([137,80,78,71,13,10,26,10]),{status:200,headers:{"Content-Type":"image/png"}});
 }
 if(String(url).includes("gen.pollinations.ai"))throw Error("Paid/credit-based Pollinations endpoint must never be called in strict zero-cost mode.");
 return originalFetch(url,options);
};
const baseEnv={AIR_SNATCHER_DB:db,FIREBASE_PROJECT_ID:project,FIREBASE_API_KEY:"firebase-test",GEMINI_API_KEY:"gemini-test-secret",GEMINI_FREE_TIER_CONFIRMED:"true"};
async function call(env,body={messages:[{role:"user",content:"kya karna he"}],page_context:{page:"Earn Center",section:"Create a task",content_mode:"marketplace",platform:"YouTube"}}){
 const req=new Request("https://air-snatcher.test/api/ai-assistant/chat",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)});
 const res=await onRequest({request:req,env});return {status:res.status,data:await res.json()};
}
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;console.log("PASS "+m)};
try{
 let r=await call({...baseEnv,GEMINI_API_KEY:undefined});
 ok(r.status===503&&/fresh deployment/i.test(r.data.error),"missing Gemini key returns clear Cloudflare fresh-deployment guidance");
 r=await call({...baseEnv,GEMINI_FREE_TIER_CONFIRMED:"false"});
 ok(r.status===503&&/free-tier/i.test(r.data.error),"Gemini requests remain blocked until free-tier use is explicitly confirmed");
 r=await call(baseEnv,{messages:[{role:"user",content:"kya karna he"}],page_context:{page:"Earn Center",section:"Create a task",content_mode:"marketplace",platform:"YouTube"}});
 ok(r.status===200&&/Haan, bilkul/.test(r.data.reply),"Gemini reply is returned to the client");
 ok(providerCalls===1&&lastGeminiRequest.url.includes("models/gemini-2.5-flash:generateContent"),"backend calls Gemini 2.5 Flash directly");
 ok(lastGeminiRequest.headers["x-goog-api-key"]==="gemini-test-secret"&&!lastGeminiRequest.url.includes("gemini-test-secret")&&!JSON.stringify(r.data).includes("gemini-test-secret"),"Gemini API key is sent in a server-side header and never exposed in the URL or response");
 const system=lastGeminiRequest.body.systemInstruction.parts.map(p=>p.text).join(" ");
 ok(system.includes("Section: Create a task")&&system.includes("marketplace")&&system.includes("YouTube")&&/Hinglish/.test(system),"Gemini receives selected section, creation mode, platform and Hinglish language instructions");
 ok(lastGeminiRequest.body.contents[0].parts[0].text==="kya karna he","latest user message is included in Gemini contents");
 ok(db.sqlite.prepare("SELECT neurons FROM ai_assistant_daily_usage").get().neurons===58,"Gemini token usage is tracked against the daily safety cap");
 providerMode="image";
 r=await call(baseEnv,{messages:[{role:"user",content:"concept he ek robber jo kabhi nahi pakda gaya iska image genrate karo yotube k liye thumbnail"}],page_context:{page:"AI Creator",content_mode:"thumbnail",platform:"YouTube"}});
 ok(r.status===200&&r.data.image?.startsWith("data:image/png;base64,"),"Hinglish/typo thumbnail request returns an actual image payload");
 ok(r.data.image_engine==="Pollinations Free (no API key)","strict zero-cost Pollinations route is reported");
 ok(lastImageRequest.url.includes("width=768&height=432")&&lastImageRequest.url.includes("nologo=true"),"free Pollinations endpoint requests a 16:9 image without logo");
 ok(widgetSource.includes("canvas.width=1920")&&widgetSource.includes("canvas.height=1080")&&widgetSource.includes("imageSmoothingQuality=\"high\"")&&widgetSource.includes("Download Full HD Thumbnail"),"frontend exports a 1920x1080 PNG thumbnail using high-quality browser upscaling");
 ok(!("Authorization" in lastImageRequest.headers)&&!lastImageRequest.url.includes("POLLINATIONS_API_KEY"),"strict zero-cost Pollinations request sends no API key or paid-credit authorization");
 providerMode="quota";
 r=await call(baseEnv);
 ok(r.status===429&&r.data.paused===true,"Gemini quota response pauses requests until the next UTC reset");
 const callsBefore=providerCalls;
 r=await call(baseEnv);
 ok(r.status===429&&providerCalls===callsBefore,"paused Gemini quota does not call the provider again");
 console.log("Gemini AI Assistant tests passed: "+checks+" assertions.");
}catch(e){console.error(e);process.exitCode=1}
finally{globalThis.fetch=originalFetch;db.sqlite.close()}
