import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createWorkshop, listWorkshops } from "@/modules/production/production.service";
import { workshopCreateSchema, zodIssues } from "@/modules/production/validators";
import { requestMeta } from "@/lib/request-meta";

export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "production.view");
  return ok(await listWorkshops(), req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "production.manage");
  const parsed = workshopCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const workshop = await createWorkshop(parsed.data, { userId: actor.userId }, requestMeta(req));
  return ok({ id: workshop.id, workshopNo: workshop.workshopNo }, req, { status: 201 });
});
