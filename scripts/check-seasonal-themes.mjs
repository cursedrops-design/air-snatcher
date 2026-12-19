import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const catalogContext={window:{}};
vm.runInNewContext(readFileSync("seasonal-theme-catalog.js","utf8"),catalogContext);
const themes=catalogContext.window.AIR_SNATCHER_SEASONAL_THEMES;
assert.equal(themes.length,120,"Expected 120 built-in festival presets");
assert.equal(new Set(themes.map(x=>x.key)).size,120,"Theme keys must be unique");
assert.equal(new Set(themes.map(x=>x.family)).size,12,"Expected 12 festival families");

const today=new Date().toISOString().slice(0,10);
function makeDocument(){
 const classes=new Set();
 const properties={};
 return {classes,properties,body:{dataset:{},classList:{toggle:(name,on)=>on?classes.add(name):classes.delete(name)},style:{setProperty:(k,v)=>properties[k]=v,removeProperty:k=>delete properties[k]}}};
}
async function applySchedule(schedules){
 const document=makeDocument();
 const context={window:catalogContext.window,document,Date,fetch:async()=>({ok:true,json:async()=>({schedules})})};
 vm.runInNewContext(readFileSync("seasonal-theme.js","utf8"),context);
 await Promise.resolve();await Promise.resolve();await Promise.resolve();
 return document;
}
const active=await applySchedule([{theme_key:"DIWALI_07",enabled:1,start_date:today,end_date:today}]);
assert.equal(active.body.dataset.userTheme,"DIWALI_07","Active schedule must select the requested preset");
assert.equal(active.classes.has("seasonal-festival"),true,"Active schedule must enable festival styling");
assert.ok(active.properties["--user-festival-accent"],"Active schedule must set accent colors");
const inactive=await applySchedule([]);
assert.equal(inactive.body.dataset.userTheme,"LUXURY_SILVER","No active schedule must restore Luxury Silver");
assert.equal(inactive.classes.has("seasonal-festival"),false,"No active schedule must remove festival styling");
console.log("Seasonal theme checks passed: 120 unique presets, 12 festivals, scheduled activation and Luxury Silver fallback.");
