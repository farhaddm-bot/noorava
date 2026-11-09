import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { DonorsTable } from "@/components/nec/donations/donors-table";

export const metadata: Metadata = { title: "خیرین" };

export default async function DonorsPage() {
  const actor = await requirePermissionPage("office", "/office/donors", "donor.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">خیرین</h1>
        <p className="text-sm text-muted-foreground">
          پروندهٔ خیرین بر پایهٔ دفتر اشخاص — مجموع کمک‌ها، تاریخچه، بخش‌بندی و ترجیحات ارتباطی.
        </p>
      </div>
      <DonorsTable canManageSegments={actor.permissions.has("donor.segment.manage")} />
    </div>
  );
}
