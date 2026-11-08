import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { addRepresentative } from "@/modules/donations/sponsors.service";
import { representativeSchema, zodIssues } from "@/modules/donations/validators";

type Ctx = { params: { id: string } };

/**
 * Add an authorized representative — `sponsorship.manage`.
 * Returns the one-time password-setup token ONCE (console transport mode,
 * same trust surface as staff invitations; never logged, never re-shown).
 */
export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "sponsorship.manage");
  const parsed = representativeSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const result = await addRepresentative(
    id,
    parsed.data,
    { userId: actor.userId },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(result, req, { status: 201 });
});
