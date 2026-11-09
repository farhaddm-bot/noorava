import { ok, route, assertCsrf } from "@/lib/http";
import { requestMeta } from "@/lib/request-meta";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { issueCertificate } from "@/modules/empowerment/programs.service";

type Ctx = { params: { id: string } };

export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "certificate.issue");
  const updated = await issueCertificate(id, { userId: actor.userId }, requestMeta(req));
  return ok({ id: updated.id, certificateNo: updated.certificateNo }, req, { status: 201 });
});
