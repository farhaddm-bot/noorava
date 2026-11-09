import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { enrollTraining } from "@/modules/hr/employees.service";
import { enrollmentSchema, zodIssues } from "@/modules/office6/validators";

/** Enroll an employee into a training — `employee.training.manage`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "employee.training.manage");
  const { id } = await ctx.params as { id: string };
  const parsed = enrollmentSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await enrollTraining(id, parsed.data.employeeId, { userId: actor.userId }, meta), req, { status: 201 });
});
