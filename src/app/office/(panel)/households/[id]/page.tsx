import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { HouseholdDetailPanel } from "@/components/nec/people/household-detail-panel";

export const metadata: Metadata = { title: "خانوار" };

export default async function HouseholdDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requirePermissionPage("office", `/office/households/${id}`, "household.manage");
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <HouseholdDetailPanel householdId={id} />
    </div>
  );
}
