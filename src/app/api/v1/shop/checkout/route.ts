import { ok, readJson, route, assertCsrf, getClientIp } from "@/lib/http";
import { errors } from "@/lib/errors";
import { getActor } from "@/lib/auth/rbac";
import { checkout } from "@/modules/shop/orders.service";
import { checkoutSchema, zodIssues } from "@/modules/shop/validators";

type ActorLike = { userId: string; personId?: string | null } | null;

/**
 * Public checkout — guest or logged-in. Creates the order (pending_payment),
 * reserves stock atomically and returns the hosted payment URL. The order
 * becomes `paid` ONLY via the verified gateway callback (D-020).
 */
export const POST = route(async (req) => {
  assertCsrf(req); // S7-03: mutating route — double-submit enforced like every other POST
  const parsed = checkoutSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const actor = (await getActor("public")) as ActorLike;
  const idempotencyKey = req.headers.get("x-idempotency-key");
  const meta = { ip: getClientIp(req), userAgent: req.headers.get("user-agent") ?? "unknown", requestId: req.headers.get("x-request-id") ?? "" };
  const result = await checkout(
    parsed.data,
    { userId: actor?.userId ?? null, personId: actor?.personId ?? null },
    idempotencyKey,
    meta,
  );
  return ok(result, req, { status: 201 });
});