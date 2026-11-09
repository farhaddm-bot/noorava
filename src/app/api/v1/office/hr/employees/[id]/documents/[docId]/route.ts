import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { readEmployeeDocument } from "@/modules/hr/employees.service";
import { getClientIp, getUserAgent } from "@/lib/http";

/** Stream an employee document (P3, audited per read) — `employee.document.view`. */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "employee.document.view");
  const { docId } = await ctx.params as { id: string; docId: string };
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  const { doc, buffer } = await readEmployeeDocument(docId, actor, meta);
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Disposition": `attachment; filename="${encodeURIComponent(doc.name)}"`,
      "Cache-Control": "no-store",
    },
  });
});
