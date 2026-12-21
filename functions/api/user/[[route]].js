// Cloudflare Pages route entrypoint. Shared handler is outside the route tree.
export { onRequest, onRequestGet, onRequestPost, onRequestPut, onRequestPatch, onRequestDelete, onRequestOptions, onRequestHead } from "../../_shared/api-router.js";
