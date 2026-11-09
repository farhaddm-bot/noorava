import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { readPrivateDocument } from "@/modules/documents/storage";
import { audit } from "@/modules/identity/audit.service";

type Ctx = { params: { docId: string } };

/** Stream a sponsor document to authorized office users — `sponsorship.view` + log. */
export const GET = route(async (req, ctx: Ctx) => {
  const { docId } = await ctx.params as { docId: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "sponsorship.view");
  const doc = await db.sponsorDocument.findUnique({ where: { id: docId } });
  if (!doc || doc.deletedAt) throw new Error("NOT_FOUND");
  const buf = await readPrivateDocument(doc.storagePath);
  await audit({
    actorUserId: actor.userId,
    action: "sponsor.document.viewed",
    entityType: "SponsorDocument",
    entityId: doc.id,
    requestId: req.headers.get("x-request-id"),
    ip: req.headers.get("x-forwarded-for"),
  });
  return new NextResponse(new Uint8Array(buf), {
    headers: { "Content-Type": doc.mimeType, "Content-Disposition": `attachment; filename="${doc.id}"`, "Cache-Control": "private, no-store" },
  });
});
