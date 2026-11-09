import { Suspense } from "react";
import { BrandMark } from "@/components/nec/brand";
import { AcceptInviteForm } from "@/components/nec/auth/accept-invite-form";
import { Skeleton } from "@/components/ui/skeleton";

export default async function OfficeInviteAcceptPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-brand-surface px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <BrandMark />
          <h1 className="mt-2 text-xl font-extrabold">پذیرش دعوت‌نامه سازمانی</h1>
        </div>
        <Suspense fallback={<Skeleton className="h-56 w-full" />}>
          <AcceptInviteForm />
        </Suspense>
      </div>
    </main>
  );
}
