import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { TransactionsConsole } from "@/components/nec/finance/transactions-console";

export const metadata: Metadata = { title: "تراکنش‌های مالی" };

/** Transactions console (STAGE 5 §3–4). */
export default async function FinanceTransactionsPage() {
  await requirePermissionPage("office", "/office/finance/transactions", "ledger.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">تراکنش‌های مالی</h1>
        <p className="text-sm text-muted-foreground">درآمد، هزینه، انتقال، برگشت وجه، اصلاحیه و پرداخت — با شمارهٔ یکتا، سند پیوست، گردش کار تأیید و سطر ابطال.</p>
      </div>
      <TransactionsConsole />
    </div>
  );
}
