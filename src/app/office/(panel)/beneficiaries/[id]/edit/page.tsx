import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { EditBeneficiaryForm } from "@/components/nec/beneficiaries/edit-beneficiary-form";

export const metadata: Metadata = { title: "ویرایش پروفایل همراه نور" };

export default async function EditBeneficiaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requirePermissionPage("office", `/office/beneficiaries/${id}/edit`, "beneficiary.update");
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-xl font-extrabold">ویرایش پروفایل همراه نور</h1>
      <EditBeneficiaryForm beneficiaryId={id} />
    </div>
  );
}
