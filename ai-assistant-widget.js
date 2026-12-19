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
    if(profile.role!=="USER"||profile.staff_role||profile.is_primary_super_admin)return;
    const api=async(path,options={})=>{
     const current=auth.currentUser;
     if(!current)throw Error("Please sign in again.");
     const idToken=await current.getIdToken();
     const result=await fetch(path,{...options,headers:{"Content-Type":"application/json",Accept:"application/json",...(options.headers||{}),Authorization:"Bearer "+idToken},cache:"no-store"});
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
 #asAiBackdrop{position:fixed;inset:0;z-index:1300;background:#11182770;backdrop-filter:blur(2px);opacity:0;visibility:hidden;transition:opacity .25s,visibility .25s}
 #asAiBackdrop.as-open{opacity:1;visibility:visible}
 #asAiPanel{position:fixed;left:0;top:0;bottom:0;z-index:1301;width:min(560px,100vw);height:100dvh;display:flex;flex-direction:column;overflow:hidden;border:0;border-right:1px solid #c3ceda;border-radius:0 22px 22px 0;background:linear-gradient(145deg,#fff,#f1f5f9);box-shadow:18px 0 65px #17283b38;color:#26384c;transform:translateX(-105%);transition:transform .28s cubic-bezier(.2,.75,.2,1);visibility:hidden}
 #asAiPanel.as-open{transform:translateX(0);visibility:visible}
 #asAiPanel header{padding:19px 20px;background:linear-gradient(115deg,#24364b,#50647c 58%,#8998a9);color:#fff;display:flex;align-items:center;justify-content:space-between;gap:10px}
 #asAiPanel header button{border:1px solid #ffffff55;border-radius:10px;padding:7px 11px;color:white;background:#ffffff18}
 #asAiContext{padding:15px 18px 13px;background:linear-gradient(120deg,#fff,#eaf0f6);border-bottom:1px solid #d7dee7}
 #asAiContext strong{display:block;font-size:13px;color:#26384c}
 #asAiContext p{margin-top:5px;font-size:12px;line-height:1.5;color:#64748b}
 #asAiMessages{flex:1;min-height:0;overflow-y:auto;padding:18px;display:flex;flex-direction:column;gap:12px;background:linear-gradient(180deg,#f8fafc,#e9eef4)}
 .as-ai-msg{max-width:94%;padding:12px 14px;border-radius:15px;font-size:13px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}
 .as-ai-msg.assistant{align-self:flex-start;background:#fff;border:1px solid #d5dde6;color:#26384c;border-bottom-left-radius:5px}
 .as-ai-msg.user{align-self:flex-end;background:linear-gradient(120deg,#40556e,#718096);color:#fff;border-bottom-right-radius:5px}
 #asAiSuggestions{display:flex;gap:7px;flex-wrap:wrap;padding:12px 15px;border-top:1px solid #d7dee7;background:#f8fafc}\n #asAiTools select:focus{outline:0;border-color:#8294a8;box-shadow:0 0 0 2px #94a3b833}
 #asAiSuggestions button{border:1px solid #c6d0dc;border-radius:999px;padding:8px 11px;font-size:11px;font-weight:750;color:#42546a;background:#fff}
 #asAiForm{display:flex;gap:9px;padding:13px 14px;border-top:1px solid #d7dee7;background:#fff}
 #asAiInput{min-width:0;flex:1;resize:none;min-height:48px;max-height:140px;border:1px solid #c5ced8;border-radius:13px;padding:12px;font-size:13px;color:#26384c;background:#f8fafc}
 #asAiSend{border:0;border-radius:12px;padding:0 18px;background:linear-gradient(120deg,#26384c,#718096);color:#fff;font-weight:850}
 #asAiFoot{font-size:10px;color:#64748b;padding:0 15px 12px;background:#fff}
 @media(max-width:560px){#asAiPanel{width:100vw;border-radius:0}#asAiPanel header{padding-top:max(17px,env(safe-area-inset-top))}#asAiForm{padding-bottom:max(13px,env(safe-area-inset-bottom))}#asAiLauncher{padding:0 11px;min-height:40px}}
 @media(prefers-reduced-motion:reduce){#asAiPanel,#asAiBackdrop{transition:none}}
 `;document.head.appendChild(style);
 const panel=document.createElement("section");panel.id="asAiPanel";panel.setAttribute("aria-label","AIR SNATCHER AI Creator assistant");panel.setAttribute("aria-hidden","true");
 panel.innerHTML=`
 <header><div><div style="font-size:10px;letter-spacing:.16em;font-weight:900;opacity:.8">AIR SNATCHER CREATOR NETWORK</div><div style="font-size:19px;font-weight:900;margin-top:3px">AI Creator Assistant</div><div style="font-size:11px;opacity:.8;margin-top:3px">Your workspace guide & creator coach</div></div><div style="display:flex;gap:7px"><button id="asAiNew" type="button" aria-label="New chat" title="New chat">↻</button><button id="asAiClose" type="button" aria-label="Close AI assistant">✕</button></div></header>
 <div id="asAiContext"><strong id="asAiContextTitle">You are in your workspace</strong><p id="asAiContextQuestion">What would you like to do here? Tell me what you need help with, and I’ll guide you step by step.</p></div>
 <div id="asAiTools" aria-label="AI content tools" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:12px 15px;background:#f8fafc;border-bottom:1px solid #d7dee7">
 <label style="display:grid;gap:5px;font-size:11px;font-weight:800;color:#526276">What are you creating?
 <select id="asAiMode" style="width:100%;min-width:0;border:1px solid #c6d0dc;border-radius:10px;padding:9px;background:white;color:#26384c;font-size:12px"><option value="general">General help</option><option value="social">Social media content</option><option value="marketplace">AIR SNATCHER campaign</option><option value="ecommerce">E-commerce product listing</option><option value="thumbnail">Thumbnail / product image brief</option></select></label>
 <label style="display:grid;gap:5px;font-size:11px;font-weight:800;color:#526276">Platform
 <select id="asAiPlatform" style="width:100%;min-width:0;border:1px solid #c6d0dc;border-radius:10px;padding:9px;background:white;color:#26384c;font-size:12px"><option value="auto">Auto detect / Other</option><option>YouTube</option><option>Instagram</option><option>TikTok</option><option>Facebook</option><option>Amazon</option><option>Flipkart</option><option>Meesho</option><option>Myntra</option><option>Shopify</option><option>Etsy</option><option>eBay</option><option>Walmart Marketplace</option><option>Snapdeal</option><option>AJIO</option><option>JioMart</option><option>WooCommerce</option><option>BigCommerce</option><option>Other marketplace</option></select></label>
 </div>
 <div id="asAiMessages" role="log" aria-live="polite"></div>
 <div id="asAiSuggestions"><button type="button" data-prompt="Explain this section to me step by step.">Explain this section</button><button type="button" data-prompt="What should I do next on this page?">What should I do next?</button><button type="button" data-prompt="Help me complete the task I am working on here.">Help with this task</button><button type="button" data-prompt="Create a complete product listing with an SEO title, key features, detailed description, search keywords and tags. Ask me for product details if needed.">Create product listing</button><button type="button" data-prompt="Create a platform-optimised campaign brief with title, description, deliverables, creator requirements and CTA.">Create campaign brief</button><button type="button" data-prompt="Create a YouTube-ready title, description, tags, keywords and thumbnail concept for my video.">YouTube SEO pack</button></div>
 <form id="asAiForm"><textarea id="asAiInput" rows="1" maxlength="3500" placeholder="Tell me what you want to do here…" aria-label="Message AI Creator"></textarea><button id="asAiSend" type="submit">Send</button></form>
 <div id="asAiFoot">AI guidance only — you stay in control of actions, submissions and publishing. Free daily usage limits apply.</div>`;
 document.body.appendChild(panel);
 const backdrop=document.createElement("div");backdrop.id="asAiBackdrop";backdrop.addEventListener("click",()=>close());document.body.appendChild(backdrop);
 const launcher=document.createElement("button");launcher.id="asAiLauncher";launcher.type="button";launcher.setAttribute("aria-label","Open AI Creator Assistant");launcher.title="Ask AI Creator";launcher.innerHTML='<span class="as-ai-spark" aria-hidden="true">✦</span><span>AI Assistant</span>';
 const bell=document.getElementById("notificationBell");
 if(bell?.parentElement){bell.parentElement.parentElement.insertBefore(launcher,bell.parentElement);}
 else{
  launcher.style.position="fixed";launcher.style.top="18px";launcher.style.right="18px";launcher.style.zIndex="1100";document.body.appendChild(launcher);
 }
 const messages=panel.querySelector("#asAiMessages"),input=panel.querySelector("#asAiInput"),form=panel.querySelector("#asAiForm"),send=panel.querySelector("#asAiSend");let history=[],busy=false,lastContext="";
 const pageContext=()=>{
  const path=location.pathname.split("/").pop()||"dashboard.html";
  const active=document.querySelector("aside nav .navlink.active,[aria-current='page'].navlink");
  const heading=document.querySelector("main>header h1")?.textContent?.trim()||document.querySelector("main h1")?.textContent?.trim()||document.title;
  const label=active?.textContent?.trim()||({ "dashboard.html":"Overview","marketplace.html":"Creator Marketplace","creator-feedback.html":"Creator Feedback","connect-accounts.html":"Social Accounts","rewards.html":"Creator Rewards","creator-onboarding.html":"Creator Onboarding"}[path]||heading);
  const section=document.querySelector("main section:not(.hidden) h2,main section:not(.hidden) h3")?.textContent?.trim();
  return {page:label,section:section||"",url:path,heading,content_mode:panel.querySelector("#asAiMode")?.value||"general",platform:panel.querySelector("#asAiPlatform")?.value||"auto"};
 };
 const contextLabel=ctx=>ctx.section?ctx.page+" · "+ctx.section:ctx.page;
 const welcome=()=>{const ctx=pageContext(),label=contextLabel(ctx);lastContext=label;panel.querySelector("#asAiContextTitle").textContent="You are in: "+label;panel.querySelector("#asAiContextQuestion").textContent="What would you like to do in this section? Tell me what you want to achieve or where you’re stuck, and I’ll guide you step by step.";messages.innerHTML="";add("assistant","Hi! I can guide you around "+label+".\n\nWhat are you trying to do here, or what would you like help understanding?");};
 const add=(role,content)=>{const item=document.createElement("div");item.className="as-ai-msg "+role;item.textContent=content;messages.appendChild(item);messages.scrollTop=messages.scrollHeight;};
 const open=()=>{const ctx=pageContext(),label=contextLabel(ctx);if(label!==lastContext||!history.length)welcome();panel.classList.add("as-open");backdrop.classList.add("as-open");panel.setAttribute("aria-hidden","false");document.body.style.overflow="hidden";input.focus();};
 const close=()=>{panel.classList.remove("as-open");backdrop.classList.remove("as-open");panel.setAttribute("aria-hidden","true");document.body.style.overflow="";launcher.focus();};
 launcher.addEventListener("click",open);panel.querySelector("#asAiClose").addEventListener("click",close);
 panel.querySelector("#asAiNew").addEventListener("click",()=>{history=[];welcome();input.focus()});
 panel.querySelectorAll("[data-prompt]").forEach(b=>b.addEventListener("click",()=>{input.value=b.dataset.prompt;form.requestSubmit()}));
 async function sendMessage(text){
  const content=String(text||"").trim();if(!content||busy)return;
  busy=true;send.disabled=true;input.disabled=true;add("user",content);history.push({role:"user",content});const pending=document.createElement("div");pending.className="as-ai-msg assistant";pending.textContent="Thinking…";messages.appendChild(pending);messages.scrollTop=messages.scrollHeight;
  try{const result=await api("/api/ai-assistant/chat",{method:"POST",body:JSON.stringify({messages:history.slice(-10),page_context:pageContext()})});const reply=String(result.reply||"").trim();if(!reply)throw Error("AI returned an empty response.");pending.textContent=reply;history.push({role:"assistant",content:reply});}
  catch(error){pending.textContent=error.message||"AI Creator is temporarily unavailable. Please try again later.";if(history[history.length-1]?.role==="user")history.pop();}
  finally{busy=false;send.disabled=false;input.disabled=false;input.focus();messages.scrollTop=messages.scrollHeight;}
 }
 form.addEventListener("submit",e=>{e.preventDefault();const value=input.value;input.value="";sendMessage(value)});
 input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();form.requestSubmit()}});
 welcome();
}
