import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { BeneficiaryTable } from "@/components/nec/beneficiaries/beneficiary-table";

export const metadata: Metadata = { title: "همراهان نور" };

export default async function BeneficiariesPage() {
  const actor = await requirePermissionPage("office", "/office/beneficiaries", "beneficiary.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">همراهان نور</h1>
        <p className="text-sm text-muted-foreground">
          پرونده‌های حمایتی افراد تحت حمایت — اطلاعات حساس (سلامت، خانواده، شرایط اجتماعی) فقط با مجوز ویژه و با ثبت در سجل حسابرسی نمایش داده می‌شود.
        </p>
      </div>
      <BeneficiaryTable
        canCreate={actor.permissions.has("beneficiary.create")}
        sensitiveMasked={!actor.permissions.has("beneficiary.sensitive.view")}
      />
    </div>
  );
}
