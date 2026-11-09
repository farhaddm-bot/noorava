import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { DisbursementsPanel } from "@/components/nec/finance/disbursements-panel";

export const metadata: Metadata = { title: "پرداخت‌های حمایتی" };

/** Support disbursements (STAGE 5 §5). */
export default async function FinanceDisbursementsPage() {
  await requirePermissionPage("office", "/office/finance/disbursements", "ledger.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">پرداخت‌های حمایتی مصوب</h1>
        <p className="text-sm text-muted-foreground">پرداخت کامل پرونده‌های تأییدشده با اقساط، ذی‌نفع، روش پرداخت، مرجع بانکی و رسید — هرگز بیش از ماندهٔ مصوب.</p>
      </div>
      <DisbursementsPanel />
    </div>
  );
}
