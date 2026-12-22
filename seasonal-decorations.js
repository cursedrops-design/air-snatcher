(()=> {
 "use strict";
 const layerId="as-seasonal-decorations";
 const make=(tag,cls)=>{const node=document.createElement(tag);if(cls)node.className=cls;return node;};
 const svg=(family,index)=>{
  const common='viewBox="0 0 40 40" role="presentation" focusable="false"';
  const art={
   CHRISTMAS:['<path d="M20 3 24 14 36 14 26 21 30 34 20 26 10 34 14 21 4 14 16 14Z" fill="currentColor"/><circle cx="20" cy="20" r="3" fill="#fff"/>','<path d="M20 4 24 16 36 20 24 24 20 36 16 24 4 20 16 16Z" fill="currentColor"/>'],
   DIWALI:['<path d="M5 24 Q20 38 35 24 Q20 28 5 24Z" fill="currentColor"/><path d="M20 3 C9 15 17 20 20 22 C26 15 27 10 20 3Z" fill="#e5a52c"/><path d="M10 29h20" stroke="currentColor" stroke-width="2"/>','<circle cx="20" cy="20" r="13" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 5 23 16 35 20 23 24 20 35 17 24 5 20 17 16Z" fill="currentColor"/>'],
   EID:['<path d="M27 5a15 15 0 1 0 8 25A14 14 0 0 1 27 5Z" fill="currentColor"/><path d="m29 8 2 5 5 1-5 2-2 5-2-5-5-2 5-1Z" fill="#d6b35b"/>','<path d="m20 4 4 11 12 5-12 4-4 12-4-12-12-4 12-5Z" fill="currentColor"/>'],
   HOLI:['<circle cx="13" cy="13" r="7" fill="#e44f9c"/><circle cx="28" cy="12" r="6" fill="#f5bd45"/><circle cx="20" cy="27" r="9" fill="#4ba9d6"/><circle cx="31" cy="29" r="4" fill="#8b63c9"/>','<path d="M7 29Q14 5 22 18T35 10" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="9" cy="10" r="4" fill="#f5bd45"/><circle cx="30" cy="30" r="5" fill="#e44f9c"/>'],
   NEW_YEAR:['<path d="M20 2 23 15 36 20 23 25 20 38 17 25 4 20 17 15Z" fill="currentColor"/><circle cx="20" cy="20" r="4" fill="#fff"/>','<path d="M20 2v36M2 20h36M7 7l26 26M33 7 7 33" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><circle cx="20" cy="20" r="5" fill="#d6b35b"/>'],
   KITE_FESTIVAL:['<path d="m20 3 15 17-15 17L5 20Z" fill="currentColor"/><path d="m20 3 0 34M5 20h30M20 37q-8 0-4 5" stroke="#fff" stroke-width="1.5" fill="none"/>','<path d="m20 4 14 16-14 16L6 20Z" fill="currentColor"/><path d="M20 36q-9 3-4 7" stroke="currentColor" stroke-width="2" fill="none"/>'],
   VALENTINE:['<path d="M20 35S3 24 5 13C7 3 18 5 20 13 23 5 34 3 36 13 38 24 20 35 20 35Z" fill="currentColor"/>','<path d="M20 35S3 24 5 13C7 3 18 5 20 13 23 5 34 3 36 13 38 24 20 35 20 35Z" fill="none" stroke="currentColor" stroke-width="3"/>'],
   JANMASHTAMI:['<path d="M20 4c-8 9-8 22 0 32 8-10 8-23 0-32Z" fill="currentColor"/><path d="M9 12q11 9 22 0M8 25q12-8 24 0" stroke="#d6b35b" stroke-width="2" fill="none"/>','<circle cx="20" cy="20" r="14" fill="none" stroke="currentColor" stroke-width="3"/><path d="M20 6v28M6 20h28M11 11l18 18M29 11 11 29" stroke="currentColor" stroke-width="2"/>']
  };
  const pair=art[family]||['<circle cx="20" cy="20" r="14" fill="none" stroke="currentColor" stroke-width="3"/><path d="m20 5 4 11 11 4-11 4-4 11-4-11-11-4 11-4Z" fill="currentColor"/>','<path d="M20 3 24 16 37 20 24 24 20 37 16 24 3 20 16 16Z" fill="currentColor"/>'];
  return '<svg '+common+'>'+pair[index%pair.length]+'</svg>';
 };
 function remove(){
  document.getElementById(layerId)?.remove();
  document.querySelectorAll(".as-festival-header").forEach(node=>node.classList.remove("as-festival-header"));
  document.querySelectorAll(".as-festival-ornament-row").forEach(node=>node.remove());
 }
 function apply(state){
  remove();
  if(!state||!state.enabled||!state.festival||state.festival==="default")return;
  const family=String(state.festival).toUpperCase().replace(/_\d{2}$/,"");
  const style=Math.max(1,Math.min(10,Number(state.styleId)||1));
  const layer=make("div");layer.id=layerId;layer.dataset.festival=family;layer.dataset.style=String(style);
  layer.setAttribute("aria-hidden","true");
  const strip=make("div","as-deco-topline");layer.append(strip);document.body.append(layer);
  const hero=document.querySelector("main#mainContent>header")||document.querySelector("main>header");
  if(hero){
   hero.classList.add("as-festival-header");hero.dataset.festival=family;hero.dataset.festivalStyle=String(style);
   const row=make("div","as-festival-ornament-row");row.dataset.festival=family;row.dataset.style=String(style);
   row.setAttribute("aria-hidden","true");
   const count=style>=8?5:3;
   for(let i=0;i<count;i++){const ornament=make("span","as-festival-ornament");ornament.innerHTML=svg(family,i);row.append(ornament);}
   hero.insertAdjacentElement("afterend",row);
  }
 }
 window.AirSnatcherSeasonalDecorations={apply,remove};
 window.addEventListener("as-seasonal-theme-change",event=>apply(event.detail));
 if(window.__AS_SEASONAL_THEME__)apply(window.__AS_SEASONAL_THEME__);
})();