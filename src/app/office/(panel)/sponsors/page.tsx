import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { SponsorsTable } from "@/components/nec/donations/sponsors-table";

export const metadata: Metadata = { title: "حامیان سازمانی" };

export default async function SponsorsPage() {
  const actor = await requirePermissionPage("office", "/office/sponsors", "sponsorship.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">حامیان سازمانی</h1>
        <p className="text-sm text-muted-foreground">
          سازمان‌های حامی، اطلاعات حقوقی، نمایندگان مجاز، قراردادها و برنامه اقساط.
        </p>
      </div>
      <SponsorsTable canCreate={actor.permissions.has("sponsorship.manage")} />
    </div>
  );
}
