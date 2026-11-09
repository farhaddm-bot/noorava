import { ok, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import { savePrivateDocument, DocumentValidationError } from "@/modules/documents/storage";
import { audit } from "@/modules/identity/audit.service";

type Ctx = { params: { id: string } };

const FIN_DOC_KINDS = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

/** Attach a supporting document (STAGE 5 §3) — multipart, private storage. */
export const POST = route(async (req, ctx: Ctx) => {
  assertCsrf(req);
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "finance.transaction.create");
  const txn = await db.financialTransaction.findUnique({ where: { id } });
  if (!txn) throw errors.notFound("Transaction not found");
  if (txn.status === "posted" || txn.status === "reversed") {
    throw errors.business("Documents attach to non-posted transactions", "به تراکنش ثبت‌شده سند اضافه نمی‌شود.");
  }
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw errors.validation("file field required");
  let stored;
  try {
    stored = await savePrivateDocument(file, "people");
  } catch (err) {
    if (err instanceof DocumentValidationError) throw err;
    throw err;
  }
  if (!FIN_DOC_KINDS.has(stored.mimeType)) {
    throw errors.validation("Only PDF/JPEG/PNG/WEBP documents are accepted");
  }
  const row = await db.financeDocument.create({
    data: {
      txnId: id,
      titleFa: ((form.get("title") as string) ?? file.name).slice(0, 120),
      storagePath: stored.storagePath,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      checksum: stored.checksum,
      uploadedById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId,
    action: "finance.txn.document_added",
    entityType: "FinanceDocument",
    entityId: row.id,
    after: { txnId: id, titleFa: row.titleFa, sizeBytes: stored.sizeBytes },
    requestId: req.headers.get("x-request-id") ?? "",
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
  });
  return ok(row, req, { status: 201 });
});
