import { NextRequest } from "next/server";
import { ok, assertCsrf, getClientIp, getUserAgent, fail } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { savePrivateDocument, DOCUMENT_KINDS } from "@/modules/documents/storage";
import { db } from "@/lib/db";
import { audit } from "@/modules/identity/audit.service";

/** Upload a case document (multipart) — `case.update`. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertCsrf(req);
    const actor = await authenticateOffice();
    await requirePermissionApi(req, actor, "case.update");
    const { id } = await ctx.params;
    const c = await db.supportCase.findUnique({ where: { id } });
    if (!c) throw errors.notFound("Case not found");
    const form = await req.formData();
    const file = form.get("file");
    const kind = String(form.get("kind") ?? "other");
    if (!(file instanceof File)) throw errors.validation("file field required");
    if (!(DOCUMENT_KINDS as readonly string[]).includes(kind)) {
      throw errors.validation("Invalid document kind", [{ field: "kind", rule: "enum", expected: DOCUMENT_KINDS.join("|") }]);
    }
    const stored = await savePrivateDocument(file, "cases");
    const row = await db.caseDocument.create({ data: { caseId: id, kind, uploadedById: actor.userId, ...stored } });
    await audit({
      actorUserId: actor.userId,
      action: "case.document.uploaded",
      entityType: "CaseDocument",
      entityId: row.id,
      after: { kind, sizeBytes: stored.sizeBytes },
      requestId: req.headers.get("x-request-id") ?? "",
      ip: getClientIp(req),
      userAgent: getUserAgent(req),
    });
    return ok({ documentId: row.id, kind, mimeType: stored.mimeType, sizeBytes: stored.sizeBytes }, req, { status: 201 });
  } catch (err) {
    return fail(err, req);
  }
}
