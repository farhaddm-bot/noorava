import type { Metadata } from "next";
import { requireActorPage } from "@/lib/auth/guards";
import { AccountOrdersPanel } from "@/components/nec/account/orders-panel";

export const metadata: Metadata = { title: "سفارش‌های من" };

export default async function AccountOrdersPage() {
  await requireActorPage("public", "/account/orders");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">سفارش‌های من</h1>
        <p className="text-sm text-muted-foreground">پیگیری خریدهای فروشگاه دست‌ساز همراهان نور.</p>
      </div>
      <AccountOrdersPanel />
    </div>
  );
}
