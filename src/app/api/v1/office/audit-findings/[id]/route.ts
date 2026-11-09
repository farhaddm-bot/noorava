import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { actOnFinding } from "@/modules/finance/audit-findings.service";
import { findingActionSchema, zodIssues } from "@/modules/finance/validators";

type Ctx = { params: { id: string } };

/**
 * Finding lifecycle: acknowledge/resolve by finance (`ledger.view`),
 * close by the creating auditor (`audit.finding.manage`).
 */
export const POST = route(async (req, ctx: Ctx) => {
  assertCsrf(req);
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  const parsed = findingActionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  if (parsed.data.action === "close") {
    await requirePermissionApi(req, actor, "audit.finding.manage");
  } else {
    await requirePermissionApi(req, actor, "ledger.view");
  }
  const row = await actOnFinding(id, parsed.data.action, parsed.data.note, { userId: actor.userId }, { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) });
  return ok(row, req);
});
