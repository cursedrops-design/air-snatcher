(()=>{
 "use strict";
 const LEGACY={SANTA:"CHRISTMAS_01",KITE:"KITE_FESTIVAL_01",HOLI:"HOLI_01",DIWALI:"DIWALI_01",EID:"EID_01",NEW_YEAR:"NEW_YEAR_01"};
 const VARS=["--user-festival-accent","--user-festival-accent-2","--user-festival-glow","--user-festival-soft","--user-festival-ink"];
 let requestInFlight=false,retryTimer=null;
 const isEnabled=value=>value===true||Number(value)===1||String(value).toLowerCase()==="true";
 const todayLocal=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
 const apply=async()=>{
  const body=document.body;
  if(!body||!body.classList.contains("user-luxury-silver")||requestInFlight)return;
  requestInFlight=true;
  try{
   const response=await fetch("/api/seasonal-theme",{method:"GET",cache:"no-store",credentials:"same-origin",headers:{"Accept":"application/json"}});
   if(!response.ok)throw new Error("Theme schedule request failed ("+response.status+").");
   const payload=await response.json();
   if(!payload||!Array.isArray(payload.schedules))throw new Error("Theme schedule response is invalid.");
   const today=todayLocal();
   const active=payload.schedules.filter(item=>isEnabled(item.enabled)&&/^\d{4}-\d{2}-\d{2}$/.test(String(item.start_date||""))&&/^\d{4}-\d{2}-\d{2}$/.test(String(item.end_date||""))&&String(item.start_date)<=today&&String(item.end_date)>=today).sort((a,b)=>String(b.start_date).localeCompare(String(a.start_date)))[0];
   const configured=String(payload.active_theme_key||"AUTO");
   const key=configured!=="AUTO"?configured:(active?(LEGACY[String(active.theme_key||"")]||String(active.theme_key||"")):"LUXURY_SILVER");
   const catalog=Array.isArray(window.AIR_SNATCHER_SEASONAL_THEMES)?window.AIR_SNATCHER_SEASONAL_THEMES:[];
   const theme=catalog.find(item=>item.key===key);
   body.dataset.userTheme=theme?theme.key:"LUXURY_SILVER";
   body.classList.toggle("seasonal-festival",!!theme);
   if(theme){
    const values=[theme.accent,theme.accent2,theme.glow,theme.soft,theme.ink];
    VARS.forEach((name,index)=>body.style.setProperty(name,values[index]));
    body.dataset.festivalName=theme.family;
    body.dataset.festivalStyle=String(theme.number||1);
    body.dataset.seasonalThemeStatus="applied";
    body.dataset.seasonalThemeKey=theme.key;
   }else{
    VARS.forEach(name=>body.style.removeProperty(name));
    delete body.dataset.festivalName;delete body.dataset.festivalStyle;delete body.dataset.seasonalThemeKey;
    body.dataset.seasonalThemeStatus=active?"catalog-entry-missing":"luxury-silver-default";
   }
   delete body.dataset.seasonalThemeError;
  }catch(error){
   body.dataset.seasonalThemeStatus="schedule-unavailable";
   body.dataset.seasonalThemeError=String(error&&error.message||"Unable to load schedule").slice(0,180);
   if(retryTimer)clearTimeout(retryTimer);
   retryTimer=setTimeout(()=>{retryTimer=null;apply();},5000);
  }finally{requestInFlight=false;}
 };
 const start=()=>{apply();};
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
 window.addEventListener("pageshow",()=>{if(document.body?.classList.contains("user-luxury-silver"))apply();});
 window.addEventListener("focus",()=>{if(document.body?.classList.contains("user-luxury-silver"))apply();});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden&&document.body?.classList.contains("user-luxury-silver"))apply();});
 window.setInterval?.(()=>{if(!document.hidden&&document.body?.classList.contains("user-luxury-silver"))apply();},60000);
})();