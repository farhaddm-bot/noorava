import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { consumeMaterials } from "@/modules/production/production.service";
import { consumeMaterialsSchema, zodIssues } from "@/modules/production/validators";
import { requestMeta } from "@/lib/request-meta";

type Ctx = { params: { id: string } };

export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "inventory.issue");
  const parsed = consumeMaterialsSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const result = await consumeMaterials(id, parsed.data.lines, { userId: actor.userId }, requestMeta(req));
  return ok(result, req, { status: 201 });
});
