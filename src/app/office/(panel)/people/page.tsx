import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { PeopleTable } from "@/components/nec/people/people-table";

export const metadata: Metadata = { title: "دفتر اشخاص" };

export default async function PeoplePage() {
  const actor = await requirePermissionPage("office", "/office/people", "person.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">دفتر اشخاص</h1>
        <p className="text-sm text-muted-foreground">
          دفتر مرکزی اشخاص — هر شخص می‌تواند هم‌زمان خیر، مشتری، همراه نور، کارمند یا داوطلب باشد؛ بدون رکورد تکراری.
        </p>
      </div>
      <PeopleTable canCreate={actor.permissions.has("person.create")} />
    </div>
  );
}
