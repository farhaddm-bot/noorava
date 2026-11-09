import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { applyStockOperation } from "@/modules/shop/inventory.service";
import { stockOperationSchema, zodIssues } from "@/modules/shop/validators";
import { requestMeta } from "@/lib/request-meta";

const PERMS: Record<string, string> = { receipt: "inventory.receipt", issue: "inventory.issue", transfer: "inventory.transfer", adjustment: "inventory.adjust" };

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const parsed = stockOperationSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  await requirePermissionApi(req, actor, PERMS[parsed.data.type] ?? "inventory.view");
  const operation = await applyStockOperation(parsed.data, { userId: actor.userId }, requestMeta(req));
  return ok({ id: operation.id, opNo: operation.opNo, type: operation.type }, req, { status: 201 });
});
