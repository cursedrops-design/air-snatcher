// Explicit nested Pages Function entry point. Keep all authentication,
// authorization, validation and D1 handling centralized in the shared API router.
import { onRequest as handleApiRequest } from "../[[route]].js";

const dispatch = (context) => handleApiRequest(context);

// Explicit verb exports prevent the Pages router from falling through to
// its static-asset method handling for nested API paths.
export const onRequest = dispatch;
export const onRequestGet = dispatch;
export const onRequestPost = dispatch;
export const onRequestPut = dispatch;
export const onRequestPatch = dispatch;
export const onRequestDelete = dispatch;
export const onRequestOptions = dispatch;
export const onRequestHead = dispatch;
