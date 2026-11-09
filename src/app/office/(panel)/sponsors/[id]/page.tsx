import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { SponsorDetailPanel } from "@/components/nec/donations/sponsor-detail-panel";

export const metadata: Metadata = { title: "پرونده حامی سازمانی" };

export default async function SponsorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermissionPage("office", `/office/sponsors/${id}`, "sponsorship.view");
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-extrabold">پرونده حامی سازمانی</h1>
      <SponsorDetailPanel
        sponsorId={id}
        perms={{
          manage: actor.permissions.has("sponsorship.manage"),
          manageDocs: actor.permissions.has("sponsorship.document.manage"),
          installments: actor.permissions.has("installment.manage"),
        }}
      />
    </div>
  );
}
