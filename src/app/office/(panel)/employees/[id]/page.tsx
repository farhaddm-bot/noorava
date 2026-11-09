import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { EmployeeDetailView } from "@/components/nec/office6/employee-detail";

export const metadata: Metadata = { title: "پروندهٔ پرسنلی" };

/** Employee detail — `employee.view`; P3 salary masked server-side. */
export default async function EmployeeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermissionPage("office", `/office/employees/${id}`, "employee.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">پروندهٔ پرسنلی</h1>
        <p className="text-sm text-muted-foreground">پروفایل اشتغال، مهارت‌ها، آموزش‌ها و سابقهٔ فقط-الحاقی؛ دسترسی به داده‌های P3 ثبت می‌شود.</p>
      </div>
      <EmployeeDetailView
        id={id}
        canManageSkills={actor.permissions.has("employee.skill.manage")}
        canManageHistory={actor.permissions.has("employment.history.manage")}
      />
    </div>
  );
}
