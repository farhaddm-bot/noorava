import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { ChartOfAccountsView } from "@/components/nec/finance/chart-of-accounts";

export const metadata: Metadata = { title: "کدینگ حساب‌ها و دوره‌های مالی" };

/** Chart of accounts + periods (STAGE 5 §2). */
export default async function FinanceAccountsPage() {
  await requirePermissionPage("office", "/office/finance/accounts", "ledger.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">کدینگ حساب‌ها و دوره‌های مالی</h1>
        <p className="text-sm text-muted-foreground">ساختار سلسله‌مراتبی (دارایی، بدهی، خالص دارایی، درآمد، هزینه) با رویهٔ بستن دوره.</p>
      </div>
      <ChartOfAccountsView />
    </div>
  );
}
