import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { SettingsConsole } from "@/components/nec/office6/settings-console";

export const metadata: Metadata = { title: "پیکربندی سیستم" };

/** System configuration (STAGE 6 §8) — `system.settings.manage`; secrets masked. */
export default async function SettingsPage() {
  await requirePermissionPage("office", "/office/settings", "system.settings.manage");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">پیکربندی سیستم</h1>
        <p className="text-sm text-muted-foreground">
          اطلاعات هویتی خیریه، ارز و تقویم، درگاه پرداخت، سرویس پیامک و ایمیل، ذخیره‌سازی، سیاست‌های امنیتی، آستانه‌های تأیید و ترجیحات اعلان.
        </p>
      </div>
      <SettingsConsole />
    </div>
  );
}
