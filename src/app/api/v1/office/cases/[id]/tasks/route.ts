import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { errors } from "@/lib/errors";
import { addTask } from "@/modules/cases/cases.service";
import { taskSchema, zodIssues } from "@/modules/people/validators";

/** Add a follow-up task — `case.update`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const { id } = await ctx.params as { id: string };
  const parsed = taskSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await addTask(
    id,
    { title: parsed.data.title, kind: parsed.data.kind, dueAt: parsed.data.dueAt, assignedToId: parsed.data.assignedToId },
    { userId: actor.userId, permissions: actor.permissions, roles: actor.roles },
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId },
  );
  return ok({ id: row.id }, req, { status: 201 });
});
