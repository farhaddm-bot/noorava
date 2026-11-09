import type { Metadata } from "next";
import Link from "next/link";
import { requireActorPage } from "@/lib/auth/guards";
import { getDashboardStats } from "@/modules/identity/stats.service";
import { StatCardView } from "@/components/nec/office/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { AlertTriangle, ShieldAlert, ClipboardList } from "lucide-react";

export const metadata: Metadata = { title: "پیشخوان" };

const ACTION_FA: Record<string, string> = {
  "auth.login.success": "ورود موفق",
  "auth.register": "ثبت‌نام",
  "user.created": "ایجاد کاربر",
  "user.status.activate": "فعال‌سازی کاربر",
  "user.status.deactivate": "غیرفعال‌سازی کاربر",
  "user.status.suspend": "تعلیق کاربر",
  "user.role.assigned": "اختصاص نقش",
  "user.role.revoked": "لغو نقش",
  "user.invited": "دعوت کارمند",
  "user.invitation.accepted": "پذیرش دعوت‌نامه",
  "user.invitation.revoked": "لغو دعوت‌نامه",
  "user.department.assigned": "انتساب واحد",
  "auth.password.change": "تغییر رمز عبور",
  "auth.mfa.enabled": "فعال‌سازی دومرحله‌ای",
  "auth.mfa.disabled": "غیرفعال‌سازی دومرحله‌ای",
  "auth.logout": "خروج",
  "org.department.created": "ایجاد واحد سازمانی",
};

/** Role-aware dashboard — every number is a live aggregate (no fake stats). */
export default async function OfficeDashboardPage() {
  const actor = await requireActorPage("office", "/office");
  const stats = await getDashboardStats(actor);
  const alertSeverity = stats.securityAlerts.severity;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">پیشخوان</h1>
        <p className="text-sm text-muted-foreground">
          {actor.displayNameFa} — {actor.roles.map((r) => r.nameFa).join("، ") || "بدون نقش"}
          {actor.staff?.departmentNameFa ? ` · ${actor.staff.departmentNameFa}` : ""}
        </p>
      </div>

      {/* Security alerts (SUPER_ADMIN/CEO) */}
      {(actor.roles.some((r) => ["SUPER_ADMIN", "CEO", "AUDITOR"].includes(r.code))) && (
        <Card className={alertSeverity === "high" ? "border-destructive" : alertSeverity === "medium" ? "border-state-warning" : ""}>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className={`h-4 w-4 ${alertSeverity === "low" ? "text-state-success" : "text-state-warning"}`} />
              وضعیت امنیتی ۲۴ ساعت گذشته
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-6 text-sm">
            <div>
              <span className="text-muted-foreground">ورود ناموفق: </span>
              <span className="font-bold ltr-iso">{toFaDigits(stats.securityAlerts.failedLogins24h)}</span>
            </div>
            <div>
              <span className="text-muted-foreground">قفل حساب: </span>
              <span className="font-bold ltr-iso">{toFaDigits(stats.securityAlerts.lockouts24h)}</span>
            </div>
            <div>
              <span className="text-muted-foreground">نشست فعال: </span>
              <span className="font-bold ltr-iso">{toFaDigits(stats.securityAlerts.activeSessions)}</span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* KPI cards per role */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {stats.cards.map((c) => (
          <StatCardView key={c.key} card={c} />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Recent activity (audit tail) */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-base">
              <span className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-primary" /> فعالیت‌های اخیر
              </span>
              {actor.permissions.has("audit.view") || actor.roles.some((r) => r.code === "SUPER_ADMIN") ? (
                <Link href="/office/audit" className="text-xs font-normal text-primary hover:underline">
                  سجل کامل →
                </Link>
              ) : null}
            </CardTitle>
            <CardDescription>۸ رویداد حسابرسی اخیر (داده واقعی)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {stats.recentAudit.length === 0 && (
              <p className="py-4 text-center text-sm text-muted-foreground">هنوز رویدادی ثبت نشده است.</p>
            )}
            {stats.recentAudit.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs">
                <span className="font-medium">
                  {ACTION_FA[a.action] ?? a.action}
                  {!a.success && (
                    <Badge variant="destructive" className="ms-2 h-5 px-1.5 text-[10px]">
                      ردشده/ناموفق
                    </Badge>
                  )}
                </span>
                <span className="text-muted-foreground">{a.actorNameFa}</span>
                <span className="text-muted-foreground">{formatJalali(a.at, { withTime: true })}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Module rollout status */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-4 w-4 text-brand-accent" /> وضعیت ماژول‌های سازمانی
            </CardTitle>
            <CardDescription>
              ماژول‌های فعال‌شده بر اساس نقشه راه؛ کارت‌های «مرحله بعد» با تکمیل هر مرحله زنده می‌شوند.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {stats.moduleStatus.map((m) => (
              <div key={m.key} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm">
                <span>{m.labelFa}</span>
                {m.status === "live" ? (
                  <Badge className="bg-state-success/10 text-state-success hover:bg-state-success/10">فعال</Badge>
                ) : (
                  <Badge variant="outline" className="text-muted-foreground">مرحله {toFaDigits(m.stage)}</Badge>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
