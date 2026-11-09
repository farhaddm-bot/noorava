import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { CreateBeneficiaryForm } from "@/components/nec/beneficiaries/create-beneficiary-form";

export const metadata: Metadata = { title: "ثبت همراه نور" };

export default async function NewBeneficiaryPage() {
  await requirePermissionPage("office", "/office/beneficiaries/new", "beneficiary.create");
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-xl font-extrabold">ثبت همراه نور</h1>
      <CreateBeneficiaryForm />
    </div>
  );
}
