import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { listTestimonials, moderateTestimonial } from "@/modules/cms/cms.service";
import { testimonialModerateSchema, zodIssues } from "@/modules/office6/validators";

/** Testimonials moderation — read `content.view`, moderate `content.testimonial.manage`. */
export const GET = route(async (req) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "content.view");
  return ok(await listTestimonials(), req);
});

export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "content.testimonial.manage");
  const body = (await readJson(req)) as Record<string, unknown>;
  if (typeof body.id !== "string") throw errors.validation("id required");
  const parsed = testimonialModerateSchema.safeParse(body);
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await moderateTestimonial(body.id, parsed.data.status, { userId: actor.userId }, meta), req);
});
