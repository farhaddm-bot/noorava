import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { requestMeta } from "@/lib/request-meta";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { transitionProgram } from "@/modules/empowerment/programs.service";
import { programTransitionSchema, zodIssues } from "@/modules/empowerment/validators";

type Ctx = { params: { id: string } };

export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "program.manage");
  const parsed = programTransitionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const program = await transitionProgram(id, parsed.data.to, parsed.data.note, { userId: actor.userId }, requestMeta(req));
  return ok({ id: program.id, status: program.status }, req);
});
