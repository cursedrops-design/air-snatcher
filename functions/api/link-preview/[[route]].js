const ALLOWED_HOSTS=new Set(["youtube.com","www.youtube.com","m.youtube.com","youtu.be","www.youtu.be","twitch.tv","www.twitch.tv","reddit.com","www.reddit.com","old.reddit.com","tiktok.com","www.tiktok.com","m.tiktok.com","x.com","www.x.com","twitter.com","www.twitter.com","bsky.app","mastodon.social","fosstodon.org","techhub.social"]);
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"public, max-age=300","X-Content-Type-Options":"nosniff"}});
function safeUrl(value){try{const u=new URL(String(value||""));if(u.protocol!=="https:"||u.username||u.password||u.port&&u.port!=="443"||!ALLOWED_HOSTS.has(u.hostname.toLowerCase()))return null;return u}catch{return null}}
function attr(tag,name){const m=tag.match(new RegExp("(?:^|\\s)"+name+"\\s*=\\s*([\\"'])(.*?)\\1","i"));return m?.[2]||""}
function decode(s){return String(s||"").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).trim()}
function meta(html,key){const tags=html.match(/<meta\b[^>]*>/gi)||[];for(const tag of tags){const prop=(attr(tag,"property")||attr(tag,"name")||attr(tag,"itemprop")).toLowerCase();if(prop===key.toLowerCase()){const value=attr(tag,"content");if(value)return decode(value)}}return ""}
function titleFrom(html){const m=html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);return decode(m?.[1]?.replace(/<[^>]*>/g," ").replace(/\s+/g," "))}
function safeImage(value,base){if(!value)return "";try{const u=new URL(value,base);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port?u.href:""}catch{return ""}}
export async function onRequestPost({request}){try{
 const body=await request.json().catch(()=>null),input=safeUrl(body?.url);if(!input)return json({error:"Paste a public HTTPS link from YouTube, Twitch, Reddit, Bluesky or a supported Mastodon server."},400);
 let current=input,response=null;
 for(let hop=0;hop<4;hop++){
  response=await fetch(current.href,{method:"GET",redirect:"manual",headers:{"User-Agent":"AirSnatcherLinkPreview/1.0 (+https://air-snatcher.pages.dev)","Accept":"text/html,application/xhtml+xml;q=0.9"},signal:AbortSignal.timeout(8000)});
  if([301,302,303,307,308].includes(response.status)){const location=response.headers.get("Location");if(!location)return json({error:"This link redirects but did not provide a safe destination."},422);const next=safeUrl(new URL(location,current).href);if(!next)return json({error:"This link redirects outside supported public platforms."},422);current=next;continue}
  break;
 }
 if(!response?.ok)return json({error:response?.status===404?"This public post or profile could not be found.":"The platform did not allow a public preview for this link."},422);
 const type=(response.headers.get("Content-Type")||"").toLowerCase();if(!type.includes("text/html")&&!type.includes("application/xhtml+xml"))return json({error:"This link does not return a public web page preview."},422);
 const length=Number(response.headers.get("Content-Length")||0);if(length>1500000)return json({error:"This page is too large to preview safely."},413);
 const html=(await response.text()).slice(0,1500000),finalUrl=current.href,ogTitle=meta(html,"og:title")||meta(html,"twitter:title")||titleFrom(html),description=meta(html,"og:description")||meta(html,"description")||meta(html,"twitter:description"),site=meta(html,"og:site_name")||current.hostname.replace(/^www\./,""),rawImage=meta(html,"og:image")||meta(html,"og:image:url")||meta(html,"twitter:image")||meta(html,"twitter:image:src"),image=safeImage(rawImage,finalUrl);
 const canonicalTag=(html.match(/<link\b[^>]*rel=["'][^"']*canonical[^"']*["'][^>]*>/i)||[])[0]||"",canonical=attr(canonicalTag,"href"),safeCanonical=canonical?safeUrl(new URL(canonical,finalUrl).href)?.href:finalUrl;
 return json({success:true,url:safeCanonical||finalUrl,title:ogTitle.slice(0,240),description:description.slice(0,500),site_name:site.slice(0,80),image_url:image,platform:current.hostname,preview_available:!!(ogTitle||image||description)});
 }catch(error){return json({error:error?.name==="TimeoutError"?"The platform took too long to respond. Try again later.":"Could not create a safe preview for this link."},502)}}
