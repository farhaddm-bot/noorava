import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { listSnapshots, createSnapshot } from "@/modules/finance/transparency.service";
import { snapshotCreateSchema, zodIssues } from "@/modules/finance/validators";

/** Transparency pipeline console — `transparency.manage` (read) / create. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "transparency.manage");
  return ok(await listSnapshots(), req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "transparency.manage");
  const parsed = snapshotCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await createSnapshot(parsed.data, { userId: actor.userId }, { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) });
  return ok(row, req, { status: 201 });
});
