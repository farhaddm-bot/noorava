import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createPolicy, listPolicies } from "@/modules/shop/revenue.service";
import { revenuePolicySchema, zodIssues } from "@/modules/shop/validators";
import { requestMeta } from "@/lib/request-meta";

export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "revenue_policy.view");
  return ok(await listPolicies(), req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "revenue_policy.manage");
  const parsed = revenuePolicySchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const policy = await createPolicy(parsed.data, { userId: actor.userId }, requestMeta(req));
  return ok({ id: policy.id, policyNo: policy.policyNo, version: policy.version }, req, { status: 201 });
});
