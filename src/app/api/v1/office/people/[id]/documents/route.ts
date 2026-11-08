import { NextRequest } from "next/server";
import { ok, assertCsrf, getClientIp, getUserAgent, fail } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import { audit } from "@/modules/identity/audit.service";
import { savePrivateDocument, DOCUMENT_KINDS } from "@/modules/documents/storage";

/** Upload a person document (multipart/form-data) — `person.update`. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertCsrf(req);
    const actor = await authenticateOffice();
    await requirePermissionApi(req, actor, "person.update");
    const { id } = await ctx.params;
    const person = await db.person.findUnique({ where: { id } });
    if (!person || person.deletedAt) throw errors.notFound("Person not found");
    const form = await req.formData();
    const file = form.get("file");
    const kind = String(form.get("kind") ?? "other");
    if (!(file instanceof File)) throw errors.validation("file field required");
    if (!(DOCUMENT_KINDS as readonly string[]).includes(kind)) {
      throw errors.validation("Invalid document kind", [{ field: "kind", rule: "enum", expected: DOCUMENT_KINDS.join("|") }]);
    }
    const stored = await savePrivateDocument(file, "people");
    const row = await db.personDocument.create({
      data: { personId: id, kind, uploadedById: actor.userId, ...stored },
    });
    await audit({
      actorUserId: actor.userId,
      action: "person.document.uploaded",
      entityType: "PersonDocument",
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
