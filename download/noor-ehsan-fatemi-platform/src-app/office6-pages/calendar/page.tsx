import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { CalendarConsole } from "@/components/nec/office6/calendar-console";

export const metadata: Metadata = { title: "تقویم سازمانی" };

/** Calendar & scheduling (STAGE 6 §4) — `calendar.view`, Jalali presentation. */
export default async function CalendarPage() {
  const actor = await requirePermissionPage("office", "/office/calendar", "calendar.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">تقویم و زمان‌بندی</h1>
        <p className="text-sm text-muted-foreground">
          جلسات، قرارها، بازدیدهای همراهان نور، پیگیری‌ها، برنامهٔ کمپین و تولید — با تاریخ شمسی و پاسخ به دعوت‌ها.
        </p>
      </div>
      <CalendarConsole canManage={actor.permissions.has("calendar.manage")} />
    </div>
  );
}
