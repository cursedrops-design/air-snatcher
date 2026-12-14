const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
let certCache={value:null,expires:0};
async function firebaseUser(request,env){
 const auth=request.headers.get("Authorization")||"";
 if(!auth.startsWith("Bearer "))throw new Error("AUTH_REQUIRED");
 const token=auth.slice(7),parts=token.split(".");
 if(parts.length!==3)throw new Error("INVALID_TOKEN");
 const decode=s=>JSON.parse(atob(s.replace(/-/g,"+").replace(/_/g,"/")));
 const header=decode(parts[0]),claims=decode(parts[1]);
 const now=Math.floor(Date.now()/1000),project=env.FIREBASE_PROJECT_ID;
 if(!project||claims.aud!==project||claims.iss!==`https://securetoken.google.com/${project}`||!claims.sub||claims.exp<=now||claims.iat>now||claims.auth_time>now)throw new Error("INVALID_TOKEN");
 if(header.alg!=="RS256"||!header.kid)throw new Error("INVALID_TOKEN");
 if(Date.now()>certCache.expires){
  const res=await fetch("https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com");
  if(!res.ok)throw new Error("TOKEN_VERIFY_UNAVAILABLE");
  const cacheControl=res.headers.get("cache-control")||"",maxAge=Number((cacheControl.match(/max-age=(\d+)/)||[])[1]||3600);
  certCache={value:await res.json(),expires:Date.now()+Math.min(maxAge,3600)*1000};
 }
 const cert=certCache.value?.[header.kid];if(!cert)throw new Error("INVALID_TOKEN");
 const pem=cert.replace(/-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\s/g,"");
 const der=Uint8Array.from(atob(pem),c=>c.charCodeAt(0));
 const x509=await crypto.subtle.importKey("spki",await extractSpki(der),"RSASSA-PKCS1-v1_5",false,["verify"]).catch(()=>null);
 if(!x509)throw new Error("TOKEN_VERIFY_UNAVAILABLE");
 const data=new TextEncoder().encode(parts[0]+"."+parts[1]),sig=Uint8Array.from(atob(parts[2].replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
 if(!await crypto.subtle.verify("RSASSA-PKCS1-v1_5",x509,sig,data))throw new Error("INVALID_TOKEN");
 return {id:claims.sub,email:(claims.email||"").toLowerCase(),name:claims.name||""};
}
async function extractSpki(der){
 // Locate the SubjectPublicKeyInfo sequence inside the X.509 certificate.
 const read=(pos)=>{const tag=der[pos++];let length=der[pos++];if(length&128){const count=length&127;length=0;for(let j=0;j<count;j++)length=length*256+der[pos++];}return {tag,start:pos-2,length,content:pos,end:pos+length};};
 const certificate=read(0);const tbs=read(certificate.content);let pos=tbs.content;
 let item=read(pos);if(item.tag===0xa0)pos=item.end;else pos=item.start;
 for(let n=0;n<5;n++){item=read(pos);pos=item.end;}
 const spki=read(pos);if(spki.tag!==0x30)throw new Error("TOKEN_VERIFY_UNAVAILABLE");
 return der.slice(spki.start,spki.end);
}
export async function onRequest(context){
 const {request,env}=context,url=new URL(request.url),route=url.pathname.replace(/^\/api\/?/,"").replace(/\/$/,"");
 if(request.method==="GET"&&route==="config"){
  const firebase={apiKey:env.FIREBASE_API_KEY,authDomain:env.FIREBASE_AUTH_DOMAIN,projectId:env.FIREBASE_PROJECT_ID,appId:env.FIREBASE_APP_ID,messagingSenderId:env.FIREBASE_MESSAGING_SENDER_ID,storageBucket:env.FIREBASE_STORAGE_BUCKET};
  if(!firebase.apiKey||!firebase.projectId||!firebase.authDomain||!firebase.appId)return json({error:"Firebase public configuration is incomplete."},503);
  return json({firebase});
 }
 if(route==="me"&&request.method==="GET"||route==="bootstrap"&&request.method==="POST"){
  try{
   if(!env.AIR_SNATCHER_DB)return json({error:"Cloudflare D1 database binding AIR_SNATCHER_DB is not configured."},503);
   const identity=await firebaseUser(request,env);
   if(route==="bootstrap"){
    await env.AIR_SNATCHER_DB.prepare("INSERT OR IGNORE INTO users (id,email,display_name,role,status) VALUES (?,?,?,'USER','ACTIVE')").bind(identity.id,identity.email,identity.name).run();
   }
   const user=await env.AIR_SNATCHER_DB.prepare("SELECT id,email,display_name,role,status,created_at FROM users WHERE id=?").bind(identity.id).first();
   if(!user)return json({error:"Account profile could not be created. Please contact support."},403);
   if(user.status!=="ACTIVE")return json({error:"This account is currently suspended."},403);
   return json({user});
  }catch(e){
   const code=e.message||"SERVER_ERROR";
   const status=code==="AUTH_REQUIRED"?401:code==="INVALID_TOKEN"?401:500;
   return json({error:code==="AUTH_REQUIRED"?"Please sign in again.":code==="INVALID_TOKEN"?"Your session is invalid or expired. Please sign in again.":code==="TOKEN_VERIFY_UNAVAILABLE"?"Authentication verification is temporarily unavailable.":code},status);
  }
 }
 return json({error:"API route not found."},404);
}
