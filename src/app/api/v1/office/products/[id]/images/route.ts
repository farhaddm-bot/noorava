import { ok, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { uploadProductImage } from "@/modules/shop/products.service";
import { requestMeta } from "@/lib/request-meta";

type Ctx = { params: { id: string } };

/** Multipart upload — field `file`; magic-byte sniffed, 2 MB cap. */
export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "product.update");
  let file: File | null = null;
  try {
    const form = await req.formData();
    const f = form.get("file");
    if (f instanceof File) file = f;
  } catch {
    throw errors.validation("multipart/form-data body required");
  }
  if (!file) throw errors.validation("file field required");
  const result = await uploadProductImage(id, file, { userId: actor.userId }, requestMeta(req));
  return ok(result, req, { status: 201 });
});
