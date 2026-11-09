import { ok, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { savePublicImage, DocumentValidationError } from "@/modules/documents/storage";
import { addMediaAsset, listMediaAssets } from "@/modules/cms/cms.service";

/** Public media bucket (/uploads/media) — list `content.view`, upload `content.media.manage`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "content.view");
  return ok(await listMediaAssets(), req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "content.media.manage");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw errors.validation("file field required");
  let stored;
  try {
    stored = await savePublicImage(file, "media");
  } catch (err) {
    if (err instanceof DocumentValidationError) throw err;
    throw err;
  }
  return ok(await addMediaAsset(stored, String(form.get("name") ?? file.name), form.get("alt") ? String(form.get("alt")) : undefined, { userId: actor.userId }, { requestId: req.headers.get("x-request-id") ?? "", ip: "", userAgent: "" }), req, { status: 201 });
});
