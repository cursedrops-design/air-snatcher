// Explicit Cloudflare Pages method exports for every /api/* route.
// Keep the shared router as the single source of API behavior.
import { onRequest as handleApiRequest } from "../_shared/api-router.js";

export async function onRequest(context) {
  return handleApiRequest(context);
}

export async function onRequestGet(context) {
  return handleApiRequest(context);
}

export async function onRequestPost(context) {
  return handleApiRequest(context);
}

export async function onRequestPut(context) {
  return handleApiRequest(context);
}

export async function onRequestPatch(context) {
  return handleApiRequest(context);
}

export async function onRequestDelete(context) {
  return handleApiRequest(context);
}

export async function onRequestOptions(context) {
  return handleApiRequest(context);
}

export async function onRequestHead(context) {
  return handleApiRequest(context);
}
