import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { WorkOrderDetailPanel } from "@/components/nec/production/work-order-detail-panel";

export const metadata: Metadata = { title: "دستور کار" };

export default async function WorkOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermissionPage("office", `/office/production/work-orders/${id}`, "production.view");
  return (
    <WorkOrderDetailPanel
      workOrderId={id}
      perms={{ manage: actor.permissions.has("production.manage"), inventoryIssue: actor.permissions.has("inventory.issue"), inventoryReceipt: actor.permissions.has("inventory.receipt") }}
    />
  );
}
