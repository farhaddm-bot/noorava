import { ok, route } from "@/lib/http";
import { publicTransparency } from "@/modules/finance/transparency.service";

/**
 * PUBLIC financial transparency (STAGE 5 §8) — reads ONLY the published
 * snapshot (re-scanned for privacy on every read). Unauthenticated.
 */
export const GET = route(async (req) => {
  return ok(await publicTransparency(), req);
});
