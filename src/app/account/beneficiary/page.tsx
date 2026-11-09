import type { Metadata } from "next";
import { requireActorPage } from "@/lib/auth/guards";
import { BeneficiaryPortalPanel } from "@/components/nec/account/beneficiary-portal-panel";

export const metadata: Metadata = { title: "پرتال همراه نور" };

export default async function AccountBeneficiaryPage() {
  await requireActorPage("public", "/account/beneficiary");
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-xl font-extrabold">پرتال همراه نور</h1>
      <BeneficiaryPortalPanel />
    </div>
  );
}
