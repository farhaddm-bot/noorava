import { NextResponse } from "next/server";
import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { runReport, REPORT_KINDS, reportToCsv, type ReportKind } from "@/modules/finance/reports.service";
import { errors } from "@/lib/errors";

/** Financial reports (STAGE 5 §11) — view `finance.report.view`, export `finance.report.export`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  const sp = new URL(req.url).searchParams;
  const kind = sp.get("kind") as ReportKind | null;
  if (!kind || !REPORT_KINDS.includes(kind)) throw errors.validation(`kind must be one of: ${REPORT_KINDS.join(", ")}`);
  const format = sp.get("format");
  if (format === "csv") {
    await requirePermissionApi(req, actor, "finance.report.export");
    const data = await runReport(kind, sp.get("from") ?? undefined, sp.get("to") ?? undefined);
    const csv = reportToCsv(kind, data);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${kind}.csv"`,
      },
    });
  }
  await requirePermissionApi(req, actor, "finance.report.view");
  const data = await runReport(kind, sp.get("from") ?? undefined, sp.get("to") ?? undefined);
  return ok(data, req, { meta: { kind } });
});
