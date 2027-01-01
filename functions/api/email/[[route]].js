import { firebaseUser } from "../../_shared/api-router.js";
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
const nowIso = () => new Date().toISOString();
const hex = (bytes) => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
async function sha256(value) { return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))); }
function randomKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = ""; for (const b of bytes) binary += String.fromCharCode(b);
  return "as_mail_" + btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function validEmail(value) { return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }
function safeUrl(value) { try { const u = new URL(value); return ["https:", "http:"].includes(u.protocol) ? u.toString() : null; } catch { return null; } }
async function ownerFromSession(request, env) {
  let identity;
  try { identity = await firebaseUser(request, env); } catch { return null; }
  if (!identity?.emailVerified) return null;
  const db = env.AIR_SNATCHER_DB;
  if (!db) return null;
  const user = await db.prepare("SELECT id,email,role,status FROM users WHERE id=?").bind(identity.id).first();
  if (!user || user.status !== "ACTIVE") return null;
  await db.prepare("CREATE TABLE IF NOT EXISTS primary_admins (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,email TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'ACTIVE',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS staff_role_assignments (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,role TEXT NOT NULL,permissions_json TEXT NOT NULL DEFAULT '[]',status TEXT NOT NULL DEFAULT 'ACTIVE',created_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  const ownerEmails = [env.SUPER_ADMIN_EMAIL, env.OWNER_EMAIL, "cursedrops@gmail.com"].map(v => String(v || "").trim().toLowerCase()).filter(Boolean);
  if (identity.email && ownerEmails.includes(identity.email)) {
    await db.prepare("INSERT INTO primary_admins (user_id,email,status,updated_at) VALUES (?,?,'ACTIVE',CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,status='ACTIVE',updated_at=CURRENT_TIMESTAMP").bind(user.id, identity.email).run();
  }
  const [owner, staff] = await Promise.all([
    db.prepare("SELECT user_id FROM primary_admins WHERE user_id=? AND status='ACTIVE'").bind(user.id).first(),
    db.prepare("SELECT role,status FROM staff_role_assignments WHERE user_id=?").bind(user.id).first()
  ]);
  const primaryOwner = !!owner || String(user.role || "").trim().toUpperCase() === "PRIMARY_SUPER_ADMIN" ||
    (String(staff?.role || "").trim().toUpperCase() === "PRIMARY_SUPER_ADMIN" && String(staff?.status || "").trim().toUpperCase() === "ACTIVE");
  return primaryOwner ? { id: user.id, email: identity.email || user.email } : null;
}

async function activeUserFromSession(request, env) {
  let identity;
  try { identity = await firebaseUser(request, env); } catch { return null; }
  if (!identity?.id || !identity?.emailVerified) return null;
  const user = await env.AIR_SNATCHER_DB.prepare("SELECT id,email,status FROM users WHERE id=?").bind(identity.id).first();
  if (!user || String(user.status || "").toUpperCase() !== "ACTIVE") return null;
  return { id: user.id, email: identity.email || user.email };
}
async function readJson(request) { try { return await request.json(); } catch { return null; } }
async function handle(request, env) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  const db = env.AIR_SNATCHER_DB;
  if (!db) return reply({ error: "EMAIL_DATABASE_NOT_CONFIGURED" }, 503);
  const path = new URL(request.url).pathname.replace(/\/+$/, "");
  const tail = path.split("/").slice(3).join("/");
  if (path === "/api/email/health" && request.method === "GET") return reply({ ok: true, service: "air-snatcher-email-api", provider: "cloudflare-email-service" });

  // Each signed-in user manages only their own Developer API keys.
  if (path === "/api/email/user-keys" || path.startsWith("/api/email/user-keys/")) {
    const user = await activeUserFromSession(request, env);
    if (!user) return reply({ error: "USER_AUTH_REQUIRED" }, 401);
    if (path === "/api/email/user-keys" && request.method === "GET") {
      const rows = await db.prepare("SELECT id,key_prefix,name,created_at,last_used_at FROM email_api_keys WHERE created_by=? AND revoked_at IS NULL ORDER BY created_at DESC").bind(user.id).all();
      return reply({ keys: rows.results || [] });
    }
    if (path === "/api/email/user-keys" && request.method === "POST") {
      const body = await readJson(request);
      const name = String(body?.name || "My Developer API").trim();
      if (!name || name.length > 80) return reply({ error: "KEY_NAME_INVALID" }, 400);
      const key = randomKey(), id = crypto.randomUUID(), prefix = key.slice(0, 15);
      await db.prepare("INSERT INTO email_api_keys (id,key_prefix,key_hash,name,created_by) VALUES (?,?,?,?,?)")
        .bind(id, prefix, await sha256(key), name, user.id).run();
      return reply({ ok: true, id, name, key, warning: "Copy this key now. It cannot be shown again." }, 201);
    }
    const userKeyMatch = path.match(/^\\/api\\/email\\/user-keys\\/([a-f0-9-]{36})$/i);
    if (userKeyMatch && request.method === "DELETE") {
      const result = await db.prepare("UPDATE email_api_keys SET revoked_at=CURRENT_TIMESTAMP WHERE id=? AND created_by=? AND revoked_at IS NULL").bind(userKeyMatch[1], user.id).run();
      if (!result.meta?.changes) return reply({ error: "API_KEY_NOT_FOUND" }, 404);
      return reply({ ok: true });
    }
    return reply({ error: "METHOD_NOT_ALLOWED" }, 405);
  }

  // Owner-only settings and API-key management use the existing verified Firebase session.
  if (path === "/api/email/settings" || path === "/api/email/keys" || path.startsWith("/api/email/keys/") || path === "/api/email/logs") {
    const owner = await ownerFromSession(request, env);
    if (!owner) return reply({ error: "OWNER_AUTH_REQUIRED" }, 401);
    if (path === "/api/email/settings" && request.method === "GET") {
      const row = await db.prepare("SELECT company_name,website_url,sender_name,sender_email,reply_to_email,updated_at FROM email_brand_settings WHERE id=1").first();
      return reply({ settings: row || null });
    }
    if (path === "/api/email/settings" && request.method === "PUT") {
      const body = await readJson(request);
      if (!body || typeof body.company_name !== "string" || !body.company_name.trim() || body.company_name.length > 100) return reply({ error: "INVALID_COMPANY_NAME" }, 400);
      const website = safeUrl(body.website_url);
      if (!website || !validEmail(body.sender_email) || (body.reply_to_email && !validEmail(body.reply_to_email))) return reply({ error: "INVALID_EMAIL_SETTINGS" }, 400);
      const senderName = String(body.sender_name || body.company_name).trim().slice(0, 100);
      await db.prepare("UPDATE email_brand_settings SET company_name=?,website_url=?,sender_name=?,sender_email=?,reply_to_email=?,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=1")
        .bind(body.company_name.trim(), website, senderName, body.sender_email.trim().toLowerCase(), String(body.reply_to_email || "").trim().toLowerCase(), owner.id).run();
      return reply({ ok: true });
    }
    if (path === "/api/email/keys" && request.method === "GET") {
      const rows = await db.prepare("SELECT id,key_prefix,name,created_at,last_used_at FROM email_api_keys WHERE created_by=? AND revoked_at IS NULL ORDER BY created_at DESC").bind(owner.id).all();
      return reply({ keys: rows.results || [] });
    }
    if (path === "/api/email/logs" && request.method === "GET") {
      const rows = await db.prepare("SELECT l.id,l.recipient,l.subject,l.status,l.provider_message_id,l.error_code,l.created_at FROM email_send_logs l JOIN email_api_keys k ON k.id=l.api_key_id WHERE k.created_by=? ORDER BY l.created_at DESC LIMIT 100").bind(owner.id).all();
      return reply({ logs: rows.results || [] });
    }
    if (path === "/api/email/keys" && request.method === "POST") {
      const body = await readJson(request);
      const name = String(body?.name || "").trim();
      if (!name || name.length > 80) return reply({ error: "KEY_NAME_REQUIRED" }, 400);
      const key = randomKey(), id = crypto.randomUUID(), prefix = key.slice(0, 15);
      await db.prepare("INSERT INTO email_api_keys (id,key_prefix,key_hash,name,created_by) VALUES (?,?,?,?,?)")
        .bind(id, prefix, await sha256(key), name, owner.id).run();
      return reply({ ok: true, id, name, key, warning: "Copy this key now. It cannot be shown again." }, 201);
    }
    const match = path.match(/^\/api\/email\/keys\/([a-f0-9-]{36})$/i);
    if (match && request.method === "DELETE") {
      await db.prepare("UPDATE email_api_keys SET revoked_at=CURRENT_TIMESTAMP WHERE id=? AND created_by=? AND revoked_at IS NULL").bind(match[1]).run();
      return reply({ ok: true });
    }
    return reply({ error: "METHOD_NOT_ALLOWED" }, 405);
  }

  if (path !== "/api/email/send" || request.method !== "POST") return reply({ error: "NOT_FOUND" }, 404);
  const auth = request.headers.get("authorization") || "";
  const apiKey = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!apiKey.startsWith("as_mail_") || apiKey.length > 120) return reply({ error: "API_KEY_REQUIRED" }, 401);
  const keyHash = await sha256(apiKey);
  const keyRow = await db.prepare("SELECT id,name FROM email_api_keys WHERE key_hash=? AND revoked_at IS NULL").bind(keyHash).first();
  if (!keyRow) return reply({ error: "INVALID_API_KEY" }, 401);
  await db.prepare("UPDATE email_api_keys SET last_used_at=CURRENT_TIMESTAMP WHERE id=?").bind(keyRow.id).run();
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) return reply({ error: "JSON_CONTENT_TYPE_REQUIRED" }, 415);
  const body = await readJson(request);
  if (!body || !validEmail(body.to) || typeof body.subject !== "string" || !body.subject.trim() || body.subject.length > 180 || (!body.text && !body.html) || (body.text && (typeof body.text !== "string" || body.text.length > 100000)) || (body.html && (typeof body.html !== "string" || body.html.length > 200000))) return reply({ error: "INVALID_EMAIL_PAYLOAD", required: ["to", "subject", "text or html"] }, 400);
  await db.prepare("INSERT INTO email_send_logs (id,api_key_id,recipient,subject,status,error_code) VALUES (?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), keyRow.id, body.to.trim().toLowerCase(), body.subject.trim(), "REJECTED", "CUSTOM_SENDING_DOMAIN_REQUIRED").run();
  return reply({ error: "CUSTOM_SENDING_DOMAIN_REQUIRED", message: "Email delivery is paused until a verified sending domain is configured. Developer Mode and API key management remain available." }, 503);
  
}
export async function onRequest(context) {
  try { return await handle(context.request, context.env); }
  catch (error) {
    return reply({ error: "EMAIL_API_INTERNAL_ERROR", message: error?.message || "Unexpected error" }, 500);
  }
}
