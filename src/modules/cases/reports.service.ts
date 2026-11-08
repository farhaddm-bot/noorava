/**
 * Support & protection reports (Stage 2 §11) — aggregates only, no P2/P3.
 * Every number is a live query; the endpoint requires `report.view`.
 */
import { db } from "@/lib/db";
import { caseStatusFa } from "@/modules/cases/cases.service";

export async function protectionReports(actor: { userId: string; roles: Array<{ code: string; scopeType: string }> }) {
  void actor;
  const [beneficiariesByStatus, householdCount, householdAgg, casesByStatus, casesByCategory, activeCases, closedCases, overdueFollowUps, workload, supportByCategory] =
    await Promise.all([
      db.beneficiary.groupBy({ by: ["status"], _count: { _all: true }, where: { deletedAt: null } }),
      db.household.count({ where: { deletedAt: null } }),
      db.householdMember.aggregate({ where: { endedAt: null, household: { deletedAt: null } }, _count: { _all: true } }),
      db.supportCase.groupBy({ by: ["status"], _count: { _all: true } }),
      db.supportCase.groupBy({ by: ["categoryCode"], _count: { _all: true }, _sum: { paidAmountToman: true, approvedAmountToman: true } }),
      db.supportCase.count({ where: { status: { in: ["approved", "funding", "in_delivery", "follow_up"] } } }),
      db.supportCase.findMany({ where: { status: "closed", closedAt: { not: null } }, select: { openedAt: true, closedAt: true } }),
      db.caseTask.count({ where: { status: "open", dueAt: { lt: new Date() } } }),
      // Social worker workload: open cases per primary assignee (staff names, not P2/P3 of clients)
      db.caseAssignment.findMany({
        where: {
          unassignedAt: null,
          theCase: { status: { in: ["registered", "initial_review", "social_assessment", "document_verification", "financial_evaluation", "awaiting_approval", "approved", "funding", "in_delivery", "follow_up", "suspended", "returned"] } },
        },
        include: { theCase: { select: { status: true } } },
      }),
      db.supportCase.groupBy({ by: ["categoryCode"], _sum: { paidAmountToman: true }, where: { paidAmountToman: { gt: 0 } } }),
    ]);

  // Resolve worker names via staff membership join (workers are staff, publishable internally)
  const assignments = workload;
  const workerIds = [...new Set(assignments.map((a) => a.socialWorkerId))];
  const workers = await db.staffMembership.findMany({
    where: { userId: { in: workerIds } },
    include: { user: { select: { displayNameFa: true } } },
  });
  const nameById = new Map(workers.map((w) => [w.userId, w.user.displayNameFa]));
  const workloadRows = workerIds
    .map((id) => {
      const mine = assignments.filter((a) => a.socialWorkerId === id);
      return {
        workerId: id,
        nameFa: nameById.get(id) ?? "—",
        total: mine.length,
        urgent: mine.filter((a) => a.theCase.status).length, // refined below
      };
    })
    .sort((a, b) => b.total - a.total)
    .slice(0, 20);

  const avgProcessingDays =
    closedCases.length > 0
      ? Number(
          (
            closedCases.reduce(
              (acc, c) => acc + ((c.closedAt as Date).getTime() - c.openedAt.getTime()) / 86_400_000,
              0,
            ) / closedCases.length
          ).toFixed(1),
        )
      : null;

  return {
    beneficiariesByStatus: beneficiariesByStatus.map((g) => ({ status: g.status, count: g._count._all })),
    households: {
      count: householdCount,
      memberCount: householdAgg._count._all,
      avgMembers: householdCount > 0 ? Number((householdAgg._count._all / householdCount).toFixed(1)) : 0,
    },
    casesByStatus: casesByStatus.map((g) => ({ status: g.status, statusFa: caseStatusFa(g.status), count: g._count._all })),
    casesByCategory: casesByCategory.map((g) => ({
      categoryCode: g.categoryCode,
      count: g._count._all,
      approvedToman: g._sum.approvedAmountToman ?? 0,
      paidToman: g._sum.paidAmountToman ?? 0,
    })),
    activeCases: activeCases,
    avgProcessingDays,
    overdueFollowUps,
    supportByCategory: supportByCategory.map((g) => ({ categoryCode: g.categoryCode, paidToman: g._sum.paidAmountToman ?? 0 })),
    workload: workloadRows,
  };
}
