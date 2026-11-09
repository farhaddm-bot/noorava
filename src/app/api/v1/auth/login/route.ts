import { ok, readJson, route, assertCsrf } from "@/lib/http";
import { login } from "@/modules/identity/auth.service";
import { loginSchema, zodIssues } from "@/modules/identity/validators";
import { errors } from "@/lib/errors";
import { checkAuthIdentityLimit } from "@/lib/auth/rate-limit";
import { getClientIp, getUserAgent, getRequestId } from "@/lib/http";

/**
 * Dual-portal login. Body: { identity, password, totp?, portal: public|office }.
 * Office logins require an active StaffMembership; a public account can never
 * mint an office session and vice versa (SPEC §4).
 */
export const POST = route(async (req) => {
  assertCsrf(req);
  const schema = loginSchema.safeParse(await readJson(req));
  if (!schema.success) throw errors.validation("Invalid login payload", zodIssues(schema.error));
  if (!checkAuthIdentityLimit(schema.data.identity)) {
    throw errors.rateLimited();
  }
  const result = await login(
    schema.data.identity,
    schema.data.password,
    schema.data.portal,
    schema.data.totp,
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: getRequestId(req) },
  );
  return ok(result, req);
});
