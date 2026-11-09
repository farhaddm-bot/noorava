/**
 * System configuration (STAGE 6 §8) — protected settings module.
 *
 * Design (D-032): a code-owned registry describes every setting (group, label,
 * type, secret flag, default). Values live in `SystemSetting` rows. Secrets are
 * WRITE-ONLY: after initial configuration reads return a fixed mask — the
 * plaintext is never returned through any API again. Every change bumps the
 * row version and is audited. `system.settings.manage` guards every write.
 */
import { db } from "@/lib/db";
import { errors } from "@/lib/errors";
import { audit } from "@/modules/identity/audit.service";
import type { RequestMeta } from "@/modules/identity/auth.service";

export const SECRET_MASK = "••••••••";

export type SettingType = "json" | "string" | "number" | "boolean";

export interface SettingDefinition {
  key: string;
  group: "foundation" | "localization" | "financial" | "gateway" | "communication" | "storage" | "security" | "approvals" | "revenue" | "campaigns" | "notifications" | "tasks";
  labelFa: string;
  type: SettingType;
  isSecret?: boolean;
  /** Nullable = read-only aggregate (managed elsewhere, shown for context). */
  editable?: boolean;
  descriptionFa?: string;
}

/** The mandated §8 surface. Keys map to rows seeded in scripts/seed.ts. */
export const SETTING_REGISTRY: SettingDefinition[] = [
  // Foundation information & contact details
  { key: "org.foundation_info", group: "foundation", labelFa: "اطلاعات هویتی خیریه", type: "json", descriptionFa: "نام قانونی، شماره ثبت، نشانی و تماس‌ها" },
  { key: "org.currency", group: "localization", labelFa: "واحد پول", type: "string", descriptionFa: "IRT — تومان ایران" },
  { key: "org.timezone", group: "localization", labelFa: "منطقهٔ زمانی", type: "string" },
  { key: "org.jalali_primary", group: "localization", labelFa: "تقویم اصلی شمسی", type: "boolean" },
  // Financial settings
  { key: "finance.approval_policy", group: "financial", labelFa: "سیاست تأیید تراکنش‌های مالی", type: "json", descriptionFa: "آستانه‌های سطوح تأیید (مدیرعامل در L2)" },
  { key: "finance.sensitive_kinds", group: "financial", labelFa: "انواع حساس تراکنش", type: "json", editable: false, descriptionFa: "مدیریت‌شده با کد — همیشه زنجیرهٔ کامل تأیید" },
  // Gateway (payment)
  { key: "donations.sandbox_gateway_enabled", group: "gateway", labelFa: "درگاه آزمایشی فعال", type: "boolean", descriptionFa: "«بانک آینده‌نگر» — بدون پول واقعی (D-018)" },
  { key: "gateway.provider_api_key", group: "gateway", labelFa: "کلید API درگاه پرداخت", type: "string", isSecret: true, descriptionFa: "فقط نوشتنی — پس از تنظیم هرگز نمایش داده نمی‌شود" },
  { key: "gateway.provider_secret", group: "gateway", labelFa: "رمز درگاه پرداخت", type: "string", isSecret: true },
  // Communication providers
  { key: "communication.sms_mode", group: "communication", labelFa: "حالت سرویس پیامک", type: "string", descriptionFa: "console | http" },
  { key: "communication.email_mode", group: "communication", labelFa: "حالت سرویس ایمیل", type: "string", descriptionFa: "console | smtp" },
  { key: "communication.provider_sms_endpoint", group: "communication", labelFa: "نشانی سرویس پیامک", type: "string", isSecret: true },
  { key: "communication.provider_sms_api_key", group: "communication", labelFa: "کلید سرویس پیامک", type: "string", isSecret: true },
  { key: "communication.provider_email_host", group: "communication", labelFa: "میزبان ایمیل", type: "string", isSecret: true },
  { key: "communication.provider_email_api_key", group: "communication", labelFa: "اعتبارنامهٔ ایمیل", type: "string", isSecret: true },
  { key: "notification.template.manage", group: "communication", labelFa: "قالب‌های پیام", type: "json", editable: false, descriptionFa: "مدیریت در بخش ارتباطات (MessageTemplate)" },
  // Storage
  { key: "storage.public_max_upload_mb", group: "storage", labelFa: "حداکثر حجم بارگذاری عمومی (مگابایت)", type: "number" },
  // Security policies
  { key: "security.password_min_length", group: "security", labelFa: "حداقل طول گذرواژه", type: "number" },
  { key: "security.lockout_max_attempts", group: "security", labelFa: "حداکثر تلاش ناموفق ورود", type: "number" },
  { key: "security.lockout_window_minutes", group: "security", labelFa: "مدت قفل حساب (دقیقه)", type: "number" },
  // Approval thresholds
  { key: "cases.approval_threshold_toman", group: "approvals", labelFa: "آستانهٔ تأیید پرونده (تومان)", type: "number", descriptionFa: "بالاتر از این مبلغ تأیید مدیرعامل (L2) لازم است" },
  { key: "tasks.escalation_after_hours", group: "approvals", labelFa: "ساعت‌های ارتقاء وظیفه", type: "number" },
  { key: "tasks.escalation_max_level", group: "approvals", labelFa: "حداکثر سطح ارتقاء وظیفه", type: "number" },
  // Revenue share
  { key: "shop.return_window_days", group: "revenue", labelFa: "مهلت مرجوعی فروشگاه (روز)", type: "number" },
  { key: "revenue.default_share_percent", group: "revenue", labelFa: "درصد پیش‌فرض سهم تولیدکننده", type: "number", descriptionFa: "مبنای خط‌مشی سراسری وقتی سیاست خاصی وجود ندارد" },
  // Campaign configuration
  { key: "campaigns.milestone_percents", group: "campaigns", labelFa: "مطرح‌های پیشرفت کمپین", type: "json", descriptionFa: "درصدهای اطلاع‌رسانی پیشرفت" },
  { key: "donations.public_attribution", group: "campaigns", labelFa: "نمایش نام خیرین در لیست عمومی", type: "boolean" },
  // Notification preferences
  { key: "notifications.defaults", group: "notifications", labelFa: "ماتریس پیش‌فرض اعلان‌ها", type: "json", descriptionFa: "کانال‌های هر نوع رویداد (کاربران می‌توانند شخصی‌سازی کنند)" },
];

const GROUP_LABELS: Record<string, string> = {
  foundation: "اطلاعات هویتی و تماس",
  localization: "زبان، تقویم و پول",
  financial: "تنظیمات مالی",
  gateway: "درگاه پرداخت",
  communication: "ارتباطات و اعلان‌ها",
  storage: "ذخیره‌سازی فایل‌ها",
  security: "سیاست‌های امنیتی",
  approvals: "آستانه‌های تأیید",
  revenue: "سهیم‌سازی درآمد",
  campaigns: "کمپین‌ها",
  notifications: "ترجیحات اعلان",
};

export const SETTING_GROUPS = Object.entries(GROUP_LABELS).map(([key, labelFa]) => ({ key, labelFa }));

interface RegistryRow extends SettingDefinition {
  valueJson: string | null;
  version: number | null;
  updatedAt: Date | null;
  configured: boolean;
}

async function loadRegistry(): Promise<RegistryRow[]> {
  const keys = SETTING_REGISTRY.map((d) => d.key);
  const rows = await db.systemSetting.findMany({ where: { key: { in: keys } } });
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return SETTING_REGISTRY.map((d) => {
    const row = byKey.get(d.key);
    return {
      ...d,
      valueJson: row?.valueJson ?? null,
      version: row?.version ?? null,
      updatedAt: row?.updatedAt ?? null,
      configured: Boolean(row),
    };
  });
}

/** Mask secret values for EVERY read — plaintext never leaves the write path. */
function maskForRead(def: SettingDefinition, valueJson: string | null): { value: unknown; configured: boolean } {
  if (valueJson === null) {
    const empty = def.isSecret ? "" : def.type === "boolean" ? false : def.type === "number" ? 0 : def.type === "json" ? {} : "";
    return { value: empty, configured: false };
  }
  if (def.isSecret) {
    const configured = valueJson.length > 0 && valueJson !== '""';
    return { value: configured ? SECRET_MASK : "", configured };
  }
  return { value: JSON.parse(valueJson), configured: true };
}

/** §8 GET — grouped settings with secrets masked. */
export async function listSettings() {
  const rows = await loadRegistry();
  const groups = SETTING_GROUPS.map((g) => ({
    ...g,
    settings: rows
      .filter((r) => r.group === g.key)
      .map((r) => {
        const { value, configured } = maskForRead(r, r.valueJson);
        return {
          key: r.key,
          labelFa: r.labelFa,
          type: r.type,
          isSecret: Boolean(r.isSecret),
          editable: r.editable !== false,
          descriptionFa: r.descriptionFa,
          value,
          configured,
          version: r.version,
          updatedAt: r.updatedAt,
        };
      }),
  }));
  return groups;
}

export interface UpdateSettingInput {
  key: string;
  value: unknown;
}

/** §8 PUT — write one setting (secrets write-only), bump version, audit. */
export async function updateSetting(input: UpdateSettingInput, actor: { userId: string }, meta: RequestMeta) {
  const def = SETTING_REGISTRY.find((d) => d.key === input.key);
  if (!def) throw errors.notFound("Unknown setting key");
  if (def.editable === false) throw errors.business("This setting is managed by code or another module", "این تنظیم از طریق ماژول مرتبط مدیریت می‌شود.");

  let valueJson: string;
  if (def.type === "number") {
    const n = Number(input.value);
    if (!Number.isFinite(n)) throw errors.validation("Setting must be a number");
    valueJson = JSON.stringify(n);
  } else if (def.type === "boolean") {
    valueJson = JSON.stringify(Boolean(input.value));
  } else if (def.type === "string") {
    valueJson = JSON.stringify(String(input.value ?? ""));
  } else {
    valueJson = JSON.stringify(input.value ?? null);
  }

  const before = await db.systemSetting.findUnique({ where: { key: def.key } });
  const row = await db.systemSetting.upsert({
    where: { key: def.key },
    create: { key: def.key, valueJson, valueType: def.type, description: def.descriptionFa, updatedById: actor.userId },
    update: { valueJson, valueType: def.type, updatedById: actor.userId, version: { increment: 1 } },
  });
  await audit({
    actorUserId: actor.userId,
    action: "system.setting.updated",
    entityType: "SystemSetting",
    entityId: def.key,
    // For secrets log only the fact of change — never the value.
    before: def.isSecret ? { configured: Boolean(before?.valueJson) } : { valueJson: before?.valueJson },
    after: def.isSecret ? { configured: valueJson.length > 0 && valueJson !== '""' } : { valueJson },
    requestId: meta.requestId,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  const { value } = maskForRead(def, row.valueJson);
  return { key: def.key, value, version: row.version };
}

/** Typed reader for internal services (bypasses masking — server-side only). */
export async function getSettingRaw<T>(key: string, fallback: T): Promise<T> {
  const row = await db.systemSetting.findUnique({ where: { key } });
  if (!row) return fallback;
  try {
    return JSON.parse(row.valueJson) as T;
  } catch {
    return fallback;
  }
}
