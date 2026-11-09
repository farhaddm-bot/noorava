import { ok, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import { savePrivateDocument } from "@/modules/documents/storage";
import { audit } from "@/modules/identity/audit.service";

type Ctx = { params: { id: string } };

const KINDS = ["contract", "license", "report", "receipt", "other"];

/** List sponsor documents metadata — `sponsorship.view`. */
export const GET = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "sponsorship.view");
  const docs = await db.sponsorDocument.findMany({ where: { sponsorId: id, deletedAt: null }, orderBy: { createdAt: "desc" } });
  return ok(docs, req);
});

/** Upload a sponsor document (private storage) — `sponsorship.document.manage`. */
export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "sponsorship.document.manage");
  const sponsor = await db.corporateSponsor.findUnique({ where: { id: id } });
  if (!sponsor || sponsor.deletedAt) throw errors.notFound("Sponsor not found");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const kindRaw = String(form?.get("kind") ?? "other");
  if (!(file instanceof File)) throw errors.validation("file field required", [{ field: "file", rule: "multipart file required" }]);
  if (!KINDS.includes(kindRaw)) throw errors.validation("invalid kind");
  const saved = await savePrivateDocument(file, "people"); // shared private bucket, sponsor-prefixed keys
  const doc = await db.sponsorDocument.create({
    data: {
      sponsorId: sponsor.id,
      contractId: (form?.get("contractId") as string) || null,
      kind: kindRaw,
      storagePath: saved.storagePath,
      mimeType: saved.mimeType,
      sizeBytes: saved.sizeBytes,
      checksum: saved.checksum,
      uploadedById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId,
    action: "sponsor.document_uploaded",
    entityType: "SponsorDocument",
    entityId: doc.id,
    after: { sponsorId: sponsor.id, kind: kindRaw, sizeBytes: saved.sizeBytes },
    requestId: req.headers.get("x-request-id"),
    ip: getClientIp(req),
  });
  return ok(doc, req, { status: 201 });
});
