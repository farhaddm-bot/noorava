import { NextRequest } from "next/server";
import { ok, assertCsrf, getClientIp, getUserAgent, fail } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import { savePrivateDocument, DOCUMENT_KINDS } from "@/modules/documents/storage";
import { addBeneficiaryDocument } from "@/modules/beneficiaries/beneficiaries.service";

/** Upload a beneficiary document (multipart) — `beneficiary.document.upload`. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertCsrf(req);
    const actor = await authenticateOffice();
    await requirePermissionApi(req, actor, "beneficiary.document.upload");
    const { id } = await ctx.params;
    const form = await req.formData();
    const file = form.get("file");
    const kind = String(form.get("kind") ?? "other");
    if (!(file instanceof File)) throw errors.validation("file field required");
    if (!(DOCUMENT_KINDS as readonly string[]).includes(kind)) {
      throw errors.validation("Invalid document kind", [{ field: "kind", rule: "enum", expected: DOCUMENT_KINDS.join("|") }]);
    }
    const stored = await savePrivateDocument(file, "beneficiaries");
    const row = await addBeneficiaryDocument(
      id,
      { kind, ...stored },
      actor.userId,
      { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
    );
    return ok({ documentId: row.id, kind, mimeType: row.mimeType, sizeBytes: row.sizeBytes }, req, { status: 201 });
  } catch (err) {
    return fail(err, req);
  }
}
