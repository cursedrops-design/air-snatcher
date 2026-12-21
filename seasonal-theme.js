(()=>{
 "use strict";
 const VARS=["--user-festival-accent","--user-festival-accent-2","--user-festival-glow","--user-festival-soft","--user-festival-ink"];
 let busy=false;
 const catalog=()=>Array.isArray(window.AIR_SNATCHER_SEASONAL_THEMES)?window.AIR_SNATCHER_SEASONAL_THEMES:[];
 const normalizePreview=()=>{
  const params=new URLSearchParams(location.search);
  const raw=params.get("previewTheme")||params.get("theme_preview")||"";
  if(!raw)return null;
  const normalized=raw.trim().toUpperCase().replace(/-/g,"_");
  if(/^[A-Z_]+_?(0[1-9]|10)$/.test(normalized)){
   const match=normalized.match(/^([A-Z_]+?)_?(0[1-9]|10)$/);return match?match[1]+"_"+match[2]:null;
  }
  if(/^[A-Z_]+$/.test(normalized))return normalized+"_01";
  return null;
 };
 const stateFor=theme=>theme?{festival:String(theme.family||theme.key.replace(/_\\d{2}$/,"")).toUpperCase(),styleId:Number(theme.number)||1,enabled:true,themeKey:theme.key}:{festival:"default",styleId:null,enabled:false,themeKey:null};
 const paint=state=>{
  const body=document.body;if(!body)return;
  const key=state&&state.enabled?String(state.themeKey||String(state.festival||"")+"_"+String(state.styleId||1).padStart(2,"0")):"";
  const theme=catalog().find(item=>item.key===key)||null;
  body.classList.toggle("seasonal-festival",!!theme);
  body.dataset.userTheme=theme?theme.key:"LUXURY_SILVER";
  if(theme){
   [theme.accent,theme.accent2,theme.glow,theme.soft,theme.ink].forEach((value,index)=>body.style.setProperty(VARS[index],value));
   body.dataset.festivalName=String(theme.family||"").toLowerCase();
   body.dataset.festivalStyle=String(theme.number||1);
   body.dataset.seasonalThemeKey=theme.key;
   body.dataset.seasonalThemeStatus="applied";
  }else{
   VARS.forEach(name=>body.style.removeProperty(name));
   ["festivalName","festivalStyle","seasonalThemeKey"].forEach(name=>delete body.dataset[name]);
   body.dataset.seasonalThemeStatus="luxury-silver-default";
  }
  const finalState=stateFor(theme);
  window.__AS_SEASONAL_THEME__=finalState;
  if(typeof window.dispatchEvent==="function"&&typeof CustomEvent==="function")window.dispatchEvent(new CustomEvent("as-seasonal-theme-change",{detail:finalState}));
  else if(window.AirSnatcherSeasonalDecorations)window.AirSnatcherSeasonalDecorations.apply(finalState);
 };
 const apply=async()=>{
  if(busy||!document.body)return;
  busy=true;
  try{
   const preview=normalizePreview();
   if(preview){
    const selected=catalog().find(item=>item.key===preview);
    if(selected){paint(stateFor(selected));document.body.dataset.seasonalThemePreview="owner-preview";}
    else{paint({enabled:false});document.body.dataset.seasonalThemeError="Unknown preview theme: "+preview;}
    return;
   }
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500);
   try{
    const response=await fetch("/api/active-theme",{method:"GET",cache:"no-store",credentials:"same-origin",headers:{Accept:"application/json"},signal:controller.signal});
    if(!response.ok)throw new Error("Active theme request failed ("+response.status+").");
    const payload=await response.json();
    paint(payload);
    delete document.body.dataset.seasonalThemeError;delete document.body.dataset.seasonalThemePreview;
   }finally{clearTimeout(timer)}
  }catch(error){
   document.body.dataset.seasonalThemeStatus="schedule-unavailable";
   document.body.dataset.seasonalThemeError=String(error&&error.message||"Unable to load active theme").slice(0,160);
   if(!window.__AS_SEASONAL_THEME__)paint({enabled:false});
  }finally{busy=false;}
 };
 const start=()=>{apply();};
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
 window.addEventListener("pageshow",apply);
 window.addEventListener("focus",apply);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)apply()});
 window.setInterval(()=>{if(!document.hidden)apply()},60000);
 window.addEventListener("as-seasonal-preview",event=>paint(event.detail||{festival:"default",enabled:false}));
 window.AirSnatcherSeasonalTheme={apply,previewKey:normalizePreview};
})();