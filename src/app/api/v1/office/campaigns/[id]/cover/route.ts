import { ok, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { savePublicCover } from "@/modules/documents/storage";
import { db } from "@/lib/db";
import { audit } from "@/modules/identity/audit.service";

type Ctx = { params: { id: string } };

/** Upload a campaign cover image (multipart, magic-byte sniffed) — `campaign.update`. */
export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "campaign.update");
  const campaign = await db.campaign.findUnique({ where: { id: id } });
  if (!campaign || campaign.deletedAt) throw errors.notFound("Campaign not found");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw errors.validation("file field required", [{ field: "file", rule: "multipart file required" }]);
  const saved = await savePublicCover(file);
  const updated = await db.campaign.update({ where: { id: campaign.id }, data: { coverImagePath: saved.storagePath } });
  await audit({
    actorUserId: actor.userId,
    action: "campaign.cover_uploaded",
    entityType: "Campaign",
    entityId: campaign.id,
    after: { storagePath: saved.storagePath, sizeBytes: saved.sizeBytes, mimeType: saved.mimeType },
    requestId: req.headers.get("x-request-id"),
    ip: getClientIp(req),
  });
  return ok(updated, req);
});
