import fs from "node:fs";

const config = fs.readFileSync("functions/api/config.js", "utf8");
const login = fs.readFileSync("login.html", "utf8");
const smoke = fs.readFileSync("scripts/smoke-deployed-site.mjs", "utf8");

const required = ["apiKey", "authDomain", "projectId", "appId"];
for (const key of required) {
  if (!config.includes(key)) throw new Error("Firebase config endpoint no longer maps " + key + ".");
}
if (!config.includes('const required = ["apiKey", "authDomain", "projectId", "appId"]')) {
  throw new Error("Firebase required-field validation changed; review before merging.");
}
if (!config.includes('"Cache-Control": "no-store, no-cache, must-revalidate"') ||
    !config.includes('"Pragma": "no-cache"')) {
  throw new Error("Firebase config error responses must be explicitly non-cacheable.");
}
if (!config.includes('headers: { "Cache-Control": "no-store, no-cache, must-revalidate", "Pragma": "no-cache" }')) {
  throw new Error("Successful Firebase config responses must be strictly non-cacheable.");
}
if (!login.includes('/api/config?source=login&ts="+Date.now()') ||
    !login.includes('cache:"no-store"') ||
    !login.includes('credentials:"same-origin"')) {
  throw new Error("Login must fetch a fresh same-origin Firebase config without browser caching.");
}
if (!smoke.includes('configResult.response.headers.get("cache-control")') ||
    !smoke.includes('configResult.response.headers.get("pragma")')) {
  throw new Error("Production smoke test must enforce Firebase config cache headers.");
}
if (!smoke.includes('for(const key of ["apiKey","authDomain","projectId","appId"])') ||
    !smoke.includes('if(!config.firebase?.[key])')) {
  throw new Error("Production smoke test must verify every required Firebase field.");
}
console.log("Firebase login regression lock passed: required config fields, fresh login fetch, no-cache success/error responses, and live smoke assertions are enforced.");
