import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { reconciliationReport } from "@/modules/donations/reports.service";
import { nextBatchNo } from "@/modules/codes";
import { audit } from "@/modules/identity/audit.service";

/** Reconciliation batches + on-demand report — `finance.reconciliation.run`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "finance.reconciliation.run");
  const sp = new URL(req.url).searchParams;
  const from = sp.get("from") ? new Date(sp.get("from")!) : new Date(Date.now() - 30 * 86_400_000);
  const to = sp.get("to") ? new Date(sp.get("to")!) : new Date();
  const batches = await db.reconciliationBatch.findMany({ orderBy: { createdAt: "desc" }, take: 50 });
  const report = await reconciliationReport(from, to);
  return ok({ batches, report }, req);
});

/** Close a reconciliation batch for a window (records totals immutably). */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "finance.reconciliation.run");
  const body = (await readJson(req).catch(() => ({}))) as { from?: string; to?: string; note?: string };
  const from = body.from ? new Date(body.from) : new Date(Date.now() - 30 * 86_400_000);
  const to = body.to ? new Date(body.to) : new Date();
  const report = await reconciliationReport(from, to);
  const totals = new Map<string, { count: number; totalToman: number }>(report.transactions.map((t) => [t.status, { count: t.count, totalToman: t.totalToman }]));
  const verified = totals.get("success") ?? { count: 0, totalToman: 0 };
  const failed = totals.get("failed") ?? { count: 0, totalToman: 0 };
  const initiated = [...totals.values()].reduce((a, t) => a + t.totalToman, 0);
  const batch = await db.reconciliationBatch.create({
    data: {
      batchNo: await nextBatchNo(),
      gateway: "nec_sandbox",
      periodStart: from,
      periodEnd: to,
      transactionCount: report.transactions.reduce((a, t) => a + t.count, 0),
      verifiedCount: verified.count,
      failedCount: failed.count,
      orphanCount: report.mismatchCount,
      verifiedAmountToman: verified.totalToman,
      initiatedAmountToman: initiated,
      mismatchesJson: JSON.stringify(report.mismatches).slice(0, 6000),
      status: "closed",
      note: body.note,
      runById: actor.userId,
    },
  });
  await audit({
    actorUserId: actor.userId,
    action: "finance.reconciliation.closed",
    entityType: "ReconciliationBatch",
    entityId: batch.id,
    after: { batchNo: batch.batchNo, verifiedCount: batch.verifiedCount, mismatchCount: batch.orphanCount },
    requestId: req.headers.get("x-request-id"),
    ip: getClientIp(req),
  });
  return ok(batch, req, { status: 201 });
});
