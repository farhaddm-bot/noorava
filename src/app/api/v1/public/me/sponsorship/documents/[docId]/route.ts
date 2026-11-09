import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import { readPrivateDocument } from "@/modules/documents/storage";
import { sponsorScopeWhere } from "@/modules/donations/sponsors.service";
import { audit } from "@/modules/identity/audit.service";

/** Download a sponsor document — active representatives of THAT sponsor only. */
export const GET = route(async (req, ctx) => {
  const actor = await getActor("public");
  if (!actor) throw errors.unauthenticated();
  const docId = ctx.params.docId as string;
  const doc = await db.sponsorDocument.findUnique({ where: { id: docId } });
  if (!doc || doc.deletedAt) throw errors.notFound("Document not found");
  const scoped = sponsorScopeWhere(actor);
  if (!scoped.includes(doc.sponsorId)) {
    await audit({ actorUserId: actor.userId, action: "access.denied", entityType: "SponsorDocument", entityId: docId, success: false, requestId: req.headers.get("x-request-id"), ip: req.headers.get("x-forwarded-for") });
    throw errors.permission("Document belongs to another sponsor");
  }
  const buf = await readPrivateDocument(doc.storagePath);
  await audit({ actorUserId: actor.userId, action: "sponsor.document.downloaded", entityType: "SponsorDocument", entityId: docId, requestId: req.headers.get("x-request-id") });
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Disposition": `attachment; filename="${doc.id}"`,
      "Cache-Control": "private, no-store",
    },
  });
});
