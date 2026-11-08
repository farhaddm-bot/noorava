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
};

export function StatusBadge({ family, value, label }: { family: "beneficiary" | "case" | "priority" | "donation"; value: string; label?: string }) {
  const entry = MAPS[family]?.[value];
  return (
    <Badge className={`font-normal ${entry?.cls ?? "bg-muted"}`}>
      {label ?? entry?.label ?? value}
    </Badge>
  );
}
