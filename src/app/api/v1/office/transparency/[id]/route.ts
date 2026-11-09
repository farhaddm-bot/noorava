import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { hasRole } from "@/lib/auth/rbac";
import { snapshotDetail, actOnSnapshot } from "@/modules/finance/transparency.service";
import { snapshotActionSchema, zodIssues } from "@/modules/finance/validators";

type Ctx = { params: { id: string } };

/** Snapshot detail — `transparency.manage`. */
export const GET = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "transparency.manage");
  return ok(await snapshotDetail(id), req);
});

/**
 * Pipeline advance (STAGE 5 §9): build/validate/review → `transparency.manage`;
 * approve → CEO only; publish → `transparency.publish` (SoD enforced in service).
 */
export const POST = route(async (req, ctx: Ctx) => {
  assertCsrf(req);
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  const parsed = snapshotActionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  if (parsed.data.action === "approve") {
    await requirePermissionApi(req, actor, "transparency.manage");
    if (!hasRole(actor, "CEO")) throw errors.permission("Snapshot approval requires the CEO role");
  } else if (parsed.data.action === "publish") {
    await requirePermissionApi(req, actor, "transparency.publish");
  } else {
    await requirePermissionApi(req, actor, "transparency.manage");
  }
  const row = await actOnSnapshot(id, parsed.data.action, parsed.data.note, { userId: actor.userId }, { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) });
  return ok(row, req);
});
