import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const catalogContext={window:{}};
vm.runInNewContext(readFileSync("seasonal-theme-catalog.js","utf8"),catalogContext);
const themes=catalogContext.window.AIR_SNATCHER_SEASONAL_THEMES;
assert.equal(themes.length,120,"Expected 120 built-in festival presets");
assert.equal(new Set(themes.map(x=>x.key)).size,120,"Theme keys must be unique");
assert.equal(new Set(themes.map(x=>x.family)).size,12,"Expected 12 festival families");

const today="2026-12-19";
function makeDocument(){
 const classes=new Set(["user-luxury-silver"]);
 const properties={};
 const listeners={};
 return {classes,properties,body:{dataset:{},classList:{contains:name=>classes.has(name),toggle:(name,on)=>on?classes.add(name):classes.delete(name)},style:{setProperty:(k,v)=>properties[k]=v,removeProperty:k=>delete properties[k]}},readyState:"complete",addEventListener:(name,fn)=>{listeners[name]=fn}};
}
async function applySchedule(schedules){
 const document=makeDocument();
 const context={window:{addEventListener:()=>{}},document,Date,fetch:async()=>({ok:true,json:async()=>({schedules})})};
 vm.runInNewContext(readFileSync("seasonal-theme.js","utf8"),context);
 await new Promise(resolve=>setTimeout(resolve,50));
 return document;
}
const active=await applySchedule([{theme_key:"DIWALI_07",enabled:1,start_date:"2000-01-01",end_date:"2999-12-31"}]);
console.log("Seasonal test debug:",JSON.stringify({dataset:active.body.dataset,classes:[...active.classes],properties:active.properties,catalogKeys:themes.slice(0,3).map(x=>x.key),diwali:themes.find(x=>x.key==="DIWALI_07")}));\nassert.equal(active.body.dataset.userTheme,"DIWALI_07","Active schedule must select the requested preset");
assert.equal(active.body.dataset.seasonalThemeStatus,"applied","Active schedule must be marked applied");
assert.equal(active.classes.has("seasonal-festival"),true,"Active schedule must enable festival styling");
assert.ok(active.properties["--user-festival-accent"],"Active schedule must set accent colors");
const inactive=await applySchedule([]);
assert.equal(inactive.body.dataset.userTheme,"LUXURY_SILVER","No active schedule must restore Luxury Silver");
assert.equal(inactive.classes.has("seasonal-festival"),false,"No active schedule must remove festival styling");
const disabled=await applySchedule([{theme_key:"DIWALI_07",enabled:0,start_date:today,end_date:today}]);
assert.equal(disabled.body.dataset.userTheme,"LUXURY_SILVER","Disabled schedules must not apply");
const expired=await applySchedule([{theme_key:"DIWALI_07",enabled:1,start_date:"2020-01-01",end_date:"2020-01-02"}]);
assert.equal(expired.body.dataset.userTheme,"LUXURY_SILVER","Expired schedules must not apply");
console.log("Seasonal theme checks passed: 120 unique presets, 12 festivals, actual date-regex matching, active/disabled/expired schedules and Luxury Silver fallback.");
