import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { recordInspection } from "@/modules/production/production.service";
import { inspectionSchema, zodIssues } from "@/modules/production/validators";
import { requestMeta } from "@/lib/request-meta";

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "production.manage");
  const parsed = inspectionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const inspection = await recordInspection(parsed.data, { userId: actor.userId }, requestMeta(req));
  return ok({ id: inspection.id, result: inspection.result }, req, { status: 201 });
});
