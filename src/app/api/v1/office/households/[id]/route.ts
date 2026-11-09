import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { getHousehold, updateHousehold } from "@/modules/people/households.service";
import { householdUpdateSchema, zodIssues } from "@/modules/people/validators";

export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "household.manage");
  const { id } = await ctx.params as { id: string };
  return ok(await getHousehold(id), req, { meta: { requestId: ctx.requestId } });
});

export const PATCH = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "household.manage");
  const { id } = await ctx.params as { id: string };
  const parsed = householdUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  return ok(
    await updateHousehold(id, parsed.data, actor.userId, { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId }),
    req,
  );
});
