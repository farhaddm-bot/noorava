import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { deleteFaq, listFaqs, upsertFaq } from "@/modules/cms/cms.service";
import { faqSchema, zodIssues } from "@/modules/office6/validators";

/** FAQs — read `content.view`, write `faq.manage`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "content.view");
  return ok(await listFaqs(), req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "faq.manage");
  const body = (await readJson(req)) as Record<string, unknown>;
  const parsed = faqSchema.safeParse(body);
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await upsertFaq(typeof body.id === "string" ? body.id : undefined, parsed.data, { userId: actor.userId }, meta), req, { status: 201 });
});

export const DELETE = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "faq.manage");
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw errors.validation("id required");
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await deleteFaq(id, { userId: actor.userId }, meta), req);
});
