import { ok, route } from "@/lib/http";
import { authenticateOffice } from "@/lib/api-helpers";
import { overdueTasks } from "@/modules/cases/cases.service";

/** Alerts for overdue follow-up tasks (scoped to the actor) — `case.view`. */
export const GET = route(async (req, ctx) => {
  const actor = await authenticateOffice();
  const rows = await overdueTasks({ userId: actor.userId, roles: actor.roles });
  return ok(
    rows.map((t) => ({
      id: t.id, title: t.title, kind: t.kind, dueAt: t.dueAt, assignedToId: t.assignedToId,
      caseId: t.caseId, caseNo: t.theCase.caseNo, caseTitle: t.theCase.title,
    })),
    req,
    { meta: { requestId: ctx.requestId } },
  );
});
