import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createProduct, listProducts } from "@/modules/shop/products.service";
import { productCreateSchema, zodIssues } from "@/modules/shop/validators";
import { requestMeta } from "@/lib/request-meta";

export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "product.view");
  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(5, Number(sp.get("pageSize") ?? 20)));
  const result = await listProducts({
    q: sp.get("q") ?? undefined,
    categoryId: sp.get("categoryId") ?? undefined,
    status: sp.get("status") ?? undefined,
    producerId: sp.get("producerId") ?? undefined,
    page, pageSize,
  });
  return ok(result.rows, req, { meta: { page, pageSize, total: result.total } });
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "product.create");
  const parsed = productCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const product = await createProduct(parsed.data, { userId: actor.userId }, requestMeta(req));
  return ok({ id: product.id, productNo: product.productNo, sku: product.sku }, req, { status: 201 });
});
