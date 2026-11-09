import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { EmployeesPanel } from "@/components/nec/office6/employees-panel";

export const metadata: Metadata = { title: "کارکنان" };

/** Employees console (STAGE 6 §2) — `employee.view`; salary P3-masked. */
export default async function EmployeesPage() {
  const actor = await requirePermissionPage("office", "/office/employees", "employee.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">منابع انسانی — کارکنان</h1>
        <p className="text-sm text-muted-foreground">
          پرونده‌های پرسنلی جدا از پروفایل عمومی اشخاص نگهداری می‌شود؛ حقوق و مدارک حساس فقط برای دارندگان مجوز و با ثبت در سجل حسابرسی.
        </p>
      </div>
      <EmployeesPanel canManage={actor.permissions.has("employee.manage")} />
    </div>
  );
}
