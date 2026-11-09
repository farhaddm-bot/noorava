import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createAnnouncement, listAnnouncements } from "@/modules/communication/communication.service";
import { announcementSchema, zodIssues } from "@/modules/office6/validators";

/** Internal announcements — read `notification.send` OR announcement.manage; write `announcement.manage`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "announcement.manage");
  return ok(await listAnnouncements(), req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "announcement.manage");
  const parsed = announcementSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await createAnnouncement(parsed.data, { userId: actor.userId }, meta), req, { status: 201 });
});
