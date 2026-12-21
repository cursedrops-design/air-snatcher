// Explicit nested Pages Function entry point. Keep all authentication,
// authorization, validation and D1 handling centralized in the shared API router.
import { onRequest as handleApiRequest } from "../[[route]].js";

export async function onRequest(context) {
  return handleApiRequest(context);
}
