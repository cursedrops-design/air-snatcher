import{getApps}from"https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import{getAuth,onAuthStateChanged}from"https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
let aiMountPromise=null;
export async function mountAiCreatorForCurrentUser(){
 if(aiMountPromise)return aiMountPromise;
 aiMountPromise=(async()=>{
  try{
   let app=null;
   for(let attempt=0;attempt<200&&!app;attempt++){
    app=getApps()[0]||null;
    if(!app)await new Promise(resolve=>setTimeout(resolve,50));
   }
   if(!app)throw Error("Secure sign-in is still initializing. Please try again.");
   const auth=getAuth(app);
   const user=auth.currentUser||await new Promise((resolve,reject)=>{
    let unsubscribe=()=>{};
    const timeout=setTimeout(()=>{unsubscribe();reject(Error("Sign-in is taking longer than expected. Please try again."));},12000);
    unsubscribe=onAuthStateChanged(auth,value=>{clearTimeout(timeout);unsubscribe();resolve(value);},error=>{clearTimeout(timeout);unsubscribe();reject(error)});
   });
   if(!user)throw Error("Please sign in to use AI Creator Assistant.");
   const token=await user.getIdToken();
   const response=await fetch("/api/me",{headers:{Authorization:"Bearer "+token,Accept:"application/json"},cache:"no-store"});
   const identity=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(identity.error||"Unable to verify your workspace.");
   const profile=identity.user||{};
   const isPrimaryOwner=profile.is_primary_super_admin===true||profile.role==="PRIMARY_SUPER_ADMIN";
   const isActiveStaff=!!profile.staff_role&&profile.staff_status==="ACTIVE";
   if(!isPrimaryOwner&&profile.role!=="USER"&&!isActiveStaff)throw Error("AI Creator Assistant is not available for this account.");
   if(profile.staff_role&&profile.staff_status!=="ACTIVE")throw Error("Your staff access is not active.");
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
   return true;
  }catch(error){aiMountPromise=null;console.warn("AIR SNATCHER AI Creator could not start:",error);throw error}
 })();
 return aiMountPromise;
}
export function mountAiCreator(api){
 if(document.getElementById("asAiLauncher"))return;
 const style=document.createElement("style");style.textContent=` .as-ai-markdown{white-space:normal;overflow-wrap:anywhere}.as-ai-markdown p{margin:0 0 8px}.as-ai-markdown h2,.as-ai-markdown h3,.as-ai-markdown h4,.as-ai-markdown h5,.as-ai-markdown h6{font-weight:700;margin:10px 0 6px;line-height:1.3}.as-ai-markdown ul,.as-ai-markdown ol{padding-left:22px;margin:6px 0}.as-ai-table-scroll{overflow-x:auto;margin:10px 0}.as-ai-markdown table{border-collapse:collapse;width:100%;font-size:inherit}.as-ai-markdown th,.as-ai-markdown td{border:1px solid #cbd5e1;padding:7px 9px;text-align:left;vertical-align:top}.as-ai-markdown th{background:#e2e8f0;color:#1e293b;font-weight:700}
 #asAiLauncher{display:inline-flex;align-items:center;gap:8px;min-height:42px;padding:0 14px;border:1px solid #d6e0ea;border-radius:13px;background:linear-gradient(125deg,#fff,#e4ebf3);color:#26384c;box-shadow:0 5px 16px #26384c18;font-size:13px;font-weight:850;cursor:pointer;white-space:nowrap}
 #asAiLauncher .as-ai-spark{font-size:19px;line-height:1}
 .as-ai-task-fill{margin-top:10px;border:1px solid #cbd5e1;border-radius:10px;background:#26384c;color:#fff;padding:9px 13px;font-size:12px;font-weight:850;cursor:pointer}
 .as-ai-task-fill:hover{background:#40556e}
 #asAiBackdrop{position:fixed;inset:0;z-index:10009;background:rgba(15,23,42,.13);backdrop-filter:blur(1px);opacity:0;visibility:hidden;pointer-events:none;transition:opacity .25s,visibility .25s}
 #asAiBackdrop.as-open{opacity:1;visibility:visible;pointer-events:auto}
 #asAiPanel{position:fixed;right:0;top:0;bottom:0;z-index:10010;width:min(410px,calc(100vw - 24px));max-width:410px;height:100dvh;display:flex;flex-direction:column;overflow:hidden;border:0;border-left:1px solid #c3ceda;border-radius:22px 0 0 22px;background:linear-gradient(145deg,#fff,#f1f5f9);box-shadow:-18px 0 65px #17283b38;color:#26384c;transform:translateX(105%);transition:transform .28s cubic-bezier(.2,.75,.2,1);visibility:hidden}
 #asAiPanel.as-open{transform:translateX(0);visibility:visible}
 #asAiPanel header{padding:19px 20px;background:linear-gradient(115deg,#24364b,#50647c 58%,#8998a9);color:#fff;display:flex;align-items:center;justify-content:space-between;gap:10px}
 #asAiPanel header button{border:1px solid #ffffff55;border-radius:10px;padding:7px 11px;color:white;background:#ffffff18}
 #asAiContext{padding:8px 15px;background:#f8fafc;border-bottom:1px solid #d7dee7}#asAiContext strong{display:inline-flex;align-items:center;padding:6px 10px;border:1px solid #dbe5ee;border-radius:999px;background:#fff;font-size:11px;color:#475569}#asAiContext p{display:none}
 #asAiContext strong{display:inline-flex;font-size:11px;color:#475569}
 #asAiContext p{display:none}
 #asAiMessages{flex:1;min-height:0;overflow-y:auto;padding:18px;display:flex;flex-direction:column;gap:12px;background:linear-gradient(180deg,#f8fafc,#e9eef4)}
 .as-ai-msg{max-width:94%;padding:12px 14px;border-radius:15px;font-size:13px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}
 .as-ai-msg.assistant{align-self:flex-start;background:#fff;border:1px solid #d5dde6;color:#26384c;border-bottom-left-radius:5px}
 .as-ai-msg.assistant a{color:#1557b0;text-decoration:underline;text-underline-offset:3px;text-decoration-thickness:1.5px;font-weight:700;cursor:pointer}
 .as-ai-msg.assistant a:hover,.as-ai-msg.assistant a:focus-visible{color:#0b3e86;text-decoration-thickness:2px}
 .as-ai-msg.assistant a:focus-visible{outline:2px solid #1557b0;outline-offset:2px;border-radius:2px}
 .as-ai-msg.user{align-self:flex-end;background:linear-gradient(120deg,#40556e,#718096);color:#fff;border-bottom-right-radius:5px}
 #asAiSuggestions{display:flex;gap:7px;flex-wrap:nowrap;overflow-x:auto;white-space:nowrap;padding:9px 12px;border-top:1px solid #d7dee7;background:#f8fafc;scrollbar-width:thin}#asAiSuggestions button{flex:0 0 auto}\n #asAiSuggestions button{border:1px solid #c6d0dc;border-radius:999px;padding:8px 11px;font-size:11px;font-weight:750;color:#42546a;background:#fff}
 #asAiForm{display:flex;align-items:flex-end;gap:9px;padding:13px 14px;border-top:1px solid #d7dee7;background:#fff}
 #asAiAttach{border:1px solid #c5ced8;border-radius:12px;min-width:42px;height:48px;background:#f1f5f9;color:#334155;font-size:22px;cursor:pointer}#asAiFileInput{display:none}#asAiAttachments{display:flex;flex-wrap:wrap;gap:6px;padding:7px 14px;background:#fff}#asAiAttachments:empty{display:none}.as-ai-file-chip{display:inline-flex;align-items:center;gap:6px;max-width:100%;padding:5px 8px;border:1px solid #cbd5e1;border-radius:999px;background:#f8fafc;color:#475569;font-size:10px}.as-ai-file-chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:190px}.as-ai-file-chip button{border:0;background:transparent;color:#64748b;font-weight:900;cursor:pointer}
 #asAiInput{min-width:0;flex:1;resize:none;box-sizing:border-box;line-height:1.45;min-height:48px;max-height:140px;border:1px solid #c5ced8;border-radius:13px;padding:12px;font-size:13px;color:#26384c;background:#f8fafc}
 #asAiSend{border:0;border-radius:12px;padding:0 18px;background:linear-gradient(120deg,#26384c,#718096);color:#fff;font-weight:850}\n #asAiMic{border:1px solid #c5ced8;border-radius:12px;min-width:46px;background:#f1f5f9;color:#334155;font-size:19px;cursor:pointer}\n #asAiMic.as-recording{background:#fee2e2;border-color:#ef4444;color:#b91c1c}\n .as-ai-meta{display:inline-flex;gap:6px;align-items:center;margin-bottom:7px;font-size:10px;font-weight:850;color:#526276}\n .as-ai-badge{padding:3px 7px;border-radius:999px;background:#e8eef5;border:1px solid #d4deea}\n .as-ai-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:12px;width:min(100%,520px)}\n .as-ai-option{min-width:0;padding:7px;border:1px solid #d5dde6;border-radius:11px;background:#fff;display:flex;flex-direction:column;gap:5px}\n .as-ai-option>strong{font-size:11px;color:#26384c}\n .as-ai-option-style{font-size:9px;line-height:1.3;color:#64748b;min-height:24px}\n .as-ai-image{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:7px;border:1px solid #d7dee7}\n .as-ai-source{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}\n .as-ai-hook-toggle{font-size:9px;display:flex;align-items:center;gap:3px;color:#475569}\n .as-ai-option .as-ai-download,.as-ai-option .as-ai-use{display:block;margin:2px 0 0;padding:7px 4px;text-align:center;font-size:9px;white-space:normal}\n @media(max-width:430px){.as-ai-options{grid-template-columns:1fr}.as-ai-option .as-ai-image{max-height:190px}}\n .as-ai-download{display:inline-block;margin-top:8px;padding:7px 10px;border-radius:8px;background:#334155;color:white;text-decoration:none;font-size:11px;font-weight:800}\n .as-ai-use{display:inline-block;margin:8px 0 0 7px;padding:7px 10px;border:1px solid #b8c5d4;border-radius:8px;background:#fff;color:#334155;font-size:11px;font-weight:800;cursor:pointer}

 .as-ai-content-card{width:min(100%,540px);margin-top:12px;padding:12px;border:1px solid #d7e1e9;border-radius:16px;background:#fff;box-shadow:0 8px 24px #24364b10;white-space:normal}
 .as-ai-pack-top,.as-ai-actions{display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin:8px 0}
 .as-ai-platform-switches{display:flex;flex-wrap:wrap;gap:6px;overflow-x:visible;padding:5px 0 10px;min-width:0;width:100%;box-sizing:border-box}
 .as-ai-platform-switches button{min-width:0;white-space:normal;overflow-wrap:anywhere;cursor:pointer;border:1px solid #d5dde6;border-radius:999px;padding:6px 9px;background:#f8fafc;color:#475569;font-size:10px;font-weight:800}
 .as-ai-platform-switches button.active{background:#e5f3eb;border-color:#83b99b;color:#14532d}
 .as-ai-visual-wrap{width:100%;aspect-ratio:1;overflow:hidden;border-radius:12px;background:#e8efe9;border:1px solid #d7e1e9}
 .as-ai-visual-preview,.as-ai-fallback-canvas{display:block;width:100%;height:100%;object-fit:cover}
 .as-ai-fallback-canvas{display:block}
 .as-ai-action{border:1px solid #cbd5e1;border-radius:9px;padding:8px 10px;background:#f8fafc;color:#334155;font-size:10px;font-weight:850}
 .as-ai-copy-box{padding:10px;border-radius:11px;background:#f8fafc;color:#334155;font-size:12px;line-height:1.55}
 .as-ai-copy-box strong{display:block;color:#0f172a;font-size:14px;margin-bottom:8px}
 .as-ai-files{display:grid;gap:9px;margin-top:12px;width:min(100%,540px)}
 .as-ai-file-card{border:1px solid #cbd5e1;border-radius:12px;background:#fff;padding:11px;min-width:0}
 .as-ai-file-name{font-size:12px;font-weight:900;color:#0f172a;overflow-wrap:anywhere}
 .as-ai-file-description{font-size:10px;color:#64748b;line-height:1.45;margin-top:4px}
 .as-ai-file-preview{margin-top:8px}
 .as-ai-file-preview summary{font-size:10px;font-weight:800;color:#475569;cursor:pointer}
 .as-ai-file-content{max-height:260px;overflow:auto;overflow-wrap:anywhere;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:9px;font-size:11px;line-height:1.5;color:#334155}.as-ai-file-content h2,.as-ai-file-content h3,.as-ai-file-content h4{margin:7px 0 4px}.as-ai-file-content p{margin:3px 0}.as-ai-file-content table{font-size:10px}
 .as-ai-file-download{display:inline-block;margin-top:9px;padding:8px 11px;border:0;border-radius:8px;background:#334155;color:#fff;font-size:10px;font-weight:900;cursor:pointer}
 .as-ai-file-download:disabled{opacity:.6;cursor:wait}
 .as-ai-file-status{font-size:10px;color:#9a3412;margin-top:6px}
 .as-ai-copy-box p{white-space:pre-wrap;margin:7px 0;color:#475569}
 .as-ai-primary{width:100%;margin-top:10px;padding:11px;border:0;border-radius:10px;background:linear-gradient(120deg,#075c43,#0f766e);color:white;font-size:12px;font-weight:900}
 .as-ai-msg.user .as-ai-task-fill,.as-ai-msg.user .as-ai-use{display:none!important}
\n #asAiFoot{font-size:10px;color:#64748b;padding:0 15px 12px;background:#fff}
 @media(max-width:560px){#asAiPanel{width:100vw;max-width:100vw;border-radius:0}#asAiPanel header{padding-top:max(17px,env(safe-area-inset-top))}#asAiForm{padding-bottom:max(13px,env(safe-area-inset-bottom))}#asAiLauncher{padding:0 11px;min-height:40px}}
 @media(prefers-reduced-motion:reduce){#asAiPanel,#asAiBackdrop{transition:none}}
 `;document.head.appendChild(style);
 const panel=document.createElement("section");panel.id="asAiPanel";panel.setAttribute("aria-label","AIR SNATCHER AI Creator assistant");panel.setAttribute("aria-hidden","true");
 panel.innerHTML=`
 <header><div><div style="font-size:10px;letter-spacing:.16em;font-weight:900;opacity:.8">AIR SNATCHER CREATOR NETWORK</div><div style="font-size:19px;font-weight:900;margin-top:3px">AI Creator Assistant</div><div style="font-size:11px;opacity:.8;margin-top:3px">Your workspace guide & creator coach</div></div><div style="display:flex;gap:7px"><button id="asAiNew" type="button" aria-label="New chat" title="New chat">New Chat</button><button id="asAiClear" type="button" aria-label="Clear chat" title="Clear chat">Clear</button><button id="asAiClose" type="button" aria-label="Close AI assistant">✕</button></div></header>
 <div id="asAiContext"><strong id="asAiContextTitle">Context: Workspace</strong></div>
 <label style="display:flex;align-items:center;gap:8px;padding:8px 16px;font-size:12px;color:#475569;background:#f8fafc;border-bottom:1px solid #e2e8f0"><input id="asAiMemory" type="checkbox" style="accent-color:#334155"> Remember this conversation for 30 days (optional)</label>
 <div id="asAiMessages" role="log" aria-live="polite"></div>
 <div id="asAiSuggestions" aria-label="AI workflow shortcuts"><button type="button" data-prompt="Create a social media post and a matching image about: ">Post + Image</button><button type="button" data-prompt="Create a complete campaign brief for: ">Campaign Brief</button><button type="button" data-prompt="Create a scroll-stopping hook, social post and relevant hashtags about: ">Hook &amp; Hashtags</button><button type="button" data-prompt="Create a detailed social media thread or carousel about: ">Thread / Carousel</button><button type="button" data-prompt="Create a complete YouTube SEO pack for a video about: ">YouTube SEO Pack</button><button type="button" data-prompt="Act as a senior website UI/UX review team using rigorous Impeccable, UIUX Pro Max and Hallmark-style design criteria. Review this page or design brief for usability, accessibility, responsive layout, visual hierarchy and generic patterns. Give prioritized, actionable fixes. Context: ">UI/UX Review</button><button type="button" data-prompt="Act as a senior web developer. Help implement the requested website change with minimal, safe, production-ready code. Preserve existing architecture and UI, identify exact files and tests, and never claim code was deployed. Request: ">Website Coding</button><button type="button" data-prompt="Create a clear Mermaid diagram for this system or process. Include a concise explanation and valid Mermaid source. Topic: ">Diagram Design</button><button type="button" data-prompt="Rewrite the following text to sound natural, clear and human while preserving its meaning, facts and tone. Do not add claims. Text: ">Humanizer</button><button type="button" data-prompt="Research this question carefully. Separate verified facts from uncertainty, cite real sources when available, and never invent links or current facts. Question: ">Web Research</button><button type="button" data-prompt="Research developments from the last 30 days on this topic. Use dated, verifiable sources and clearly state the date range; if live search is unavailable, say so instead of inventing recent findings. Topic: ">Last 30 Days</button><button type="button" data-prompt="Help design a compliant web-scraping workflow using the Python Scrapling framework. Provide code and safeguards for robots.txt, terms, rate limits, privacy and data minimization. Do not claim to run a scraper or fetch a site from this chat. Target and goal: ">Scrapling Guide</button><button type="button" data-prompt="Help design an Onyx knowledge-base setup for these documents and questions. Explain the architecture, ingestion, access controls and deployment requirements. Do not claim an Onyx instance is connected or hosted. Knowledge-base goal: ">Onyx Setup Guide</button></div>
 <div id="asAiAttachments" aria-live="polite"></div><form id="asAiForm"><input id="asAiFileInput" type="file" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" multiple><button id="asAiAttach" type="button" title="Attach PDF, DOCX or TXT files" aria-label="Attach files">＋</button><textarea id="asAiInput" rows="1" maxlength="3500" placeholder="Tell me what you want to do here…" aria-label="Message AI Creator"></textarea><button id="asAiMic" type="button" title="Record voice message" aria-label="Record voice message">🎙</button><button id="asAiSend" type="submit">Send</button></form>
 <div id="asAiFoot">AI guidance only — you stay in control of actions, submissions and publishing.</div>`;
 document.body.appendChild(panel);
 const backdrop=document.createElement("div");backdrop.id="asAiBackdrop";backdrop.addEventListener("click",()=>close());document.body.appendChild(backdrop);
 const launcher=document.createElement("button");launcher.id="asAiLauncher";launcher.type="button";launcher.setAttribute("aria-label","Open AI Creator Assistant");launcher.title="Ask AI Creator";launcher.innerHTML='<span class="as-ai-spark" aria-hidden="true">✦</span><span>AI Assistant</span>';
 const externalLauncher=document.getElementById("earnAiAssistantTrigger");
 const bell=document.getElementById("notificationBell");
 if(externalLauncher){launcher.remove()}
 else if(bell?.parentElement){bell.parentElement.parentElement.insertBefore(launcher,bell.parentElement);}
 else{launcher.style.position="fixed";launcher.style.top="18px";launcher.style.right="18px";launcher.style.zIndex="1100";document.body.appendChild(launcher);}
 const trigger=externalLauncher||launcher;
 const messages=panel.querySelector("#asAiMessages"),input=panel.querySelector("#asAiInput"),form=panel.querySelector("#asAiForm"),send=panel.querySelector("#asAiSend");let history=[],busy=false,lastContext="",mediaRecorder=null,audioChunks=[],assistantMessageCount=0;
 const fileInput=panel.querySelector("#asAiFileInput"),attachButton=panel.querySelector("#asAiAttach"),attachmentTray=panel.querySelector("#asAiAttachments");let selectedFiles=[];let pdfModulePromise=null,mammothModulePromise=null;
 const renderAttachments=()=>{attachmentTray.innerHTML="";selectedFiles.forEach((file,index)=>{const chip=document.createElement("span");chip.className="as-ai-file-chip";const name=document.createElement("span");name.textContent=file.name;const remove=document.createElement("button");remove.type="button";remove.textContent="×";remove.setAttribute("aria-label","Remove "+file.name);remove.addEventListener("click",()=>{selectedFiles.splice(index,1);renderAttachments()});chip.append(name,remove);attachmentTray.appendChild(chip)})};
 const extractOneFile=async file=>{const ext=file.name.split(".").pop().toLowerCase();if(ext==="txt")return await file.text();if(ext==="pdf"){if(!pdfModulePromise)pdfModulePromise=import("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs");const pdfjs=await pdfModulePromise;pdfjs.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs";const pdf=await pdfjs.getDocument({data:await file.arrayBuffer()}).promise;const pages=[];for(let pageNo=1;pageNo<=Math.min(pdf.numPages,60);pageNo++){const page=await pdf.getPage(pageNo);const content=await page.getTextContent();pages.push(content.items.map(item=>item.str||"").join(" "));if(pages.join("\n").length>22000)break}return pages.join("\n").slice(0,22000)}if(ext==="docx"){if(!mammothModulePromise)mammothModulePromise=import("https://esm.sh/mammoth@1.9.0");const mod=await mammothModulePromise;const mammoth=mod.default||mod;const result=await mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()});return String(result.value||"").slice(0,22000)}throw Error("Only PDF, DOCX and TXT files are supported.")};
 const extractAttachments=async files=>{if(!files.length)return "";const sections=[];let total=0;for(const file of files){const text=String(await extractOneFile(file)).replace(/\u0000/g,"").trim();if(!text)throw Error(file.name+" contains no extractable text. Scanned PDFs need OCR and are not supported yet.");const room=40000-total;if(room<=0)break;const excerpt=text.slice(0,room);sections.push("FILE: "+file.name+"\n"+excerpt);total+=excerpt.length}return sections.join("\n\n--- NEXT FILE ---\n\n").slice(0,40000)};
 attachButton.addEventListener("click",()=>fileInput.click());fileInput.addEventListener("change",()=>{for(const file of Array.from(fileInput.files||[])){const ext=file.name.split(".").pop().toLowerCase();if(!["pdf","docx","txt"].includes(ext)){add("assistant","Unsupported file: "+file.name+". Please choose PDF, DOCX or TXT.");continue}if(file.size>5*1024*1024){add("assistant",file.name+" is larger than the 5 MB per-file limit.");continue}if(selectedFiles.length>=3){add("assistant","You can attach up to 3 files per message.");break}selectedFiles.push(file)}fileInput.value="";renderAttachments()});
 const pageContext=()=>{
  const path=location.pathname.split("/").pop()||"dashboard.html";
  const active=document.querySelector(".as-rail-flyout a.active,aside nav .navlink.active,[aria-current='page'].navlink");
  const heading=document.querySelector("main>header h1")?.textContent?.trim()||document.querySelector("main h1")?.textContent?.trim()||document.title;
  const label=active?.textContent?.trim()||({ "dashboard.html":"Overview","marketplace.html":"Creator Marketplace","creator-feedback.html":"Creator Feedback","connect-accounts.html":"Social Accounts","rewards.html":"Creator Rewards","creator-onboarding.html":"Creator Onboarding"}[path]||heading);
  const hashId=decodeURIComponent((location.hash||"").slice(1));const hashTarget=hashId?document.getElementById(hashId):null;const sectionRoot=hashTarget?.closest("section")||hashTarget||document.querySelector("main section:not(.hidden)");const section=sectionRoot?.querySelector("h2,h3")?.textContent?.trim()||sectionRoot?.getAttribute("aria-label")||"";
  if(path.includes("earn-center")){const category=document.querySelector('#createForm [name="category"]')?.value||"",platformValue=document.querySelector('#createForm [name="platform"]')?.value||"YouTube";return {page:"Earn Center",section:"Create a task",url:path,heading:"Earn Center",content_mode:"marketplace",platform:"auto",work_category:category,task_context:"Create an earning task"};}
  return {page:label,section:section||"",url:path,heading,content_mode:"general",platform:"auto"};
 };
 const contextLabel=ctx=>ctx.section?ctx.page+" · "+ctx.section:ctx.page;
 const welcome=()=>{const ctx=pageContext(),label=contextLabel(ctx);lastContext=label;panel.querySelector("#asAiContextTitle").textContent="Context: "+label.replace(" · "," • ");messages.innerHTML="";assistantMessageCount=0;add("assistant","Hi! I can guide you around "+label+".\n\nWhat are you trying to do here, or what would you like help understanding?",{isWelcome:true});};
  const normalizeDocumentText=value=>{
   let t=String(value??"").replace(/\r\n?/g,"\n");
   if(!t.includes("\n")&&t.includes("\\n"))t=t.replace(/\\n/g,"\n");
   return t.replace(/\\([*_|#])/g,"$1");
  };
  const renderMessageText=(container,value)=>{
   const source=normalizeDocumentText(value);
   const inline=(parent,text)=>{
    const pattern=/(\*\*([^*\n]+)\*\*|__([^_\n]+)__|\x60([^\x60\n]+)\x60|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\))/g;
    let last=0,m;
    while((m=pattern.exec(text))){
     parent.appendChild(document.createTextNode(text.slice(last,m.index)));
     if(m[5]){const a=document.createElement("a");a.textContent=m[5];a.href=m[6];a.target="_blank";a.rel="noopener noreferrer";parent.appendChild(a);}
     else{const el=document.createElement(m[4]?"code":"strong");el.textContent=m[2]||m[3]||m[4];parent.appendChild(el);}
     last=pattern.lastIndex;
    }
    parent.appendChild(document.createTextNode(text.slice(last)));
   };
   const cells=line=>line.trim().replace(/^\\||\\|$/g,"").split("|").map(value=>String(value??"").replace(/\\*\\*|__|\\x60|~~/g,"").replace(/^\\s*(?:[•●▪◦‣⁃]+\\s*|[-–—]\\s+)/,"").replace(/\\s+(?:[•●▪◦‣⁃]+|[-–—])\\s*$/,"").trim());
   const separator=line=>/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line||"");
   const lines=source.split("\n");container.classList.add("as-ai-markdown");
   for(let i=0;i<lines.length;i++){
    const line=lines[i].trim();if(!line)continue;
    if(line.includes("|")&&separator(lines[i+1])){
     const table=document.createElement("table"),head=document.createElement("thead"),body=document.createElement("tbody");
     const row=(values,header)=>{const tr=document.createElement("tr");values.forEach(v=>{const td=document.createElement(header?"th":"td");inline(td,v);tr.appendChild(td)});return tr};
     head.appendChild(row(cells(line),true));i++;
     while(i+1<lines.length&&lines[i+1].includes("|")&&lines[i+1].trim())body.appendChild(row(cells(lines[++i]),false));
     table.append(head,body);const scroll=document.createElement("div");scroll.className="as-ai-table-scroll";scroll.appendChild(table);container.appendChild(scroll);continue;
    }
    const h=line.match(/^(#{1,6})\s+(.+)$/);
    if(h){const el=document.createElement("h"+Math.min(6,h[1].length+1));inline(el,h[2]);container.appendChild(el);continue;}
    const bullet=line.match(/^([-*+]|\d+[.)])\s+(.+)$/);
    if(bullet){const ordered=/^\d/.test(bullet[1]),tag=ordered?"ol":"ul";let list=container.lastElementChild;if(!list||list.tagName.toLowerCase()!==tag){list=document.createElement(tag);container.appendChild(list)}const li=document.createElement("li");inline(li,bullet[2]);list.appendChild(li);continue;}
    const p=document.createElement("p");inline(p,line);container.appendChild(p);
   }
  };
  const loadPdfLibrary=()=>{
   if(window.jspdf?.jsPDF)return Promise.resolve(window.jspdf.jsPDF);
   if(window.__airSnatcherPdfLibrary)return window.__airSnatcherPdfLibrary;
   window.__airSnatcherPdfLibrary=new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
    script.crossOrigin="anonymous";
    script.onload=()=>{if(window.jspdf?.jsPDF)resolve(window.jspdf.jsPDF);else{delete window.__airSnatcherPdfLibrary;reject(Error("PDF library did not initialize."));}};
    script.onerror=()=>{delete window.__airSnatcherPdfLibrary;reject(Error("PDF export library could not be loaded."));};
    document.head.appendChild(script);
   });
   return window.__airSnatcherPdfLibrary;
  };
  const makePdfBlob=async content=>{
   const JsPDF=await loadPdfLibrary();
   const pdf=new JsPDF({orientation:"portrait",unit:"pt",format:"a4",compress:true});
   const W=pdf.internal.pageSize.getWidth(),H=pdf.internal.pageSize.getHeight();
   const invoiceDocument=/\b(invoice|purchase order)\b/i.test(normalizeDocumentText(content).split("\n").slice(0,10).join(" "));
   const left=invoiceDocument?30:42,right=W-(invoiceDocument?30:42),top=invoiceDocument?26:38,bottom=H-(invoiceDocument?30:42),width=right-left;
   let y=top;const pageHasContent=[false];
   // Reset PDF character spacing explicitly before each text operation.
   const drawText=(value,x,y,options={})=>{pdf.setCharSpace(0);pdf.internal.write("0 Tc\n");pdf.setTextColor(31,41,55);pdf.text(value,x,y,options);};
   const font=(size=11,bold=false,mono=false)=>{
    pdf.setFont(mono?"courier":"helvetica",bold?"bold":"normal");
    pdf.setFontSize(size);pdf.setCharSpace(0);pdf.setTextColor(31,41,55);
   };
   const currencyCodes={"₹":"INR","€":"EUR","£":"GBP","¥":"JPY","₩":"KRW","₽":"RUB","₺":"TRY","฿":"THB","₫":"VND","₴":"UAH","₦":"NGN","₱":"PHP","₲":"PYG","₪":"ILS","₡":"CRC","₭":"LAK","₮":"MNT","₸":"KZT","د.إ":"AED","﷼":"SAR","₨":"INR","$":"USD"};
   const clean=v=>String(v??"").replace(/[₹€£¥₩₽₺฿₫₴₦₱₲₪₡₭₮₸$]|د\.إ|﷼|₨/g,symbol=>currencyCodes[symbol]||"").replace(/\u00a0|\u202f/g," ").replace(/!\[([^\]]*)\]\([^)]+\)/g,"$1").replace(/\[([^\]]+)\]\(([^)]+)\)/g,"$1 ($2)").replace(/\*\*|__|\x60|~~/g,"").replace(/<[^>]*>/g,"").replace(/[\u2010-\u2015\u2212]/g,"-").replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/\s+/g," ").trim();
   const wrap=(value,max)=>{
    if(max<=0)throw Error("Invalid PDF text width");
    const out=[];let line="";
    for(const word of clean(value).split(" ")){
     const candidate=line?line+" "+word:word;
     if(pdf.getTextWidth(candidate)<=max){line=candidate;continue;}
     if(line){out.push(line);line="";}
     for(const ch of word){
      if(line&&pdf.getTextWidth(line+ch)>max){out.push(line);line="";}
      line+=ch;
     }
    }
    if(line||!out.length)out.push(line);
    return out;
   };
   const page=()=>{pdf.addPage();pageHasContent.push(false);y=top;};
   const ensure=h=>{if(y+h>bottom)page();};
   const gap=h=>{y=Math.min(bottom,y+h);};
   const write=(value,{size=invoiceDocument?9.5:11,bold=false,indent=0,marker="",mono=false}={})=>{
    font(size,bold,mono);
    const markerWidth=marker?Math.max(16,pdf.getTextWidth(marker)+7):0;
    const x=left+indent+markerWidth,lines=wrap(value,right-x-2),leading=size*(invoiceDocument?1.2:1.32);
    for(let i=0;i<lines.length;i++){
     ensure(leading);font(size,bold,mono);
     if(i===0&&marker)drawText(marker,left+indent,y+size,{align:"left"});
     drawText(lines[i],x,y+size,{align:"left"});pageHasContent[pdf.internal.getCurrentPageInfo().pageNumber-1]=true;y+=leading;
    }
   };
   const cells=line=>line.trim().replace(/^\||\|$/g,"").split("|").map(value=>clean(value).replace(/^\s*(?:[•●▪◦‣⁃]+\s*|[-–—]\s+)/,"").replace(/\s+(?:[•●▪◦‣⁃]+|[-–—])\s*$/,"").trim());
   const separator=line=>/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
   const table=inputRows=>{
    let rows=inputRows.map(row=>row.slice());
    // Remove the legacy auto-number column at the renderer boundary, not just in invoice parsing.
    if(invoiceDocument&&rows.length&&/^#$/i.test(String(rows[0][0]||"").trim()))rows=rows.map(row=>row.slice(1));
    const n=Math.max(...rows.map(r=>r.length)),pad=invoiceDocument?3:5,size=invoiceDocument?9.5:9.5,leading=invoiceDocument?10.8:12.5;
    const header=rows[0],numeric=Array.from({length:n},(_,i)=>/^(qty|quantity|rate|unit price|unit cost|tax|tax amount|vat|gst|amount|subtotal|sub total|grand total|total|line total|price|discount|balance due|total due)\b/i.test((header[i]||"").trim()));
    const weights=Array.from({length:n},(_,i)=>/^(qty|quantity|item no\.?|no\.?|sl\.?\s*no\.?|serial\s*no\.?|#)$/i.test(header[i]||"")?1.15:numeric[i]?1.45:/description|details|product|service/i.test(header[i]||"")?4.2:1.7);
    const sum=weights.reduce((a,b)=>a+b,0),ws=weights.map(v=>width*v/sum);
    if(invoiceDocument&&/^#$/i.test((header[0]||"").trim())&&n>1){const first=35,remaining=width-first,rest=weights.slice(1).reduce((a,b)=>a+b,0);ws[0]=first;for(let j=1;j<n;j++)ws[j]=remaining*weights[j]/rest;}
    ws[n-1]=width-ws.slice(0,-1).reduce((a,b)=>a+b,0);
    if(ws.some(w=>w<2*pad+size))throw Error("Too many PDF table columns");
    const measure=(row,bold)=>{
     font(size,bold);
     const cols=ws.map((w,i)=>wrap(row[i]||"",w-2*pad-2));
     return {cols,h:Math.max(...cols.map(c=>c.length))*leading+2*pad};
    };
    const head=measure(header,true),body=rows.slice(1).map(r=>{const total=r.some(v=>/^(grand\s+total|total|subtotal|sub\s+total|tax|gst)\b/i.test(v));return {...measure(r,total),emphasis:total};});
    if(head.h+Math.max(0,...body.map(r=>r.h))>bottom-top)throw Error("PDF table row exceeds page height");
    const draw=(row,bold)=>{
     let x=left;
     row.cols.forEach((lines,i)=>{
      const w=ws[i];pdf.setFillColor(...(bold?[235,241,247]:[255,255,255]));
      pdf.setDrawColor(190,200,210);pdf.setLineWidth(.5);pdf.rect(x,y,w,row.h,"FD");
      font(size,bold);
      const centered=/^#$/i.test((header[i]||"").trim());lines.forEach((line,j)=>drawText(line,centered?x+w/2:numeric[i]?x+w-pad:x+pad,y+pad+size+j*leading,{align:centered?"center":numeric[i]?"right":"left"}));
      x+=w;
     });pageHasContent[pdf.internal.getCurrentPageInfo().pageNumber-1]=true;y+=row.h;
    };
    ensure(head.h+(body[0]?.h||0));draw(head,true);
    for(const row of body){if(y+row.h>bottom){page();draw(head,true);}draw(row,!!row.emphasis);}
    gap(invoiceDocument?6:12);
   };
   const lines=normalizeDocumentText(content).replace(/\s+$/,"").split("\n");let code=false;
   const invoice=invoiceDocument;

   const renderStructuredInvoice=sourceLines=>{
    const sections={},all=[];
    let section="General",itemRows=[];
    const strip=v=>clean(String(v||"").replace(/^\s*[-*+]\s*/,"").replace(/^\*\*|\*\*$/g,""));
    const placeholder=v=>/^\s*\[[^\]]+\]\s*$/.test(String(v||"").trim())||/^\s*(?:fill\s+in|add\s+your|insert|your\s+(?:company|client|bank|account)|not\s+provided)\b/i.test(String(v||"").trim());
    const keep=v=>{const s=strip(v);return s&&!placeholder(s)&&!/\b(?:IBAN|SWIFT|BIC|IFSC|Account Number)\s*:\s*\[?/i.test(s);};
    for(let i=0;i<sourceLines.length;i++){
     const raw=sourceLines[i].trim(),heading=raw.match(/^#{1,4}\s+(.+)$/);
     if(heading){section=strip(heading[1]).toLowerCase();sections[section]??=[];continue;}
     if(!raw)continue;
     all.push(raw);sections[section]??=[];
     if(raw.includes("|")&&i+1<sourceLines.length&&separator(sourceLines[i+1])){
      const rows=[cells(raw)];i++;
      while(i+1<sourceLines.length&&sourceLines[i+1].includes("|")&&sourceLines[i+1].trim())rows.push(cells(sourceLines[++i]));
      if(["items","item details","particulars","description"].includes(section)||!itemRows.length)itemRows=rows;
      sections[section].push("__TABLE__");continue;
     }
     sections[section].push(raw);
    }
    const valueFor=label=>{
     const re=new RegExp("^\\s*(?:\\*\\*)?"+label+"(?:\\*\\*)?\\s*[:#-]\\s*(.*)$","i");
     const line=all.find(v=>re.test(v.replace(/\*\*/g,"")));
     if(!line)return "";
     const m=line.replace(/\*\*/g,"").match(re);return keep(m?.[1])?strip(m[1]):"";
    };
    const sectionLines=name=>(sections[name]||[]).filter(v=>v!=="__TABLE__"&&keep(v)).map(strip);
    const seller=sectionLines("seller"),bill=sectionLines("bill to").length?sectionLines("bill to"):sectionLines("buyer"),ship=sectionLines("ship to");
    const payment=sectionLines("payment details").length?sectionLines("payment details"):sectionLines("payment instructions");
    const invoiceNo=valueFor("Invoice\\s*(?:No\\.?|Number|#)")||valueFor("Invoice\\s*ID");
    const invoiceDate=valueFor("Invoice\\s*Date|Date");
    const dueDate=valueFor("Due\\s*Date");
    const terms=valueFor("Payment\\s*Terms|Terms");
    const amountWords=valueFor("Amount\\s*Chargeable\\s*\\(in words\\)|Amount\\s*in\\s*Words");
    const totals=[];
    for(const raw of all){const m=raw.replace(/\*\*/g,"").match(/^\s*(Subtotal|Sub\s*total|Tax(?:\s*\([^)]*\))?|GST|VAT|Grand\s*Total|Total)\s*[:|-]\s*(.+)$/i);if(m&&keep(m[2]))totals.push([strip(m[1]),strip(m[2])]);}
    const totalValue=(totals.find(x=>/^grand\s*total$/i.test(x[0]))||totals.find(x=>/^total$/i.test(x[0]))||[])[1]||"";
    const drawBox=(x,topY,w,h,title,bodyLines,opts={})=>{
     pdf.setDrawColor(148,163,184);pdf.setLineWidth(.6);pdf.setFillColor(255,255,255);pdf.rect(x,topY,w,h,"FD");
     const titleH=opts.titleH||15;pdf.setFillColor(241,245,249);pdf.rect(x,topY,w,titleH,"F");
     pdf.setDrawColor(203,213,225);pdf.line(x,topY+titleH,x+w,topY+titleH);
     font(8.8,true);drawText(title,x+6,topY+11);
     let yy=topY+titleH+10;
     for(const item of bodyLines){const lines=wrap(item,w-12);font(opts.fontSize||9.2,false);for(const ln of lines){if(yy>topY+h-3)break;drawText(ln,x+6,yy);yy+=(opts.leading||10.2);}}
    };
    const boxHeight=(arr,w,min=34)=>Math.max(min,17+arr.reduce((n,v)=>n+wrap(v,w-12).length*10.2,0)+4);
    // Compact 2-column header: Seller / Bill To / Ship To stacked on the left;
    // Invoice Details is a single bordered metadata panel on the right.
    font(14,true);drawText("INVOICE",left,y+13);y+=19;
    const colGap=8,metaW=Math.min(205,width*.39),leftW=width-metaW-colGap,headY=y;
    const sellerH=boxHeight(seller,leftW,35),billH=boxHeight(bill,leftW,35),shipH=ship.length?boxHeight(ship,leftW,35):0;
    const stackGap=5,leftStackH=sellerH+stackGap+billH+(ship.length?stackGap+shipH:0),metaH=Math.max(84,leftStackH);
    let ly=headY;
    drawBox(left,ly,leftW,sellerH,"Seller",seller);ly+=sellerH+stackGap;
    drawBox(left,ly,leftW,billH,"Buyer (Bill To)",bill);ly+=billH+stackGap;
    if(ship.length)drawBox(left,ly,leftW,shipH,"Ship To",ship);
    const mx=left+leftW+colGap,cellW=metaW/2,metaTitleH=17,metaRowH=(metaH-metaTitleH)/2;
    pdf.setDrawColor(148,163,184);pdf.setLineWidth(.6);pdf.setFillColor(255,255,255);pdf.rect(mx,headY,metaW,metaH,"FD");
    pdf.setFillColor(241,245,249);pdf.rect(mx,headY,metaW,metaTitleH,"F");
    pdf.setDrawColor(203,213,225);pdf.line(mx,headY+metaTitleH,mx+metaW,headY+metaTitleH);
    font(8.8,true);drawText("Invoice Details",mx+6,headY+11);
    const metadata=[["Invoice No.",invoiceNo],["Date",invoiceDate],["Due Date",dueDate],["Payment Terms",terms]];
    metadata.forEach((pair,i)=>{const col=i%2,row=Math.floor(i/2),xx=mx+col*cellW,yy=headY+metaTitleH+row*metaRowH;if(col)pdf.line(xx,yy,xx,yy+metaRowH);if(row)pdf.line(xx,yy,mx+metaW,yy);font(8.2,true);drawText(pair[0],xx+5,yy+10);font(9.2,false);const val=pair[1]||"—";wrap(val,cellW-10).slice(0,2).forEach((t,j)=>drawText(t,xx+5,yy+21+j*9));});
    y=headY+metaH+7;
    if(itemRows.length>1){
     let rows=itemRows.map(r=>r.slice());
     if(/^#$/i.test((rows[0][0]||"").trim()))rows=rows.map(r=>r.slice(1));
     const totalRowPresent=rows.slice(1).some(r=>r.some(v=>/^(grand\s+total|total)\b/i.test(v)));
     if(!totalRowPresent&&totalValue){const row=Array(rows[0].length).fill("");row[0]="Total";row[row.length-1]=totalValue;rows.push(row);}
     table(rows);
    }
    // Amount in words and a compact, right-aligned totals panel.
    if(amountWords){font(9.2,true);write("Amount Chargeable (in words):",{size:9.2,bold:true});write(amountWords,{size:9.2});gap(3);}
    if(totals.length){
     const boxW=190,rowHeight=12,summaryH=16+totals.length*rowHeight,boxX=right-boxW;
     ensure(summaryH+5);pdf.setDrawColor(148,163,184);pdf.setLineWidth(.6);pdf.rect(boxX,y,boxW,summaryH,"S");
     pdf.setFillColor(241,245,249);pdf.rect(boxX,y,boxW,16,"F");font(8.8,true);drawText("Summary",boxX+6,y+11);
     totals.forEach((pair,i)=>{const yy=y+16+i*rowHeight,bold=/grand\s*total|^total$/i.test(pair[0]);if(bold){pdf.setFillColor(226,232,240);pdf.rect(boxX,yy,boxW,rowHeight,"F");}font(8.8,bold);drawText(pair[0],boxX+6,yy+9);drawText(pair[1],boxX+boxW-6,yy+9,{align:"right"});});
     y+=summaryH+5;
    }
    // Side-by-side compact footer; keep both boxes on the invoice page.
    const footH=54,footGap=7,footW=(width-footGap)/2;
    if(y+footH>bottom){y=Math.min(y,bottom-footH);}
    drawBox(left,y,footW,footH,"Payment Details",payment,{fontSize:7.1,leading:8,titleH:15});
    const signX=left+footW+footGap;
    pdf.setDrawColor(148,163,184);pdf.setLineWidth(.6);pdf.rect(signX,y,footW,footH,"S");
    pdf.setFillColor(241,245,249);pdf.rect(signX,y,footW,15,"F");
    pdf.setDrawColor(203,213,225);pdf.line(signX,y+15,signX+footW,y+15);
    font(8.8,true);drawText("Authorised Signatory",signX+6,y+10.5);
    pdf.setDrawColor(148,163,184);pdf.line(signX+footW-96,y+39,signX+footW-8,y+39);
    font(8,false);drawText("Signature / Stamp",signX+footW-52,y+49,{align:"center"});
    y+=footH+3;pageHasContent[pdf.internal.getCurrentPageInfo().pageNumber-1]=true;
   };
   if(invoice){renderStructuredInvoice(lines);}
   for(let i=invoice?lines.length:0;i<lines.length;i++){
    const raw=lines[i],line=raw.trim();
    if(/^(\x60{3,}|~{3,})/.test(line)){code=!code;continue;}
    if(!line){gap(invoiceDocument?1.5:3.5);continue;}
    if(!code&&i+1<lines.length&&line.includes("|")&&separator(lines[i+1])){
     const rows=[cells(line)];i++;
     while(i+1<lines.length&&lines[i+1].includes("|")&&lines[i+1].trim())rows.push(cells(lines[++i]));
     table(rows);continue;
    }
    const signatory=/^(?:#{1,4}\s*)?(?:authorized\s+signatory|authorised\s+signatory)/i.test(line.replace(/\*\*/g,""));
    if(signatory){ensure(invoiceDocument?18:24);}
    const heading=!code&&line.match(/^(#{1,4})\s+(.+)$/);
    if(heading){
     const size=invoiceDocument?(heading[1].length===1?15:heading[1].length===2?11.5:10):(heading[1].length===1?20:heading[1].length===2?15:12);
     font(size,true);const h=wrap(heading[2],width-2).length*size*1.32;
     if(h+30<=bottom-top)ensure(h+30);
     gap(invoiceDocument?2:5);write(heading[2],{size:invoiceDocument?size-0.5:size===20?18:size===15?13.5:11,bold:true});gap(invoiceDocument?1:2.5);continue;
    }
    if(!code&&/^(?:-{3,}|\*{3,}|_{3,})$/.test(line))continue;
    const bullet=!code&&raw.match(/^(\s*)([-*+]|\d+[.)])\s+(.+)$/);
    if(bullet){
     const depth=Math.min(4,Math.floor(bullet[1].replace(/\t/g,"    ").length/2));
     write(bullet[3],{indent:8+depth*16,marker:/^\d/.test(bullet[2])?bullet[2]:"\u2022"});gap(3);continue;
    }
    write(line,{mono:code,size:code?9:11,bold:!code&&/^\s*(?:\*\*)?grand\s+total\b/i.test(line)});
   }
   while(pdf.getNumberOfPages()>1&&!pageHasContent[pdf.getNumberOfPages()-1])pdf.deletePage(pdf.getNumberOfPages());
   const count=pdf.getNumberOfPages();
   for(let i=1;i<=count;i++){
    pdf.setPage(i);pdf.setDrawColor(220,226,232);pdf.setLineWidth(.6);pdf.line(left,H-40,right,H-40);
    font(8);pdf.setTextColor(100,116,139);
    drawText("AIR SNATCHER - Generated document",left,H-26,{align:"left"});
    drawText("Page "+i+" of "+count,right,H-26,{align:"right"});
   }
   return pdf.output("blob");
  };
  const renderFileArtifacts=(item,files)=>{
   const valid=(Array.isArray(files)?files:[]).filter(file=>file&&typeof file.filename==="string"&&typeof file.content==="string"&&file.content.length<=90000);
   if(!valid.length)return;
   const wrap=document.createElement("section");wrap.className="as-ai-files";
   valid.slice(0,4).forEach(file=>{
    const card=document.createElement("article");card.className="as-ai-file-card";
    const name=document.createElement("div");name.className="as-ai-file-name";name.textContent="📄 "+file.filename;card.appendChild(name);
    if(file.description){const desc=document.createElement("div");desc.className="as-ai-file-description";desc.textContent=file.description;card.appendChild(desc);}
    const preview=document.createElement("details");preview.className="as-ai-file-preview";
    const summary=document.createElement("summary");summary.textContent="Preview file contents";preview.open=true;
    const previewBody=document.createElement("div");previewBody.className="as-ai-file-content";renderMessageText(previewBody,file.content.slice(0,4500)+(file.content.length>4500?"\n\nPreview truncated":""));
    preview.append(summary,previewBody);card.appendChild(preview);
    const button=document.createElement("button");button.type="button";button.className="as-ai-file-download";button.textContent="Download "+file.filename;
    const status=document.createElement("div");status.className="as-ai-file-status";
    button.addEventListener("click",async()=>{
     button.disabled=true;button.textContent="Preparing download…";status.textContent="";
     try{
      if(typeof file.content!=="string"||!file.content.trim())throw Error("This file has no content. It was not downloaded.");
      const extension=String(file.format||file.filename.split(".").pop()).toLowerCase();
      const blob=extension==="pdf"?await makePdfBlob(file.content):new Blob([file.content],{type:String(file.mime_type||"text/plain")+";charset=utf-8"});
      if(!blob.size)throw Error("The generated file is empty. Please retry generation.");
      const url=URL.createObjectURL(blob),anchor=document.createElement("a");anchor.href=url;anchor.download=file.filename;anchor.style.display="none";document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      button.textContent="Downloaded "+file.filename;
     }catch(error){status.textContent=String(error?.message||"File export failed.");button.textContent="Retry download";button.disabled=false;return;}
     button.disabled=false;
    });
    card.append(button,status);wrap.appendChild(card);
   });
   item.appendChild(wrap);
  };

  const loadExportLibrary=(url,globalName)=>{
   if(window[globalName])return Promise.resolve(window[globalName]);
   const key="__airExport_"+globalName;
   if(window[key])return window[key];
   window[key]=new Promise((resolve,reject)=>{
    const script=document.createElement("script");script.src=url;script.crossOrigin="anonymous";
    const fail=()=>{delete window[key];script.remove();reject(Error("Could not load "+globalName+" export library."));};
    script.onload=()=>window[globalName]?resolve(window[globalName]):fail();
    script.onerror=fail;document.head.appendChild(script);
   });return window[key];
  };
  const exportPlain=v=>normalizeDocumentText(v).replace(/\*\*|__|\x60/g,"").trim();
  const exportRows=value=>{
   const lines=normalizeDocumentText(value).split("\n"),rows=[];
   const split=line=>line.trim().replace(/^\||\|$/g,"").split("|").map(v=>exportPlain(v));
   for(let i=0;i<lines.length;i++){
    if(lines[i].includes("|")&&i+1<lines.length&&/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i+1])){
     rows.push(split(lines[i]));i++;
     while(i+1<lines.length&&lines[i+1].includes("|")&&lines[i+1].trim())rows.push(split(lines[++i]));
     rows.push([]);continue;
    }
    if(lines[i].trim())rows.push([exportPlain(lines[i].replace(/^#{1,6}\s+/,""))]);
   }return rows;
  };
  const xmlEscape=v=>String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,"");
  const makeOfficeDoc=async value=>{
   const Zip=await loadExportLibrary("https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js","JSZip");
   const zip=new Zip(),lines=normalizeDocumentText(value).split("\n");
   const para=(v,style="")=>'<w:p>'+(style?'<w:pPr><w:pStyle w:val="'+style+'"/></w:pPr>':"")+'<w:r><w:t xml:space="preserve">'+xmlEscape(exportPlain(v))+'</w:t></w:r></w:p>';
   let body="";
   for(let i=0;i<lines.length;i++){
    const line=lines[i].trim();
    if(line.includes("|")&&i+1<lines.length&&/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i+1])){
     const rows=[line];i++;while(i+1<lines.length&&lines[i+1].includes("|")&&lines[i+1].trim())rows.push(lines[++i]);
     const cells=r=>r.replace(/^\||\|$/g,"").split("|");
     const n=Math.max(...rows.map(r=>cells(r).length)),w=Math.floor(9000/n);
     body+='<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>'+["top","left","bottom","right","insideH","insideV"].map(k=>'<w:'+k+' w:val="single" w:sz="4" w:color="B0B0B0"/>').join("")+'</w:tblBorders></w:tblPr><w:tblGrid>'+Array.from({length:n},()=>'<w:gridCol w:w="'+w+'"/>').join("")+'</w:tblGrid>';
     for(const r of rows){body+='<w:tr>'+Array.from({length:n},(_,j)=>'<w:tc><w:tcPr><w:tcW w:w="'+w+'" w:type="dxa"/></w:tcPr>'+para(cells(r)[j]||"")+'</w:tc>').join("")+'</w:tr>';}
     body+='</w:tbl>';continue;
    }
    const h=line.match(/^(#{1,6})\s+(.+)$/);
    body+=h?para(h[2],"Heading"+Math.min(3,h[1].length)):para(line);
   }
   zip.file("[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
   zip.file("_rels/.rels",'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
   zip.file("word/_rels/document.xml.rels",'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
   zip.file("word/styles.xml",'<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'+[1,2,3].map(n=>'<w:style w:type="paragraph" w:styleId="Heading'+n+'"><w:name w:val="heading '+n+'"/><w:rPr><w:b/><w:sz w:val="'+(34-n*4)+'"/></w:rPr></w:style>').join("")+'</w:styles>');
   zip.file("word/document.xml",'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>');
   return zip.generateAsync({type:"blob",mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
  };
  const makeExport=async(value,format)=>{
   const rows=()=>exportRows(value);
   if(format==="pdf")return makePdfBlob(value);
   if(format==="docx")return makeOfficeDoc(value);
   if(format==="xlsx"){
    const XLSX=await loadExportLibrary("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js","XLSX");
    const sheet=XLSX.utils.aoa_to_sheet(rows()),book=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book,sheet,"Document");
    return new Blob([XLSX.write(book,{bookType:"xlsx",type:"array"})],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
   }
   if(format==="csv"){
    const csv=rows().map(row=>row.map(v=>{let t=String(v);if(/^[\s]*[=+@-]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"';}).join(",")).join("\r\n");
    return new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"});
   }
   if(format==="json")return new Blob([JSON.stringify({content:normalizeDocumentText(value),rows:rows()},null,2)],{type:"application/json"});
   if(format==="html")return new Blob(['<!doctype html><html><head><meta charset="utf-8"><title>Document</title></head><body><pre style="white-space:pre-wrap;font:16px/1.5 sans-serif">'+xmlEscape(exportPlain(value))+'</pre></body></html>'],{type:"text/html;charset=utf-8"});
   return new Blob([format==="md"?normalizeDocumentText(value):exportPlain(value)],{type:"text/plain;charset=utf-8"});
  };
  const exportDocument=async(value,format,filename="air-snatcher-document")=>{
   const blob=await makeExport(value,format);
   if(!blob.size)throw Error("Export returned an empty file.");
   const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=filename.replace(/\.[^.]+$/,"")+"."+format;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  const add=(role,content,meta={})=>{
  const item=document.createElement("div");item.className="as-ai-msg "+role;
  // Provider/model metadata is intentionally kept out of the customer-facing chat UI.
  const textNode=document.createElement("div");renderMessageText(textNode,content);item.appendChild(textNode);if(role==="assistant"&&meta.pack)renderContentPack(item,meta.pack);
  if(role==="assistant"&&Array.isArray(meta.files)&&meta.files.length)renderFileArtifacts(item,meta.files);
  if(role==="assistant"&&meta.isExportableDocument===true&&meta.isWelcome!==true){
   const attachedFiles=Array.isArray(meta.files)?meta.files:[];
   const hasFileCard=attachedFiles.some(file=>file&&typeof file.filename==="string"&&typeof file.content==="string"&&file.content.trim());
   if(!hasFileCard){
    const value=String(meta.pdfContent||content||"").trim();
    const actions=document.createElement("section");actions.className="as-ai-actions as-ai-export-actions";
    const menu=document.createElement("details");menu.className="as-ai-export-menu";menu.style.cssText="position:relative;display:inline-block;margin-top:9px";
    const summary=document.createElement("summary");summary.textContent="Export ▾";summary.style.cssText="list-style:none;display:inline-flex;align-items:center;padding:6px 10px;border:1px solid #d5dde6;border-radius:8px;background:#f8fafc;color:#526276;font-size:10px;font-weight:800;cursor:pointer";
    const buttons=document.createElement("div");buttons.className="as-ai-actions";buttons.style.cssText="display:flex;flex-wrap:wrap;gap:6px;position:absolute;left:0;bottom:calc(100% + 6px);z-index:5;min-width:170px;padding:8px;border:1px solid #d5dde6;border-radius:10px;background:#fff;box-shadow:0 8px 24px #24364b20";
    const status=document.createElement("div");status.className="as-ai-file-status";status.setAttribute("aria-live","polite");status.style.cssText="margin-top:6px;color:#c46a13;font-size:11px;font-weight:700";
    for(const format of ["pdf","docx","xlsx","csv","txt","md","html","json"]){
     const action=document.createElement("button");action.type="button";action.className="as-ai-file-download";action.style.margin="0";action.textContent="Download "+format.toUpperCase();
     action.addEventListener("click",async()=>{action.disabled=true;action.textContent="Preparing "+format.toUpperCase()+"…";status.textContent="";
      try{await exportDocument(value,format,/\binvoice\b/i.test(value)?"invoice":"air-snatcher-document");status.textContent="Export prepared: "+format.toUpperCase();menu.open=false;}
      catch(e){status.textContent=String(e.message||"Export failed.");}
      finally{action.disabled=false;action.textContent="Download "+format.toUpperCase();}
     });buttons.appendChild(action);
    }
    menu.append(summary,buttons);actions.append(menu,status);item.appendChild(actions);
   }
  }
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
  if(meta.imageError){const note=document.createElement("div");note.style.marginTop="8px";note.style.color="#9a3412";note.textContent="The visual could not be generated right now. Please try again.";item.appendChild(note)}
  messages.appendChild(item);messages.scrollTop=messages.scrollHeight;return item;
 };
 const open=()=>{const ctx=pageContext(),label=contextLabel(ctx);if(!messages.childElementCount)welcome();else{lastContext=label;panel.querySelector("#asAiContextTitle").textContent="Context: "+label.replace(" · "," • ")}panel.classList.add("as-open");backdrop.classList.add("as-open");panel.setAttribute("aria-hidden","false");document.body.style.overflow="hidden";input.focus();};
 const close=()=>{panel.classList.remove("as-open");backdrop.classList.remove("as-open");panel.setAttribute("aria-hidden","true");document.body.style.overflow="";trigger.focus();};
 trigger.addEventListener("click",open);panel.querySelector("#asAiClose").addEventListener("click",close);
 const resetChat=()=>{history=[];input.value="";welcome();input.focus()};
 panel.querySelector("#asAiNew").addEventListener("click",()=>{if(!busy)resetChat()});
 panel.querySelector("#asAiClear").addEventListener("click",async()=>{if(busy||!window.confirm("Clear this chat and its saved AI memory?"))return;try{await api("/api/ai-assistant/chat",{method:"POST",body:JSON.stringify({action:"clear_memory"})});resetChat();}catch(error){add("assistant","Could not clear saved memory: "+String(error.message||"Please try again."));}});
 panel.querySelectorAll("[data-prompt]").forEach(b=>b.addEventListener("click",()=>{input.value=b.dataset.prompt;input.focus();input.setSelectionRange(input.value.length,input.value.length)}));

 const contentIntent=q=>/post|caption|social|image|visual|hook|hashtag|thread|carousel|campaign brief|youtube seo|latest trends/i.test(String(q||""));
 const buildPack=(query,ctx)=>{const raw=String(query||"").trim();const platform=ctx.platform&&ctx.platform!=="auto"?ctx.platform:"Universal";return {topic:raw||"User topic",platform,query:raw,hook:"",body:"",cta:"",tags:"",image_prompt:"",source:"AI"};};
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
 };
 const adaptPack=(base,platform)=>{const p={...base,platform};if(platform==="X")p.body=base.body.slice(0,260);if(platform==="Mastodon"||platform==="Bluesky")p.body=base.body.slice(0,450);if(platform==="LinkedIn")p.body="A useful perspective on "+base.topic+":\n\n"+base.body;if(platform==="YouTube")p.body="In this video: "+base.body;return p;};
 function attachPackToForm(pack,canvas,button,imageEl,platform=pack.platform){const p=adaptPack(pack,platform||"Universal"),post=postText(p),image=imageEl&&imageEl.style.display==="block"?imageEl.src:"",taskText="Task Title: "+p.topic.slice(0,100)+"\n\nTask Instructions: "+post+"\n\nCreate original content based on this brief.";const detail={text:taskText,post,image,images:[{title:p.topic,image,prompt:pack.image_prompt||pack.query}],platform:p.platform};window.dispatchEvent(new CustomEvent("air-snatcher:ai-task-fill",{detail}));window.dispatchEvent(new CustomEvent("air-snatcher:ai-publish-fill",{detail}));const form=Array.from(document.forms).find(f=>f.id!=="asAiForm"&&!f.matches("[data-auth-form]")&&f.querySelector('[name="content"],[name="caption"],[name="description"],[name="brief"],[name="image_url"],[name="media_url"],[name="thumbnail_url"]'));if(form){const title=form.querySelector('[name="title"],[name="post_title"],[name="campaign_title"]'),copy=form.querySelector('[name="content"],[name="caption"],[name="description"],[name="brief"],textarea'),url=form.querySelector('[name="image_url"],[name="media_url"],[name="thumbnail_url"]');if(title&&!title.value)title.value=p.topic.slice(0,100);if(copy){copy.value=post;copy.dispatchEvent(new Event("input",{bubbles:true}));copy.dispatchEvent(new Event("change",{bubbles:true}))}if(url){url.value=image;url.dispatchEvent(new Event("input",{bubbles:true}))}form.scrollIntoView({behavior:"smooth",block:"center"})}button.textContent="Attached to Form";}
 function renderContentPack(item,base){const card=document.createElement("section");card.className="as-ai-content-card";const badges=document.createElement("div");badges.className="as-ai-pack-top";["READY TO PUBLISH",base.source==="AI"?"AI Draft":"Draft"].forEach(t=>{const b=document.createElement("span");b.className="as-ai-badge";b.textContent=t;badges.appendChild(b)});card.appendChild(badges);const switches=document.createElement("div");switches.className="as-ai-platform-switches";const platformNames=["Universal","X","Instagram","LinkedIn","YouTube","Bluesky/Mastodon"];let active=platformNames.includes(base.platform)?base.platform:"Universal";const visual=document.createElement("div");visual.className="as-ai-visual-wrap";
 const img=document.createElement("img");img.className="as-ai-visual-preview";img.alt="Generated social visual";
 const canvas=document.createElement("canvas");canvas.width=1200;canvas.height=1200;canvas.className="as-ai-fallback-canvas";canvas.style.display="none";
 const note=document.createElement("div");note.className="as-ai-visual-note";
 const validImage=value=>typeof value==="string"&&/^data:image\/(?:png|jpeg|jpg|webp)(?:;[^,]*)?;base64,/i.test(value);
 const showImage=value=>{if(!validImage(value))return false;img.src=value;img.style.display="block";note.textContent="";return true};
 img.style.display="none";img.onerror=()=>{img.style.display="none";note.textContent="Visual preview unavailable. Try regenerating."};
 if(!showImage(base.images?.[0]?.image))note.textContent="The visual could not be generated right now. Please try again.";
 visual.append(img,note);card.appendChild(visual);
 const actions=document.createElement("div");actions.className="as-ai-actions";
 const makeBtn=(label,fn)=>{const b=document.createElement("button");b.type="button";b.className="as-ai-action";b.textContent=label;b.addEventListener("click",fn);return b};
 const download=makeBtn("Download Image",()=>{if(!validImage(img.src))return;const a=document.createElement("a");a.href=img.src;a.download="air-snatcher-visual."+(img.src.startsWith("data:image/png")?"png":"jpg");a.click()});
 const regenerate=makeBtn("Regenerate Visual",async()=>{
  if(regenerate.disabled)return;
  regenerate.disabled=true;regenerate.textContent="Generating…";note.textContent="Generating visual…";
  try{
   const result=await api("/api/ai-assistant/chat",{method:"POST",body:JSON.stringify({action:"regenerate_visual",image_prompt:base.image_prompt})});
   if(!showImage(result.images?.[0]?.image))throw Error("No visual returned.");
   base.images=result.images;download.disabled=false;
  }catch(error){note.textContent=String(error.message||"Visual generation failed.");}
  finally{regenerate.disabled=false;regenerate.textContent="Regenerate Visual";}
 });
 download.disabled=!validImage(base.images?.[0]?.image);
 actions.append(download,regenerate,makeBtn("Attach Image & Text to Form",e=>attachPackToForm(base,canvas,e.currentTarget,img,active)));card.appendChild(actions);
 const sw=platformNames.map(name=>{const b=document.createElement("button");b.type="button";b.textContent=name;b.dataset.platform=name;b.addEventListener("click",()=>{active=name;refresh()});switches.appendChild(b);return b});card.appendChild(switches);const copyBox=document.createElement("div");copyBox.className="as-ai-copy-box";const hook=document.createElement("strong"),body=document.createElement("p"),cta=document.createElement("p"),tags=document.createElement("p");copyBox.append(hook,body,cta,tags);card.appendChild(copyBox);const copyActions=document.createElement("div");copyActions.className="as-ai-actions";const copy=makeBtn("Copy Text",()=>navigator.clipboard?.writeText(postText(adaptPack(base,active)))),copyTags=makeBtn("Copy Tags",()=>navigator.clipboard?.writeText(tags.textContent));copyActions.append(copy,copyTags);card.appendChild(copyActions);const primary=document.createElement("button");primary.type="button";primary.className="as-ai-primary";primary.textContent="Use Post & Image in Form";primary.addEventListener("click",()=>attachPackToForm(base,canvas,primary,img,active));card.appendChild(primary);function refresh(){const p=adaptPack(base,active);hook.textContent=p.hook;body.replaceChildren();renderMessageText(body,p.body);cta.textContent=p.cta;tags.textContent=p.tags;sw.forEach(b=>b.classList.toggle("active",b.dataset.platform===active))}refresh();item.appendChild(card);}
 const isProviderFailure=message=>/both free ai text engines|quota|rate.?limit|provider.*unavailable|temporarily unavailable|service unavailable|429|502|503/i.test(String(message||""));
 const isDocumentExportRequest=query=>/\b(?:pdf|docx|xlsx|csv|export|download|document|report|invoice|purchase order|quotation|resume|cv|receipt|delivery note|contract|proposal)\b/i.test(String(query||""))&&/\b(?:create|generate|make|prepare|export|download|send|give|bana|banao|bana\s*do|taiyar|tayar)\b/i.test(String(query||""));
 const isStructuredDocument=value=>{
  const text=String(value||"").trim();
  if(text.length<350)return false;
  const fence=String.fromCharCode(96).repeat(3);
  return /(?:^|\n)\s*\|?[^\n|]+\|[^\n]+\n\s*\|?\s*:?-{3,}:?\s*\|/m.test(text)||text.includes(fence)||/^\s{0,3}#{1,6}\s+\S/m.test(text)||/(?:^|\n)\s*(?:\d+[.)]|[-*])\s+\S/m.test(text)||/(?:^\s*\{[\s\S]*\}\s*$|^\s*\[[\s\S]*\]\s*$)/m.test(text)||text.split(/\n\s*\n+/).filter(part=>part.trim()).length>=4;
 };

 async function sendMessage(text,voiceBlob=null){
  const content=String(text||"").trim(),hasFiles=selectedFiles.length>0;if((!content&&!voiceBlob&&!hasFiles)||busy)return;
  const visibleContent=content||(hasFiles?"Please review the attached file(s): "+selectedFiles.map(file=>file.name).join(", "):"");
  busy=true;send.disabled=true;panel.querySelector("#asAiMic").disabled=true;attachButton.disabled=true;if(content||hasFiles){add("user",visibleContent);history.push({role:"user",content:visibleContent})}else add("user","🎙 Voice message recorded — transcribing…");const pending=document.createElement("div");pending.className="as-ai-msg assistant";pending.textContent="Thinking…";messages.appendChild(pending);messages.scrollTop=messages.scrollHeight;
   try{
    // Short PDF follow-ups export the last substantive assistant response, for any topic.
    const pdfFollowup=/\bpdf\b/i.test(content)&&(/\b(?:this|that|same|previous|above|invoice|document|report|isko|isey|ise|iska|iski|uska|uski|usse|ye|yeh|iss)\b/i.test(content)||/\b(?:banao|bana\s*do|mein\s+do|me\s+do|de\s+do|download|export|send|give|create|generate|make)\b/i.test(content));
    const wantsPdf=/\bpdf\b/i.test(content);
    // Never substitute a generic sample template for a request to export the current conversation.
    if(!hasFiles && pdfFollowup){
     const previous=history.slice(0,-1).reverse().find(m=>m.role==="assistant" && m.content.trim().length>100 && !/^(?:attached|here is the|download the pdf)/i.test(m.content) && !/(?:mere paas.*copy nahi|no copy|do not have.*invoice|cannot.*invoice)/i.test(m.content));
     if(previous){
      pending.remove();
      const message="Download the PDF of your previous document below.";
      add("assistant",message,{engine:"PDF export",files:[{filename:"air-snatcher-document.pdf",format:"pdf",mime_type:"application/pdf",description:"Previous document",content:normalizeDocumentText(previous.content)}]});
      history.push({role:"assistant",content:message});return;
     }
    }
    // Local demo invoice export does not depend on a text provider or its file claims.
    if(!hasFiles && /\binvoice\b/i.test(content) && /\b(demo|sample|example|template|po)\b|koi\s*bhi|bana\s*(?:ke|kar|do)|create|generate|pdf/i.test(content)){
     const invoiceText=["# PURCHASE ORDER INVOICE","SAMPLE - Not a real payment request","","Invoice number: INV-2026-001","PO number: PO-2026-001",`Invoice date: ${new Intl.DateTimeFormat("en-CA").format(new Date())}`,"Payment terms: Net 30 days","","## Seller","Demo Supplies Co.","Ahmedabad, India","","## Bill To","Example Trading Ltd.","Mumbai, India","","## Items","| Description | Quantity | Unit Price (USD) | Amount (USD) |","| --- | ---: | ---: | ---: |","| Office notebooks | 10 | USD 5.00 | USD 50.00 |","| Desk organizers | 4 | USD 15.00 | USD 60.00 |","","Amount Chargeable (in words): One hundred twenty-one US dollars only.","Subtotal: USD 110.00","Tax: USD 11.00","Grand Total: USD 121.00","","## Payment Details","Payment method: Not specified","","## Authorised Signatory","","All names, amounts and terms are fictional and provided for demonstration only."].join("\n");
     pending.remove();
     const message="Sample PO invoice ready. Download the PDF below.";
     add("assistant",message,{engine:"Invoice export",files:[{filename:"sample-po-invoice.pdf",format:"pdf",mime_type:"application/pdf",description:"Sample purchase order invoice",content:invoiceText}]});
     history.push({role:"assistant",content:invoiceText});
     return;
    }
    let payload;const fileContext=await extractAttachments(selectedFiles);
    if(voiceBlob){payload=new FormData();payload.append("audio",voiceBlob,"voice.webm");payload.append("messages",JSON.stringify(history.slice(-10)));payload.append("page_context",JSON.stringify(pageContext()));payload.append("memory_enabled",String(panel.querySelector("#asAiMemory").checked));payload.append("file_context",fileContext)}
    else payload=JSON.stringify({messages:history.slice(-10),page_context:pageContext(),memory_enabled:panel.querySelector("#asAiMemory").checked,file_context:fileContext});
    const result=await api("/api/ai-assistant/chat",{method:"POST",body:payload});
    const files=Array.isArray(result.artifacts)?result.artifacts.slice():[];
    // Sample invoices are generated locally, even if the text provider only promises a file.
    const sampleInvoice = /\binvoice\b/i.test(content) && /\b(demo|sample|example|template)\b/i.test(content);
    if(sampleInvoice){
     const invoiceText=[
      "# PURCHASE ORDER INVOICE","SAMPLE - Not a real payment request","",
      "Invoice number: INV-2026-001","PO number: PO-2026-001",`Invoice date: ${new Intl.DateTimeFormat("en-CA").format(new Date())}`,"Payment terms: Net 30 days","",
      "## Seller","Demo Supplies Co.","Ahmedabad, India","","## Bill To","Example Trading Ltd.","Mumbai, India","",
      "## Items","| Description | Quantity | Unit Price (USD) | Amount (USD) |","| --- | ---: | ---: | ---: |",
      "| Office notebooks | 10 | USD 5.00 | USD 50.00 |","| Desk organizers | 4 | USD 15.00 | USD 60.00 |","",
      "Amount Chargeable (in words): One hundred twenty-one US dollars only.","Subtotal: USD 110.00","Tax: USD 11.00","Grand Total: USD 121.00","","## Payment Details","Payment method: Not specified","","## Authorised Signatory","",
      "All names, amounts and terms are fictional and provided for demonstration only."
     ].join("\n");
     files.splice(0,files.length,{filename:"sample-po-invoice.pdf",format:"pdf",mime_type:"application/pdf",description:"Sample purchase order invoice",content:invoiceText});
    }
    const reply=sampleInvoice ? "Sample PO invoice ready. Use the download button below." : (String(result.reply||"").replace(/\s*The assistant could not assemble a valid downloadable file in this response\.[\s\S]*$/i,"").trim() || (files.length ? "Your file is ready to download below." : ""));
    if(wantsPdf && !files.length && reply && !isProviderFailure(reply)){
     if(/^(?:attached|here is|here's|your .*?(?:ready|attached))/i.test(reply) && reply.length<250){
      throw Error("AI returned only an attachment claim, not document content. Please request the document topic and content.");
     }
     files.push({filename:"air-snatcher-document.pdf",format:"pdf",mime_type:"application/pdf",description:"Downloadable document",content:normalizeDocumentText(reply)});
    }
    if(!reply)throw Error("AI returned an empty response.");
    if(isProviderFailure(reply))throw Error(reply);
    if(result.transcription){history.push({role:"user",content:result.transcription});pending.remove();if(result.is_draft===true){const pack=parseAiReply(reply,buildPack(result.transcription,pageContext()));pack.image_prompt=String(result.image_prompt||"").trim();pack.images=Array.isArray(result.images)?result.images:[];pack.image_error=result.image_error||"";add("assistant","Your AI-generated draft is ready.",{engine:result.engine||"AI",pack,files});}else{const isExportableDocument=!files.length&&isDocumentExportRequest(result.transcription)&&isStructuredDocument(reply);add("assistant","Transcription: "+result.transcription+"\n\n"+reply,{engine:"Whisper Voice → "+(result.engine||"AI"),imageEngine:result.intent==="clarification"?undefined:result.image_engine,images:result.intent==="clarification"?[]:result.images||[],imagePrompt:result.intent==="clarification"?undefined:result.image_prompt,imageError:result.intent==="clarification"?"":result.image_error,files,isExportableDocument})}}
    else{pending.remove();if(result.is_draft===true&&result.intent==="post_draft"){const pack=parseAiReply(reply,buildPack(content,pageContext()));pack.image_prompt=String(result.image_prompt||"").trim();pack.images=Array.isArray(result.images)?result.images:[];pack.image_error=result.image_error||"";pack.source="AI";add("assistant","",{engine:result.engine||"AI",pack,files,pdfContent:/\binvoice\b/i.test(content)?reply:undefined});}else{const visualIntent=result.intent==="image"||result.intent==="campaign_pack";const isExportableDocument=!files.length&&isDocumentExportRequest(content||result.transcription)&&isStructuredDocument(reply);add("assistant",reply,{engine:result.engine||"AI",imageEngine:visualIntent?result.image_engine:undefined,images:visualIntent?result.images||[]:[],imageError:visualIntent?result.image_error:"",files,isExportableDocument});}}
    history.push({role:"assistant",content:files.find(file=>file&&file.format==="pdf"&&typeof file.content==="string"&&file.content.trim())?.content||reply});if(selectedFiles.length){selectedFiles=[];renderAttachments()}
   }catch(error){
    const raw=String(error?.message||"AI provider unavailable");
    pending.remove();
    const detail=raw.slice(0,260);
    const retry="Live AI is temporarily unavailable. No generic or fabricated answer was substituted. Please try again shortly.";
    const safeDetail=detail&&detail!==retry?detail:"The server did not provide a diagnostic message.";
    add("assistant",retry+"\n\nTechnical detail: "+safeDetail,{engine:"AI unavailable"});
   }
  finally{busy=false;send.disabled=false;attachButton.disabled=false;panel.querySelector("#asAiMic").disabled=false;messages.scrollTop=messages.scrollHeight;}
 }
 panel.querySelector("#asAiMic").addEventListener("click",async()=>{const mic=panel.querySelector("#asAiMic");if(busy)return;if(mediaRecorder&&mediaRecorder.state==="recording"){mediaRecorder.stop();mic.textContent="🎙";mic.classList.remove("as-recording");mic.title="Record voice message";return}if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined"){add("assistant","Voice recording is not supported in this browser. Please use text chat.");return}try{const stream=await navigator.mediaDevices.getUserMedia({audio:true});audioChunks=[];mediaRecorder=new MediaRecorder(stream);mediaRecorder.ondataavailable=e=>{if(e.data.size)audioChunks.push(e.data)};mediaRecorder.onstop=()=>{stream.getTracks().forEach(t=>t.stop());const blob=new Blob(audioChunks,{type:mediaRecorder.mimeType||"audio/webm"});sendMessage("",blob)};mediaRecorder.start();mic.textContent="■";mic.classList.add("as-recording");mic.title="Stop recording and send";add("assistant","Recording… Tap the red stop button when you’re finished.");}catch(e){add("assistant","Microphone permission was not granted. Allow microphone access in your browser and try again.");}});
 form.addEventListener("submit",e=>{e.preventDefault();const value=input.value;input.value="";input.style.height="";sendMessage(value)});
 input.addEventListener("input",()=>{input.style.height="auto";input.style.height=Math.min(input.scrollHeight,140)+"px"});input.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit()}});
 welcome();
}
