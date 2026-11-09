import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { addHistoryEntry } from "@/modules/hr/employees.service";
import { historySchema, zodIssues } from "@/modules/office6/validators";

/** Append an employment history entry (append-only) — `employment.history.manage`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "employment.history.manage");
  const { id } = await ctx.params as { id: string };
  const parsed = historySchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await addHistoryEntry(id, parsed.data, { userId: actor.userId }, meta), req, { status: 201 });
});
