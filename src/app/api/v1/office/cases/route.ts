import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createCase, listCases } from "@/modules/cases/cases.service";
import { caseCreateSchema, zodIssues } from "@/modules/people/validators";

/** List support cases — `case.view` (scope-filtered: workers see assigned only). */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "case.view");
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(5, Number(sp.get("pageSize") ?? 20)));
  const result = await listCases(
    { userId: actor.userId, roles: actor.roles },
    {
      q: sp.get("q") ?? undefined,
      status: sp.get("status") ?? undefined,
      category: sp.get("category") ?? undefined,
      priority: sp.get("priority") ?? undefined,
      assignee: sp.get("assignee") ?? undefined,
      mine: sp.get("mine") === "true",
      page,
      pageSize,
    },
  );
  return ok(result.rows, req, { meta: { page, pageSize, total: result.total, requestId: ctx.requestId } });
});

/** Register a case — `case.create`. */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "case.create");
  const parsed = caseCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const result = await createCase(
    parsed.data,
    { userId: actor.userId, permissions: actor.permissions },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
  );
  return ok(result, req, { status: 201 });
});
