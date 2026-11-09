import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { errors } from "@/lib/errors";
import { assignWorker, unassignWorker } from "@/modules/cases/cases.service";
import { caseAssignSchema, zodIssues } from "@/modules/people/validators";

/** Assign a social worker — `case.assign`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const { id } = await ctx.params as { id: string };
  const parsed = caseAssignSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  await assignWorker(
    id,
    parsed.data.socialWorkerId,
    parsed.data.isPrimary,
    { userId: actor.userId, permissions: actor.permissions },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
  );
  return ok({ assigned: true }, req, { status: 201 });
});

/** Unassign — `case.assign`. Body: { assignmentId }. */
export const DELETE = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const { id } = await ctx.params as { id: string };
  const body = (await readJson(req)) as { assignmentId?: string };
  if (!body.assignmentId) throw errors.validation("assignmentId required");
  await unassignWorker(id, body.assignmentId, { userId: actor.userId, permissions: actor.permissions }, {
    ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId,
  });
  return ok({ unassigned: true }, req);
});
