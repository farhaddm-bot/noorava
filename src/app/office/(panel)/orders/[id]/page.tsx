import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { OrderDetailPanel } from "@/components/nec/shop/order-detail-panel";

export const metadata: Metadata = { title: "جزئیات سفارش" };

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermissionPage("office", `/office/orders/${id}`, "order.view");
  return (
    <OrderDetailPanel
      orderId={id}
      perms={{ manage: actor.permissions.has("order.manage"), cancel: actor.permissions.has("order.cancel"), shipment: actor.permissions.has("shipment.manage"), returnManage: actor.permissions.has("return.manage") }}
    />
  );
}
