import { NextRequest, NextResponse } from "next/server";
import { getClientIp, getUserAgent, fail } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import { readPrivateDocument } from "@/modules/documents/storage";
import { getBeneficiaryDocument } from "@/modules/beneficiaries/beneficiaries.service";

/**
 * Authorized beneficiary document streaming — `beneficiary.document.view`
 * (P3 documents). Every read is audit-logged; attachment disposition; nosniff.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string; docId: string }> }) {
  try {
    const actor = await authenticateOffice();
    await requirePermissionApi(req, actor, "beneficiary.document.view");
    const { id, docId } = await ctx.params;
    const doc = await getBeneficiaryDocument(id, docId);
    const buf = await readPrivateDocument(doc.storagePath);
    await audit({
      actorUserId: actor.userId,
      roleSnapshot: actor.roles.map((r) => r.code).join(","),
      action: "beneficiary.document.downloaded",
      entityType: "BeneficiaryDocument",
      entityId: doc.id,
      after: { kind: doc.kind },
      requestId: req.headers.get("x-request-id") ?? "",
      ip: getClientIp(req),
      userAgent: getUserAgent(req),
    });
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": doc.mimeType,
        "Content-Length": String(buf.length),
        "Content-Disposition": `attachment; filename="doc-${doc.id}.bin"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return fail(err, req);
  }
}
