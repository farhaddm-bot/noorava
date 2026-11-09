import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { BanksPanel } from "@/components/nec/finance/banks-panel";

export const metadata: Metadata = { title: "بانک و مغایرت‌گیری" };

/** Bank reconciliation (STAGE 5 §6). */
export default async function FinanceBanksPage() {
  await requirePermissionPage("office", "/office/finance/banks", "ledger.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">حساب‌های بانکی و مغایرت‌گیری</h1>
        <p className="text-sm text-muted-foreground">ورود صورت‌حساب، تطبیق با مبلغ/تاریخ/شمارهٔ مرجع/شناسهٔ بانکی، تطبیق دستی با حسابرسی — سطر بی‌مطابقت هرگز خودکار نامعتبر فرض نمی‌شود.</p>
      </div>
      <BanksPanel />
    </div>
  );
}
