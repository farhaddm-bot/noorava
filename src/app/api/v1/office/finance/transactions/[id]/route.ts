import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { transactionDetail } from "@/modules/finance/transactions.service";

type Ctx = { params: { id: string } };

/** Transaction detail (entries, approvals, events, documents) — `ledger.view`. */
export const GET = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "ledger.view");
  return ok(await transactionDetail(id), req);
});
