import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const catalogContext={window:{}};
vm.runInNewContext(readFileSync("seasonal-theme-catalog.js","utf8"),catalogContext);
const themes=catalogContext.window.AIR_SNATCHER_SEASONAL_THEMES;
const workerSource=readFileSync("functions/api/[[route]].js","utf8");
const dashboardSource=readFileSync("dashboard.html","utf8");
assert.match(workerSource,/normalizeDate=value=>/,"Active theme endpoint must normalize saved schedule dates");
assert.ok(workerSource.includes(String.raw`^(\d{1,2})-(\d{1,2})-(\d{4})import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const catalogContext={window:{}};
vm.runInNewContext(readFileSync("seasonal-theme-catalog.js","utf8"),catalogContext);
const themes=catalogContext.window.AIR_SNATCHER_SEASONAL_THEMES;
const workerSource=readFileSync("functions/api/[[route]].js","utf8");
const dashboardSource=readFileSync("dashboard.html","utf8");
assert.match(workerSource,/normalizeDate=value=>/,"Active theme endpoint must normalize saved schedule dates");
),"Active theme endpoint must accept DD-MM-YYYY schedules");
assert.ok(workerSource.includes(String.raw`^(\d{4})-(\d{1,2})-(\d{1,2})import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const catalogContext={window:{}};
vm.runInNewContext(readFileSync("seasonal-theme-catalog.js","utf8"),catalogContext);
const themes=catalogContext.window.AIR_SNATCHER_SEASONAL_THEMES;
const workerSource=readFileSync("functions/api/[[route]].js","utf8");
const dashboardSource=readFileSync("dashboard.html","utf8");
assert.match(workerSource,/normalizeDate=value=>/,"Active theme endpoint must normalize saved schedule dates");
assert.ok(workerSource.includes(String.raw`^(\d{1,2})-(\d{1,2})-(\d{4})import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const catalogContext={window:{}};
vm.runInNewContext(readFileSync("seasonal-theme-catalog.js","utf8"),catalogContext);
const themes=catalogContext.window.AIR_SNATCHER_SEASONAL_THEMES;
const workerSource=readFileSync("functions/api/[[route]].js","utf8");
const dashboardSource=readFileSync("dashboard.html","utf8");
assert.match(workerSource,/normalizeDate=value=>/,"Active theme endpoint must normalize saved schedule dates");
),"Active theme endpoint must accept DD-MM-YYYY schedules");
),"Active theme endpoint must accept YYYY-MM-DD schedules");
assert.match(dashboardSource,/withTimeout\(u\.reload\(\),8000/,"Account refresh must have a timeout");
assert.match(dashboardSource,/finally\{\s*if\(!redirecting\)\{revealWorkspace\(\)/,"Dashboard must reveal its workspace even when account loading fails");
for(const page of ["dashboard.html","earn-center.html","rewards.html","marketplace.html","connect-accounts.html"]){
 const html=readFileSync(page,"utf8");
 assert.match(html,/seasonal-decorations\.css\?v=3/,"Missing seasonal CSS on "+page);
 assert.match(html,/seasonal-decorations\.js\?v=3/,"Missing SVG decoration injector on "+page);
}
assert.equal(themes.length,120,"Expected 120 built-in festival presets");
assert.equal(new Set(themes.map(x=>x.key)).size,120,"Theme keys must be unique");
assert.equal(new Set(themes.map(x=>x.family)).size,12,"Expected 12 festival families");

function makeDocument(){
 const classes=new Set(["user-luxury-silver"]),properties={},listeners={};
 return {classes,properties,body:{dataset:{},classList:{contains:name=>classes.has(name),toggle:(name,on)=>on?classes.add(name):classes.delete(name)},style:{setProperty:(k,v)=>properties[k]=v,removeProperty:k=>delete properties[k]}},readyState:"complete",hidden:false,addEventListener:(name,fn)=>{listeners[name]=fn}};
}
async function apply(payload,search=""){
 const document=makeDocument(),decorationCalls=[];
 const window={...catalogContext.window,addEventListener:()=>{},setInterval:()=>0,AirSnatcherSeasonalDecorations:{apply:state=>decorationCalls.push(state)}};
 const context={window,document,Date,URLSearchParams,location:{search},fetch:async()=>({ok:true,json:async()=>payload}),setTimeout,clearTimeout};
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
console.log("Seasonal theme checks passed: 120 unique presets, 12 festivals, active-theme API, Luxury Silver fallback and both local preview URL formats.");
