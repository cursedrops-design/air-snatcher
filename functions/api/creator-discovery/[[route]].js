const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const clean=(v,n=160)=>String(v??"").trim().replace(/[\u0000-\u001f\u007f]/g," ").slice(0,n);
async function requireOwner(request,env){
 const auth=request.headers.get("Authorization")||"";
 if(!auth.startsWith("Bearer "))throw Object.assign(new Error("Sign in as Primary Super Admin."),{status:401});
 if(!env.FIREBASE_API_KEY||!env.FIREBASE_PROJECT_ID)throw Object.assign(new Error("Firebase authentication is not configured."),{status:503});
 const response=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key="+encodeURIComponent(env.FIREBASE_API_KEY),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken:auth.slice(7)})});
 const data=await response.json().catch(()=>({})),u=data.users?.[0];
 if(!response.ok||!u?.localId||u.disabled)throw Object.assign(new Error("Your sign-in session is invalid. Sign in again."),{status:401});
 try{const parts=auth.slice(7).split(".");if(parts.length!==3)throw 0;const p=JSON.parse(atob(parts[1].replace(/-/g,"+").replace(/_/g,"/")));if(p.aud!==env.FIREBASE_PROJECT_ID||p.iss!=="https://securetoken.google.com/"+env.FIREBASE_PROJECT_ID||p.sub!==u.localId)throw 0;}catch{throw Object.assign(new Error("Your sign-in session is invalid. Sign in again."),{status:401});}
 const owner=await env.AIR_SNATCHER_DB.prepare("SELECT user_id FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(u.localId).first();
 if(!owner)throw Object.assign(new Error("Primary Super Admin access is required."),{status:403});
 return u.localId;
}
async function digest(value){const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");}
export async function onRequest({request,env}){
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":new URL(request.url).origin,"Access-Control-Allow-Methods":"GET,OPTIONS","Access-Control-Allow-Headers":"Authorization,Content-Type"}});
 if(request.method!=="GET")return json({error:"Method not allowed."},405);
 if(!env.AIR_SNATCHER_DB)return json({error:"Cloudflare D1 binding AIR_SNATCHER_DB is not configured."},503);
 try{
  const ownerId=await requireOwner(request,env),url=new URL(request.url),route=url.pathname.replace(/^\/api\/creator-discovery\/?/,"");
  if(route!=="search")return json({error:"Creator discovery route not found."},404);
  if(!env.YOUTUBE_DATA_API_KEY)return json({error:"YouTube Data API key is not configured in the Production Pages environment."},503);
  const q=clean(url.searchParams.get("q"),100),region=clean(url.searchParams.get("regionCode"),2).toUpperCase(),language=clean(url.searchParams.get("relevanceLanguage"),2).toLowerCase();
  if(q.length<2)return json({error:"Enter a creator niche, topic or keyword (at least 2 characters)."},400);
  if(region&&!/^[A-Z]{2}$/.test(region))return json({error:"Use a two-letter country code, such as IN, US, GB or BR."},400);
  if(language&&!/^[a-z]{2}$/.test(language))return json({error:"Use a two-letter language code, such as en, hi, es or pt."},400);
  await env.AIR_SNATCHER_DB.prepare("CREATE TABLE IF NOT EXISTS creator_discovery_cache (cache_key TEXT PRIMARY KEY,response_json TEXT NOT NULL,expires_at INTEGER NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await env.AIR_SNATCHER_DB.prepare("CREATE TABLE IF NOT EXISTS creator_discovery_usage (id INTEGER PRIMARY KEY AUTOINCREMENT,owner_id TEXT NOT NULL,created_at INTEGER NOT NULL)").run();
  const cacheKey=await digest([q.toLowerCase(),region,language].join("|")),now=Math.floor(Date.now()/1000);
  const cached=await env.AIR_SNATCHER_DB.prepare("SELECT response_json FROM creator_discovery_cache WHERE cache_key=? AND expires_at>?").bind(cacheKey,now).first();
  if(cached){try{return json({...JSON.parse(cached.response_json),cached:true})}catch{}}
  const recent=await env.AIR_SNATCHER_DB.prepare("SELECT COUNT(*) AS n FROM creator_discovery_usage WHERE owner_id=? AND created_at>?").bind(ownerId,now-3600).first();
  if(Number(recent?.n||0)>=10)return json({error:"Search safety limit reached: up to 10 uncached YouTube searches per hour. Reuse a recent search or try later."},429);
  const daily=await env.AIR_SNATCHER_DB.prepare("SELECT COUNT(*) AS n FROM creator_discovery_usage WHERE owner_id=? AND created_at>?").bind(ownerId,now-86400).first();
  if(Number(daily?.n||0)>=80)return json({error:"Daily discovery limit reached. YouTube channel search uses a substantial API quota; try again after the daily quota reset."},429);
  await env.AIR_SNATCHER_DB.prepare("INSERT INTO creator_discovery_usage(owner_id,created_at) VALUES(?,?)").bind(ownerId,now).run();
  const params=new URLSearchParams({part:"snippet",type:"channel",q,maxResults:"25",order:"relevance",key:env.YOUTUBE_DATA_API_KEY});
  if(region)params.set("regionCode",region);if(language)params.set("relevanceLanguage",language);
  const searchResponse=await fetch("https://www.googleapis.com/youtube/v3/search?"+params.toString());
  const searchData=await searchResponse.json().catch(()=>({}));
  if(!searchResponse.ok){const reason=searchData?.error?.errors?.[0]?.reason||"";const message=reason==="quotaExceeded"?"YouTube API daily quota is exhausted. Try after quota reset.":reason==="keyInvalid"?"The configured YouTube API key is invalid. Check the Cloudflare Secret and Google API restriction.":reason==="accessNotConfigured"?"YouTube Data API v3 is not enabled for the Google Cloud project.": "YouTube creator search could not be completed.";return json({error:message,provider_status:searchResponse.status,provider_reason:reason||undefined},searchResponse.status===429?429:502)}
  const ids=(searchData.items||[]).map(x=>x.id?.channelId).filter(Boolean).slice(0,25);
  let channels=[];
  if(ids.length){
   const detailParams=new URLSearchParams({part:"snippet,statistics",id:ids.join(","),key:env.YOUTUBE_DATA_API_KEY});
   const detailResponse=await fetch("https://www.googleapis.com/youtube/v3/channels?"+detailParams.toString()),detailData=await detailResponse.json().catch(()=>({}));
   if(!detailResponse.ok)return json({error:"YouTube found channels, but public channel details could not be loaded.",provider_status:detailResponse.status},502);
   channels=(detailData.items||[]).map(c=>({channel_id:c.id,title:clean(c.snippet?.title,120),description:clean(c.snippet?.description,500),country:clean(c.snippet?.country,2),published_at:c.snippet?.publishedAt||"",custom_url:clean(c.snippet?.customUrl,100),thumbnail:c.snippet?.thumbnails?.medium?.url||c.snippet?.thumbnails?.default?.url||"",channel_url:"https://www.youtube.com/channel/"+encodeURIComponent(c.id),subscriber_count:c.statistics?.hiddenSubscriberCount?null:Number(c.statistics?.subscriberCount||0),video_count:Number(c.statistics?.videoCount||0),view_count:Number(c.statistics?.viewCount||0),subscriber_count_hidden:!!c.statistics?.hiddenSubscriberCount}));
  }
  const result={success:true,source:"YouTube Data API v3",query:q,region:region||null,language:language||null,results:channels,returned:channels.length,cached:false,notice:"Public channel metadata only. Subscriber counts may be hidden. No email addresses are collected and no messages are sent."};
  await env.AIR_SNATCHER_DB.prepare("INSERT INTO creator_discovery_cache(cache_key,response_json,expires_at) VALUES(?,?,?) ON CONFLICT(cache_key) DO UPDATE SET response_json=excluded.response_json,expires_at=excluded.expires_at,created_at=CURRENT_TIMESTAMP").bind(cacheKey,JSON.stringify(result),now+1800).run();
  return json(result);
 }catch(error){const status=Number.isInteger(error.status)?error.status:500;return json({error:status===500?"Creator discovery request failed.":error.message},status)}
}
