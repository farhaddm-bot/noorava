import { ok, readJson, route, assertCsrf, getClientIp, getRequestId } from "@/lib/http";
import { acceptInvitation } from "@/modules/identity/users.service";
import { acceptInviteSchema, zodIssues } from "@/modules/identity/validators";
import { errors } from "@/lib/errors";

/**
 * Accept an internal invitation (no session — token-gated, single use).
 * Creates the User + Credential + active StaffMembership + seeded roles.
 */
export const POST = route(async (req) => {
  assertCsrf(req);
  const parsed = acceptInviteSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const result = await acceptInvitation(parsed.data.token, parsed.data.password, {
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent") ?? "unknown",
    requestId: getRequestId(req),
  });
  return ok(result, req, { status: 201 });
});
