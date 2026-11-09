import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { AuditorPortal } from "@/components/nec/finance/auditor-portal";

export const metadata: Metadata = { title: "پرتال بازرس" };

/** Auditor portal (STAGE 5 §10) — read-only. */
export default async function AuditFinPage() {
  await requirePermissionPage("office", "/office/audit-fin", "finance.audit.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">پرتال بازرس مالی</h1>
        <p className="text-sm text-muted-foreground">بازرسی تراکنش‌ها، اسناد، تخصیص‌ها، تأییدها و مغایرت‌گیری؛ ثبت یافتهٔ حسابرسی — بدون هیچ امکان تغییر داده.</p>
      </div>
      <AuditorPortal />
    </div>
  );
}
