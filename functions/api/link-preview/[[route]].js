const ALLOWED_HOSTS=new Set(["youtube.com","www.youtube.com","m.youtube.com","youtu.be","www.youtu.be","redd.it","twitch.tv","www.twitch.tv","reddit.com","www.reddit.com","old.reddit.com","tiktok.com","www.tiktok.com","m.tiktok.com","vm.tiktok.com","vt.tiktok.com","x.com","www.x.com","twitter.com","www.twitter.com","bsky.app","mastodon.social","fosstodon.org","techhub.social","amazon.com","www.amazon.com","amazon.in","www.amazon.in","flipkart.com","www.flipkart.com","meesho.com","www.meesho.com","myntra.com","www.myntra.com","etsy.com","www.etsy.com","ebay.com","www.ebay.com","walmart.com","www.walmart.com","snapdeal.com","www.snapdeal.com","ajio.com","www.ajio.com","jiomart.com","www.jiomart.com","instagram.com","www.instagram.com","m.instagram.com","facebook.com","www.facebook.com","m.facebook.com","fb.watch"]);
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"public, max-age=300","X-Content-Type-Options":"nosniff"}});
function safeUrl(value){try{const u=new URL(String(value||""));if(u.protocol!=="https:"||u.username||u.password||u.port&&u.port!=="443"||!ALLOWED_HOSTS.has(u.hostname.toLowerCase()))return null;return u}catch{return null}}
function attr(tag,name){const single=tag.match(new RegExp(name+"\\s*=\\s*'([^']*)'","i"));const double=tag.match(new RegExp(name+'\\s*=\\s*"([^"]*)"',"i"));return single?.[1]||double?.[1]||""}
function decode(s){return String(s||"").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).trim()}
function meta(html,key){const tags=html.match(/<meta\b[^>]*>/gi)||[];for(const tag of tags){const prop=(attr(tag,"property")||attr(tag,"name")||attr(tag,"itemprop")).toLowerCase();if(prop===key.toLowerCase()){const value=attr(tag,"content");if(value)return decode(value)}}return ""}
function titleFrom(html){const m=html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);return decode(m?.[1]?.replace(/<[^>]*>/g," ").replace(/\s+/g," "))}
function safeImage(value,base){if(!value)return "";try{const u=new URL(value,base);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port?u.href:""}catch{return ""}}
async function readBounded(response,limit){const reader=response.body?.getReader();if(!reader)return (await response.text()).slice(0,limit);const chunks=[];let total=0;while(true){const part=await reader.read();if(part.done)break;total+=part.value.byteLength;if(total>limit){await reader.cancel();throw new Error("PAGE_TOO_LARGE")}chunks.push(part.value)}const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}return new TextDecoder().decode(bytes)}
async function fetchOembed(url){const host=url.hostname.toLowerCase();let endpoint="";if(["youtube.com","www.youtube.com","m.youtube.com","youtu.be","www.youtu.be"].includes(host))endpoint="https://www.youtube.com/oembed?format=json&url="+encodeURIComponent(url.href);else if(["tiktok.com","www.tiktok.com","m.tiktok.com"].includes(host))endpoint="https://www.tiktok.com/oembed?url="+encodeURIComponent(url.href);else if(["reddit.com","www.reddit.com","old.reddit.com"].includes(host))endpoint="https://www.reddit.com/oembed?url="+encodeURIComponent(url.href);if(!endpoint)return null;try{const response=await fetch(endpoint,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(5000)});if(!response.ok)return null;const data=await response.json();return {title:String(data.title||""),description:String(data.author_name||""),author_name:String(data.author_name||""),image_url:safeImage(data.thumbnail_url,url.href),site_name:String(data.provider_name||host),url:url.href}}catch{return null}}
function fallbackSocialPreview(url){
 const host=url.hostname.toLowerCase().replace(/^www\./,"");
 if(host==="x.com"||host==="twitter.com"){
  const match=url.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/status\/(\d+)(?:\/|$)/i);
  if(!match)return null;
  return {success:true,url:"https://x.com/"+match[1]+"/status/"+match[2],title:"X public post (metadata not exposed)",description:"X post URL format recognized and saved as the task reference. Post text, display name and thumbnail were not exposed; public visibility is not independently confirmed.",author_name:"@"+match[1],site_name:"X",image_url:"",platform:"X",preview_available:true,metadata_available:false};
 }
 if(host==="instagram.com"||host==="m.instagram.com"){
  if(!/^\/(?:p|reel|tv|share\/reel)\/[A-Za-z0-9_-]+\/?$/i.test(url.pathname))return null;
  return {success:true,url:url.origin+url.pathname,title:"Instagram public post / Reel (metadata not exposed)",description:"Instagram post URL format recognized and saved as the task reference. Creator details and thumbnail were not exposed; public visibility is not independently confirmed.",author_name:"",site_name:"Instagram",image_url:"",platform:"Instagram",preview_available:true,metadata_available:false};
 }
 if(host==="facebook.com"||host==="m.facebook.com"||host==="fb.watch"){
  const known=/^\/(?:share\/(?:v|r|p)\/[A-Za-z0-9_-]+|watch|videos\/|reel\/|photo\/)/i.test(url.pathname);
  if(!known&&host!=="fb.watch")return null;
  const video=url.searchParams.get("v");
  return {success:true,url:url.origin+url.pathname+(video?"?v="+encodeURIComponent(video):""),title:"Facebook public post / video (metadata not exposed)",description:"Facebook post URL format recognized and saved as the task reference. Creator details and thumbnail were not exposed; public visibility is not independently confirmed.",author_name:"",site_name:"Facebook",image_url:"",platform:"Facebook",preview_available:true,metadata_available:false};
 }
 return null;
}
export async function onRequestPost({request}){try{
 const body=await request.json().catch(()=>null),input=safeUrl(body?.url);if(!input||String(body?.url||"").length>2048)return json({error:"Paste a valid public HTTPS link from a supported social platform."},400);
 const oembed=await fetchOembed(input);if(oembed&&(oembed.title||oembed.image_url))return json({success:true,...oembed,platform:input.hostname,preview_available:true,metadata_available:true});
 const socialFallback=fallbackSocialPreview(input);if(socialFallback)return json(socialFallback);
 let current=input,response=null;
 for(let hop=0;hop<4;hop++){
  response=await fetch(current.href,{method:"GET",redirect:"manual",headers:{"User-Agent":"AirSnatcherLinkPreview/1.0 (+https://air-snatcher.pages.dev)","Accept":"text/html,application/xhtml+xml;q=0.9"},signal:AbortSignal.timeout(8000)});
  if([301,302,303,307,308].includes(response.status)){const location=response.headers.get("Location");if(!location)return json({error:"This link redirects but did not provide a safe destination."},422);const next=safeUrl(new URL(location,current).href);if(!next)return json({error:"This link redirects outside supported public platforms."},422);current=next;continue}
  break;
 }
 if(!response?.ok)return json({error:response?.status===404?"This public post or profile could not be found.":"The platform did not allow a public preview for this link."},422);
 const type=(response.headers.get("Content-Type")||"").toLowerCase();if(!type.includes("text/html")&&!type.includes("application/xhtml+xml"))return json({error:"This link does not return a public web page preview."},422);
 const length=Number(response.headers.get("Content-Length")||0);if(length>1500000)return json({error:"This page is too large to preview safely."},413);
 const html=await readBounded(response,1500000),finalUrl=current.href,ogTitle=meta(html,"og:title")||meta(html,"twitter:title")||titleFrom(html),description=meta(html,"og:description")||meta(html,"description")||meta(html,"twitter:description"),site=meta(html,"og:site_name")||current.hostname.replace(/^www\./,""),author=meta(html,"author")||meta(html,"article:author")||meta(html,"og:article:author")||meta(html,"twitter:creator")||"",rawImage=meta(html,"og:image")||meta(html,"og:image:url")||meta(html,"twitter:image")||meta(html,"twitter:image:src"),image=safeImage(rawImage,finalUrl);
 const canonicalTag=(html.match(/<link\b[^>]*rel=["'][^"']*canonical[^"']*["'][^>]*>/i)||[])[0]||"",canonical=attr(canonicalTag,"href"),safeCanonical=canonical?safeUrl(new URL(canonical,finalUrl).href)?.href:finalUrl;
 return json({success:true,url:safeCanonical||finalUrl,title:ogTitle.slice(0,240),description:description.slice(0,500),author_name:author.slice(0,120),site_name:site.slice(0,80),image_url:image,platform:current.hostname,preview_available:!!(ogTitle||image||description)});
 }catch(error){return json({error:error?.message==="PAGE_TOO_LARGE"?"This page is too large to preview safely.":error?.name==="TimeoutError"?"The platform took too long to respond. Try again later.":"Could not create a safe preview for this link."},502)}}
