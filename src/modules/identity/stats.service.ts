/**
 * Dashboard statistics service (Stage 1) — REAL aggregates only.
 * Every number comes from a live DB query. Domains that ship in later stages
 * are reported as module status (real zero/pending state), never fake figures.
 */
import { db } from "@/lib/db";
import type { Actor } from "@/lib/auth/rbac";

export interface StatCard {
  key: string;
  labelFa: string;
  value: number;
  hintFa?: string;
  status: "live" | "pending";
  link?: string;
}

async function countUsersByStatus() {
  const [active, locked, disabled] = await Promise.all([
    db.user.count({ where: { status: "active", deletedAt: null } }),
    db.user.count({ where: { status: "locked", deletedAt: null } }),
    db.user.count({ where: { status: "disabled", deletedAt: null } }),
  ]);
  return { active, locked, disabled, total: active + locked + disabled };
}

async function securitySignals() {
  const since = new Date(Date.now() - 24 * 3600_000);
  const [failedLogins24h, lockouts24h, activeSessions, pendingInvitations] = await Promise.all([
    db.loginHistory.count({ where: { success: false, createdAt: { gte: since } } }),
    db.loginHistory.count({ where: { success: false, reason: { in: ["locked", "locked_out_now"] }, createdAt: { gte: since } } }),
    db.session.count({ where: { revokedAt: null, idleExpiresAt: { gt: new Date() }, absoluteExpiresAt: { gt: new Date() } } }),
    db.staffInvitation.count({ where: { status: "pending", expiresAt: { gt: new Date() } } }),
  ]);
  return { failedLogins24h, lockouts24h, activeSessions, pendingInvitations };
}

async function auditSignals() {
  const since = new Date(Date.now() - 7 * 86_400_000);
  const [events7d, denied7d, today] = await Promise.all([
    db.auditLog.count({ where: { at: { gte: since } } }),
    db.auditLog.count({ where: { at: { gte: since }, success: false } }),
    db.auditLog.count({ where: { at: { gte: new Date(new Date().setUTCHours(0, 0, 0, 0)) } } }),
  ]);
  return { events7d, denied7d, today };
}

/** Stage 3 — live fundraising aggregates (verified monetary only). */
async function donationSignals() {
  const yearStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
  const since30 = new Date(Date.now() - 30 * 86_400_000);
  const [verified, month30, pendingRefunds, activePlans, activeCampaigns, postedTx, unmatchedLines] = await Promise.all([
    db.donation.aggregate({ where: { status: "verified", isMonetary: true }, _sum: { amountToman: true }, _count: true }),
    db.donation.aggregate({ where: { status: "verified", isMonetary: true, donatedAt: { gte: since30 } }, _sum: { amountToman: true } }),
    db.refund.count({ where: { status: { in: ["proposed", "approved"] } } }),
    db.recurringDonationPlan.count({ where: { status: "active" } }),
    db.campaign.count({ where: { deletedAt: null, status: "active" } }),
    db.financialTransaction.count({ where: { status: { in: ["posted", "reversed"] } } }),
    db.bankStatementLine.count({ where: { status: "unmatched" } }),
  ]);
  return {
    verifiedTotalToman: verified._sum.amountToman ?? 0,
    verifiedCount: verified._count,
    last30Toman: month30._sum.amountToman ?? 0,
    yearToman: 0,
    pendingRefunds,
    activePlans,
    activeCampaigns,
    yearStart,
    postedTx,
    unmatchedLines,
  };
}

/** Role-aware dashboard payload. Caller must hold an office session. */
export async function getDashboardStats(actor: Actor) {
  const codes = actor.roles.map((r) => r.code);
  const isSuper = codes.includes("SUPER_ADMIN");
  const isCeo = codes.includes("CEO");
  const isFinMgr = codes.includes("FINANCE_MANAGER") || codes.includes("FINANCE_OFFICER");
  const isSwMgr = codes.includes("SOCIAL_WORK_MANAGER");
  const isStore = codes.includes("STORE_MANAGER");
  const isAuditor = codes.includes("AUDITOR");
  const isHr = codes.includes("HR_MANAGER");

  const [users, security, auditS, staff, depts, myUnread, donationAgg] = await Promise.all([
    countUsersByStatus(),
    securitySignals(),
    auditSignals(),
    db.staffMembership.count({ where: { status: "active", deletedAt: null, user: { status: "active", deletedAt: null } } }),
    db.department.count({ where: { deletedAt: null } }),
    db.notification.count({ where: { userId: actor.userId, readAt: null } }),
    donationSignals(),
  ]);

  const cards: StatCard[] = [];
  const recentAudit = await db.auditLog.findMany({
    orderBy: { at: "desc" },
    take: 8,
    include: { actor: { select: { displayNameFa: true } } },
  });

  if (isSuper || isCeo || isHr) {
    cards.push(
      { key: "users_active", labelFa: "کاربران فعال", value: users.active, status: "live", link: "/office/users" },
      { key: "staff_active", labelFa: "کارکنان دارای عضویت فعال", value: staff, status: "live", link: "/office/users" },
      { key: "departments", labelFa: "واحدهای سازمانی", value: depts, status: "live" },
      { key: "pending_invites", labelFa: "دعوت‌نامه‌های در انتظار", value: security.pendingInvitations, status: "live", link: "/office/invitations" },
    );
  }
  if (isSuper) {
    cards.push(
      { key: "sessions_active", labelFa: "نشست‌های فعال (هر دو پرتال)", value: security.activeSessions, status: "live" },
      { key: "users_locked", labelFa: "حساب‌های قفل/غیرفعال", value: users.locked + users.disabled, status: "live", link: "/office/users?status=locked" },
      { key: "failed_logins", labelFa: "ورودهای ناموفق ۲۴ ساعت", value: security.failedLogins24h, status: "live" },
      { key: "audit_today", labelFa: "رویدادهای حسابرسی امروز", value: auditS.today, status: "live", link: "/office/audit" },
    );
  }
  if (isFinMgr) {
    cards.push(
      { key: "donations_total", labelFa: "کمک‌های تأییدشده (کل)", value: donationAgg.verifiedTotalToman, hintFa: "تومان — مبنای دفتری", status: "live", link: "/office/donations" },
      { key: "donations_30d", labelFa: "کمک‌های ۳۰ روز اخیر", value: donationAgg.last30Toman, hintFa: "تومان", status: "live", link: "/office/donations" },
      { key: "pending_refunds", labelFa: "بازگشت‌های در جریان", value: donationAgg.pendingRefunds, status: "live", link: "/office/donations" },
      { key: "recurring_active", labelFa: "طرح‌های مستمر فعال", value: donationAgg.activePlans, status: "live", link: "/office/recurring" },
      { key: "ledger", labelFa: "تراکنش‌های ثبت‌شده در دفتر دوبل", value: donationAgg.postedTx, status: "live", link: "/office/finance" },
    );
  }
  if (isCeo || isAuditor) {
    cards.push(
      { key: "campaigns_active", labelFa: "کمپین‌های فعال", value: donationAgg.activeCampaigns, status: "live", link: "/office/campaigns" },
      { key: "recurring_active", labelFa: "طرح‌های مستمر فعال", value: donationAgg.activePlans, status: "live", link: "/office/recurring" },
    );
  }
  if (isSwMgr || codes.includes("SOCIAL_WORKER")) {
    const [activeCases, pendingAssessments, overdue] = await Promise.all([
      db.supportCase.count({ where: { status: { in: ["approved", "funding", "in_delivery", "follow_up"] } } }),
      db.supportCase.count({ where: { status: { in: ["initial_review", "social_assessment", "document_verification", "financial_evaluation"] } } }),
      db.caseTask.count({ where: { status: "open", dueAt: { lt: new Date() } } }),
    ]);
    cards.push(
      { key: "active_cases", labelFa: "پرونده‌های حمایتی فعال", value: activeCases, status: "live", link: "/office/cases" },
      { key: "assessments", labelFa: "پرونده‌های در جریان بررسی", value: pendingAssessments, status: "live", link: "/office/cases" },
      { key: "overdue_tasks", labelFa: "پیگیری‌های معوق", value: overdue, status: "live", link: "/office/cases" },
      { key: "welfare_staff", labelFa: "مددکاران فعال", value: await db.staffMembership.count({ where: { status: "active", deletedAt: null, department: { code: "WELFARE" } } }), status: "live" },
    );
  }
  if (isStore) {
    const [newOrders, publishedProducts, lowStockCount] = await Promise.all([
      db.order.count({ where: { status: { in: ["paid", "processing", "preparing", "ready_to_ship"] }, deletedAt: null } }),
      db.product.count({ where: { status: "published", deletedAt: null } }),
      db.inventoryItem.findMany({ where: { deletedAt: null, isActive: true, reorderPoint: { gt: 0 } }, include: { balances: true } }),
    ]);
    const lowStock = lowStockCount.filter((i) => i.balances.reduce((s, b) => s + b.qtyOnHand, 0) <= i.reorderPoint).length;
    cards.push(
      { key: "orders_new", labelFa: "سفارش‌های در جریان پردازش", value: newOrders, status: "live", link: "/office/orders" },
      { key: "products_published", labelFa: "محصولات منتشرشده", value: publishedProducts, status: "live", link: "/office/products" },
      { key: "low_stock", labelFa: "کالاهای کم‌موجودی", value: lowStock, status: "live", link: "/office/inventory" },
      { key: "store_dashboard", labelFa: "پیشخوان فروشگاه", value: 0, status: "live", link: "/office/store", hintFa: "نمای کامل فروش" },
    );
  }
  if (isAuditor) {
    cards.push(
      { key: "audit_events", labelFa: "رویدادهای حسابرسی ۷ روز", value: auditS.events7d, status: "live", link: "/office/audit" },
      { key: "audit_denied", labelFa: "دسترسی‌های ردشده ۷ روز", value: auditS.denied7d, status: "live", link: "/office/audit" },
      { key: "financial_records", labelFa: "کمک‌های تأییدشده قابل بازرسی", value: donationAgg.verifiedCount, status: "live", link: "/office/donations" },
      { key: "reconciliation", labelFa: "خطوط مغایرت‌گیری‌نشده", value: donationAgg.unmatchedLines, status: "live", link: "/office/finance/banks" },
    );
  }
  if (cards.length === 0) {
    cards.push(
      { key: "my_notifications", labelFa: "اعلان‌های خوانده‌نشده", value: myUnread, status: "live", link: "/office/notifications" },
      { key: "audit_today", labelFa: "رویدادهای حسابرسی امروز", value: auditS.today, status: "live", link: "/office/audit" },
    );
  }

  return {
    cards,
    securityAlerts: {
      failedLogins24h: security.failedLogins24h,
      lockouts24h: security.lockouts24h,
      activeSessions: security.activeSessions, // S7-UX: page renders this — was `undefined`
      threshold: 10,
      severity: security.failedLogins24h >= 10 ? "high" : security.failedLogins24h >= 3 ? "medium" : "low",
    },
    recentAudit: recentAudit.map((a) => ({
      id: a.id,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      success: a.success,
      actorNameFa: a.actor?.displayNameFa ?? "سیستم",
      at: a.at,
    })),
    moduleStatus: [
      { key: "identity", labelFa: "هویت و دسترسی", status: "live" as const, stage: "۱" },
      { key: "people", labelFa: "دفتر اشخاص و خانوارها", status: "live" as const, stage: "۲" },
      { key: "beneficiaries", labelFa: "همراهان نور و پرونده‌های حمایتی", status: "live" as const, stage: "۲" },
      { key: "donations", labelFa: "خیرین، کمک‌های مالی و کمپین‌ها", status: "live" as const, stage: "۳" },
      { key: "empowerment", labelFa: "توانمندسازی، تولید و فروشگاه", status: "live" as const, stage: "۴" },
      { key: "ledger", labelFa: "دفتر مالی دوبل (مالی عمومی)", status: "live" as const, stage: "۵" },
      { key: "org", labelFa: "سازمان، منابع انسانی و CMS", status: "live" as const, stage: "۶" },
      { key: "reports", labelFa: "گزارش‌های جامع", status: "pending" as const, stage: "۱۰" },
    ],
  };
}
