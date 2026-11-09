/**
 * Administration dashboard (STAGE 6 §10) — organization-wide KPIs with
 * permission-filtered, user-configurable widgets (D-034).
 *
 * Each widget declares the permission it needs; the API computes ONLY the
 * widgets the actor may see (deny-by-default), and per-user visibility/order
 * lives in `UserDashboardPrefs` (user can pick a subset of what they're
 * entitled to; entitlement is always re-checked server-side).
 */
import { db } from "@/lib/db";

export interface WidgetDefinition {
  key: string;
  labelFa: string;
  permission: string;
  span: 1 | 2 | 3; // layout weight hint
}

export const WIDGET_REGISTRY: WidgetDefinition[] = [
  { key: "users", labelFa: "کاربران و کارکنان", permission: "user.view", span: 1 },
  { key: "cases", labelFa: "پرونده‌های حمایتی", permission: "case.view", span: 1 },
  { key: "donations", labelFa: "کمک‌های مالی", permission: "donation.view", span: 1 },
  { key: "finance", labelFa: "مالی و حسابداری", permission: "ledger.view", span: 2 },
  { key: "orders", labelFa: "فروشگاه و سفارش‌ها", permission: "order.view", span: 1 },
  { key: "tasks", labelFa: "وظایف جاری", permission: "task.view", span: 1 },
  { key: "calendar", labelFa: "تقویم هفته", permission: "calendar.view", span: 1 },
  { key: "content", labelFa: "محتوای عمومی", permission: "content.view", span: 1 },
  { key: "communication", labelFa: "ارتباطات و اعلان‌ها", permission: "message.history.view", span: 1 },
  { key: "audit", labelFa: "امنیت و حسابرسی", permission: "audit.view", span: 2 },
  { key: "org", labelFa: "ساختار سازمان", permission: "org.view", span: 1 },
  { key: "store", labelFa: "پیشخوان فروشگاه", permission: "store.dashboard.view", span: 1 },
];

export const DEFAULT_WIDGETS = ["users", "cases", "donations", "finance", "orders", "tasks"];

/** Widgets the actor is entitled to (permission-filtered registry subset). */
export function entitledWidgets(permissions: Set<string>): WidgetDefinition[] {
  return WIDGET_REGISTRY.filter((w) => permissions.has(w.permission));
}

export async function getUserWidgets(userId: string, permissions: Set<string>) {
  const entitled = entitledWidgets(permissions);
  const row = await db.userDashboardPrefs.findUnique({ where: { userId } });
  let chosen: string[] = DEFAULT_WIDGETS.filter((k) => entitled.some((w) => w.key === k));
  if (row) {
    try {
      const saved = JSON.parse(row.widgetsJson) as string[];
      // user choice only within entitlement
      chosen = saved.filter((k) => entitled.some((w) => w.key === k));
      if (chosen.length === 0) chosen = DEFAULT_WIDGETS.filter((k) => entitled.some((w) => w.key === k));
    } catch {
      // malformed prefs → defaults
    }
  }
  return {
    available: entitled,
    selected: chosen,
    updatedAt: row?.updatedAt ?? null,
  };
}

export async function setUserWidgets(userId: string, widgets: string[], permissions: Set<string>) {
  const entitled = new Set(entitledWidgets(permissions).map((w) => w.key));
  const filtered = Array.from(new Set(widgets)).filter((k) => entitled.has(k));
  const row = await db.userDashboardPrefs.upsert({
    where: { userId },
    create: { userId, widgetsJson: JSON.stringify(filtered) },
    update: { widgetsJson: JSON.stringify(filtered) },
  });
  return { selected: filtered, updatedAt: row.updatedAt };
}

// --- KPI computations (each returns null when not entitled) -----------------------------

export interface WidgetKpis {
  users?: { total: number; active: number; staff: number; pendingInvitations: number; lockedSessions: number };
  cases?: { total: number; open: number; approvedFundingToman: number; paidToman: number };
  donations?: { verifiedCount: number; verifiedToman: number; monthToman: number; campaignsActive: number };
  finance?: { incomeToman: number; expenseToman: number; bankToman: number; pendingApprovals: number };
  orders?: { total: number; pending: number; monthRevenueToman: number; openReturns: number };
  tasks?: { open: number; overdue: number; mine: number };
  calendar?: { today: number; week: number; beneficiaryVisits: number };
  content?: { published: number; drafts: number; scheduled: number; pendingTestimonials: number };
  communication?: { messages30d: number; failed: number; scheduled: number; templates: number };
  audit?: { events24h: number; denials24h: number; failedLogins24h: number; lockouts: number };
  org?: { departments: number; teams: number; locations: number; positions: number; activePolicies: number };
  store?: { productsPublished: number; lowStock: number; producerPayableToman: number };
}

export async function computeWidgets(
  selected: string[],
  permissions: Set<string>,
  viewerId: string,
): Promise<WidgetKpis> {
  const out: WidgetKpis = {};
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  for (const key of selected) {
    if (!permissions.has(WIDGET_REGISTRY.find((w) => w.key === key)!.permission)) continue;
    switch (key) {
      case "users": {
        const [total, active, staff, pendingInvitations, lockedSessions] = await Promise.all([
          db.user.count({ where: { deletedAt: null } }),
          db.user.count({ where: { status: "active", deletedAt: null } }),
          db.staffMembership.count({ where: { status: "active", deletedAt: null } }),
          db.staffInvitation.count({ where: { status: "pending" } }),
          db.session.count({ where: { revokedAt: null, absoluteExpiresAt: { gt: now } } }),
        ]);
        out.users = { total, active, staff, pendingInvitations, lockedSessions };
        break;
      }
      case "cases": {
        const [total, open, amounts] = await Promise.all([
          db.supportCase.count(),
          db.supportCase.count({ where: { status: { in: ["registered", "under_review", "social_assessment", "document_verification", "financial_evaluation", "approved", "funding", "delivery", "follow_up"] } } }),
          db.supportCase.aggregate({ _sum: { approvedAmountToman: true, paidAmountToman: true } }),
        ]);
        out.cases = {
          total,
          open,
          approvedFundingToman: amounts._sum.approvedAmountToman ?? 0,
          paidToman: amounts._sum.paidAmountToman ?? 0,
        };
        break;
      }
      case "donations": {
        const [verified, month, campaignsActive] = await Promise.all([
          db.donation.aggregate({ where: { isMonetary: true, status: "verified" }, _count: { _all: true }, _sum: { amountToman: true } }),
          db.donation.aggregate({ where: { isMonetary: true, status: "verified", createdAt: { gte: monthStart } }, _sum: { amountToman: true } }),
          db.campaign.count({ where: { status: "active" } }),
        ]);
        out.donations = {
          verifiedCount: verified._count._all,
          verifiedToman: verified._sum.amountToman ?? 0,
          monthToman: month._sum.amountToman ?? 0,
          campaignsActive,
        };
        break;
      }
      case "finance": {
        const [income, expense, bankRows, ledgerByAccount, pending] = await Promise.all([
          db.ledgerEntry.aggregate({ where: { account: { classification: "income" }, txn: { status: { in: ["posted", "reversed"] } } }, _sum: { creditToman: true, debitToman: true } }),
          db.ledgerEntry.aggregate({ where: { account: { classification: "expense" }, txn: { status: { in: ["posted", "reversed"] } } }, _sum: { creditToman: true, debitToman: true } }),
          db.bankAccount.findMany({ where: { status: "active" }, select: { accountId: true, openingBalanceToman: true } }),
          db.ledgerEntry.groupBy({ by: ["accountId"], where: { txn: { status: { in: ["posted", "reversed"] } }, account: { kind: { in: ["bank", "cash", "gateway_clearing"] } } }, _sum: { debitToman: true, creditToman: true } }),
          db.financialTransaction.count({ where: { status: "pending_approval" } }),
        ]);
        const delta = new Map(ledgerByAccount.map((r) => [r.accountId, (r._sum.debitToman ?? 0) - (r._sum.creditToman ?? 0)]));
        out.finance = {
          incomeToman: (income._sum?.creditToman ?? 0) - (income._sum?.debitToman ?? 0),
          expenseToman: (expense._sum?.debitToman ?? 0) - (expense._sum?.creditToman ?? 0),
          bankToman: bankRows.reduce((s, b) => s + b.openingBalanceToman + (delta.get(b.accountId) ?? 0), 0),
          pendingApprovals: pending,
        };
        break;
      }
      case "orders": {
        const [total, pending, monthRevenue, openReturns] = await Promise.all([
          db.order.count(),
          db.order.count({ where: { status: { in: ["pending_payment", "paid", "processing"] } } }),
          db.order.aggregate({ where: { status: { in: ["paid", "processing", "shipped", "delivered"] }, createdAt: { gte: monthStart } }, _sum: { totalToman: true } }),
          db.returnRequest.count({ where: { status: { in: ["requested", "approved"] } } }),
        ]);
        out.orders = {
          total,
          pending,
          monthRevenueToman: monthRevenue._sum.totalToman ?? 0,
          openReturns,
        };
        break;
      }
      case "tasks": {
        const [open, overdue, mine] = await Promise.all([
          db.task.count({ where: { status: { in: ["todo", "in_progress", "blocked"] } } }),
          db.task.count({ where: { status: { in: ["todo", "in_progress", "blocked"] }, dueAt: { lt: now } } }),
          db.task.count({ where: { assigneeUserId: viewerId, status: { in: ["todo", "in_progress", "blocked"] } } }),
        ]);
        out.tasks = { open, overdue, mine };
        break;
      }
      case "calendar": {
        const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
        const [today, week, visits] = await Promise.all([
          db.calendarEvent.count({ where: { startAt: { gte: dayStart, lt: new Date(dayStart.getTime() + 86400_000) }, status: { in: ["planned", "confirmed"] } } }),
          db.calendarEvent.count({ where: { startAt: { gte: dayStart, lt: new Date(dayStart.getTime() + 7 * 86400_000) }, status: { in: ["planned", "confirmed"] } } }),
          db.calendarEvent.count({ where: { kind: "beneficiary_visit", startAt: { gte: dayStart, lt: new Date(dayStart.getTime() + 7 * 86400_000) } } }),
        ]);
        out.calendar = { today, week, beneficiaryVisits: visits };
        break;
      }
      case "content": {
        const [published, drafts, scheduled, pendingTestimonials] = await Promise.all([
          db.contentPage.count({ where: { status: "published" } }),
          db.contentPage.count({ where: { status: { in: ["draft", "in_review"] } } }),
          db.contentPage.count({ where: { status: "scheduled" } }),
          db.testimonial.count({ where: { status: "pending" } }),
        ]);
        out.content = { published, drafts, scheduled, pendingTestimonials };
        break;
      }
      case "communication": {
        const since = new Date(Date.now() - 30 * 86400_000);
        const [messages30d, failed, scheduled, templates] = await Promise.all([
          db.outboundMessage.count({ where: { createdAt: { gte: since } } }),
          db.outboundMessage.count({ where: { status: "failed" } }),
          db.outboundMessage.count({ where: { status: "scheduled" } }),
          db.messageTemplate.count({ where: { isActive: true } }),
        ]);
        out.communication = { messages30d, failed, scheduled, templates };
        break;
      }
      case "audit": {
        const since = new Date(Date.now() - 86400_000);
        const [events24h, denials24h, failedLogins24h, lockouts] = await Promise.all([
          db.auditLog.count({ where: { at: { gte: since } } }),
          db.auditLog.count({ where: { at: { gte: since }, action: "access.denied" } }),
          db.auditLog.count({ where: { at: { gte: since }, action: { startsWith: "auth.login" }, success: false } }),
          db.credential.count({ where: { lockedUntil: { gt: now } } }),
        ]);
        out.audit = { events24h, denials24h, failedLogins24h, lockouts };
        break;
      }
      case "org": {
        const [departments, teams, locations, positions, activePolicies] = await Promise.all([
          db.department.count({ where: { deletedAt: null } }),
          db.team.count({ where: { isActive: true } }),
          db.orgLocation.count({ where: { isActive: true } }),
          db.jobPosition.count({ where: { isActive: true } }),
          db.orgPolicy.count({ where: { status: "active" } }),
        ]);
        out.org = { departments, teams, locations, positions, activePolicies };
        break;
      }
      case "store": {
        const [productsPublished, lowStock, payable] = await Promise.all([
          db.product.count({ where: { status: "published", deletedAt: null } }),
          db.inventoryBalance.count({ where: { qtyOnHand: { lte: 3 } } }),
          db.producerEntitlement.aggregate({ where: { status: { in: ["approved", "payable"] } }, _sum: { amountToman: true } }),
        ]);
        out.store = { productsPublished, lowStock, producerPayableToman: payable._sum.amountToman ?? 0 };
        break;
      }
      default:
        break;
    }
  }
  return out;
}
