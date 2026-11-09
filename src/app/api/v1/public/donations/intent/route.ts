import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import { createDonationIntent } from "@/modules/donations/donations.service";
import { donationIntentSchema, zodIssues } from "@/modules/donations/validators";

/**
 * Create a donation intent (guest or portal user) → payment page URL.
 * Idempotency-Key header makes retries safe (API_SPEC §7): the same key
 * returns the original donation + authority without side effects.
 */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await getActor("public"); // guests allowed
  const parsed = donationIntentSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const idempotencyKey = req.headers.get("idempotency-key");
  const result = await createDonationIntent(
    parsed.data,
    { userId: actor?.userId ?? null, personId: null },
    idempotencyKey,
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(result, req, { status: result.replay ? 200 : 201 });
});
