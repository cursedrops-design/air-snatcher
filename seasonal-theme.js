(()=>{
 "use strict";
 const VARS=["--user-festival-accent","--user-festival-accent-2","--user-festival-glow","--user-festival-soft","--user-festival-ink"];
 let busy=false,retry=null;
 const catalog=()=>Array.isArray(window.AIR_SNATCHER_SEASONAL_THEMES)?window.AIR_SNATCHER_SEASONAL_THEMES:[];
 const previewKey=()=>{const key=new URLSearchParams(location.search).get("theme_preview")||"";return /^[A-Z_]+_(0[1-9]|10)$/.test(key)?key:null;};
 const render=payload=>{
  const body=document.body;if(!body||!body.classList.contains("user-luxury-silver"))return;
  const key=payload&&payload.enabled?String(payload.themeKey||String(payload.festival||"")+"_"+String(payload.styleId||1).padStart(2,"0")):"";
  const theme=catalog().find(x=>x.key===key)||null;
  body.classList.toggle("seasonal-festival",!!theme);
  body.dataset.userTheme=theme?theme.key:"LUXURY_SILVER";
  if(theme){
   const values=[theme.accent,theme.accent2,theme.glow,theme.soft,theme.ink];
   VARS.forEach((name,i)=>body.style.setProperty(name,values[i]));
   body.dataset.festivalName=theme.family;body.dataset.festivalStyle=String(theme.number||1);body.dataset.seasonalThemeKey=theme.key;body.dataset.seasonalThemeStatus="applied";
  }else{
   VARS.forEach(name=>body.style.removeProperty(name));
   delete body.dataset.festivalName;delete body.dataset.festivalStyle;delete body.dataset.seasonalThemeKey;
   body.dataset.seasonalThemeStatus="luxury-silver-default";
  }
  const state=theme?{festival:theme.key.replace(/_\d{2}$/,""),styleId:theme.number,enabled:true,themeKey:theme.key}:{festival:"default",styleId:null,enabled:false,themeKey:null};
  window.__AS_SEASONAL_THEME__=state;
  if(window.AirSnatcherSeasonalDecorations)window.AirSnatcherSeasonalDecorations.apply(state);
 };
 const apply=async()=>{
  if(busy||!document.body?.classList.contains("user-luxury-silver"))return;
  busy=true;
  try{
   const preview=previewKey();
   if(preview){const t=catalog().find(x=>x.key===preview);render(t?{festival:t.key.replace(/_\d{2}$/,""),styleId:t.number,themeKey:t.key,enabled:true}:{festival:"default",enabled:false});}
   else{
    const response=await fetch("/api/active-theme",{method:"GET",cache:"no-store",credentials:"same-origin",headers:{Accept:"application/json"}});
    if(!response.ok)throw new Error("Active theme request failed ("+response.status+").");
    const payload=await response.json();render(payload);
   }
   delete document.body.dataset.seasonalThemeError;
  }catch(error){
   document.body.dataset.seasonalThemeStatus="schedule-unavailable";
   document.body.dataset.seasonalThemeError=String(error?.message||"Unable to load active theme").slice(0,160);
   if(retry)clearTimeout(retry);retry=setTimeout(()=>{retry=null;apply()},5000);
  }finally{busy=false;}
 };
 const start=()=>apply();
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
 window.addEventListener("pageshow",apply);window.addEventListener("focus",apply);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)apply()});
 window.setInterval(()=>{if(!document.hidden)apply()},60000);
 window.addEventListener("as-seasonal-preview",event=>render(event.detail||{festival:"default",enabled:false}));
})();