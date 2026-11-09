import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { requestMeta } from "@/lib/request-meta";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { getEnrollment, updateEnrollment } from "@/modules/empowerment/programs.service";
import { enrollmentUpdateSchema, zodIssues } from "@/modules/empowerment/validators";

type Ctx = { params: { id: string } };

export const GET = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "program.view");
  return ok(await getEnrollment(id), req);
});

export const PATCH = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "enrollment.manage");
  const parsed = enrollmentUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const updated = await updateEnrollment(id, parsed.data, { userId: actor.userId }, requestMeta(req));
  return ok({ id: updated.id, status: updated.status, progressPercent: updated.progressPercent }, req);
});
