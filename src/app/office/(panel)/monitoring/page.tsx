import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { MonitoringConsole } from "@/components/nec/office6/monitoring-console";

export const metadata: Metadata = { title: "پایش سیستم" };

/** Monitoring console (STAGE 6 §9) — `system.health.view`. */
export default async function MonitoringPage() {
  const actor = await requirePermissionPage("office", "/office/monitoring", "system.health.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">پایش و سلامت سیستم</h1>
        <p className="text-sm text-muted-foreground">
          رویدادهای امنیتی، ورودها، عملیات ناموفق، سلامت یکپارچگی‌ها و پیش‌کارها، وضعیت پشتیبان‌گیری — فقط برای کاربران مجاز.
        </p>
      </div>
      <MonitoringConsole canRunJobs={actor.permissions.has("monitor.job.run")} />
    </div>
  );
}
