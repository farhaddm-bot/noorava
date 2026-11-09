import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent, getRequestId } from "@/lib/http";
import { registerPublicUser } from "@/modules/identity/auth.service";
import { registerSchema, zodIssues } from "@/modules/identity/validators";
import { errors } from "@/lib/errors";

export const POST = route(async (req) => {
  assertCsrf(req);
  const body = registerSchema.safeParse(await readJson(req));
  if (!body.success) throw errors.validation("Invalid registration payload", zodIssues(body.error));
  const result = await registerPublicUser(body.data, {
    ip: getClientIp(req),
    userAgent: getUserAgent(req),
    requestId: getRequestId(req),
  });
  return ok(
    {
      userId: result.userId,
      // Console transport only: verification token is returned for testing until
      // a mail provider is provisioned (OPEN_DECISIONS OD-04).
      verifyToken: result.verifyToken,
    },
    req,
    { status: 201 },
  );
});
