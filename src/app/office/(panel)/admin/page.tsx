import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { AdminDashboardView } from "@/components/nec/office6/admin-dashboard";

export const metadata: Metadata = { title: "داشبورد مدیریتی" };

/** Administration dashboard (STAGE 6 §10) — `admin.dashboard.view`. */
export default async function AdminDashboardPage() {
  await requirePermissionPage("office", "/office/admin", "admin.dashboard.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">داشبورد مدیریتی سازمان</h1>
        <p className="text-sm text-muted-foreground">
          شاخص‌های سراسری با ابزارک‌های قابل انتخاب بر اساس مجوز — فقط داده‌های واقعی، بدون عدد نمایشی.
        </p>
      </div>
      <AdminDashboardView />
    </div>
  );
}
