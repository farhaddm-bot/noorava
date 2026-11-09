import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { AuditTable } from "@/components/nec/audit/audit-table";

export const metadata: Metadata = { title: "سجل حسابرسی" };

export default async function AuditPage() {
  await requirePermissionPage("office", "/office/audit", "audit.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">سجل حسابرسی</h1>
        <p className="text-sm text-muted-foreground">
          رکوردهای تغییرناپذیر رویدادهای حساس: کاربر، عملیات، منبع، IP و شناسه درخواست — هیچ نقشی اجازه ویرایش یا حذف این رکوردها را ندارد.
        </p>
      </div>
      <AuditTable />
    </div>
  );
}
