import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { RecurringPanel } from "@/components/nec/donations/recurring-panel";

export const metadata: Metadata = { title: "کمک‌های مستمر" };

export default async function RecurringPage() {
  const actor = await requirePermissionPage("office", "/office/recurring", "recurring.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">کمک‌های مستمر</h1>
        <p className="text-sm text-muted-foreground">
          طرح‌های ماهانه/هفتگی/روزانه خیرین — اجرای شارژ، تلاش مجدد، توقف و لغو.
        </p>
      </div>
      <RecurringPanel canManage={actor.permissions.has("recurring.manage")} />
    </div>
  );
}
