/**
 * Office navigation model — the 14 groups mandated by the owner's STAGE 1.
 * Every item carries its permission; the sidebar renders an item only when the
 * actor holds that permission (cosmetic aid only — pages re-verify server-side).
 * Items whose modules ship in later stages render disabled with a stage chip.
 */
export interface NavItem {
  labelFa: string;
  href?: string; // present = live route (exists in this stage)
  permission?: string;
  stage?: number; // future stage badge
}

export interface NavGroup {
  key: string;
  labelFa: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    key: "dashboard",
    labelFa: "پیشخوان",
    items: [
      { labelFa: "نمای کلی", href: "/office" },
      { labelFa: "داشبورد مدیریتی", href: "/office/admin", permission: "admin.dashboard.view" },
    ],
  },
  {
    key: "people",
    labelFa: "اشخاص",
    items: [
      { labelFa: "دفتر اشخاص", href: "/office/people", permission: "person.view" },
      { labelFa: "کاربران", href: "/office/users", permission: "user.view" },
      { labelFa: "کارکنان", href: "/office/employees", permission: "employee.view" },
    ],
  },
  {
    key: "beneficiaries",
    labelFa: "همراهان نور و پرونده‌ها",
    items: [
      { labelFa: "همراهان نور", href: "/office/beneficiaries", permission: "beneficiary.view" },
      { labelFa: "پرونده‌های حمایتی", href: "/office/cases", permission: "case.view" },
      { labelFa: "خانوارها", href: "/office/households", permission: "household.manage" },
      { labelFa: "درخواست‌های کمک", permission: "helprequest.view", stage: 7 },
    ],
  },
  {
    key: "workflow",
    labelFa: "گردش کار و تقویم",
    items: [
      { labelFa: "وظایف", href: "/office/tasks", permission: "task.view" },
      { labelFa: "تقویم سازمانی", href: "/office/calendar", permission: "calendar.view" },
    ],
  },
  {
    key: "donors",
    labelFa: "خیرین و حامیان",
    items: [
      { labelFa: "خیرین", href: "/office/donors", permission: "donor.view" },
      { labelFa: "حامیان سازمانی", href: "/office/sponsors", permission: "sponsorship.view" },
    ],
  },
  {
    key: "donations",
    labelFa: "کمک‌های مالی و کمپین‌ها",
    items: [
      { labelFa: "کمک‌های مالی", href: "/office/donations", permission: "donation.view" },
      { labelFa: "کمپین‌ها", href: "/office/campaigns", permission: "campaign.view" },
      { labelFa: "کمک‌های مستمر", href: "/office/recurring", permission: "recurring.view" },
      { labelFa: "تخصیص وجه", href: "/office/allocations", permission: "donation.allocation.manage" },
    ],
  },
  {
    key: "empowerment",
    labelFa: "توانمندسازی",
    items: [
      { labelFa: "برنامه‌های توانمندسازی", href: "/office/programs", permission: "program.view" },
      { labelFa: "تولیدکنندگان", href: "/office/producers", permission: "producer.view" },
    ],
  },
  {
    key: "store",
    labelFa: "محصولات و فروشگاه",
    items: [
      { labelFa: "پیشخوان فروشگاه", href: "/office/store", permission: "store.dashboard.view" },
      { labelFa: "محصولات", href: "/office/products", permission: "product.view" },
      { labelFa: "تولید", href: "/office/production", permission: "production.view" },
      { labelFa: "سهیم‌سازی درآمد", href: "/office/revenue", permission: "revenue_policy.view" },
    ],
  },
  {
    key: "orders",
    labelFa: "سفارش‌ها و انبار",
    items: [
      { labelFa: "سفارش‌ها", href: "/office/orders", permission: "order.view" },
      { labelFa: "انبار", href: "/office/inventory", permission: "inventory.view" },
      { labelFa: "ارسال و مرجوعی", href: "/office/shipments", permission: "shipment.view" },
    ],
  },
  {
    key: "finance",
    labelFa: "مالی",
    items: [
      { labelFa: "دفتر مالی", href: "/office/finance", permission: "ledger.view" },
      { labelFa: "تراکنش‌های مالی", href: "/office/finance/transactions", permission: "ledger.view" },
      { labelFa: "کدینگ و دوره‌ها", href: "/office/finance/accounts", permission: "ledger.view" },
      { labelFa: "پرداخت‌های حمایتی", href: "/office/finance/disbursements", permission: "ledger.view" },
      { labelFa: "بانک و مغایرت‌گیری", href: "/office/finance/banks", permission: "ledger.view" },
      { labelFa: "گزارش‌های مالی", href: "/office/finance/reports", permission: "finance.report.view" },
      { labelFa: "مغایرت‌گیری درگاه", href: "/office/reconciliations", permission: "finance.reconciliation.run" },
    ],
  },
  {
    key: "reports",
    labelFa: "گزارش‌ها",
    items: [
      { labelFa: "گزارش‌های حمایت", href: "/office/reports", permission: "report.view" },
      { labelFa: "گزارش‌های کمک‌های مالی", href: "/office/reports/donations", permission: "report.view" },
      { labelFa: "گزارش‌های سازمانی", permission: "report.view", stage: 10 },
      { labelFa: "شفافیت", href: "/office/transparency", permission: "transparency.manage" },
    ],
  },
  {
    key: "org",
    labelFa: "سازمان",
    items: [
      { labelFa: "ساختار سازمانی", href: "/office/org", permission: "org.view" },
      { labelFa: "ارتباطات", href: "/office/communication", permission: "notification.send" },
    ],
  },
  {
    key: "content",
    labelFa: "محتوا",
    items: [
      { labelFa: "مدیریت محتوا", href: "/office/content", permission: "content.view" },
      { labelFa: "پرسش‌های متداول", href: "/office/content?tab=faqs", permission: "faq.manage" },
    ],
  },
  {
    key: "settings",
    labelFa: "تنظیمات سیستمی",
    items: [
      { labelFa: "نقش‌ها و مجوزها", href: "/office/roles", permission: "user.view" },
      { labelFa: "دعوت‌نامه‌های کارکنان", href: "/office/invitations", permission: "user.manage" },
      { labelFa: "پیکربندی سیستم", href: "/office/settings", permission: "system.settings.manage" },
    ],
  },
  {
    key: "audit",
    labelFa: "سجل حسابرسی",
    items: [
      { labelFa: "رویدادهای حسابرسی", href: "/office/audit", permission: "audit.view" },
      { labelFa: "پرتال بازرس مالی", href: "/office/audit-fin", permission: "finance.audit.view" },
      { labelFa: "پایش سیستم", href: "/office/monitoring", permission: "system.health.view" },
    ],
  },
];

/** Breadcrumb chain for a pathname (mirrors the sidebar tree). */
export function breadcrumbsFor(pathname: string): Array<{ label: string; href?: string }> {
  const crumbs: Array<{ label: string; href?: string }> = [{ label: "پنل سازمانی", href: "/office" }];
  const parts = pathname.split("/").filter(Boolean).slice(1); // drop "office"
  if (parts.length === 0) return crumbs;
  const LABELS: Record<string, string> = {
    users: "کاربران", new: "ایجاد", roles: "نقش‌ها و مجوزها",
    invitations: "دعوت‌نامه‌های کارکنان", audit: "رویدادهای حسابرسی",
    profile: "پروفایل", security: "امنیت", notifications: "اعلان‌ها",
    invite: "دعوت‌نامه", accept: "پذیرش دعوت‌نامه",
    people: "دفتر اشخاص", beneficiaries: "همراهان نور",
    cases: "پرونده‌های حمایتی", households: "خانوارها",
    members: "اعضا", documents: "اسناد", tasks: "پیگیری‌ها",
    reports: "گزارش‌ها", duplicates: "مغایرت‌های احتمالی",
    donors: "خیرین", donations: "کمک‌های مالی", campaigns: "کمپین‌ها",
    sponsors: "حامیان سازمانی", recurring: "کمک‌های مستمر",
    allocations: "تخصیص وجه", reconciliations: "مغایرت‌گیری درگاه",
    programs: "برنامه‌های توانمندسازی", producers: "تولیدکنندگان",
    production: "تولید", "work-orders": "دستور کارها",
    products: "محصولات", "product-categories": "دسته‌ها",
    inventory: "انبار", orders: "سفارش‌ها", shipments: "ارسال و مرجوعی",
    returns: "مرجوعی‌ها", store: "پیشخوان فروشگاه", revenue: "سهیم‌سازی درآمد",
    org: "ساختار سازمانی", employees: "کارکنان",
    calendar: "تقویم سازمانی", content: "مدیریت محتوا",
    communication: "ارتباطات", settings: "پیکربندی سیستم",
    monitoring: "پایش سیستم", admin: "داشبورد مدیریتی",
    locations: "نقاط حضور", teams: "تیم‌ها", positions: "پست‌های سازمانی",
    policies: "مقررات سازمانی", trainings: "آموزش‌ها",
    "403": "دسترسی غیرمجاز", "404": "یافت نشد",
  };
  let path = "/office";
  for (const part of parts) {
    path += `/${part}`;
    // Opaque IDs render without label (detail pages set their own title)
    const label = LABELS[part] ?? (part.startsWith("cuid") || part.length > 24 ? undefined : part);
    if (label) crumbs.push({ label, href: path });
    else crumbs.push({ label: "جزئیات", href: path });
  }
  return crumbs;
}
