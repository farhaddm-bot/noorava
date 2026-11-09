import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { getProducer, updateProducer } from "@/modules/shop/producers.service";
import { producerUpdateSchema, zodIssues } from "@/modules/shop/validators";
import { requestMeta } from "@/lib/request-meta";

type Ctx = { params: { id: string } };

export const GET = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "producer.view");
  return ok(await getProducer(id), req);
});

export const PATCH = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "producer.manage");
  const parsed = producerUpdateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const producer = await updateProducer(id, parsed.data, { userId: actor.userId }, requestMeta(req));
  return ok({ id: producer.id, status: producer.status }, req);
});
