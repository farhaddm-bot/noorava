import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { CaseTable } from "@/components/nec/cases/case-table";

export const metadata: Metadata = { title: "پرونده‌های حمایتی" };

export default async function CasesPage() {
  const actor = await requirePermissionPage("office", "/office/cases", "case.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">پرونده‌های حمایتی</h1>
        <p className="text-sm text-muted-foreground">
          مددکاران اجتماعی فقط پرونده‌های منتخب خود را می‌بینند؛ مدیران بر اساس دامنه نقش خود دسترسی دارند.
        </p>
      </div>
      <CaseTable canCreate={actor.permissions.has("case.create")} />
    </div>
  );
}
