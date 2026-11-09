import { Badge } from "@/components/ui/badge";

/** Unified status → color mapping per entity family (UI_UX §5). */
const MAPS: Record<string, Record<string, { label: string; cls: string }>> = {
  beneficiary: {
    registered: { label: "ثبت‌شده", cls: "bg-muted text-foreground" },
    pending_verification: { label: "در انتظار تأیید هویت", cls: "bg-state-info/10 text-state-info" },
    under_assessment: { label: "در حال ارزیابی", cls: "bg-state-info/10 text-state-info" },
    approved: { label: "تأییدشده", cls: "bg-state-success/10 text-state-success" },
    active: { label: "فعال", cls: "bg-state-success/10 text-state-success" },
    suspended: { label: "تعلیق موقت", cls: "bg-state-warning/10 text-state-warning" },
    closed: { label: "بسته‌شده", cls: "bg-muted text-muted-foreground" },
    rejected: { label: "ردشده", cls: "bg-destructive/10 text-destructive" },
  },
  case: {
    registered: { label: "ثبت‌شده", cls: "bg-muted text-foreground" },
    initial_review: { label: "بررسی اولیه", cls: "bg-state-info/10 text-state-info" },
    social_assessment: { label: "ارزیابی اجتماعی", cls: "bg-state-info/10 text-state-info" },
    document_verification: { label: "بررسی مدارک", cls: "bg-state-info/10 text-state-info" },
    financial_evaluation: { label: "ارزیابی مالی", cls: "bg-state-info/10 text-state-info" },
    awaiting_approval: { label: "در انتظار تأیید", cls: "bg-brand-accent/10 text-brand-accent" },
    approved: { label: "تأییدشده", cls: "bg-state-success/10 text-state-success" },
    funding: { label: "تأمین اعتبار", cls: "bg-state-success/10 text-state-success" },
    in_delivery: { label: "در حال پرداخت", cls: "bg-state-success/10 text-state-success" },
    follow_up: { label: "پیگیری", cls: "bg-state-info/10 text-state-info" },
    suspended: { label: "معلق", cls: "bg-state-warning/10 text-state-warning" },
    returned: { label: "بازگشت‌خورده", cls: "bg-state-warning/10 text-state-warning" },
    closed: { label: "بسته‌شده", cls: "bg-muted text-muted-foreground" },
    rejected: { label: "ردشده", cls: "bg-destructive/10 text-destructive" },
  },
  priority: {
    low: { label: "کم", cls: "bg-muted text-muted-foreground" },
    medium: { label: "متوسط", cls: "bg-state-info/10 text-state-info" },
    high: { label: "زیاد", cls: "bg-state-warning/10 text-state-warning" },
    urgent: { label: "فوری", cls: "bg-destructive/10 text-destructive" },
  },
  donation: {
    pending: { label: "در انتظار پرداخت", cls: "bg-state-warning/10 text-state-warning" },
    verified: { label: "تأییدشده", cls: "bg-state-success/10 text-state-success" },
    failed: { label: "ناموفق", cls: "bg-destructive/10 text-destructive" },
    refunded: { label: "بازگشت‌شده", cls: "bg-state-info/10 text-state-info" },
    partially_refunded: { label: "بازگشت جزئی", cls: "bg-state-info/10 text-state-info" },
    cancelled: { label: "لغوشده", cls: "bg-muted text-muted-foreground" },
  },
  program: {
    draft: { label: "پیش‌نویس", cls: "bg-muted text-foreground" },
    active: { label: "فعال", cls: "bg-state-success/10 text-state-success" },
    paused: { label: "متوقف", cls: "bg-state-warning/10 text-state-warning" },
    completed: { label: "تکمیل‌شده", cls: "bg-state-info/10 text-state-info" },
    cancelled: { label: "لغوشده", cls: "bg-destructive/10 text-destructive" },
    archived: { label: "بایگانی", cls: "bg-muted text-muted-foreground" },
  },
  enrollment: {
    enrolled: { label: "ثبت‌نام‌شده", cls: "bg-state-info/10 text-state-info" },
    active: { label: "در حال گذراندن", cls: "bg-state-success/10 text-state-success" },
    completed: { label: "تکمیل‌شده", cls: "bg-state-success/10 text-state-success" },
    dropped: { label: "انصراف", cls: "bg-state-warning/10 text-state-warning" },
    expelled: { label: "اخراج", cls: "bg-destructive/10 text-destructive" },
  },
  workorder: {
    planned: { label: "برنامه‌ریزی‌شده", cls: "bg-muted text-foreground" },
    released: { label: "آزادشده", cls: "bg-state-info/10 text-state-info" },
    in_progress: { label: "در حال تولید", cls: "bg-state-info/10 text-state-info" },
    quality_hold: { label: "توقف کیفی", cls: "bg-state-warning/10 text-state-warning" },
    completed: { label: "تکمیل‌شده", cls: "bg-state-success/10 text-state-success" },
    cancelled: { label: "لغوشده", cls: "bg-destructive/10 text-destructive" },
  },
  ptask: {
    assigned: { label: "واگذارشده", cls: "bg-muted text-foreground" },
    in_progress: { label: "در حال اجرا", cls: "bg-state-info/10 text-state-info" },
    submitted: { label: "ارسال‌شده برای بررسی", cls: "bg-state-warning/10 text-state-warning" },
    approved: { label: "تأییدشده", cls: "bg-state-success/10 text-state-success" },
    rejected: { label: "ردشده", cls: "bg-destructive/10 text-destructive" },
    cancelled: { label: "لغوشده", cls: "bg-muted text-muted-foreground" },
  },
  product: {
    draft: { label: "پیش‌نویس", cls: "bg-muted text-foreground" },
    published: { label: "منتشرشده", cls: "bg-state-success/10 text-state-success" },
    archived: { label: "بایگانی", cls: "bg-muted text-muted-foreground" },
  },
  order: {
    pending_payment: { label: "در انتظار پرداخت", cls: "bg-state-warning/10 text-state-warning" },
    paid: { label: "پرداخت‌شده", cls: "bg-state-success/10 text-state-success" },
    processing: { label: "در حال پردازش", cls: "bg-state-info/10 text-state-info" },
    preparing: { label: "در حال آماده‌سازی", cls: "bg-state-info/10 text-state-info" },
    ready_to_ship: { label: "آمادهٔ ارسال", cls: "bg-state-info/10 text-state-info" },
    shipped: { label: "ارسال‌شده", cls: "bg-state-info/10 text-state-info" },
    delivered: { label: "تحویل‌شده", cls: "bg-state-success/10 text-state-success" },
    completed: { label: "تکمیل‌شده", cls: "bg-state-success/10 text-state-success" },
    cancelled: { label: "لغوشده", cls: "bg-muted text-muted-foreground" },
    return_requested: { label: "درخواست مرجوعی", cls: "bg-state-warning/10 text-state-warning" },
    returned: { label: "مرجوع‌شده", cls: "bg-state-warning/10 text-state-warning" },
    refunded: { label: "بازگشت وجه", cls: "bg-state-info/10 text-state-info" },
  },
  shipment: {
    created: { label: "ایجادشده", cls: "bg-muted text-foreground" },
    label_printed: { label: "برچسب صادر شد", cls: "bg-state-info/10 text-state-info" },
    in_transit: { label: "در مسیر", cls: "bg-state-info/10 text-state-info" },
    delivered: { label: "تحویل‌شده", cls: "bg-state-success/10 text-state-success" },
    failed: { label: "ناموفق", cls: "bg-destructive/10 text-destructive" },
    returned: { label: "برگشتی", cls: "bg-state-warning/10 text-state-warning" },
  },
  shopreturn: {
    requested: { label: "درخواست‌شده", cls: "bg-state-warning/10 text-state-warning" },
    approved: { label: "تأییدشده", cls: "bg-state-info/10 text-state-info" },
    rejected: { label: "ردشده", cls: "bg-destructive/10 text-destructive" },
    received: { label: "دریافت‌شده", cls: "bg-state-info/10 text-state-info" },
    refunded: { label: "وجه برگشت", cls: "bg-state-success/10 text-state-success" },
    cancelled: { label: "لغوشده", cls: "bg-muted text-muted-foreground" },
  },
  entitlement: {
    pending: { label: "در انتظار تأیید", cls: "bg-state-warning/10 text-state-warning" },
    approved: { label: "تأییدشده", cls: "bg-state-info/10 text-state-info" },
    payable: { label: "قابل پرداخت", cls: "bg-state-success/10 text-state-success" },
    paid: { label: "تسویه‌شده", cls: "bg-state-success/10 text-state-success" },
    reversed: { label: "ابطال‌شده", cls: "bg-destructive/10 text-destructive" },
    adjusted: { label: "تعدیل‌شده", cls: "bg-state-info/10 text-state-info" },
  },
  payout: {
    pending_approval: { label: "در انتظار تأیید", cls: "bg-state-warning/10 text-state-warning" },
    approved: { label: "تأییدشده", cls: "bg-state-info/10 text-state-info" },
    paid: { label: "پرداخت‌شده", cls: "bg-state-success/10 text-state-success" },
    cancelled: { label: "لغوشده", cls: "bg-muted text-muted-foreground" },
  },
};

export function StatusBadge({ family, value, label }: { family: string; value: string; label?: string }) {
  const entry = MAPS[family]?.[value];
  return (
    <Badge className={`font-normal ${entry?.cls ?? "bg-muted"}`}>
      {label ?? entry?.label ?? value}
    </Badge>
  );
}
