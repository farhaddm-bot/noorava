import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createCategory, listCategories } from "@/modules/shop/products.service";
import { categorySchema, zodIssues } from "@/modules/shop/validators";
import { requestMeta } from "@/lib/request-meta";

export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "product.view");
  return ok(await listCategories(), req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "category.manage");
  const parsed = categorySchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const category = await createCategory(parsed.data, { userId: actor.userId }, requestMeta(req));
  return ok({ id: category.id, slug: category.slug }, req, { status: 201 });
});
