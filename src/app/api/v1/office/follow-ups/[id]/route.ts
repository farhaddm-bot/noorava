import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { completeFollowUp } from "@/modules/empowerment/programs.service";
import { followUpDoneSchema, zodIssues } from "@/modules/empowerment/validators";

type Ctx = { params: { id: string } };

export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "enrollment.manage");
  const parsed = followUpDoneSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await completeFollowUp(id, parsed.data.outcome, { userId: actor.userId });
  return ok({ id: row.id, status: row.status }, req);
});
