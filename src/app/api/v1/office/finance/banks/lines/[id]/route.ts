import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { matchLine, ignoreLine, unmatchLine } from "@/modules/finance/banks.service";
import { statementMatchSchema, statementIgnoreSchema, zodIssues } from "@/modules/finance/validators";

type Ctx = { params: { id: string } };

/** Manual reconciliation actions with audit trail — `finance.bank.reconcile`. */
export const POST = route(async (req, ctx: Ctx) => {
  assertCsrf(req);
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "finance.bank.reconcile");
  const body = (await readJson(req)) as { action?: string; txnId?: string; note?: string };
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  if (body.action === "match") {
    const parsed = statementMatchSchema.safeParse({ lineId: id, txnId: body.txnId });
    if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
    return ok(await matchLine(id, parsed.data.txnId, { userId: actor.userId }, meta), req);
  }
  if (body.action === "ignore") {
    const parsed = statementIgnoreSchema.safeParse({ lineId: id, note: body.note });
    if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
    return ok(await ignoreLine(id, parsed.data.note, { userId: actor.userId }, meta), req);
  }
  if (body.action === "unmatch") {
    return ok(await unmatchLine(id, { userId: actor.userId }, meta), req);
  }
  throw errors.validation("action must be match|ignore|unmatch");
});
