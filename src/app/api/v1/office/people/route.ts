import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { createPerson, listPeople } from "@/modules/people/people.service";
import { personCreateSchema, zodIssues } from "@/modules/people/validators";

/** List people — `person.view`. P3 (nationalId) visible only with sensitive view. */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "person.view");
  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(5, Number(url.searchParams.get("pageSize") ?? 20)));
  const canSeeNationalId = actor.permissions.has("beneficiary.sensitive.view");
  const result = await listPeople({
    q: url.searchParams.get("q") ?? undefined,
    relation: url.searchParams.get("relation") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
    page,
    pageSize,
  });
  return ok(
    result.rows.map((r) => ({ ...r, nationalId: canSeeNationalId ? r.nationalId : null })),
    req,
    { meta: { page, pageSize, total: result.total, requestId: ctx.requestId } },
  );
});

/** Create a person — `person.create`. Returns duplicate candidates instead of creating when found. */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "person.create");
  const parsed = personCreateSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const force = new URL(req.url).searchParams.get("force") === "true";
  const result = await createPerson(
    { ...parsed.data, phone: parsed.data.phone || undefined },
    actor.userId,
    { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" },
    { force },
  );
  if (result.duplicates) {
    return ok({ duplicatesDetected: true, duplicates: result.duplicates }, req, { status: 409 });
  }
  return ok({ personId: result.personId }, req, { status: 201 });
});
