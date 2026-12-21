// Explicit nested Pages route for Primary Admin APIs.
// Keep every HTTP method on the same authenticated D1 router.
export { onRequest, onRequestGet, onRequestPost, onRequestPut, onRequestPatch, onRequestDelete, onRequestOptions, onRequestHead } from "../../_shared/api-router.js";
