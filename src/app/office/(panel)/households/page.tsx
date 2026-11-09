import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { HouseholdsPanel } from "@/components/nec/people/households-panel";

export const metadata: Metadata = { title: "خانوارها" };

export default async function HouseholdsPage() {
  await requirePermissionPage("office", "/office/households", "household.manage");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">خانوارها</h1>
        <p className="text-sm text-muted-foreground">
          خانوار می‌تواند چند همراه نور و اعضای مرتبط داشته باشد؛ نسبت‌ها (والد، فرزند، همسر، سرپرست…) قابل تعریف است.
        </p>
      </div>
      <HouseholdsPanel />
    </div>
  );
}
