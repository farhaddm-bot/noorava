import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { db } from "@/lib/db";
import { audit } from "@/modules/identity/audit.service";

type Ctx = { params: { id: string } };

/** Link beneficiary cases to a campaign — `campaign.update`. */
export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "campaign.update");
  const body = (await readJson(req)) as { caseIds?: string[] };
  const campaign = await db.campaign.findUnique({ where: { id: id } });
  if (!campaign || campaign.deletedAt) throw errors.notFound("Campaign not found");
  const ids = (body.caseIds ?? []).filter((c) => typeof c === "string").slice(0, 20);
  if (ids.length === 0) throw errors.validation("caseIds required");
  for (const caseId of ids) {
    const exists = await db.supportCase.findUnique({ where: { id: caseId }, select: { id: true } });
    if (!exists) throw errors.validation(`Unknown caseId ${caseId}`);
    await db.campaignCase.upsert({
      where: { campaignId_caseId: { campaignId: campaign.id, caseId } },
      create: { campaignId: campaign.id, caseId, addedById: actor.userId },
      update: {},
    });
  }
  await audit({ actorUserId: actor.userId, action: "campaign.cases_linked", entityType: "Campaign", entityId: campaign.id, after: { caseIds: ids }, requestId: req.headers.get("x-request-id"), ip: getClientIp(req) });
  return ok({ linked: ids }, req);
});

/** Unlink a case — `campaign.update`. */
export const DELETE = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "campaign.update");
  const caseId = new URL(req.url).searchParams.get("caseId") ?? "";
  if (!caseId) throw errors.validation("caseId required");
  const res = await db.campaignCase.deleteMany({ where: { campaignId: id, caseId } });
  await audit({ actorUserId: actor.userId, action: "campaign.case_unlinked", entityType: "Campaign", entityId: id, after: { caseId, removed: res.count }, requestId: req.headers.get("x-request-id"), ip: getClientIp(req) });
  return ok({ removed: res.count }, req);
});
