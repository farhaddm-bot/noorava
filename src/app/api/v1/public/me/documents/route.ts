import { NextRequest } from "next/server";
import { ok, assertCsrf, getClientIp, getUserAgent, fail } from "@/lib/http";
import { getActor } from "@/lib/auth/rbac";
import { errors } from "@/lib/errors";
import { myDocuments, submitMyDocument } from "@/modules/beneficiaries/selfservice.service";
import { DOCUMENT_KINDS } from "@/modules/documents/storage";

/** List own submitted documents (metadata only). */
export async function GET(req: NextRequest) {
  try {
    const actor = await getActor("public");
    if (!actor) throw errors.unauthenticated();
    return ok(await myDocuments(actor.userId), req);
  } catch (err) {
    return fail(err, req);
  }
}

/** Submit a document to own record — pending office review. */
export async function POST(req: NextRequest) {
  try {
    assertCsrf(req);
    const actor = await getActor("public");
    if (!actor) throw errors.unauthenticated();
    const form = await req.formData();
    const file = form.get("file");
    const kind = String(form.get("kind") ?? "other");
    if (!(file instanceof File)) throw errors.validation("file field required");
    if (!(DOCUMENT_KINDS as readonly string[]).includes(kind)) {
      throw errors.validation("Invalid document kind", [{ field: "kind", rule: "enum", expected: DOCUMENT_KINDS.join("|") }]);
    }
    const result = await submitMyDocument(actor.userId, file, kind, {
      ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "",
    });
    return ok(result, req, { status: 201 });
  } catch (err) {
    return fail(err, req);
  }
}
