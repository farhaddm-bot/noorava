import { ok, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { savePrivateDocument, DocumentValidationError } from "@/modules/documents/storage";
import { addTaskAttachment } from "@/modules/tasks/tasks.service";

/** Task attachment upload — multipart; task.view + actor rule (creator/assignee/target/task.close). */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "task.view");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw errors.validation("file field required");
  let stored;
  try {
    stored = await savePrivateDocument(file, "tasks");
  } catch (err) {
    if (err instanceof DocumentValidationError) throw err;
    throw err;
  }
  return ok(await addTaskAttachment(id, stored, String(form.get("name") ?? file.name), actor, { requestId: req.headers.get("x-request-id") ?? "", ip: "", userAgent: "" }), req, { status: 201 });
});
