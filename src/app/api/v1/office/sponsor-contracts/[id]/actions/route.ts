import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { activateContract, terminateContract, generateInstallments } from "@/modules/donations/sponsors.service";
import { installmentsGenerateSchema, zodIssues } from "@/modules/donations/validators";

type Ctx = { params: { id: string } };

/** Contract actions: activate (SoD), terminate, generate-installments. */
export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  const meta = { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" };
  const body = (await readJson(req)) as { action?: string; reason?: string; count?: number; firstDueOn?: string };
  switch (body.action) {
    case "activate":
      await requirePermissionApi(req, actor, "sponsorship.manage");
      return ok(await activateContract(id, { userId: actor.userId }, meta), req);
    case "terminate":
      await requirePermissionApi(req, actor, "sponsorship.manage");
      return ok(await terminateContract(id, body.reason ?? "بدون ذکر دلیل", { userId: actor.userId }, meta), req);
    case "generate-installments": {
      await requirePermissionApi(req, actor, "installment.manage");
      const parsed = installmentsGenerateSchema.safeParse({ count: body.count, firstDueOn: body.firstDueOn });
      if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
      return ok(await generateInstallments(id, parsed.data.count, parsed.data.firstDueOn, { userId: actor.userId }, meta), req);
    }
    default:
      throw errors.validation("action must be activate | terminate | generate-installments");
  }
});
