import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { DonorDetailPanel } from "@/components/nec/donations/donor-detail-panel";

export const metadata: Metadata = { title: "پرونده خیر" };

export default async function DonorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermissionPage("office", `/office/donors/${id}`, "donor.view");
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-extrabold">پرونده خیر</h1>
      <DonorDetailPanel donorId={id} perms={{ update: actor.permissions.has("donor.update"), manageSegments: actor.permissions.has("donor.segment.manage") }} />
    </div>
  );
}
