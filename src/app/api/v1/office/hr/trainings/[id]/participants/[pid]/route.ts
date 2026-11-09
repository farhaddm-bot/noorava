import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { setParticipantStatus } from "@/modules/hr/employees.service";
import { participantStatusSchema, zodIssues } from "@/modules/office6/validators";

/** Participant status (attended/completed/absent) — `employee.training.manage`. */
export const PATCH = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "employee.training.manage");
  const { id, pid } = await ctx.params as { id: string; pid: string };
  const parsed = participantStatusSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await setParticipantStatus(id, pid, parsed.data.status, { userId: actor.userId }, meta), req);
});
