import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
const source=(await import("node:fs")).readFileSync("functions/api/ai-assistant/[[route]].js","utf8");
const widgetSource=(await import("node:fs")).readFileSync("ai-assistant-widget.js","utf8");
const {onRequest}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
class Statement{constructor(db,sql,args=[]){this.db=db;this.sql=sql;this.args=args}bind(...args){return new Statement(this.db,this.sql,args)}run(){const r=this.db.prepare(this.sql).run(...this.args);return {meta:{changes:Number(r.changes||0)}}}first(){return this.db.prepare(this.sql).get(...this.args)||null}}
class D1{constructor(){this.sqlite=new DatabaseSync(":memory:");this.sqlite.exec("CREATE TABLE users(id TEXT PRIMARY KEY,role TEXT,status TEXT);INSERT INTO users VALUES ('user-1','USER','ACTIVE'),('owner-1','USER','ACTIVE');CREATE TABLE primary_admins(user_id TEXT PRIMARY KEY,status TEXT);INSERT INTO primary_admins VALUES ('owner-1','ACTIVE');CREATE TABLE staff_role_assignments(user_id TEXT PRIMARY KEY,role TEXT,status TEXT);")}prepare(sql){return new Statement(this.sqlite,sql)}}
const db=new D1(),project="gemini-test",user={id:"user-1",email:"creator@example.test"},owner={id:"owner-1",email:"owner@example.test"};
const makeToken=id=>"h."+Buffer.from(JSON.stringify({aud:project,iss:"https://securetoken.google.com/"+project,sub:id})).toString("base64url")+".s",token=makeToken(user.id),ownerToken=makeToken(owner.id);let activeIdentity=user;
const originalFetch=globalThis.fetch;let providerMode="success",workerMode="success",providerCalls=0,workerCalls=0,lastWorkerRequest=null,lastGeminiRequest=null,lastImageRequest=null;
globalThis.fetch=async(url,options={})=>{
 if(String(url).includes("identitytoolkit.googleapis.com"))return new Response(JSON.stringify({users:[{localId:activeIdentity.id,email:activeIdentity.email,emailVerified:true}]}),{status:200});
 if(String(url).includes("generativelanguage.googleapis.com")){
  providerCalls++;lastGeminiRequest={url:String(url),headers:options.headers||{},body:JSON.parse(options.body||"{}")};
  if(providerMode==="quota")return new Response(JSON.stringify({error:{message:"RESOURCE_EXHAUSTED quota exceeded"}}),{status:429});
  if(providerMode==="image")return new Response(JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify({intent:"image",reply_text:"Teen thumbnail options bana raha hoon.",image_prompt:"",image_options:[{title:"Option 1",style:"Mystery",prompt:"A tense masked jewel thief studies a glowing security map inside a rain-soaked modern vault, moody cinematic close-up, sharp reflections and dramatic shadows, no text, no letters, no watermark, no logos",hook_text:"NEVER CAUGHT!"},{title:"Option 2",style:"Chase",prompt:"A lone motorcycle rider speeds along a neon-lit coastal road at night, wet asphalt reflections, dynamic low camera angle and cinematic motion, no text, no letters, no watermark, no logos",hook_text:"THE BIG CHASE"},{title:"Option 3",style:"Story",prompt:"A mysterious figure stands before a huge illuminated city skyline at dusk, suspenseful atmosphere, wide establishing shot and rich realistic detail, no text, no letters, no watermark, no logos",hook_text:"WHAT HAPPENED?"}]})}]}}],usageMetadata:{totalTokenCount:64}}),{status:200});
  if(lastGeminiRequest.body.generationConfig?.responseMimeType==="application/json")return new Response(JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify({intent:"text",reply_text:"Haan, bilkul! Main Hinglish mein step-by-step help karta hoon.",image_prompt:"",image_options:[]})}]}}],usageMetadata:{totalTokenCount:58}}),{status:200});
  return new Response(JSON.stringify({candidates:[{content:{parts:[{text:"Hey! Main yahan hoon aur help karne ke liye ready hoon. Aap batao, kya chal raha hai?"}]}}],usageMetadata:{totalTokenCount:24}}),{status:200});
 }
 if(String(url).includes("image.pollinations.ai/prompt/")){
  lastImageRequest={url:String(url),headers:options.headers||{}};
  return new Response(new Uint8Array([137,80,78,71,13,10,26,10]),{status:200,headers:{"Content-Type":"image/png"}});
 }
 if(String(url).includes("gen.pollinations.ai"))throw Error("Paid/credit-based Pollinations endpoint must never be called in strict zero-cost mode.");
 return originalFetch(url,options);
};
const baseEnv={AIR_SNATCHER_DB:db,AI:{run:async(model,args)=>{workerCalls++;lastWorkerRequest={model,args};if(model==="@cf/meta/llama-3.1-8b-instruct"){if(workerMode==="quota")throw Object.assign(Error("Workers AI quota exhausted"),{status:429});if(workerMode==="unavailable")throw Error("Workers AI unavailable");return{response:"Haan, bilkul! Main Hinglish mein step-by-step help karta hoon."}}return{image:Buffer.from("mock-image").toString("base64")}}},WORKERS_AI_FREE_PLAN_CONFIRMED:"true",FIREBASE_PROJECT_ID:project,FIREBASE_API_KEY:"firebase-test",GEMINI_API_KEY:"gemini-test-secret",GEMINI_FREE_TIER_CONFIRMED:"true"};
async function call(env,body={messages:[{role:"user",content:"kya karna he"}],page_context:{page:"Earn Center",section:"Create a task",content_mode:"marketplace",platform:"YouTube"}},authToken=token,identity=user){
 activeIdentity=identity;
 const req=new Request("https://air-snatcher.test/api/ai-assistant/chat",{method:"POST",headers:{Authorization:"Bearer "+authToken,"Content-Type":"application/json"},body:JSON.stringify(body)});
 const res=await onRequest({request:req,env});return {status:res.status,data:await res.json()};
}
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;console.log("PASS "+m)};
try{
 let r=await call({...baseEnv,GEMINI_API_KEY:undefined});
 ok(r.status===200&&/Haan, bilkul/.test(r.data.reply),"Cloudflare Workers AI answers without requiring a Gemini API key");
 ok(r.data.engine.includes("Cloudflare Workers AI")&&lastWorkerRequest.model==="@cf/meta/llama-3.1-8b-instruct","Cloudflare Llama 3.1 8B is the primary free text engine");
 r=await call({...baseEnv,GEMINI_FREE_TIER_CONFIRMED:"false"});
 ok(r.status===200&&providerCalls===0,"Gemini remains unused when Workers AI succeeds, even if Gemini free tier is not enabled");
 ok(lastWorkerRequest.args.messages.some(m=>m.role==="system"&&m.content.includes("Section: Create a task")&&m.content.includes("Hinglish")),"Workers AI receives workspace context and Hinglish language instructions");
 ok(lastWorkerRequest.args.messages.some(m=>m.role==="user"&&m.content==="kya karna he"),"latest user message is included in the Workers AI messages array");
 ok(db.sqlite.prepare("SELECT neurons FROM ai_assistant_daily_usage").get().neurons===3600,"Workers AI usage is reserved against the daily free-neuron safety cap");
 workerMode="unavailable";
 r=await call(baseEnv);
 ok(r.status===200&&r.data.engine.includes("Gemini AI"),"verified-free Gemini is used only as a fallback when Workers AI is unavailable");
 ok(providerCalls===1&&lastGeminiRequest.url.includes("models/gemini-3.5-flash-lite:generateContent"),"Gemini fallback calls the configured Gemini 3.5 Flash-Lite model");
 ok(lastGeminiRequest.headers["x-goog-api-key"]==="gemini-test-secret"&&!lastGeminiRequest.url.includes("gemini-test-secret")&&!JSON.stringify(r.data).includes("gemini-test-secret"),"Gemini API key stays server-side and is never exposed");
 providerMode="image";workerMode="unavailable";
 r=await call(baseEnv,{messages:[{role:"user",content:"concept he ek robber jo kabhi nahi pakda gaya iska image genrate karo yotube k liye thumbnail"}],page_context:{page:"AI Creator",content_mode:"thumbnail",platform:"YouTube"}});
 ok(r.status===200&&Array.isArray(r.data.images)&&r.data.images.length===3,"Hinglish/typo thumbnail request returns exactly three image options");
 ok(r.data.image_engine==="Cloudflare FLUX Schnell (Workers AI Free)","zero-watermark Cloudflare FLUX free route is reported");
 ok(lastGeminiRequest.body.contents.some(c=>c.parts?.some(p=>String(p.text).includes("USER TOPIC / REQUEST:")&&String(p.text).includes("GENERATED POST CAPTION")&&String(p.text).includes("SELECTED PLATFORM: YouTube"))),"visual prompt expansion receives the original topic, generated caption and selected social platform");
 ok(lastGeminiRequest.body.systemInstruction.parts[0].text.includes("Caption alignment is mandatory")&&lastGeminiRequest.body.systemInstruction.parts[0].text.includes("copyright-safe"),"visual LLM is instructed to align the image with the caption and transform copyrighted references safely");
 ok(r.data.images.every(x=>x.prompt.length>100&&/no text.*no letters.*no watermark.*no logos/i.test(x.prompt)),"expanded visual prompts are detailed and explicitly exclude text, watermarks and logos");
 ok(r.data.images.every(x=>x.prompt.includes("no text")&&x.hook_text.length>0),"all three image concepts prohibit generated text and include hook overlays");
 ok(widgetSource.includes("canvas.width=1920")&&widgetSource.includes("canvas.height=1080")&&widgetSource.includes("as-ai-options")&&widgetSource.includes("Show hook text")&&widgetSource.includes("Download HD PNG"),"frontend renders three 1920x1080 thumbnail cards with hook overlay toggle and HD download");
 ok(!source.includes("gen.pollinations.ai")&&!source.includes("POLLINATIONS_API_KEY"),"backend never calls authenticated Pollinations credits or exposes its API key");
 workerMode="quota";providerMode="success";
 db.sqlite.prepare("UPDATE ai_assistant_daily_usage SET neurons=0").run();
 db.sqlite.prepare("UPDATE ai_assistant_user_usage SET requests=0").run();
 const workersBeforeQuota=workerCalls,geminiBeforeQuota=providerCalls;
 r=await call(baseEnv);
 ok(r.status===200&&r.data.engine.includes("Gemini AI"),"Workers AI 429 falls back to verified-free Gemini instead of stopping the whole AI assistant");
 ok(Boolean(db.sqlite.prepare("SELECT paused_until FROM ai_assistant_provider_pauses WHERE day_utc=? AND provider='workers'").get(new Date().toISOString().slice(0,10))),"Workers AI quota exhaustion is persisted as a provider-specific pause while Gemini serves the request");
 const workersAfterPause=workerCalls;
 db.sqlite.prepare("UPDATE ai_assistant_user_usage SET requests=0").run();
 r=await call(baseEnv);
 ok(r.status===200&&workerCalls===workersAfterPause&&r.data.engine.includes("Gemini AI"),"paused Workers AI is not called again before its UTC reset while Gemini remains available");
 db.sqlite.prepare("UPDATE ai_assistant_user_usage SET requests=0").run();
 providerMode="quota";workerMode="unavailable";
 r=await call(baseEnv);
 ok(r.status===503&&Boolean(db.sqlite.prepare("SELECT paused_until FROM ai_assistant_provider_pauses WHERE day_utc=? AND provider='gemini'").get(new Date().toISOString().slice(0,10))),"Gemini quota exhaustion is stored as a Gemini-only pause");
 const callsBefore=providerCalls;
 db.sqlite.prepare("DELETE FROM ai_assistant_provider_pauses WHERE provider='workers'").run();
 workerMode="success";
 r=await call(baseEnv);
 ok(r.status===200&&r.data.engine.includes("Cloudflare Workers AI")&&providerCalls===callsBefore,"Gemini pause does not block the still-available Workers AI provider");
 db.sqlite.prepare("DELETE FROM ai_assistant_user_provider_usage").run();
 db.sqlite.prepare("DELETE FROM ai_assistant_user_heavy_usage").run();
 db.sqlite.prepare("DELETE FROM ai_assistant_user_minute_usage").run();
 db.sqlite.prepare("DELETE FROM ai_assistant_provider_pauses").run();
 db.sqlite.prepare("UPDATE ai_assistant_daily_usage SET requests=0,neurons=0,paused_until=NULL,pause_reason=''").run();
 db.sqlite.prepare("UPDATE ai_assistant_user_usage SET requests=0").run();
 workerMode="unavailable";providerMode="success";
 const casualBody={messages:[{role:"user",content:"hello"}],page_context:{page:"AI Creator",content_mode:"social",platform:"YouTube"}};
 r=await call(baseEnv,casualBody);
 ok(r.status===200&&lastWorkerRequest.args.messages.some(m=>m.role==="system"&&m.content.includes("CONVERSATIONAL CHAT MODE")&&!m.content.includes("STRICT PUBLISHABLE POST MODE")),"casual greetings stay conversational even when the workspace is in social mode");
 r=await call(baseEnv,{messages:[{role:"user",content:"क्या कर रहे हो?"}],page_context:{page:"AI Creator",content_mode:"thumbnail",platform:"YouTube"}});
 ok(r.status===200&&r.data.intent==="text"&&!r.data.images,"Hindi conversational questions do not trigger thumbnail generation even inside thumbnail mode");
 for(let i=0;i<25;i++){r=await call(baseEnv);ok(r.status===200&&r.data.engine.includes("Gemini AI"),"casual conversation is not blocked by heavy-generation daily or minute limits ("+(i+1)+"/25)");}
 const day=new Date().toISOString().slice(0,10);
 ok(Number(db.sqlite.prepare("SELECT requests FROM ai_assistant_user_heavy_usage WHERE day_utc=? AND user_id=?").get(day,user.id)?.requests||0)===0,"casual chat does not consume the heavy-generation allowance");
 db.sqlite.prepare("INSERT OR REPLACE INTO ai_assistant_user_heavy_usage(day_utc,user_id,requests) VALUES (?,?,50)").run(day,user.id);
 const heavyBody={messages:[{role:"user",content:"Write a social media post about creator marketing"}],page_context:{page:"AI Creator",content_mode:"marketplace",platform:"YouTube"}};
 r=await call(baseEnv,heavyBody);
 ok(r.status===429&&r.data.daily_limit===50,"regular users are capped at 50 heavy generations per UTC day");
 db.sqlite.prepare("UPDATE ai_assistant_user_heavy_usage SET requests=49 WHERE day_utc=? AND user_id=?").run(day,user.id);
 r=await call(baseEnv,heavyBody);
 ok(r.status===200&&r.data.usage.heavy_generations_today===50,"the fiftieth heavy generation succeeds and is counted exactly once");
 db.sqlite.prepare("UPDATE ai_assistant_user_heavy_usage SET requests=50 WHERE day_utc=? AND user_id=?").run(day,user.id);
 workerMode="success";
 r=await call(baseEnv,heavyBody,ownerToken,owner);
 ok(r.status===200&&r.data.usage.owner_unlimited===true&&r.data.usage.heavy_generation_limit===null,"Primary Owner bypasses daily heavy-generation and user-minute caps");
 console.log("AI Assistant free-provider tests passed: "+checks+" assertions.");
}catch(e){console.error(e);process.exitCode=1}
finally{globalThis.fetch=originalFetch;db.sqlite.close()}
