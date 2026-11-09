import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { recordConsent } from "@/modules/people/people.service";
import { consentSchema, zodIssues } from "@/modules/people/validators";

/** Record consent / privacy decision (new row supersedes same kind). */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "person.update");
  const { id } = await ctx.params as { id: string };
  const parsed = consentSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  return ok(
    await recordConsent(id, parsed.data.kind, parsed.data.granted, parsed.data.note, actor.userId, {
      ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId,
    }),
    req,
    { status: 201 },
  );
});
