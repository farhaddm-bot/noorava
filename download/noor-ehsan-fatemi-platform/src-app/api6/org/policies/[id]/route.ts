import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { setPolicyStatus } from "@/modules/org/org.service";
import { policyStatusSchema, zodIssues } from "@/modules/office6/validators";

/** Policy status change (draft/active/retired) — `org.policy.manage`. */
export const PATCH = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "org.policy.manage");
  const { id } = await ctx.params as { id: string };
  const parsed = policyStatusSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await setPolicyStatus(id, parsed.data.status, { userId: actor.userId }, meta), req);
});
