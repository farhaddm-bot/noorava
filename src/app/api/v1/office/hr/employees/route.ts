import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createEmployee, listEmployees } from "@/modules/hr/employees.service";
import { employeeSchema, zodIssues } from "@/modules/office6/validators";

/** Employee records — read `employee.view` (salary stripped), create `employee.manage`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "employee.view");
  const sp = new URL(req.url).searchParams;
  const result = await listEmployees({
    q: sp.get("q") ?? undefined,
    departmentId: sp.get("departmentId") ?? undefined,
    status: sp.get("status") ?? undefined,
    page: Math.max(1, Number(sp.get("page") ?? 1)),
    pageSize: Math.min(100, Math.max(5, Number(sp.get("pageSize") ?? 20))),
  });
  return ok(result.rows, req, { meta: { total: result.total, requestId: req.headers.get("x-request-id") ?? "" } });
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "employee.manage");
  const parsed = employeeSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await createEmployee(parsed.data, { userId: actor.userId }, meta), req, { status: 201 });
});
