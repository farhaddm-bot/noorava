import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { sendViaProvider } from "@/modules/communication/providers";
import { sendTestSchema, zodIssues } from "@/modules/office6/validators";

/** Direct send (or scheduled) via provider seam — `notification.send`. */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "notification.send");
  const parsed = sendTestSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  void meta;
  const row = await sendViaProvider(parsed.data.channel, parsed.data.recipient, {
    kind: parsed.data.kind,
    subjectFa: parsed.data.subjectFa,
    bodyFa: parsed.data.bodyFa,
    userId: null,
    scheduledFor: parsed.data.scheduledFor ? new Date(parsed.data.scheduledFor) : null,
  });
  return ok(row, req, { status: 201 });
});
