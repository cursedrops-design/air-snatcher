(()=>{
 const LEGACY={SANTA:"CHRISTMAS_01",KITE:"KITE_FESTIVAL_01",HOLI:"HOLI_01",DIWALI:"DIWALI_01",EID:"EID_01",NEW_YEAR:"NEW_YEAR_01"};
 const VARS=["--user-festival-accent","--user-festival-accent-2","--user-festival-glow","--user-festival-soft","--user-festival-ink"];
 const isValidDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||""))&&Number.isFinite(Date.parse(value+"T00:00:00Z"))&&new Date(value+"T00:00:00Z").toISOString().slice(0,10)===value;
 const apply=async()=>{
  const body=document.body;
  if(!body||!body.classList.contains("user-luxury-silver"))return;
  try{
   const response=await fetch("/api/seasonal-theme?refresh="+Date.now(),{method:"GET",cache:"no-store",credentials:"same-origin",headers:{"Accept":"application/json"}});
   if(!response.ok)throw new Error("Theme schedule request failed ("+response.status+").");
   const payload=await response.json();
   const schedules=Array.isArray(payload.schedules)?payload.schedules:[];
   const now=new Date(),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
   const active=schedules.filter(item=>(item.enabled===1||item.enabled==="1"||item.enabled===true||item.enabled==="true")&&isValidDate(item.start_date)&&isValidDate(item.end_date)&&today>=item.start_date&&today<=item.end_date).sort((a,b)=>String(a.start_date).localeCompare(String(b.start_date)))[0];
   const key=active?(LEGACY[String(active.theme_key||"")]||String(active.theme_key||"")):"LUXURY_SILVER";
   const catalog=window.AIR_SNATCHER_SEASONAL_THEMES||[];
   const theme=catalog.find(item=>item.key===key);
   body.dataset.userTheme=theme?theme.key:"LUXURY_SILVER";
   body.classList.toggle("seasonal-festival",!!theme);
   if(theme){
    const values=[theme.accent,theme.accent2,theme.glow,theme.soft,theme.ink];
    VARS.forEach((name,index)=>body.style.setProperty(name,values[index]));
    body.dataset.festivalName=theme.family;
    body.dataset.festivalStyle=String(theme.number||1);
   }else{
    VARS.forEach(name=>body.style.removeProperty(name));
    delete body.dataset.festivalName;delete body.dataset.festivalStyle;
   }
   body.dataset.seasonalThemeStatus=theme?"applied":"luxury-silver-default";
  }catch(error){
   body.dataset.seasonalThemeStatus="schedule-unavailable";
   /* Fail safely: keep the Luxury Silver base if the public schedule cannot load. */
  }
 };
 const start=()=>{apply();};
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
 window.addEventListener?.("pageshow",()=>{if(document.body?.classList.contains("user-luxury-silver"))apply();});
 window.addEventListener?.("focus",()=>{if(document.body?.classList.contains("user-luxury-silver"))apply();});
})();
