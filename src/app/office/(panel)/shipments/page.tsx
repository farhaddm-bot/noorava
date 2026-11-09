import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { ShipmentsPanel } from "@/components/nec/shop/shipments-panel";

export const metadata: Metadata = { title: "ارسال و مرجوعی" };

export default async function ShipmentsPage() {
  const actor = await requirePermissionPage("office", "/office/shipments", "shipment.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">ارسال و مرجوعی</h1>
        <p className="text-sm text-muted-foreground">
          مرسوله‌ها با کد رهگیری و مدیریت درخواست‌های مرجوعی — تجمیع رویدادها به وضعیت سفارش.
        </p>
      </div>
      <ShipmentsPanel canReturn={actor.permissions.has("return.manage")} />
    </div>
  );
}
