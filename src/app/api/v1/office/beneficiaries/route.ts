import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { listBeneficiaries, registerBeneficiary } from "@/modules/beneficiaries/beneficiaries.service";
import { beneficiaryCreateSchema, zodIssues } from "@/modules/people/validators";

/** List همراهان نور — `beneficiary.view` (scope-filtered; P3 masked). */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "beneficiary.view");
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(5, Number(sp.get("pageSize") ?? 20)));
  const canSeeSensitive = actor.permissions.has("beneficiary.sensitive.view");
  const result = await listBeneficiaries(
    { userId: actor.userId, roles: actor.roles, permissions: actor.permissions },
    { q: sp.get("q") ?? undefined, status: sp.get("status") ?? undefined, page, pageSize },
    canSeeSensitive,
  );
  return ok(result.rows, req, { meta: { page, pageSize, total: result.total, requestId: ctx.requestId } });
});

/** Register a همراه نور — `beneficiary.create`. */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "beneficiary.create");
  const parsed = beneficiaryCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const result = await registerBeneficiary(parsed.data, actor.userId, {
    ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "",
  });
  return ok(result, req, { status: 201 });
});
