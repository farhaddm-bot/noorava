import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { OrdersPanel } from "@/components/nec/shop/orders-panel";

export const metadata: Metadata = { title: "سفارش‌ها" };

export default async function OrdersPage() {
  const actor = await requirePermissionPage("office", "/office/orders", "order.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">سفارش‌های فروشگاه</h1>
        <p className="text-sm text-muted-foreground">
          چرخهٔ ۱۲ حالته سفارش؛ پرداخت فقط با تأیید سمت سرورِ بازگشت درگاه ملاک است.
        </p>
      </div>
      <OrdersPanel canManage={actor.permissions.has("order.manage")} canCancel={actor.permissions.has("order.cancel")} />
    </div>
  );
}
