import{getApps}from"https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import{getAuth,onAuthStateChanged}from"https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

export async function mountAiCreatorForCurrentUser(){
 if(window.__airSnatcherAiAutoMount)return;
 window.__airSnatcherAiAutoMount=true;
 try{
  let app=null;
  for(let attempt=0;attempt<100&&!app;attempt++){
   app=getApps()[0]||null;
   if(!app)await new Promise(resolve=>setTimeout(resolve,50));
  }
  if(!app)return;
  const auth=getAuth(app);
  onAuthStateChanged(auth,async user=>{
   if(!user)return;
   try{
    const token=await user.getIdToken();
    const response=await fetch("/api/me",{headers:{Authorization:"Bearer "+token,Accept:"application/json"},cache:"no-store"});
    const identity=await response.json().catch(()=>({}));
    if(!response.ok)return;
    const profile=identity.user||{};
    const isPrimaryOwner=profile.is_primary_super_admin===true||profile.role==="PRIMARY_SUPER_ADMIN";
     if(!isPrimaryOwner&&(profile.role!=="USER"||profile.staff_role))return;
    const api=async(path,options={})=>{
     const current=auth.currentUser;
     if(!current)throw Error("Please sign in again.");
     const idToken=await current.getIdToken();
     const result=await fetch(path,{...options,headers:{...(options.body instanceof FormData?{}:{"Content-Type":"application/json"}),Accept:"application/json",...(options.headers||{}),Authorization:"Bearer "+idToken},cache:"no-store"});
     const data=await result.json().catch(()=>({error:"Invalid server response."}));
     if(!result.ok)throw Error(data.error||"Request failed.");
     return data;
    };
    mountAiCreator(api);
   }catch(error){console.warn("AIR SNATCHER AI Creator could not start:",error)}
  });
 }catch(error){console.warn("AIR SNATCHER AI Creator setup unavailable:",error)}
}
export function mountAiCreator(api){
 if(document.getElementById("asAiLauncher"))return;
 const style=document.createElement("style");style.textContent=`
 #asAiLauncher{display:inline-flex;align-items:center;gap:8px;min-height:42px;padding:0 14px;border:1px solid #d6e0ea;border-radius:13px;background:linear-gradient(125deg,#fff,#e4ebf3);color:#26384c;box-shadow:0 5px 16px #26384c18;font-size:13px;font-weight:850;cursor:pointer;white-space:nowrap}
 #asAiLauncher .as-ai-spark{font-size:19px;line-height:1}
 .as-ai-task-fill{margin-top:10px;border:1px solid #cbd5e1;border-radius:10px;background:#26384c;color:#fff;padding:9px 13px;font-size:12px;font-weight:850;cursor:pointer}
 .as-ai-task-fill:hover{background:#40556e}
 #asAiBackdrop{position:fixed;inset:0;z-index:1300;background:rgba(15,23,42,.13);backdrop-filter:blur(1px);opacity:0;visibility:hidden;transition:opacity .25s,visibility .25s}
 #asAiBackdrop.as-open{opacity:1;visibility:visible}
 #asAiPanel{position:fixed;right:0;top:0;bottom:0;z-index:1301;width:min(410px,calc(100vw - 24px));max-width:410px;height:100dvh;display:flex;flex-direction:column;overflow:hidden;border:0;border-left:1px solid #c3ceda;border-radius:22px 0 0 22px;background:linear-gradient(145deg,#fff,#f1f5f9);box-shadow:-18px 0 65px #17283b38;color:#26384c;transform:translateX(105%);transition:transform .28s cubic-bezier(.2,.75,.2,1);visibility:hidden}
 #asAiPanel.as-open{transform:translateX(0);visibility:visible}
 #asAiPanel header{padding:19px 20px;background:linear-gradient(115deg,#24364b,#50647c 58%,#8998a9);color:#fff;display:flex;align-items:center;justify-content:space-between;gap:10px}
 #asAiPanel header button{border:1px solid #ffffff55;border-radius:10px;padding:7px 11px;color:white;background:#ffffff18}
 #asAiContext{padding:8px 15px;background:#f8fafc;border-bottom:1px solid #d7dee7}#asAiContext strong{display:inline-flex;align-items:center;padding:6px 10px;border:1px solid #dbe5ee;border-radius:999px;background:#fff;font-size:11px;color:#475569}#asAiContext p{display:none}
 #asAiContext strong{display:inline-flex;font-size:11px;color:#475569}
 #asAiContext p{display:none}
 #asAiMessages{flex:1;min-height:0;overflow-y:auto;padding:18px;display:flex;flex-direction:column;gap:12px;background:linear-gradient(180deg,#f8fafc,#e9eef4)}
 .as-ai-msg{max-width:94%;padding:12px 14px;border-radius:15px;font-size:13px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}
 .as-ai-msg.assistant{align-self:flex-start;background:#fff;border:1px solid #d5dde6;color:#26384c;border-bottom-left-radius:5px}
 .as-ai-msg.user{align-self:flex-end;background:linear-gradient(120deg,#40556e,#718096);color:#fff;border-bottom-right-radius:5px}
 #asAiSuggestions{display:flex;gap:7px;flex-wrap:nowrap;overflow-x:auto;white-space:nowrap;padding:9px 12px;border-top:1px solid #d7dee7;background:#f8fafc;scrollbar-width:thin}#asAiSuggestions button{flex:0 0 auto}\n #asAiTools select:focus{outline:0;border-color:#8294a8;box-shadow:0 0 0 2px #94a3b833}
 #asAiSuggestions button{border:1px solid #c6d0dc;border-radius:999px;padding:8px 11px;font-size:11px;font-weight:750;color:#42546a;background:#fff}
 #asAiForm{display:flex;gap:9px;padding:13px 14px;border-top:1px solid #d7dee7;background:#fff}
 #asAiInput{min-width:0;flex:1;resize:none;min-height:48px;max-height:140px;border:1px solid #c5ced8;border-radius:13px;padding:12px;font-size:13px;color:#26384c;background:#f8fafc}
 #asAiSend{border:0;border-radius:12px;padding:0 18px;background:linear-gradient(120deg,#26384c,#718096);color:#fff;font-weight:850}\n #asAiMic{border:1px solid #c5ced8;border-radius:12px;min-width:46px;background:#f1f5f9;color:#334155;font-size:19px;cursor:pointer}\n #asAiMic.as-recording{background:#fee2e2;border-color:#ef4444;color:#b91c1c}\n .as-ai-meta{display:inline-flex;gap:6px;align-items:center;margin-bottom:7px;font-size:10px;font-weight:850;color:#526276}\n .as-ai-badge{padding:3px 7px;border-radius:999px;background:#e8eef5;border:1px solid #d4deea}\n .as-ai-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:12px;width:min(100%,520px)}\n .as-ai-option{min-width:0;padding:7px;border:1px solid #d5dde6;border-radius:11px;background:#fff;display:flex;flex-direction:column;gap:5px}\n .as-ai-option>strong{font-size:11px;color:#26384c}\n .as-ai-option-style{font-size:9px;line-height:1.3;color:#64748b;min-height:24px}\n .as-ai-image{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:7px;border:1px solid #d7dee7}\n .as-ai-source{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}\n .as-ai-hook-toggle{font-size:9px;display:flex;align-items:center;gap:3px;color:#475569}\n .as-ai-option .as-ai-download,.as-ai-option .as-ai-use{display:block;margin:2px 0 0;padding:7px 4px;text-align:center;font-size:9px;white-space:normal}\n @media(max-width:430px){.as-ai-options{grid-template-columns:1fr}.as-ai-option .as-ai-image{max-height:190px}}\n .as-ai-download{display:inline-block;margin-top:8px;padding:7px 10px;border-radius:8px;background:#334155;color:white;text-decoration:none;font-size:11px;font-weight:800}\n .as-ai-use{display:inline-block;margin:8px 0 0 7px;padding:7px 10px;border:1px solid #b8c5d4;border-radius:8px;background:#fff;color:#334155;font-size:11px;font-weight:800;cursor:pointer}

 .as-ai-content-card{width:min(100%,540px);margin-top:12px;padding:12px;border:1px solid #d7e1e9;border-radius:16px;background:#fff;box-shadow:0 8px 24px #24364b10;white-space:normal}
 .as-ai-pack-top,.as-ai-actions{display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin:8px 0}
 .as-ai-platform-switches{display:flex;gap:6px;overflow-x:auto;padding:5px 0 10px;scrollbar-width:thin}
 .as-ai-platform-switches button{flex:0 0 auto;border:1px solid #d5dde6;border-radius:999px;padding:6px 9px;background:#f8fafc;color:#475569;font-size:10px;font-weight:800}
 .as-ai-platform-switches button.active{background:#e5f3eb;border-color:#83b99b;color:#14532d}
 .as-ai-visual-wrap{width:100%;aspect-ratio:1;overflow:hidden;border-radius:12px;background:#e8efe9;border:1px solid #d7e1e9}
 .as-ai-visual-preview,.as-ai-fallback-canvas{display:block;width:100%;height:100%;object-fit:cover}
 .as-ai-fallback-canvas{display:block}
 .as-ai-action{border:1px solid #cbd5e1;border-radius:9px;padding:8px 10px;background:#f8fafc;color:#334155;font-size:10px;font-weight:850}
 .as-ai-copy-box{padding:10px;border-radius:11px;background:#f8fafc;color:#334155;font-size:12px;line-height:1.55}
 .as-ai-copy-box strong{display:block;color:#0f172a;font-size:14px;margin-bottom:8px}
 .as-ai-copy-box p{white-space:pre-wrap;margin:7px 0;color:#475569}
 .as-ai-primary{width:100%;margin-top:10px;padding:11px;border:0;border-radius:10px;background:linear-gradient(120deg,#075c43,#0f766e);color:white;font-size:12px;font-weight:900}
 .as-ai-msg.user .as-ai-task-fill,.as-ai-msg.user .as-ai-use{display:none!important}
\n #asAiFoot{font-size:10px;color:#64748b;padding:0 15px 12px;background:#fff}
 @media(max-width:560px){#asAiPanel{width:100vw;max-width:100vw;border-radius:0}#asAiPanel header{padding-top:max(17px,env(safe-area-inset-top))}#asAiForm{padding-bottom:max(13px,env(safe-area-inset-bottom))}#asAiLauncher{padding:0 11px;min-height:40px}}
 @media(prefers-reduced-motion:reduce){#asAiPanel,#asAiBackdrop{transition:none}}
 `;document.head.appendChild(style);
 const panel=document.createElement("section");panel.id="asAiPanel";panel.setAttribute("aria-label","AIR SNATCHER AI Creator assistant");panel.setAttribute("aria-hidden","true");
 panel.innerHTML=`
 <header><div><div style="font-size:10px;letter-spacing:.16em;font-weight:900;opacity:.8">AIR SNATCHER CREATOR NETWORK</div><div style="font-size:19px;font-weight:900;margin-top:3px">AI Creator Assistant</div><div style="font-size:11px;opacity:.8;margin-top:3px">Your workspace guide & creator coach</div></div><div style="display:flex;gap:7px"><button id="asAiNew" type="button" aria-label="New chat" title="New chat">↻</button><button id="asAiClose" type="button" aria-label="Close AI assistant">✕</button></div></header>
 <div id="asAiContext"><strong id="asAiContextTitle">Context: Workspace</strong></div>
 <div id="asAiTools" aria-label="AI content tools" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:12px 15px;background:#f8fafc;border-bottom:1px solid #d7dee7">
 <label style="display:grid;gap:5px;font-size:11px;font-weight:800;color:#526276">What are you creating?
 <select id="asAiMode" style="width:100%;min-width:0;border:1px solid #c6d0dc;border-radius:10px;padding:9px;background:white;color:#26384c;font-size:12px"><option value="general">General help</option><option value="social">Post + Image</option><option value="marketplace">Campaign Brief</option><option value="hooks">Hook &amp; Hashtags</option><option value="carousel">Thread / Carousel</option><option value="youtube">YouTube SEO Pack</option></select></label>
 <label style="display:grid;gap:5px;font-size:11px;font-weight:800;color:#526276">Platform
 <select id="asAiPlatform" style="width:100%;min-width:0;border:1px solid #c6d0dc;border-radius:10px;padding:9px;background:white;color:#26384c;font-size:12px"><option value="auto">Auto Detect</option><option>X</option><option>Instagram</option><option>YouTube</option><option>LinkedIn</option><option>Facebook</option><option>Bluesky</option><option>Mastodon</option><option>Twitch</option></select></label>
 </div>
 <div id="asAiMessages" role="log" aria-live="polite"></div>
 <div id="asAiSuggestions"><button type="button" data-prompt="Create a post about: ">Post + Image</button><button type="button" data-prompt="Create a complete campaign brief about: ">Campaign Brief</button><button type="button" data-prompt="Create a scroll-stopping hook, post and relevant hashtags about: ">Hook &amp; Hashtags</button><button type="button" data-prompt="Create a thread or carousel outline about: ">Thread / Carousel</button><button type="button" data-prompt="Create a complete YouTube SEO pack about: ">YouTube SEO Pack</button></div>
 <form id="asAiForm"><textarea id="asAiInput" rows="1" maxlength="3500" placeholder="Tell me what you want to do here…" aria-label="Message AI Creator"></textarea><button id="asAiMic" type="button" title="Record voice message" aria-label="Record voice message">🎙</button><button id="asAiSend" type="submit">Send</button></form>
 <div id="asAiFoot">AI guidance only — you stay in control of actions, submissions and publishing. Free daily usage limits apply.</div>`;
 document.body.appendChild(panel);
 const backdrop=document.createElement("div");backdrop.id="asAiBackdrop";backdrop.addEventListener("click",()=>close());document.body.appendChild(backdrop);
 const launcher=document.createElement("button");launcher.id="asAiLauncher";launcher.type="button";launcher.setAttribute("aria-label","Open AI Creator Assistant");launcher.title="Ask AI Creator";launcher.innerHTML='<span class="as-ai-spark" aria-hidden="true">✦</span><span>AI Assistant</span>';
 const externalLauncher=document.getElementById("earnAiAssistantTrigger");
 const bell=document.getElementById("notificationBell");
 if(externalLauncher){launcher.remove()}
 else if(bell?.parentElement){bell.parentElement.parentElement.insertBefore(launcher,bell.parentElement);}
 else{launcher.style.position="fixed";launcher.style.top="18px";launcher.style.right="18px";launcher.style.zIndex="1100";document.body.appendChild(launcher);}
 const trigger=externalLauncher||launcher;
 const messages=panel.querySelector("#asAiMessages"),input=panel.querySelector("#asAiInput"),form=panel.querySelector("#asAiForm"),send=panel.querySelector("#asAiSend");let history=[],busy=false,lastContext="",mediaRecorder=null,audioChunks=[];
 const pageContext=()=>{
  const path=location.pathname.split("/").pop()||"dashboard.html";
  const active=document.querySelector(".as-rail-flyout a.active,aside nav .navlink.active,[aria-current='page'].navlink");
  const heading=document.querySelector("main>header h1")?.textContent?.trim()||document.querySelector("main h1")?.textContent?.trim()||document.title;
  const label=active?.textContent?.trim()||({ "dashboard.html":"Overview","marketplace.html":"Creator Marketplace","creator-feedback.html":"Creator Feedback","connect-accounts.html":"Social Accounts","rewards.html":"Creator Rewards","creator-onboarding.html":"Creator Onboarding"}[path]||heading);
  const hashId=decodeURIComponent((location.hash||"").slice(1));const hashTarget=hashId?document.getElementById(hashId):null;const sectionRoot=hashTarget?.closest("section")||hashTarget||document.querySelector("main section:not(.hidden)");const section=sectionRoot?.querySelector("h2,h3")?.textContent?.trim()||sectionRoot?.getAttribute("aria-label")||"";
  if(path.includes("earn-center")){const category=document.querySelector('#createForm [name="category"]')?.value||"",platformValue=document.querySelector('#createForm [name="platform"]')?.value||"YouTube";return {page:"Earn Center",section:"Create a task",url:path,heading:"Earn Center",content_mode:"marketplace",platform:panel.querySelector("#asAiPlatform")?.value||"auto",work_category:category,task_context:"Create an earning task"};}
  return {page:label,section:section||"",url:path,heading,content_mode:panel.querySelector("#asAiMode")?.value||"general",platform:panel.querySelector("#asAiPlatform")?.value||"auto"};
 };
 const contextLabel=ctx=>ctx.section?ctx.page+" · "+ctx.section:ctx.page;
 const welcome=()=>{const ctx=pageContext(),label=contextLabel(ctx);lastContext=label;panel.querySelector("#asAiContextTitle").textContent="Context: "+label.replace(" · "," • ");messages.innerHTML="";add("assistant","Hi! I can guide you around "+label+".\n\nWhat are you trying to do here, or what would you like help understanding?");};
  const add=(role,content,meta={})=>{
  const item=document.createElement("div");item.className="as-ai-msg "+role;
  if(role==="assistant"&&meta.engine&&!meta.pack){const line=document.createElement("div");line.className="as-ai-meta";const badge=document.createElement("span");badge.className="as-ai-badge";badge.textContent=meta.engine;line.appendChild(badge);if(meta.imageEngine){const imageBadge=document.createElement("span");imageBadge.className="as-ai-badge";imageBadge.textContent=meta.imageEngine;line.appendChild(imageBadge)}item.appendChild(line)}
  const textNode=document.createElement("div");textNode.textContent=content;item.appendChild(textNode);if(role==="assistant"&&meta.pack)renderContentPack(item,meta.pack);
  if(Array.isArray(meta.images)&&meta.images.length){const grid=document.createElement("div");grid.className="as-ai-options";
   meta.images.forEach((option,index)=>{const card=document.createElement("article");card.className="as-ai-option";const heading=document.createElement("strong");heading.textContent=option.title||"Option "+(index+1);card.appendChild(heading);const styleLabel=document.createElement("div");styleLabel.className="as-ai-option-style";styleLabel.textContent=option.style||"Thumbnail concept";card.appendChild(styleLabel);
    const img=document.createElement("img");img.className="as-ai-source";img.alt=(option.title||"Thumbnail option")+" source";img.src=option.image;card.appendChild(img);
    const toggleLabel=document.createElement("label");toggleLabel.className="as-ai-hook-toggle";const toggle=document.createElement("input");toggle.type="checkbox";toggle.checked=true;toggleLabel.append(toggle,document.createTextNode(" Show hook text"));card.appendChild(toggleLabel);
    const canvas=document.createElement("canvas");canvas.className="as-ai-image";canvas.width=1920;canvas.height=1080;canvas.setAttribute("aria-label",(option.title||"Thumbnail option")+" with editable hook text");const ctx=canvas.getContext("2d");
    const draw=async()=>{await img.decode();const sw=img.naturalWidth,sh=img.naturalHeight,scale=Math.max(1920/sw,1080/sh),dw=sw*scale,dh=sh*scale;ctx.clearRect(0,0,1920,1080);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";ctx.drawImage(img,(1920-dw)/2,(1080-dh)/2,dw,dh);if(toggle.checked){const hook=String(option.hook_text||"").slice(0,32).toUpperCase();ctx.save();ctx.textAlign="center";ctx.textBaseline="bottom";let size=128;ctx.font="900 "+size+"px Impact, Arial Black, sans-serif";while(ctx.measureText(hook).width>1760&&size>54){size-=4;ctx.font="900 "+size+"px Impact, Arial Black, sans-serif"}ctx.lineJoin="round";ctx.strokeStyle="#111827";ctx.lineWidth=Math.max(12,size*.12);ctx.strokeText(hook,960,1000);ctx.shadowColor="#00000099";ctx.shadowBlur=18;ctx.shadowOffsetY=8;ctx.fillStyle="#ffffff";ctx.fillText(hook,960,1000);ctx.restore()}};
    card.appendChild(canvas);const download=document.createElement("a");download.className="as-ai-download";download.textContent="Preparing HD PNG…";download.setAttribute("aria-disabled","true");
    const use=document.createElement("button");use.type="button";use.className="as-ai-use";use.textContent="Use in Campaign";use.disabled=true;
    const exportImage=async()=>{await draw();const png=canvas.toDataURL("image/png");download.href=png;download.download="air-snatcher-thumbnail-option-"+(index+1)+"-1920x1080.png";download.textContent="Download HD PNG";download.removeAttribute("aria-disabled");use.disabled=false;return png};
    toggle.addEventListener("change",()=>exportImage().catch(()=>{}));download.addEventListener("click",e=>{if(download.getAttribute("aria-disabled"))e.preventDefault()});
    use.addEventListener("click",async()=>{try{const png=await exportImage();const detail={image:png,width:1920,height:1080,prompt:option.prompt||"",hook_text:toggle.checked?option.hook_text:"",option:index+1,resolution_note:"1920x1080 PNG canvas export; source dimensions depend on the free model."};window.dispatchEvent(new CustomEvent("air-snatcher:ai-image-ready",{detail}));use.textContent="Sent to Campaign";}catch(error){use.textContent="Export unavailable"}});
    card.append(download,use);
    if(location.pathname.includes("earn-center")){
     const useTaskImage=document.createElement("button");useTaskImage.type="button";useTaskImage.className="as-ai-task-fill";useTaskImage.textContent="Use in Task Form";
     useTaskImage.addEventListener("click",async()=>{try{const png=await exportImage();window.dispatchEvent(new CustomEvent("air-snatcher:ai-task-fill",{detail:{text:content,images:[{...option,image:png}]}}));useTaskImage.textContent="Sent to Task Form";}catch(error){useTaskImage.textContent="Export unavailable"}});
     card.appendChild(useTaskImage);
    }
    grid.appendChild(card);exportImage().catch(()=>{download.textContent="HD export unavailable"});
   });item.appendChild(grid)}
  if(role==="assistant"&&location.pathname.includes("earn-center")){
   const useTask=document.createElement("button");useTask.type="button";useTask.className="as-ai-task-fill";useTask.textContent="Use in Task Form";
   useTask.addEventListener("click",()=>{window.dispatchEvent(new CustomEvent("air-snatcher:ai-task-fill",{detail:{text:content,images:meta.images||[]}}));useTask.textContent="Sent to Task Form";});
   item.appendChild(useTask);
  }
  if(meta.imageError){const note=document.createElement("div");note.style.marginTop="8px";note.style.color="#9a3412";note.textContent="Image generation: "+meta.imageError;item.appendChild(note)}
  messages.appendChild(item);messages.scrollTop=messages.scrollHeight;return item;
 };
 const open=()=>{const ctx=pageContext(),label=contextLabel(ctx);if(label!==lastContext||!history.length)welcome();panel.classList.add("as-open");backdrop.classList.add("as-open");panel.setAttribute("aria-hidden","false");document.body.style.overflow="hidden";input.focus();};
 const close=()=>{panel.classList.remove("as-open");backdrop.classList.remove("as-open");panel.setAttribute("aria-hidden","true");document.body.style.overflow="";trigger.focus();};
 trigger.addEventListener("click",open);panel.querySelector("#asAiClose").addEventListener("click",close);
 panel.querySelector("#asAiNew").addEventListener("click",()=>{history=[];welcome();input.focus()});
 panel.querySelectorAll("[data-prompt]").forEach(b=>b.addEventListener("click",()=>{input.value=b.dataset.prompt;input.focus();input.setSelectionRange(input.value.length,input.value.length)}));

 const localReply=(message,ctx)=>{
  const q=String(message||"").toLowerCase(),page=ctx.page||"your workspace",section=ctx.section||"this section",platform=ctx.platform&&ctx.platform!=="auto"?ctx.platform:"your chosen platform";
  const note="\n\nLive AI generation is temporarily busy, so I’ve prepared this local guide instead. You can keep working here and retry live generation later.";
  const intro="Here’s a practical starting point for "+section+" in "+page+".";
  if(/create product listing|product listing|product description|listing copy/.test(q)){
   return "PRODUCT LISTING TEMPLATE\n\nPlatform: "+platform+"\nProduct name: [Enter product name]\nSEO title: [Brand + product + main benefit]\nShort description: [One clear sentence explaining the product and who it helps]\n\nKey features\n1. [Feature] — [customer benefit]\n2. [Feature] — [customer benefit]\n3. [Feature] — [customer benefit]\n\nDetailed description\n[Describe the product, materials/specifications, use cases, sizing or compatibility, what is included, and care or warranty details. Use only verified product facts.]\n\nSearch keywords: [Primary keyword], [secondary keyword], [use-case keyword]\nTags: [Category], [audience], [feature]\nImage alt text: [Product name + visible colour/style + angle]\nCall to action: [Choose / Add to cart / Enquire]\n\nShare the product name, features, price and target customer and I can help you fill this in."+note;
  }
  if(/campaign brief|campaign/.test(q)){
   return "CAMPAIGN BRIEF\n\nCampaign title: [Clear outcome-led title]\nObjective: [Awareness / traffic / leads / sales]\nTarget audience: [Who should respond]\nCore message: [One memorable promise]\nOffer or CTA: [What the audience should do]\nCreator profile: [Niche, audience fit and required platform]\nDeliverables: [Content format, quantity, links or proof required]\nGuidelines: [Required talking points, disclosures and brand-safe limits]\nTimeline: [Start date, submission deadline, review window]\nSuccess measures: [Reach, clicks, qualified leads or conversions]\n\nBefore publishing, confirm the budget, eligibility, usage rights and review process."+note;
  }
  if(/youtube seo|youtube|video title|tags and keywords/.test(q)){
   return "YOUTUBE SEO PACK\n\nTitle option 1: [Main search phrase] — [clear viewer benefit]\nTitle option 2: [Curiosity or outcome] | [topic]\nTitle option 3: [Specific question] answered\n\nDescription\n[Opening 1–2 lines: topic + reason to watch]\nIn this video: [3–5 points covered]\nUseful links: [Verified links]\nCall to action: [Subscribe / comment / visit]\n\nKeywords: [Primary topic], [specific variation], [audience question]\nTags: [5–10 relevant phrases; avoid unrelated tags]\nHashtags: #[Topic] #[Audience] #[Series]\nThumbnail hook: [2–5 words, readable on mobile]\nChapters: 00:00 Introduction · [add real timestamps after editing]\n\nTell me the video topic, audience and key takeaway to tailor this pack."+note;
  }
  if(/what should i do next|next step|next on this page/.test(q)){
   let steps;
   if(/planner|publishing|content/.test((page+" "+section).toLowerCase()))steps=["Choose the channel and content format.","Add one audience-focused topic and the main takeaway.","Draft a hook, outline and call to action.","Set a realistic publish date and review the preview before scheduling."];
   else if(/campaign|earn|marketplace/.test((page+" "+section).toLowerCase()))steps=["Confirm the campaign objective and audience.","Review eligibility, deliverables and proof requirements.","Complete the brief and submit it for review or publish when ready.","Track responses and follow up on outstanding submissions."];
   else if(/owner|control|admin/.test((page+" "+section).toLowerCase()))steps=["Review the current status and any pending alerts.","Open the relevant control section from the navigation.","Check the affected records and permissions before making changes.","Save the change and verify the audit/status result."];
   else steps=["Review the information shown in this section.","Choose the single outcome you want to achieve.","Complete the required fields and check your details.","Save or submit, then verify the confirmation/status."];
   return intro+"\n\nSuggested next steps\n"+steps.map((x,i)=>(i+1)+". "+x).join("\n")+note;
  }
  if(/explain this section|explain this page|how does this work/.test(q)){
   return "SECTION GUIDE: "+section+"\n\n"+intro+"\n\n1. Start by reviewing the information and available actions shown on this page.\n2. Complete the main fields or choose the relevant item.\n3. Check that the selected account, platform and details are correct.\n4. Save, submit or schedule only after reviewing the result.\n\nI can help with a specific button, field or task if you tell me what you are trying to do."+note;
  }
  if(/help me complete|help with this task|stuck|error/.test(q)){
   return "Absolutely — I can walk you through "+section+".\n\nFirst, identify the result you want from this page. Then check the required fields, selected platform/account and any on-screen validation message. Avoid submitting until the details look correct.\n\nWhat are you trying to complete, and which field or step is stopping you?"+note;
  }
  if(/^(hi|hey|hello|hii|good morning|good afternoon|good evening)[!. ]*$/.test(q)){
   return "Hey! 👋 Welcome to "+page+(ctx.section?" · "+ctx.section:"")+". I can help you understand this page, plan your next step, or draft content. Try “Explain this section” or tell me what you’re working on."+note;
  }
  return intro+"\n\nI can help you plan the next step, organise your content, draft a campaign or product listing, or prepare a YouTube SEO pack.\n\nTo get started, tell me your goal, the audience you want to reach and the platform you’re using. I’ll shape the guidance around "+section+"."+note;
 };

 const contentIntent=q=>/post|caption|social|image|visual|hook|hashtag|thread|carousel|campaign brief|youtube seo|latest trends/i.test(String(q||""))||panel.querySelector("#asAiMode").value!=="general";
 const buildPack=(query,ctx)=>{const raw=String(query||"").trim();const detected=/(^|\W)X($|\W)|Twitter/i.test(raw)?"X":/Instagram/i.test(raw)?"Instagram":/YouTube/i.test(raw)?"YouTube":/LinkedIn/i.test(raw)?"LinkedIn":/Facebook/i.test(raw)?"Facebook":/Bluesky/i.test(raw)?"Bluesky":/Mastodon/i.test(raw)?"Mastodon":/Twitch/i.test(raw)?"Twitch":"";const platform=ctx.platform&&ctx.platform!=="auto"?ctx.platform:(detected||"Universal");const topic=raw.replace(/^(create|write|make|generate|draft)\s+(a|an|the)?\s*(ready.to.publish\s*)?(post|caption|social post|image|visual|hook|hashtags|thread|carousel|campaign brief|youtube seo pack)?\s*(about|on|for|:)?\s*/i,"").replace(/\b(on|about|for)\s+(the\s+)?(latest\s+)?trends\b/i,"latest trends").replace(/\s*(with|and)\s+(an?\s+)?(image|visual)\s*$/i,"").replace(/\s+(for|on)\s+(X|Twitter|Instagram|YouTube|LinkedIn|Facebook|Bluesky|Mastodon|Twitch)\s*$/i,"").trim()||"creator growth";const words=topic.split(/\s+/).filter(Boolean);const first=words.slice(0,5).join(" ");const hook=first.length>4?"A smarter way to approach "+first+".":"Make "+topic+" work harder for your audience.";const isCampaign=/campaign brief/i.test(raw),isCarousel=/thread|carousel/i.test(raw),isYoutube=/youtube seo|seo pack/i.test(raw),isHook=/hook|hashtag/i.test(raw);const body=isCampaign?"OBJECTIVE: Build awareness and meaningful engagement around "+topic+".\nTARGET AUDIENCE: People actively interested in "+topic+".\nCORE MESSAGE: Make the value clear, specific and easy to understand.\nDELIVERABLES: One platform-native post, a supporting visual, a clear CTA and relevant hashtags.\nSUCCESS MEASURE: Meaningful replies, saves, shares and qualified interest.":isCarousel?"THREAD / CAROUSEL OUTLINE\n1. Opening: Why "+topic+" matters now.\n2. Insight: The common challenge or misconception.\n3. Value: One practical action people can take.\n4. Example: Show how the idea works in practice.\n5. Close: Invite people to share their experience.":isYoutube?"VIDEO TITLE: "+topic+" — Practical ideas worth knowing\nDESCRIPTION: Explore "+topic+" with clear takeaways, useful examples and practical next steps. Share your biggest takeaway in the comments.\nKEYWORDS: "+topic+", creator insights, practical guide\nTHUMBNAIL HOOK: "+topic.slice(0,42):isHook?"Use this angle: "+topic+". Lead with one clear benefit, make the value immediately obvious, and finish with a question that invites genuine replies.":"People are paying attention to "+topic+". The opportunity is to turn that attention into something useful: share a clear insight, show a practical next step, and make it easy for your audience to take part. Keep the message specific, useful and human.";const cta="What has worked for you? Share your perspective and tag someone who should join the conversation.";const tags=Array.from(new Set(topic.toLowerCase().split(/[^a-z0-9]+/).filter(x=>x.length>2).slice(0,3).concat(["creatorcommunity","digitalgrowth","contentstrategy"]))).map(x=>"#"+x).join(" ");return {topic,platform,query,hook,body,cta,tags};};
 const sanitizePostText=value=>{
  let text=String(value||"").replace(/\r\n?/g,"\n").replace(/\x60{3}(?:\w+)?/g,"").trim();
  text=text.replace(/^\s*(?:sure[,! ]*|of course[,! ]*|absolutely[,! ]*|here(?:'s| is)\s+(?:a\s+)?(?:ready.to.publish\s+)?(?:social media\s+)?(?:post|caption|draft)\s*(?:for you)?\s*[:—-]?\s*)/i,"");
  const out=[];let imageBlock=false;
  for(let line of text.split("\n")){
   const t=line.trim();
   if(/^(?:\*\*)?\s*(?:image|image prompt|visual suggestion|suggested image|image idea)\s*(?:\*\*)?\s*[:—-]/i.test(t)){imageBlock=true;continue;}
   if(imageBlock){if(!t)imageBlock=false;continue;}
   line=line.replace(/^\s{0,3}#{1,6}\s+/,"").replace(/\*\*/g,"").replace(/__/g,"").replace(/(^|[^*])\*([^*]+)\*(?!\*)/g,"$1$2").trim();
   if(!line){out.push("");continue;}
   if(/^(?:post|caption|description|final post|ready.to.publish post)\s*:\s*$/i.test(line))continue;
   line=line.replace(/^(?:post|caption|description|final post|ready.to.publish post|hook|body|cta|call to action|hashtags|tags)\s*:\s*/i,"");
   if(/^(?:here(?:'s| is)|sure[,! ]|of course[,! ]|hope this helps|let me know if)\b/i.test(line)&&out.every(x=>!x.trim()))continue;
   out.push(line);
  }
  const seen=new Set(),paragraphs=[];
  for(const p of out.join("\n").split(/\n\s*\n+/).map(x=>x.trim()).filter(Boolean)){const k=p.toLowerCase().replace(/\s+/g," ");if(!seen.has(k)){seen.add(k);paragraphs.push(p)}}
  return paragraphs.join("\n\n").replace(/\n{3,}/g,"\n\n").trim();
 };
 const postText=pack=>sanitizePostText([pack.hook,pack.body,pack.cta,pack.tags].filter(Boolean).join("\n\n"));
 const parseAiReply=(reply,base)=>{
  const clean=sanitizePostText(reply),paragraphs=clean.split(/\n\s*\n+/).map(x=>x.trim()).filter(Boolean);
  const allTags=[...new Set(clean.match(/#[a-z0-9_]+/gi)||[])];
  const withoutTags=paragraphs.map(p=>p.replace(/#[a-z0-9_]+/gi,"").replace(/\s{2,}/g," ").trim()).filter(Boolean);
  const hook=withoutTags.length>1?withoutTags.shift():base.hook;
  const body=withoutTags.join("\n\n")||(withoutTags.length?withoutTags[0]:clean);
  return {...base,hook:hook||base.hook,body:body||base.body,cta:"",tags:allTags.join(" ")||base.tags,image_prompt:"",source:"AI"};
 };{const raw=String(reply||"").trim(),lines=raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);const read=(label)=>{const i=lines.findIndex(x=>new RegExp("^"+label+"\\s*[:—-]","i").test(x));if(i<0)return "";const first=lines[i].replace(new RegExp("^"+label+"\\s*[:—-]\\s*","i"),"");const rest=[];for(let n=i+1;n<lines.length&&!/^(hook|body|caption|cta|call to action|hashtags|tags)\s*[:—-]/i.test(lines[n]);n++)rest.push(lines[n]);return [first,...rest].filter(Boolean).join(" ")};const hashtags=raw.match(/#[a-z0-9_]+/gi)||[];const hook=read("hook")||lines[0]||base.hook;const body=read("body")||raw.replace(hook,"").replace(/(?:CTA|Call to action|Hashtags|Tags)\s*[:—-][\s\S]*$/i,"").trim()||base.body;const cta=read("CTA|Call to action")||base.cta;return {...base,hook,body,cta,tags:hashtags.length?Array.from(new Set(hashtags)).join(" "):base.tags,source:"AI"};};
 const adaptPack=(base,platform)=>{const p={...base,platform};if(platform==="X")p.body=base.body.slice(0,260);if(platform==="Mastodon"||platform==="Bluesky")p.body=base.body.slice(0,450);if(platform==="LinkedIn")p.body="A useful perspective on "+base.topic+":\n\n"+base.body;if(platform==="YouTube")p.body="In this video: "+base.body;return p;};
 function attachPackToForm(pack,canvas,button,imageEl){const p=adaptPack(pack,pack.platform==="Universal"?"Universal":pack.platform),post=postText(p),image=imageEl&&imageEl.style.display==="block"?imageEl.src:canvas.toDataURL("image/png"),taskText="Task Title: "+p.topic.slice(0,100)+"\n\nTask Instructions: "+post+"\n\nCreate original content based on this brief.";const detail={text:taskText,post,image,images:[{title:p.topic,image,prompt:pack.image_prompt||pack.query}],platform:p.platform};window.dispatchEvent(new CustomEvent("air-snatcher:ai-task-fill",{detail}));window.dispatchEvent(new CustomEvent("air-snatcher:ai-publish-fill",{detail}));const form=Array.from(document.forms).find(f=>f.id!=="asAiForm"&&!f.matches("[data-auth-form]")&&f.querySelector('[name="content"],[name="caption"],[name="description"],[name="brief"],[name="image_url"],[name="media_url"],[name="thumbnail_url"]'));if(form){const title=form.querySelector('[name="title"],[name="post_title"],[name="campaign_title"]'),copy=form.querySelector('[name="content"],[name="caption"],[name="description"],[name="brief"],textarea'),url=form.querySelector('[name="image_url"],[name="media_url"],[name="thumbnail_url"]');if(title&&!title.value)title.value=p.topic.slice(0,100);if(copy){copy.value=post;copy.dispatchEvent(new Event("input",{bubbles:true}));copy.dispatchEvent(new Event("change",{bubbles:true}))}if(url){url.value=image;url.dispatchEvent(new Event("input",{bubbles:true}))}form.scrollIntoView({behavior:"smooth",block:"center"})}button.textContent="Attached to Form";}
 function renderContentPack(item,base){const card=document.createElement("section");card.className="as-ai-content-card";const badges=document.createElement("div");badges.className="as-ai-pack-top";["READY TO PUBLISH",base.source==="AI"?"AI Draft":"Smart Draft"].forEach(t=>{const b=document.createElement("span");b.className="as-ai-badge";b.textContent=t;badges.appendChild(b)});card.appendChild(badges);const switches=document.createElement("div");switches.className="as-ai-platform-switches";const platformNames=["Universal","X","Instagram","LinkedIn","YouTube","Bluesky/Mastodon"];let active=base.platform==="Universal"?"Universal":base.platform;const visual=document.createElement("div");visual.className="as-ai-visual-wrap";const img=document.createElement("img");img.className="as-ai-visual-preview";img.alt="Generated social visual";const canvas=document.createElement("canvas");canvas.width=1200;canvas.height=1200;canvas.className="as-ai-fallback-canvas";const c=canvas.getContext("2d");const draw=()=>{const g=c.createLinearGradient(0,0,1200,1200);g.addColorStop(0,"#073b2e");g.addColorStop(.6,"#0f766e");g.addColorStop(1,"#d6a45b");c.fillStyle=g;c.fillRect(0,0,1200,1200);c.fillStyle="#ffffff";c.font="800 32px Arial";c.fillText("AIR SNATCHER  /  CREATOR NETWORK",72,100);c.font="900 78px Arial";let words=base.topic.toUpperCase().split(/\s+/),lines=[],line="";words.forEach(w=>{if((line+" "+w).trim().length>18){lines.push(line);line=w}else line=(line+" "+w).trim()});if(line)lines.push(line);lines.slice(0,4).forEach((v,i)=>c.fillText(v,72,480+i*105));c.fillStyle="#d1fae5";c.font="500 30px Arial";c.fillText("Ideas that move communities forward.",72,1040)};draw();img.style.display="none";img.src="https://image.pollinations.ai/prompt/"+encodeURIComponent("Premium editorial square social media artwork based on "+(base.image_prompt||base.topic)+", emerald green and champagne gold palette, clean modern composition, no lettering") +"?width=1200&height=1200&nologo=true";img.onerror=()=>{img.style.display="none";canvas.style.display="block"};img.onload=()=>{img.style.display="block";canvas.style.display="none"};visual.append(img,canvas);card.appendChild(visual);const actions=document.createElement("div");actions.className="as-ai-actions";const makeBtn=(label,fn)=>{const b=document.createElement("button");b.type="button";b.className="as-ai-action";b.textContent=label;b.addEventListener("click",fn);return b};actions.append(makeBtn("Download Image",async()=>{try{let blob;try{const r=await fetch(img.src);if(!r.ok)throw Error();blob=await r.blob()}catch{blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"))}const u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download="air-snatcher-visual.png";a.click();setTimeout(()=>URL.revokeObjectURL(u),1200)}catch{const a=document.createElement("a");a.href=canvas.toDataURL("image/png");a.download="air-snatcher-visual.png";a.click()}}),makeBtn("Regenerate Visual",()=>{draw();img.style.display="none";canvas.style.display="block";img.src="https://image.pollinations.ai/prompt/"+encodeURIComponent("Alternative editorial artwork based on "+(base.image_prompt||base.topic)+" "+Date.now()+", green champagne branded social image") +"?width=1200&height=1200&nologo=true"}),makeBtn("Attach Image & Text to Form",e=>attachPackToForm(base,canvas,e.currentTarget,img)));card.appendChild(actions);const sw=platformNames.map(name=>{const b=document.createElement("button");b.type="button";b.textContent=name;b.dataset.platform=name;b.addEventListener("click",()=>{active=name;refresh()});switches.appendChild(b);return b});card.appendChild(switches);const copyBox=document.createElement("div");copyBox.className="as-ai-copy-box";const hook=document.createElement("strong"),body=document.createElement("p"),cta=document.createElement("p"),tags=document.createElement("p");copyBox.append(hook,body,cta,tags);card.appendChild(copyBox);const copyActions=document.createElement("div");copyActions.className="as-ai-actions";const copy=makeBtn("Copy Text",()=>navigator.clipboard?.writeText(postText(adaptPack(base,active)))),copyTags=makeBtn("Copy Tags",()=>navigator.clipboard?.writeText(tags.textContent));copyActions.append(copy,copyTags);card.appendChild(copyActions);const primary=document.createElement("button");primary.type="button";primary.className="as-ai-primary";primary.textContent="Use Post & Image in Form";primary.addEventListener("click",()=>attachPackToForm(base,canvas,primary,img));card.appendChild(primary);function refresh(){const p=adaptPack(base,active);hook.textContent=p.hook;body.textContent=p.body;cta.textContent=p.cta;tags.textContent=p.tags;sw.forEach(b=>b.classList.toggle("active",b.dataset.platform===active))}refresh();item.appendChild(card);}
 const isProviderFailure=message=>/both free ai text engines|quota|rate.?limit|provider.*unavailable|temporarily unavailable|service unavailable|429|502|503/i.test(String(message||""));

 async function sendMessage(text,voiceBlob=null){
  const content=String(text||"").trim();if((!content&&!voiceBlob)||busy)return;
  busy=true;send.disabled=true;input.disabled=true;panel.querySelector("#asAiMic").disabled=true;if(content){add("user",content);history.push({role:"user",content})}else add("user","🎙 Voice message recorded — transcribing…");const pending=document.createElement("div");pending.className="as-ai-msg assistant";pending.textContent="Thinking…";messages.appendChild(pending);messages.scrollTop=messages.scrollHeight;
   try{if(!voiceBlob&&contentIntent(content)){let pack=buildPack(content,pageContext()),engine="Smart Draft";try{const ai=await api("/api/ai-assistant/chat",{method:"POST",body:JSON.stringify({messages:[{role:"user",content}],page_context:pageContext()})});if(String(ai.reply||"").trim()&&!/quota|rate.?limit|temporarily unavailable|provider.*unavailable|429|502|503/i.test(ai.reply)){pack=parseAiReply(ai.reply,pack);pack.image_prompt=String(ai.image_prompt||"").trim();engine=ai.engine||"AI"}else if(ai.reply)throw Error("Free AI provider limit reached"); }catch(error){console.info("AIR SNATCHER content draft used local zero-cost fallback:",error?.message||error)}pending.remove();add("assistant","Your ready-to-publish post and visual are ready. Switch platforms above to adapt the copy.",{engine,pack});history.push({role:"assistant",content:pack.hook+" "+pack.body});return;}let payload;if(voiceBlob){payload=new FormData();payload.append("audio",voiceBlob,"voice.webm");payload.append("messages",JSON.stringify(history.slice(-10)));payload.append("page_context",JSON.stringify(pageContext()))}else payload=JSON.stringify({messages:history.slice(-10),page_context:pageContext()});const result=await api("/api/ai-assistant/chat",{method:"POST",body:payload});const reply=String(result.reply||"").trim();if(!reply)throw Error("AI returned an empty response.");if(isProviderFailure(reply))throw Error(reply);if(result.transcription){history.push({role:"user",content:result.transcription});pending.remove();add("assistant","Transcription: "+result.transcription+"\n\n"+reply,{engine:"Whisper Voice → "+(result.engine||"AI"),imageEngine:result.image_engine,images:result.images||[],imagePrompt:result.image_prompt,imageError:result.image_error})}else{pending.remove();add("assistant",reply,{engine:result.engine||"AI",imageEngine:result.image_engine,images:result.images||[],imagePrompt:result.image_prompt,imageError:result.image_error})}history.push({role:"assistant",content:reply})}
  catch(error){const raw=String(error?.message||"");pending.remove();const ctx=pageContext();const fallback=localReply(content||"Help me with this task",ctx);add("assistant",fallback,{engine:"Local guide"});history.push({role:"assistant",content:fallback});if(isProviderFailure(raw))console.info("AIR SNATCHER live AI is busy; local guidance was used.");}
  finally{busy=false;send.disabled=false;input.disabled=false;panel.querySelector("#asAiMic").disabled=false;input.focus();messages.scrollTop=messages.scrollHeight;}
 }
 panel.querySelector("#asAiMic").addEventListener("click",async()=>{const mic=panel.querySelector("#asAiMic");if(busy)return;if(mediaRecorder&&mediaRecorder.state==="recording"){mediaRecorder.stop();mic.textContent="🎙";mic.classList.remove("as-recording");mic.title="Record voice message";return}if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined"){add("assistant","Voice recording is not supported in this browser. Please use text chat.");return}try{const stream=await navigator.mediaDevices.getUserMedia({audio:true});audioChunks=[];mediaRecorder=new MediaRecorder(stream);mediaRecorder.ondataavailable=e=>{if(e.data.size)audioChunks.push(e.data)};mediaRecorder.onstop=()=>{stream.getTracks().forEach(t=>t.stop());const blob=new Blob(audioChunks,{type:mediaRecorder.mimeType||"audio/webm"});sendMessage("",blob)};mediaRecorder.start();mic.textContent="■";mic.classList.add("as-recording");mic.title="Stop recording and send";add("assistant","Recording… Tap the red stop button when you’re finished.");}catch(e){add("assistant","Microphone permission was not granted. Allow microphone access in your browser and try again.");}});
 form.addEventListener("submit",e=>{e.preventDefault();const value=input.value;input.value="";sendMessage(value)});
 input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();form.requestSubmit()}});
 welcome();
}
