import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { DonationDetailPanel } from "@/components/nec/donations/donation-detail-panel";

export const metadata: Metadata = { title: "جزئیات کمک" };

export default async function DonationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermissionPage("office", `/office/donations/${id}`, "donation.view");
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-extrabold">جزئیات کمک مالی</h1>
      <DonationDetailPanel
        donationId={id}
        perms={{
          allocate: actor.permissions.has("donation.allocation.manage"),
          refundPropose: actor.permissions.has("donation.refund.propose"),
          refundApprove: actor.permissions.has("donation.refund.approve"),
          reconcile: actor.permissions.has("finance.reconciliation.run"),
          receiptIssue: actor.permissions.has("donation.receipt.issue"),
        }}
      />
    </div>
  );
}
