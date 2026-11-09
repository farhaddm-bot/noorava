import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { listTemplates, upsertTemplate } from "@/modules/communication/communication.service";
import { templateSchema, zodIssues } from "@/modules/office6/validators";

/** Message templates — read `notification.template.manage` holders + content.view fallback? No: template manage only. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "notification.template.manage");
  return ok(await listTemplates(), req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "notification.template.manage");
  const parsed = templateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await upsertTemplate(parsed.data, { userId: actor.userId }, meta), req, { status: 201 });
});
