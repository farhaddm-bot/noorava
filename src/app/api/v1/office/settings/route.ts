import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { listSettings, updateSetting } from "@/modules/settings/settings.service";
import { settingUpdateSchema, zodIssues } from "@/modules/office6/validators";

/**
 * Protected settings module (STAGE 6 §8) — `system.settings.manage` for both
 * read and write; SECRETS ARE MASKED ON EVERY READ (write-only, D-032).
 */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "system.settings.manage");
  return ok(await listSettings(), req);
});

export const PUT = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "system.settings.manage");
  const parsed = settingUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await updateSetting(parsed.data as { key: string; value: unknown }, { userId: actor.userId }, meta), req);
});
