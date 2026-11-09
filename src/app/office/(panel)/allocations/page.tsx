import type { Metadata } from "next";
import Link from "next/link";
import { requirePermissionPage } from "@/lib/auth/guards";
import { AllocationsLedger } from "@/components/nec/donations/allocations-ledger";

export const metadata: Metadata = { title: "تخصیص وجه" };

export default async function AllocationsPage() {
  await requirePermissionPage("office", "/office/allocations", "donation.allocation.manage");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">دفتر تخصیص وجه</h1>
        <p className="text-sm text-muted-foreground">
          تخصیص و برگشت، همیشه به‌صورت ثبت الحاقی — برای ثبت تخصیص جدید از <Link href="/office/donations" className="text-primary hover:underline">جزئیات هر کمک</Link> استفاده کنید تا با دید کامل عمل شود.
        </p>
      </div>
      <AllocationsLedger />
    </div>
  );
}
