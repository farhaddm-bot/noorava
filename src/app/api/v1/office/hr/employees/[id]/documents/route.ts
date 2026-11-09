import { ok, route, assertCsrf } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import { savePrivateDocument, DocumentValidationError } from "@/modules/documents/storage";
import { addEmployeeDocument } from "@/modules/hr/employees.service";

/** Employee document upload (P3) — multipart; `employee.manage`. */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const { id } = await ctx.params as { id: string };
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "employee.manage");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw errors.validation("file field required");
  const kind = String(form.get("kind") ?? "other");
  if (!["contract", "degree", "id", "evaluation", "other"].includes(kind)) throw errors.validation("invalid kind");
  let stored;
  try {
    stored = await savePrivateDocument(file, "employees");
  } catch (err) {
    if (err instanceof DocumentValidationError) throw err;
    throw err;
  }
  return ok(await addEmployeeDocument(id, stored, String(form.get("name") ?? file.name), kind, { userId: actor.userId }, { requestId: req.headers.get("x-request-id") ?? "", ip: "", userAgent: "" }), req, { status: 201 });
});

/** List employee documents (metadata only) — `employee.document.view` (P3). */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "employee.document.view");
  const { id } = await ctx.params as { id: string };
  const rows = await db.employeeDocument.findMany({
    where: { employeeId: id },
    select: { id: true, name: true, kind: true, mimeType: true, sizeBytes: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  return ok(rows, req);
});
