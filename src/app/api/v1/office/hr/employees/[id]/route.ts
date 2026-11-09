import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { getEmployee, updateEmployee } from "@/modules/hr/employees.service";
import { employeeUpdateSchema, zodIssues } from "@/modules/office6/validators";

/**
 * Employee detail — `employee.view`. Salary (P3) only with `employee.salary.view`;
 * every unmasked read is audited (STAGE 6 §2 mandate).
 */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "employee.view");
  const { id } = await ctx.params as { id: string };
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await getEmployee(id, actor, meta), req);
});

export const PATCH = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "employee.manage");
  const { id } = await ctx.params as { id: string };
  const parsed = employeeUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await updateEmployee(id, parsed.data, { userId: actor.userId }, meta), req);
});
