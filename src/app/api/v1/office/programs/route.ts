import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createProgram, listPrograms } from "@/modules/empowerment/programs.service";
import { programCreateSchema, zodIssues } from "@/modules/empowerment/validators";
import { requestMeta } from "@/lib/request-meta";

export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "program.view");
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(5, Number(sp.get("pageSize") ?? 20)));
  const result = await listPrograms({
    q: sp.get("q") ?? undefined,
    category: sp.get("category") ?? undefined,
    status: sp.get("status") ?? undefined,
    page, pageSize,
  });
  return ok(result.rows, req, { meta: { page, pageSize, total: result.total } });
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "program.manage");
  const parsed = programCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const program = await createProgram(parsed.data, { userId: actor.userId }, requestMeta(req));
  return ok({ id: program.id, programNo: program.programNo }, req, { status: 201 });
});
