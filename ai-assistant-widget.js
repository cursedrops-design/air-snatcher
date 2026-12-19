import{getApps,initializeApp}from"https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import{getAuth,onAuthStateChanged}from"https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

export async function mountAiCreatorForCurrentUser(){
 if(window.__airSnatcherAiAutoMount)return;
 window.__airSnatcherAiAutoMount=true;
 try{
  const configResponse=await fetch("/api/config",{cache:"no-store"});
  const config=await configResponse.json();
  if(!configResponse.ok||!config.firebase?.apiKey)return;
  const app=getApps().length?getApps()[0]:initializeApp(config.firebase);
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
 #asAiLauncher{position:fixed!important;right:max(18px,env(safe-area-inset-right));bottom:max(18px,env(safe-area-inset-bottom));z-index:1200;width:62px;height:62px;border:1px solid #fff;border-radius:50%;background:linear-gradient(145deg,#fff,#cbd5e1);color:#26384c;box-shadow:0 12px 32px #26384c38;font-size:25px;font-weight:900;cursor:pointer}
 #asAiPanel{position:fixed;right:22px;bottom:96px;z-index:1201;width:min(410px,calc(100vw - 28px));height:min(620px,calc(100dvh - 125px));display:none;flex-direction:column;overflow:hidden;border:1px solid #bdc8d5;border-radius:22px;background:linear-gradient(145deg,#fff,#f1f5f9);box-shadow:0 22px 65px #26384c35;color:#26384c}
 #asAiPanel.as-open{display:flex}
 #asAiPanel header{padding:15px 16px;background:linear-gradient(115deg,#26384c,#60748c 65%,#c4ced9);color:#fff;display:flex;align-items:center;justify-content:space-between;gap:10px}
 #asAiMessages{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:linear-gradient(180deg,#f8fafc,#e9eef4)}
 .as-ai-msg{max-width:90%;padding:11px 13px;border-radius:15px;font-size:13px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}
 .as-ai-msg.assistant{align-self:flex-start;background:#fff;border:1px solid #d5dde6;color:#26384c;border-bottom-left-radius:5px}
 .as-ai-msg.user{align-self:flex-end;background:linear-gradient(120deg,#40556e,#718096);color:#fff;border-bottom-right-radius:5px}
 #asAiSuggestions{display:flex;gap:7px;overflow-x:auto;padding:10px 12px;border-top:1px solid #d7dee7;background:#f8fafc}
 #asAiSuggestions button{white-space:nowrap;border:1px solid #c6d0dc;border-radius:999px;padding:7px 10px;font-size:11px;font-weight:700;color:#42546a;background:#fff}
 #asAiForm{display:flex;gap:8px;padding:11px;border-top:1px solid #d7dee7;background:#fff}
 #asAiInput{min-width:0;flex:1;resize:none;min-height:44px;max-height:110px;border:1px solid #c5ced8;border-radius:13px;padding:10px 12px;font-size:13px;color:#26384c;background:#f8fafc}
 #asAiSend{border:0;border-radius:12px;padding:0 15px;background:linear-gradient(120deg,#26384c,#718096);color:#fff;font-weight:800}
 #asAiFoot{font-size:10px;color:#64748b;padding:0 12px 9px;background:#fff}
 @media(max-width:520px){#asAiLauncher{right:max(14px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));width:58px;height:58px}#asAiPanel{right:8px;bottom:82px;width:calc(100vw - 16px);height:calc(100dvh - 100px);max-height:680px}}
 `;document.head.appendChild(style);
 const panel=document.createElement("section");panel.id="asAiPanel";panel.setAttribute("aria-label","AIR SNATCHER AI Creator chat");panel.innerHTML=`
 <header><div><div style="font-size:10px;letter-spacing:.16em;font-weight:900;opacity:.8">AIR SNATCHER</div><div style="font-size:17px;font-weight:900">AI Creator <span style="font-size:10px;font-weight:700;opacity:.8">● READY TO HELP</span></div></div><div style="display:flex;gap:6px"><button id="asAiNew" type="button" aria-label="New chat" title="New chat" style="border:1px solid #ffffff55;border-radius:9px;padding:6px 9px;color:white;background:#ffffff18">↻</button><button id="asAiClose" type="button" aria-label="Close chat" style="border:1px solid #ffffff55;border-radius:9px;padding:6px 10px;color:white;background:#ffffff18">✕</button></div></header>
 <div id="asAiMessages" role="log" aria-live="polite"></div>
 <div id="asAiSuggestions"><button type="button" data-prompt="Give me 5 fresh video ideas for my creator niche, with hooks.">Video ideas</button><button type="button" data-prompt="Write an engaging social media caption with relevant hashtags. Ask me for the topic if needed.">Write a caption</button><button type="button" data-prompt="Explain how to complete an AIR SNATCHER campaign task step by step.">Explain a task</button><button type="button" data-prompt="Help me make a 7-day content plan. Ask me for my niche if needed.">Content plan</button></div>
 <form id="asAiForm"><textarea id="asAiInput" rows="1" maxlength="3500" placeholder="Ask for ideas, scripts, captions or task help…" aria-label="Message AI Creator"></textarea><button id="asAiSend" type="submit">Send</button></form>
 <div id="asAiFoot">AI responses can be wrong. Review content before publishing. Free daily usage limits apply; no paid fallback.</div>`;
 document.body.appendChild(panel);
 const launcher=document.createElement("button");launcher.id="asAiLauncher";launcher.type="button";launcher.setAttribute("aria-label","Open AIR SNATCHER AI Creator");launcher.title="Ask AI Creator";launcher.textContent="✦";document.body.appendChild(launcher);
 const messages=panel.querySelector("#asAiMessages"),input=panel.querySelector("#asAiInput"),form=panel.querySelector("#asAiForm"),send=panel.querySelector("#asAiSend");let history=[],busy=false;
 const add=(role,content)=>{const item=document.createElement("div");item.className="as-ai-msg "+role;item.textContent=content;messages.appendChild(item);messages.scrollTop=messages.scrollHeight;};
 const welcome=()=>{messages.innerHTML="";add("assistant","Hi! I’m your AIR SNATCHER AI Creator. I can help with captions, video ideas, hooks, scripts, hashtags, SEO, content plans and understanding campaign tasks.\n\nWhat are you creating today?");};
 const open=()=>{panel.classList.add("as-open");launcher.style.display="none";input.focus()};
 const close=()=>{panel.classList.remove("as-open");launcher.style.display="block"};
 launcher.addEventListener("click",open);panel.querySelector("#asAiClose").addEventListener("click",close);
 panel.querySelector("#asAiNew").addEventListener("click",()=>{history=[];welcome();input.focus()});
 panel.querySelectorAll("[data-prompt]").forEach(b=>b.addEventListener("click",()=>{input.value=b.dataset.prompt;form.requestSubmit()}));
 async function sendMessage(text){
  const content=String(text||"").trim();if(!content||busy)return;
  busy=true;send.disabled=true;input.disabled=true;add("user",content);history.push({role:"user",content});const pending=document.createElement("div");pending.className="as-ai-msg assistant";pending.textContent="Thinking…";messages.appendChild(pending);messages.scrollTop=messages.scrollHeight;
  try{const result=await api("/api/ai-assistant/chat",{method:"POST",body:JSON.stringify({messages:history.slice(-10)})});const reply=String(result.reply||"").trim();if(!reply)throw Error("AI returned an empty response.");pending.textContent=reply;history.push({role:"assistant",content:reply});}
  catch(error){pending.textContent=error.message||"AI Creator is temporarily unavailable. Please try again later.";if(history[history.length-1]?.role==="user")history.pop();}
  finally{busy=false;send.disabled=false;input.disabled=false;input.focus();messages.scrollTop=messages.scrollHeight;}
 }
 form.addEventListener("submit",e=>{e.preventDefault();const value=input.value;input.value="";sendMessage(value)});
 input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();form.requestSubmit()}});
 welcome();
}
