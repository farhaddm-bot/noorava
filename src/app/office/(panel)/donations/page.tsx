import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { DonationsTable } from "@/components/nec/donations/donations-table";

export const metadata: Metadata = { title: "کمک‌های مالی" };

export default async function DonationsPage() {
  const actor = await requirePermissionPage("office", "/office/donations", "donation.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">کمک‌های مالی و غیرنقدی</h1>
        <p className="text-sm text-muted-foreground">
          تنها پاسخِ تأییدشدهٔ درگاه (پس از صحت‌سنجی سمت سرور) یک کمک را «تأییدشده» می‌کند؛ پیام موفقیت مرورگر هرگز ملاک نیست.
        </p>
      </div>
      <DonationsTable canRecord={actor.permissions.has("donation.create")} />
    </div>
  );
}
