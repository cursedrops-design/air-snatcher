const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });

const GEMINI_MODEL = "gemini-2.5-flash";
const WORKERS_TEXT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const WORKERS_WHISPER_MODEL = "@cf/openai/whisper";
const WORKERS_IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";

const dayUTC = () => new Date().toISOString().slice(0, 10);
const resetUTC = () => {
  const d = new Date();
  d.setUTCHours(24, 0, 0, 0);
  return d.toISOString();
};

async function authenticate(request, env) {
  const h = request.headers.get("Authorization") || "";
  if (!h.startsWith("Bearer ")) throw Error("AUTH_REQUIRED");
  const token = h.slice(7),
    key = env.FIREBASE_API_KEY,
    project = env.FIREBASE_PROJECT_ID;
  if (!token || token.length > 10000 || !key || !project)
    throw Error("TOKEN_VERIFY_UNAVAILABLE");

  let response;
  try {
    response = await fetch(
      "https://googleapis.com" +
        encodeURIComponent(key),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token }),
      }
    );
  } catch {
    throw Error("TOKEN_VERIFY_UNAVAILABLE");
  }

  if (!response.ok) throw Error("INVALID_TOKEN");
  const account = (await response.json().catch(() => ({}))).users?.[0];
  if (!account?.localId || account.disabled || account.emailVerified !== true)
    throw Error("EMAIL_VERIFICATION_REQUIRED");

  try {
    const p = JSON.parse(
      atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))
    );
    if (
      p.aud !== project ||
      p.iss !== "https://google.com" + project ||
      p.sub !== account.localId
    )
      throw 0;
  } catch {
    throw Error("INVALID_TOKEN");
  }
  return {
    id: account.localId,
    email: String(account.email || "").toLowerCase(),
  };
}

async function ensureSchema(db) {
  await db
    .prepare(
      "CREATE TABLE IF NOT EXISTS ai_assistant_daily_usage (day_utc TEXT PRIMARY KEY,requests INTEGER NOT NULL DEFAULT 0,neurons REAL NOT NULL DEFAULT 0,paused_until TEXT,pause_reason TEXT NOT NULL DEFAULT '',updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    )
    .run();
  await db
    .prepare(
      "CREATE TABLE IF NOT EXISTS ai_assistant_user_usage (day_utc TEXT NOT NULL,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,requests INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(day_utc,user_id))"
    )
    .run();
  await db
    .prepare(
      "CREATE TABLE IF NOT EXISTS ai_assistant_conversation_memory (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,messages_json TEXT NOT NULL DEFAULT '[]',expires_at TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    )
    .run();
}

function decodeHtml(v) {
  return String(v || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function wantsWebSearch(text) {
  return /\b(search|research|look\s*up|latest|today|current|recent|news|this week|right now|online|verify|fact.?check)\b|internet\s*(?:par|pe)|google\s*(?:par|pe)|aaj\s*ki|taaza|taza|ताज़ा|आज की|खोजो|सर्च/i.test(
    String(text || "")
  );
}

async function webSearchContext(latest) {
  if (!wantsWebSearch(latest)) return "";
  const query = String(latest || "")
    .replace(/[^\w\s\u0900-\u097F]/g, " ")
    .trim()
    .slice(0, 120);
  if (!query) return "";

  try {
    const rssUrl =
      "https://google.com" +
      encodeURIComponent(query) +
      "&hl=en-IN&gl=IN&ceid=IN:en";
    const rss = await fetch(rssUrl, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(6000),
    });
    if (!rss.ok) return "";
    const xml = await rss.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 5);
    const results = items.map((m) => {
      const title = decodeHtml(m[1].match(/<title>([\s\S]*?)<\/title>/i)?.[1]);
      const link = decodeHtml(m[1].match(/<link>([\s\S]*?)<\/link>/i)?.[1]);
      const pubDate = decodeHtml(
        m[1].match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1]
      );
      return { title, url: link, published: pubDate };
    });

    if (!results.length) return "";
    return (
      "\n\nLIVE WEB SEARCH RESULTS (Cite clickable Markdown links where relevant):\n" +
      JSON.stringify(results)
    );
  } catch {
    return "";
  }
}

function calculateToolContext(text) {
  const m = String(text || "").match(
    /(?:calculate|compute|what is|what's|kitna hota hai|hisab karo|solve)\s*[:=]?\s*([-+*/()%\d.\s^]+)$/i
  );
  if (!m) return "";
  const expr = m[1].trim();
  if (!expr || expr.length > 80 || !/[+*/^()%]/.test(expr)) return "";
  try {
    const sanitized = expr.replace(/\^/g, "**");
    if (!/^[-+*/().\d\s*]+$/.test(sanitized)) return "";
    const val = Function(`"use strict"; return (${sanitized})`)();
    if (!Number.isFinite(val)) return "";
    return `\n\nVERIFIED CALCULATOR RESULT: ${expr} = ${val}`;
  } catch {
    return "";
  }
}

async function geminiClassify(env, system, messages) {
  if (!env.GEMINI_API_KEY)
    throw Error("GEMINI_API_KEY missing in Cloudflare settings.");

  const schema = {
    type: "OBJECT",
    properties: {
      intent: {
        type: "STRING",
        enum: ["text", "clarification", "post_draft", "image", "campaign_pack"],
      },
      reply_text: { type: "STRING" },
      image_prompt: { type: "STRING" },
      image_options: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            title: { type: "STRING" },
            style: { type: "STRING" },
            prompt: { type: "STRING" },
            hook_text: { type: "STRING" },
          },
          required: ["title", "style", "prompt", "hook_text"],
        },
      },
    },
    required: ["intent", "reply_text", "image_prompt", "image_options"],
  };

  const rules = `
Return valid JSON only.
- Use "text" for all normal conversations, coding, explanations, summaries, and Q&A.
- Use "post_draft" ONLY when the user explicitly asks to write a social media post/caption.
- Use "image" or "campaign_pack" ONLY when the user explicitly asks to generate an image, photo, poster, or thumbnail. Provide 3 distinct English image prompts ending with "no text, no letters, no watermark" and 2-4 word uppercase hook_text.
- For "text", "clarification", and "post_draft", leave image_options as an empty array [].
- Match the user's exact language and script (English, Hinglish, or Hindi).`;

  const response = await fetch(
    `https://googleapis.com{GEMINI_MODEL}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system + "\n\n" + rules }] },
        contents: messages.map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 4096,
          responseMimeType: "application/json",
          responseSchema: schema,
        },
      }),
      signal: AbortSignal.timeout(25000),
    }
  );

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(
      Error(data?.error?.message || "Gemini API error"),
      { status: response.status }
    );
  }

  const raw = (data?.candidates?.[0]?.content?.parts || [])
    .map((p) => p.text || "")
    .join("")
    .trim();
  const parsed = JSON.parse(raw);

  return {
    intent: parsed.intent || "text",
    reply_text: parsed.reply_text || "",
    image_prompt: parsed.image_prompt || "",
    image_options: Array.isArray(parsed.image_options)
      ? parsed.image_options.slice(0, 3)
      : [],
    neurons: Number(data?.usageMetadata?.totalTokenCount || 0),
  };
}

async function workersFallback(env, system, messages) {
  if (!env.AI) throw Error("Cloudflare Workers AI binding missing.");
  const result = await env.AI.run(WORKERS_TEXT_MODEL, {
    messages: [
      { role: "system", content: system },
      ...messages.map((m) => ({ role: m.role, content: m.content })),
    ],
    max_tokens: 2048,
    temperature: 0.7,
  });
  const text =
    result?.response || result?.choices?.[0]?.message?.content || "";
  if (!text) throw Error("Empty response from Workers AI.");
  return {
    intent: "text",
    reply_text: text.trim(),
    image_prompt: "",
    image_options: [],
  };
}

function bytesToDataUrl(bytes, mime) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return "data:" + mime + ";base64," + btoa(binary);
}

async function makeImage(env, prompt) {
  if (!env.AI) throw Error("Workers AI binding missing for images.");
  const result = await env.AI.run(WORKERS_IMAGE_MODEL, { prompt, steps: 4 });
  const image = result?.image || result?.result?.image;
  if (!image) throw Error("FLUX returned no image.");
  return typeof image === "string"
    ? image.startsWith("data:")
      ? image
      : "data:image/jpeg;base64," + image
    : bytesToDataUrl(new Uint8Array(image), "image/jpeg");
}

async function transcribe(env, audio) {
  if (!env.AI) throw Error("Workers AI binding missing for voice.");
  const bytes = new Uint8Array(await audio.arrayBuffer());
  if (!bytes.length || bytes.length > 8 * 1024 * 1024)
    throw Error("Audio must be under 8 MB.");
  const result = await env.AI.run(WORKERS_WHISPER_MODEL, {
    audio: [...bytes],
  });
