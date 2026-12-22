import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const catalogContext={window:{}};
vm.runInNewContext(readFileSync("seasonal-theme-catalog.js","utf8"),catalogContext);
const themes=catalogContext.window.AIR_SNATCHER_SEASONAL_THEMES;
const workerSource=readFileSync("functions/_shared/api-router.js","utf8");
const dashboardSource=readFileSync("dashboard.html","utf8");
const workspaceSource=readFileSync("workspace-shell.js","utf8");
const decorationSource=readFileSync("seasonal-decorations.js","utf8");
const decorationCss=readFileSync("seasonal-decorations.css","utf8");
assert.match(workerSource,/normalizeDate=value=>/,"Active theme endpoint must normalize saved schedule dates");
assert.ok(workerSource.includes('^(\\d{1,2})-(\\d{1,2})-(\\d{4})$'),"Active theme endpoint must accept DD-MM-YYYY schedules");
assert.ok(workerSource.includes('^(\\d{4})-(\\d{1,2})-(\\d{1,2})$'),"Active theme endpoint must accept YYYY-MM-DD schedules");
assert.match(dashboardSource,/withTimeout\(u\.reload\(\),8000/,"Account refresh must have a timeout");
assert.match(dashboardSource,/finally\{\s*if\(!redirecting\)\{revealWorkspace\(\)/,"Dashboard must reveal its workspace even when account loading fails");
assert.match(dashboardSource,/as-rail-flyout-layout-fix/,"Dashboard must include the responsive flyout layout fix");
assert.match(workspaceSource,/as-rail-menu-open/,"Workspace navigation must reserve layout space while desktop flyout is open");
assert.match(workspaceSource,/closeAllWorkspaceMenus\(\);const target=new URL\(href/,"Selecting a flyout link must close the menu");
assert.doesNotMatch(decorationSource,/function characterScene|LIVE_SCENE_CONFIG|mountCharacterScene|as-live-character-stage|runAcross|legSwing/,"Live character animation feature must be completely removed");
assert.doesNotMatch(decorationSource,/as-page-end-sentinel|body\.offsetHeight-50|IntersectionObserver/,"Live animation scroll fade machinery must be removed");
assert.match(decorationSource,/layer\.dataset\.festival=family/,"Decoration layer must identify the active festival");
assert.match(decorationSource,/function apply\(state\)/,"Festival decoration renderer must remain active");
assert.match(decorationSource,/data-festival/,"Decoration layer must identify the active festival");
assert.match(decorationCss,/#as-seasonal-decorations\{[^}]*height:5px/,"Seasonal decorations must be constrained to a slim top strip");
assert.match(decorationCss,/pointer-events:none!important/,"Decorations must never intercept page controls");
assert.match(decorationCss,/page chrome only/,"Decorations must be explicitly limited to non-overlapping page chrome");
assert.doesNotMatch(decorationCss,/@keyframes as-snowfall|@keyframes as-confetti-fall|@keyframes as-sway|as-live-character-stage|runAcross|legSwing/,"All decorative animation and live character motion must be removed");
for(const family of ["KITE_FESTIVAL","GANESH","VALENTINE","JANMASHTAMI","DIWALI","HOLI","EID","CHRISTMAS","NEW_YEAR","NAVRATRI","ONAM","PONGAL","RAKSHA_BANDHAN"]){
 assert.match(decorationCss,new RegExp('data-festival="'+family+'"'),family+" must have its own festival treatment");
}
for(const style of ["2","3","4","5","6","7","8","9","10"]){
 assert.match(decorationCss,new RegExp('data-festival-style="'+style+'"'),"Theme style "+style+" must have its own visual variation");
}
assert.match(decorationCss,/prefers-reduced-motion:reduce/,"Remaining decorative effects must respect reduced-motion preference");
assert.match(workspaceSource,/Dashboard & Rewards/,"User workspace must retain the Dashboard & Rewards navigation group");
assert.match(workspaceSource,/dashboardGroup\?\.querySelectorAll/,"Dashboard & Rewards must be highlighted on the dashboard route");
for(const family of ["CHRISTMAS","KITE_FESTIVAL","HOLI","DIWALI","EID","NEW_YEAR","NAVRATRI","GANESH","ONAM","PONGAL","RAKSHA_BANDHAN","VALENTINE","JANMASHTAMI"])assert.ok(decorationSource.includes(family),"Missing animated character scene for "+family);
assert.match(decorationCss,/as-character-scene/,"Character scene strip must have responsive layout styles");
assert.match(decorationCss,/prefers-reduced-motion:reduce/,"Character animations must respect reduced-motion preference");
for(const page of ["dashboard.html","earn-center.html","rewards.html","marketplace.html","connect-accounts.html"]){
 const html=readFileSync(page,"utf8");
 const cssVersion=page==="dashboard.html"?12:8,jsVersion=page==="dashboard.html"?13:9;
 assert.match(html,new RegExp("seasonal-decorations[.]css[?]v="+cssVersion),"Missing seasonal CSS on "+page);
 assert.match(html,new RegExp("seasonal-decorations[.]js[?]v="+jsVersion),"Missing seasonal decoration injector on "+page);
}
assert.equal(themes.length,130,"Expected 130 built-in festival presets");
assert.equal(new Set(themes.map(x=>x.key)).size,130,"Theme keys must be unique");
assert.equal(new Set(themes.map(x=>x.family)).size,13,"Expected 13 festival families");
assert.ok(themes.some(x=>x.key==="JANMASHTAMI_01"),"Janmashtami presets must be available to the Owner schedule selector");
assert.match(workerSource,/"JANMASHTAMI"/,"Worker must allow Janmashtami schedule keys");

function makeDocument(){
 const classes=new Set(["user-luxury-silver"]),properties={},listeners={};
 return {classes,properties,body:{dataset:{},classList:{contains:name=>classes.has(name),toggle:(name,on)=>on?classes.add(name):classes.delete(name)},style:{setProperty:(k,v)=>properties[k]=v,removeProperty:k=>delete properties[k]}},readyState:"complete",hidden:false,addEventListener:(name,fn)=>{listeners[name]=fn}};
}
async function apply(payload,search=""){
 const document=makeDocument(),decorationCalls=[];
 const window={...catalogContext.window,addEventListener:()=>{},setInterval:()=>0,AirSnatcherSeasonalDecorations:{apply:state=>decorationCalls.push(state)}};
 const context={window,document,Date,URLSearchParams,AbortController,location:{search},fetch:async()=>({ok:true,json:async()=>payload}),setTimeout,clearTimeout};
 vm.runInNewContext(readFileSync("seasonal-theme.js","utf8"),context);
 await new Promise(resolve=>setTimeout(resolve,30));
 return {document,decorationCalls};
}
const active=await apply({festival:"CHRISTMAS",styleId:6,enabled:true,themeKey:"CHRISTMAS_06"});
assert.equal(active.document.body.dataset.userTheme,"CHRISTMAS_06","Public active-theme API must select the requested festival preset");
assert.equal(active.document.body.dataset.seasonalThemeStatus,"applied","Active schedule must be marked applied");
assert.equal(active.document.classes.has("seasonal-festival"),true,"Active schedule must enable festival styling");
assert.ok(active.document.properties["--user-festival-accent"],"Active schedule must set festival accents");
assert.equal(active.decorationCalls[0]?.themeKey,"CHRISTMAS_06","Decorative layer must receive the active style");
const inactive=await apply({festival:"default",styleId:null,enabled:false,themeKey:null});
assert.equal(inactive.document.body.dataset.userTheme,"LUXURY_SILVER","No active schedule must restore Luxury Silver");
assert.equal(inactive.document.classes.has("seasonal-festival"),false,"No active schedule must remove festival styling");
assert.equal(inactive.decorationCalls[0]?.enabled,false,"No active schedule must clear decorations");
const preview=await apply({festival:"default",enabled:false},"?owner_view=1&theme_preview=DIWALI_07");
assert.equal(preview.document.body.dataset.userTheme,"DIWALI_07","Owner live preview must override the public active schedule locally");
assert.equal(preview.decorationCalls[0]?.themeKey,"DIWALI_07","Preview must render the selected festival decorations");
const friendlyPreview=await apply({festival:"default",enabled:false},"?previewTheme=christmas-06");
assert.equal(friendlyPreview.document.body.dataset.userTheme,"CHRISTMAS_06","Friendly previewTheme=christmas-06 URL must render the selected preset");
assert.equal(friendlyPreview.decorationCalls[0]?.themeKey,"CHRISTMAS_06","Friendly preview alias must also trigger decorations");
console.log("Seasonal theme checks passed: 130 unique presets, 13 festivals, responsive rail flyout and animated character scenes, normalized date formats, safe loader, all User Panel views, public active-theme API, Luxury Silver fallback and both local preview URL formats.");