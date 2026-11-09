import { NextRequest, NextResponse } from "next/server";
import { getClientIp, getUserAgent, fail } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import { audit } from "@/modules/identity/audit.service";
import { readPrivateDocument } from "@/modules/documents/storage";
import { caseScopeWhere } from "@/modules/cases/cases.service";

/** Authorized case document streaming — `case.view` + scope; every read logged. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string; docId: string }> }) {
  try {
    const actor = await authenticateOffice();
    await requirePermissionApi(req, actor, "case.view");
    const { id, docId } = await ctx.params;
    const c = await db.supportCase.findFirst({ where: { id, ...caseScopeWhere({ userId: actor.userId, roles: actor.roles }) } });
    if (!c) throw errors.notFound();
    const doc = await db.caseDocument.findFirst({ where: { id: docId, caseId: id, deletedAt: null, archivedAt: null } });
    if (!doc) throw errors.notFound("Document not found");
    const buf = await readPrivateDocument(doc.storagePath);
    await audit({
      actorUserId: actor.userId,
      roleSnapshot: actor.roles.map((r) => r.code).join(","),
      action: "case.document.downloaded",
      entityType: "CaseDocument",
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
