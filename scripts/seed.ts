/**
 * Stage 1 seed — idempotent (safe to re-run).
 * Inserts: full permission registry (RBAC_MATRIX.md §3 + public §4),
 * 17 internal + 5 public roles (owner STAGE 1 catalog, D-012), departments,
 * the bootstrap Super Admin (env-configurable), and a small demo staff team
 * for role-aware dashboard verification (removable rows, real data).
 * Run: bun scripts/seed.ts
 */
import { PrismaClient } from "@prisma/client";
import { randomUUID, createHash } from "node:crypto";
import { hash, Algorithm } from "@node-rs/argon2";
import { toJalali } from "../src/lib/jalali";

const db = new PrismaClient();

const ARGON_OPTS = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 19456, // 19 MiB (OWASP)
  timeCost: 2,
  parallelism: 1,
};

// ---------------------------------------------------------------------------
// Permission registry (code, family, descriptionEn)
// ---------------------------------------------------------------------------
const PERMISSIONS: Array<[string, string, string]> = [
  // IAM
  ["user.manage", "iam", "Create/update/disable users and manage staff membership lifecycle"],
  ["user.view", "iam", "View user accounts and their roles"],
  ["staff.membership.manage", "iam", "Create/end/suspend organizational memberships"],
  ["role.manage", "iam", "Edit role-permission mappings"],
  ["session.revoke", "iam", "Revoke sessions of other users"],
  ["audit.view", "iam", "Query the audit log"],
  ["audit.export", "iam", "Export audit log extracts"],
  ["system.settings.manage", "config", "Manage system settings"],
  ["featureflag.manage", "config", "Toggle feature flags"],
  ["lookup.manage", "config", "Manage lookup values"],
  // Beneficiaries
  ["beneficiary.view", "beneficiary", "View beneficiary records (scope applies)"],
  ["beneficiary.create", "beneficiary", "Register beneficiaries"],
  ["beneficiary.update", "beneficiary", "Edit beneficiary records (scope applies)"],
  ["beneficiary.archive", "beneficiary", "Archive beneficiary records"],
  ["beneficiary.approve", "beneficiary", "Approve beneficiary intake"],
  ["beneficiary.document.view", "beneficiary", "View beneficiary documents (P3, logged)"],
  ["beneficiary.document.upload", "beneficiary", "Upload beneficiary documents"],
  // Support cases
  ["case.view", "case", "View support cases (scope applies)"],
  ["case.create", "case", "Open support cases"],
  ["case.assign", "case", "Assign social workers to cases"],
  ["case.approve", "case", "Approve cases/assistance (separation of duties applies)"],
  ["case.close", "case", "Close support cases"],
  ["case.export", "case", "Export case data"],
  ["assistance.propose", "case", "Propose assistance for a case"],
  ["assistance.approve", "case", "Approve assistance proposals"],
  // Donations & help requests
  ["donation.view", "donation", "View donations"],
  ["donation.create", "donation", "Record office donations"],
  ["donation.reconcile", "donation", "Reconcile donations with bank/gateway"],
  ["donation.allocation.manage", "donation", "Allocate donations to funds/cases"],
  ["donation.receipt.issue", "donation", "Issue donation receipts"],
  ["donation.export", "donation", "Export donations"],
  ["helprequest.view", "donation", "View help requests (روش‌های کمک)"],
  ["helprequest.manage", "donation", "Triage/fulfill help requests"],
  // Campaigns & sponsorship
  ["campaign.view", "campaign", "View campaigns"],
  ["campaign.create", "campaign", "Create campaigns"],
  ["campaign.update", "campaign", "Edit campaigns"],
  ["campaign.publish", "campaign", "Publish campaigns"],
  ["campaign.close", "campaign", "Close campaigns"],
  ["sponsorship.view", "sponsorship", "View corporate sponsorship agreements"],
  ["sponsorship.manage", "sponsorship", "Manage corporate sponsorship agreements"],
  ["installment.manage", "sponsorship", "Manage sponsorship installments"],
  // Empowerment
  ["program.view", "program", "View empowerment programs"],
  ["program.manage", "program", "Manage empowerment programs"],
  ["enrollment.manage", "program", "Enroll/withdraw beneficiaries in programs"],
  ["outcome.record", "program", "Record program outcomes"],
  // Catalog & producers
  ["product.view", "catalog", "View products"],
  ["product.create", "catalog", "Create products"],
  ["product.update", "catalog", "Edit products"],
  ["product.archive", "catalog", "Archive products"],
  ["product.publish", "catalog", "Publish products to the shop (SoD: not last editor)"],
  ["category.manage", "catalog", "Manage product categories"],
  ["producer.view", "catalog", "View producers"],
  ["producer.manage", "catalog", "Manage producer profiles"],
  // Production & inventory
  ["production.view", "production", "View production batches"],
  ["production.manage", "production", "Plan/execute production batches"],
  ["inventory.view", "inventory", "View stock and movements"],
  ["inventory.receipt", "inventory", "Record stock receipts"],
  ["inventory.issue", "inventory", "Record stock issues"],
  ["inventory.adjust", "inventory", "Record stock adjustments"],
  ["inventory.transfer", "inventory", "Transfer stock between warehouses"],
  ["stocktake.run", "inventory", "Run stocktakes"],
  // Orders & fulfillment
  ["order.view", "order", "View orders"],
  ["order.manage", "order", "Process orders"],
  ["order.cancel", "order", "Cancel orders"],
  ["order.refund.approve", "order", "Approve refunds (two-person rule)"],
  ["shipment.view", "order", "View shipments"],
  ["shipment.manage", "order", "Manage shipments"],
  ["return.manage", "order", "Manage returns"],
  // Finance & accounting
  ["ledger.view", "finance", "View the financial ledger"],
  ["finance.transaction.create", "finance", "Record financial transactions"],
  ["finance.transaction.approve", "finance", "Approve financial transactions (SoD: not creator)"],
  ["expense.create", "finance", "Create expenses (SoD: not own approver)"],
  ["expense.approve", "finance", "Approve expenses"],
  ["expense.pay", "finance", "Pay approved expenses"],
  ["finance.reconciliation.run", "finance", "Run reconciliation batches"],
  ["finance.report.view", "finance", "View financial reports"],
  ["finance.report.export", "finance", "Export financial reports"],
  ["payment.gateway.manage", "finance", "Configure payment gateway"],
  // Reporting & transparency
  ["report.view", "report", "View reports/analytics"],
  ["report.export", "report", "Export reports"],
  ["transparency.publish", "report", "Publish transparency snapshots"],
  // Organization & HR
  ["org.view", "org", "View organizational structure"],
  ["department.manage", "org", "Manage departments"],
  ["employee.view", "org", "View employee records"],
  ["employee.manage", "org", "Manage employee records"],
  ["employment.history.manage", "org", "Manage employment history"],
  // Communication & content
  ["notification.send", "communication", "Send notifications/announcements"],
  ["notification.template.manage", "communication", "Manage notification templates"],
  ["contactmessage.view", "communication", "View contact inbox"],
  ["contactmessage.manage", "communication", "Handle contact messages"],
  ["content.view", "content", "View content pages"],
  ["content.create", "content", "Create content pages"],
  ["content.update", "content", "Edit content pages"],
  ["content.publish", "content", "Publish content pages"],
  ["faq.manage", "content", "Manage FAQ entries"],
  ["media.upload", "content", "Upload media assets"],
  ["review.moderate", "content", "Moderate donor reviews"],
  // Compliance
  ["retention.manage", "compliance", "Manage retention policies"],
  ["datarequest.manage", "compliance", "Handle data-subject requests"],
  // People registry (Stage 2)
  ["person.view", "person", "View people registry profiles (P3 fields gated)"],
  ["person.create", "person", "Register people in the central registry"],
  ["person.update", "person", "Edit people profiles"],
  ["person.merge", "person", "Merge duplicate person records (audited)"],
  ["household.manage", "person", "Manage households and memberships"],
  ["beneficiary.sensitive.view", "beneficiary", "Unmask P3 beneficiary fields (health/family/social) — every access logged"],
  // Support cases (Stage 2 additions)
  ["case.update", "case", "Edit case fields and drive workflow transitions"],
  ["case.assess", "case", "Record social/document/financial assessments"],
  // Donors & fundraising (Stage 3 additions)
  ["donor.view", "donation", "View donor profiles, giving history and interactions"],
  ["donor.update", "donation", "Edit donor profiles, communication preferences and segments"],
  ["donor.segment.manage", "donation", "Create/edit donor segments and memberships"],
  ["donation.refund.propose", "donation", "Propose refunds of verified donations (SoD: not approver)"],
  ["donation.refund.approve", "donation", "Approve/reject refund proposals (SoD: not proposer)"],
  ["recurring.view", "donation", "View recurring donation plans and their charge history"],
  ["recurring.manage", "donation", "Manage recurring plans: pause/resume/cancel/run charges"],
  ["sponsorship.document.manage", "sponsorship", "Upload/manage corporate sponsor documents (private storage)"],
  // Empowerment, commerce & revenue share (Stage 4 additions)
  ["certificate.issue", "program", "Issue program completion certificates"],
  ["revenue_policy.view", "finance", "View producer revenue-share policies"],
  ["revenue_policy.manage", "finance", "Create new revenue-share policy versions"],
  ["producer.entitlement.approve", "finance", "Approve producer earnings (pending → approved/payable)"],
  ["producer.payout.create", "finance", "Create producer payout batches (SoD: not approver)"],
  ["producer.payout.approve", "finance", "Approve/pay producer payout batches (SoD: not creator)"],
  ["store.dashboard.view", "order", "View the store management dashboard"],
  ["producer.own.view", "public", "Producer portal: view own tasks, products, earnings"],
  ["producer.own.task.manage", "public", "Producer portal: update progress and submit own tasks"],
  // Finance & accounting (Stage 5 additions)
  ["finance.account.manage", "finance", "Manage the chart of accounts"],
  ["finance.period.manage", "finance", "Manage accounting periods and closing"],
  ["finance.bank.manage", "finance", "Manage bank accounts and statement imports"],
  ["finance.bank.reconcile", "finance", "Match/ignore bank statement lines (reconciliation)"],
  ["finance.disbursement.create", "finance", "Create support-case disbursements (installments)"],
  ["finance.disbursement.approve", "finance", "Approve support-case disbursements (SoD: not creator)"],
  ["finance.disbursement.pay", "finance", "Execute approved disbursements (records bank reference)"],
  ["finance.transaction.reverse", "finance", "Reverse posted financial transactions (creates mirror)"],
  ["finance.sync.run", "finance", "Run the ledger posting sync (idempotent back-fill)"],
  ["transparency.manage", "report", "Build/validate/review transparency snapshots (publish is separate)"],
  ["audit.finding.manage", "compliance", "Record audit findings (auditor, read-only elsewhere)"],
  ["finance.audit.view", "finance", "Read-only auditor access to the finance console"],
  // Organization & HR (Stage 6 additions)
  ["org.location.manage", "org", "Manage branches/operational locations"],
  ["org.team.manage", "org", "Manage teams inside departments"],
  ["org.position.manage", "org", "Manage job positions"],
  ["org.policy.manage", "org", "Manage organizational policies (versioned)"],
  ["employee.skill.manage", "org", "Manage employee skills"],
  ["employee.training.manage", "org", "Manage trainings and participation"],
  ["employee.document.view", "org", "View employee documents (P3, logged)"],
  ["employee.salary.view", "org", "View salary and sensitive HR data (P3, logged)"],
  // Tasks & workflow (Stage 6)
  ["task.view", "workflow", "View tasks (assignee/department scope applies)"],
  ["task.create", "workflow", "Create tasks"],
  ["task.update", "workflow", "Update tasks (assignees update their own)"],
  ["task.close", "workflow", "Close/cancel tasks"],
  // Calendar (Stage 6)
  ["calendar.view", "calendar", "View the organizational calendar"],
  ["calendar.manage", "calendar", "Create/edit events, appointments and visits"],
  // CMS (Stage 6)
  ["content.review", "content", "Review content pages (draft → in_review → approved)"],
  ["content.archive", "content", "Archive content pages"],
  ["content.banner.manage", "content", "Manage public banners"],
  ["content.media.manage", "content", "Upload/manage media assets"],
  ["content.menu.manage", "content", "Manage public navigation menus"],
  ["content.testimonial.manage", "content", "Moderate testimonials"],
  // Communication (Stage 6)
  ["announcement.manage", "communication", "Manage internal announcements"],
  ["message.history.view", "communication", "View outbound message history and delivery status"],
  // Monitoring & admin (Stage 6)
  ["system.health.view", "monitoring", "View system health, jobs, integrations and backups"],
  ["monitor.job.run", "monitoring", "Trigger background job runners manually"],
  ["backup.record", "monitoring", "Record backup executions"],
  ["admin.dashboard.view", "report", "View the organization-wide admin dashboard"],
  // Public portal capabilities (public family)
  ["account.own.view", "public", "Use own account area"],
  ["donation.own.view", "public", "View own donations and receipts"],
  ["order.own.view", "public", "View own orders and tracking"],
  ["case.own.view", "public", "View own case status (masked)"],
  ["sponsorship.own.view", "public", "View own organization sponsorships"],
  ["helprequest.own.view", "public", "View own help requests"],
  ["review.create", "public", "Submit moderated reviews"],
  ["recurring.own.manage", "public", "Manage own recurring donation"],
];

// ---------------------------------------------------------------------------
// Role catalog — owner STAGE 1 list (D-012)
// ---------------------------------------------------------------------------
const ALL = (codes: string[]) => codes;

const INTERNAL_ROLES: Array<{
  code: string; nameFa: string; descriptionFa: string; permissions: string[];
}> = [
  {
    code: "SUPER_ADMIN", nameFa: "مدیر ارشد سیستم",
    descriptionFa: "مالک پلتفرم؛ مدیریت کاربران، نقش‌ها و تنظیمات — نه اپراتور کسب‌وکار",
    permissions: ALL([
      "person.view", "person.create", "person.update", "person.merge", "household.manage", "case.update", "case.assess", "beneficiary.sensitive.view",
      "user.manage", "user.view", "staff.membership.manage", "role.manage", "session.revoke",
      "audit.view", "system.settings.manage", "featureflag.manage", "lookup.manage",
      "beneficiary.view", "case.view", "donation.view", "donation.export", "campaign.view",
      "sponsorship.view", "program.view", "product.view", "producer.view", "inventory.view",
      "production.view", "order.view", "shipment.view", "ledger.view", "finance.report.view",
      "report.view", "org.view", "employee.view", "content.view", "contactmessage.view",
      "helprequest.view", "payment.gateway.manage", "datarequest.manage",
      "donor.view", "recurring.view",
      "revenue_policy.view", "store.dashboard.view",
      // Stage 5 — owner publication authority over the transparency portal
      "transparency.publish", "finance.audit.view",
      // Stage 6 — configuration owner
      "org.location.manage", "org.team.manage", "org.position.manage", "org.policy.manage",
      "task.view", "task.create", "task.update", "task.close", "calendar.view", "calendar.manage",
      "admin.dashboard.view", "system.health.view", "monitor.job.run", "backup.record",
    ]),
  },
  {
    code: "CEO", nameFa: "مدیرعامل",
    descriptionFa: "بالاترین مرجع کسب‌وکار؛ تأییدهای نهایی و مشاهده سراسری",
    permissions: ALL([
      "person.view", "case.assess", "beneficiary.sensitive.view",
      "user.view", "audit.view", "beneficiary.view", "beneficiary.approve", "beneficiary.archive",
      "case.view", "case.approve", "case.close", "case.export", "assistance.approve",
      "donation.view", "donation.export", "campaign.view", "campaign.create", "campaign.update",
      "campaign.publish", "campaign.close", "sponsorship.view", "sponsorship.manage",
      "program.view", "program.manage", "product.view", "product.publish", "product.archive",
      "producer.view", "producer.manage", "production.view", "inventory.view", "order.view",
      "order.cancel", "order.refund.approve", "shipment.view", "ledger.view",
      "finance.transaction.approve", "expense.approve", "finance.report.view",
      "finance.report.export", "report.view", "report.export", "transparency.publish",
      // Stage 5 — CEO gates
      "finance.period.manage", "finance.transaction.reverse", "finance.audit.view",
      "finance.disbursement.approve", "transparency.manage",
      "org.view", "department.manage", "employee.view", "content.view", "content.publish",
      "contactmessage.view", "helprequest.view", "session.revoke",
      "donor.view", "donation.refund.approve", "recurring.view", "sponsorship.document.manage",
      "producer.entitlement.approve", "producer.payout.approve", "revenue_policy.manage", "revenue_policy.view",
      "store.dashboard.view", "certificate.issue",
      // Stage 6 — CEO gates
      "task.view", "task.create", "task.update", "task.close", "calendar.view", "calendar.manage",
      "admin.dashboard.view", "announcement.manage", "system.health.view",
      "org.policy.manage", "employee.salary.view",
      "content.review", "content.archive", "content.banner.manage", "content.media.manage",
      "content.menu.manage", "content.testimonial.manage",
    ]),
  },
  {
    code: "OPERATIONS_MANAGER", nameFa: "مدیر عملیات",
    descriptionFa: "اداره یک بخش عملیاتی؛ تأییدهای محدود به بخش",
    permissions: ALL([
      "person.view", "person.create", "person.update", "household.manage", "case.update", "case.assess", "beneficiary.sensitive.view",
      "user.view", "beneficiary.view", "beneficiary.create", "beneficiary.update",
      "beneficiary.approve", "beneficiary.archive", "beneficiary.document.view",
      "beneficiary.document.upload", "case.view", "case.create", "case.assign", "case.approve",
      "case.close", "case.export", "assistance.approve", "helprequest.view", "helprequest.manage",
      "donation.view", "campaign.view", "program.view", "program.manage", "enrollment.manage",
      "outcome.record", "order.view", "shipment.view", "contactmessage.view", "content.view",
      "org.view", "employee.view", "expense.create", "finance.report.view", "report.view",
      "certificate.issue",
      "task.view", "task.create", "task.update", "task.close", "calendar.view", "calendar.manage",
    ]),
  },
  {
    code: "FINANCE_MANAGER", nameFa: "مدیر مالی",
    descriptionFa: "مدیریت واحد مالی؛ مغایرت‌گیری، گزارش‌ها، تأیید بازپرداخت",
    permissions: ALL([
      "donation.view", "donation.create", "donation.reconcile", "donation.allocation.manage",
      "donation.receipt.issue", "donation.export", "helprequest.view", "sponsorship.view",
      "sponsorship.manage", "installment.manage", "ledger.view", "finance.transaction.create",
      "expense.create", "expense.pay", "finance.reconciliation.run", "finance.report.view",
      "finance.report.export", "order.view", "order.refund.approve", "report.view", "campaign.view",
      "org.view", "employee.view", "product.view",
      "donor.view", "donor.update", "donor.segment.manage", "donation.refund.propose",
      "donation.refund.approve", "recurring.view", "recurring.manage", "sponsorship.document.manage",
      "producer.entitlement.approve", "producer.payout.create", "revenue_policy.view",
      // Stage 5 — finance console
      "finance.account.manage", "finance.period.manage", "finance.bank.manage", "finance.bank.reconcile",
      "finance.disbursement.create", "finance.disbursement.approve", "finance.disbursement.pay",
      "finance.transaction.reverse", "finance.sync.run", "transparency.manage", "finance.audit.view",
      "finance.transaction.approve",
      "task.view", "task.create", "task.update", "task.close", "calendar.view",
    ]),
  },
  {
    code: "FINANCE_OFFICER", nameFa: "مسئول مالی",
    descriptionFa: "ثبت و وصول وجه، مغایرت‌گیری، صدور رسید",
    permissions: ALL([
      "donation.view", "donation.create", "donation.reconcile", "donation.allocation.manage",
      "donation.receipt.issue", "donation.export", "ledger.view", "finance.transaction.create",
      "expense.create", "expense.pay", "finance.reconciliation.run", "finance.report.view",
      "finance.report.export", "order.view", "report.view", "helprequest.view",
      "donor.view", "donor.update", "donation.refund.propose", "recurring.view",
      // Stage 5 — finance officer
      "finance.bank.manage", "finance.bank.reconcile", "finance.disbursement.create",
      "finance.sync.run", "finance.audit.view", "finance.transaction.approve",
      "finance.disbursement.pay", "finance.transaction.reverse",
      "task.view", "task.create", "task.update", "task.close", "calendar.view",
    ]),
  },
  {
    code: "SOCIAL_WORK_MANAGER", nameFa: "مدیر امور مددکاری",
    descriptionFa: "مدیریت تیم مددکاری؛ تأیید سطح یک پرونده‌ها",
    permissions: ALL([
      "person.view", "person.create", "person.update", "person.merge", "household.manage", "case.update", "case.assess", "beneficiary.sensitive.view",
      "beneficiary.view", "beneficiary.create", "beneficiary.update", "beneficiary.archive",
      "beneficiary.approve", "beneficiary.document.view", "beneficiary.document.upload",
      "case.view", "case.create", "case.assign", "case.approve", "case.close", "case.export",
      "assistance.approve", "helprequest.view", "helprequest.manage", "donation.view",
      "program.view", "program.manage", "enrollment.manage", "outcome.record", "report.view",
      "org.view", "employee.view", "contactmessage.view", "content.view", "campaign.view",
      "certificate.issue",
      "task.view", "task.create", "task.update", "task.close", "calendar.view", "calendar.manage",
    ]),
  },
  {
    code: "SOCIAL_WORKER", nameFa: "مددکار اجتماعی",
    descriptionFa: "کار پرونده؛ پذیرش، ارزیابی و پیشنهاد کمک (همراهان نور)",
    permissions: ALL([
      "person.view", "person.create", "person.update", "household.manage", "case.update", "case.assess", "beneficiary.sensitive.view",
      "beneficiary.view", "beneficiary.create", "beneficiary.update",
      "beneficiary.document.view", "beneficiary.document.upload",
      "case.view", "case.create", "assistance.propose", "helprequest.view", "helprequest.manage",
      "program.view", "enrollment.manage", "outcome.record",
      "task.view", "task.create", "task.update", "calendar.view",
    ]),
  },
  {
    code: "EMPOWERMENT_MANAGER", nameFa: "مدیر توانمندسازی",
    descriptionFa: "برنامه‌های توانمندسازی و اشتغال؛ تولیدکنندگان",
    permissions: ALL([
      "person.view",
      "program.view", "program.manage", "enrollment.manage", "outcome.record", "producer.view",
      "producer.manage", "beneficiary.view", "product.view", "report.view", "org.view",
      "campaign.view", "production.view", "production.manage", "certificate.issue",
      "inventory.view",
      "task.view", "task.create", "task.update", "calendar.view", "calendar.manage",
    ]),
  },
  {
    code: "STORE_MANAGER", nameFa: "مدیر فروشگاه",
    descriptionFa: "فروشگاه، سفارش‌ها، ارسال و مرجوعی",
    permissions: ALL([
      "product.view", "product.create", "product.update", "product.archive", "category.manage",
      "producer.view", "producer.manage", "inventory.view", "inventory.issue", "inventory.adjust",
      "stocktake.run", "production.view", "production.manage", "order.view", "order.manage",
      "order.cancel", "shipment.view", "shipment.manage", "return.manage", "report.view",
      "store.dashboard.view", "revenue_policy.view",
      "task.view", "task.create", "task.update", "calendar.view",
    ]),
  },
  {
    code: "PRODUCT_MANAGER", nameFa: "مدیر محصول",
    descriptionFa: "کاتالوگ محصولات و دسته‌ها (انتشار با تأیید مدیرعامل)",
    permissions: ALL([
      "product.view", "product.create", "product.update", "product.archive", "category.manage",
      "producer.view", "producer.manage", "inventory.view", "order.view", "report.view",
      "revenue_policy.view", "revenue_policy.manage",
    ]),
  },
  {
    code: "INVENTORY_MANAGER", nameFa: "مدیر انبار",
    descriptionFa: "انبار، گردش کالا، انبارگردانی، پشتیبانی تولید",
    permissions: ALL([
      "inventory.view", "inventory.receipt", "inventory.issue", "inventory.adjust",
      "inventory.transfer", "stocktake.run", "production.view", "production.manage",
      "order.view", "shipment.view", "product.view",
    ]),
  },
  {
    code: "ORDER_FULFILLMENT_OFFICER", nameFa: "مسئول انجام سفارش",
    descriptionFa: "آماده‌سازی و ارسال سفارش‌ها، مرجوعی",
    permissions: ALL([
      "order.view", "shipment.view", "shipment.manage", "return.manage", "inventory.view",
    ]),
  },
  {
    code: "HR_MANAGER", nameFa: "مدیر منابع انسانی",
    descriptionFa: "سازمان، کارکنان، عضویت‌های سازمانی",
    permissions: ALL([
      "person.view",
      "user.view", "staff.membership.manage", "org.view", "department.manage", "employee.view",
      "employee.manage", "employment.history.manage", "lookup.manage", "report.view",
      // Stage 6 — full org/HR console
      "org.location.manage", "org.team.manage", "org.position.manage", "org.policy.manage",
      "employee.skill.manage", "employee.training.manage", "employee.document.view", "employee.salary.view",
      "task.view", "task.create", "task.update", "task.close", "calendar.view", "calendar.manage",
    ]),
  },
  {
    code: "COMMUNICATION_MANAGER", nameFa: "مدیر ارتباطات",
    descriptionFa: "روابط عمومی، اطلاعیه‌ها، صندوق تماس، کمپین‌ها",
    permissions: ALL([
      "notification.send", "notification.template.manage", "contactmessage.view",
      "contactmessage.manage", "content.view", "content.create", "content.update", "faq.manage",
      "media.upload", "review.moderate", "campaign.view", "campaign.create", "campaign.update",
      "helprequest.view", "report.view", "user.view",
      "donor.view", "donor.segment.manage",
      // Stage 6 — communication center + full CMS
      "announcement.manage", "message.history.view",
      "content.review", "content.archive", "content.banner.manage", "content.media.manage",
      "content.menu.manage", "content.testimonial.manage", "content.publish",
      "task.view", "task.create", "task.update", "calendar.view", "calendar.manage",
      "admin.dashboard.view",
    ]),
  },
  {
    code: "CONTENT_MANAGER", nameFa: "مدیر محتوا",
    descriptionFa: "صفحات محتوا، پرسش‌های متداول، رسانه‌ها",
    permissions: ALL([
      "content.view", "content.create", "content.update", "faq.manage", "media.upload",
      // Stage 6 — full CMS workflow
      "content.review", "content.archive", "content.banner.manage", "content.media.manage",
      "content.menu.manage", "content.testimonial.manage", "calendar.view",
    ]),
  },
  {
    code: "AUDITOR", nameFa: "بازرس",
    descriptionFa: "دسترسی خواندنی سراسری + سجل حسابرسی؛ بدون هیچ مجوز تغییر",
    permissions: ALL([
      "person.view",
      "audit.view", "audit.export", "report.view", "report.export",
      "user.view", "beneficiary.view", "case.view", "donation.view", "donation.export",
      "campaign.view", "sponsorship.view", "program.view", "product.view", "producer.view",
      "production.view", "inventory.view", "order.view", "shipment.view", "ledger.view",
      "finance.report.view", "org.view", "employee.view", "content.view", "helprequest.view",
      "contactmessage.view", "donor.view", "recurring.view",
      "revenue_policy.view", "store.dashboard.view",
      // Stage 5 — auditor portal (read-only + findings)
      "finance.audit.view", "audit.finding.manage", "finance.report.export",
      // Stage 6 — read-only extensions (still NO mutating permissions)
      "task.view", "calendar.view", "message.history.view", "system.health.view",
      "admin.dashboard.view",
    ]),
  },
  {
    code: "REPORT_VIEWER", nameFa: "مشاهده‌گر گزارش‌ها",
    descriptionFa: "فقط مشاهده گزارش‌ها",
    permissions: ALL(["report.view"]),
  },
];

const PUBLIC_ROLES: Array<{ code: string; nameFa: string; descriptionFa: string; permissions: string[] }> = [
  { code: "DONOR", nameFa: "خیر", descriptionFa: "حساب خیر (شخص حقیقی)", permissions: ["account.own.view", "donation.own.view", "order.own.view", "helprequest.own.view", "review.create", "recurring.own.manage"] },
  { code: "CUSTOMER", nameFa: "مشتری", descriptionFa: "مشتری فروشگاه", permissions: ["account.own.view", "order.own.view", "helprequest.own.view", "review.create"] },
  { code: "BENEFICIARY", nameFa: "همراه نور", descriptionFa: "حساب خودخدمتی همراه نور", permissions: ["account.own.view", "case.own.view", "helprequest.own.view"] },
  { code: "CORPORATE_SPONSOR", nameFa: "حامی سازمانی", descriptionFa: "حساب سازمان حامی", permissions: ["account.own.view", "sponsorship.own.view"] },
  { code: "CORPORATE_REPRESENTATIVE", nameFa: "نماینده حامی سازمانی", descriptionFa: "نماینده شخصِ سازمان حامی", permissions: ["account.own.view", "sponsorship.own.view"] },
  { code: "PRODUCER", nameFa: "تولیدگر همراه", descriptionFa: "پرتال تولیدگر — فقط سوابق خودش", permissions: ["account.own.view", "producer.own.view", "producer.own.task.manage", "order.own.view"] },
];

const DEPARTMENTS: Array<[string, string]> = [
  ["WELFARE", "معاونت حمایت و مددکاری"],
  ["FINANCE", "معاونت مالی"],
  ["STORE", "فروشگاه و فروش"],
  ["INVENTORY", "انبار و لجستیک"],
  ["EMPOWERMENT", "توانمندسازی و اشتغال"],
  ["PR", "روابط عمومی و ارتباطات"],
  ["HR", "منابع انسانی"],
  ["IT", "فناوری اطلاعات"],
];

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

async function main() {
  console.log("== Stage 1 seed: start ==");
  const now = new Date();

  // 1. Permissions
  for (const [code, family, descriptionEn] of PERMISSIONS) {
    await db.permission.upsert({
      where: { code },
      create: { code, family, descriptionEn },
      update: { family, descriptionEn },
    });
  }
  const permIds = new Map(
    (await db.permission.findMany()).map((p) => [p.code, p.id]),
  );
  console.log(`permissions: ${permIds.size}`);

  // 2. Roles + mappings
  const roleIds = new Map<string, string>();
  for (const role of [...INTERNAL_ROLES, ...PUBLIC_ROLES]) {
    const portal = INTERNAL_ROLES.includes(role as never) ? "office" : "public";
    const r = await db.role.upsert({
      where: { code: role.code },
      create: { code: role.code, nameFa: role.nameFa, descriptionFa: role.descriptionFa, portal, isSystem: true },
      update: { nameFa: role.nameFa, descriptionFa: role.descriptionFa, portal },
    });
    roleIds.set(role.code, r.id);
    // Sync mapping set (idempotent, adds missing, removes stale)
    const existing = await db.rolePermission.findMany({ where: { roleId: r.id } });
    const existingSet = new Set(existing.map((x) => x.permissionId));
    const wanted = role.permissions.map((c) => permIds.get(c)!).filter(Boolean);
    const wantedSet = new Set(wanted);
    for (const pid of wanted) {
      if (!existingSet.has(pid)) await db.rolePermission.create({ data: { roleId: r.id, permissionId: pid } });
    }
    for (const row of existing) {
      if (!wantedSet.has(row.permissionId)) await db.rolePermission.delete({ where: { roleId_permissionId: { roleId: r.id, permissionId: row.permissionId } } });
    }
  }
  console.log(`roles: ${roleIds.size}`);

  // 3. Departments
  const deptIds = new Map<string, string>();
  for (const [code, nameFa] of DEPARTMENTS) {
    const d = await db.department.upsert({ where: { code }, create: { code, nameFa }, update: { nameFa } });
    deptIds.set(code, d.id);
  }
  console.log(`departments: ${deptIds.size}`);

  // 4. Bootstrap Super Admin (idempotent)
  const bootEmail = process.env.NEC_BOOTSTRAP_ADMIN_EMAIL || "admin@noorehsan.local";
  const bootPassword = process.env.NEC_BOOTSTRAP_ADMIN_PASSWORD || "NecAdmin!2026x";
  let admin = await db.user.findUnique({ where: { email: bootEmail } });
  if (!admin) {
    const person = await db.person.create({
      data: { firstName: "مدیر", lastName: "سیستم", dedupKey: `boot:${randomUUID()}` },
    });
    admin = await db.user.create({
      data: {
        personId: person.id,
        email: bootEmail,
        displayNameFa: "مدیر ارشد سیستم",
        status: "active",
      },
    });
    await db.credential.create({
      data: { userId: admin.id, passwordHash: await hash(bootPassword, ARGON_OPTS) },
    });
    await db.staffMembership.create({
      data: { userId: admin.id, employeeNo: "EMP-0001", departmentId: deptIds.get("IT")!, status: "active" },
    });
    await db.userRole.create({
      data: { userId: admin.id, roleId: roleIds.get("SUPER_ADMIN")!, scopeType: "global" },
    });
    await db.notification.create({
      data: {
        userId: admin.id,
        titleFa: "به پنل سازمانی خوش آمدید",
        bodyFa: "زیرساخت هویت و دسترسی نصب شد. کارکنان را از بخش «کاربران» دعوت کنید.",
        link: "/office/users",
      },
    });
    console.log(`bootstrap admin created: ${bootEmail}`);
  } else {
    console.log("bootstrap admin exists (skipped)");
  }

  // 5. Demo staff team (real DB rows for dashboard/role verification; documented, removable)
  const demoTeam: Array<{
    email: string; password: string; nameFa: string; role: string; dept: string; empNo: string;
  }> = [
    { email: "ceo@noorehsan.local", password: "NecCeo!2026x", nameFa: "سارا محمدی", role: "CEO", dept: "IT", empNo: "EMP-0002" },
    { email: "finance@noorehsan.local", password: "NecFin!2026x", nameFa: "رضا کریمی", role: "FINANCE_MANAGER", dept: "FINANCE", empNo: "EMP-0003" },
    { email: "socialwork@noorehsan.local", password: "NecSw!2026x", nameFa: "مریم احمدی", role: "SOCIAL_WORK_MANAGER", dept: "WELFARE", empNo: "EMP-0004" },
    { email: "store@noorehsan.local", password: "NecStore!2026x", nameFa: "علی رضایی", role: "STORE_MANAGER", dept: "STORE", empNo: "EMP-0005" },
    { email: "auditor@noorehsan.local", password: "NecAudit!2026x", nameFa: "حسین توکلی", role: "AUDITOR", dept: "IT", empNo: "EMP-0006" },
    { email: "worker@noorehsan.local", password: "NecWorker!2026x", nameFa: "زهرا نوری", role: "SOCIAL_WORKER", dept: "WELFARE", empNo: "EMP-0007" },
    { email: "comm@noorehsan.local", password: "NecComm!2026x", nameFa: "نگار سلیمی", role: "COMMUNICATION_MANAGER", dept: "PR", empNo: "EMP-0008" },
    { email: "inventory@noorehsan.local", password: "NecInv!2026x", nameFa: "کریم صادری", role: "INVENTORY_MANAGER", dept: "INVENTORY", empNo: "EMP-0009" },
    { email: "empower@noorehsan.local", password: "NecEmpower!2026x", nameFa: "هانیه توحیدی", role: "EMPOWERMENT_MANAGER", dept: "EMPOWERMENT", empNo: "EMP-0010" },
    { email: "officer@noorehsan.local", password: "NecOfficer!2026x", nameFa: "سعید قاسمی", role: "FINANCE_OFFICER", dept: "FINANCE", empNo: "EMP-0011" },
    { email: "hr@noorehsan.local", password: "NecHr!2026x", nameFa: "لیلا مرتضایی", role: "HR_MANAGER", dept: "HR", empNo: "EMP-0012" },
    { email: "content@noorehsan.local", password: "NecContent!2026x", nameFa: "شیما رستمی", role: "CONTENT_MANAGER", dept: "PR", empNo: "EMP-0013" },
  ];
  for (const member of demoTeam) {
    const exists = await db.user.findUnique({ where: { email: member.email } });
    if (exists) continue;
    const person = await db.person.create({
      data: { firstName: member.nameFa.split(" ")[0]!, lastName: member.nameFa.split(" ")[1] || "", dedupKey: `demo:${randomUUID()}` },
    });
    const u = await db.user.create({
      data: { personId: person.id, email: member.email, displayNameFa: member.nameFa, status: "active" },
    });
    await db.credential.create({ data: { userId: u.id, passwordHash: await hash(member.password, ARGON_OPTS) } });
    await db.staffMembership.create({
      data: { userId: u.id, employeeNo: member.empNo, departmentId: deptIds.get(member.dept)!, status: "active" },
    });
    await db.userRole.create({ data: { userId: u.id, roleId: roleIds.get(member.role)!, scopeType: "global" } });
  }
  console.log(`demo team ensured (${demoTeam.length} accounts)`);

  // 6. A demo public donor for portal testing
  const donorEmail = "donor@noorehsan.local";
  if (!(await db.user.findUnique({ where: { email: donorEmail } }))) {
    const person = await db.person.create({
      data: { firstName: "محسن", lastName: "صادقی", dedupKey: `demo:${randomUUID()}` },
    });
    const u = await db.user.create({
      data: { personId: person.id, email: donorEmail, displayNameFa: "محسن صادقی", status: "active", phone: "09120000000" },
    });
    await db.credential.create({ data: { userId: u.id, passwordHash: await hash("NecDonor!2026x", ARGON_OPTS) } });
    await db.userRole.create({ data: { userId: u.id, roleId: roleIds.get("DONOR")!, scopeType: "global" } });
    console.log("demo donor created: donor@noorehsan.local");
  }

  // 7. Lookup values (configurable categories & vocabularies — Stage 2)
  const LOOKUPS: Array<[string, string, string, number]> = [
    // family, code, labelFa, sortOrder
    ["case_category", "medical", "درمان و سلامت", 1],
    ["case_category", "housing", "مسکن", 2],
    ["case_category", "education", "آموزش", 3],
    ["case_category", "livelihood", "امرار معاش", 4],
    ["case_category", "essential", "نیازهای ضروری زندگی", 5],
    ["case_category", "employment", "اشتغال", 6],
    ["case_category", "equipment", "تجهیزات و ابزار", 7],
    ["case_category", "emergency", "کمک اضطراری", 8],
    ["case_category", "other", "سایر", 9],
    ["household_relation", "head", "سرپرست", 1],
    ["household_relation", "spouse", "همسر", 2],
    ["household_relation", "child", "فرزند", 3],
    ["household_relation", "parent", "والد", 4],
    ["household_relation", "guardian", "سرپرست قانونی", 5],
    ["household_relation", "dependent", "متکی", 6],
    ["household_relation", "sibling", "خواهر/برادر", 7],
    ["household_relation", "other", "سایر", 8],
    ["person_relation_kind", "donor", "خیر", 1],
    ["person_relation_kind", "customer", "مشتری", 2],
    ["person_relation_kind", "beneficiary", "همراه نور", 3],
    ["person_relation_kind", "employee", "کارمند", 4],
    ["person_relation_kind", "volunteer", "داوطلب", 5],
    ["person_relation_kind", "corporate_representative", "نماینده حامی سازمانی", 6],
    ["person_relation_kind", "other", "سایر", 7],
    ["preferred_channel", "sms", "پیامک", 1],
    ["preferred_channel", "call", "تماس تلفنی", 2],
    ["preferred_channel", "email", "ایمیل", 3],
    ["preferred_channel", "in_person", "حضوری", 4],
    ["preferred_channel", "none", "بدون ترجیح", 5],
    ["registration_source", "public_portal", "پرتال عمومی", 1],
    ["registration_source", "office", "دفتر خیریه", 2],
    ["registration_source", "walk_in", "مراجعه حضوری", 3],
    ["registration_source", "campaign", "کمپین", 4],
    ["registration_source", "referral", "معرفی", 5],
    ["registration_source", "other", "سایر", 6],
    ["housing_status", "owned", "ملکی", 1],
    ["housing_status", "rented", "استیجاری", 2],
    ["housing_status", "family", "در منزل اقوام", 3],
    ["housing_status", "temporary", "موقت", 4],
    ["housing_status", "homeless", "بی‌خانمان", 5],
    ["housing_status", "other", "سایر", 6],
    ["education_level", "illiterate", "بی‌سواد", 1],
    ["education_level", "primary", "ابتدایی", 2],
    ["education_level", "middle", "متوسطه اول", 3],
    ["education_level", "high_school", "متوسطه دوم", 4],
    ["education_level", "diploma", "دیپلم", 5],
    ["education_level", "university", "دانشگاهی", 6],
    ["education_level", "other", "سایر", 7],
    ["employment_status", "unemployed", "بیکار", 1],
    ["employment_status", "employed", "شاغل", 2],
    ["employment_status", "part_time", "نیمه‌وقت", 3],
    ["employment_status", "self_employed", "آزاد", 4],
    ["employment_status", "retired", "بازنشسته", 5],
    ["employment_status", "student", "دانش‌آموز/دانشجو", 6],
    ["employment_status", "incapable", "ناتوان از کار", 7],
    ["employment_status", "other", "سایر", 8],
    ["consent_kind", "privacy_policy", "سیاست حریم خصوصی", 1],
    ["consent_kind", "data_processing", "پردازش داده‌های شخصی", 2],
    ["consent_kind", "marketing", "اطلاع‌رسانی تبلیغاتی", 3],
    ["consent_kind", "photography", "تصویربرداری و انتشار", 4],
    ["consent_kind", "other", "سایر", 5],
    // Stage 3 — donations & sponsorship vocabularies
    ["donation_channel", "online_gateway", "درگاه پرداخت اینترنتی", 1],
    ["donation_channel", "bank_transfer", "کارت به کارت / حواله بانکی", 2],
    ["donation_channel", "pos", "کارت‌خوان (حضوری)", 3],
    ["donation_channel", "cash", "نقدی (صندوق)", 4],
    ["donation_channel", "in_kind", "کمال غیرنقدی", 5],
    ["donation_channel", "recurring_auto", "کمک مستمر (دربانکی)", 6],
    ["donation_channel", "other", "سایر", 7],
    ["sponsor_document_kind", "contract", "قرارداد", 1],
    ["sponsor_document_kind", "license", "مجوز رسمی", 2],
    ["sponsor_document_kind", "report", "گزارش پیشرفت", 3],
    ["sponsor_document_kind", "receipt", "رسید پرداخت", 4],
    ["sponsor_document_kind", "other", "سایر", 5],
    // Stage 4 — empowerment & commerce vocabularies
    ["program_category", "vocational_training", "آموزش حرفه‌ای", 1],
    ["program_category", "handicrafts", "صنایع دستی", 2],
    ["program_category", "home_production", "تولید خانگی", 3],
    ["program_category", "employment", "اشتغال", 4],
    ["program_category", "entrepreneurship", "کارآفرینی", 5],
    ["program_category", "equipment_support", "حمایت تجهیزی", 6],
    ["program_category", "business_development", "توسعه کسب‌وکار", 7],
    ["unit_of_measure", "piece", "عدد", 1],
    ["unit_of_measure", "kilogram", "کیلوگرم", 2],
    ["unit_of_measure", "liter", "لیتر", 3],
    ["unit_of_measure", "package", "بسته", 4],
    ["unit_of_measure", "meter", "متر", 5],
    ["unit_of_measure", "box", "جعبه", 6],
  ];
  for (const [family, code, labelFa, sortOrder] of LOOKUPS) {
    await db.lookupValue.upsert({
      where: { family_code: { family, code } },
      create: { family, code, labelFa, sortOrder },
      update: { labelFa, sortOrder },
    });
  }
  console.log(`lookup values: ${LOOKUPS.length}`);

  // 8. System settings (configurable duplicate rules + approval threshold — Stage 2)
  const settings: Array<[string, unknown, string]> = [
    [
      "people.duplicate_rules",
      {
        threshold: 0.75,
        rules: [
          { field: "nationalId", method: "exact", weight: 1.0, enabled: true },
          { field: "phone", method: "exact", weight: 0.7, enabled: true },
          { field: "email", method: "exact", weight: 0.7, enabled: true },
          { field: "fullName", method: "fuzzy", weight: 0.6, enabled: true },
        ],
      },
      "People duplicate-detection matching rules (weights sum-bounded)",
    ],
    ["cases.approval_threshold_toman", 20_000_000, "Estimated cost above which CEO (L2) approval is required"],
    ["cases.default_priority", "medium", "Default case priority"],
    // Stage 3 — fundraising configuration
    ["donations.sandbox_gateway_enabled", true, "Sandbox gateway «بانک آینده‌نگر» adapter enabled (no real money, D-018)"],
    ["recurring.max_failures", 3, "Consecutive failed charges before a plan is paused automatically"],
    ["recurring.retry_days", 3, "Days to wait before retrying a failed recurring charge"],
    ["campaigns.milestone_percents", [50, 80, 100], "Campaign progress milestones that notify the owner"],
    ["donations.public_attribution", true, "Show donor names on public supporter lists (individual opt-out respected)"],
    // Stage 4 — commerce & inventory configuration
    ["shop.return_window_days", 7, "Days after payment during which returns are accepted (earnings become payable after it)"],
    ["inventory.allow_negative_stock", false, "Explicitly authorized negative stock — keep false in production (D-023)"],
    ["producers.portal_enabled", true, "Global switch for the producer self-service portal (owner STAGE 4 §11)"],
    ["shop.reservation_ttl_minutes", 15, "Checkout stock reservation TTL (aligned with the payment window)"],
  ];
  for (const [key, value, description] of settings) {
    await db.systemSetting.upsert({
      where: { key },
      create: { key, valueJson: JSON.stringify(value), description },
      update: {},
    });
  }
  console.log(`system settings: ${settings.length}`);

  // 9. Demo beneficiaries + household (Stage 2 verification data; documented, removable)
  const demoBeneficiaries: Array<{
    firstName: string; lastName: string; phone: string; status: string;
    employment: string; income: number; housing: string; health: string; social: string;
  }> = [
    { firstName: "فاطمه", lastName: "حسینی", phone: "09351111111", status: "active", employment: "unemployed", income: 0, housing: "rented", health: "بیماری مزمن — تحت درمان", social: "سرپرست خانوار سه‌نفره" },
    { firstName: "احمد", lastName: "مرادی", phone: "09352222222", status: "under_assessment", employment: "part_time", income: 4_000_000, housing: "family", health: "", social: "خارج از شهر سکونت دارد" },
    { firstName: "زینب", lastName: "کاظمی", phone: "09353333333", status: "approved", employment: "incapable", income: 0, housing: "temporary", health: "", social: "" },
  ];
  for (const [i, b] of demoBeneficiaries.entries()) {
    const existingPerson = await db.person.findUnique({ where: { phone: b.phone } });
    if (existingPerson) continue;
    const person = await db.person.create({
      data: {
        firstName: b.firstName, lastName: b.lastName, phone: b.phone,
        preferredChannel: "call", verificationStatus: i === 0 ? "verified" : "unverified",
        registrationSource: "office", address: "تهران",
        dedupKey: `demo-beneficiary:${randomUUID()}`,
        relations: { create: [{ kind: "beneficiary" }] },
        consents: { create: [{ kind: "data_processing", granted: true, recordedById: admin!.id }] },
      },
    });
    await db.beneficiary.create({
      data: {
        personId: person.id,
        beneficiaryCode: `BEN-9000${i + 1}`,
        status: b.status,
        employmentStatus: b.employment,
        monthlyIncomeToman: b.income,
        housingStatus: b.housing,
        healthStatus: b.health || null,
        socialCircumstances: b.social || null,
      },
    });
    await db.beneficiaryStatusHistory.create({
      data: { beneficiaryId: (await db.beneficiary.findUnique({ where: { personId: person.id } }))!.id, fromStatus: "", toStatus: "registered", reason: "seed", actorId: admin!.id },
    });
  }
  // Household for the first beneficiary + a linked portal account for her
  const fatemeh = await db.person.findUnique({ where: { phone: "09351111111" } });
  if (fatemeh) {
    const ben = await db.beneficiary.findUnique({ where: { personId: fatemeh.id } });
    const householdExists = await db.household.findFirst({ where: { headPersonId: fatemeh.id } });
    if (ben && !householdExists) {
      const h = await db.household.create({
        data: { nameFa: "خانواده حسینی", address: "تهران", headPersonId: fatemeh.id },
      });
      await db.householdMember.create({ data: { householdId: h.id, personId: fatemeh.id, relation: "head", isHead: true } });
      await db.beneficiary.update({ where: { id: ben.id }, data: { householdId: h.id } });
    }
    if (!(await db.user.findUnique({ where: { phone: fatemeh.phone! } }))) {
      const u = await db.user.create({
        data: { personId: fatemeh.id, phone: fatemeh.phone, displayNameFa: `${fatemeh.firstName} ${fatemeh.lastName}`, status: "active" },
      });
      await db.credential.create({ data: { userId: u.id, passwordHash: await hash("NecBenef!2026x", ARGON_OPTS) } });
      await db.userRole.create({ data: { userId: u.id, roleId: roleIds.get("BENEFICIARY")!, scopeType: "global" } });
      await db.notification.create({
        data: { userId: u.id, titleFa: "پرتال همراه نور فعال شد", bodyFa: "می‌توانید وضعیت پرونده و مدارک خود را از بخش «همراه نور» پیگیری کنید.", link: "/account/beneficiary" },
      });
    }
  }
  console.log("demo beneficiaries ensured (3)");

  // 10. Stage 3 demo fundraising data (real rows, documented, removable).
  //     Codes use the 9-series so the live generators (max+1) continue after them.
  const jyNow = toJalali(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate())[0];
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
  const daysAhead = (n: number) => new Date(now.getTime() + n * 86_400_000);

  async function ensureDonorProfile(firstName: string, lastName: string, phone: string, isAnonymous: boolean): Promise<string> {
    let person = await db.person.findUnique({ where: { phone } });
    if (!person) {
      person = await db.person.create({
        data: {
          firstName, lastName, phone,
          preferredChannel: "sms", verificationStatus: "verified", registrationSource: "campaign",
          dedupKey: `demo-donor:${randomUUID()}`,
          relations: { create: [{ kind: "donor" }] },
          consents: { create: [{ kind: "data_processing", granted: true, recordedById: admin!.id }] },
        },
      });
    }
    const existing = await db.donorProfile.findUnique({ where: { personId: person.id } });
    if (existing) return existing.id;
    const count = await db.donorProfile.count();
    const dp = await db.donorProfile.create({
      data: {
        personId: person.id,
        donorCode: `DON-${String(90001 + count).padStart(5, "0")}`,
        isAnonymousPublic: isAnonymous,
        communicationPrefsJson: JSON.stringify({ channels: ["sms", "email"] }),
      },
    });
    return dp.id;
  }

  const donor1 = await ensureDonorProfile("محسن", "صادقی", "09120000000", false); // portal account exists from §6
  const donor2 = await ensureDonorProfile("لیلا", "اکبری", "09122220000", false);
  const donor3 = await ensureDonorProfile("خیر", "ناشناس (نمونه)", "09123330000", true);
  console.log("demo donor profiles ensured (3)");

  const seg = await db.donorSegment.upsert({
    where: { nameFa: "حامیان ثابت (نمونه)" },
    create: { nameFa: "حامیان ثابت (نمونه)", description: "خیرین با کمک مستمر یا بیش از دو پرداخت", createdById: admin!.id },
    update: {},
  });
  for (const d of [donor1, donor2]) {
    await db.donorSegmentMember.upsert({
      where: { segmentId_donorProfileId: { segmentId: seg.id, donorProfileId: d } },
      create: { segmentId: seg.id, donorProfileId: d, addedById: admin!.id },
      update: {},
    });
  }

  const commUser = await db.user.findUnique({ where: { email: "comm@noorehsan.local" } });
  const campOwner = commUser?.id ?? admin!.id;
  const campaignActive = await db.campaign.findUnique({ where: { campaignNo: `CAMP-${jyNow}-901` } });
  const campaignId = campaignActive?.id ?? (
    await db.campaign.create({
      data: {
        campaignNo: `CAMP-${jyNow}-901`,
        titleFa: "کمپین درمان همراهان نور",
        descriptionFa: "تأمین هزینه درمان و داروی خانوارهای تحت حمایت — هر کمک، امید یک خانواده است.",
        coverImagePath: "/images/rose.png",
        goalAmountToman: 500_000_000,
        startAt: daysAgo(30),
        endAt: daysAhead(60),
        status: "active",
        visibility: "public",
        targetAudience: "عموم خیرین",
        donationOptionsJson: JSON.stringify([500_000, 1_000_000, 2_000_000, 5_000_000]),
        termsFa: "مبالغ جمع‌شده صرف هزینه‌های درمان خانوارهای مصوب کمیته حمایتی می‌شود.",
        ownerUserId: campOwner,
        approvedAt: daysAgo(31),
        publishedAt: daysAgo(30),
        createdById: admin!.id,
      },
    })
  ).id;
  // approval bookkeeping for the demo campaign (CEO approves, comm owns — SoD-safe)
  if (!campaignActive) {
    const ceoUser = await db.user.findUnique({ where: { email: "ceo@noorehsan.local" } });
    if (ceoUser) await db.campaign.update({ where: { id: campaignId }, data: { approvedByUserId: ceoUser.id } });
  }

  const campaignDraft = await db.campaign.findUnique({ where: { campaignNo: `CAMP-${jyNow}-902` } });
  if (!campaignDraft) {
    await db.campaign.create({
      data: {
        campaignNo: `CAMP-${jyNow}-902`,
        titleFa: "کمپین جهیزیه عروس‌های نور (پیش‌نویس)",
        descriptionFa: "کمک به تهیه جهیزیه دختران تحت حمایت واجد شرایط — در حال تدوین محتوا.",
        goalAmountToman: 300_000_000,
        startAt: daysAhead(20),
        endAt: daysAhead(110),
        status: "draft",
        visibility: "public",
        ownerUserId: campOwner,
        createdById: admin!.id,
      },
    });
  }
  console.log("demo campaigns ensured (2)");

  // Demo verified donations + transactions + receipts + allocations
  const gatewayDonations: Array<{
    no: string; donorProfileId: string; amount: number; campaign: boolean; anonymous: boolean; daysAgo: number;
  }> = [
    { no: `DN-${jyNow}-90001`, donorProfileId: donor1, amount: 5_000_000, campaign: true, anonymous: false, daysAgo: 25 },
    { no: `DN-${jyNow}-90002`, donorProfileId: donor2, amount: 2_000_000, campaign: true, anonymous: false, daysAgo: 20 },
    { no: `DN-${jyNow}-90003`, donorProfileId: donor3, amount: 1_000_000, campaign: true, anonymous: true, daysAgo: 15 },
    { no: `DN-${jyNow}-90004`, donorProfileId: donor1, amount: 3_000_000, campaign: false, anonymous: false, daysAgo: 10 },
    { no: `DN-${jyNow}-90005`, donorProfileId: donor2, amount: 10_000_000, campaign: false, anonymous: false, daysAgo: 5 },
  ];
  let receiptSeq = 90001;
  for (const d of gatewayDonations) {
    const exists = await db.donation.findUnique({ where: { donationNo: d.no } });
    if (exists) continue;
    const donatedAt = daysAgo(d.daysAgo);
    const donation = await db.donation.create({
      data: {
        donationNo: d.no,
        donorProfileId: d.donorProfileId,
        type: d.campaign ? "campaign" : "general",
        restriction: d.campaign ? "campaign" : "unrestricted",
        campaignId: d.campaign ? campaignId : null,
        isMonetary: true,
        amountToman: d.amount,
        channel: "online_gateway",
        isAnonymous: d.anonymous,
        status: "verified",
        gatewayName: "nec_sandbox",
        donatedAt,
        verifiedAt: donatedAt,
      },
    });
    const person = (await db.donorProfile.findUnique({ where: { id: d.donorProfileId } }))!.personId;
    const p = await db.person.findUnique({ where: { id: person } });
    await db.donationReceipt.create({
      data: {
        receiptNo: `RC-${jyNow}-${String(receiptSeq++).padStart(5, "0")}`,
        donationId: donation.id,
        amountToman: d.amount,
        donorLabelFa: d.anonymous ? "خیر ناشناس" : `${p!.firstName} ${p!.lastName}`,
        issuedAt: donatedAt,
      },
    });
    await db.paymentTransaction.create({
      data: {
        donationId: donation.id,
        gateway: "nec_sandbox",
        authority: `sbx-${randomUUID()}`,
        idempotencyKey: `seed-${d.no}`,
        amountToman: d.amount,
        status: "success",
        referenceNo: `SBX${String(d.daysAgo)}${String(90000 + receiptSeq)}`,
        initiatedAt: donatedAt,
        expiresAt: new Date(donatedAt.getTime() + 15 * 60_000),
        completedAt: donatedAt,
        verifiedAt: donatedAt,
      },
    });
    if (d.campaign) {
      await db.donationAllocation.create({
        data: { donationId: donation.id, kind: "allocation", targetType: "campaign", campaignId, amountToman: d.amount, note: "تخصیص خودکار کمپین (seed)" },
      });
    }
  }
  // A manually allocated unrestricted gift + an office bank-transfer gift + in-kind
  if (!(await db.donation.findUnique({ where: { donationNo: `DN-${jyNow}-90006` } }))) {
    const dn6 = await db.donation.create({
      data: {
        donationNo: `DN-${jyNow}-90006`, donorProfileId: donor1, type: "general", restriction: "unrestricted",
        isMonetary: true, amountToman: 8_000_000, channel: "bank_transfer", status: "verified",
        donatedAt: daysAgo(8), verifiedAt: daysAgo(8), verifiedById: admin!.id, createdById: admin!.id,
        note: "واریز به حساب خیریه — شماره پیگیری ۱۲۳۴۵۶",
      },
    });
    await db.donationReceipt.create({
      data: { receiptNo: `RC-${jyNow}-${String(receiptSeq++).padStart(5, "0")}`, donationId: dn6.id, amountToman: 8_000_000, donorLabelFa: "محسن صادقی", issuedAt: daysAgo(8), issuedById: admin!.id },
    });
    await db.donationAllocation.create({
      data: { donationId: dn6.id, kind: "allocation", targetType: "campaign", campaignId, amountToman: 5_000_000, createdById: admin!.id, note: "سهم کمپین درمان (seed)" },
    });
  }
  if (!(await db.donation.findUnique({ where: { donationNo: `DN-${jyNow}-90007` } }))) {
    await db.donation.create({
      data: {
        donationNo: `DN-${jyNow}-90007`, donorProfileId: donor2, type: "in_kind", restriction: "unrestricted",
        isMonetary: false, amountToman: 0, inKindDescription: "۵ بسته مواد غذایی", inKindValueToman: 4_500_000,
        channel: "in_kind", status: "verified", donatedAt: daysAgo(6), verifiedAt: daysAgo(6), verifiedById: admin!.id, createdById: admin!.id,
      },
    });
  }
  if (!(await db.donation.findUnique({ where: { donationNo: `DN-${jyNow}-90008` } }))) {
    const dn8 = await db.donation.create({
      data: {
        donationNo: `DN-${jyNow}-90008`, donorProfileId: donor3, type: "general", restriction: "unrestricted",
        isMonetary: true, amountToman: 700_000, channel: "online_gateway", status: "failed", gatewayName: "nec_sandbox",
        donatedAt: daysAgo(3),
      },
    });
    await db.paymentTransaction.create({
      data: {
        donationId: dn8.id, gateway: "nec_sandbox", authority: `sbx-${randomUUID()}`,
        idempotencyKey: `seed-${dn8.donationNo}`, amountToman: 700_000, status: "failed",
        failureReason: "user_abandoned", initiatedAt: daysAgo(3),
        expiresAt: new Date(daysAgo(3).getTime() + 15 * 60_000), completedAt: daysAgo(3),
      },
    });
  }
  console.log("demo donations ensured (8)");

  // Recurring plan for donor 1
  if (!(await db.recurringDonationPlan.findUnique({ where: { planNo: `RDP-${jyNow}-9001` } }))) {
    const donor1Profile = await db.donorProfile.findUnique({ where: { id: donor1 } });
    const donor1User = await db.user.findUnique({ where: { phone: "09120000000" } });
    await db.recurringDonationPlan.create({
      data: {
        planNo: `RDP-${jyNow}-9001`, donorProfileId: donor1, userId: donor1User?.id ?? admin!.id,
        amountToman: 500_000, frequency: "monthly", dayOfMonth: 15, restriction: "unrestricted",
        status: "active", startOn: daysAgo(60), nextChargeAt: daysAhead(12),
        providerRef: `sbx-mandate-${randomUUID().slice(0, 8)}`,
      },
    });
  }
  console.log("demo recurring plan ensured (1)");

  // Corporate sponsor + representative portal account + contract + installments
  let sponsor = await db.corporateSponsor.findUnique({ where: { sponsorCode: "SPO-9001" } });
  if (!sponsor) {
    sponsor = await db.corporateSponsor.create({
      data: {
        sponsorCode: "SPO-9001", nameFa: "شرکت پارس‌آینده (نمونه)", nameEn: "Pars Ayandeh Co. (Demo)",
        legalType: "شرکت سهامی خاص", registrationNo: "1099001234", economicCode: "411234567890",
        legalNationalId: "14003567890", website: "https://pars-ayandeh.example", phone: "02188776655",
        email: "csr@pars-ayandeh.example", address: "تهران، ونک",
        notes: "حامی سازمانی برنامه درمان — قرارداد سالانه", createdById: admin!.id,
      },
    });
  }
  const repPhone = "09124440000";
  let repPerson = await db.person.findUnique({ where: { phone: repPhone } });
  if (!repPerson) {
    repPerson = await db.person.create({
      data: {
        firstName: "فرهاد", lastName: "قاسمی", phone: repPhone, email: "rep@noorehsan.local",
        preferredChannel: "email", verificationStatus: "verified", registrationSource: "office",
        dedupKey: `demo-rep:${randomUUID()}`,
        relations: { create: [{ kind: "corporate_representative" }] },
      },
    });
  }
  let repUser = await db.user.findUnique({ where: { email: "rep@noorehsan.local" } });
  if (!repUser) {
    repUser = await db.user.create({
      data: { personId: repPerson.id, email: "rep@noorehsan.local", phone: repPhone, displayNameFa: "فرهاد قاسمی", status: "active" },
    });
    await db.credential.create({ data: { userId: repUser.id, passwordHash: await hash("NecSponsor!2026x", ARGON_OPTS) } });
    await db.userRole.create({
      data: { userId: repUser.id, roleId: roleIds.get("CORPORATE_SPONSOR")!, scopeType: "sponsor", scopeId: sponsor.id },
    });
  }
  await db.sponsorRepresentative.upsert({
    where: { sponsorId_personId: { sponsorId: sponsor.id, personId: repPerson.id } },
    create: { sponsorId: sponsor.id, personId: repPerson.id, userId: repUser.id, titleFa: "مدیر روابط عمومی", isPrimary: true, invitedAt: daysAgo(40) },
    update: { userId: repUser.id },
  });
  const contract = await db.sponsorContract.findUnique({ where: { contractNo: `CTR-${jyNow}-9001` } });
  const contractId = contract?.id ?? (
    await db.sponsorContract.create({
      data: {
        contractNo: `CTR-${jyNow}-9001`, sponsorId: sponsor.id,
        titleFa: "قرارداد حمایتی برنامه درمان ۱۴۰۵", description: "پرداخت ماهانه ۱۵۰ میلیون تومان به برنامه درمان",
        totalCommittedToman: 600_000_000, status: "active", signedAt: daysAgo(35),
        startsOn: daysAgo(35), endsOn: daysAhead(90),
        createdById: admin!.id, approvedById: (await db.user.findUnique({ where: { email: "ceo@noorehsan.local" } }))!.id, approvedAt: daysAgo(34),
      },
    })
  ).id;
  for (let i = 1; i <= 4; i++) {
    const dueOn = new Date(daysAgo(35).getTime() + i * 30 * 86_400_000);
    const inst = await db.sponsorInstallment.upsert({
      where: { contractId_seq: { contractId, seq: i } },
      create: {
        contractId, seq: i, dueOn, amountToman: 150_000_000,
        status: i === 1 ? "paid" : "pending", paidAt: i === 1 ? daysAgo(33) : null,
      },
      update: {},
    });
    if (i === 1 && !inst.donationId && !(await db.donation.findUnique({ where: { donationNo: `DN-${jyNow}-90009` } }))) {
      const corpDon = await db.donation.create({
        data: {
          donationNo: `DN-${jyNow}-90009`, sponsorId: sponsor.id, type: "corporate", restriction: "campaign",
          campaignId, isMonetary: true, amountToman: 150_000_000, channel: "bank_transfer",
          status: "verified", donatedAt: daysAgo(33), verifiedAt: daysAgo(33), verifiedById: admin!.id,
          createdById: admin!.id, note: "قسط اول قرارداد CTR-1405-9001",
        },
      });
      await db.donationReceipt.create({
        data: { receiptNo: `RC-${jyNow}-${String(receiptSeq++).padStart(5, "0")}`, donationId: corpDon.id, amountToman: 150_000_000, donorLabelFa: "شرکت پارس‌آینده (نمونه)", issuedAt: daysAgo(33), issuedById: admin!.id },
      });
      await db.donationAllocation.create({
        data: { donationId: corpDon.id, kind: "allocation", targetType: "campaign", campaignId, amountToman: 150_000_000, createdById: admin!.id, note: "قسط اول قرارداد (seed)" },
      });
      await db.sponsorInstallment.update({ where: { id: inst.id }, data: { donationId: corpDon.id } });
    }
  }
  console.log("demo sponsor + contract ensured (1)");

  // ------------------------------------------------------------------
  // 11. Stage 4 demo data — empowerment, production, catalog, commerce.
  //     9-series codes so live generators (max+1) continue after them.
  // ------------------------------------------------------------------
  // Categories (parity with the public website shop taxonomy)
  const demoCategories: Array<[string, string, number]> = [
    ["food", "خوراکی", 1], ["handicrafts", "صنایع دستی", 2], ["gift-pack", "بسته‌بندی و هدیه", 3],
    ["bags-knits", "کیف و بافت", 4], ["home-care", "مراقبت و خانه", 5], ["jewelry", "زیورآلات", 6],
    ["health", "درمان", 7], ["housing", "مسکن", 8], ["education", "آموزش", 9], ["empower", "توانمندسازی", 10],
  ];
  const catIds = new Map<string, string>();
  for (const [slug, nameFa, sortOrder] of demoCategories) {
    const c = await db.productCategory.upsert({
      where: { slug },
      create: { slug, nameFa, sortOrder, createdById: admin!.id },
      update: { nameFa, sortOrder },
    });
    catIds.set(slug, c.id);
  }
  console.log("demo product categories ensured (10)");

  // Warehouse + shipping methods + default revenue-share policy
  const warehouse = await db.warehouse.upsert({
    where: { code: "WH-MAIN" },
    create: { code: "WH-MAIN", nameFa: "انبار مرکزی خیریه", location: "تهران — کارگاه مرکزی", createdById: admin!.id },
    update: {},
  });
  for (const m of [
    { code: "post", nameFa: "پست پیشتاز", provider: "post", baseCostToman: 65_000, perKgCostToman: 15_000 },
    { code: "tipax", nameFa: "تیپاکس (پس‌کرایه)", provider: "tipax", baseCostToman: 90_000, perKgCostToman: 20_000 },
    { code: "pickup", nameFa: "تحویل حضوری در خیریه", provider: "manual", baseCostToman: 0, perKgCostToman: 0 },
  ]) {
    await db.shippingMethod.upsert({ where: { code: m.code }, create: m, update: {} });
  }
  let policy = await db.revenueSharePolicy.findUnique({ where: { policyNo: "RSP-9001" } });
  if (!policy) {
    policy = await db.revenueSharePolicy.create({
      data: {
        policyNo: "RSP-9001", nameFa: "سیاست پیش‌فرض سهیم‌سازی (۷۰/۲۵/۵)", scopeType: "global",
        linesJson: JSON.stringify([
          { key: "producer", labelFa: "سهم تولیدگر", percent: 70 },
          { key: "foundation", labelFa: "سهم خیریه", percent: 25 },
          { key: "production_expense", labelFa: "هزینه تولید", percent: 5 },
        ]),
        createdById: admin!.id,
      },
    });
  }
  console.log("warehouse + shipping methods + default policy ensured");

  // Workshop + producers (one with a portal account)
  const workshop = await db.productionWorkshop.upsert({
    where: { workshopNo: "WSH-9001" },
    create: { workshopNo: "WSH-9001", nameFa: "کارگاه بافت و دوخت همراهان نور (نمونه)", location: "ساختمان مرکزی — طبقه دوم", capacity: 12, createdById: admin!.id },
    update: {},
  });
  async function ensureProducer(no: string, firstName: string, lastName: string, phone: string, opts?: { email?: string; password?: string; portal?: boolean }): Promise<string> {
    let person = await db.person.findUnique({ where: { phone } });
    if (!person) {
      person = await db.person.create({
        data: {
          firstName, lastName, phone, email: opts?.email ?? null,
          preferredChannel: "sms", verificationStatus: "verified", registrationSource: "office",
          dedupKey: `demo-producer:${randomUUID()}`,
          relations: { create: [{ kind: "beneficiary" }] },
        },
      });
    }
    const existing = await db.producer.findUnique({ where: { producerNo: no } });
    if (existing) return existing.id;
    const count = await db.producer.count();
    const beneficiary = await db.beneficiary.findUnique({ where: { personId: person.id } });
    const producer = await db.producer.create({
      data: {
        producerNo: no, personId: person.id, beneficiaryId: beneficiary?.id ?? null, workshopId: workshop.id,
        skills: "بافت قلاب‌بافی، گلدوزی", status: "active", portalEnabled: opts?.portal ?? false,
        portalInvitedAt: opts?.portal ? daysAgo(10) : null,
        joinedAt: daysAgo(90), createdById: admin!.id,
      },
    });
    if (opts?.portal && opts.email && opts.password && !(await db.user.findUnique({ where: { email: opts.email } }))) {
      const u = await db.user.create({
        data: { personId: person.id, email: opts.email, phone, displayNameFa: `${firstName} ${lastName}`, status: "active" },
      });
      await db.credential.create({ data: { userId: u.id, passwordHash: await hash(opts.password, ARGON_OPTS) } });
      await db.userRole.create({ data: { userId: u.id, roleId: roleIds.get("PRODUCER")!, scopeType: "producer", scopeId: producer.id } });
      await db.producer.update({ where: { id: producer.id }, data: { userId: u.id } });
    }
    return producer.id;
  }
  const producer1 = await ensureProducer("PRC-9001", "فاطمه", "حسینی", "09351111111");
  const producer2 = await ensureProducer("PRC-9002", "زینب", "کاظمی", "09353333333");
  const producer3 = await ensureProducer("PRC-9003", "سمیه", "رحیمی", "09354444444", { email: "producer@noorehsan.local", password: "NecProduce!2026x", portal: true });
  void producer3;
  console.log("demo producers ensured (3, one with portal account)");

  // Raw materials + stock receipts
  const materials: Array<[string, string, number, number]> = [
    ["RM-YARN-001", "کاموای پشمی درجه یک", 180_000, 120],
    ["RM-FABRIC-001", "پارچه ترمه", 450_000, 40],
  ];
  for (const [sku, nameFa, unitCost, qty] of materials) {
    const item = await db.inventoryItem.upsert({
      where: { sku },
      create: { sku, nameFa, kind: "raw_material", unit: "متر", unitCostToman: unitCost, reorderPoint: 20, createdById: admin!.id },
      update: { nameFa, unitCostToman: unitCost },
    });
    const bal = await db.inventoryBalance.findUnique({ where: { itemId_warehouseId: { itemId: item.id, warehouseId: warehouse.id } } });
    if (!bal) {
      await db.inventoryBalance.create({ data: { itemId: item.id, warehouseId: warehouse.id, qtyOnHand: qty } });
      await db.stockMovement.create({
        data: { itemId: item.id, warehouseId: warehouse.id, movementType: "receipt", qty, balanceAfter: qty, unitCostToman: unitCost, refType: "Seed", note: "موجودی اولیه (seed)", actorUserId: admin!.id },
      });
    }
  }
  console.log("demo raw materials ensured (2)");

  // Finished products (images reuse the frozen mirror's /images/* assets)
  const demoProducts: Array<{
    no: string; nameFa: string; slug: string; sku: string; cat: string; price: number; cost: number;
    image: string; producerId: string; kind: string; stock: number; story: string; status?: string;
  }> = [
    { no: `PRD-${jyNow}-90001`, nameFa: "روسری ترمه‌دوزی دستباف", slug: "termeh-scarf-90001", sku: "SCARF-90001", cat: "bags-knits", price: 980_000, cost: 340_000, image: "/images/product-termeh.png", producerId: producer1, kind: "handmade", stock: 24, story: "گلابتون‌دوزی دست فاطمه؛ هر روسری حدود ۴۰ ساعت کار دقیق دارد." },
    { no: `PRD-${jyNow}-90002`, nameFa: "کیف بافت فیروزه‌ای", slug: "crochet-bag-90002", sku: "BAG-90002", cat: "bags-knits", price: 640_000, cost: 210_000, image: "/images/product-killim-bag.png", producerId: producer1, kind: "handmade", stock: 18, story: "کیف‌های قلاب‌بافی با نخ پنبه‌ای مرغوب." },
    { no: `PRD-${jyNow}-90003`, nameFa: "عسل طبیعی کوهستان (بسته ۹۰۰ گرمی)", slug: "mountain-honey-90003", sku: "HONEY-90003", cat: "food", price: 520_000, cost: 300_000, image: "/images/product-honey.png", producerId: producer2, kind: "physical", stock: 60, story: "برداشت از کندوهای حمایتی زینب در دامنه‌های اطراف." },
    { no: `PRD-${jyNow}-90004`, nameFa: "بشقاب سفالی لعاب‌دار", slug: "pottery-bowl-90004", sku: "POT-90004", cat: "handicrafts", price: 760_000, cost: 280_000, image: "/images/pottery.png", producerId: producer2, kind: "made_to_order", stock: 0, story: "سفال‌گری دست‌ساز، سفارشی و در مدت ۱۰ روز کاری ساخته می‌شود.", status: "draft" },
  ];
  for (const p of demoProducts) {
    if (await db.product.findUnique({ where: { slug: p.slug } })) continue;
    const product = await db.product.create({
      data: {
        productNo: p.no, nameFa: p.nameFa, slug: p.slug, sku: p.sku,
        descriptionFa: p.story, storyFa: p.story, categoryId: catIds.get(p.cat)!,
        kind: p.kind, producerId: p.producerId, priceToman: p.price, costToman: p.cost,
        weightGrams: 500, shippingNotes: "بسته‌بندی ضدضربه",
        specsJson: JSON.stringify([{ key: "جنس", value: "دست‌ساز" }, { key: "محل تولید", value: "کارگاه خیریه" }]),
        imagesJson: JSON.stringify([p.image]),
        status: p.status ?? "published", publishedAt: p.status === "draft" ? null : daysAgo(20),
        publishedById: p.status === "draft" ? null : admin!.id,
        trackInventory: p.kind !== "made_to_order", leadTimeDays: p.kind === "made_to_order" ? 10 : null,
        createdById: admin!.id,
      },
    });
    if (p.kind !== "made_to_order") {
      const item = await db.inventoryItem.create({
        data: { sku: `FG-${p.sku}`, nameFa: p.nameFa, kind: "finished_good", unit: "عدد", unitCostToman: p.cost, reorderPoint: 5, productId: product.id, createdById: admin!.id },
      });
      await db.inventoryBalance.create({ data: { itemId: item.id, warehouseId: warehouse.id, qtyOnHand: p.stock } });
      await db.stockMovement.create({
        data: { itemId: item.id, warehouseId: warehouse.id, movementType: "receipt", qty: p.stock, balanceAfter: p.stock, unitCostToman: p.cost, refType: "Seed", note: "موجودی اولیه محصول (seed)", actorUserId: admin!.id },
      });
    }
  }
  console.log("demo products ensured (4: 3 published, 1 draft)");

  // Empowerment program + enrollments for the demo beneficiaries
  const demoProgram = await db.empowermentProgram.findUnique({ where: { programNo: `PRG-${jyNow}-901` } });
  if (!demoProgram) {
    const progOwner = (await db.user.findUnique({ where: { email: "socialwork@noorehsan.local" } }))?.id ?? admin!.id;
    const program = await db.empowermentProgram.create({
      data: {
        programNo: `PRG-${jyNow}-901`, titleFa: "دوره بافت و قلاب‌بافی همراهان نور (نمونه)",
        descriptionFa: "آموزش مهارت قلاب‌بافی و تولید محصولات قابل فروش در فروشگاه خیریه.",
        category: "handicrafts", objectives: "ایجاد مهارت قابل درآمدزایی برای ۱۰ همراه نور",
        targetAudience: "زنان سرپرست خانوار تحت پوشش", eligibilityCriteria: "حداقل سواد ابتدایی؛ علاقه به بافت",
        startDate: daysAgo(45), endDate: daysAhead(45), capacity: 12, budgetToman: 60_000_000,
        status: "active", ownerUserId: progOwner, createdById: admin!.id,
        trainers: { create: [{ nameFa: "استاد مریم رجبی", fieldFa: "قلاب‌بافی و بافت", note: "مربی رسمی فنی‌وحرفه‌ای" }] },
      },
    });
    const ben1 = await db.beneficiary.findFirst({ where: { person: { phone: "09351111111" } } });
    const ben2 = await db.beneficiary.findFirst({ where: { person: { phone: "09352222222" } } });
    if (ben1) {
      await db.programEnrollment.create({
        data: { enrollmentNo: `ENR-${jyNow}-9001`, programId: program.id, beneficiaryId: ben1.id, status: "active", progressPercent: 60, enrolledById: admin!.id },
      });
    }
    if (ben2) {
      await db.programEnrollment.create({
        data: { enrollmentNo: `ENR-${jyNow}-9002`, programId: program.id, beneficiaryId: ben2.id, status: "enrolled", progressPercent: 0, enrolledById: admin!.id },
      });
    }
  }
  console.log("demo empowerment program ensured (1, 2 enrollments)");

  // -----------------------------------------------------------------------
  // Stage 5 — finance seed: chart of accounts, bank account, open period,
  // configurable approval policy, expense categories.
  // -----------------------------------------------------------------------
  const COA: Array<{ code: string; nameFa: string; classification: string; normalSide: string; kind: string; parent?: string; postable?: boolean }> = [
    { code: "1000", nameFa: "دارایی‌ها", classification: "asset", normalSide: "debit", kind: "other", postable: false },
    { code: "1010", nameFa: "بانک‌ها", classification: "asset", normalSide: "debit", kind: "bank", parent: "1000", postable: false },
    { code: "1020", nameFa: "صندوق‌ها", classification: "asset", normalSide: "debit", kind: "cash", parent: "1000", postable: false },
    { code: "1021", nameFa: "صندوق نقدی مرکزی", classification: "asset", normalSide: "debit", kind: "cash", parent: "1020" },
    { code: "1030", nameFa: "حساب‌های تسویه درگاه", classification: "asset", normalSide: "debit", kind: "gateway_clearing", parent: "1000", postable: false },
    { code: "1031", nameFa: "تسویه درگاه پرداخت", classification: "asset", normalSide: "debit", kind: "gateway_clearing", parent: "1030" },
    { code: "2000", nameFa: "بدهی‌ها", classification: "liability", normalSide: "credit", kind: "other", postable: false },
    { code: "2100", nameFa: "قابل پرداخت به تولیدکنندگان", classification: "liability", normalSide: "credit", kind: "producer_payable", parent: "2000", postable: false },
    { code: "2101", nameFa: "بدهی سهم تولیدکنندگان", classification: "liability", normalSide: "credit", kind: "producer_payable", parent: "2100" },
    { code: "2200", nameFa: "وجوه مقیدشده (اهدافی)", classification: "liability", normalSide: "credit", kind: "restricted_fund", parent: "2000", postable: false },
    { code: "2201", nameFa: "وجوه مقیدشده — پرونده‌های حمایتی", classification: "liability", normalSide: "credit", kind: "restricted_fund", parent: "2200" },
    { code: "2202", nameFa: "وجوه مقیدشده — کمپین‌ها", classification: "liability", normalSide: "credit", kind: "restricted_fund", parent: "2200" },
    { code: "2203", nameFa: "وجوه مقیدشده — برنامه‌های توانمندسازی", classification: "liability", normalSide: "credit", kind: "restricted_fund", parent: "2200" },
    { code: "3000", nameFa: "خالص دارایی‌ها", classification: "equity", normalSide: "credit", kind: "unrestricted_net_asset", postable: false },
    { code: "3100", nameFa: "خالص دارایی آزاد", classification: "equity", normalSide: "credit", kind: "unrestricted_net_asset", parent: "3000" },
    { code: "4000", nameFa: "درآمدها", classification: "income", normalSide: "credit", kind: "other", postable: false },
    { code: "4100", nameFa: "درآمد کمک‌های مالی", classification: "income", normalSide: "credit", kind: "donation_income", parent: "4000", postable: false },
    { code: "4101", nameFa: "کمک‌های نقدی عمومی", classification: "income", normalSide: "credit", kind: "donation_income", parent: "4100" },
    { code: "4102", nameFa: "کمک‌های مستمر", classification: "income", normalSide: "credit", kind: "donation_income", parent: "4100" },
    { code: "4200", nameFa: "درآمد فروشگاه", classification: "income", normalSide: "credit", kind: "sales_revenue", parent: "4000", postable: false },
    { code: "4201", nameFa: "فروش محصولات", classification: "income", normalSide: "credit", kind: "sales_revenue", parent: "4200" },
    { code: "4300", nameFa: "سایر درآمدها", classification: "income", normalSide: "credit", kind: "other_income", parent: "4000", postable: false },
    { code: "4301", nameFa: "درآمد متفرقه", classification: "income", normalSide: "credit", kind: "other_income", parent: "4300" },
    { code: "4900", nameFa: "برگشت درآمد (متقابل)", classification: "income", normalSide: "debit", kind: "contra_income", parent: "4000", postable: false },
    { code: "4901", nameFa: "برگشت کمک‌های مالی", classification: "income", normalSide: "debit", kind: "contra_income", parent: "4900" },
    { code: "5000", nameFa: "هزینه‌ها", classification: "expense", normalSide: "debit", kind: "other", postable: false },
    { code: "5100", nameFa: "هزینه‌های حمایتی", classification: "expense", normalSide: "debit", kind: "expense_program", parent: "5000", postable: false },
    { code: "5101", nameFa: "پرداخت‌های نقدی حمایتی", classification: "expense", normalSide: "debit", kind: "expense_program", parent: "5100" },
    { code: "5200", nameFa: "هزینه‌های اداری و عمومی", classification: "expense", normalSide: "debit", kind: "expense_admin", parent: "5000", postable: false },
    { code: "5201", nameFa: "اجاره و خدمات", classification: "expense", normalSide: "debit", kind: "expense_admin", parent: "5200" },
    { code: "5202", nameFa: "حقوق و دستمزد", classification: "expense", normalSide: "debit", kind: "expense_admin", parent: "5200" },
    { code: "5203", nameFa: "ایاب و ذهاب و مخابرات", classification: "expense", normalSide: "debit", kind: "expense_admin", parent: "5200" },
    { code: "5300", nameFa: "هزینه‌های جذب کمک", classification: "expense", normalSide: "debit", kind: "expense_fundraising", parent: "5000", postable: false },
    { code: "5301", nameFa: "کمپین و تبلیغات", classification: "expense", normalSide: "debit", kind: "expense_fundraising", parent: "5300" },
    { code: "5400", nameFa: "بهای تمام‌شده و تولید", classification: "expense", normalSide: "debit", kind: "cost_of_goods", parent: "5000", postable: false },
    { code: "5401", nameFa: "سهم تولیدکنندگان (بهای کالا)", classification: "expense", normalSide: "debit", kind: "cost_of_goods", parent: "5400" },
  ];
  for (const a of COA) {
    const existing = await db.financeAccount.findUnique({ where: { code: a.code } });
    if (existing) continue;
    await db.financeAccount.create({
      data: {
        code: a.code,
        nameFa: a.nameFa,
        classification: a.classification,
        normalSide: a.normalSide,
        kind: a.kind,
        isPostable: a.postable !== false,
        parentAccountId: a.parent ? (await db.financeAccount.findUnique({ where: { code: a.parent } }))?.id ?? null : null,
      },
    });
  }
  console.log(`chart of accounts ensured (${COA.length} accounts)`);

  // Default bank account linked to its asset account
  const demoBank = await db.bankAccount.findFirst({ where: { labelFa: "بانک ملت — حساب شفافیت (نمونه)" } });
  if (!demoBank) {
    const lastAsset = await db.financeAccount.findFirst({ where: { code: { startsWith: "1011" } }, orderBy: { code: "desc" } });
    const bankAccCode = `1011${String((lastAsset ? Number.parseInt(lastAsset.code.slice(4), 10) : 0) + 1).padStart(2, "0")}`;
    const parentBank = await db.financeAccount.findUnique({ where: { code: "1010" } });
    const acc = await db.financeAccount.create({
      data: { code: bankAccCode, nameFa: "بانک ملت — ***7714", classification: "asset", normalSide: "debit", kind: "bank", parentAccountId: parentBank?.id ?? null },
    });
    await db.bankAccount.create({
      data: {
        labelFa: "بانک ملت — حساب شفافیت (نمونه)",
        bankName: "بانک ملت",
        accountNumberMasked: "***7714",
        sheba: "IR1201200000000011117714",
        branchName: "شعبهٔ مرکزی",
        openingBalanceToman: 50_000_000,
        accountId: acc.id,
      },
    });
    await db.financeAccount.update({ where: { id: acc.id }, data: { bankAccountId: (await db.bankAccount.findFirst({ where: { labelFa: "بانک ملت — حساب شفافیت (نمونه)" } }))!.id } });
    console.log("demo bank account ensured (linked to " + bankAccCode + ")");
  } else {
    console.log("demo bank account exists (skipped)");
  }

  // Open accounting period for the current Jalali year
  const periodName = `سال مالی ${toJalali(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate())[0]}`;
  const existingPeriod = await db.accountingPeriod.findUnique({ where: { nameFa: periodName } });
  if (!existingPeriod) {
    const gy = now.getUTCFullYear();
    await db.accountingPeriod.create({
      data: { nameFa: periodName, startDate: new Date(Date.UTC(gy, 2, 21)), endDate: new Date(Date.UTC(gy + 1, 2, 20)) },
    });
    console.log(`accounting period ensured: ${periodName}`);
  }

  // Configurable approval policy (thresholds documented in DATA_MODEL §7)
  const policyDefaults: Record<string, string> = {
    "finance.approval_policy": JSON.stringify([
      { maxToman: 50_000_000, levels: 1 },
      { maxToman: 200_000_000, levels: 2 },
      { maxToman: null, levels: 2, requiresCeo: true },
    ]),
    "finance.sensitive_kinds": JSON.stringify(["adjustment", "refund"]),
    // STAGE 5 §8 — audit reports are publishable but ONLY owner-curated entries
    // (title + period + optional public URL); nothing is auto-exposed.
    "transparency.audit_reports": JSON.stringify([]),
  };
  for (const [key, valueJson] of Object.entries(policyDefaults)) {
    await db.systemSetting.upsert({
      where: { key },
      create: { key, valueJson, valueType: "json", description: "STAGE 5 finance configuration (configurable)" },
      update: {},
    });
  }
  const expenseCategories: Array<[string, string]> = [
    ["rent_utilities", "اجاره و خدمات"],
    ["payroll", "حقوق و دستمزد"],
    ["transport_comm", "ایاب و ذهاب و مخابرات"],
    ["campaign_marketing", "کمپین و تبلیغات"],
    ["case_support", "پرداخت حمایتی پرونده"],
    ["program_cost", "هزینهٔ برنامهٔ توانمندسازی"],
    ["production_material", "مواد تولید"],
    ["other_admin", "سایر هزینه‌های اداری"],
  ];
  for (const [code, labelFa] of expenseCategories) {
    await db.lookupValue.upsert({
      where: { family_code: { family: "finance_expense_category", code } },
      create: { family: "finance_expense_category", code, labelFa },
      update: { labelFa },
    });
  }
  console.log("finance settings + expense categories ensured");

  // ===========================================================================
  // STAGE 6 — Organization, HR, Tasks, Calendar, CMS, Communication, Monitoring
  // ===========================================================================

  // S6.1 Lookups for the new vocabularies
  const S6_LOOKUPS: Array<[string, string, string, number]> = [
    ["position_level", "executive", "مدیریت ارشد", 1],
    ["position_level", "manager", "مدیر", 2],
    ["position_level", "supervisor", "سرپرست", 3],
    ["position_level", "staff", "کارشناس", 4],
    ["position_level", "volunteer", "داوطلب", 5],
    ["position_family", "administrative", "اداری و پشتیبانی", 1],
    ["position_family", "social_work", "مددکاری", 2],
    ["position_family", "finance", "مالی و حسابداری", 3],
    ["position_family", "commerce", "فروشگاه و تولید", 4],
    ["position_family", "tech", "فناوری اطلاعات", 5],
    ["position_family", "communication", "ارتباطات و محتوا", 6],
    ["org_policy_category", "general", "عمومی", 1],
    ["org_policy_category", "hr", "منابع انسانی", 2],
    ["org_policy_category", "finance", "مالی", 3],
    ["org_policy_category", "security", "امنیت و حفاظت داده", 4],
    ["org_policy_category", "safeguarding", "حمایت از همراهان نور", 5],
    ["employee_document_kind", "contract", "قرارداد", 1],
    ["employee_document_kind", "degree", "مدرک تحصیلی", 2],
    ["employee_document_kind", "id", "مدارک هویتی", 3],
    ["employee_document_kind", "evaluation", "ارزشیابی", 4],
    ["employee_document_kind", "other", "سایر", 5],
  ];
  for (const [family, code, labelFa, sortOrder] of S6_LOOKUPS) {
    await db.lookupValue.upsert({
      where: { family_code: { family, code } },
      create: { family, code, labelFa, sortOrder },
      update: { labelFa, sortOrder },
    });
  }

  // S6.2 Stage 6 settings defaults (§8 System configuration)
  const s6Settings: Array<[string, unknown, string]> = [
    ["org.foundation_info", {
      legalNameFa: "موسسه خیریه نور احسان فاطمی",
      brandFa: "نور احسان فاطمی",
      registrationNo: "",
      nationalNo: "",
      addressFa: "تهران",
      phone: "09382212197",
      email: "info@noorehsan.org",
      website: "https://noor-ehsan-fatemi.space-z.ai",
    }, "Foundation profile (§8 — organization information)"],
    ["org.currency", "IRT", "Active currency (Iranian Toman)"],
    ["org.timezone", "Asia/Tehran", "Default timezone"],
    ["org.jalali_primary", true, "Jalali is the primary presentation calendar"],
    ["security.password_min_length", 8, "Minimum password length"],
    ["security.lockout_max_attempts", 5, "Failed logins before lockout"],
    ["security.lockout_window_minutes", 15, "Lockout duration in minutes"],
    ["communication.sms_mode", "console", "SMS provider mode: console | http (provider pending, OD-04)"],
    ["communication.email_mode", "console", "Email provider mode: console | smtp (provider pending, OD-05)"],
    ["communication.provider_sms_endpoint", "", "SMS provider HTTP endpoint (write-only secret)"],
    ["communication.provider_sms_api_key", "", "SMS provider API key (write-only secret)"],
    ["communication.provider_email_host", "", "SMTP host (write-only secret)"],
    ["communication.provider_email_api_key", "", "Email provider credential (write-only secret)"],
    ["storage.public_max_upload_mb", 5, "Max public upload size (media)"],
    ["notifications.defaults", {
      default: { in_app: true, email: false, sms: false },
      overrides: {
        "task.assigned": { in_app: true, email: false, sms: false },
        "task.escalated": { in_app: true, email: false, sms: false },
        "announcement.published": { in_app: true, email: false, sms: false },
        "case.funding.milestone": { in_app: true, email: true, sms: false },
        "donation.success": { in_app: true, email: true, sms: false },
        "donation.recurring.failed": { in_app: true, email: true, sms: true },
        "order.status": { in_app: true, email: true, sms: false },
      },
    }, "Default per-event channel matrix (users may override)"],
    ["tasks.escalation_after_hours", 24, "Hours past due before a task escalates one level"],
    ["tasks.escalation_max_level", 3, "Maximum escalation level"],
  ];
  for (const [key, value, description] of s6Settings) {
    await db.systemSetting.upsert({
      where: { key },
      create: { key, valueJson: JSON.stringify(value), description },
      update: {},
    });
  }

  // S6.3 Demo organization structure (removable, documented)
  const mainLocation = await db.orgLocation.upsert({
    where: { code: "LOC-MAIN" },
    create: {
      code: "LOC-MAIN", nameFa: "دفتر مرکزی خیریه", city: "تهران",
      address: "تهران", phone: "09382212197", isPrimary: true,
    },
    update: {},
  });
  const demoPositions: Array<[string, string, string, string]> = [
    ["POS-CEO", "مدیرعامل", "executive", "administrative"],
    ["POS-FIN-MGR", "مدیر مالی", "manager", "finance"],
    ["POS-SW-MGR", "مدیر امور مددکاری", "manager", "social_work"],
    ["POS-SW", "مددکار اجتماعی", "staff", "social_work"],
    ["POS-CONT", "کارشناس محتوا", "staff", "communication"],
    ["POS-INV", "مدیر انبار", "manager", "commerce"],
    ["POS-HR", "مدیر منابع انسانی", "manager", "administrative"],
  ];
  for (const [code, titleFa, level, family] of demoPositions) {
    await db.jobPosition.upsert({ where: { code }, create: { code, titleFa, level, family }, update: { titleFa, level, family } });
  }
  const deptSw = deptIds.get("WELFARE")!;
  await db.team.upsert({
    where: { code: "TEAM-SW" },
    create: { code: "TEAM-SW", nameFa: "تیم مددکاری", departmentId: deptSw, locationId: mainLocation.id },
    update: {},
  });
  await db.team.upsert({
    where: { code: "TEAM-OPS" },
    create: { code: "TEAM-OPS", nameFa: "تیم عملیات فروشگاه", departmentId: deptIds.get("STORE")!, locationId: mainLocation.id },
    update: {},
  });
  const adminUser = await db.user.findUnique({ where: { email: bootEmail } });
  const policyExists = await db.orgPolicy.findFirst({ where: { code: "org_policy.safeguarding" } });
  if (!policyExists) {
    await db.orgPolicy.create({
      data: {
        code: "org_policy.safeguarding",
        titleFa: "سیاست حمایت از همراهان نور",
        bodyFa: "حفاظت از کرامت، حریم خصوصی و اطلاعات همراهان نور در همهٔ فعالیت‌ها الزامی است. هیچ اطلاعات شناسایی‌شوندهٔ همراه نور بدون مجوز و ثبت در سجل حسابرسی منتشر نمی‌شود.",
        category: "safeguarding",
        version: 1,
        status: "active",
        effectiveFrom: now,
        createdById: adminUser?.id,
      },
    });
  }

  // S6.4 CMS demo (published content for the public pages — D-031)
  const adminId = adminUser?.id;
  const contentDemo: Array<{ slug: string; kind: string; titleFa: string; excerptFa: string; bodyFa: string; seoTitle: string }> = [
    {
      slug: "about-us", kind: "page", titleFa: "دربارهٔ موسسه خیریه نور احسان فاطمی",
      excerptFa: "معرفی اهداف و مسیر موسسه",
      bodyFa: "موسسه خیریه نور احسان فاطمی با هدف توانمندسازی خانواده‌های نیازمند، حمایت درمانی و آموزشی و ایجاد اشتغال پایدار فعالیت می‌کند. شفافیت مالی و احترام به کرامت انسان‌ها اصول بنیادین کار ماست.",
      seoTitle: "درباره ما | نور احسان فاطمی",
    },
    {
      slug: "empowerment-report", kind: "article", titleFa: "گزارش توانمندسازی: از آموزش تا اشتغال",
      excerptFa: "چگونه آموزش مهارت به استقلال مالی می‌رسد",
      bodyFa: "برنامه‌های توانمندسازی موسسه با آموزش مهارت‌های فنی آغاز می‌شود و با حمایت تولید و عرضهٔ محصولات در فروشگاه به درآمد پایدار خانواده‌ها ختم می‌شود. سهم تولیدکنندگان از هر فروش به‌صورت شفاف در دفتر ردیابی می‌شود.",
      seoTitle: "گزارش توانمندسازی | نور احسان فاطمی",
    },
    {
      slug: "winter-campaign-news", kind: "news", titleFa: "کمپین زمستانی نور امسال آغاز شد",
      excerptFa: "بسته‌های معیشتی برای خانواده‌های تحت حمایت",
      bodyFa: "کمپین زمستانی امسال با هدف تأمین بسته‌های معیشتی و سوخت برای خانواده‌های همراه نور آغاز شد. پیشرفت مالی کمپین به‌صورت لحظه‌ای در صفحهٔ شفافیت منتشر می‌شود.",
      seoTitle: "خبر کمپین زمستانی | نور احسان فاطمی",
    },
    {
      slug: "story-of-self-reliance", kind: "success_story", titleFa: "روایت استقلال: خانواده‌ای که تولید را آموخت",
      excerptFa: "روایت یک خانوادهٔ همراه نور",
      bodyFa: "خانواده‌ای که با شرکت در دورهٔ خیاطی و همکاری در کارگاه تولید موسسه، امروز درآمد ثابت ماهانه دارد. به احترام حریم خصوصی، نام‌ها منتشر نمی‌شود.",
      seoTitle: "روایت موفقیت | نور احسان فاطمی",
    },
  ];
  for (const c of contentDemo) {
    const exists = await db.contentPage.findUnique({ where: { slug: c.slug } });
    if (exists) continue;
    await db.contentPage.create({
      data: {
        slug: c.slug, kind: c.kind, titleFa: c.titleFa, excerptFa: c.excerptFa, bodyFa: c.bodyFa,
        status: "published", publishedAt: now, authorUserId: adminId!, publisherUserId: adminId,
        lastEditorUserId: adminId, reviewerUserId: adminId,
        seoTitleFa: c.seoTitle, seoDescriptionFa: c.excerptFa,
      },
    });
  }
  const faqDemo: Array<[string, string, string]> = [
    ["چگونه می‌توانم کمک مالی کنم؟", "از طریق صفحهٔ کمک مالی، درگاه پرداخت اینترنتی، کارت به کارت یا مراجعه حضوری به دفتر خیریه.", "donations"],
    ["آیا کمک‌های من به هدف مشخص می‌رسد؟", "بله؛ تخصیص وجه هر کمک در دفتر تخصیص ثبت می‌شود و گزارش شفافیت آن را منتشر می‌کند.", "donations"],
    ["اطلاعات من محفوظ است؟", "اطلاعات شخصی طبق سیاست حفاظت داده نگهداری می‌شود و هرگز فروخته یا منتشر نمی‌شود.", "privacy"],
  ];
  if ((await db.faq.count()) === 0) {
    for (const [i, [questionFa, answerFa, category]] of faqDemo.entries()) {
      await db.faq.create({ data: { questionFa, answerFa, category, sortOrder: i + 1, updatedById: adminId } });
    }
  }
  if ((await db.navMenu.count()) === 0) {
    const menu = await db.navMenu.create({ data: { key: "public_main", titleFa: "منوی اصلی سایت" } });
    for (const [i, [labelFa, href]] of [
      ["صفحهٔ اصلی", "/"], ["کمک مالی", "/donate"], ["فروشگاه", "/shop"],
      ["مقالات", "/articles"], ["پرسش‌های متداول", "/faq"], ["شفافیت مالی", "/transparency"],
    ].entries()) {
      await db.navMenuItem.create({ data: { menuId: menu.id, labelFa, href, sortOrder: i } });
    }
  }
  if ((await db.testimonial.count()) === 0) {
    await db.testimonial.create({
      data: {
        authorNameFa: "خیر محترم — تهران", authorRoleFa: "حامی مستمر",
        bodyFa: "گزارش‌های شفاف موسسه باعث شد با خیال راحت کمک مستمر ماهانه تنظیم کنم؛ هر تخصیص قابل ردیابی است.",
        rating: 5, status: "published", reviewedById: adminId,
      },
    });
  }

  // S6.5 Message templates (provider-neutral; console transport today — OD-04/05)
  const templates: Array<[string, string, string | null, string, string[]]> = [
    ["donation.success.sms", "sms", null, "خیر گرامی، کمک شما به مبلغ {{amount}} تومان با کد {{receiptNo}} ثبت شد. سپاس از همراهی شما — نور احسان فاطمی", ["amount", "receiptNo"]],
    ["donation.success.email", "email", "ثبت کمک مالی شما", "سلام {{donorName}}،\nکمک شما به مبلغ {{amount}} تومان با شماره رسید {{receiptNo}} ثبت و تأیید شد.\nموسسه خیریه نور احسان فاطمی", ["donorName", "amount", "receiptNo"]],
    ["task.assigned.in_app", "in_app", null, "وظیفهٔ «{{taskTitle}}» به شما واگذار شد. اولویت: {{priority}}", ["taskTitle", "priority"]],
    ["task.escalated.in_app", "in_app", null, "وظیفهٔ «{{taskTitle}}» از موعد گذشته و به سطح {{level}} ارتقاء یافت.", ["taskTitle", "level"]],
    ["announcement.published.in_app", "in_app", null, "اطلاعیهٔ جدید: {{title}}", ["title"]],
  ];
  for (const [code, channel, subjectPattern, bodyPattern, variables] of templates) {
    await db.messageTemplate.upsert({
      where: { code },
      create: { code, channel, subjectPattern, bodyPattern, variablesJson: JSON.stringify(variables) },
      update: {},
    });
  }

  // S6.6 Demo employee profiles for the seeded demo team (HR console data)
  const demoEmployees: Array<[string, string]> = [
    ["ceo@noorehsan.local", "POS-CEO"],
    ["finance@noorehsan.local", "POS-FIN-MGR"],
    ["socialwork@noorehsan.local", "POS-SW-MGR"],
    ["worker@noorehsan.local", "POS-SW"],
    ["comm@noorehsan.local", "POS-CONT"],
    ["inventory@noorehsan.local", "POS-INV"],
    ["hr@noorehsan.local", "POS-HR"],
    ["content@noorehsan.local", "POS-CONT"],
  ];
  for (const [email, posCode] of demoEmployees) {
    const u = await db.user.findUnique({ where: { email }, include: { staffMembership: true } });
    if (!u || !u.personId) continue;
    const exists = await db.employee.findUnique({ where: { userId: u.id } });
    if (exists) continue;
    const position = await db.jobPosition.findUnique({ where: { code: posCode } });
    const emp = await db.employee.create({
      data: {
        userId: u.id, personId: u.personId, positionId: position?.id,
        departmentId: u.staffMembership?.departmentId ?? null, locationId: mainLocation.id,
        employmentType: "full_time", status: "active",
        hiredAt: new Date(Date.UTC(2025, 0, 1)),
        contractKind: "permanent", contractStart: new Date(Date.UTC(2025, 0, 1)),
        baseSalaryToman: posCode === "POS-CEO" ? 30_000_000 : 15_000_000,
      },
    });
    await db.employmentHistoryEntry.create({
      data: { employeeId: emp.id, kind: "hired", toValue: position?.titleFa ?? "کارمند", note: "ایجاد پروندهٔ پرسنلی", effectiveAt: emp.hiredAt ?? now, actorId: adminId },
    });
    await db.employeeSkill.create({ data: { employeeId: emp.id, skill: posCode === "POS-SW" ? "ارزیابی پرونده" : "مدیریت پروژه", level: "advanced" } });
  }

  console.log(`stage 6 seed: lookups+${s6Settings.length} settings, org/CMS/templates/fixtures ensured`);
  console.log(`== Stage 1 seed: done at ${now.toISOString()} ==`);
}

/**
 * Auto-run ONLY when executed directly (bun scripts/seed.ts or `bun run db:seed`).
 * When imported from src/instrumentation.ts (server boot autoseed), the caller
 * invokes `runSeed()` itself.
 */
export { main as runSeed };
if (process.env.NEC_SEED_AUTORUN === "1") {
  main()
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(() => db.$disconnect());
}
