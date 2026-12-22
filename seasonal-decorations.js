(()=>{
 "use strict";
 const NS="http://www.w3.org/2000/svg";
 const esc=(s)=>String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const svg=(inner,view="0 0 100 100")=>'<svg viewBox="'+view+'" aria-hidden="true" focusable="false" xmlns="'+NS+'">'+inner+"</svg>";
 const holly=svg('<path d="M12 72C8 48 27 26 51 20 47 43 32 62 12 72Z" fill="#16834a"/><path d="M12 72C34 65 51 44 51 20M20 61l-2-18m14 9-2-17m7 5 9-12" fill="none" stroke="#d9f4df" stroke-width="2"/><circle cx="59" cy="57" r="8" fill="#c8203b"/><circle cx="72" cy="64" r="7" fill="#c8203b"/><circle cx="61" cy="73" r="6" fill="#a90f2d"/>');
 const pine=svg('<path d="M50 4 26 38h14L19 65h21L12 91h76L60 65h21L60 38h14Z" fill="#176b4b"/><path d="M50 4v87" stroke="#d9eee2" stroke-width="2" opacity=".7"/>');
 const diya=svg('<path d="M50 2v25" stroke="#a87522" stroke-width="2"/><path d="M25 57Q50 76 75 57L68 72H32Z" fill="#c98220" stroke="#8d4d10" stroke-width="2"/><path d="M50 29c-15 12-9 24 0 26 9-2 15-14 0-26Z" fill="#ffb52e"/><path d="M50 36c-6 7-3 13 0 15 4-3 6-9 0-15Z" fill="#fff2b0"/><path d="M20 80q30 15 60 0" fill="none" stroke="#e0ad48" stroke-width="3"/>','0 0 100 100');
 const lantern=svg('<path d="M50 2v12m-13 0h26l-4 10H41Z" stroke="#b88a38" stroke-width="3" fill="none"/><path d="M35 24h30l-4 48H39Z" fill="#d6a94c" stroke="#8c682c" stroke-width="3"/><path d="M42 31h16v33H42Z" fill="#fff1b5"/><path d="M50 31v33M38 45h24" stroke="#b17d28" stroke-width="2"/><path d="M39 72h22l-11 17Z" fill="#c28e38"/>','0 0 100 100');
 const crescent=svg('<path d="M66 8C37 16 27 55 48 78 62 93 84 87 94 72 72 78 48 59 48 37 48 24 55 14 66 8Z" fill="#d6ad53"/><path d="m76 22 3 7 7 1-6 4 1 7-5-5-6 3 3-7-4-5 7 1Z" fill="#f0cf7d"/>');
 const rangoli=svg('<circle cx="50" cy="50" r="34" fill="none" stroke="#d7a84c" stroke-width="3"/><circle cx="50" cy="50" r="23" fill="none" stroke="#d64a9a" stroke-width="3" stroke-dasharray="5 4"/><path d="M50 12Q62 34 88 50 62 66 50 88 38 66 12 50 38 34 50 12Z" fill="#e9a83c" fill-opacity=".38" stroke="#d88b37" stroke-width="2"/><circle cx="50" cy="50" r="8" fill="#e5b64c"/>');
 const confetti=svg('<path d="M12 10l10 2-4 18-10-2Zm29 7 9-5 7 17-9 4Zm31-5 13 4-5 18-13-4ZM20 61l9-4 8 16-9 5Zm36 3 10-7 8 16-10 6Z" fill="#e7ad35"/><circle cx="13" cy="48" r="4" fill="#c63c67"/><circle cx="85" cy="52" r="5" fill="#3b9d86"/><circle cx="49" cy="87" r="4" fill="#7a65c2"/>');
 const heart=svg('<path d="M50 83 15 49C-2 25 28 7 50 31 72 7 102 25 85 49Z" fill="#d95b83" stroke="#ad365f" stroke-width="3"/>');
 const sun=svg('<circle cx="50" cy="50" r="20" fill="#e6a43a"/><g stroke="#d28a2a" stroke-width="5" stroke-linecap="round"><path d="M50 5v18M50 77v18M5 50h18M77 50h18M18 18l13 13M69 69l13 13M82 18 69 31M31 69 18 82"/></g>');
 const snowflake=svg('<g stroke="#d8f0fa" stroke-width="5" stroke-linecap="round"><path d="M50 7v86M13 28l74 44M13 72l74-44M39 19l11 11 11-11M39 81l11-11 11 11M18 39l15 2-2-15M82 61l-15-2 2 15M18 61l15-2-2 15M82 39l-15 2 2-15"/></g>');
 const ORNAMENTS={CHRISTMAS:{corner:holly,extra:pine},DIWALI:{hanging:diya,corner:rangoli},EID:{hanging:lantern,corner:crescent},HOLI:{corner:"powder"},NEW_YEAR:{corner:confetti,extra:confetti},NAVRATRI:{corner:rangoli,extra:diya},GANESH:{corner:rangoli,extra:rangoli},ONAM:{corner:rangoli,extra:sun},PONGAL:{corner:sun,extra:rangoli},KITE_FESTIVAL:{corner:"kites",extra:sun},RAKSHA_BANDHAN:{corner:"rakhi",extra:rangoli},VALENTINE:{corner:heart,extra:heart}};
 const layerId="as-seasonal-decorations";
 function characterScene(family){
  const kid=(x,y,shirt,skin="#d99b70",cls="")=>'<g class="as-scene-runner '+cls+'" transform="translate('+x+' '+y+')"><g class="as-kid-bounce"><circle class="as-kid-head" cx="0" cy="-17" r="8" fill="'+skin+'"/><path d="M-7-21q7-10 14 0" fill="#30251f"/><path d="M-7-7Q0-13 7-7L10 13H-10Z" fill="'+shirt+'"/><g class="as-kid-legs"><path class="as-kid-leg as-kid-leg-left" d="M-6 11l-7 13" fill="none" stroke="#4b3b32" stroke-width="4" stroke-linecap="round"/><path class="as-kid-leg as-kid-leg-right" d="M4 11l8 12" fill="none" stroke="#4b3b32" stroke-width="4" stroke-linecap="round"/></g><g class="as-kid-arms"><path class="as-kid-arm as-kid-arm-left" d="M-7-4l-12 8" fill="none" stroke="'+skin+'" stroke-width="4" stroke-linecap="round"/><path class="as-kid-arm as-kid-arm-right" d="M18-4l12-7" fill="none" stroke="'+skin+'" stroke-width="4" stroke-linecap="round"/></g></g></g>';
  const gopi=(x,y,shirt,skin,cls)=>'<g class="as-scene-runner '+cls+'" transform="translate('+x+' '+y+')"><g class="as-kid-bounce"><circle cy="-18" r="8" fill="'+skin+'"/><path d="M-9-22q-4-14 9-14 13 0 9 14l6 16H-15Z" fill="#3b241e"/><path d="M-9-8Q0-14 9-8L12 13H-12Z" fill="'+shirt+'"/><path d="M-12-5q12 8 24 0l8 19H-20Z" fill="#f2c14e" opacity=".9"/><g class="as-kid-legs"><path class="as-kid-leg as-kid-leg-left" d="m-7 12-9 12" stroke="'+skin+'" stroke-width="4" fill="none" stroke-linecap="round"/><path class="as-kid-leg as-kid-leg-right" d="m7 12 9 12" stroke="'+skin+'" stroke-width="4" fill="none" stroke-linecap="round"/></g><g class="as-kid-arms"><path class="as-kid-arm as-kid-arm-left" d="m-16-13-13-5" stroke="'+skin+'" stroke-width="4" fill="none" stroke-linecap="round"/><path class="as-kid-arm as-kid-arm-right" d="m13-13 12-5" stroke="'+skin+'" stroke-width="4" fill="none" stroke-linecap="round"/></g><path d="M-14-7q-13 12-4 25m32-25q13 12 4 25" stroke="#d85b83" stroke-width="3" fill="none"/></g></g>';
  const head='<path d="M0 0" fill="none"/>';
  if(family==="KITE_FESTIVAL")return '<svg viewBox="0 0 360 112" role="img" aria-label="Animated children running after a flying kite"><path class="as-scene-flying-kite" d="M250 13 274 38 250 63 226 38Z" fill="#f05a67" stroke="#a52c42" stroke-width="2"/><path class="as-scene-kite-string" d="M250 13v50m-24-25h48M250 63q-18 12-7 24t8 17" fill="none" stroke="#8d5b36" stroke-width="1.7"/><path d="M20 91Q90 78 160 93T340 88" fill="none" stroke="#d6a34b" stroke-width="2" opacity=".6"/>'+kid(72,78,"#f97316","#c98b65","runner-a")+kid(126,82,"#0ea5e9","#8d5b42","runner-b")+kid(180,78,"#8b5cf6","#d9a078","runner-c")+kid(224,83,"#16a34a","#bd805e","runner-d")+'</svg>';
  if(family==="GANESH")return '<svg viewBox="0 0 360 112" role="img" aria-label="Cute 2D Ganpati leading children in a festive procession"><g class="as-scene-ganesh" transform="translate(275 52)"><path d="M-31-10Q-48-31-31-43Q-12-48-5-25M31-10Q48-31 31-43Q12-48 5-25" fill="#f2a45e" stroke="#a65b36" stroke-width="2"/><circle cy="-24" r="24" fill="#f2a45e" stroke="#a65b36" stroke-width="2"/><path d="M-9-31q9-8 18 0" stroke="#7d3d2d" stroke-width="3" fill="none"/><circle cx="-9" cy="-22" r="2.5" fill="#38251f"/><circle cx="9" cy="-22" r="2.5" fill="#38251f"/><path d="M0-17q-2 17 9 23 8 6 2 14" fill="none" stroke="#a65b36" stroke-width="7" stroke-linecap="round"/><path d="M-20-2Q0-14 20-2L24 34H-24Z" fill="#e66a36"/><path d="M-15-48 0-62 15-48Z" fill="#d6a43d" stroke="#936b22" stroke-width="2"/><circle cy="-55" r="4" fill="#f5d27c"/></g>'+kid(75,80,"#0ea5e9","#bd805e","runner-a")+kid(125,82,"#f97316","#d9a078","runner-b")+kid(178,80,"#16a34a","#8d5b42","runner-c")+'</svg>';
  if(family==="VALENTINE")return '<svg viewBox="0 0 360 112" role="img" aria-label="A boy proposes, the girl rejects him and chases him"><path d="M112 12q-12-15-24 0-12 15 24 34 36-19 24-34-12-15-24 0Z" fill="#ef476f"/><g class="as-scene-boy" transform="translate(115 76)"><circle cy="-18" r="9" fill="#d9a078"/><path d="M-8-23q8-12 17-1" fill="#34251f"/><path d="M-8-7Q0-13 8-7L12 14H-12Z" fill="#3b82f6"/><path d="m-6 12-12 12m23-12 12 10M-8-3l-14-6m30 1 12-9" fill="none" stroke="#d9a078" stroke-width="4" stroke-linecap="round"/></g><g class="as-scene-girl" transform="translate(250 76)"><circle cy="-18" r="9" fill="#b97855"/><path d="M-10-23q10-13 20 0l5 15h-30Z" fill="#4b2925"/><path d="M-9-7Q0-13 9-7L16 14H-16Z" fill="#ec4899"/><path d="m-7 12-10 12m23-12 12 10M-8-3l-15-5m31 1 14-9" fill="none" stroke="#b97855" stroke-width="4" stroke-linecap="round"/><path d="M-6-20l-7-4m20 4 7-4" stroke="#4b2925" stroke-width="2.5"/></g><g class="as-scene-proposal" transform="translate(168 49)"><rect x="-9" y="2" width="18" height="12" rx="2" fill="#b91c4b"/><path d="M0 3v-7m-4-1q4-6 8 0" fill="none" stroke="#f6d36f" stroke-width="2"/><circle cy="-8" r="3" fill="#fff0b8"/><path d="M25-28q-7-9-14 0-7 9 14 20 21-11 14-20-7-9-14 0Z" fill="#ff8fab"/></g><path d="M276 20l8-8m-4 18 12 0m-17-18-2-9" stroke="#ef4444" stroke-width="3" stroke-linecap="round"/></svg>';
  if(family==="JANMASHTAMI")return '<svg viewBox="0 0 360 112" role="img" aria-label="Krishna running with butter while children and gopis follow"><g class="as-scene-krishna" transform="translate(112 70)"><circle cy="-20" r="10" fill="#5b9ee8"/><path d="M-9-25q7-13 18-1" fill="#1f2937"/><path d="M4-31q13-18 20-7-12 1-14 12" fill="#2e9d62"/><path d="M-9-8Q0-15 9-8L13 17H-13Z" fill="#f2c14e"/><path d="m-8 14-12 12m23-12 13 9M-9-3l-14-6m30 2 16-8" fill="none" stroke="#5b9ee8" stroke-width="4" stroke-linecap="round"/><g class="as-scene-matki"><path d="M22-13q12-8 17 2l-5 14q-10 5-15-4Z" fill="#b87937" stroke="#74451f" stroke-width="2"/><path d="M22-12q9-7 17 1" fill="none" stroke="#fff4d6" stroke-width="4"/></g></g>'+kid(205,80,"#ec4899","#c58b6b","runner-a")+kid(253,82,"#8b5cf6","#a86f50","runner-b")+gopi(300,80,"#0ea5e9","#d9a078","runner-c")+gopi(340,82,"#f97316","#bd805e","runner-d")+'<path d="M40 18q18-16 35 0l-4 17H44Z" fill="#b87937" stroke="#74451f" stroke-width="2"/><path d="M45 18q12-9 25 0" fill="none" stroke="#fff4d6" stroke-width="4"/></svg>';

  if(family==="CHRISTMAS")return '<svg viewBox="0 0 360 112" role="img" aria-label="Santa and children celebrating Christmas"><g class="as-scene-santa" transform="translate(270 58)"><circle cy="-23" r="17" fill="#efc09b"/><path d="M-16-27q16-25 32 0" fill="#fff"/><path d="M-19-25 0-54 19-25Z" fill="#c72e42"/><circle cy="-53" r="5" fill="#fff"/><path d="M-24-5Q0-19 24-5L28 34H-28Z" fill="#c72e42"/><path d="M-16-5q16 25 32 0" fill="#fff"/><circle cx="-6" cy="-26" r="2" fill="#30251f"/><circle cx="6" cy="-26" r="2" fill="#30251f"/></g>'+kid(70,80,"#16a34a","#bd805e","runner-a")+kid(125,82,"#0ea5e9","#d9a078","runner-b")+kid(180,80,"#f97316","#8d5b42","runner-c")+'</svg>';
  if(family==="HOLI")return '<svg viewBox="0 0 360 112" role="img" aria-label="Children playing Holi with colourful powder"><circle cx="270" cy="25" r="12" fill="#f43f5e" opacity=".8"/><circle cx="296" cy="42" r="15" fill="#22c55e" opacity=".7"/><circle cx="244" cy="48" r="11" fill="#3b82f6" opacity=".75"/><circle cx="320" cy="18" r="9" fill="#eab308" opacity=".8"/>'+kid(70,80,"#f97316","#bd805e","runner-a")+kid(128,82,"#0ea5e9","#d9a078","runner-b")+kid(188,80,"#8b5cf6","#8d5b42","runner-c")+'<path d="M90 66q18-13 28 0m36-12q18-13 28 0" fill="none" stroke="#e11d48" stroke-width="4" stroke-linecap="round"/></svg>';
  if(family==="DIWALI")return '<svg viewBox="0 0 360 112" role="img" aria-label="Children celebrating Diwali beside glowing diyas"><g transform="translate(275 62)"><path d="M-30 0Q0 18 30 0L22 17H-22Z" fill="#d88927" stroke="#985515" stroke-width="2"/><path d="M0-30q-18 16 0 27 18-11 0-27Z" fill="#ffb52e"/><path d="M0-21q-8 9 0 14 8-5 0-14Z" fill="#fff2b0"/></g>'+kid(70,80,"#0ea5e9","#bd805e","runner-a")+kid(128,82,"#ec4899","#d9a078","runner-b")+kid(188,80,"#16a34a","#8d5b42","runner-c")+'<path d="m235 18 4 8 9 1-7 5 2 9-8-5-8 5 2-9-7-5 9-1Z" fill="#e8b74e"/></svg>';
  if(family==="EID")return '<svg viewBox="0 0 360 112" role="img" aria-label="Children celebrating Eid with lanterns and a crescent moon"><path d="M285 9a27 27 0 1 0 25 40 23 23 0 0 1-25-40Z" fill="#d5ad54"/><g transform="translate(245 52)"><path d="M0-28v8m-12 0h24l-3 7H-9Z" stroke="#9a752e" stroke-width="2" fill="none"/><path d="M-12-13h24l-3 34H-9Z" fill="#d6a94c" stroke="#8c682c" stroke-width="2"/><path d="M-5-6h10v18H-5Z" fill="#fff1b5"/></g>'+kid(72,80,"#0ea5e9","#bd805e","runner-a")+kid(130,82,"#16a34a","#d9a078","runner-b")+kid(188,80,"#8b5cf6","#8d5b42","runner-c")+'</svg>';
  if(family==="NEW_YEAR")return '<svg viewBox="0 0 360 112" role="img" aria-label="Children dancing under New Year confetti"><circle cx="275" cy="30" r="21" fill="#f4c95d"/><path d="M275 9v42m-21-21h42" stroke="#fff" stroke-width="3"/><path d="m225 20 8 13-9 8-8-13Zm70 31 9 10-7 12-10-9Z" fill="#8b5cf6"/><circle cx="325" cy="24" r="6" fill="#ef476f"/>'+kid(72,80,"#0ea5e9","#bd805e","runner-a")+kid(130,82,"#ec4899","#d9a078","runner-b")+kid(188,80,"#16a34a","#8d5b42","runner-c")+'</svg>';
  if(family==="NAVRATRI")return '<svg viewBox="0 0 360 112" role="img" aria-label="Children dancing Garba with dandiya sticks"><g class="as-scene-dandiya" transform="translate(270 62)"><circle cy="-22" r="9" fill="#bd805e"/><path d="M-9-12Q0-18 9-12L18 24H-18Z" fill="#c026d3"/><path d="M-17 18Q0 5 17 18L22 29H-22Z" fill="#f59e0b"/><path d="m-13-3-24-18m26 18 25-17" stroke="#8d5b36" stroke-width="3" stroke-linecap="round"/><path d="m-36-22 7-5m25 6 8-7" stroke="#e6b84f" stroke-width="4"/></g>'+kid(78,80,"#0ea5e9","#d9a078","runner-a")+kid(145,82,"#ec4899","#8d5b42","runner-b")+'</svg>';
  if(family==="ONAM")return '<svg viewBox="0 0 360 112" role="img" aria-label="Children celebrating Onam beside a decorated boat and pookalam"><path d="M235 68q40 20 84 0l-10 18h-64Z" fill="#a65e2d" stroke="#75411f" stroke-width="2"/><path d="M270 66V28l28 25" fill="none" stroke="#d9b45a" stroke-width="3"/><circle cx="270" cy="85" r="13" fill="none" stroke="#e7a84b" stroke-width="3"/><circle cx="270" cy="85" r="5" fill="#d95b83"/>'+kid(70,80,"#16a34a","#bd805e","runner-a")+kid(128,82,"#f97316","#d9a078","runner-b")+kid(185,80,"#0ea5e9","#8d5b42","runner-c")+'</svg>';
  if(family==="PONGAL")return '<svg viewBox="0 0 360 112" role="img" aria-label="Children celebrating Pongal with a decorated harvest pot and sugarcane"><g transform="translate(270 65)"><path d="M-22-9h44l-5 32h-34Z" fill="#c77b35" stroke="#874a23" stroke-width="2"/><path d="M-24-10q24-16 48 0" fill="#fff1d6" stroke="#b97938" stroke-width="2"/><path d="M-12-28 0-12 12-28" stroke="#f2d078" stroke-width="3" fill="none"/><path d="M-28-20q-15-24-22-7m78 7q15-24 22-7" stroke="#4c9b55" stroke-width="4" fill="none"/></g>'+kid(70,80,"#16a34a","#bd805e","runner-a")+kid(128,82,"#f97316","#d9a078","runner-b")+kid(188,80,"#0ea5e9","#8d5b42","runner-c")+'</svg>';
  if(family==="RAKSHA_BANDHAN")return '<svg viewBox="0 0 360 112" role="img" aria-label="Sister tying a colourful rakhi on her brother"><g class="as-scene-rakhi" transform="translate(270 62)"><circle cx="-13" cy="-22" r="9" fill="#d9a078"/><circle cx="17" cy="-22" r="9" fill="#bd805e"/><path d="M-24-10h22l4 31h-30Zm24 0h22l7 31H-7Z" fill="#ec4899"/><path d="M-2 1q12-13 20 0" fill="none" stroke="#d8ad4c" stroke-width="4"/><circle cx="8" cy="0" r="5" fill="#f8d77b"/></g>'+kid(78,80,"#0ea5e9","#bd805e","runner-a")+kid(145,82,"#f97316","#d9a078","runner-b")+'</svg>';
  return "";
 }
 const LIVE_SCENE_CONFIG={
  KITE_FESTIVAL:{label:"Uttarayan · children chasing kites",lottieUrl:""},
  GANESH:{label:"Ganesh Chaturthi · children following Bal Ganesh",lottieUrl:""},
  VALENTINE:{label:"Valentine's Day · proposal and playful chase",lottieUrl:""},
  JANMASHTAMI:{label:"Janmashtami · Krishna and friends with butter",lottieUrl:""},
  CHRISTMAS:{label:"Christmas · Santa and children",lottieUrl:""},
  DIWALI:{label:"Diwali · children celebrating with diyas",lottieUrl:""},
  EID:{label:"Eid · children celebrating together",lottieUrl:""},
  HOLI:{label:"Holi · children playing with colours",lottieUrl:""},
  NEW_YEAR:{label:"New Year · children celebrating",lottieUrl:""},
  NAVRATRI:{label:"Navratri · children dancing Garba",lottieUrl:""},
  ONAM:{label:"Onam · children celebrating",lottieUrl:""},
  PONGAL:{label:"Pongal · children celebrating harvest",lottieUrl:""},
  RAKSHA_BANDHAN:{label:"Raksha Bandhan · siblings celebrating",lottieUrl:""}
 };
 function installBottomFade(stage){
  let sentinel=document.getElementById("as-page-end-sentinel");
  if(!sentinel){sentinel=make("div");sentinel.id="as-page-end-sentinel";sentinel.setAttribute("aria-hidden","true");document.body.append(sentinel);}
  const setHidden=hidden=>stage.classList.toggle("is-page-end",!!hidden);
  if("IntersectionObserver" in window){
   const observer=new IntersectionObserver(entries=>setHidden(entries.some(entry=>entry.isIntersecting)),{root:null,threshold:0,rootMargin:"0px 0px 0px 0px"});
   observer.observe(sentinel);
   stage._endObserver=observer;
  }else{
   const check=()=>setHidden(window.innerHeight+window.scrollY>=document.documentElement.scrollHeight-4);
   window.addEventListener("scroll",check,{passive:true});window.addEventListener("resize",check);stage._endCheck=check;check();
  }
 }
 function mountCharacterScene(family){
  const config=LIVE_SCENE_CONFIG[family];if(!config)return;
  const markup=characterScene(family);if(!markup&&!config.lottieUrl)return;
  const stage=make("div","as-character-scene as-live-character-stage");stage.id="as-live-character-stage";
  stage.setAttribute("role","img");stage.setAttribute("aria-label",config.label);
  const fallback=make("div","as-character-scene-fallback");
  const track=make("div","as-live-scene-track");
  const item=make("div","as-live-scene-item");
  if(markup){item.innerHTML=markup;item.querySelector("svg")?.setAttribute("focusable","false");}
  item.setAttribute("aria-hidden","true");
  // Lottie replacement point: <lottie-player class="as-theme-lottie" src="YOUR_CARTOON.json" background="transparent" speed="1" loop autoplay></lottie-player>
  const player=make("lottie-player","as-theme-lottie");
  player.setAttribute("aria-hidden","true");player.setAttribute("background","transparent");player.setAttribute("speed","1");player.setAttribute("loop","");player.setAttribute("autoplay","");
  player.dataset.animationUrl=config.lottieUrl;
  if(config.lottieUrl){player.setAttribute("src",config.lottieUrl);item.querySelector("svg")?.remove();}
  item.append(player);track.append(item);fallback.append(track);
  stage.append(fallback);document.body.append(stage);installBottomFade(stage);
 }

 function make(tag,cls){const n=document.createElement(tag);if(cls)n.className=cls;return n;}
 function remove(){document.getElementById(layerId)?.remove();document.querySelectorAll(".as-festival-header,.as-festival-logo-wrap").forEach(n=>n.classList.remove("as-festival-header","as-festival-logo-wrap"));document.querySelectorAll(".as-festival-corner,.as-santa-hat,.as-seasonal-greeting,.as-character-scene,#as-live-character-stage").forEach(n=>{n._endObserver?.disconnect();if(n._endCheck){window.removeEventListener("scroll",n._endCheck);window.removeEventListener("resize",n._endCheck)}n.remove()});document.getElementById("as-page-end-sentinel")?.remove();}
 function svgNode(markup,cls){const n=make("span",cls);n.innerHTML=markup;return n;}
 function apply(state){
  remove();if(!state||!state.enabled||!state.festival||state.festival==="default")return;
  const family=String(state.festival).toUpperCase().replace(/_\d{2}$/,""),style=Math.max(1,Math.min(10,Number(state.styleId)||1)),spec=ORNAMENTS[family]||{corner:rangoli,extra:sun};
  const layer=make("div");layer.id=layerId;layer.dataset.festival=family;layer.dataset.style=String(style);layer.setAttribute("aria-hidden","true");
  const trim=make("div","as-deco-topline");layer.append(trim);
  if(family==="CHRISTMAS"){
   const garland=svgNode('<svg viewBox="0 0 1200 72" preserveAspectRatio="none" aria-hidden="true"><path d="M0 5Q150 74 300 24T600 24T900 24T1200 5" fill="none" stroke="#176b43" stroke-width="8"/><path d="M0 5Q150 74 300 24T600 24T900 24T1200 5" fill="none" stroke="#d8eadb" stroke-width="2" stroke-dasharray="5 9"/><g fill="#c51f3a" stroke="#fff" stroke-width="2"><circle cx="160" cy="42" r="8"/><circle cx="174" cy="45" r="7"/><circle cx="168" cy="57" r="7"/><circle cx="490" cy="27" r="8"/><circle cx="504" cy="30" r="7"/><circle cx="498" cy="42" r="7"/><circle cx="820" cy="32" r="8"/><circle cx="834" cy="35" r="7"/><circle cx="828" cy="47" r="7"/><circle cx="1080" cy="24" r="8"/><circle cx="1094" cy="27" r="7"/><circle cx="1088" cy="39" r="7"/></g><g fill="#176b43"><path d="m135 42 24-23-5 24-19 5 22-2-12 17Zm330-16 24-22-5 24-19 5 22-2-12 17Zm330 6 24-22-5 24-19 5 22-2-12 17Zm260-8 24-22-5 24-19 5 22-2-12 17Z"/></g></svg>',"as-deco-garland");layer.append(garland);
   const greeting=make("span","as-seasonal-greeting");greeting.textContent="🎄 Season's Greetings";greeting.setAttribute("aria-label","Season's Greetings");layer.append(greeting);
  }
  const snowCount=family==="CHRISTMAS"?8+style*2:family==="NEW_YEAR"?0:style%3;
  if(family==="CHRISTMAS"||family==="NEW_YEAR"){
   const zone=make("div","as-deco-particle-zone");const count=family==="CHRISTMAS"?snowCount:12+style*2;
   for(let i=0;i<count;i++){const p=make("i",family==="CHRISTMAS"?"as-deco-snowflake":"as-deco-confetti");p.style.left=((i*37+style*11)%100)+"%";p.style.animationDelay=(-((i*0.71)%9))+"s";p.style.animationDuration=(family==="CHRISTMAS"?7+(i%5):4+(i%4))+"s";p.style.setProperty("--drift",(((i%7)-3)*12)+"px");zone.append(p)}layer.append(zone);
  }
  if(family==="HOLI"){
   const powder=make("div","as-deco-powder");for(let i=0;i<9+style;i++){const p=make("i");p.style.left=((i*31+style*9)%100)+"%";p.style.top=((i*17+style*13)%100)+"%";p.style.setProperty("--powder-hue",String((i*49+style*19)%360));p.style.transform="scale("+(0.65+(i%4)*0.22)+")";powder.append(p)}layer.append(powder);
  }
  if(spec.hanging){for(let i=0;i<2+(style%3);i++){const h=svgNode(spec.hanging,"as-deco-hanging");h.style.left=(8+i*26+(style%4)*2)+"%";h.style.animationDelay=(-i*.7)+"s";layer.append(h)}}
  /* Header corner ornaments intentionally omitted for a clean dashboard. */
  if(spec.extra){const extra=svgNode(spec.extra,"as-deco-extra");layer.append(extra)}
  document.body.append(layer);
  if(LIVE_SCENE_CONFIG[family])mountCharacterScene(family);
  const hero=document.querySelector("main#mainContent>header")||document.querySelector("main>header");
  if(hero){
   hero.classList.add("as-festival-header");
   /* Keep the dashboard header free of static mandala graphics. */
   if(family==="CHRISTMAS")hero.dataset.festivalGreeting="christmas";
  }
  if(family==="CHRISTMAS"){
   const logo=document.querySelector('aside img[src*="as-logo"],.workspace-nav-shell img[src*="as-logo"]');
   const anchor=logo?.closest("a");
   if(anchor){
    anchor.classList.add("as-festival-logo-wrap");
    anchor.append(svgNode('<svg viewBox="0 0 54 42" aria-hidden="true" focusable="false"><path d="M4 29 22 5 43 28Z" fill="#c51f3a" stroke="#8e142a" stroke-width="2"/><path d="M4 29q20-8 39 0v7H4Z" fill="#fff" stroke="#e8e8e8" stroke-width="1"/><circle cx="22" cy="5" r="4" fill="#fff"/><path d="M35 12q10-8 14 1-8 2-14-1Zm-2 3q-8 7-15 2 7-6 15-2Z" fill="#176b43"/><circle cx="32" cy="18" r="3.5" fill="#c51f3a"/><circle cx="38" cy="17" r="3" fill="#c51f3a"/></svg>',"as-santa-hat"));
   }
  }
 }
 window.AirSnatcherSeasonalDecorations={apply,remove};
 window.addEventListener("as-seasonal-theme-change",event=>apply(event.detail));
 if(window.__AS_SEASONAL_THEME__)apply(window.__AS_SEASONAL_THEME__);
})();