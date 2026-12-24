import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const source=fs.readFileSync("functions/_shared/api-router.js","utf8");
const start=source.indexOf("let membershipCurrencyRateRefreshAt=0;");
const end=source.indexOf("function parseCampaignChannels",start);
assert(start>=0&&end>start,"Membership FX refresh helper is missing.");
const helper=source.slice(start,end);
const now=Date.now();
const supported=[
 {country_code:"IN",currency_code:"INR"},
 {country_code:"US",currency_code:"USD"},
 {country_code:"JP",currency_code:"JPY"},
 {country_code:"AQ",currency_code:"XXX"}
];
const state={refresh:null,batches:[],fetches:0,failStale:false};
const db={
 prepare(sql){
  const stmt={sql,args:[],bind(...args){this.args=args;return this;},
   async run(){if(this.sql.includes("INSERT INTO membership_currency_rate_sync"))state.refresh=this.args[0];return {success:true};},
   async first(){if(this.sql.includes("membership_currency_rate_sync"))return state.refresh?{fetched_at:state.refresh}:null;return null;},
   async all(){
    if(this.sql.includes("PRAGMA table_info"))return {results:[{name:"rate_source"},{name:"fetched_at"}]};
    if(this.sql.includes("SELECT DISTINCT country_code,currency_code"))return {results:supported};
    return {results:[]};
   }};
  return stmt;
 },
 async batch(statements){state.batches.push(...statements);return {success:true};}
};
const fakeFetch=async()=>{
 state.fetches++;
 const updated=state.failStale?Math.floor(now/1000)-4*86400:Math.floor(now/1000);
 return {ok:true,json:async()=>({result:"success",base_code:"USD",time_last_update_unix:updated,rates:{USD:1,INR:90.5,JPY:150}})};
};
const sandbox={db,fetch:fakeFetch,AbortSignal,Date,Math,Number,Set,Uint8Array,console};
vm.createContext(sandbox);
vm.runInContext(helper,sandbox);
const first=await vm.runInContext("refreshMembershipCurrencyRates(db,false)",sandbox);
assert.equal(first.updated,3,"Only supported, non-XXX country currencies should be written.");
assert.equal(state.fetches,1,"Initial refresh should fetch once.");
assert.equal(state.batches.length,3,"USD, INR and JPY should be saved.");
const inr=state.batches.find(x=>x.args[0]==="IN"&&x.args[1]==="INR");
const jpy=state.batches.find(x=>x.args[0]==="JP"&&x.args[1]==="JPY");
assert.equal(inr.args[2],90500000,"INR rate must be stored as local units per USD × 1,000,000.");
assert.equal(jpy.args[2],150000000,"JPY rate must remain country-specific.");
assert.ok(inr.sql.includes("WHERE membership_currency_rates.rate_source='AUTO'"),"Automatic refresh must never overwrite MANUAL rates.");
assert.ok(Date.parse(state.refresh)>=now&&Date.parse(state.refresh)<=Date.now()+5000,"Refresh completion must be recorded after successful batches.");
vm.runInContext("membershipCurrencyRateRefreshAt=0",sandbox);
const cached=await vm.runInContext("refreshMembershipCurrencyRates(db,false)",sandbox);
assert.equal(cached.skipped,"fresh","A successful daily refresh must be reused for 24 hours.");
assert.equal(state.fetches,1,"A fresh daily cache must avoid another provider request.");
state.failStale=true;
state.refresh=null;
vm.runInContext("membershipCurrencyRateRefreshAt=0",sandbox);
await assert.rejects(()=>vm.runInContext("refreshMembershipCurrencyRates(db,false)",sandbox),/stale/);
assert.equal(state.refresh,null,"Stale provider data must never mark a refresh successful.");
console.log("Membership FX tests passed: country-specific rates, ISO currency filtering, manual override protection, daily caching and stale-data rejection.");
