import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { listPolicies, createPolicyVersion } from "@/modules/org/org.service";
import { policySchema, zodIssues } from "@/modules/office6/validators";

/** Organizational policies (versioned) — read `org.view`, new version `org.policy.manage`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "org.view");
  const all = new URL(req.url).searchParams.get("all") === "1" && actor.permissions.has("org.policy.manage");
  return ok(await listPolicies(all), req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "org.policy.manage");
  const parsed = policySchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await createPolicyVersion(parsed.data, { userId: actor.userId }, meta), req, { status: 201 });
});
