import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { submitCampaign, decideCampaign, transitionCampaign } from "@/modules/donations/campaigns.service";
import { campaignActionSchema, zodIssues } from "@/modules/donations/validators";

type Ctx = { params: { id: string } };

const CLOSE_ACTIONS = new Set(["complete", "cancel", "archive"]);
/** Action → workflow target status (pause/resume/close-family verbs). */
const ACTION_TO_STATUS: Record<string, string> = {
  pause: "paused",
  resume: "active",
  complete: "completed",
  cancel: "cancelled",
  archive: "archived",
};

/** Lifecycle transitions with per-action permissions (D-019 workflow). */
export const POST = route(async (req, ctx: Ctx) => {
  const { id } = await ctx.params as { id: string };
  assertCsrf(req);
  const actor = await authenticateOffice();
  const parsed = campaignActionSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const { action, note } = parsed.data;
  const meta = { ip: getClientIp(req), userAgent: getUserAgent(req), requestId: req.headers.get("x-request-id") ?? "" };
  if (action === "submit") {
    await requirePermissionApi(req, actor, "campaign.update");
    return ok(await submitCampaign(id, { userId: actor.userId }, meta), req);
  }
  if (action === "approve" || action === "reject") {
    await requirePermissionApi(req, actor, "campaign.publish"); // SoD: owner check inside service
    return ok(await decideCampaign(id, action, { userId: actor.userId }, note, meta), req);
  }
  const target = ACTION_TO_STATUS[action];
  if (!target) throw errors.validation("Unknown campaign action");
  if (CLOSE_ACTIONS.has(action)) {
    await requirePermissionApi(req, actor, "campaign.close");
  } else {
    await requirePermissionApi(req, actor, "campaign.update");
  }
  return ok(await transitionCampaign(id, target, { userId: actor.userId }, meta), req);
});
