import { ok, readJson, route, assertCsrf, getClientIp, getRequestId } from "@/lib/http";
import { verifyEmailWithToken } from "@/modules/identity/auth.service";
import { verifyEmailSchema, zodIssues } from "@/modules/identity/validators";
import { errors } from "@/lib/errors";

export const POST = route(async (req) => {
  assertCsrf(req);
  const parsed = verifyEmailSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  await verifyEmailWithToken(parsed.data.token, {
    ip: getClientIp(req),
    userAgent: req.headers.get("user-agent") ?? "unknown",
    requestId: getRequestId(req),
  });
  return ok({ verified: true }, req);
});
