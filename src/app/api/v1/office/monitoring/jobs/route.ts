import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { runJob } from "@/modules/monitoring/monitoring.service";
import { jobRunSchema, zodIssues } from "@/modules/office6/validators";
import { runDueMessages } from "@/modules/communication/providers";
import { runContentSweep } from "@/modules/cms/cms.service";
import { runEscalations, runDueReminders } from "@/modules/tasks/tasks.service";

/** Background job runners (§9) — `monitor.job.run`; every run lands in JobRun. */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "monitor.job.run");
  const parsed = jobRunSchema.safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const kind = parsed.data.jobKind;
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  void meta;
  const runners: Record<string, () => Promise<unknown>> = {
    message_dispatch: () => runDueMessages(actor.userId),
    task_escalation: () => runEscalations(actor.userId),
    task_reminders: () => runDueReminders(actor.userId),
    cms_sweep: () => runContentSweep(actor.userId),
    campaign_sweep: async () => {
      // campaign lazy sweeps are part of Stage 3 (campaigns.service) — re-exposed here
      const m = await import("@/modules/donations/campaigns.service");
      if (typeof (m as { sweepCampaigns?: unknown }).sweepCampaigns === "function") {
        return (m as unknown as { sweepCampaigns: () => Promise<unknown> }).sweepCampaigns();
      }
      return { skipped: "campaign sweep runs lazily inside the campaigns service" };
    },
    ledger_sync: async () => {
      const m = await import("@/modules/finance/posting.service");
      if (typeof (m as { runPostingSync?: unknown }).runPostingSync === "function") {
        return (m as unknown as { runPostingSync: () => Promise<unknown> }).runPostingSync();
      }
      return { skipped: "use the finance console sync endpoint" };
    },
    recurring_charges: async () => {
      const m = await import("@/modules/donations/recurring.service");
      if (typeof (m as { runDueCharges?: unknown }).runDueCharges === "function") {
        return (m as unknown as { runDueCharges: () => Promise<unknown> }).runDueCharges();
      }
      return { skipped: "use the recurring console" };
    },
  };
  const runner = runners[kind];
  if (!runner) throw errors.validation("Unknown job kind");
  const result = await runJob(kind, runner, actor.userId);
  return ok(result, req);
});
