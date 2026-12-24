import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const owner = fs.readFileSync("primary-admin.html", "utf8");
const user = fs.readFileSync("dashboard.html", "utf8");

function extractFunction(source, name) {
  const start = source.indexOf("function " + name + "(");
  assert.notEqual(start, -1, name + " must remain present.");
  const open = source.indexOf("{", start);
  let depth = 0, quote = null, escaped = false;
  for (let i = open; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") { quote = ch; continue; }
    if (ch === "{") depth++;
    if (ch === "}" && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error("Could not extract " + name + ".");
}

const ownerFormatter = extractFunction(owner, "formatOwnerMembershipAmount");
const userFormatter = extractFunction(user, "vipMoney");
const ownerContext = vm.createContext({ Intl, Number, String });
const userContext = vm.createContext({ Intl, Number, String });
vm.runInContext(ownerFormatter + ";globalThis.format= formatOwnerMembershipAmount;", ownerContext);
vm.runInContext(userFormatter + ";globalThis.format= vipMoney;", userContext);

for (const [label, format] of [
  ["Owner", ownerContext.format],
  ["User", userContext.format]
]) {
  assert.equal(format(232500000, "INR"), "₹23,25,000.00", label + " must format paise as Indian rupees.");
  assert.equal(format(2500000, "USD"), "$25,000.00", label + " must format cents as USD.");
  assert.equal(format(549900, "INR"), "₹5,499.00", label + " must format normal membership prices.");
}

assert.match(owner, /amount\.value=chosenAmount>0\?\(chosenAmount\/100\)\.toFixed\(2\):""/, "Owner request auto-fill must convert stored minor units to major units.");
assert.match(owner, /amount_minor:minor/, "Owner save must send integer minor units to the API.");
assert.match(owner, /const major=Number\(\$\("globalPriceAmount"\)\.value\),minor=Math\.round\(major\*100\)/, "Owner form must convert entered major units into minor units exactly once.");
assert.match(owner, /Number\(saved\.amount_minor\)\/100\)\.toFixed\(2\)/, "Owner saved-price input must display major units.");
assert.match(user, /function vipMoney\(minor,currency\)\{const code=String\(currency\|\|"USD"\)\.toUpperCase\(\),locale=code==="INR"\?"en-IN":"en-US"/, "User formatter must retain the INR-specific Indian locale.");
assert.match(user, /vipMoney\(r\.amount_minor,r\.currency_code\)/, "User payment history must use the shared currency formatter.");

console.log("Membership price display lock passed: Owner and User INR/USD formatting, major/minor conversion, request auto-fill and payment history.");
