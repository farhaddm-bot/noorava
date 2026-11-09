import { ok, readJson, route, assertCsrf, getClientIp, getRequestId } from "@/lib/http";
import { requestPasswordReset } from "@/modules/identity/auth.service";
import { resetRequestSchema, zodIssues } from "@/modules/identity/validators";
import { errors } from "@/lib/errors";

/** Always 200 (no account enumeration). Token returned only in console transport. */
export const POST = route(async (req) => {
  assertCsrf(req);
  const parsed = resetRequestSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const result = await requestPasswordReset(parsed.data.identity, {
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent") ?? "unknown",
    requestId: getRequestId(req),
  });
  return ok({ requested: true, resetToken: result.token }, req);
});
