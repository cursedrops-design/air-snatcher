export async function onRequestGet({ env }) {
  const firebase = {
    apiKey: env.FIREBASE_API_KEY || "",
    authDomain: env.FIREBASE_AUTH_DOMAIN || "",
    projectId: env.FIREBASE_PROJECT_ID || "",
    storageBucket: env.FIREBASE_STORAGE_BUCKET || "",
    messagingSenderId: env.FIREBASE_MESSAGING_SENDER_ID || "",
    appId: env.FIREBASE_APP_ID || ""
  };
  const required = ["apiKey", "authDomain", "projectId", "appId"];
  const missing = required.filter((key) => !firebase[key]);
  if (missing.length) {
    return Response.json(
      { error: "Firebase sign-in is not configured yet. Add the Firebase public configuration variables in Cloudflare Pages Settings > Variables and Secrets." },
      { status: 503, headers: { "Cache-Control": "no-store, no-cache, must-revalidate", "Pragma": "no-cache" } }
    );
  }
  return Response.json({ firebase }, {
    headers: { "Cache-Control": "no-store, no-cache, must-revalidate", "Pragma": "no-cache" }
  });
}
