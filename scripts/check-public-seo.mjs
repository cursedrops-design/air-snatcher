import fs from "node:fs";
import assert from "node:assert/strict";

const base = "https://air-snatcher.pages.dev";
const publicPages = [
  "index.html", "resources.html", "campaign-planning.html",
  "social-media-engagement.html", "marketing-measurement.html",
  "about.html", "contact.html", "privacy-policy.html",
  "data-deletion.html", "cookie-policy.html", "terms.html", "disclaimer.html"
];
const sitemap = fs.readFileSync("sitemap.xml", "utf8");
const sitemapIndex = fs.readFileSync("sitemap-index.xml", "utf8");
const robots = fs.readFileSync("robots.txt", "utf8");
const headers = fs.readFileSync("_headers", "utf8");

assert.match(sitemap, /<urlset\b[^>]*xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/, "Sitemap must use the sitemap URL-set root.");
assert.match(sitemapIndex, /<sitemapindex\b[^>]*xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/, "Sitemap index must use the sitemap-index root.");
assert.doesNotMatch(sitemapIndex, /<url>/, "Sitemap index must not contain URL-set entries.");
assert.match(sitemapIndex, new RegExp("<loc>" + base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/sitemap\\.xml</loc>"), "Sitemap index must reference the public sitemap.");
assert.match(robots, new RegExp("Sitemap: " + base.replace(/[.*+?^${}()|[\]\\]/g, "\\assert.match(robots, new RegExp("Sitemap: " + base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/sitemap-index\\.xml"), "robots.txt must advertise the sitemap index.");") + "/sitemap-index\\.xml"), "robots.txt must advertise the sitemap index.");
for (const page of ["login.html", "dashboard.html", "primary-admin.html", "admin.html", "marketplace.html", "marketplace-admin.html", "campaign.html", "earn-center.html", "earn-center-admin.html", "rewards.html", "rewards-admin.html", "connect-accounts.html", "creator-onboarding.html", "creator-feedback.html", "social-api-usage.html"]) {
  assert.match(headers, new RegExp("\\/" + page.replace(/[.*+?^\${}()|[\]\\]/g, "\\\\assert.match(robots, new RegExp("Sitemap: " + base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "/sitemap-index\\.xml"), "robots.txt must advertise the sitemap index.");") + "\\s+X-Robots-Tag: noindex, nofollow, noarchive"), page + " must be excluded from search indexes.");
}
assert.match(headers, /\/\*\.js[\s\S]*?Cache-Control: public, max-age=300/, "Root JavaScript assets must have a short revalidation cache.");
assert.match(headers, /\/\*\.css[\s\S]*?Cache-Control: public, max-age=3600/, "Stylesheets must use browser caching.");


const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1].trim());
assert.equal(new Set(locations).size, locations.length, "Sitemap URLs must not be duplicated.");
const expected = publicPages.map(page => page === "index.html" ? base + "/" : base + "/" + page);
assert.deepEqual([...locations].sort(), [...expected].sort(), "Sitemap must contain every public marketing/legal page exactly once and no private workspace pages.");

for (const page of publicPages) {
  const html = fs.readFileSync(page, "utf8");
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim();
  const description = html.match(/<meta\s+name=["']description["']\s+content=["']([^"']*)["']/i)?.[1]?.trim();
  const canonical = html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']*)["']/i)?.[1]?.trim();
  const robotsMeta = html.match(/<meta\s+name=["']robots["']\s+content=["']([^"']*)["']/i)?.[1] || "";
  const h1Count = (html.match(/<h1\b/gi) || []).length;
  assert.ok(title && title.length >= 20 && title.length <= 70, page + " must have a useful 20–70 character title.");
  assert.ok(description && description.length >= 70 && description.length <= 170, page + " must have a useful meta description.");
  assert.equal(canonical, page === "index.html" ? base + "/" : base + "/" + page, page + " must have its canonical URL.");
  assert.match(robotsMeta, /index,follow/i, page + " must be indexable.");
  assert.equal(h1Count, 1, page + " must have exactly one H1.");
}
const home = fs.readFileSync("index.html", "utf8");
assert.match(home, /<title>Creator Marketplace &amp; Brand Campaigns \| Air Snatcher<\/title>/, "Homepage title must describe the creator-brand marketplace.");
assert.match(home, /creator applications, content deliverables and collaboration management/i, "Homepage description must describe the real product.");
console.log("Public SEO checks passed: titles, descriptions, canonicals, H1s, robots and sitemap coverage.");
