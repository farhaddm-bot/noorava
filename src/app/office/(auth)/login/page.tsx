import { Suspense } from "react";
import type { Metadata } from "next";
import { requireGuestPage } from "@/lib/auth/guards";
import { OfficeLoginForm } from "@/components/nec/auth/office-login-form";
import { BrandMark } from "@/components/nec/brand";
import { Skeleton } from "@/components/ui/skeleton";
import Link from "next/link";

export const metadata: Metadata = { title: "ورود پنل سازمانی" };

export default async function OfficeLoginPage() {
  await requireGuestPage("office");
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-brand-surface px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <BrandMark />
          <h1 className="mt-2 text-xl font-extrabold">ورود به پنل سازمانی</h1>
          <p className="text-sm text-muted-foreground">
            فقط کارکنان دارای عضویت سازمانی فعال
          </p>
        </div>
        <div className="rounded-2xl border bg-card p-6 shadow-sm">
          <Suspense fallback={<Skeleton className="h-56 w-full" />}>
            <OfficeLoginForm />
          </Suspense>
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          دعوت‌نامه سازمانی دارید؟{" "}
          <Link href="/office/invite/accept" className="text-primary hover:underline">
            پذیرش دعوت‌نامه
          </Link>
          {" · "}
          <Link href="/" className="text-primary hover:underline">
            بازگشت به سایت
          </Link>
        </p>
      </div>
    </main>
  );
}
