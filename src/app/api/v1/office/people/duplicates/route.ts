import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { checkDuplicates } from "@/modules/people/people.service";
import { personCreateSchema } from "@/modules/people/validators";

/**
 * Duplicate detection — `person.view`.
 * ?personId=…  → scan an existing record
 * ?firstName=&lastName=&nationalId=&phone=&email= → scan a draft before saving
 */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "person.view");
  const sp = new URL(req.url).searchParams;
  const personId = sp.get("personId") ?? undefined;
  if (personId) {
    return ok({ duplicates: await checkDuplicates(personId) }, req, { meta: { requestId: ctx.requestId } });
  }
  const draft = personCreateSchema.safeParse({
    firstName: sp.get("firstName") ?? "",
    lastName: sp.get("lastName") ?? "",
    ...(sp.get("nationalId") ? { nationalId: sp.get("nationalId") } : {}),
    ...(sp.get("phone") ? { phone: sp.get("phone") } : {}),
    ...(sp.get("email") ? { email: sp.get("email") } : {}),
  });
  if (!draft.success) throw errors.validation("Provide personId or a valid draft");
  return ok(
    { duplicates: await checkDuplicates(undefined, { ...draft.data, phone: draft.data.phone || undefined }) },
    req,
    { meta: { requestId: ctx.requestId } },
  );
});
