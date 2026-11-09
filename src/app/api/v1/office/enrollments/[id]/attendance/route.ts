import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { requestMeta } from "@/lib/request-meta";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { recordAttendance } from "@/modules/empowerment/programs.service";
import { attendanceSchema, zodIssues } from "@/modules/empowerment/validators";

type Ctx = { params: { id: string } };

export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "enrollment.manage");
  const parsed = attendanceSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const row = await recordAttendance(id, parsed.data, { userId: actor.userId }, requestMeta(req));
  return ok({ id: row.id }, req, { status: 201 });
});
