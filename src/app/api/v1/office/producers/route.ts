import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createProducer, listProducers } from "@/modules/shop/producers.service";
import { producerCreateSchema, zodIssues } from "@/modules/shop/validators";
import { requestMeta } from "@/lib/request-meta";

export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "producer.view");
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(200, Math.max(5, Number(sp.get("pageSize") ?? 25)));
  const result = await listProducers({ q: sp.get("q") ?? undefined, status: sp.get("status") ?? undefined, page, pageSize });
  return ok(result.rows, req, { meta: { page, pageSize, total: result.total } });
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "producer.manage");
  const parsed = producerCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const producer = await createProducer(parsed.data, { userId: actor.userId }, requestMeta(req));
  return ok({ id: producer.id, producerNo: producer.producerNo }, req, { status: 201 });
});
