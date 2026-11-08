import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { BeneficiaryDetailPanel } from "@/components/nec/beneficiaries/beneficiary-detail-panel";

export const metadata: Metadata = { title: "پرونده همراه نور" };

export default async function BeneficiaryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermissionPage("office", `/office/beneficiaries/${id}`, "beneficiary.view");
  return (
    <BeneficiaryDetailPanel
      beneficiaryId={id}
      can={{
        update: actor.permissions.has("beneficiary.update"),
        approve: actor.permissions.has("beneficiary.approve"),
        archive: actor.permissions.has("beneficiary.archive"),
        uploadDoc: actor.permissions.has("beneficiary.document.upload"),
        viewDoc: actor.permissions.has("beneficiary.document.view"),
      }}
    />
  );
}
