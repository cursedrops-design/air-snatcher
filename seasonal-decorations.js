(()=>{
 "use strict";
 const layerId="as-seasonal-decorations";
 const make=(tag,cls)=>{const node=document.createElement(tag);if(cls)node.className=cls;return node;};
 function remove(){
  document.getElementById(layerId)?.remove();
  document.querySelectorAll(".as-festival-header").forEach(node=>node.classList.remove("as-festival-header"));
 }
 function apply(state){
  remove();
  if(!state||!state.enabled||!state.festival||state.festival==="default")return;
  const family=String(state.festival).toUpperCase().replace(/_\d{2}$/,"");
  const style=Math.max(1,Math.min(10,Number(state.styleId)||1));
  const layer=make("div");layer.id=layerId;layer.dataset.festival=family;layer.dataset.style=String(style);
  layer.setAttribute("aria-hidden","true");
  const strip=make("div","as-deco-topline");layer.append(strip);
  document.body.append(layer);
  const hero=document.querySelector("main#mainContent>header")||document.querySelector("main>header");
  if(hero){hero.classList.add("as-festival-header");hero.dataset.festival=family;hero.dataset.festivalStyle=String(style);}
 }
 window.AirSnatcherSeasonalDecorations={apply,remove};
 window.addEventListener("as-seasonal-theme-change",event=>apply(event.detail));
 if(window.__AS_SEASONAL_THEME__)apply(window.__AS_SEASONAL_THEME__);
})();