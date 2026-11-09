import { ok, readJson, route, assertCsrf, getClientIp, getUserAgent } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { requirePermissionApi } from "@/lib/auth/guards";
import { errors } from "@/lib/errors";
import { runEscalations, runDueReminders } from "@/modules/tasks/tasks.service";
import { runJob } from "@/modules/monitoring/monitoring.service";
import { jobRunSchema, zodIssues } from "@/modules/office6/validators";

/** Task runners (escalations / reminders) — `monitor.job.run`, JobRun-tracked. */
export const POST = route(async (req) => {
  assertCsrf(req);
  const actor = await authenticateOffice();
  await requirePermissionApi(req, actor, "monitor.job.run");
  const parsed = jobRunSchema.pick({ jobKind: true }).safeParse(await readJson(req));
  if (!parsed.success) throw errors.validation("Invalid payload", zodIssues(parsed.error));
  const kind = parsed.data.jobKind;
  if (kind !== "task_escalation" && kind !== "task_reminders") {
    throw errors.validation("This endpoint runs task_escalation or task_reminders only");
  }
  const meta = { requestId: req.headers.get("x-request-id") ?? "", ip: getClientIp(req), userAgent: getUserAgent(req) };
  void meta;
  const result = kind === "task_escalation"
    ? await runJob("task_escalation", () => runEscalations(actor.userId), actor.userId)
    : await runJob("task_reminders", () => runDueReminders(actor.userId), actor.userId);
  return ok(result, req);
});
