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
  const runner=(cls,shirt="#0ea5e9",skin="#bd805e",extra="")=>'<div class="as-person as-kid '+cls+' '+extra+'"><span class="as-head" style="--skin:'+skin+'"><i class="as-hair"></i><i class="as-eye"></i></span><span class="as-body" style="--shirt:'+shirt+'"></span><span class="as-arm as-arm-left" style="--skin:'+skin+'"></span><span class="as-arm as-arm-right" style="--skin:'+skin+'"></span><span class="as-leg as-leg-left"></span><span class="as-leg as-leg-right"></span></div>';
  const kids=()=>runner("runner-a","#f97316","#c98b65")+runner("runner-b","#0ea5e9","#8d5b42")+runner("runner-c","#8b5cf6","#d9a078")+runner("runner-d","#16a34a","#bd805e");
  const kites='<div class="as-kite kite-one"><i></i><b></b></div><div class="as-kite kite-two"><i></i><b></b></div><div class="as-kite kite-three"><i></i><b></b></div>';
  if(family==="KITE_FESTIVAL")return '<div class="as-festival-scene as-scene-uttarayan"><div class="as-kite-sky">'+kites+'</div><div class="as-scene-crew">'+runner("runner-a kite-chaser","#f97316","#c98b65")+runner("runner-b kite-chaser","#0ea5e9","#8d5b42")+runner("runner-c kite-chaser","#8b5cf6","#d9a078")+runner("runner-d kite-chaser","#16a34a","#bd805e")+'</div></div>';
  if(family==="GANESH")return '<div class="as-festival-scene as-scene-ganesh-festival"><div class="as-ganesh"><i class="as-ganesh-ear ear-left"></i><i class="as-ganesh-ear ear-right"></i><i class="as-ganesh-crown"></i><i class="as-ganesh-head"><b class="as-ganesh-eye eye-left"></b><b class="as-ganesh-eye eye-right"></b><b class="as-ganesh-trunk"></b></i><i class="as-ganesh-body"></i><i class="as-ganesh-arm arm-left"></i><i class="as-ganesh-arm arm-right"></i><i class="as-ganesh-leg leg-left"></i><i class="as-ganesh-leg leg-right"></i></div><div class="as-scene-crew">'+kids()+'</div></div>';
  if(family==="VALENTINE")return '<div class="as-festival-scene as-scene-valentine"><div class="as-valentine-boy as-person"><span class="as-head" style="--skin:#d9a078"><i class="as-hair"></i><i class="as-eye"></i></span><span class="as-body" style="--shirt:#3b82f6"></span><span class="as-arm as-arm-left"></span><span class="as-arm as-arm-right"></span><span class="as-leg as-leg-left"></span><span class="as-leg as-leg-right"></span><i class="as-flower">✿</i><i class="as-heart">♥</i></div><div class="as-valentine-girl as-person"><span class="as-head" style="--skin:#b97855"><i class="as-hair"></i><i class="as-eye"></i></span><span class="as-body" style="--shirt:#ec4899"></span><span class="as-arm as-arm-left"></span><span class="as-arm as-arm-right"></span><span class="as-leg as-leg-left"></span><span class="as-leg as-leg-right"></span><i class="as-angry-mark">!</i></div></div>';
  if(family==="JANMASHTAMI")return '<div class="as-festival-scene as-scene-janmashtami"><div class="as-krishna as-person"><span class="as-head" style="--skin:#5b9ee8"><i class="as-hair"></i><i class="as-eye"></i></span><i class="as-peacock-feather"></i><span class="as-body" style="--shirt:#f2c14e"></span><span class="as-arm as-arm-left"></span><span class="as-arm as-arm-right"></span><span class="as-leg as-leg-left"></span><span class="as-leg as-leg-right"></span><i class="as-matki"><b></b></i></div><div class="as-janmashtami-friends">'+runner("friend-one","#ec4899","#c58b6b")+runner("friend-two","#8b5cf6","#a86f50")+runner("friend-three","#0ea5e9","#d9a078")+runner("friend-four","#f97316","#bd805e")+'</div></div>';
  return '<div class="as-festival-scene as-scene-generic"><div class="as-festival-token">'+(family==="CHRISTMAS"?"★":family==="DIWALI"?"✦":family==="EID"?"☾":family==="HOLI"?"●":family==="NAVRATRI"?"✧":family==="PONGAL"?"☀":"✿")+'</div><div class="as-scene-crew">'+kids()+'</div></div>';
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
  const update=()=>{stage.style.opacity=(window.innerHeight+window.scrollY>=document.body.offsetHeight-50)?"0":"1";};
  stage._scrollFadeHandler=update;
  window.addEventListener("scroll",update,{passive:true});
  window.addEventListener("resize",update);
  update();
 }
 function mountCharacterScene(family){
  const config=LIVE_SCENE_CONFIG[family];if(!config)return;
  const markup=characterScene(family);if(!markup)return;
  const stage=make("div","as-character-scene as-live-character-stage");stage.id="as-live-character-stage";
  stage.setAttribute("role","img");stage.setAttribute("aria-label",config.label);
  stage.setAttribute("aria-hidden","true");
  const track=make("div","as-live-scene-track");
  const item=make("div","as-live-scene-item");
  item.innerHTML=markup;
  item.setAttribute("aria-hidden","true");
  track.append(item);stage.append(track);document.body.append(stage);
  // Lottie placeholder (optional future enhancement only; CSS keyframes run independently):
  // <lottie-player class="as-theme-lottie" src="YOUR_CARTOON.json" background="transparent" speed="1" loop autoplay></lottie-player>
  installBottomFade(stage);
 }
 function make(tag,cls){const n=document.createElement(tag);if(cls)n.className=cls;return n;}
 function remove(){document.getElementById(layerId)?.remove();document.querySelectorAll(".as-festival-header,.as-festival-logo-wrap").forEach(n=>n.classList.remove("as-festival-header","as-festival-logo-wrap"));document.querySelectorAll(".as-festival-corner,.as-santa-hat,.as-seasonal-greeting,.as-character-scene,#as-live-character-stage").forEach(n=>{if(n._scrollFadeHandler){window.removeEventListener("scroll",n._scrollFadeHandler);window.removeEventListener("resize",n._scrollFadeHandler)}n.remove()});document.getElementById("as-page-end-sentinel")?.remove();}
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