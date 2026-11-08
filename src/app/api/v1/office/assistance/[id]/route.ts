import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { errors } from "@/lib/errors";
import { decideAssistance } from "@/modules/cases/cases.service";
import { z } from "zod";

const schema = z.strictObject({ action: z.enum(["approve", "disburse"]) });

/** Approve/disburse assistance — `assistance.approve` (SoD enforced). */
export const POST = route(async (req, ctx) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  const { id } = await ctx.params as { id: string };
  const parsed = schema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload");
  await decideAssistance(id, parsed.data.action, { userId: actor.userId, permissions: actor.permissions }, {
    ip: getClientIp(req), userAgent: getUserAgent(req), requestId: ctx.requestId,
  });
  return ok({ done: true }, req);
});
