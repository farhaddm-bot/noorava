import { ok, readJson, route, assertCsrf, getClientIp, getRequestId } from "@/lib/http";
import { confirmPasswordReset } from "@/modules/identity/auth.service";
import { resetConfirmSchema, zodIssues } from "@/modules/identity/validators";
import { errors } from "@/lib/errors";

export const POST = route(async (req) => {
  assertCsrf(req);
  const parsed = resetConfirmSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  await confirmPasswordReset(parsed.data.token, parsed.data.password, {
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent") ?? "unknown",
    requestId: getRequestId(req),
  });
  return ok({ reset: true }, req);
});
