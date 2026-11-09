import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { requestMeta } from "@/lib/request-meta";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { enrollBeneficiary } from "@/modules/empowerment/programs.service";
import { enrollmentCreateSchema, zodIssues } from "@/modules/empowerment/validators";

type Ctx = { params: { id: string } };

export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "enrollment.manage");
  const parsed = enrollmentCreateSchema.safeParse({ ...((await readJson(req)) as Record<string, unknown>), programId: id });
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const enrollment = await enrollBeneficiary({ programId: id, beneficiaryId: parsed.data.beneficiaryId, notes: parsed.data.notes }, { userId: actor.userId }, requestMeta(req));
  return ok({ id: enrollment.id, enrollmentNo: enrollment.enrollmentNo }, req, { status: 201 });
});
