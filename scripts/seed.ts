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
      "org.view", "department.manage", "employee.view", "content.view", "content.publish",
      "contactmessage.view", "helprequest.view", "session.revoke",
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
    ]),
  },
  {
    code: "EMPOWERMENT_MANAGER", nameFa: "مدیر توانمندسازی",
    descriptionFa: "برنامه‌های توانمندسازی و اشتغال؛ تولیدکنندگان",
    permissions: ALL([
      "person.view",
      "program.view", "program.manage", "enrollment.manage", "outcome.record", "producer.view",
      "producer.manage", "beneficiary.view", "product.view", "report.view", "org.view",
      "campaign.view",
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
    ]),
  },
  {
    code: "PRODUCT_MANAGER", nameFa: "مدیر محصول",
    descriptionFa: "کاتالوگ محصولات و دسته‌ها (انتشار با تأیید مدیرعامل)",
    permissions: ALL([
      "product.view", "product.create", "product.update", "product.archive", "category.manage",
      "producer.view", "producer.manage", "inventory.view", "order.view", "report.view",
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
    ]),
  },
  {
    code: "CONTENT_MANAGER", nameFa: "مدیر محتوا",
    descriptionFa: "صفحات محتوا، پرسش‌های متداول، رسانه‌ها",
    permissions: ALL([
      "content.view", "content.create", "content.update", "faq.manage", "media.upload",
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
      "contactmessage.view",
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

  console.log(`== Stage 1 seed: done at ${now.toISOString()} ==`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
