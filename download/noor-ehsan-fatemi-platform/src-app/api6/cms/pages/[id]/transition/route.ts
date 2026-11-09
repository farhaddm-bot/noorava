import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { transitionPage } from "@/modules/cms/cms.service";
import { pageTransitionSchema, zodIssues } from "@/modules/office6/validators";

/**
 * Content workflow gate (STAGE 6 §5): draft → in_review → approved →
 * scheduled → published → archived. SoD: publisher ≠ author/last editor;
 * reviewer ≠ author (D-031).
 */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const { id } = await ctx.params as { id: string };
  const body = (await readJson(req)) as Record<string, unknown>;
  const parsed = pageTransitionSchema.safeParse(body);
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  // gate permission up-front for all non-view transitions (service re-checks SoD)
  const permByStatus: Record<string, string> = {
    in_review: "content.update", approved: "content.review",
    scheduled: "content.publish", published: "content.publish", archived: "content.archive",
    draft: "content.update",
  };
  await requirePermissionApi(req, actor, permByStatus[parsed.data.toStatus] ?? "content.update");
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  return ok(await transitionPage(id, parsed.data.toStatus, actor, meta, { scheduledPublishAt: parsed.data.scheduledPublishAt }), req);
});
