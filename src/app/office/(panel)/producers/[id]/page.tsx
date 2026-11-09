import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { ProducerDetailPanel } from "@/components/nec/producers/producer-detail-panel";

export const metadata: Metadata = { title: "پروفایل تولیدگر" };

export default async function ProducerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermissionPage("office", `/office/producers/${id}`, "producer.view");
  return (
    <ProducerDetailPanel
      producerId={id}
      perms={{
        manage: actor.permissions.has("producer.manage"),
        entitlementApprove: actor.permissions.has("producer.entitlement.approve"),
        payoutCreate: actor.permissions.has("producer.payout.create"),
      }}
    />
  );
}
