import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { readTaskAttachment } from "@/modules/tasks/tasks.service";

/** Stream a task attachment — `task.view`. */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "task.view");
  const { id, attId } = await ctx.params as { id: string; attId: string };
  const { doc, buffer } = await readTaskAttachment(id, attId);
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Disposition": `attachment; filename="${encodeURIComponent(doc.name)}"`,
      "Cache-Control": "no-store",
    },
  });
});
